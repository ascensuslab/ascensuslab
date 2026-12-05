// Retouch (fx) — fichier d'analyse FXA1 : encodage et décodage (spec §7, disposition
// dans types.ts §4). Tourne dans le navigateur, le Worker ET sous Node (la route du
// serveur valide un envoi avec zlib.gunzipSync injecté) : aucun accès au DOM.
//
//   0  "FXA1" | 4 u16 version du format | 6 u16 drapeaux (bit0 gzip, bit1 source HDR)
//   8  u32 N | 12 JSON UTF-8 de l'en-tête (clés dans l'ordre de FxaHeader) | zéros → multiple de 4
//   .. u32 octets compressés | u32 octets bruts | u32 crc32(brut) | gzip(brut)
//   brut = frameTs (f32 × frames) puis chaque canal, dims-major (dims × n) ;
//   i16/u8 quantifiés q = round((x − offset)/scale), codés en écart dans le temps.
//
// Déterministe : même FxAnalysisData → mêmes octets (en-tête reconstruit dans l'ordre de
// l'interface, createdAt est une entrée). L'identité du contenu est le CRC du BRUT (le
// gzip peut différer d'un moteur à l'autre, pas le brut).

import {
  ANALYSIS_VERSION, FXA_FORMAT_VERSION, FxSidecarError, MAX_SIDECAR_FRAMES, MAX_SIDECAR_RAW_BYTES, MAX_SIDECAR_SAMPLES,
  crc32, fxaChannels, type FxAnalysisData, type FxaChannelId, type FxaChannelSpec, type FxaHeader, type FxaShot,
} from "../types";

const MAGIC = [0x46, 0x58, 0x41, 0x31]; // "FXA1"
export const FXA_FLAG_GZIP = 1;
export const FXA_FLAG_HDR = 2;
/** En-tête JSON : au plus 1 Mo (80 lignes × plans compris). */
const MAX_HEADER_BYTES = 1_000_000;
const MAX_LINES_PER_SHOT = 80;

const typeBytes = (t: FxaChannelSpec["type"]): number => (t === "f32" ? 4 : t === "i16" ? 2 : 1);

/* ─────────────── En-tête canonique ─────────────── */

/** L'en-tête avec ses clés dans l'ordre de l'interface FxaHeader (JSON stable). */
export function canonicalHeader(h: FxaHeader): FxaHeader {
  const m = h.media;
  const cs = m.colorSpace;
  const media: FxaHeader["media"] = {
    w: m.w, h: m.h, dur: m.dur, fps: m.fps, hdr: !!m.hdr, tsOrigin: m.tsOrigin, rotation: m.rotation,
  };
  if (cs) {
    const c: NonNullable<FxaHeader["media"]["colorSpace"]> = {};
    if (cs.primaries != null) c.primaries = cs.primaries;
    if (cs.transfer != null) c.transfer = cs.transfer;
    if (cs.matrix != null) c.matrix = cs.matrix;
    if (cs.fullRange != null) c.fullRange = cs.fullRange;
    media.colorSpace = c;
  }
  const models: FxaHeader["models"] = { vision: h.models.vision, face: h.models.face };
  if (h.models.pose != null) models.pose = h.models.pose;
  if (h.models.seg != null) models.seg = h.models.seg;
  return {
    v: h.v,
    engine: h.engine,
    level: h.level,
    models,
    delegate: h.delegate,
    runningMode: h.runningMode,
    media,
    space: { L: h.space.L, W: h.space.W, H: h.space.H },
    t0: h.t0,
    t1: h.t1,
    rate: h.rate,
    n: h.n,
    frames: h.frames,
    shots: h.shots.map((s): FxaShot => ({ k0: s.k0, k1: s.k1, t0: s.t0, t1: s.t1, static: !!s.static, lines: s.lines.slice() })),
    channels: h.channels.map((c): FxaChannelSpec => ({ id: c.id, dims: c.dims, type: c.type, scale: c.scale, offset: c.offset })),
    stats: { coverage: h.stats.coverage, faceCoverage: h.stats.faceCoverage, ms: h.stats.ms },
    createdAt: h.createdAt,
  };
}

/* ─────────────── Brut ─────────────── */

/** Taille du brut pour un en-tête. */
export function rawSize(header: Pick<FxaHeader, "frames" | "n" | "channels">): number {
  let s = 4 * header.frames;
  for (const c of header.channels) s += c.dims * header.n * typeBytes(c.type);
  return s;
}

function quantRange(t: "i16" | "u8"): [number, number] {
  return t === "i16" ? [-32768, 32767] : [0, 255];
}

