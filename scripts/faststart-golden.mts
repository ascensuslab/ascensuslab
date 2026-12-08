// OP12 D2 — the repackaged video is the stored original (Bartolic, 12-08), so fast start is NOT a remux: the moov moves
// to just after ftyp and its chunk offsets grow by its size; every other byte stays (moveMoovFirst, src/lib/faststart.ts;
// docs/changes/2026-12-08-op12-remux-keeps-all.md). Free and offline. ffmpeg (ffmpeg-static) is only the JUDGE here.
//   A  real files made by ffmpeg with the moov at the end, provider-like (brand mp42, a foreign writer tag, a uuid box
//      after the moov) and seven kinds (two sound tracks + timecode + tags, a free-form tag, rotation 90, HEVC hvc1, a
//      subtitle track, chapters, bt709): moved, moov first, the SAME length, every box but the moov byte-identical,
//      streamhash identical, ffmetadata identical (the writer tag included), the `ffmpeg -i` report identical
//   B  hand-built files: co64 offsets moved; each refusal (two moovs, moof, no mdat, cmov / saio / iloc, a chunk before
//      the span, a box past its parent, no chunk offset) → the provider's bytes with the reason
//   C  never worse: already fast start / too large / not a video → the same bytes; readBounded never reads past its
//      limit whatever Content-Length said; mirrorVideoToR2 reads through it and logs a kept-as-sent file; no ffmpeg on
//      the save path
//                                                                     npm run faststart:golden   (exit 0 = N/N OK)
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}

const F = await import("@/lib/faststart");
const FF = ffmpegPath as unknown as string;
const W = mkdtempSync(join(tmpdir(), "faststart-golden-"));
const ff = (args: string[]) => execFileSync(FF, ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args], { cwd: W, stdio: ["ignore", "ignore", "pipe"] });
const report = (file: string) => spawnSync(FF, ["-hide_banner", "-nostdin", "-i", file], { cwd: W, encoding: "utf8" }).stderr;
/** every video / sound / subtitle stream's packets, hashed as copied */
const hashes = (file: string) =>
  execFileSync(FF, ["-hide_banner", "-loglevel", "error", "-i", file, "-map", "0:v?", "-map", "0:a?", "-map", "0:s?", "-c", "copy", "-f", "streamhash", "-hash", "md5", "-"], { cwd: W, encoding: "utf8" }).trim();
/** every file, stream and chapter tag as ffmpeg reads it — the brand and the writer tag included */
const metadata = (file: string) => execFileSync(FF, ["-hide_banner", "-loglevel", "error", "-i", file, "-f", "ffmetadata", "-"], { cwd: W, encoding: "utf8" });
/** ffmpeg's report on the input, the file's name left out */
const reportOf = (file: string) => report(file).replace(/from '[^']+'/, "from ''");
/** the top-level boxes: type and bytes */
const topBoxes = (b: Buffer): { type: string; bytes: string }[] => {
  const out: { type: string; bytes: string }[] = [];
  for (let o = 0; o + 8 <= b.length; ) {
    let size = b.readUInt32BE(o);
    if (size === 1) size = Number(b.readBigUInt64BE(o + 8));
    if (size === 0) size = b.length - o;
    out.push({ type: b.toString("latin1", o + 4, o + 8), bytes: b.subarray(o, o + size).toString("base64") });
    o += size;
  }
  return out;
};
/** a box from its type and body (32-bit size) */
const box = (type: string, ...body: Buffer[]) => {
  const b = Buffer.concat(body);
  const h = Buffer.alloc(8);
  h.writeUInt32BE(8 + b.length);
  h.write(type, 4, "latin1");
  return Buffer.concat([h, b]);
};

