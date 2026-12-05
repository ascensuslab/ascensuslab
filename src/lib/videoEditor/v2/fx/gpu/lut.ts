// Retouch (fx) — LUT 3D : lecture des fichiers .cube, format FXL1, identité sha256.
//
// .cube (Adobe/Resolve) : TITLE, commentaires « # », LUT_3D_SIZE 2..65, DOMAIN_MIN /
// DOMAIN_MAX (ou LUT_3D_INPUT_RANGE), puis N³ lignes « r g b », R variant le plus vite.
// Refusés : LUT 1D, nombre de lignes faux, valeurs non finies, taille > 65.
// FXL1 (types.ts §9, petit-boutiste) : "FXL1" | u16 version | u16 N | f32×3 domainMin |
// f32×3 domainMax | N³ × RGB en demi-flottants (R le plus rapide). Taille 32 + 6·N³.
// id = sha256 hex des octets FXL1 (contenu adressé : la même LUT a le même id partout).
// Sûr côté serveur (la route /api/editor/fx/lut s'en sert) : aucun DOM ; crypto.subtle
// s'il existe, sinon un SHA-256 en JS (page servie hors HTTPS, vieux navigateur).

import { FXL_FORMAT_VERSION, MAX_LUT_SIZE, type FxLutData } from "../types";
import { HALF_MAX, halfIsFinite, toHalf } from "./half";

/** Messages (anglais, passés par t() ; le pont les montre tels quels). */
export const LUT_UNREADABLE = "This LUT file couldn't be read.";
export const LUT_TOO_LARGE = "This LUT is too large (65 points per side at most).";

const MAGIC = [0x46, 0x58, 0x4c, 0x31]; // "FXL1"
export const FXL_HEADER_BYTES = 32;

function unreadable(): never {
  throw new Error(LUT_UNREADABLE);
}

/** Nombre décimal strict (pas de « 1abc », pas de vide). */
function num(tok: string | undefined): number {
  if (tok === undefined || !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(tok)) return NaN;
  return Number(tok);
}

/** Lit un .cube 3D. Lève Error(LUT_UNREADABLE | LUT_TOO_LARGE). */
export function parseCube(text: string): FxLutData {
  if (typeof text !== "string") unreadable();
  let size = 0;
  let title: string | undefined;
  let dmin: [number, number, number] = [0, 0, 0];
  let dmax: [number, number, number] = [1, 1, 1];
  let data: Uint16Array | null = null;
  let count = 0;
  const lines = text.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  for (const raw of lines) {
    const hash = raw.indexOf("#");
    const line = (hash >= 0 ? raw.slice(0, hash) : raw).trim();
    if (!line) continue;
    const first = line.charCodeAt(0);
    const isKeyword = (first >= 65 && first <= 90) || (first >= 97 && first <= 122);
    if (isKeyword) {
      const sp = line.search(/\s/);
      const key = (sp < 0 ? line : line.slice(0, sp)).toUpperCase();
      const rest = sp < 0 ? "" : line.slice(sp + 1).trim();
      const toks = rest.split(/\s+/).filter(Boolean);
      if (key === "TITLE") {
        const m = /^"(.*)"$/.exec(rest);
        title = (m ? m[1] : rest).slice(0, 200) || undefined;
      } else if (key === "LUT_1D_SIZE" || key === "LUT_1D_INPUT_RANGE") {
        unreadable();
      } else if (key === "LUT_3D_SIZE") {
        if (data) unreadable();
        const n = num(toks[0]);
        if (toks.length !== 1 || !Number.isInteger(n) || n < 2) unreadable();
        if (n > MAX_LUT_SIZE) throw new Error(LUT_TOO_LARGE);
        size = n;
        data = new Uint16Array(n * n * n * 3);
      } else if (key === "DOMAIN_MIN" || key === "DOMAIN_MAX") {
        const v = toks.map(num);
        if (v.length !== 3 || !v.every(Number.isFinite)) unreadable();
        if (key === "DOMAIN_MIN") dmin = [v[0], v[1], v[2]]; else dmax = [v[0], v[1], v[2]];
      } else if (key === "LUT_3D_INPUT_RANGE") {
        const v = toks.map(num);
        if (v.length !== 2 || !v.every(Number.isFinite)) unreadable();
        dmin = [v[0], v[0], v[0]];
        dmax = [v[1], v[1], v[1]];
      }
      // Autres mots-clés (LUT_IN_VIDEO_RANGE…) : ignorés.
      continue;
    }
    if (!data) unreadable(); // des valeurs avant LUT_3D_SIZE
    const toks = line.split(/\s+/);
    if (toks.length !== 3) unreadable();
    if (count >= size * size * size) unreadable();
    for (let c = 0; c < 3; c++) {
      const v = num(toks[c]);
      if (!Number.isFinite(v) || Math.abs(v) > HALF_MAX) unreadable();
      data[count * 3 + c] = toHalf(v);
    }
    count++;
  }
  if (!data || count !== size * size * size) unreadable();
  for (let c = 0; c < 3; c++) if (!(dmax[c] > dmin[c])) unreadable();
  return { size, domainMin: dmin, domainMax: dmax, data, ...(title ? { title } : {}) };
}

