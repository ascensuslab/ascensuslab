// NE1 (2026-12-05) — Golden tests for NATIVE EXPORT (src/lib/nativeExport/*).
// Run: `npm run native-export:golden`
// Covers: profiles/validation, ISO 6709 unpadded formatting, IANA timezone & exposure synthesis,
// Apple MakerNote binary patching, QuickTime stsd binary patching, FFmpeg command building,
// the settings panel in the Send dialog (g: the app's dropdowns, what each key does, where the list goes),
// and an end-to-end image + video smoke test when ffmpeg & exiftool are installed locally.

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  DEFAULT_NATIVE_EXPORT_SETTINGS,
  NATIVE_EXPORT_COUNTRIES,
  citiesForCountry,
  nativeExportOfSettings,
  normalizeNativeExportSettings,
  readNativeExportRequest,
} from "../src/lib/nativeExport/profiles";
import { formatIso6709, nextImgFilename, pickExposure, pickLocation, pickTime, synthesizeIdentity } from "../src/lib/nativeExport/synth";
import { buildMakerNote } from "../src/lib/nativeExport/makernote";
import { rewriteStsdBuffer } from "../src/lib/nativeExport/signature";
import { buildAdvancedVideoCommand, buildImageCommand, buildRawVideoExtractCommand, buildStandardVideoCommand, probeExactTimeline, probeMedia, rawYuv420pFrameBytes, resolveImageSize, runFfmpeg, runFfmpegWithReversedRaw, videoEncoderArgs, videoThreadsOf } from "../src/lib/nativeExport/render";
import { buildAdvancedChain, selfOverlayCommand } from "../src/lib/nativeExport/advanced";
import { applyWaveWarp, runFfmpegWarpPipe, waveWarpPlan } from "../src/lib/nativeExport/warp";
import { nativeExportThreadsOf } from "../src/lib/ctExport/nativeDispatch";
import { NATIVE_EXPORT_FFMPEG_THREADS } from "../src/lib/nativeExport/profiles";
import { DISPLAY_P3_ICC_BYTES } from "../src/lib/nativeExport/icc";
import { runNativeExport } from "../src/lib/nativeExport/engine";
import { nativeExportMachineOf, nativeFailureText } from "../src/lib/ctExport/nativeDispatch";

const execFileAsync = promisify(execFile);

let fail = 0;
function ok(label: string, cond: unknown) {
  if (cond) {
    console.log(`  PASS  ${label}`);
  } else {
    console.error(`  FAIL  ${label}`);
    fail++;
  }
}

// Deterministic PRNG for unit checks
function seededRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// ── (a) Profiles & request validation ──
console.log("(a) profiles & validation");
ok("8 countries defined with 43 total cities", Object.keys(NATIVE_EXPORT_COUNTRIES).length === 8 && citiesForCountry("any").length === 43);
ok("normalize fills defaults on empty input", normalizeNativeExportSettings({}).country === DEFAULT_NATIVE_EXPORT_SETTINGS.country && normalizeNativeExportSettings({}).device === "iphone17promax");
ok("normalize drops mismatched city for country", normalizeNativeExportSettings({ country: "fr", city: "new-york" }).city === null);
ok("normalize keeps matching city slug", normalizeNativeExportSettings({ country: "fr", city: "Paris" }).city === "paris");
ok("nativeExportOfSettings reads characters.settings.native_export", nativeExportOfSettings({ ct_model: "Anna", native_export: { country: "fr", city: "lyon" } })?.city === "lyon");
ok("readNativeExportRequest accepts disabled", (() => { const r = readNativeExportRequest({ enabled: false }); return "ok" in r && r.ok?.enabled === false; })());
ok("readNativeExportRequest rejects invalid country", "error" in readNativeExportRequest({ enabled: true, country: "zz" }));

// ── (b) Synthesis (ISO 6709, timezone, exposure) ──
console.log("(b) synthesis");
ok("ISO 6709 is unpadded (critical for exiftool)", formatIso6709(48.8566, 2.3522, 42) === "+48.8566+2.3522+42.000/" && formatIso6709(40.7128, -74.006) === "+40.7128-74.0060/");
const parisJuly = pickTime("Europe/Paris", () => 0, Date.UTC(2026, 6, 15, 12, 0, 0));
const parisJan = pickTime("Europe/Paris", () => 0, Date.UTC(2026, 0, 15, 12, 0, 0));
ok("IANA DST offset accurate for Paris (+02:00 summer, +01:00 winter)", parisJuly.offset === "+02:00" && parisJan.offset === "+01:00");
const nyLoc = pickLocation("us", "new-york", seededRng(7));
ok("pickLocation pins New York within jitter", nyLoc.city === "New York" && Math.abs(nyLoc.lat - 40.7128) <= 0.021 && Math.abs(nyLoc.lon - -74.006) <= 0.021);
const exp = pickExposure(seededRng(11));
ok("exposure correlates within iPhone bounds", exp.iso >= 25 && exp.iso <= 1850 && exp.brightness >= 0.4 && exp.brightness <= 9.6);
ok("IMG_XXXX naming matches image/video extensions", /^IMG_\d{4}\.jpeg$/.test(nextImgFilename("image", seededRng(3))) && /^IMG_\d{4}\.mov$/.test(nextImgFilename("video", seededRng(3))));