/** Brut (petit-boutiste) d'une analyse ; les canaux manquants ou mal dimensionnés sont une erreur. */
export function encodeRaw(d: FxAnalysisData, header: FxaHeader): Uint8Array {
  const n = header.n, frames = header.frames;
  const raw = new Uint8Array(rawSize(header));
  const dv = new DataView(raw.buffer);
  let o = 0;
  if (d.frameTs.length !== frames) throw new FxSidecarError("corrupt", "The analysis frame table doesn't match its header.");
  for (let i = 0; i < frames; i++) {
    const v = d.frameTs[i];
    if (!Number.isFinite(v)) throw new FxSidecarError("corrupt", "The analysis contains invalid values.");
    dv.setFloat32(o, v, true); o += 4;
  }
  for (const c of header.channels) {
    const data = d.channels[c.id as FxaChannelId];
    if (!data || data.length !== c.dims * n) throw new FxSidecarError("corrupt", `The analysis channel ${c.id} has the wrong size.`);
    if (c.type === "f32") {
      for (let i = 0; i < data.length; i++) {
        const v = data[i];
        if (!Number.isFinite(v)) throw new FxSidecarError("corrupt", "The analysis contains invalid values.");
        dv.setFloat32(o, v, true); o += 4;
      }
      continue;
    }
    const [lo, hi] = quantRange(c.type), mod = c.type === "i16" ? 65536 : 256;
    for (let dim = 0; dim < c.dims; dim++) {
      let prev = 0;
      for (let k = 0; k < n; k++) {
        const v = data[dim * n + k];
        if (!Number.isFinite(v)) throw new FxSidecarError("corrupt", "The analysis contains invalid values.");
        const q = Math.max(lo, Math.min(hi, Math.round((v - c.offset) / c.scale)));
        const delta = (((q - prev) % mod) + mod) % mod;
        prev = q;
        if (c.type === "i16") { dv.setUint16(o, delta, true); o += 2; } else { raw[o] = delta; o += 1; }
      }
    }
  }
  return raw;
}

/** Relit le brut selon l'en-tête (pas de validation sémantique ici). */
export function decodeRaw(raw: Uint8Array, header: FxaHeader): { frameTs: Float64Array; channels: Partial<Record<FxaChannelId, Float32Array>> } {
  const n = header.n, frames = header.frames;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let o = 0;
  const frameTs = new Float64Array(frames);
  for (let i = 0; i < frames; i++) { frameTs[i] = dv.getFloat32(o, true); o += 4; }
  const channels: Partial<Record<FxaChannelId, Float32Array>> = {};
  for (const c of header.channels) {
    const len = c.dims * n;
    // Canaux « x- » (phase 2) : sautés par les décodeurs v1.
    if (c.id.startsWith("x-")) { o += len * typeBytes(c.type); continue; }
    const out = new Float32Array(len);
    if (c.type === "f32") {
      for (let i = 0; i < len; i++) { out[i] = dv.getFloat32(o, true); o += 4; }
    } else {
      const i16 = c.type === "i16";
      for (let dim = 0; dim < c.dims; dim++) {
        let q = 0;
        for (let k = 0; k < n; k++) {
          if (i16) { q = (q + dv.getUint16(o, true)) & 0xffff; o += 2; out[dim * n + k] = ((q << 16) >> 16) * c.scale + c.offset; }
          else { q = (q + raw[o]) & 0xff; o += 1; out[dim * n + k] = q * c.scale + c.offset; }
        }
      }
    }
    channels[c.id as FxaChannelId] = out;
  }
  return { frameTs, channels };
}

/* ─────────────── gzip (CompressionStream : navigateur, Worker, Node ≥ 18) ─────────────── */

async function pump(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, cap: number): Promise<Uint8Array> {
  const w = stream.writable.getWriter();
  const done = (async () => {
    await w.write(bytes as unknown as BufferSource);
    await w.close();
  })();
  done.catch(() => undefined);
  const r = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done: end } = await r.read();
    if (end) break;
    total += value.byteLength;
    if (total > cap) { try { await r.cancel(); } catch { /* déjà fermé */ } throw new FxSidecarError("corrupt"); }
    parts.push(value);
  }
  await done;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}

export function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") throw new Error("Compression is not available in this browser.");
  return pump(bytes, new CompressionStream("gzip"), Infinity);
}
export async function gunzip(bytes: Uint8Array, cap = MAX_SIDECAR_RAW_BYTES): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("Decompression is not available in this browser.");
  try {
    return await pump(bytes, new DecompressionStream("gzip"), cap);
  } catch (e) {
    if (e instanceof FxSidecarError) throw e;
    throw new FxSidecarError("corrupt");
  }
}

