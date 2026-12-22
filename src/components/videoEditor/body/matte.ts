/**
 * VB1 (2026-12-22) — her cut-out on every frame of a clip, kept small. A clip of 10 s has 300 of them, 290 KB each as they
 * are; nearly all of a cut-out is "her" or "not her", so runs of 0 and 255 are written as a length and only her edge is
 * written out (about 10 KB a frame). Pure.
 */

/** rows of [kind, length]: 0 = not her, 1 = her, 2 = `length` values follow; a length in 15 bits (7, or 15 with the top bit) */
export function pack(a: Uint8Array): Uint8Array {
  const out: number[] = [];
  const head = (kind: number, n: number) => {
    // kind in the two top bits, then 5 bits of length, or 0 and two bytes of it
    if (n < 32) out.push((kind << 6) | (n << 1));
    else out.push((kind << 6) | 1, n & 255, n >> 8);
  };
  const plain = (v: number) => v <= 2 || v >= 253;
  let i = 0;
  while (i < a.length) {
    const kind = a[i] <= 2 ? 0 : a[i] >= 253 ? 1 : 2;
    let n = 1;
    if (kind < 2) while (i + n < a.length && n < 65535 && (kind ? a[i + n] >= 253 : a[i + n] <= 2)) n++;
    else {
      // an edge ends where four plain values in a row begin
      while (i + n < a.length && n < 65535 && !(plain(a[i + n]) && plain(a[Math.min(a.length - 1, i + n + 1)]) && plain(a[Math.min(a.length - 1, i + n + 2)]))) n++;
    }
    head(kind, n);
    if (kind === 2) for (let k = 0; k < n; k++) out.push(a[i + k]);
    i += n;
  }
  return Uint8Array.from(out);
}

export function unpack(p: Uint8Array, size: number, into?: Uint8Array): Uint8Array {
  const a = into && into.length === size ? into : new Uint8Array(size);
  let i = 0;
  let o = 0;
  while (i < p.length && o < size) {
    const b = p[i++];
    const kind = b >> 6;
    let n = (b >> 1) & 31;
    if (b & 1) {
      n = p[i] | (p[i + 1] << 8);
      i += 2;
    }
    if (kind === 2) {
      a.set(p.subarray(i, i + n), o);
      i += n;
    } else a.fill(kind ? 255 : 0, o, o + n);
    o += n;
  }
  return a;
}

/** the largest value within `r` pixels in a row, then in a column (van Herk: the same cost for any r) */
export function grow(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const pass = (a: Uint8Array, lines: number, len: number, step: number, next: number): Uint8Array => {
    const out = new Uint8Array(a.length);
    const k = 2 * r + 1;
    const n = len + 2 * r;
    const f = new Uint8Array(n);
    const b = new Uint8Array(n);
    for (let l = 0; l < lines; l++) {
      const o = l * next;
      const v = (i: number) => (i < r || i >= len + r ? 0 : a[o + (i - r) * step]);
      for (let i = 0; i < n; i++) f[i] = i % k ? Math.max(f[i - 1], v(i)) : v(i);
      for (let i = n - 1; i >= 0; i--) b[i] = i === n - 1 || (i + 1) % k === 0 ? v(i) : Math.max(b[i + 1], v(i));
      for (let i = 0; i < len; i++) out[o + i * step] = Math.max(b[i], f[i + k - 1]);
    }
    return out;
  };
  return pass(pass(src, h, w, 1, w), w, h, w, 1);
}