// ── (c) Binary Apple MakerNote patching ──
console.log("(c) MakerNote binary patching");
for (const tpl of ["iphone16pro", "iphone17pro"] as const) {
  const mn = buildMakerNote(tpl, seededRng(99));
  ok(`MakerNote ${tpl} patches runtime, accel, photoId cleanly`, mn.patched.runtime && mn.patched.accel && mn.patched.photoId && mn.bytes.subarray(0, 10).toString("ascii") === "Apple iOS\0");
  ok(`MakerNote ${tpl} embeds generated UUID`, mn.bytes.includes(Buffer.from(mn.photoId, "ascii")));
}

// ── (d) Binary QuickTime stsd signature patching ──
console.log("(d) QuickTime stsd signature patching");
{
  // Construct minimal moov -> trak -> mdia -> minf -> stbl -> stsd -> avc1 entry (86 bytes)
  const entry = Buffer.alloc(86, 0);
  entry.writeUInt32BE(86, 0);
  entry.write("avc1", 4, "ascii");
  entry.write("FFMP", 20, "ascii");
  const lavc = "Lavc60.31.102 libx264";
  entry[50] = lavc.length;
  entry.write(lavc, 51, "ascii");

  const stsd = Buffer.alloc(16 + entry.length, 0);
  stsd.writeUInt32BE(stsd.length, 0);
  stsd.write("stsd", 4, "ascii");
  stsd.writeUInt32BE(1, 12);
  entry.copy(stsd, 16);

  const wrap = (typ: string, child: Buffer): Buffer => {
    const b = Buffer.alloc(8 + child.length, 0);
    b.writeUInt32BE(b.length, 0);
    b.write(typ, 4, "ascii");
    child.copy(b, 8);
    return b;
  };
  const moov = wrap("moov", wrap("trak", wrap("mdia", wrap("minf", wrap("stbl", stsd)))));
  const changed = rewriteStsdBuffer(moov);
  const stsdOff = moov.indexOf(Buffer.from("avc1", "ascii")) - 4;
  ok("stsd rewrites FFMP/Lavc -> appl/H.264", changed === 1 && moov.subarray(stsdOff + 20, stsdOff + 24).toString("ascii") === "appl" && moov[stsdOff + 50] === 5 && moov.subarray(stsdOff + 51, stsdOff + 56).toString("ascii") === "H.264");
  ok("second pass is idempotent (0 changes)", rewriteStsdBuffer(moov) === 0);
}

// ── (e) FFmpeg command builders (macOS vs Linux) ──
console.log("(e) FFmpeg command builders");
ok("macOS selects h264_videotoolbox; Linux selects libx264", videoEncoderArgs(7500, "darwin").encoder === "h264_videotoolbox" && videoEncoderArgs(7500, "linux").encoder === "libx264");
const id = synthesizeIdentity({ country: "fr", city: "paris", device: "iphone17promax" }, seededRng(5));
const probe = { width: 1080, height: 1920, codedWidth: 1080, codedHeight: 1920, rotation: 0, duration: 5.0, hasAudio: true };
const imgCmd = buildImageCommand("/in.png", "/out.jpeg", probe, seededRng(5));
ok("image command uses mjpeg -q:v 2, -map_metadata -1, +bitexact, and Display P3 colorspace", imgCmd.argv.includes("mjpeg") && imgCmd.argv.includes("-map_metadata") && imgCmd.argv.includes("+bitexact") && imgCmd.argv.some((a) => a.includes("primaries=smpte432")));
ok("resolveImageSize snaps 896x1200 -> 3024x4032, 1080x1920 -> 2268x4032, 1024x1024 -> 3024x3024, keeps >=3024 untouched", (() => {
  const p = resolveImageSize({ width: 896, height: 1200 });
  const r = resolveImageSize({ width: 1080, height: 1920 });
  const sq = resolveImageSize({ width: 1024, height: 1024 });
  const hi = resolveImageSize({ width: 4284, height: 5712 });
  return p.width === 3024 && p.height === 4032 && r.width === 2268 && r.height === 4032 && sq.width === 3024 && sq.height === 3024 && hi.width === 4284 && hi.height === 5712;
})());
ok("Display P3 ICC profile embedded (536 bytes, acsp signature)", DISPLAY_P3_ICC_BYTES.length === 536 && DISPLAY_P3_ICC_BYTES.subarray(36, 40).toString("ascii") === "acsp");
const vidCmd = buildStandardVideoCommand("/in.mp4", "/out.mov", probe, id, { platform: "instagram-reel", osPlatform: "linux" }, seededRng(5));
ok("standard video command sets QuickTime brand, metadata keys, libx264 on Linux", vidCmd.argv.includes("qt  ") && vidCmd.argv.includes("libx264") && vidCmd.argv.some((a) => a.startsWith("com.apple.quicktime.location.ISO6709=+48.")));
const advCmd = buildAdvancedVideoCommand("/in.mp4", "/out.mov", probe, id, { platform: "original", removeAudio: true, osPlatform: "linux" }, seededRng(5));
ok("advanced video command uses -noautorotate, -filter_complex, -an when removeAudio", advCmd.argv.includes("-noautorotate") && advCmd.argv.includes("-filter_complex") && advCmd.argv.includes("-an"));

