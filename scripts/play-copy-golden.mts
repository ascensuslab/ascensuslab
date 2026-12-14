// Playback copy golden (VL1, 2026-12-14 — Bartolic: "same issues with videos they are slow to load"): offline, pure.
//   A  the convention (lib/playCopy.ts): which videos may have a copy (our own folders only — never a Trending reel or
//      a copy), its key and URL, the body POST /api/media/play reads
//   B  the rule: which originals get one (index at the end, over PLAY_HEAVY_MBPS, not H.264) — the 12-14 measured files —
//      and how (the late index its only fault → its own bytes with the index moved; else the light encode)
//   C  the box order read off a file's first bytes (indexIsLate), ffmpeg's report read back (reportFacts), the encode's
//      arguments (playCopyArgs: index first, the ceiling, the shorter side, the first video + sound tracks only)
//   D  the players (source): the Lightbox (desktop + phone) and the Studio's big video play usePlaySrc's src and steer
//      it; the original stays the poster, the download and the drag; the settle hands its videos over after the flip;
//      the lookup route is not logged
//                                                                           npm run play-copy:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PLAY_ASK_MAX,
  PLAY_SCALE,
  indexIsLate,
  isPlayCopy,
  playCopyCandidate,
  playCopyKeyOf,
  playCopyReason,
  playCopyUrlOf,
  playCopyWay,
  PLAY_MOVE_MAX_BYTES,
  readPlayCopiesBody,
  type VideoFacts,
} from "@/lib/playCopy";
import { playCopyArgs, reportFacts } from "@/lib/playCopyServer";
import { NOT_LOGGED } from "@/lib/accountEvents";

process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.ascensuslab.com";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const S = "https://storage.ascensuslab.com";
const OWN = `${S}/characters/561c2781-1ac1-4914-8501-82ccb4669f37/1df11479-d68b-4e06-ae70-23a7cb250a59/videos/16b606ca-4f45-8d09-bafd-f2fb76861b23/output_0.mp4`;
const GEN = `${S}/generations/561c2781-1ac1-4914-8501-82ccb4669f37/2161bdb9-fd79-81c6-be04-46c5594a197b/output_0.mp4`;

// ── A the convention ──
check("A1 our output is a candidate", playCopyCandidate(OWN), true);
check("A2 a generations/ output too", playCopyCandidate(GEN), true);
check("A3 an upload too", playCopyCandidate(`${S}/uploads/u1/clip.mov`), true);
check("A4 a store reel never", playCopyCandidate(`${S}/trends/profiles/instagram_x/DgGZC_WP_jF.mp4`), false);
check("A5 a Trending copy never", playCopyCandidate(`${S}/trending/instagram/abc/0.mp4`), false);
check("A6 the agency host never", playCopyCandidate("https://ascensus-storage.adam-mgmt-pro.workers.dev/o/trends/profiles/x/y.mp4"), false);
check("A7 a picture never", playCopyCandidate(`${S}/generations/u1/g1/output_0.png`), false);
check("A8 a copy never (no copy of a copy)", playCopyCandidate(`${OWN}.play.mp4`), false);
check("A9 a root with no owner never", playCopyCandidate(`${S}/generations/x.mp4`), false);
check("A10 another host never", playCopyCandidate("https://cdn.example.com/generations/u1/g1/output_0.mp4"), false);
check("A11 the copy's URL (fragment dropped)", playCopyUrlOf(`${OWN}#t=0.5`), `${OWN}.play.mp4`);
check("A12 no URL for a non-candidate", playCopyUrlOf(`${S}/trends/media/1.mp4`), null);
check("A13 the copy's key", playCopyKeyOf("generations/u/g/output_0.mp4"), "generations/u/g/output_0.mp4.play.mp4");
check("A14 a copy is known as one", [isPlayCopy(`${OWN}.play.mp4`), isPlayCopy(`${OWN}.play.mp4?v=1`), isPlayCopy(OWN)], [true, true, false]);
check("A15 the body: deduplicated", readPlayCopiesBody({ urls: [OWN, OWN, GEN] }), [OWN, GEN]);
check("A16 the body: malformed", [readPlayCopiesBody(null), readPlayCopiesBody({ urls: [] }), readPlayCopiesBody({ urls: ["http://x/y.mp4"] }), readPlayCopiesBody({ urls: [1] })], [null, null, null, null]);
check("A17 the body: at most PLAY_ASK_MAX", [readPlayCopiesBody({ urls: Array.from({ length: PLAY_ASK_MAX }, (_, i) => `${S}/u/${i}.mp4`) })?.length, readPlayCopiesBody({ urls: Array.from({ length: PLAY_ASK_MAX + 1 }, (_, i) => `${S}/u/${i}.mp4`) })], [PLAY_ASK_MAX, null]);

