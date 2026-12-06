// NE1 (2026-12-05) — Golden tests for NATIVE EXPORT (src/lib/nativeExport/*).
// Run: `npm run native-export:golden`
// Covers: profiles/validation, ISO 6709 unpadded formatting, IANA timezone & exposure synthesis,
// Apple MakerNote binary patching, QuickTime stsd binary patching, FFmpeg command building,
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
import { buildAdvancedVideoCommand, buildImageCommand, buildRawVideoExtractCommand, buildStandardVideoCommand, rawYuv420pFrameBytes, resolveImageSize, runFfmpegWithReversedRaw, videoEncoderArgs } from "../src/lib/nativeExport/render";
import { selfOverlayCommand } from "../src/lib/nativeExport/advanced";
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
const ctCss = await fs.readFile(new URL("../src/components/ctExport/ctExport.css", import.meta.url), "utf8");
ok("ctExport.css uses --m-solid (not missing --m-bg) on Native Export selects for dark mode readability", !ctCss.includes("--m-bg") && ctCss.includes(".ct-ne-field select{") && ctCss.includes("background:var(--m-solid,#fff)") && ctCss.includes(".ct-ne-field select option{background:var(--m-solid,#fff);color:var(--m-ink)}"));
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
const ovCmd = selfOverlayCommand("ffmpeg", "/in.mp4", "/blend.mp4", { width: 720, height: 1280, fps: 30 });
ok("self-overlay reads the reversed copy from pipe:0 (no in-RAM reverse/split), same alpha/encoder", !ovCmd.some((a) => /reverse|split/.test(a)) && ovCmd.includes("pipe:0") && ovCmd.includes("720x1280") && ovCmd.some((a) => a.includes("colorchannelmixer=aa=0.0500")) && ovCmd.includes("-crf") && ovCmd.includes("18") && threadsOk(ovCmd));
ok("raw extract decodes the first video stream to yuv420p rawvideo with fixed threads", (() => { const c = buildRawVideoExtractCommand("/in.mp4", "/r.yuv"); return c.includes("rawvideo") && c.includes("0:v:0") && c.includes("yuv420p") && c.includes("passthrough") && c.includes(T); })());
ok("raw yuv420p frame size (even and odd sizes)", rawYuv420pFrameBytes(720, 1280) === 1382400 && rawYuv420pFrameBytes(3, 3) === 9 + 2 * 4);
ok("machine: medium-1x by default, medium-2x for an advanced video", nativeExportMachineOf("image", { advanced: true }) === "medium-1x" && nativeExportMachineOf("video", { advanced: false }) === "medium-1x" && nativeExportMachineOf("video", { advanced: true }) === "medium-2x");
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
    ok("live advanced + self-overlay video exports (h264 320x480 .mov, signature patched, no temp files left)", advStream.codec_name === "h264" && advStream.width === 320 && advStream.height === 480 && advRes.signatureEntries >= 1 && leftovers.length === 0);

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

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