// ── (e1) NE2: video memory no longer depends on the host's cores or the clip's length ──
console.log("(e1) bounded video memory");
const T = String(NATIVE_EXPORT_FFMPEG_THREADS);
const threadsOk = (argv: string[]) => !argv.some((a, i) => a === "-threads" && argv[i + 1] === "0") && argv.filter((a, i) => a === "-threads" && argv[i + 1] === T).length === 2 && argv.includes("-filter_threads") && argv.includes("-filter_complex_threads");
ok("standard + advanced video commands: no \"-threads 0\", fixed decoder/encoder/filter threads", NATIVE_EXPORT_FFMPEG_THREADS === 2 && threadsOk(vidCmd.argv) && threadsOk(advCmd.argv) && vidCmd.argv.indexOf("-threads") < vidCmd.argv.indexOf("-i"));
ok("photo command unchanged by NE2 (no thread options added)", !imgCmd.argv.includes("-threads") && !imgCmd.argv.includes("-filter_threads") && imgCmd.argv.slice(1, 7).join(" ") === "-nostdin -v error -thread_queue_size 512 -i");
ok("raw extract decodes the first video stream to yuv420p rawvideo with fixed threads, in the coded orientation", (() => { const c = buildRawVideoExtractCommand("/in.mp4", "/r.yuv"); return c.includes("rawvideo") && c.includes("0:v:0") && c.includes("yuv420p") && c.includes("passthrough") && c.includes(T) && c.indexOf("-noautorotate") > -1 && c.indexOf("-noautorotate") < c.indexOf("-i"); })());
ok("raw yuv420p frame size (even and odd sizes)", rawYuv420pFrameBytes(720, 1280) === 1382400 && rawYuv420pFrameBytes(3, 3) === 9 + 2 * 4);