/* ─────────────── Fichier ─────────────── */

const textEncoder = new TextEncoder();

/** Octets FXA1 d'une analyse (déterministe). */
export async function encodeSidecar(d: FxAnalysisData): Promise<Uint8Array> {
  const header = canonicalHeader({ ...d.header, channels: fxaChannels(d.header.level).slice(), n: d.header.n, frames: d.frameTs.length });
  if (header.n < 1 || header.n > MAX_SIDECAR_SAMPLES || header.frames < 1 || header.frames > MAX_SIDECAR_FRAMES) throw new FxSidecarError("too-large");
  const raw = encodeRaw(d, header);
  if (raw.byteLength > MAX_SIDECAR_RAW_BYTES) throw new FxSidecarError("too-large");
  const payload = await gzip(raw);
  const json = textEncoder.encode(JSON.stringify(header));
  const pad = (4 - (json.byteLength % 4)) % 4;
  const total = 12 + json.byteLength + pad + 12 + payload.byteLength;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  out.set(MAGIC, 0);
  dv.setUint16(4, FXA_FORMAT_VERSION, true);
  dv.setUint16(6, FXA_FLAG_GZIP | (header.media.hdr ? FXA_FLAG_HDR : 0), true);
  dv.setUint32(8, json.byteLength, true);
  out.set(json, 12);
  const o = 12 + json.byteLength + pad;
  dv.setUint32(o, payload.byteLength, true);
  dv.setUint32(o + 4, raw.byteLength, true);
  dv.setUint32(o + 8, crc32(raw), true);
  out.set(payload, o + 12);
  return out;
}

interface Framing { header: FxaHeader; flags: number; payloadAt: number; payloadBytes: number; rawBytes: number; crc: number }

const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function sameSpec(a: FxaChannelSpec, b: FxaChannelSpec): boolean {
  return a.id === b.id && a.dims === b.dims && a.type === b.type && a.scale === b.scale && a.offset === b.offset;
}

/** Contrôles de l'en-tête (forme, version, plafonds, table des canaux). */
function checkHeader(h: unknown): FxaHeader {
  const bad = (): never => { throw new FxSidecarError("corrupt"); };
  if (!h || typeof h !== "object") bad();
  const x = h as FxaHeader;
  if (!isNum(x.v)) bad();
  if (x.v !== ANALYSIS_VERSION) throw new FxSidecarError("outdated");
  if (x.level !== "face" && x.level !== "body") bad();
  if (!x.media || !isInt(x.media.w, 16, 8192) || !isInt(x.media.h, 16, 8192)) bad();
  if (!isNum(x.media.dur) || !isNum(x.media.fps) || !isNum(x.media.tsOrigin)) bad();
  if (!x.space || !isNum(x.space.W) || !isNum(x.space.H)) bad();
  if (!isNum(x.t0) || !isNum(x.t1) || x.t1 < x.t0 || !isNum(x.rate) || x.rate < 0) bad();
  if (!Number.isInteger(x.n) || !Number.isInteger(x.frames) || x.n < 1 || x.frames < 1) bad();
  if (x.n > MAX_SIDECAR_SAMPLES || x.frames > MAX_SIDECAR_FRAMES) throw new FxSidecarError("too-large");
  if (!Array.isArray(x.channels)) bad();
  const want = fxaChannels(x.level);
  const known = x.channels.filter((c) => !(c && typeof c.id === "string" && c.id.startsWith("x-")));
  if (known.length !== want.length || !known.every((c, i) => c && sameSpec(c, want[i]))) bad();
  for (const c of x.channels) if (!c || !isInt(c.dims, 1, 4096) || (c.type !== "f32" && c.type !== "i16" && c.type !== "u8")) bad();
  if (!Array.isArray(x.shots) || !x.shots.length) bad();
  let next = 0;
  for (const s of x.shots) {
    if (!s || !isInt(s.k0, 0, x.n - 1) || !isInt(s.k1, s.k0, x.n - 1) || s.k0 !== next) bad();
    if (!Array.isArray(s.lines) || s.lines.length % 4 || s.lines.length > 4 * MAX_LINES_PER_SHOT || !s.lines.every(isNum)) bad();
    next = s.k1 + 1;
  }
  if (next !== x.n) bad();
  if (!x.stats || !isNum(x.stats.coverage) || !isNum(x.stats.faceCoverage)) bad();
  return x;
}

