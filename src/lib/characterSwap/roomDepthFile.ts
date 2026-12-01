// The room-only depth map as a file (CSW6): the media node's `room` op on the worker (Trigger.dev ships sharp — the
// build marks it external, trigger.config.ts). The depth map and SAM 3's mask decoded to one byte per pixel at the depth
// map's size (at most ROOM.maxEdge on the long side; the mask stretched to it), roomDepth.ts on the pixels, a grey PNG
// back. SERVER ONLY.
import sharp from "sharp";
import { ROOM, roomDepth } from "./roomDepth";

/** one byte per pixel, w × h: the first channel of the picture flattened on black */
async function grey(path: string, w: number, h: number): Promise<Uint8Array> {
  const { data, info } = await sharp(path, { failOn: "none" })
    .flatten({ background: "#000000" })
    .resize(w, h, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  if (ch === 1) return new Uint8Array(data.buffer, data.byteOffset, data.length);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = data[i * ch];
  return out;
}

/** the room-only depth map of the files at `depthPath` and `maskPath`, as PNG bytes with its size */
export async function roomDepthPng(depthPath: string, maskPath: string): Promise<{ png: Buffer; width: number; height: number }> {
  const meta = await sharp(depthPath, { failOn: "none" }).metadata();
  if (!meta.width || !meta.height) throw new Error("The depth map is not a picture.");
  const k = Math.min(1, ROOM.maxEdge / Math.max(meta.width, meta.height));
  const w = Math.max(1, Math.round(meta.width * k)), h = Math.max(1, Math.round(meta.height * k));
  const depth = await grey(depthPath, w, h);
  const mask = await grey(maskPath, w, h);
  const room = roomDepth(depth, mask, w, h);
  const png = await sharp(Buffer.from(room.buffer, room.byteOffset, room.length), { raw: { width: w, height: h, channels: 1 } })
    .toColourspace("b-w") // one channel (sharp writes RGB from one-channel raw otherwise)
    .png()
    .toBuffer();
  return { png, width: w, height: h };
}