// ── (e3) NE3: the self-overlay is the head of the advanced pass (one encode), threads follow the machine ──
console.log("(e3) the wave warp in the engine, self-overlay orientation, threads per machine");
const tl30 = { timeBase: [1, 15360] as [number, number], step: 512, frames: 150 };
const advSplit = buildAdvancedVideoCommand("/in.mp4", "/out.mov", { ...probe, fps: 30 }, id, { osPlatform: "linux", timeline: tl30 }, seededRng(9));
const advOne = buildAdvancedVideoCommand("/in.mp4", "/out.mov", { ...probe, fps: 30 }, id, { osPlatform: "linux" }, seededRng(9));
const advMute = buildAdvancedVideoCommand("/in.mp4", "/out.mov", { ...probe, fps: 30 }, id, { osPlatform: "linux", timeline: tl30, removeAudio: true }, seededRng(9));
const fcOf = (argv: string[]) => argv[argv.indexOf("-filter_complex") + 1];
const chainParts = buildAdvancedChain(1080, 1920, 0, seededRng(4));
ok("the chain's split puts it back together exactly (maps + pre + geq + post + tail)", chainParts.chain === chainParts.split.maps + [chainParts.split.pre, chainParts.split.geq, ...chainParts.split.post].join(",") + chainParts.split.tail && chainParts.split.pre.endsWith("hflip") && chainParts.split.geq.startsWith("geq=") && chainParts.split.post[0].startsWith("setpts=") && chainParts.split.wave.periods.length === 4);
ok("a timeline → a split; none → the single-pass command only, same argv and choices either way", !!advSplit.split && advOne.split === null && JSON.stringify(advSplit.argv) === JSON.stringify(advOne.argv) && JSON.stringify(advSplit.chosen) === JSON.stringify(advOne.chosen));
ok("pre: the chain up to the hflip, raw yuv420p frames on stdout, every frame passed through", (() => {
  const pre = advSplit.split!.pre;
  return fcOf(pre).startsWith("[0:v]format=yuv420p,") && fcOf(pre).endsWith("hflip,format=yuv420p[_pre]") && !fcOf(pre).includes("geq") && pre.includes("-noautorotate") && pre.at(-1) === "pipe:1" && pre.includes("passthrough") && pre.includes("rawvideo");
})());
ok("post: raw frames on stdin with the source's own pts back (settb), the rest of the chain, the audio from the source, the single pass's output options", (() => {
  const post = advSplit.split!.post;
  const fc = fcOf(post);
  const tailOf = (argv: string[]) => argv.slice(argv.indexOf("-r"));
  return post.slice(post.indexOf("-f"), post.indexOf("pipe:0") + 1).join(" ") === "-f rawvideo -pix_fmt yuv420p -video_size 1080x1920 -framerate 15360/512 -i pipe:0" && fc.includes("[0:v]settb=1/15360,setpts=") && !fc.includes("geq=lum='p(") && fc.endsWith("[_out]") && post.includes("1:a:0") && JSON.stringify(tailOf(post)) === JSON.stringify(tailOf(advSplit.argv)) && post.includes("atempo=" + Number(advSplit.chosen.atempo).toFixed(4) + ",volume=" + Number(advSplit.chosen.volume).toFixed(4));
})());
ok("post without audio: no second input, -an", advMute.split!.post.filter((a) => a === "-i").length === 1 && advMute.split!.post.includes("-an") && !advMute.split!.post.includes("1:a:0"));
ok("self-overlay + its raw extract read the CODED orientation (-noautorotate before -i), threads given", (() => {
  const c = selfOverlayCommand("ffmpeg", "/in.mp4", "/b.mp4", { width: 1920, height: 1080, fps: 30 }, undefined, 3);
  const x = buildRawVideoExtractCommand("/in.mp4", "/r.yuv");
  return c.indexOf("-noautorotate") > -1 && c.indexOf("-noautorotate") < c.indexOf("/in.mp4") && c.includes("1920x1080") && c.filter((a) => a === "3").length === 4 && !c.some((a) => /reverse|split/.test(a)) && x.indexOf("-noautorotate") > -1 && x.indexOf("-noautorotate") < x.indexOf("-i");
})());
ok("threads: default NATIVE_EXPORT_FFMPEG_THREADS, a whole 1..8 taken, anything else ignored", videoThreadsOf() === NATIVE_EXPORT_FFMPEG_THREADS && videoThreadsOf(1) === 1 && videoThreadsOf(4) === 4 && videoThreadsOf(0) === NATIVE_EXPORT_FFMPEG_THREADS && videoThreadsOf(2.5) === NATIVE_EXPORT_FFMPEG_THREADS && videoThreadsOf(64) === NATIVE_EXPORT_FFMPEG_THREADS);
ok("threads reach every place of a video command (decoder, filters, encoder)", (() => {
  const c4 = buildStandardVideoCommand("/in.mp4", "/out.mov", probe, id, { osPlatform: "linux", threads: 4 }, seededRng(5)).argv;
  const a1 = buildAdvancedVideoCommand("/in.mp4", "/out.mov", probe, id, { osPlatform: "linux", threads: 1 }, seededRng(5)).argv;
  const x3 = buildRawVideoExtractCommand("/in.mp4", "/r.yuv", 3);
  const n = (argv: string[], flag: string, v: string) => argv.filter((a, i) => a === flag && argv[i + 1] === v).length;
  return n(c4, "-threads", "4") === 2 && n(c4, "-filter_threads", "4") === 1 && n(c4, "-filter_complex_threads", "4") === 1 && n(a1, "-threads", "1") === 2 && n(x3, "-threads", "3") === 1;
})());
ok("threads never change a video's choices (same rng → same chosen)", JSON.stringify(buildStandardVideoCommand("/in.mp4", "/o.mov", probe, id, { platform: "instagram-reel", osPlatform: "linux", threads: 1 }, seededRng(5)).chosen) === JSON.stringify(vidCmd.chosen));
ok("machine: images small-2x, plain video medium-1x, advanced video medium-2x", nativeExportMachineOf("image", { advanced: true }) === "small-2x" && nativeExportMachineOf("image", { advanced: false }) === "small-2x" && nativeExportMachineOf("video", { advanced: false }) === "medium-1x" && nativeExportMachineOf("video", { advanced: true }) === "medium-2x");
ok("threads per machine: 2 everywhere (nothing measured beat it)", [nativeExportThreadsOf(undefined), nativeExportThreadsOf(0.5), nativeExportThreadsOf(1), nativeExportThreadsOf(2), nativeExportThreadsOf(8)].join(",") === "2,2,2,2,2");
const taskSrc = await fs.readFile(new URL("../src/trigger/ctNativeExport.ts", import.meta.url), "utf8");
ok("ct-native-export task sets a machine (not the 0.5 GB default) and retries an OOM on a bigger one", /machine:\s*"medium-1x"/.test(taskSrc) && /outOfMemory:\s*\{\s*machine:\s*"medium-2x"\s*\}/.test(taskSrc));

// ── (e2) NE2: the Lab says why a run died when the task never wrote metadata.error ──
console.log("(e2) failure text of a killed run");
ok("metadata.error wins when the task wrote it", nativeFailureText("FAILED", "ffmpeg failed: boom", { message: "x" }) === "ffmpeg failed: boom");
ok("an OOM-killed run says it ran out of memory (not the bare fallback)", /ran out of memory/.test(nativeFailureText("CRASHED", undefined, { name: "TASK_PROCESS_OOM_KILLED", message: "Your run was terminated due to exceeding the machine's memory limit." })) && /ran out of memory/.test(nativeFailureText("FAILED", "", { message: "Process exited with code -1 after signal SIGKILL." })));
ok("a timed-out run says it took too long", /took too long/.test(nativeFailureText("TIMED_OUT", undefined, null)));
ok("another run error is shown with its message", nativeFailureText("FAILED", undefined, { message: "Something odd" }) === "Native export failed: Something odd");
ok("a crash with no error at all still names the crash", nativeFailureText("CRASHED", undefined, null) === "Native export crashed on the worker." && nativeFailureText("FAILED", undefined, null) === "Native export failed.");