const V = ["-f", "lavfi", "-i", "testsrc2=size=160x284:rate=24:duration=1"];
const X264 = ["-c:v", "libx264", "-pix_fmt", "yuv420p"];
const cases: { name: string; make: () => void; sees: RegExp[] }[] = [
  {
    name: "two sound tracks + a timecode track + title / comment",
    make: () =>
      ff([...V, "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-f", "lavfi", "-i", "sine=frequency=880:duration=1", "-map", "0:v", "-map", "1:a", "-map", "2:a", ...X264, "-c:a", "aac", "-b:a", "64k",
        "-metadata", "title=provider title", "-metadata", "comment=made by provider", "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=deu", "-timecode", "01:00:00:00", "in.mp4"]),
    sees: [/\(eng\): Audio/, /\(deu\): Audio/, /Data: none \(tmcd/, /title\s+: provider title/, /comment\s+: made by provider/, /timecode\s+: 01:00:00:00/],
  },
  { name: "a free-form tag (mdta)", make: () => ff([...V, ...X264, "-movflags", "use_metadata_tags", "-metadata", "provider_job_id=job-123", "-metadata", "title=t", "in.mp4"]), sees: [/provider_job_id\s+: job-123/] },
  {
    name: "rotation 90",
    make: () => {
      ff([...V, ...X264, "plain.mp4"]);
      ff(["-display_rotation:v:0", "90", "-i", "plain.mp4", "-c", "copy", "in.mp4"]);
    },
    sees: [/displaymatrix: rotation of 90/],
  },
  { name: "HEVC tagged hvc1", make: () => ff([...V, "-c:v", "libx265", "-x265-params", "log-level=error", "-pix_fmt", "yuv420p", "-tag:v", "hvc1", "in.mp4"]), sees: [/hevc[^\n]*\(hvc1 \//] },
  {
    name: "a subtitle track",
    make: () => {
      writeFileSync(join(W, "e.srt"), "1\n00:00:00,000 --> 00:00:01,000\nhello\n");
      ff([...V, "-i", "e.srt", ...X264, "-c:s", "mov_text", "in.mp4"]);
    },
    sees: [/Subtitle: mov_text/],
  },
  {
    name: "chapters",
    make: () => {
      writeFileSync(join(W, "ch.txt"), ";FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=500\ntitle=one\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=500\nEND=1000\ntitle=two\n");
      ff([...V, "-i", "ch.txt", "-map_metadata", "1", "-map_chapters", "1", ...X264, "in.mp4"]);
    },
    sees: [/Chapter #0:0/, /Chapter #0:1/, /title\s+: two/],
  },
  { name: "colour atoms (bt709)", make: () => ff([...V, ...X264, "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "in.mp4"]), sees: [/yuv420p\(tv, bt709/] },
];

try {
  // ── A · real files, ffmpeg as the judge ──────────────────────────────────────────────────────────────────────────
  cases.unshift({
    name: "provider-like: brand mp42, a foreign writer tag, a uuid box after the moov",
    make: () => {
      ff([...V, "-f", "lavfi", "-i", "sine=frequency=440:duration=1", ...X264, "-c:a", "aac", "-brand", "mp42", "-metadata", "title=t", "-metadata", "comment=c", "base.mp4"]);
      const b = readFileSync(join(W, "base.mp4"));
      // the writer tag patched to another writer's (same length), then an XMP-like uuid box after the moov
      const at = b.indexOf("Lavf61.1.100", 0, "latin1");
      if (at >= 0) b.write("Lavf58.76.10", at, "latin1");
      const uuid = box("uuid", Buffer.from("be7acfcb97a942e89c71999491e3afac", "hex"), Buffer.from("<x:xmpmeta provenance='provider'/>".padEnd(90, " "), "latin1"));
      writeFileSync(join(W, "in.mp4"), Buffer.concat([b, uuid]));
    },
    sees: [/encoder\s+: Lavf58\.76\.10/, /major_brand\s+: mp42/],
  });
  for (const c of cases) {
    c.make();
    const inBuf = readFileSync(join(W, "in.mp4"));
    const r = await F.ensureFaststartBuffer(inBuf);
    writeFileSync(join(W, "out.mp4"), r.buffer);
    const rep = report("out.mp4");
    const tin = topBoxes(inBuf);
    const tout = topBoxes(r.buffer);
    check(`A ${c.name}: the provider's moov at the end → moved, moov right after ftyp, no reason, the SAME length`, [
      F.hasFaststartMoov(inBuf), r.remuxed, F.hasFaststartMoov(r.buffer), r.why ?? null, r.buffer.length === inBuf.length, tout.map((x) => x.type).slice(0, 2),
    ], [false, true, true, null, true, ["ftyp", "moov"]]);
    check(`A ${c.name}: every box but the moov byte-identical, in the provider's order`, tout.filter((x) => x.type !== "moov"), tin.filter((x) => x.type !== "moov"));
    check(`A ${c.name}: every stream's packets identical`, hashes("out.mp4"), hashes("in.mp4"));
    check(`A ${c.name}: every tag identical — brand and writer tag included`, metadata("out.mp4"), metadata("in.mp4"));
    check(`A ${c.name}: ffmpeg's whole report identical, and it still shows it`, [reportOf("out.mp4") === reportOf("in.mp4"), ...c.sees.map((re) => re.test(rep))], [true, ...c.sees.map(() => true)]);
  }

  // ── B · hand-built files: co64 and each refusal ─────────────────────────────────────────────────────────────────
  const u32 = (...v: number[]) => Buffer.concat(v.map((x) => { const b = Buffer.alloc(4); b.writeUInt32BE(x); return b; }));
  const u64 = (...v: number[]) => Buffer.concat(v.map((x) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(x)); return b; }));
  const ftyp = box("ftyp", Buffer.from("isom", "latin1"), u32(512), Buffer.from("isomiso2", "latin1"));
  const mdatAt = ftyp.length;
  const mdat = box("mdat", Buffer.alloc(40, 9));
  /** a file: ftyp, mdat, then a moov whose one track's table is `table` (an stco / co64 box), plus `extra` inside stbl */
  const file = (table: Buffer, extra: Buffer[] = [], moovExtra: Buffer[] = [], tail: Buffer[] = []) =>
    Buffer.concat([ftyp, mdat, box("moov", box("mvhd", Buffer.alloc(100)), ...moovExtra, box("trak", box("mdia", box("minf", box("stbl", table, ...extra))))), ...tail]);
  const chunks = [mdatAt + 8, mdatAt + 24];
  const co = file(box("co64", u32(0, 2), u64(...chunks)));
  const mco = F.moveMoovFirst(co);
  const moovSize = co.length - ftyp.length - mdat.length;
  const offsets = (b: Buffer, t: string) => { const i = b.indexOf(t, 0, "latin1"); return t === "co64" ? [Number(b.readBigUInt64BE(i + 12)), Number(b.readBigUInt64BE(i + 20))] : [b.readUInt32BE(i + 12), b.readUInt32BE(i + 16)]; };
  check("B co64: moved, every offset grown by the moov's size, the data still where they point, the same length", [
    !!mco.buffer, mco.buffer && offsets(mco.buffer, "co64"), mco.buffer?.length, mco.buffer && mco.buffer.subarray(offsets(mco.buffer, "co64")[0], offsets(mco.buffer, "co64")[0] + 4).equals(co.subarray(chunks[0], chunks[0] + 4)),
  ], [true, chunks.map((c) => c + moovSize), co.length, true]);
  const stIn = file(box("stco", u32(0, 2, ...chunks)));
  const st = F.moveMoovFirst(stIn);
  check("B stco: the same", st.buffer && offsets(st.buffer, "stco"), chunks.map((c) => c + stIn.length - ftyp.length - mdat.length));
  const why = (b: Buffer) => F.moveMoovFirst(b).why ?? "moved";
  const good = box("stco", u32(0, 1, chunks[0]));
  const twoMoov = Buffer.concat([file(good), box("moov", box("mvhd", Buffer.alloc(4)))]);
  const past = Buffer.from(file(good));
  past.writeUInt32BE(past.length, ftyp.length + mdat.length); // the moov says it runs past the file
  check("B each refusal → the provider's bytes, with the reason", [
    why(twoMoov),
    why(Buffer.concat([file(good), box("moof", Buffer.alloc(8))])),
    why(Buffer.concat([ftyp, box("moov", box("trak", box("mdia", box("minf", box("stbl", good)))))])),
    why(file(good, [box("saio", Buffer.alloc(8))])),
    why(file(good, [], [box("cmov", Buffer.alloc(8))])),
    why(file(good, [], [], [box("meta", Buffer.alloc(4), box("iloc", Buffer.alloc(8)))])),
    why(file(box("stco", u32(0, 1, 4)))),
    why(past),
    why(file(box("stsz", Buffer.alloc(12)))),
    why(Buffer.concat([ftyp, box("moov", box("trak", box("mdia", box("minf", box("stbl", good))))), mdat])),
  ], [
    "not exactly one moov", "a fragmented file (moof)", "no mdat", "a saio box in moov", "a cmov box in moov", "a iloc box in meta",
    "a chunk outside the span that moves", "a box runs past its parent", "no chunk offset found", "the moov is already first",
  ]);
  // audit asks (12-08): ftyp first; a late refusal never touches the provider's buffer; the upper bound; a C2PA manifest
  check("B ftyp must be the first box (a free before it → kept as sent)", why(Buffer.concat([box("free", Buffer.alloc(4)), file(good)])), "ftyp is not the first box");
  const twoTracks = Buffer.concat([ftyp, mdat, box("moov", box("mvhd", Buffer.alloc(100)),
    box("trak", box("mdia", box("minf", box("stbl", box("stco", u32(0, 1, chunks[0])))))),
    box("trak", box("mdia", box("minf", box("stbl", box("stco", u32(0, 1, 4)))))))]);
  const before = Buffer.from(twoTracks);
  check("B a late refusal (the second track's chunk outside the span, after the first track's offsets were grown) leaves the provider's buffer untouched", [why(twoTracks), twoTracks.equals(before)], ["a chunk outside the span that moves", true]);
  const mdat2 = box("mdat", Buffer.alloc(16, 3));
  const afterMoov = (() => {
    const moovB = box("moov", box("mvhd", Buffer.alloc(100)), box("trak", box("mdia", box("minf", box("stbl", box("stco", u32(0, 1, 0)))))));
    const f = Buffer.concat([ftyp, mdat, moovB, mdat2]);
    f.writeUInt32BE(ftyp.length + mdat.length + moovB.length + 8, f.indexOf("stco", 0, "latin1") + 12); // a chunk in the second mdat, after the moov
    return f;
  })();
  check("B the upper bound: a chunk in a second mdat after the moov → refused", why(afterMoov), "a chunk outside the span that moves");
  const c2pa = box("uuid", Buffer.from("d8fec3d61b0e483c92975828877ec481", "hex"), Buffer.alloc(24));
  const other = box("uuid", Buffer.from("be7acfcb97a942e89c71999491e3afac", "hex"), Buffer.alloc(24));
  check("B a C2PA manifest (uuid d8fec3d6-…) at the top → kept as sent (its signature covers the bytes); another uuid box moves", [why(file(good, [], [], [c2pa])), why(file(good, [], [], [other]))], ["a C2PA manifest (signed bytes)", "moved"]);
  const wide = (() => {
    // 64-bit headers on the mdat and the moov (size field 1 + a 64-bit size)
    const big = (type: string, body: Buffer) => { const h = Buffer.alloc(16); h.writeUInt32BE(1); h.write(type, 4, "latin1"); h.writeBigUInt64BE(BigInt(16 + body.length), 8); return Buffer.concat([h, body]); };
    const md = big("mdat", Buffer.alloc(40, 9));
    const mo = big("moov", Buffer.concat([box("mvhd", Buffer.alloc(100)), box("trak", box("mdia", box("minf", box("stbl", box("stco", u32(0, 1, ftyp.length + 16))))))]));
    return Buffer.concat([ftyp, md, mo]);
  })();
  const mw = F.moveMoovFirst(wide);
  check("B 64-bit box headers: moved, offset grown by the whole moov", [!!mw.buffer, mw.buffer && mw.buffer.readUInt32BE(mw.buffer.indexOf("stco", 0, "latin1") + 12) - (ftyp.length + 16)], [true, wide.length - ftyp.length - (16 + 40)]);
  check("B a refused type at the top → kept; the word \"iloc\" inside the media still moves", [
    why(Buffer.concat([file(good), box("saio", Buffer.alloc(8))])), why(Buffer.concat([ftyp, box("mdat", Buffer.from("....iloc....saio....cmov".padEnd(40, "."), "latin1")), box("moov", box("mvhd", Buffer.alloc(100)), box("trak", box("mdia", box("minf", box("stbl", good)))))])),
  ], ["a saio box", "moved"]);
  check("C the mirror's gate: no 15 s reserve (the move needs none), a put margin only; a file skipped for time is said", [
    /FASTSTART_TIMEOUT_MS/.test(src("src/lib/faststart.ts")), /const fits = endsAt - Date\.now\(\) > REMUX_PUT_MARGIN_MS;/.test(src("src/lib/faststart.ts")), /why: "too little time left for the put"/.test(src("src/lib/faststart.ts")),
  ], [false, true, true]);
  const sb = file(good, [box("saio", Buffer.alloc(8))]);
  const sr = await F.ensureFaststartBuffer(sb);
  check("B a refusal through ensureFaststartBuffer: the very same buffer, not repackaged, the reason kept", [sr.buffer === sb, sr.remuxed, sr.why], [true, false, "a saio box in moov"]);

  // ── C · never worse ─────────────────────────────────────────────────────────────────────────────────────────────
  const fast = readFileSync(join(W, "out.mp4"));
  const again = await F.ensureFaststartBuffer(fast);
  const junk = Buffer.alloc(64, 7);
  const nj = await F.ensureFaststartBuffer(junk);
  check("C already faststart → the same bytes, not remuxed; not a video → the same bytes, kept with a reason", [again.buffer === fast, again.remuxed, nj.buffer === junk, nj.remuxed, typeof nj.why], [true, false, true, false, "string"]);
  const body = (sizes: number[]) => new ReadableStream<Uint8Array>({ start(c) { for (const n of sizes) c.enqueue(new Uint8Array(n)); c.close(); } });
  const ok = await F.readBounded(body([10, 20, 30]), 60);
  const over = await F.readBounded(body([30, 30, 1]), 60).then(() => "read", (e: Error) => e.message);
  check("C readBounded: up to the limit → the whole body; one byte past it → stops and throws (a lying Content-Length cannot pass 60 MB)", [ok.length, over], [60, "the body passed 0 MB (its Content-Length said less)"]);
  const fs = src("src/lib/faststart.ts");
  check("C mirrorVideoToR2: the buffered read goes through readBounded at the buffered limit (no arrayBuffer), a kept-as-sent file is logged with its reason; no ffmpeg, no process, no temp file on the save path", [
    /await readBounded\(res\.body, videoMirrorLimits\.maxBufferedBytes\)/.test(fs), /res\.arrayBuffer\(\)/.test(fs), /if \(fast\.why\) console\.warn\(/.test(fs), /ffmpeg-static|node:child_process|spawn\(|tmpdir/.test(fs),
  ], [true, false, true, false]);
  check("C the npm script", /"faststart:golden": "tsx scripts\/faststart-golden\.mts"/.test(src("package.json")), true);
} finally {
  rmSync(W, { recursive: true, force: true });
}

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
