// NE1 (2026-12-05) — Two-pass EXIF/GPS/XMP + Apple MakerNote metadata writer via exiftool (SERVER-ONLY).
// Pass 1 establishes Make=Apple / Model and all EXIF/GPS/XMP fields.
// Pass 2 attaches the patched binary MakerNoteApple block.

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { FIXED_EXIF } from "./profiles";
import { DISPLAY_P3_ICC_BYTES } from "./icc";
import { pickSubjectArea, type RandomFn, type SynthesizedIdentity } from "./synth";

const execFileAsync = promisify(execFile);

export const exiftoolBin = (): string => process.env.EXIFTOOL_PATH?.trim() || "exiftool";

export function buildExifTags(
  identity: SynthesizedIdentity,
  width: number,
  height: number,
  rng: RandomFn = Math.random,
): Record<string, string | number> {
  const { time: t, loc, exposure: exp, device: dev } = identity;
  return {
    Model: dev.model,
    HostComputer: dev.model,
    Software: dev.software,
    LensInfo: dev.lensInfo,
    LensModel: dev.lensModel,
    ModifyDate: t.localExif,
    DateTimeOriginal: t.localExif,
    CreateDate: t.localExif,
    OffsetTime: t.offset,
    OffsetTimeOriginal: t.offset,
    OffsetTimeDigitized: t.offset,
    SubSecTimeOriginal: t.subsec,
    ExposureTime: exp.exposureTime.toFixed(9),
    ShutterSpeedValue: exp.shutterSpeed.toFixed(9),
    ISO: exp.iso,
    BrightnessValue: exp.brightness,
    SubjectArea: pickSubjectArea(width, height, rng),
    ExifImageWidth: width,
    ExifImageHeight: height,
    GPSVersionID: "2.3.0.0",
    GPSLatitude: Math.abs(loc.lat),
    GPSLatitudeRef: loc.lat >= 0 ? "N" : "S",
    GPSLongitude: Math.abs(loc.lon),
    GPSLongitudeRef: loc.lon >= 0 ? "E" : "W",
    GPSAltitude: loc.alt,
    GPSAltitudeRef: "Above Sea Level",
    GPSTimeStamp: t.utcTimeExif,
    GPSDateStamp: t.utcDateExif,
    GPSSpeed: loc.speed,
    GPSSpeedRef: "K",
    GPSImgDirection: loc.imgDirection,
    GPSImgDirectionRef: "T",
    GPSDestBearing: loc.destBearing,
    GPSDestBearingRef: "T",
    GPSHPositioningError: loc.hposError,
    "XMP-x:XMPToolkit": "XMP Core 6.0.0",
    "XMP-xmp:CreateDate": t.localExif,
    "XMP-xmp:ModifyDate": t.localExif,
    "XMP-xmp:CreatorTool": dev.software,
    ...FIXED_EXIF,
  };
}

export async function writeImageExif(
  filePath: string,
  identity: SynthesizedIdentity,
  width: number,
  height: number,
  makerNoteBytes: Buffer,
  rng: RandomFn = Math.random,
): Promise<void> {
  const bin = exiftoolBin();
  const tags = buildExifTags(identity, width, height, rng);
  // Strip any JPEG COM comment (e.g. Lavc...) alongside writing EXIF/GPS/XMP tags
  const args: string[] = ["-overwrite_original", "-q", "-q", "-m", "-Comment="];
  for (const [key, value] of Object.entries(tags)) {
    args.push(`-${key}=${value}`);
  }
  args.push(filePath);

  try {
    await execFileAsync(bin, args, { maxBuffer: 5 * 1024 * 1024, timeout: 60_000 });
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    throw new Error(`exiftool (tags) failed: ${(e.stderr || e.message || String(err)).trim().slice(0, 800)}`);
  }

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const blobPath = path.join(os.tmpdir(), `ne-mn-${stamp}.bin`);
  const iccPath = path.join(os.tmpdir(), `ne-p3-${stamp}.icc`);
  await Promise.all([fs.writeFile(blobPath, makerNoteBytes), fs.writeFile(iccPath, DISPLAY_P3_ICC_BYTES)]);
  try {
    await execFileAsync(
      bin,
      ["-overwrite_original", "-q", "-q", "-m", `-MakerNoteApple<=${blobPath}`, `-ICC_Profile<=${iccPath}`, filePath],
      { maxBuffer: 5 * 1024 * 1024, timeout: 60_000 },
    );
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    throw new Error(`exiftool (makernote/icc) failed: ${(e.stderr || e.message || String(err)).trim().slice(0, 800)}`);
  } finally {
    await Promise.all([fs.unlink(blobPath).catch(() => {}), fs.unlink(iccPath).catch(() => {})]);
  }
}

export async function backdateFile(filePath: string, utcEpochSec: number): Promise<void> {
  await fs.utimes(filePath, utcEpochSec, utcEpochSec);
}