/** FxLutData → octets FXL1 (déterministe). */
export function encodeFxl(d: FxLutData): Uint8Array {
  const n = d.size;
  if (!Number.isInteger(n) || n < 2 || n > MAX_LUT_SIZE) throw new Error(n > MAX_LUT_SIZE ? LUT_TOO_LARGE : LUT_UNREADABLE);
  const cells = n * n * n * 3;
  if (!d.data || d.data.length !== cells) unreadable();
  const out = new Uint8Array(FXL_HEADER_BYTES + cells * 2);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = MAGIC[i];
  dv.setUint16(4, FXL_FORMAT_VERSION, true);
  dv.setUint16(6, n, true);
  for (let c = 0; c < 3; c++) {
    dv.setFloat32(8 + 4 * c, d.domainMin[c], true);
    dv.setFloat32(20 + 4 * c, d.domainMax[c], true);
  }
  for (let i = 0; i < cells; i++) dv.setUint16(FXL_HEADER_BYTES + 2 * i, d.data[i], true);
  return out;
}

/** Octets FXL1 → FxLutData (valide tout). Lève Error(LUT_UNREADABLE | LUT_TOO_LARGE). */
export function decodeFxl(bytes: Uint8Array | ArrayBuffer): FxLutData {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < FXL_HEADER_BYTES) unreadable();
  for (let i = 0; i < 4; i++) if (b[i] !== MAGIC[i]) unreadable();
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint16(4, true) !== FXL_FORMAT_VERSION) unreadable();
  const n = dv.getUint16(6, true);
  if (n > MAX_LUT_SIZE) throw new Error(LUT_TOO_LARGE);
  if (n < 2) unreadable();
  const cells = n * n * n * 3;
  if (b.length !== FXL_HEADER_BYTES + cells * 2) unreadable();
  const domainMin: [number, number, number] = [0, 0, 0];
  const domainMax: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    domainMin[c] = dv.getFloat32(8 + 4 * c, true);
    domainMax[c] = dv.getFloat32(20 + 4 * c, true);
    if (!Number.isFinite(domainMin[c]) || !Number.isFinite(domainMax[c]) || !(domainMax[c] > domainMin[c])) unreadable();
  }
  const data = new Uint16Array(cells);
  for (let i = 0; i < cells; i++) {
    const h = dv.getUint16(FXL_HEADER_BYTES + 2 * i, true);
    if (!halfIsFinite(h)) unreadable();
    data[i] = h;
  }
  return { size: n, domainMin, domainMax, data };
}

/** LUT identité N³ (tests, valeur neutre). */
export function identityLut(n: number): FxLutData {
  const data = new Uint16Array(n * n * n * 3);
  let i = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    data[i++] = toHalf(r / (n - 1));
    data[i++] = toHalf(g / (n - 1));
    data[i++] = toHalf(b / (n - 1));
  }
  return { size: n, domainMin: [0, 0, 0], domainMax: [1, 1, 1], data };
}

/* ─────────────── SHA-256 ─────────────── */

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** SHA-256 en JS pur (repli quand crypto.subtle manque) ; renvoie l'hexadécimal. */
export function sha256HexSync(bytes: Uint8Array): string {
  const len = bytes.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  const bits = len * 8;
  dv.setUint32(padded.length - 8, Math.floor(bits / 0x100000000), false);
  dv.setUint32(padded.length - 4, bits >>> 0, false);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + 4 * i, false);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K256[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  let hex = "";
  for (let i = 0; i < 8; i++) hex += H[i].toString(16).padStart(8, "0");
  return hex;
}

/** sha256 hex (crypto.subtle s'il existe, sinon le repli JS ; même résultat). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = (globalThis as { crypto?: { subtle?: { digest(a: string, d: BufferSource): Promise<ArrayBuffer> } } }).crypto?.subtle;
  if (subtle) {
    try {
      const copy = new Uint8Array(bytes.length);
      copy.set(bytes);
      const h = new Uint8Array(await subtle.digest("SHA-256", copy.buffer));
      let hex = "";
      for (let i = 0; i < h.length; i++) hex += h[i].toString(16).padStart(2, "0");
      return hex;
    } catch {
      // contexte non sûr ou digest refusé : repli
    }
  }
  return sha256HexSync(bytes);
}

/** Identité d'une LUT : sha256 hex des octets FXL1. */
export function lutId(bytes: Uint8Array): Promise<string> {
  return sha256Hex(bytes);
}
