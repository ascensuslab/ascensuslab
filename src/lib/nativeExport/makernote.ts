// NE1 (2026-12-05) — Apple MakerNote binary template patching (SERVER-ONLY).
// Embeds the mn-iphone16pro / mn-iphone17pro base64 templates so bundling (Vercel/Trigger.dev) never misses external files.
// Patches 3 fixed-size fields in place without moving any TIFF IFD offsets:
//   0x0003 RunTime            bplist dict 8-byte big-endian uint64 uptime (ns)
//   0x0008 AccelerationVector 3 signed rationals (int32 num, int32 den)
//   0x002B PhotoIdentifier    36-char uppercase UUIDv4 ASCII + NUL

import crypto from "node:crypto";
import { randInt, randUniform, type RandomFn } from "./synth";

const UINT64_MAX = BigInt("0xffffffffffffffff");
const BASE_UPTIME_NS = BigInt("1100000000000000");
const TAG_RUNTIME = 0x0003;
const TAG_ACCEL = 0x0008;
const TAG_PHOTOID = 0x002b;

const TYPE_SIZE: Readonly<Record<number, number>> = {
  1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8,
};

const TEMPLATES: Readonly<Record<"iphone16pro" | "iphone17pro", string>> = Object.freeze({
  iphone16pro:
    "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",
  iphone17pro:
    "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",
});

const APPLE_MAGIC = Buffer.from("Apple iOS\0", "ascii");
const BPLIST_MAGIC = Buffer.from("bplist00", "ascii");
const UEPOCH = Buffer.from("Uepoch", "ascii");

type IfdEntry = { tag: number; typ: number; cnt: number; off: number; inline: boolean };

function findEntry(buf: Buffer, want: number): IfdEntry | null {
  if (buf.length < 16 || !buf.subarray(0, 10).equals(APPLE_MAGIC)) {
    throw new Error("not an Apple MakerNote block");
  }
  const count = buf.readUInt16BE(14);
  for (let i = 0; i < count; i++) {
    const off = 16 + i * 12;
    if (off + 12 > buf.length) break;
    const tag = buf.readUInt16BE(off);
    const typ = buf.readUInt16BE(off + 2);
    const cnt = buf.readUInt32BE(off + 4);
    const size = (TYPE_SIZE[typ] ?? 1) * cnt;
    const valOff = size <= 4 ? off + 8 : buf.readUInt32BE(off + 8);
    if (tag === want) {
      return { tag, typ, cnt, off: valOff, inline: size <= 4 };
    }
  }
  return null;
}

function patchRuntime(buf: Buffer, nanoseconds: bigint): boolean {
  const found = findEntry(buf, TAG_RUNTIME);
  if (!found) return false;
  const blob = buf.subarray(found.off, found.off + found.cnt);
  if (!blob.subarray(0, 8).equals(BPLIST_MAGIC)) return false;
  const keysEnd = blob.indexOf(UEPOCH);
  if (keysEnd < 0) return false;
  const idx = blob.indexOf(0x13, keysEnd);
  if (idx < 0 || idx + 9 > blob.length) return false;
  buf.writeBigUInt64BE(nanoseconds & UINT64_MAX, found.off + idx + 1);
  return true;
}

function patchAccel(buf: Buffer, vector: readonly [number, number, number], rng: RandomFn): boolean {
  const found = findEntry(buf, TAG_ACCEL);
  if (!found || found.cnt !== 3) return false;
  let pos = found.off;
  for (const v of vector) {
    const den = randInt(20000, 70000, rng);
    const num = Math.round(v * den);
    buf.writeInt32BE(num, pos);
    buf.writeInt32BE(den, pos + 4);
    pos += 8;
  }
  return true;
}

function patchPhotoId(buf: Buffer, identifier: string): boolean {
  const found = findEntry(buf, TAG_PHOTOID);
  if (!found) return false;
  const raw = Buffer.from(identifier, "ascii");
  if (raw.length + 1 !== found.cnt) return false;
  raw.copy(buf, found.off);
  buf[found.off + raw.length] = 0x00;
  return true;
}

function randomAcceleration(rng: RandomFn): [number, number, number] {
  for (let i = 0; i < 64; i++) {
    const v: [number, number, number] = [randUniform(-1, 1, rng), randUniform(-1, 1, rng), randUniform(-1, 1, rng)];
    const mag = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    if (mag > 0.3 && mag < 1.5) {
      const scale = randUniform(0.97, 1.03, rng) / mag;
      return [v[0] * scale, v[1] * scale, v[2] * scale];
    }
  }
  return [0.02, -0.99, -0.08];
}

/** Build a freshly patched Apple MakerNote binary buffer for one exported image. */
export function buildMakerNote(
  template: "iphone16pro" | "iphone17pro",
  rng: RandomFn = Math.random,
): { bytes: Buffer; photoId: string; patched: { runtime: boolean; accel: boolean; photoId: boolean } } {
  const buf = Buffer.from(TEMPLATES[template], "base64");
  const uptimeNs = BASE_UPTIME_NS + BigInt(Math.floor(rng() * 300_000_000_000_000));
  const photoId = crypto.randomUUID().toUpperCase();
  const runtime = patchRuntime(buf, uptimeNs);
  const accel = patchAccel(buf, randomAcceleration(rng), rng);
  const idOk = patchPhotoId(buf, photoId);
  return { bytes: buf, photoId, patched: { runtime, accel, photoId: idOk } };
}