/** Un fichier compressé ne dépasse jamais son brut (+ en-tête) : au-delà, il est refusé. Le plafond
 *  d'ENVOI (MAX_SIDECAR_BYTES, 3.5 Mo) n'est pas vérifié ici : une analyse plus grosse reste lisible
 *  en local (« local-only ») ; la route du serveur refuse elle-même un corps trop gros (413). */
const MAX_FILE_BYTES = MAX_SIDECAR_RAW_BYTES + MAX_HEADER_BYTES + 64;

function frame(bytes: Uint8Array): Framing {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 24) throw new FxSidecarError("corrupt");
  if (bytes.byteLength > MAX_FILE_BYTES) throw new FxSidecarError("too-large");
  for (let i = 0; i < 4; i++) if (bytes[i] !== MAGIC[i]) throw new FxSidecarError("corrupt");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = dv.getUint16(4, true);
  if (version === 0) throw new FxSidecarError("corrupt");
  if (version !== FXA_FORMAT_VERSION) throw new FxSidecarError("outdated");
  const flags = dv.getUint16(6, true);
  const N = dv.getUint32(8, true);
  if (N < 2 || N > MAX_HEADER_BYTES || 12 + N + 12 > bytes.byteLength) throw new FxSidecarError("corrupt");
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(12, 12 + N)));
  } catch {
    throw new FxSidecarError("corrupt");
  }
  const header = checkHeader(parsed);
  const o = 12 + N + ((4 - (N % 4)) % 4);
  if (o + 12 > bytes.byteLength) throw new FxSidecarError("corrupt");
  const payloadBytes = dv.getUint32(o, true), rawBytes = dv.getUint32(o + 4, true), crc = dv.getUint32(o + 8, true);
  if (rawBytes > MAX_SIDECAR_RAW_BYTES) throw new FxSidecarError("too-large");
  if (o + 12 + payloadBytes !== bytes.byteLength) throw new FxSidecarError("corrupt");
  if (rawBytes !== rawSize(header)) throw new FxSidecarError("corrupt");
  return { header, flags, payloadAt: o + 12, payloadBytes, rawBytes, crc };
}

/** En-tête seul (synchrone, sans décompresser). Lève FxSidecarError. */
export function readSidecarHeader(bytes: Uint8Array): FxaHeader {
  return frame(bytes).header;
}

/** CRC du brut inscrit dans le fichier (identité du contenu, sans décompresser). */
export function readSidecarCrc(bytes: Uint8Array): number {
  return frame(bytes).crc;
}

export interface DecodedSidecar { data: FxAnalysisData; rawCrc: number; rawBytes: number }

/** Décodage complet avec toutes les validations, plus le CRC du brut. */
export async function decodeSidecarFull(bytes: Uint8Array, o: { gunzip?: (b: Uint8Array) => Uint8Array } = {}): Promise<DecodedSidecar> {
  const f = frame(bytes);
  const payload = bytes.subarray(f.payloadAt, f.payloadAt + f.payloadBytes);
  let raw: Uint8Array;
  if (f.flags & FXA_FLAG_GZIP) {
    if (o.gunzip) {
      try { raw = o.gunzip(payload); } catch { throw new FxSidecarError("corrupt"); }
    } else raw = await gunzip(payload, f.rawBytes);
  } else raw = payload;
  if (raw.byteLength !== f.rawBytes) throw new FxSidecarError("corrupt");
  if (crc32(raw) !== f.crc) throw new FxSidecarError("corrupt");
  const { frameTs, channels } = decodeRaw(raw, f.header);
  const ts = channels.ts;
  if (!ts) throw new FxSidecarError("corrupt");
  for (let k = 0; k < ts.length; k++) {
    if (!Number.isFinite(ts[k]) || (k > 0 && !(ts[k] > ts[k - 1]))) throw new FxSidecarError("corrupt");
  }
  for (let i = 0; i < frameTs.length; i++) {
    if (!Number.isFinite(frameTs[i]) || (i > 0 && frameTs[i] < frameTs[i - 1])) throw new FxSidecarError("corrupt");
  }
  return { data: { header: f.header, frameTs, channels }, rawCrc: f.crc, rawBytes: f.rawBytes };
}

/** Décodage complet (spec §7) ; `gunzip` synchrone injecté côté serveur (zlib.gunzipSync). */
export async function decodeSidecar(bytes: Uint8Array, o: { gunzip?: (b: Uint8Array) => Uint8Array } = {}): Promise<FxAnalysisData> {
  return (await decodeSidecarFull(bytes, o)).data;
}