// ── (f) Live local smoke test (ffmpeg + exiftool) ──
async function toolAvailable(bin: string): Promise<boolean> {
  try {
    await execFileAsync(bin, ["-version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

const hasFfmpeg = await toolAvailable(process.env.FFMPEG_PATH || "ffmpeg");
const hasExiftool = await (async () => {
  try {
    await execFileAsync(process.env.EXIFTOOL_PATH || "exiftool", ["-ver"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
})();

if (hasFfmpeg && hasExiftool) {
  console.log("(f) live ffmpeg + exiftool smoke test");
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ne-golden-"));
  try {
    const srcPng = path.join(tmp, "sample.png");
    const srcMp4 = path.join(tmp, "sample.mp4");
    const outDir = path.join(tmp, "out");
    await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=896x1200:rate=1", "-frames:v", "1", srcPng]);
    await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x480:rate=30:duration=1.2", "-f", "lavfi", "-i", "sine=frequency=440:duration=1.2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", srcMp4]);

    const imgRes = await runNativeExport(srcPng, outDir, "image", { country: "fr", city: "paris", device: "iphone17promax" });
    const { stdout: imgExif } = await execFileAsync("exiftool", ["-j", "-Make", "-Model", "-GPSLatitude", "-GPSLongitude", "-MakerNoteVersion", "-ImageSize", "-ExifImageWidth", "-ExifImageHeight", "-ProfileDescription", "-ProfileCMMType", "-ColorSpace", "-Comment", imgRes.outputPath]);
    const imgMeta = (JSON.parse(imgExif) as Record<string, unknown>[])[0] ?? {};
    ok("live image output carries Apple Make/Model, Paris GPS, and Apple MakerNote", imgMeta.Make === "Apple" && imgMeta.Model === "iPhone 17 Pro Max" && typeof imgMeta.GPSLatitude === "string" && imgMeta.MakerNoteVersion !== undefined);
    ok("live image output is 3024x4032 (matching EXIF dims), Display P3 ICC, Uncalibrated ColorSpace, and zero Lavc Comment", imgMeta.ImageSize === "3024x4032" && imgMeta.ExifImageWidth === 3024 && imgMeta.ExifImageHeight === 4032 && imgMeta.ProfileDescription === "Display P3" && imgMeta.ProfileCMMType === "Apple Computer Inc." && imgMeta.ColorSpace === "Uncalibrated" && imgMeta.Comment === undefined);

    // NE2: the reversed raw stream really plays the frames backwards (3 flat frames 16/26/36 → 36/26/16)
    const rawIn = path.join(tmp, "fwd.yuv");
    const rawOut = path.join(tmp, "rev.yuv");
    const fb = rawYuv420pFrameBytes(4, 4);
    await fs.writeFile(rawIn, Buffer.concat([16, 26, 36].map((v) => Buffer.alloc(fb, v))));
    await runFfmpegWithReversedRaw(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-video_size", "4x4", "-framerate", "30", "-i", "pipe:0", "-f", "rawvideo", rawOut], rawIn, fb);
    const rev = await fs.readFile(rawOut);
    ok("runFfmpegWithReversedRaw streams the frames last-first", rev.length === 3 * fb && rev[0] === 36 && rev[fb] === 26 && rev[2 * fb] === 16);

    const advRes = await runNativeExport(srcMp4, outDir, "video", { country: "us", city: "new-york", device: "iphone17pro", advanced: true, selfOverlay: true });
    const { stdout: advProbe } = await execFileAsync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height", "-of", "json", advRes.outputPath]);
    const advStream = ((JSON.parse(advProbe) as { streams?: Record<string, unknown>[] }).streams ?? [])[0] ?? {};
    const leftovers = (await fs.readdir(outDir)).filter((f) => f.startsWith(".ne-"));
    ok("live advanced + self-overlay video exports (h264 320x480 .mov, signature patched, no temp files left, warp in the engine)", advStream.codec_name === "h264" && advStream.width === 320 && advStream.height === 480 && advRes.signatureEntries >= 1 && leftovers.length === 0 && advRes.params.wave_warp === "engine");

    // NE3: the engine's wave warp = ffmpeg's geq, byte for byte (but the last bit of a sine), on a real-looking frame
    const wFrame = path.join(tmp, "w.yuv");
    const wGeq = path.join(tmp, "wgeq.yuv");
    await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=1", "-frames:v", "1", "-pix_fmt", "yuv420p", "-f", "rawvideo", wFrame]);
    const wParts = buildAdvancedChain(320, 240, 0, seededRng(33)).split;
    await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-video_size", "320x240", "-i", wFrame, "-vf", wParts.geq, "-f", "rawvideo", wGeq]);
    const [wIn, wRef] = [await fs.readFile(wFrame), await fs.readFile(wGeq)];
    const wOut = Buffer.alloc(wIn.length);
    applyWaveWarp(waveWarpPlan(320, 240, wParts.wave), wIn, wOut);
    // inside each plane: off by at most 1 (the last bit of a sine). On the plane's border ffmpeg ≥ 6 samples the edge
    // differently from the worker's ffmpeg 5.1 (where the border matches too — measured on the VPS, docs NE3), so the
    // border is only counted here.
    let wDiff = 0;
    let wMax = 0;
    let wBorder = 0;
    const planesW = [[320, 240, 0], [160, 120, 76800], [160, 120, 96000]] as const;
    for (const [pw, ph, off] of planesW) {
      for (let y = 0; y < ph; y++) {
        for (let x = 0; x < pw; x++) {
          const d = Math.abs(wOut[off + y * pw + x] - wRef[off + y * pw + x]);
          if (!d) continue;
          if (x === 0 || y === 0 || x >= pw - 1 || y >= ph - 1) wBorder++;
          else {
            wDiff++;
            wMax = Math.max(wMax, d);
          }
        }
      }
    }
    ok(`engine wave warp = ffmpeg geq inside the planes (${wDiff} of ${wOut.length} bytes off by ${wMax}; border ${wBorder})`, wOut.length === wRef.length && wMax <= 1 && wDiff / wOut.length < 0.001 && wBorder / wOut.length < 0.005);

    // NE3: the split export (pre → warp → post) = the single-pass command, on a clip with an exact timeline
    const tlSample = await probeExactTimeline(srcMp4);
    const sInfo = await probeMedia(srcMp4);
    const sId = synthesizeIdentity({ country: "us", city: "new-york", device: "iphone17pro" }, seededRng(41));
    const sOne = path.join(tmp, "one.mov");
    const sTwo = path.join(tmp, "two.mov");
    const cOne = buildAdvancedVideoCommand(srcMp4, sOne, sInfo, sId, { osPlatform: "linux", timeline: tlSample }, seededRng(42));
    const cTwo = buildAdvancedVideoCommand(srcMp4, sTwo, sInfo, sId, { osPlatform: "linux", timeline: tlSample }, seededRng(42));
    ok("exact timeline found on an ffmpeg-made 30 fps clip", !!tlSample && tlSample.frames === 36 && tlSample.timeBase[1] / (tlSample.step * tlSample.timeBase[0]) === 30);
    await runFfmpeg(cOne.argv);
    const piped = await runFfmpegWarpPipe(cTwo.split!.pre, cTwo.split!.post, waveWarpPlan(cTwo.split!.width, cTwo.split!.height, cTwo.split!.wave));
    const { stderr: sPsnr } = await execFileAsync("ffmpeg", ["-nostdin", "-i", sOne, "-i", sTwo, "-lavfi", "[0:v][1:v]psnr", "-f", "null", "-"]);
    const sAvg = Number(/average:([\d.]+|inf)/.exec(sPsnr)?.[1]?.replace("inf", "99") ?? 0);
    const streamsOf = async (f: string) => (await execFileAsync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=codec_type,codec_name,width,height,nb_read_frames", "-of", "csv=p=0", f])).stdout.trim();
    const [one, two] = [await streamsOf(sOne), await streamsOf(sTwo)];
    ok(`split export = single pass (PSNR ${sAvg.toFixed(1)} dB ≥ 45, same streams and frame count: ${two.replace(/\n/g, " | ")})`, sAvg >= 45 && one === two && piped.frames === 36);
    const vfrMp4 = path.join(tmp, "vfr.mp4");
    await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", srcMp4, "-vf", "select=not(eq(n\\,5))", "-fps_mode", "passthrough", "-c:v", "libx264", "-an", vfrMp4]);
    ok("an irregular timeline → no split (the single-pass command)", (await probeExactTimeline(vfrMp4)) === null);

    // NE3: a ROTATED phone clip (display matrix 90°) with the self-overlay is turned once, like without it — the old
    // separate blend pass autorotated, then the advanced pass turned it again (sideways). Same rng → same choices, so the
    // two outputs differ only by the 5 % reversed overlay of a still clip (PSNR high); a double turn would be ~10 dB.
    const stillPng = path.join(tmp, "still.png");
    const stillMp4 = path.join(tmp, "still.mp4");
    const rotMp4 = path.join(tmp, "rotated.mp4");
    await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x480:rate=1", "-frames:v", "1", stillPng]);
    await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-loop", "1", "-i", stillPng, "-t", "1.2", "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", stillMp4]);
    const rotated = await execFileAsync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-display_rotation:v:0", "90", "-i", stillMp4, "-c", "copy", rotMp4]).then(() => true, () => false);
    if (rotated && (await probeMedia(rotMp4)).rotation !== 0) {
      const rotSettings = { country: "us", city: "new-york", device: "iphone17pro", advanced: true } as const;
      const withOv = await runNativeExport(rotMp4, path.join(tmp, "rot-ov"), "video", { ...rotSettings, selfOverlay: true }, seededRng(21));
      const without = await runNativeExport(rotMp4, path.join(tmp, "rot-plain"), "video", { ...rotSettings, selfOverlay: false }, seededRng(21));
      const { stderr: psnrLog } = await execFileAsync("ffmpeg", ["-nostdin", "-i", withOv.outputPath, "-i", without.outputPath, "-lavfi", "[0:v][1:v]psnr", "-f", "null", "-"]);
      const avg = Number(/average:([\d.]+|inf)/.exec(psnrLog)?.[1]?.replace("inf", "99") ?? 0);
      const [p1, p2] = [await probeMedia(withOv.outputPath), await probeMedia(without.outputPath)];
      ok(`live rotated clip + self-overlay is turned like without it (PSNR ${avg.toFixed(1)} dB ≥ 30, same size)`, avg >= 30 && p1.codedWidth === p2.codedWidth && p1.codedHeight === p2.codedHeight && p1.rotation === p2.rotation);
    } else {
      console.log("     (rotated-clip check skipped: this ffmpeg cannot set a display rotation)");
    }

    const vidRes = await runNativeExport(srcMp4, outDir, "video", { country: "us", city: "new-york", device: "iphone17pro" });
    const { stdout: vidExif } = await execFileAsync("exiftool", ["-j", "-Make", "-Model", "-CompressorName", "-VendorID", "-GPSCoordinates", vidRes.outputPath]);
    const vidMeta = (JSON.parse(vidExif) as Record<string, unknown>[])[0] ?? {};
    ok("live video output carries Apple Make/Model, appl/H.264 signature, and GPSCoordinates", vidMeta.Make === "Apple" && vidMeta.Model === "iPhone 17 Pro" && vidMeta.CompressorName === "H.264" && vidRes.signatureEntries >= 1 && typeof vidMeta.GPSCoordinates === "string");
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
} else {
  console.log("(f) live smoke test skipped (ffmpeg/exiftool not on PATH)");
}

// ── (g) CTM1: the settings panel — the app's dropdowns, the dialog's keys while one is open, the list's place ──
console.log("(g) the panel in the Send dialog");
{
  const read = (f: string) => fs.readFile(new URL(`../src/${f}`, import.meta.url), "utf8");
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { NativeExportFields, moreSummary, platformOption } = await import("../src/components/ctExport/NativeExportFields");
  const { NATIVE_EXPORT_PLATFORM_LIST } = await import("../src/lib/nativeExport/profiles");
  const { ctDialogDoes } = await import("../src/components/ctExport/dialogKeys");
  const { menuKeyTo, menuTypeTo } = await import("../src/components/blueprints/menuKeys");
  const { popFitOf } = await import("../src/components/ui/popFit");
  const on = { ...DEFAULT_NATIVE_EXPORT_SETTINGS, enabled: true };
  const draw = (value: typeof on) => renderToStaticMarkup(h(NativeExportFields, { value, hasVideo: false, onChange: () => {} }));
  const rest = draw(on);
  const open = draw({ ...on, platform: "instagram-reel", advanced: true });

  // (was: the native selects' --m-solid background, NE1b's dark-mode readability)
  const src = await read("components/ctExport/NativeExportFields.tsx");
  ok("no native <select> in the panel: source and render", !/<(select|option)\b/.test(src) && !/<(select|option)\b/.test(rest + open));
  const css = await read("components/ctExport/ctExport.css");
  const bp = await read("components/blueprints/blueprints.css");
  const ne = css.slice(css.indexOf("/* NE1 (2026-12-05)"));
  ok("dark-mode readability: theme tokens only in the panel (no --m-bg, no hex, no white fallback), no select rule left", ne.length > 500 && !css.includes("--m-bg") && !/#[0-9a-f]{3,8}\b/i.test(ne) && !/\bselect\b/.test(ne.replace(/user-select/g, "")));
  ok("the open list: the theme's ink on its denser panel, the focused row lit", bp.includes(".bp-menu.bp-field{min-width:0;background:var(--m-panel-2);") && /\.bp-menu\{[^}]*color:var\(--m-ink\)/.test(bp) && bp.includes(".bp-menu.bp-field button:focus{outline:none;box-shadow:none;background:var(--m-sel)}"));
  ok("every page the dialog opens on loads the dropdown's stylesheet, before the panel's", (await Promise.all(["feed", "saved", "o/[labId]"].map((d) => read(`app/(app)/${d}/page.tsx`)))).every((x) => x.includes('import "@/components/blueprints/blueprints.css"') && x.indexOf("blueprints.css") < x.indexOf('import "@/components/ctExport/ctExport.css"')));

  const hooks = (html: string) => [...html.matchAll(/data-ct-ne="(\w+)"/g)].map((m) => m[1]).join();
  ok("the hooks, in order", hooks(rest) === "country,city,device,more" && hooks(open) === "country,city,device,more,platform,advanced,selfOverlay,removeAudio");
  ok("each dropdown is a button named by its label and its value, and no <label> wraps one", (() => {
    const b = [...open.matchAll(/<button[^>]*aria-haspopup="listbox"[^>]*>/g)].map((m) => m[0]);
    return b.length === 4 && b.every((x) => { const [l, own] = (/aria-labelledby="([^"]+)"/.exec(x)?.[1] ?? "").split(" "); return !!own && x.includes(`id="${own}"`) && open.includes(`<span id="${l}">`) && !x.includes("aria-label="); }) && ![...open.matchAll(/<label[\s\S]*?<\/label>/g)].some((m) => m[0].includes("<button"));
  })());
  ok("a publish target: its name, its size as the note", JSON.stringify(NATIVE_EXPORT_PLATFORM_LIST.map(platformOption).map((o) => [o.value, o.label, o.note ?? null])) === JSON.stringify([["original", "Original size", null], ["instagram-reel", "Instagram Reel", "1080×1920"], ["tiktok", "TikTok", "1080×1920"], ["facebook-reel", "Facebook Reel", "1080×1920"], ["snapchat", "Snapchat", "1080×1920"], ["youtube-1080p", "YouTube 1080p", "1920×1080"], ["x-twitter", "X / Twitter", "1920×1080"], ["youtube-4k", "YouTube 4K", "3840×2160"]]));
  ok("More settings closed says what is not a default", moreSummary(on) === "" && moreSummary({ ...on, country: "fr" }) === "" && moreSummary({ ...on, platform: "tiktok", advanced: true, selfOverlay: false, removeAudio: true }) === "TikTok · Enhanced video · No blend · No audio");

  // the dialog's keys
  const does = (key: string, listOpen: boolean, where: "list" | "trigger" | "control" | "page", x: { repeat?: boolean; composing?: boolean } = {}) => ctDialogDoes({ key, listOpen, on: where, ...x });
  ok("a list open: Enter picks (its option's own), Esc is the list's", does("Enter", true, "list") === "own" && does("Escape", true, "list") === "list" && does("Escape", true, "page") === "list");
  ok("a list open: no key from anywhere sends or cancels", (["list", "trigger", "control", "page"] as const).every((w) => ["Enter", "Escape", " ", "Tab", "ArrowDown", "a"].every((k) => [false, true].every((repeat) => !["primary", "cancel"].includes(does(k, true, w, { repeat }))))) && does("Enter", true, "control") === "swallow");
  ok("no list open: as before — Enter sends from the page, a control keeps its own, Esc cancels, the rest passes", does("Enter", false, "page") === "primary" && does("Enter", false, "control") === "own" && does("Enter", false, "trigger") === "own" && does("Escape", false, "control") === "cancel" && does("Enter", false, "page", { composing: true }) === "none" && does("a", false, "page") === "none");
  ok("a held Enter on a dropdown does nothing more", does("Enter", false, "trigger", { repeat: true }) === "swallow" && does("Enter", true, "list", { repeat: true }) === "swallow");
  const dlg = await read("components/ctExport/CtDialog.tsx");
  ok("the dialog's listeners are registered once (before an open list's own, whatever the page re-renders), and a press that closed a list is not the scrim's Cancel", (() => {
    const eff = dlg.slice(dlg.indexOf("const listOpen = () =>"), dlg.indexOf("// focus goes back to what opened"));
    return eff.includes('window.addEventListener("keydown", onKey, true)') && eff.includes('window.addEventListener("pointerdown", onDown, true)') && eff.includes("}, [inline]);") && dlg.includes("if (!listWasOpen.current) return onAnswer(null);");
  })());

  // the open list's keys and place
  ok("↑ ↓ Home End move and stop at the ends", [menuKeyTo("ArrowDown", 0, 4), menuKeyTo("ArrowDown", 3, 4), menuKeyTo("ArrowUp", 0, 4), menuKeyTo("Home", 2, 4), menuKeyTo("End", 0, 4), menuKeyTo("a", 0, 4)].join() === "1,3,0,0,3,");
  const names = ["United States", "France", "United Kingdom", "Germany"];
  ok("typing finds; the same letter goes on to the next", menuTypeTo(names, "united k", 0) === 2 && menuTypeTo(names, "u", 0) === 2 && menuTypeTo(names, "u", 2) === 0 && menuTypeTo(names, "z", 0) === -1);
  const fit = (top: number, natural: number, viewport = 800) => JSON.stringify(popFitOf({ anchorTop: top, anchorBottom: top + 28, natural, tallest: 340, viewport }));
  ok("the list: under its button when it fits, above when not, held to the room when neither fits", fit(300, 200) === '{"top":332,"maxHeight":340}' && fit(700, 200) === '{"top":496,"maxHeight":340}' && fit(160, 900, 330) === '{"top":8,"maxHeight":148}' && fit(100, 900, 330) === '{"top":132,"maxHeight":190}');
  const bits = await read("components/blueprints/bits.tsx");
  ok("the list's layer is over the dialog's scrim (95 > 90); every other Menu keeps 60", bits.includes("const FIELD_Z = 95;") && (await read("app/rs.css")).includes(".rs-modal-ov{position:fixed;inset:0;z-index:90;") && (await read("components/ui/AnchoredPop.tsx")).includes("z = 60,"));
}

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