// ── B the rule (the 12-14 files) ──
const f = (o: Partial<VideoFacts>): VideoFacts => ({ lateIndex: false, codec: "h264", mbps: 4, width: 720, height: 1280, ...o });
check("B1 Seedance 2.5, index at the end, 23 Mbit/s", playCopyReason(f({ lateIndex: true, mbps: 23.2 })), "its index is at the end");
check("B2 Seedance small, index at the end, 2.9 Mbit/s", playCopyReason(f({ lateIndex: true, mbps: 2.9, width: 560, height: 752 })), "its index is at the end");
check("B3 HappyWan Prime 1248×1664 at 13.9 Mbit/s", playCopyReason(f({ mbps: 13.9, width: 1248, height: 1664 })), "13.9 Mbit/s");
check("B4 H.265 at a light rate", playCopyReason(f({ codec: "hevc", mbps: 6.7 })), "hevc, not H.264");
check("B5 HappyWan 480p 3.8 Mbit/s plays as it is", playCopyReason(f({ mbps: 3.8, width: 480, height: 854 })), null);
check("B6 Wan 3.0 720p 9.6 Mbit/s plays as it is", playCopyReason(f({ mbps: 9.6 })), null);
check("B7 lip-sync 2.2 Mbit/s plays as it is", playCopyReason(f({ mbps: 2.2 })), null);
check("B8 an unread rate alone never asks for one", playCopyReason(f({ mbps: null })), null);
// the way: the late index its only fault → its own bytes moved (no re-encode); anything heavier → the light encode
const MB = 1024 * 1024;
check("B9 Wan 3.0 Prime before D2: late, 8 Mbit/s H.264 → moved", playCopyWay(f({ lateIndex: true, mbps: 8 }), 9 * MB), "move");
check("B10 late at exactly the line → moved", playCopyWay(f({ lateIndex: true, mbps: 10 }), 12 * MB), "move");
check("B11 late and 16.8 Mbit/s → encoded", playCopyWay(f({ lateIndex: true, mbps: 16.8 }), 20 * MB), "encode");
check("B12 late H.265 → encoded", playCopyWay(f({ lateIndex: true, codec: "hevc", mbps: 6.7 }), 8 * MB), "encode");
check("B13 late but past the move's size → encoded", playCopyWay(f({ lateIndex: true, mbps: 9 }), PLAY_MOVE_MAX_BYTES + 1), "encode");
check("B14 heavy with the index first → encoded", playCopyWay(f({ mbps: 13.9 }), 17 * MB), "encode");
check("B15 an unread rate → encoded (never a blind move)", playCopyWay(f({ lateIndex: true, mbps: null }), 5 * MB), "encode");

