// Golden: export with naming (Hairline E3, 2026-10-12 — docs/HAIRLINE_2026-10.md §5.5 (11); src/lib/zip.ts names,
// src/lib/zipServer.ts the STORE zip, src/lib/mcp/tools/export.ts export_zip). Offline: the zip is written into memory and
// read back with jszip (a real reader: CRCs, sizes, names); the tool runs over the MCP protocol on a fake database with
// the storage write stood in.
//   A  readExportPattern + exportNames (the default pattern, empty words dropping out, padding, repeats, extensions)
//   B  writeStoreZip: the files byte for byte (STORE), UTF-8 names, an unreadable file skipped, the size cap
//   C  exportEntries + sourceNameOf (jobs, a carousel in slide order, "<id>#n", jobs not done skipped)
//   D  export_zip over the protocol: refusals before anything is written, the 50 cap sentence, the answer
//   npm run export:golden
const zip = await import("@/lib/zip");
const zs = await import("@/lib/zipServer");
const ex = await import("@/lib/mcp/tools/export");
const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { default: JSZip } = await import("jszip");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fails.push(name);
    console.log(`FAIL  ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
  }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const S = "https://storage.realstagram.ai";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

// ── A. the names ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  check("A no pattern → the default {n}_{source}_{tag}", eq(zip.readExportPattern(undefined), { pattern: "{n}_{source}_{tag}" }) && eq(zip.readExportPattern(""), { pattern: zip.EXPORT_PATTERN_DEFAULT }));
  const bad = zip.readExportPattern("{n}_{who}_{when}");
  check("A an unknown word → refused, naming it and the words", "error" in bad && /unknown words \{who\}, \{when\}/.test(bad.error) && /\{n\} \{id\} \{source\} \{tag\} \{character\} \{kind\} \{date\}/.test(bad.error), bad);
  const noN = zip.readExportPattern("{source}_{tag}");
  check("A a pattern without {n} or {id} → refused (two files could share a name)", "error" in noN && /must hold \{n\} or \{id\}/.test(noN.error), noN);
  const e = (o: Any) => ({ url: `${S}/x/${o.file ?? "a.png"}`, id: "8f3a0c11-2222-4222-8222-222222222222", ...o });
  const names = zip.exportNames([
    e({ source: "Beach Reel (1)", tag: "moment_2", file: "slide.png" }),
    e({ source: null, tag: "Élena", file: "v.mp4?x=1" }),
    e({ source: "beach-reel-1", tag: "moment_2", file: "slide.png" }),
    e({ source: "", tag: "", file: "noext" }),
  ]);
  check("A the default: 01_beach-reel-1_moment-2.png · an empty source drops out with its _ (02_elena.mp4, accents folded, the query cut) · a repeat gets -2 · no words → the number",
    eq(names, ["01_beach-reel-1_moment-2.png", "02_elena.mp4", "03_beach-reel-1_moment-2.png", "04.bin"]), names);
  const same = zip.exportNames([e({ source: "s", tag: "t" }), e({ source: "s", tag: "t" })], "{source}_{tag}_{id}");
  check("A {id} = the job's first 8; the same name twice → -2", eq(same, ["s_t_8f3a0c11.png", "s_t_8f3a0c11-2.png"]), same);
  const many = zip.exportNames(Array.from({ length: 120 }, (_, i) => e({ tag: `t${i}` })), "{n}-{kind}-{date}");
  check("A {n} padded to the count's width (120 → 001); empty words between separators fold", many[0] === "001.png" && many[119] === "120.png", [many[0], many[119]]);
  const dated = zip.exportNames([e({ kind: "image", date: "2026-10-12T08:00:00Z", character: "Elena / Paris" })], "{date}_{character}_{kind}_{n}");
  check("A {date} = the day, {character} slugged (no / in a name)", eq(dated, ["2026-10-12_elena-paris_image_01.png"]), dated);
  check("A the cap sentence", zip.zipCapWords(72) === "A zip holds 50 files at most — this one has the first 50 of 72; export the rest in another zip." && zip.ZIP_MAX_FILES === 50);
}

// ── B. the zip itself ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const bytes = (n: number, seed: number) => Buffer.from(Array.from({ length: n }, (_, i) => (i * 31 + seed) & 0xff));
  const files = [
    { name: "01_beach_moment-2.png", data: bytes(70_000, 1) },
    { name: "02_élena.mp4", data: bytes(1, 2) },
    { name: "03_empty.txt", data: Buffer.alloc(0) },
  ];
  const chunks: Buffer[] = [];
  async function* chunked(b: Buffer) {
    for (let i = 0; i < b.length; i += 16_384) yield b.subarray(i, i + 16_384);
  }
  const res = await zs.writeStoreZip(
    [...files.map((f) => ({ name: f.name, read: async () => chunked(f.data) })), { name: "04_dead.png", read: async () => { throw new Error("HTTP 404"); } }],
    async (b) => { chunks.push(b); },
    new Date("2026-10-12T10:20:30Z"),
  );
  const out = Buffer.concat(chunks);
  check("B written in order, the unreadable one skipped with its reason, the byte count", eq(res.written, files.map((f) => f.name)) && eq(res.skipped, [{ name: "04_dead.png", why: "HTTP 404" }]) && res.bytes === out.length, res);
  const z = await JSZip.loadAsync(out, { checkCRC32: true });
  const got = await Promise.all(files.map(async (f) => Buffer.from(await z.file(f.name)!.async("uint8array"))));
  check("B a real reader opens it: every file byte for byte (CRC-32 checked), the UTF-8 name kept", files.every((f, i) => got[i].equals(f.data)) && Object.keys(z.files).length === 3, Object.keys(z.files));
  check("B STORE, no compression (originals are never re-encoded): the zip is the files + headers", out.length === files.reduce((t, f) => t + f.data.length, 0) + files.reduce((t, f) => t + 30 + 16 + 46 + 2 * Buffer.byteLength(f.name), 0) + 22);
  check("B crc32 = the reference value", zs.crc32(Buffer.from("123456789")) === 0xcbf43926);
  let threw = "";
  await zs.writeStoreZip([{ name: "big.bin", read: async () => chunked(bytes(5000, 3)) }], async () => {}, new Date(), 1000).catch((e: Error) => { threw = e.message; });
  check("B past the size cap → stops with the words (export fewer at a time)", /export fewer files at a time/.test(threw), threw);
}

// ── C. the entries ─────────────────────────────────────────────────────────────────────────────────────────────────
const row = (id: string, o: Any = {}): Any => ({
  id, provider_job_id: null, status: "completed", prompt: null, mode: o.mode ?? "model", model: "m", error: null, created_at: "2026-10-12T08:00:00Z", completed_at: null,
  character_id: o.character ?? null, image_urls: o.urls ?? [`${S}/generations/${UID}/${id}/output_0.png`], params: o.params ?? {},
});
const slide = (cid: string, idx: number, style: string, n: number, status = "completed"): Any => ({
  ...row(`d0000000-0000-4000-8000-00000000000${idx}`, {
    mode: "carousel", character: "c0000000-0000-4000-8000-000000000001", urls: [`${S}/characters/${UID}/c/carousels/${cid}/${style}_${n}.jpg`],
    params: { carousel: { id: cid, idx, of: 3, style, n, plan: { styles: [style], perStyle: 1 }, photoUrl: `${S}/uploads/${UID}/trending/IMG_204.jpg`, characterName: "Elena", faceAssetId: null, retried: 0 } },
  }),
  status,
  ...(status === "completed" ? {} : { image_urls: null }),
});
{
  check("C sourceNameOf: a carousel's photo, a Wan clip, a swap's canvas, an upscale's source, nothing",
    ex.sourceNameOf({ carousel: { id: "x", idx: 1, of: 1, style: "now", n: 1, plan: { styles: ["now"], perStyle: 1 }, photoUrl: `${S}/u/IMG_204.jpg` } }) === "IMG_204" &&
      ex.sourceNameOf({ job: { clip: { url: `${S}/uploads/u/reel-77.mp4` } } }) === "reel-77" && ex.sourceNameOf({ swap: { canvasUrl: `${S}/u/canvas.png?x=1` } }) === "canvas" &&
      ex.sourceNameOf({ upscale: { sourceUrl: `${S}/u/v.mp4` } }) === "v" && ex.sourceNameOf({}) === null);
  const CID = "e0000000-0000-4000-8000-000000000001";
  const slides = [slide(CID, 2, "big", 1), slide(CID, 1, "now", 1), slide(CID, 3, "pro", 1, "processing")];
  const J1 = "a0000000-0000-4000-8000-000000000001";
  const J2 = "a0000000-0000-4000-8000-000000000002";
  const rows = new Map([
    [J1, row(J1, { urls: [`${S}/g/1/output_0.png`, `${S}/g/1/output_1.png`], character: "c0000000-0000-4000-8000-000000000001" })],
    [J2, row(J2, { mode: "video", status: "failed" })],
  ]);
  rows.get(J2)!.status = "failed";
  const names = new Map([["c0000000-0000-4000-8000-000000000001", "Elena"]]);
  const { entries, skipped } = ex.exportEntries(
    [{ id: J1, output: 2 }, { id: CID, output: null }, { id: J1, output: null }, { id: J2, output: null }, { id: J1, output: 9 }],
    rows, new Map([[CID, [...slides].sort((a, b) => a.params.carousel.idx - b.params.carousel.idx)]]), names,
  );
  check("C the order asked: J1#2, the carousel's DONE slides in slide order (now_1, big_1), then J1's two outputs",
    eq(entries.map((e) => e.url.split("/").pop()), ["output_1.png", "now_1.jpg", "big_1.jpg", "output_0.png", "output_1.png"]), entries.map((e) => e.url));
  check("C a slide's tag = <style>_<n>, its source = the photo; a job's tag = its character's name",
    entries[1].tag === "now_1" && entries[1].source === "IMG_204" && entries[0].tag === "Elena" && entries[0].character === "Elena", entries.slice(0, 2));
  check("C skipped with the reason: the slide still running, the failed job, an output that is not there",
    eq(skipped.map((s) => s.why), ["still running", "failed — no output", "it has 2 outputs, not #9"]), skipped);
}

// ── D. export_zip over the protocol ────────────────────────────────────────────────────────────────────────────────
{
  const J = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const gens: Any[] = Array.from({ length: 55 }, (_, i) => row(J(i + 1)));
  gens.push({ ...row(J(99)), user_id: OTHER });
  for (const g of gens) g.user_id ??= UID;
  const db: Any = {
    writes: 0,
    from(table: string) {
      const filters: ((r: Any) => boolean)[] = [];
      const q: Any = {
        select: () => q,
        eq: (c: string, v: unknown) => { filters.push((r) => (c.includes("->") ? r.params?.carousel?.id === v : r[c] === v)); return q; },
        in: (c: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[c])); return q; },
        is: () => q, limit: () => q,
        then: (ok: Any) => Promise.resolve({ data: table === "generations" ? gens.filter((r) => filters.every((f) => f(r))) : [], error: null }).then(ok),
      };
      return q;
    },
  };
  const zipped: Any[] = [];
  const server = new McpServer({ name: "golden", version: "0" });
  ex.registerExport(server, { userId: UID, tokenId: "t", tokenName: "golden", admin: db, guard: {} as Any } as Any, {
    zip: async (userId, files) => { zipped.push({ userId, files }); return { url: `${S}/exports/${userId}/x.zip`, written: files.map((f) => f.name), skipped: [], bytes: 1234 }; },
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "c", version: "0" });
  await client.connect(b);
  const call = async (args: Any) => (await client.callTool({ name: "export_zip", arguments: args })) as Any;
  const text = (r: Any) => r.content?.[0]?.text ?? "";
  const { tools } = await client.listTools();
  const t = tools.find((x) => x.name === "export_zip") as Any;
  check("D tools/list: export_zip, described (the words, the 50 cap, free), every field described",
    !!t && /\{n\} \{id\} \{source\} \{tag\}/.test(t.description) && /At most 50 files/.test(t.description) && Object.values(t.inputSchema.properties).every((p: Any) => !!p.description), t?.description);
  const theirs = await call({ ids: [J(1), J(99)] });
  check("D an id not the owner's → the whole call refused, nothing zipped", theirs.isError === true && /not a job or a carousel in your account: a0000000-0000-4000-8000-000000000099/.test(text(theirs)) && zipped.length === 0, text(theirs));
  const junk = await call({ ids: ["hello"] });
  const pat = await call({ ids: [J(1)], pattern: "{tag}" });
  check("D a malformed id / a bad pattern → refused in words, nothing zipped", junk.isError === true && /is not a job id/.test(text(junk)) && pat.isError === true && /must hold \{n\} or \{id\}/.test(text(pat)) && zipped.length === 0,
    [text(junk), text(pat)]);
  const all = await call({ ids: gens.filter((g) => g.user_id === UID).map((g) => g.id), pattern: "{n}_{kind}" });
  const s = all.structuredContent as Any;
  check("D 55 jobs → the first 50 zipped, the cap sentence, left 5 and the rest's ids", !all.isError && zipped[0].files.length === 50 && s.count === 50 && s.left === 5 &&
    s.note === zip.zipCapWords(55) && s.rest.length === 5 && s.url === `${S}/exports/${UID}/x.zip`, { count: s?.count, left: s?.left, note: s?.note });
  check("D the names by the pattern ({n} padded to the zip's count)", zipped[0].files[0].name === "01_image.png" && zipped[0].files[49].name === "50_image.png", zipped[0].files.slice(0, 2));
  check("D the answer: url, files [{name, job, url}], bytes, pattern; the user's own originals only", s.files.length === 50 && s.files[0].job === J(1) && s.bytes === 1234 && s.pattern === "{n}_{kind}" &&
    zipped[0].userId === UID && zipped[0].files.every((f: Any) => f.url.startsWith(`${S}/generations/${UID}/`)));
  await client.close();
  await server.close();
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