// ── C the bytes, the report, the encode ──
const box = (type: string, size: number) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setUint32(0, size);
  for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i);
  return b;
};
const cat = (...parts: [string, number][]) => {
  const out = new Uint8Array(parts.reduce((n, [, s]) => n + s, 0));
  let o = 0;
  for (const [t, s] of parts) {
    out.set(box(t, s), o);
    o += s;
  }
  return out;
};
// Seedance's layout: ftyp, uuid (C2PA), free, mdat, … moov at the end
check("C1 ftyp uuid free mdat → late", indexIsLate(cat(["ftyp", 32], ["uuid", 2000], ["free", 8], ["mdat", 4000])), true);
check("C2 ftyp moov free mdat → not late", indexIsLate(cat(["ftyp", 32], ["moov", 7315], ["free", 8], ["mdat", 100])), false);
check("C3 a head with neither → unknown", indexIsLate(cat(["ftyp", 32], ["free", 8])), null);
{
  const b = new Uint8Array(40);
  b.set(box("ftyp", 32), 0);
  b.set(box("junk", 4), 32); // a header that claims less than its own 8 bytes
  check("C4 a broken size → unknown", indexIsLate(b), null);
}
{
  // a 64-bit mdat header (size 1 + the large size) before the moov
  const b = new Uint8Array(32 + 16);
  b.set(box("ftyp", 32), 0);
  const v = new DataView(b.buffer);
  v.setUint32(32, 1);
  for (let i = 0; i < 4; i++) b[36 + i] = "mdat".charCodeAt(i);
  v.setUint32(40, 0);
  v.setUint32(44, 5_000_000_000 % 4294967296);
  check("C5 a 64-bit mdat first → late", indexIsLate(b), true);
}
const SEEDANCE_REPORT = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'https://storage.ascensuslab.com/x/output_0.mp4':
  Metadata:
    major_brand     : isom
  Duration: 00:00:11.07, start: 0.000000, bitrate: 23207 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 720x1280, 23070 kb/s, 24 fps, 24 tbr, 12288 tbn (default)
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, stereo, fltp, 128 kb/s (default)
At least one output file must be specified`;
check("C6 the report: codec, size, rate", reportFacts(SEEDANCE_REPORT), { codec: "h264", width: 720, height: 1280, mbps: 23.207 });
const HEVC_REPORT = `  Duration: 00:00:08.04, start: 0.000000, bitrate: 7984 kb/s
  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv, bt709), 1248x1664, 7850 kb/s, 24 fps, 24 tbr, 12288 tbn (default)`;
check("C7 the report: H.265", reportFacts(HEVC_REPORT), { codec: "hevc", width: 1248, height: 1664, mbps: 7.984 });
check("C8 an unreadable report", reportFacts("https://x: Connection timed out"), { codec: null, width: null, height: null, mbps: null });
const args = playCopyArgs("https://storage.ascensuslab.com/x/output_0.mp4", "mov,mp4,m4a,3gp,3g2,mj2", "/tmp/play-x/play.mp4");
const after = (flag: string) => args[args.indexOf(flag) + 1];
check("C9 the encode: index first", after("-movflags"), "+faststart");
check("C10 the encode: H.264 High, 4:2:0, the ceiling", [after("-c:v"), after("-profile:v"), after("-pix_fmt"), after("-maxrate"), after("-bufsize")], ["libx264", "high", "yuv420p", "4M", "8M"]);
check("C11 the encode: the first video and its sound only", args.filter((a, i) => args[i - 1] === "-map"), ["0:v:0", "0:a:0?"]);
check("C12 the encode: the demuxer forced, http(s) only", [after("-f"), after("-protocol_whitelist")], ["mov,mp4,m4a,3gp,3g2,mj2", "http,https,tcp,tls"]);
check("C13 the encode: the shorter side to 720, never up, even", [after("-vf"), PLAY_SCALE.includes("trunc(min(720,iw)/2)*2"), PLAY_SCALE.includes("trunc(min(720,ih)/2)*2")], [PLAY_SCALE, true, true]);
check("C14 the encode: into the temp file, never stdout", args[args.length - 1], "/tmp/play-x/play.mp4");

// ── D the players and the settle (source) ──
const src = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const lb = src("src/components/lightbox/Lightbox.tsx");
const plb = src("src/components/lightbox/PhoneLightbox.tsx");
const studio = src("src/components/studio/play/shared.tsx");
const settle = src("src/lib/wanSettle.ts");
check("D1 desktop Player plays usePlaySrc's src", /const play = usePlaySrc\(item\.url\);[\s\S]*?className="lb-vid"\s+src=\{play\.src\}/.test(lb), true);
check("D2 desktop Player: the original's poster, steered by drawn / onError", /src=\{play\.src\}\s+poster=\{item\.poster \?\? displayStillOf\(item\.url\) \?\? undefined\}[\s\S]*?onLoadedData=\{play\.drawn\}\s+onError=\{play\.onError\}/.test(lb), true);
check("D3 phone Stage plays usePlaySrc's src (videos only)", /usePlaySrc\(item\.video \? item\.url : ""\)[\s\S]*?className="plb-vid"\s+src=\{play\.src\}\s+poster=\{item\.poster \?\? displayStillOf\(item\.url\)/.test(plb), true);
check("D4 both Lightboxes ask for the videos on show and beside it", [lb, plb].map((s) => /wantPlayCopies\(videosNear\.split/.test(s)), [true, true]);
check("D5 the Studio's big video plays usePlaySrc's src", /function BigVideo[\s\S]*?const play = usePlaySrc\(url\);[\s\S]*?src=\{play\.src\}[\s\S]*?onLoadedData=\{play\.drawn\} onError=\{play\.onError\}/.test(studio), true);
check("D6 the Studio's drag keeps the original", /const drag = useMediaDrag\(url, kind, pic\)\.props;/.test(studio), true);
check("D7 no player plays item.url directly any more", [/className="lb-vid"\s+src=\{item\.url\}/.test(lb), /className="plb-vid"\s+src=\{item\.url\}/.test(plb)], [false, false]);
check("D8 the settle hands its videos over after the flip (both branches)", (settle.match(/makePlayCopiesLater\(/g) ?? []).length, 2);
check("D9 … after the row's write, never before", /warmSettledThumbs\(\[mirrored\]\);\s+\/\/ VL1[^\n]*\n\s+if \([^\n]*\) makePlayCopiesLater\(\[mirrored\]/.test(settle) && /warmSettledThumbs\(outputs\.map\(\(o\) => o\.url\)\);\s+\/\/ VL1[^\n]*\n\s+if \(run\.kind === "video"\) makePlayCopiesLater/.test(settle), true);
check("D10 the lookup is not logged", NOT_LOGGED.includes("/api/media/play"), true);
const maker = src("src/lib/playCopyServer.ts");
check("D11 the maker moves first, encodes when the move is refused or not the way", /playCopyWay\(plan\.facts, plan\.bytes\) === "move"[\s\S]*?moveMoovFirst\(whole\)[\s\S]*?if \(!bytes\) \{[\s\S]*?runFfmpeg\(playCopyArgs\(/.test(maker), true);
check("D12 the maker never writes the original's key (only the copy's, If-None-Match)", [/Key: copyKey, Body: bytes[^\n]*IfNoneMatch: "\*"/.test(maker), (maker.match(/new PutObjectCommand\(/g) ?? []).length], [true, 1]);

console.log(`\nplay-copy golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
