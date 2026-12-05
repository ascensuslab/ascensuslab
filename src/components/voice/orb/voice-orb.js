/* eslint-disable */
// VENDORED into Ascensus Lab (RV1b, 2026-12-05) from voice-orb-kit/voice-orb.js 1.0.0 (the agency's Orb Kit = the CRM's
// voice orb, variant "A · Abstract"). Only change: the UMD wrapper became an ES module (`export default VoiceOrb`), so the
// bundler sees one plain module and nothing is put on globalThis. Lab's code now; types in voice-orb.d.ts; the React
// wrapper is ../VoiceOrb.tsx.
/*!
 * Voice Orb Kit 1.0.0 - the animated voice orbs of the Ascensus CRM.
 * (c) Ascensus - free to reuse. No dependencies.
 *
 * Each orb is a blurred abstract image, generated from a seed in one of 32 colour families,
 * flowing like liquid inside a ball (WebGL shader). Calm at rest, livelier on hover, pushed by a
 * speech-like level while playing (or by the real level you feed with setLevel).
 *
 * Use it as a classic script (global `VoiceOrb`), with require(), or as an ES module through
 * voice-orb.mjs. One WebGL context and one animation loop are shared by every orb on the page;
 * off-screen orbs are not drawn; reduced motion = one still frame; no WebGL or a lost context =
 * a static blurred gradient in the orb's own colours.
 *
 * Third-party notice: the GLSL `hash12` below is "Hash without Sine" by David Hoskins,
 * https://www.shadertoy.com/view/4djSRW - MIT License, Copyright (c) 2014 David Hoskins.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions: The above copyright notice
 * and this permission notice shall be included in all copies or substantial portions of the
 * Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
 * INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE
 * AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 * FNV-1a and mulberry32 are public-domain algorithms; the OKLab constants are Bjorn Ottosson's.
 */
const VoiceOrb = (function () {
  "use strict";

  var VERSION = "1.0.0";

  // ── Colour families ─────────────────────────────────────────────────────────
  // 5 ramp tones (darkest → lightest, the image background), 5 accents (blots and streaks), and
  // tune = [saturation, levels stretch 0–1, shadow strength 0–1]. Order = the CRM's order.
  // Public tones: dark = ramp[1], mid = ramp[2], light = ramp[3].
  var FAMILY_DATA = [
    ["crimson", "Crimson", ["#501817", "#a82428", "#e84f59", "#ff9ea6", "#ffe3e6"], ["#df466c", "#c21725", "#ffbdc5", "#671516", "#fe7d86"], [1.08, 0.5, 0.8]],
    ["tangerine", "Tangerine", ["#4c1f00", "#944300", "#e05f00", "#ffa382", "#ffe5dd"], ["#e04e25", "#a54b00", "#ffc0ae", "#5b2600", "#fb8553"], [1.08, 0.5, 0.8]],
    ["gold", "Gold", ["#4d1e00", "#845000", "#b28300", "#efb149", "#fde8cf"], ["#b67700", "#826400", "#f7c88d", "#5d2500", "#dd9e00"], [1.08, 0.5, 0.8]],
    ["green", "Green", ["#09380f", "#00721b", "#00a84b", "#74d69b", "#d7f3e3"], ["#009f68", "#008020", "#a0e3be", "#00450d", "#4bc778"], [1.08, 0.5, 0.8]],
    ["teal", "Teal", ["#003634", "#006c68", "#00a0a0", "#35d6de", "#d0f3f7"], ["#0098a4", "#007974", "#8ce1eb", "#00413f", "#00c3c7"], [1.08, 0.5, 0.8]],
    ["blue", "Blue", ["#122c57", "#1a57ba", "#2b8bfb", "#88c3ff", "#dbeeff"], ["#008cdd", "#1060d9", "#a9d7ff", "#0e3472", "#67afff"], [1.08, 0.5, 0.8]],
    ["violet", "Violet", ["#352251", "#6e3fac", "#986df0", "#bcb2ff", "#e8e9ff"], ["#7e6ef1", "#7d41c8", "#cbcbff", "#42256a", "#ae98ff"], [1.08, 0.5, 0.8]],
    ["pink", "Pink", ["#4b1834", "#9d266b", "#d852a5", "#f39dd8", "#fce2f5"], ["#c750b2", "#b51d79", "#f4bde7", "#601640", "#ed7fc6"], [1.08, 0.5, 0.8]],
    ["bubblegum", "Bubblegum", ["#92325f", "#c94483", "#e669a6", "#f19cc8", "#f7d7e8"], ["#e962b6", "#d83f89", "#f7b8da", "#944467", "#f681bc"], [1.12, 0.2, 0.4]],
    ["apricot", "Apricot", ["#7c5100", "#a97000", "#d68700", "#efaa69", "#f8dbc7"], ["#e57c00", "#b07500", "#f8c197", "#875800", "#f09723"], [1.12, 0.2, 0.4]],
    ["lemon", "Lemon", ["#a96000", "#d29a00", "#e5c700", "#ffdc5c", "#fff1cc"], ["#f6c400", "#c6b300", "#ffe6a4", "#ac681e", "#f8d63b"], [1.1, 0.15, 0.3]],
    ["mint", "Mint", ["#006c4d", "#00946b", "#00b68b", "#60d3b2", "#c5ebe0"], ["#00b597", "#009b70", "#91e0cb", "#007654", "#00cb9f"], [1.12, 0.2, 0.4]],
    ["aqua", "Aqua", ["#006770", "#008e9a", "#00afc2", "#4dcee6", "#c3e9f3"], ["#00aeca", "#0095a1", "#8bdcf0", "#00717a", "#00c3db"], [1.12, 0.2, 0.4]],
    ["sky", "Sky", ["#006191", "#0086c5", "#00a7ec", "#66c7f9", "#c6e7f8"], ["#00aae0", "#008cce", "#93d9fa", "#006a9d", "#26bbff"], [1.12, 0.2, 0.4]],
    ["lavender", "Lavender", ["#6d4297", "#975bd1", "#af7ef1", "#c3aafb", "#e3dcfb"], ["#a57fff", "#a05ae1", "#d1c4ff", "#735097", "#bd96ff"], [1.12, 0.2, 0.4]],
    ["pistachio", "Pistachio", ["#006e30", "#299611", "#62b338", "#8bcf87", "#cfead1"], ["#09ba4c", "#5b9700", "#a7deae", "#20763c", "#70c75d"], [1.12, 0.2, 0.4]],
    ["wine", "Wine", ["#2a0007", "#5b0019", "#981d40", "#c4637d", "#eac6d0"], ["#b0185f", "#7f0027", "#d895a9", "#3a000d", "#c44a69"], [1, 0.3, 1]],
    ["navy", "Navy", ["#010e31", "#04276b", "#0e50aa", "#4b89d0", "#bdd4ec"], ["#0065b0", "#00359e", "#82afde", "#001449", "#317ad5"], [1, 0.3, 1]],
    ["plum", "Plum", ["#200323", "#4b0a4f", "#7a2e89", "#a26dba", "#d9cae6"], ["#8437b1", "#6d0074", "#bb9cd3", "#300034", "#9f57b6"], [1, 0.3, 1]],
    ["forest", "Forest", ["#001705", "#003915", "#006737", "#289d6c", "#b8daca"], ["#007654", "#005121", "#76bc9e", "#00220a", "#009259"], [1, 0.3, 1]],
    ["flame", "Flame", ["#501817", "#a82428", "#e7552e", "#ffa572", "#fee6d3"], ["#c46d00", "#c21725", "#fbc599", "#671516", "#fb8554"], [1.08, 0.5, 0.8]],
    ["periwinkle", "Periwinkle", ["#4b4fa5", "#686ce4", "#7c91ff", "#9cb9ff", "#d2e2fe"], ["#6298ff", "#6c6ef7", "#b4cfff", "#555aa4", "#8ea9ff"], [1.12, 0.2, 0.4]],
    ["jade", "Jade", ["#003915", "#007131", "#00a574", "#45d8c3", "#d0f3f3"], ["#009a9a", "#007f38", "#8ce3e2", "#00451b", "#00c7a1"], [1.08, 0.5, 0.8]],
    ["ocean", "Ocean", ["#003538", "#006b70", "#009cba", "#7ac6ff", "#e0ecff"], ["#3a81f6", "#00787d", "#b7d2ff", "#004144", "#00baf5"], [1.08, 0.5, 0.8]],
    ["indigo", "Indigo", ["#1c2a57", "#3652bb", "#7b78fa", "#c6aeff", "#f3e5fe"], ["#a95ed9", "#3959d9", "#e2c2fb", "#1f3173", "#a99aff"], [1.08, 0.5, 0.8]],
    ["orchid", "Orchid", ["#352251", "#6e3fac", "#b661d9", "#f09ede", "#ffe2ee"], ["#d44a96", "#7d41c8", "#fcbbd9", "#42256a", "#dc85e1"], [1.08, 0.5, 0.8]],
    ["raspberry", "Raspberry", ["#4b1834", "#9d266b", "#e24e86", "#ff9ea6", "#ffe4e1"], ["#e14948", "#b51d79", "#ffbeb8", "#601640", "#fc7c99"], [1.08, 0.5, 0.8]],
    ["aurora", "Aurora", ["#003634", "#006c68", "#009bc1", "#a1bcff", "#eee7ff"], ["#9964e5", "#007974", "#d9c6ff", "#00413f", "#50b3ff"], [1.08, 0.5, 0.8]],
    ["copper", "Copper", ["#220900", "#4d1e00", "#834100", "#ba7325", "#e3cdb4"], ["#8a5600", "#6c2d00", "#cda270", "#300f00", "#b46200"], [1, 0.3, 1]],
    ["lime", "Lime", ["#00390c", "#2f6f00", "#7a9b00", "#b8c959", "#ebeed0"], ["#898d00", "#527700", "#d2d891", "#004511", "#9eb910"], [1.08, 0.5, 0.8]],
    ["coral", "Coral", ["#98361e", "#d14927", "#f16c58", "#fc9d96", "#fcd7d6"], ["#fa5f69", "#e1451a", "#ffb9b8", "#9a4733", "#ff8578"], [1.12, 0.2, 0.4]],
    ["turquoise", "Turquoise", ["#a96000", "#8fb523", "#00e6ce", "#41ffda", "#ccffed"], ["#00ecbe", "#00ccbe", "#adfbe1", "#008d83", "#1ef9d9"], [1.1, 0.15, 0.3]]
  ];

  // Internal palette: `key` seeds the image (the CRM's family name), `fixed` = no per-seed shade.
  var FAMILIES = FAMILY_DATA.map(function (d) {
    return { id: d[0], name: d[1], key: d[0], ramp: d[2], accents: d[3], tune: d[4], clearCenter: false, fixed: false };
  });
  // Silver orb, reserved for recording: fixed, never drawn from a seed, centre kept light under the icon.
  var RECORD = {
    id: "record", name: "Silver", key: "silver",
    ramp: ["#3a3b3e", "#7a7c80", "#b0b2b6", "#d8d9dc", "#f6f6f7"],
    accents: ["#c4c6ca", "#909297", "#e8e9eb", "#5a5c60", "#a8aaae"],
    tune: [1.0, 0.6, 1], clearCenter: true, fixed: true
  };
  var BY_ID = new Map(FAMILIES.map(function (f) { return [f.id, f]; }));

  function publicPalette(p) {
    var o = {
      id: p.id, name: p.name,
      dark: p.ramp[1], mid: p.ramp[2], light: p.ramp[3],
      ramp: Object.freeze(p.ramp.slice()), accents: Object.freeze(p.accents.slice())
    };
    if (p === RECORD) o.reservedFor = "recording";
    return Object.freeze(o);
  }
  var PUBLIC = new Map();
  var INTERNAL = new Map();
  FAMILIES.concat([RECORD]).forEach(function (p) { var o = publicPalette(p); PUBLIC.set(p, o); INTERNAL.set(o, p); });
  var pub = function (p) { return PUBLIC.get(p) || publicPalette(p); };

  // ── Hashing and randomness ──────────────────────────────────────────────────
  /** FNV-1a 32 bits. */
  function hash(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
  /** mulberry32. */
  function rng(seed) {
    var a = seed || 1;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** 0–100: where in the noise field the orb starts flowing (two orbs never flow alike). */
  function seedNumber(seed) { return (hash(seed || "voice") % 10000) / 100; }
  /** Family index drawn from a seed. */
  function familyStart(seed) { return hash((seed || "voice") + "|family") % FAMILIES.length; }

  // ── Colour maths ────────────────────────────────────────────────────────────
  function hexToRgb(hex) {
    var n = parseInt(hex.replace("#", ""), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  function rgbToHsl(c) {
    var r = c[0], g = c[1], b = c[2];
    var max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    var d = max - min;
    var s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    var h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
  }
  function hslToRgb(c) {
    var h = c[0], s = c[1], l = c[2];
    var k = function (n) { return (n + h * 12) % 12; };
    var a = s * Math.min(l, 1 - l);
    var f = function (n) { return l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); };
    return [f(0), f(8), f(4)];
  }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function srgbToOklab(r, g, b) {
    var lin = function (c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    var R = lin(r), G = lin(g), B = lin(b);
    var l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
    var m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
    var s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function toCss(c) { return "rgb(" + Math.round(c[0] * 255) + ", " + Math.round(c[1] * 255) + ", " + Math.round(c[2] * 255) + ")"; }
  function toHex(c) {
    return "#" + c.map(function (v) { var s = Math.round(clamp01(v) * 255).toString(16); return s.length < 2 ? "0" + s : s; }).join("");
  }
  function normHex(v) {
    var s = String(v || "").trim().replace(/^#/, "").toLowerCase();
    if (/^[0-9a-f]{3}$/.test(s)) s = s.replace(/./g, "$&$&");
    if (!/^[0-9a-f]{6}$/.test(s)) throw new TypeError("VoiceOrb: colours must be hex, like #6e3fac (got " + JSON.stringify(v) + ")");
    return "#" + s;
  }
  var luma = function (c) { return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; };

  /** Per-seed shade: hue ±4°, lightness ±3 %, saturation ×0.94–1.08 (stays inside its family). */
  function jitterFor(seed, on) {
    if (!on) return { dh: 0, dl: 0, ds: 1 };
    var r = rng(hash((seed || "voice") + "|jitter"));
    return { dh: (r() * 2 - 1) * (4 / 360), dl: (r() * 2 - 1) * 0.03, ds: 0.94 + r() * 0.14 };
  }
  function jitter(hex, j) {
    var hsl = rgbToHsl(hexToRgb(hex));
    return hslToRgb([(hsl[0] + j.dh + 1) % 1, clamp01(hsl[1] * j.ds), clamp01(hsl[2] + j.dl)]);
  }
  function tones(seed, fam, shade) {
    var j = jitterFor(seed, shade && !fam.fixed);
    return {
      ramp: fam.ramp.map(function (c) { return jitter(c, j); }),
      accents: fam.accents.map(function (c) { return jitter(c, j); })
    };
  }
  /** 4 CSS colours of the static fallback gradient. */
  function fallbackColors(seed, fam, shade) {
    var t = tones(seed, fam, shade);
    return [toCss(t.ramp[1]), toCss(t.ramp[3]), toCss(t.accents[0]), toCss(t.ramp[0])];
  }
  /** Readable play icon: black on a light orb, white on a dark one. */
  function iconTone(seed, fam, shade) {
    var r = tones(seed, fam, shade).ramp;
    return (luma(r[1]) + luma(r[2]) * 2 + luma(r[3])) / 4 < 0.42 ? "light" : "dark";
  }

  /** Custom family from { dark, mid, light } (approximated) or a full { ramp: [5], accents: [5] }. */
  function customPalette(c) {
    var ramp, accents;
    if (Array.isArray(c.ramp) && c.ramp.length === 5) {
      ramp = c.ramp.map(normHex);
    } else {
      var dark = normHex(c.dark), mid = normHex(c.mid), light = normHex(c.light);
      var dh = rgbToHsl(hexToRgb(dark));
      var lr = hexToRgb(light);
      ramp = [toHex(hslToRgb([dh[0], dh[1] * 0.88, dh[2] * 0.5])), dark, mid, light, toHex(lr.map(function (v) { return v + (1 - v) * 0.68; }))];
    }
    if (Array.isArray(c.accents) && c.accents.length === 5) {
      accents = c.accents.map(normHex);
    } else {
      var mix = function (a, b, t) { var x = hexToRgb(a), y = hexToRgb(b); return toHex(x.map(function (v, i) { return v + (y[i] - v) * t; })); };
      var mh = rgbToHsl(hexToRgb(ramp[2])), kh = rgbToHsl(hexToRgb(ramp[1]));
      accents = [
        toHex(hslToRgb([(mh[0] - 12 / 360 + 1) % 1, mh[1], mh[2]])),
        toHex(hslToRgb([kh[0], clamp01(kh[1] * 1.15), clamp01(kh[2] * 1.05)])),
        mix(ramp[3], ramp[4], 0.4),
        mix(ramp[0], ramp[1], 0.25),
        mix(ramp[2], ramp[3], 0.5)
      ];
    }
    var tune = Array.isArray(c.tune) && c.tune.length === 3 ? c.tune.map(Number) : [1.08, 0.5, 0.8];
    return { id: "custom", name: "Custom", key: "custom:" + ramp.join(",") + "|" + accents.join(","), ramp: ramp, accents: accents, tune: tune, clearCenter: false, fixed: true };
  }

  /** Family from an id, a palette object, or colours; null = drawn from the seed. */
  function resolveFamily(f) {
    if (f == null || f === "") return null;
    if (typeof f === "string") {
      var id = f.trim().toLowerCase();
      if (id === "record" || id === "silver") return RECORD;
      return BY_ID.get(id) || null; // unknown id: the seed's own family (as in the CRM)
    }
    if (typeof f === "object") {
      if (INTERNAL.has(f)) return INTERNAL.get(f); // a palette from VoiceOrb.families / VoiceOrb.record
      if (typeof f.id === "string" && !f.dark && !f.ramp) return resolveFamily(f.id);
      return customPalette(f);
    }
    return null;
  }

  // ── Source image of an orb ──────────────────────────────────────────────────
  var TEXTURE_SIZE = 128;
  /**
   * The orb's blurred abstract "photo", RGBA (size × size), deterministic: value-noise background
   * (3 scales) mapped to the family's 5 tones, 15 soft rotated blots / streaks, highlights and
   * shadows, a big blur (3 box passes ≈ gaussian), then levels and saturation per family.
   */
  function texturePixels(seed, size, fam, shade) {
    var S = size || TEXTURE_SIZE, k = S / 256;
    var t0 = tones(seed, fam, shade), ramp = t0.ramp, accents = t0.accents;
    var r = rng(hash((seed || "voice") + "|texture|" + fam.key));
    var N = S * S;
    var R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
    var x, y, i;

    // Background: value noise at 3 scales (3, 6, 12 cells, seamless), mapped to the family's tones.
    var n = new Float32Array(N);
    var octaves = [[3, 0.55], [6, 0.3], [12, 0.15]];
    for (var o = 0; o < octaves.length; o++) {
      var cells = octaves[o][0], weight = octaves[o][1];
      var g = new Float32Array(cells * cells);
      for (i = 0; i < g.length; i++) g[i] = r();
      var i0 = new Int32Array(S), i1 = new Int32Array(S), sm = new Float32Array(S);
      for (x = 0; x < S; x++) {
        var fx = (x / S) * cells, xi = Math.floor(fx), tt = fx - xi;
        i0[x] = xi % cells; i1[x] = (xi + 1) % cells; sm[x] = tt * tt * (3 - 2 * tt);
      }
      for (y = 0; y < S; y++) {
        var ra = i0[y] * cells, rb = i1[y] * cells, v = sm[y], row = y * S;
        for (x = 0; x < S; x++) {
          var u = sm[x], a = i0[x], b = i1[x];
          var top = g[ra + a] + (g[ra + b] - g[ra + a]) * u;
          var bot = g[rb + a] + (g[rb + b] - g[rb + a]) * u;
          n[row + x] += (top + (bot - top) * v) * weight;
        }
      }
    }
    var nMin = Infinity, nMax = -Infinity;
    for (i = 0; i < N; i++) { var nv = n[i]; if (nv < nMin) nMin = nv; if (nv > nMax) nMax = nv; }
    var span = Math.max(1e-6, nMax - nMin);
    for (i = 0; i < N; i++) {
      var t = (((n[i] - nMin) / span) * 0.9 + 0.05) * 4;
      var j = Math.min(3, Math.floor(t)), f = t - j;
      R[i] = ramp[j][0] * (1 - f) + ramp[j + 1][0] * f;
      G[i] = ramp[j][1] * (1 - f) + ramp[j + 1][1] * f;
      B[i] = ramp[j][2] * (1 - f) + ramp[j + 1][2] * f;
    }

    // Blots and streaks: soft rotated ellipses in accent colours (1 in 4 in a background tone).
    for (var e = 0; e < 15; e++) {
      var col = e % 4 ? accents[e % 5] : ramp[Math.floor(r() * 5)];
      var w = (34 + r() * 81) * k, h = w * (0.18 + r() * 0.52);
      var cx = r() * S, cy = r() * S, ang = r() * Math.PI, alpha = (70 + r() * 120) / 255;
      var c = Math.cos(ang), s = Math.sin(ang);
      var x0 = Math.max(0, Math.floor(cx - w)), x1 = Math.min(S - 1, Math.ceil(cx + w));
      var y0 = Math.max(0, Math.floor(cy - w)), y1 = Math.min(S - 1, Math.ceil(cy + w));
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        var dx = x - cx, dy = y - cy;
        var lx = (dx * c + dy * s) / w, ly = (-dx * s + dy * c) / h;
        var d = lx * lx + ly * ly;
        if (d >= 1) continue;
        var q = clamp01((1 - d) / 0.45);
        var al = alpha * q * q * (3 - 2 * q);
        i = y * S + x;
        R[i] += (col[0] - R[i]) * al; G[i] += (col[1] - G[i]) * al; B[i] += (col[2] - B[i]) * al;
      }
    }

    // Highlights (towards white) and shadows (towards black): slightly stretched gaussians.
    for (var l = 0; l < 5; l++) {
      var hx = r() * S, hy = r() * S, rad = (16 + r() * 34) * k, stretch = 0.5 + r() * 1.1;
      var amt = l < 3 ? 0.5 + r() * 0.3 : (0.45 + r() * 0.25) * fam.tune[2];
      var inv2 = 1 / (2 * rad * rad), reach = rad * 2.6;
      var hx0 = Math.max(0, Math.floor(hx - reach)), hx1 = Math.min(S - 1, Math.ceil(hx + reach));
      var hy0 = Math.max(0, Math.floor(hy - reach / stretch)), hy1 = Math.min(S - 1, Math.ceil(hy + reach / stretch));
      for (y = hy0; y <= hy1; y++) for (x = hx0; x <= hx1; x++) {
        var ddx = x - hx, ddy = (y - hy) * stretch;
        var gg = Math.exp(-(ddx * ddx + ddy * ddy) * inv2) * amt;
        i = y * S + x;
        if (l < 3) { R[i] += (1 - R[i]) * gg; G[i] += (1 - G[i]) * gg; B[i] += (1 - B[i]) * gg; }
        else { R[i] *= 1 - gg; G[i] *= 1 - gg; B[i] *= 1 - gg; }
      }
    }

    // Big blur: 3 horizontal + vertical box passes (≈ gaussian σ 12 px at 256 px).
    var br = Math.max(1, Math.round(12 * k));
    var tmp = new Float32Array(N);
    var binv = 1 / (2 * br + 1);
    var pass = function (src, dst, start, stride) {
      var first = src[start], last = src[start + (S - 1) * stride];
      var acc = first * (br + 1);
      for (var jj = 1; jj <= br; jj++) acc += src[start + Math.min(S - 1, jj) * stride];
      for (var j2 = 0; j2 < S; j2++) {
        dst[start + j2 * stride] = acc * binv;
        var add = j2 + br + 1, sub = j2 - br;
        acc += (add < S ? src[start + add * stride] : last) - (sub > 0 ? src[start + sub * stride] : first);
      }
    };
    [R, G, B].forEach(function (ch) {
      for (var p = 0; p < 3; p++) {
        for (var yy = 0; yy < S; yy++) pass(ch, tmp, yy * S, 1);
        for (var xx = 0; xx < S; xx++) pass(tmp, ch, xx, S);
      }
    });

    // Levels: luminance stretched (1st percentile ×0.5 → black, 99.5th → white), same hues; then saturation.
    var sat = fam.tune[0], strength = fam.tune[1];
    var hist = new Uint32Array(256);
    for (i = 0; i < N; i++) { var hv = Math.round((0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]) * 255); hist[hv < 0 ? 0 : hv > 255 ? 255 : hv]++; }
    var pct = function (p) { var acc = 0; for (var vv = 0; vv < 256; vv++) { acc += hist[vv]; if (acc >= p * N) return vv / 255; } return 1; };
    var lo = pct(0.01) * 0.5, hi = pct(0.995), sp = Math.max(1e-3, hi - lo);
    var out = new Uint8ClampedArray(N * 4);
    for (i = 0; i < N; i++) {
      var rr = R[i], g2 = G[i], bb = B[i];
      rr = rr * (1 - strength) + clamp01((rr - lo) / sp) * strength;
      g2 = g2 * (1 - strength) + clamp01((g2 - lo) / sp) * strength;
      bb = bb * (1 - strength) + clamp01((bb - lo) / sp) * strength;
      var L = 0.299 * rr + 0.587 * g2 + 0.114 * bb;
      out[i * 4] = Math.round(clamp01(L + (rr - L) * sat) * 255);
      out[i * 4 + 1] = Math.round(clamp01(L + (g2 - L) * sat) * 255);
      out[i * 4 + 2] = Math.round(clamp01(L + (bb - L) * sat) * 255);
      out[i * 4 + 3] = 255;
    }
    return out;
  }

  // ── One family per voice ────────────────────────────────────────────────────
  /** What the eye keeps of a family, measured on its image (4 sample seeds): OKLab lightness,
   *  chroma, dominant hue and hue spread. */
  function familyLook(p) {
    var L = 0, C = 0, A = 0, B = 0, W = 0, n = 0;
    ["look-a", "look-b", "look-c", "look-d"].forEach(function (seed) {
      var px = texturePixels(seed, 40, p, false);
      for (var i = 0; i < px.length; i += 4) {
        var o = srgbToOklab(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255);
        var c = Math.hypot(o[1], o[2]);
        L += o[0]; C += c; n++;
        if (c > 0.03) { A += o[1]; B += o[2]; W += c; }
      }
    });
    return { L: L / n, C: C / n, hue: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360, spread: W ? 1 - Math.hypot(A, B) / W : 1 };
  }
  /** Perceived gap: 1 ≈ 0.12 lightness, or 18° of dominant hue, or 0.25 of spread. */
  function lookGap(x, y) {
    var dh = Math.abs(((x.hue - y.hue + 540) % 360) - 180);
    return Math.hypot((x.L - y.L) / 0.12, dh / 18, (x.spread - y.spread) / 0.25);
  }
  var looks = null;
  function familyLooks() { return looks || (looks = FAMILIES.map(familyLook)); }

  /**
   * Gives each id its own family, never twice (up to 32 ids; beyond, the least used one). Ids that
   * already have a valid family in `existing` keep it. New ids are handled in sorted order: the
   * first takes the family drawn from its id, the next ones the free family most different from
   * those already in use. Same input → same result, everywhere. Returns { id: familyId }.
   */
  function assignFamilies(ids, existing) {
    existing = existing || {};
    var list = (ids || []).map(function (v) { return typeof v === "string" ? v : v && (v.id || v.voice_id); }).filter(Boolean).map(String);
    var valid = function (name) { return Boolean(name && BY_ID.has(name)); };
    var missing = list.filter(function (id) { return !valid(existing[id]); });
    var out = Object.assign({}, existing);
    if (!missing.length) return out;
    var Nf = FAMILIES.length;
    var index = new Map(FAMILIES.map(function (f, i) { return [f.id, i]; }));
    var count = new Array(Nf).fill(0);
    list.forEach(function (id) { if (valid(existing[id])) count[index.get(existing[id])]++; });
    Array.from(new Set(missing)).sort().forEach(function (id) {
      var start = familyStart(id);
      var fewest = Math.min.apply(null, count);
      var free = [];
      for (var k = 0; k < Nf; k++) { var ix = (start + k) % Nf; if (count[ix] === fewest) free.push(ix); }
      var used = [];
      count.forEach(function (c, i) { if (c > 0) used.push(i); });
      var pick = free[0];
      if (used.length && free.length > 1) {
        var Lk = familyLooks();
        var best = -1;
        free.forEach(function (i) {
          var d = Math.min.apply(null, used.map(function (u) { return lookGap(Lk[i], Lk[u]); }));
          if (d > best + 1e-9) { best = d; pick = i; }
        });
      }
      out[id] = FAMILIES[pick].id;
      count[pick]++;
    });
    return out;
  }

  /** Synthetic "speech" level: quick syllables inside slow phrases, with short pauses. */
  function speechLevel(t) {
    var phrase = Math.max(0, Math.sin(t * 0.9) * 0.6 + 0.55);
    var syll = 0.5 + 0.5 * Math.sin(t * 9.3) * Math.sin(t * 3.7 + 1.1);
    var jit = 0.5 + 0.5 * Math.sin(t * 17.1 + Math.sin(t * 5.3));
    return Math.min(1, phrase * (0.35 + 0.65 * syll) * (0.8 + 0.2 * jit));
  }

  // ── WebGL renderer (one context for the whole page) ─────────────────────────
  var VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  var FRAG = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform float uEnergy;",
    "uniform float uLevel;",
    "uniform float uSeed;",
    "uniform float uGrain;",
    "uniform float uClear;",
    "uniform sampler2D uTex;",
    "mat2 rot(float a){ float c = cos(a); float s = sin(a); return mat2(c, -s, s, c); }",
    // "Hash without Sine", David Hoskins, MIT (notice at the top of this file).
    "float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }",
    "float vnoise(vec2 p){",
    "  vec2 i = floor(p); vec2 f = fract(p);",
    "  vec2 u = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);",
    "}",
    "float fbm(vec2 p){",
    "  float v = 0.0; float a = 0.5;",
    "  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = rot(0.6) * p * 2.03 + 11.7; a *= 0.45; }",
    "  return v / 0.7263;",
    "}",
    "void main(){",
    "  vec2 q = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;",
    "  float r = length(q);",
    "  float mask = 1.0 - smoothstep(1.0 - 2.4 / uRes.x, 1.0, r);",
    "  if (mask <= 0.0) { gl_FragColor = vec4(0.0); return; }",
    // Ball: the image sits on a sphere seen from the front, packed towards the rim; slight zoom with the sound.
    "  float rs = min(r, 0.999);",
    "  vec2 sp = q * mix(1.0, asin(rs) / max(rs, 1e-4) / 1.18, 0.85) * (1.0 - 0.035 * uLevel);",
    // Liquid flow: slow rotation + two-level fbm warp that never stops changing.
    "  float t = uTime;",
    "  vec2 p = rot(t * 0.045 + uSeed * 0.0628) * sp;",
    "  vec2 b = p * 0.75 + uSeed * 0.17;",
    "  vec2 w1 = vec2(fbm(b + vec2(0.0, t * 0.21)), fbm(b + vec2(5.2, 1.3) - vec2(t * 0.18, 0.0)));",
    "  vec2 w2 = vec2(fbm(b * 1.1 + 1.8 * w1 + vec2(1.7, 9.2) + t * 0.11), fbm(b * 1.1 + 1.8 * w1 + vec2(8.3, 2.8) - t * 0.13));",
    "  float amp = 0.15 + 0.07 * uEnergy + 0.09 * uLevel;",
    "  vec2 uv = 0.5 + 0.30 * p + (w2 - 0.5) * amp * 2.0 + (w1 - 0.5) * 0.05;",
    "  vec3 col = texture2D(uTex, uv).rgb;",
    // Grade: a bit more contrast and colour, a bit brighter when the voice is loud.
    "  float luma = dot(col, vec3(0.299, 0.587, 0.114));",
    "  col = mix(vec3(luma), col, 1.12);",
    "  col = (col - 0.5) * 1.06 + 0.5;",
    "  col *= 1.0 + 0.06 * uLevel;",
    // Record orb: centre kept light under the black icon.
    "  col = mix(col, vec3(0.96), uClear * (1.0 - smoothstep(0.0, 0.62, r)) * 0.55);",
    // Relief: rim gently darkened, more at the bottom; a touch of light on the top rim.
    "  float z = sqrt(max(0.0, 1.0 - r * r));",
    "  float rim = pow(1.0 - z, 1.6);",
    "  col *= 1.0 - 0.10 * rim - 0.30 * rim * smoothstep(0.15, -0.95, q.y);",
    "  col += 0.06 * pow(1.0 - z, 3.0) * smoothstep(0.2, 0.95, q.y);",
    // Film grain (new every frame), lighter on small orbs.
    "  float g = hash12(floor(gl_FragCoord.xy) + uGrain * vec2(37.0, 17.0)) - 0.5;",
    "  col += g * mix(0.035, 0.085, smoothstep(40.0, 200.0, uRes.x));",
    "  col = clamp(col, 0.0, 1.0);",
    "  gl_FragColor = vec4(col * mask, mask);",
    "}"
  ].join("\n");

  var FRAME_MS = 1000 / 30;
  var FRAME_MS_SMALL = 1000 / 15;
  var SMALL = 28; // CSS px: menu-size orbs run at 15 fps
  /** Render sizes (device px): an orb is drawn at the smallest one that covers it, CSS scales it.
   *  The CRM stops at 288; 384 and 512 keep hero-size orbs sharp. */
  var BUCKETS = [24, 40, 64, 96, 128, 176, 224, 288, 384, 512];
  var MAX_TEXTURES = 64;
  var NEW_TEXTURES_PER_FRAME = 2;
  var UNIFORMS = ["uRes", "uTime", "uEnergy", "uLevel", "uSeed", "uGrain", "uClear", "uTex"];

  function makeSurface(canvas, px) {
    canvas.width = px;
    canvas.height = px;
    var gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: false, powerPreference: "low-power" });
    if (!gl) return null;
    var sh = function (type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
      return s;
    };
    var prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link");
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var a = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    var loc = {};
    UNIFORMS.forEach(function (u) { loc[u] = gl.getUniformLocation(prog, u); });
    gl.uniform1i(loc.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    return { canvas: canvas, gl: gl, loc: loc };
  }

  var textureKey = function (p) { return p.fam.key + "|" + p.seed + "|" + (p.shade && !p.fam.fixed ? 1 : 0); };

  function Renderer() {
    this.sf = null;
    this.offscreen = false; // true: OffscreenCanvas + bitmaprenderer (no copy); false: shared canvas + drawImage
    this.ready = false;
    this.entries = new Map();
    this.textures = new Map();
    this.io = null;
    this.raf = 0;
    this.lastNow = 0;
    this.grain = 0;
    this.failed = false;
    this.reduced = false;
    this.frame = this.frame.bind(this);
  }

  /** false = no WebGL: orbs stay on their CSS gradient. */
  Renderer.prototype.init = function () {
    var self = this;
    if (this.ready) return true;
    if (this.failed || typeof document === "undefined" || typeof IntersectionObserver === "undefined") return false;
    try {
      var top = BUCKETS[BUCKETS.length - 1];
      if (typeof OffscreenCanvas !== "undefined" && "transferToImageBitmap" in OffscreenCanvas.prototype) {
        try { this.sf = makeSurface(new OffscreenCanvas(top, top), top); } catch (e) { this.sf = null; }
        this.offscreen = Boolean(this.sf);
      }
      if (!this.sf) this.sf = makeSurface(document.createElement("canvas"), top);
      if (!this.sf) throw new Error("no webgl");
      this.sf.canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); self.fail(); });
      var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
      this.reduced = Boolean(mq && mq.matches);
      if (mq && mq.addEventListener) mq.addEventListener("change", function (e) {
        self.reduced = e.matches;
        self.entries.forEach(function (en) { en.drawnStatic = false; });
        self.kick();
      });
      document.addEventListener("visibilitychange", function () { self.kick(); });
      this.io = new IntersectionObserver(function (list) {
        list.forEach(function (it) {
          var en = self.entries.get(it.target);
          if (en) en.visible = it.isIntersecting;
        });
        self.kick();
      }, { rootMargin: "64px" });
      this.ready = true;
      return true;
    } catch (e) {
      this.failed = true;
      return false;
    }
  };

  Renderer.prototype.fail = function () {
    if (this.failed) return;
    this.failed = true;
    this.ready = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.textures.clear();
    this.entries.forEach(function (en) { en.onFallback(); });
  };

  Renderer.prototype.register = function (canvas, params, onFallback) {
    if (!this.init()) return false;
    var bitmap = this.offscreen ? canvas.getContext("bitmaprenderer") : null;
    var ctx2d = bitmap ? null : canvas.getContext("2d");
    if (!bitmap && !ctx2d) return false;
    this.entries.set(canvas, {
      canvas: canvas, bitmap: bitmap, ctx2d: ctx2d, params: params, key: textureKey(params), visible: false, hover: false,
      t: params.seedNum * 0.37, energy: params.playing ? 1 : 0, level: 0, phase: params.seedNum, realAt: 0,
      lastDraw: 0, drawnStatic: false, onFallback: onFallback
    });
    this.io.observe(canvas);
    return true;
  };

  Renderer.prototype.update = function (canvas, params) {
    var en = this.entries.get(canvas);
    if (!en) return;
    en.params = params;
    en.key = textureKey(params);
    en.drawnStatic = false;
    this.kick();
  };

  Renderer.prototype.setHover = function (canvas, hover) {
    var en = this.entries.get(canvas);
    if (!en || en.hover === hover) return;
    en.hover = hover;
    this.kick();
  };

  Renderer.prototype.unregister = function (canvas) {
    if (this.io) this.io.unobserve(canvas);
    this.entries.delete(canvas);
  };

  Renderer.prototype.kick = function () {
    if (this.raf || !this.ready) return;
    if (typeof document !== "undefined" && document.hidden) return;
    this.lastNow = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  };

  /** The orb's texture: built on demand (budget per frame), oldest freed beyond 64. */
  Renderer.prototype.texture = function (en, now, budget) {
    var hit = this.textures.get(en.key);
    if (hit) { hit.used = now; return hit.tex; }
    if (budget.left <= 0) return null;
    budget.left--;
    var gl = this.sf.gl;
    var S = TEXTURE_SIZE;
    var p = en.params;
    var px = texturePixels(p.seed, S, p.fam, p.shade);
    var tex = gl.createTexture();
    if (!tex) throw new Error("texture");
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.textures.set(en.key, { tex: tex, used: now });
    if (this.textures.size > MAX_TEXTURES) {
      var inUse = new Set();
      this.entries.forEach(function (x) { inUse.add(x.key); });
      var old = Array.from(this.textures.entries()).filter(function (kv) { return !inUse.has(kv[0]); }).sort(function (a, b) { return a[1].used - b[1].used; });
      var self = this;
      old.slice(0, this.textures.size - MAX_TEXTURES).forEach(function (kv) { gl.deleteTexture(kv[1].tex); self.textures.delete(kv[0]); });
    }
    return tex;
  };

  Renderer.prototype.frame = function (now) {
    this.raf = 0;
    if (!this.ready || document.hidden) return;
    var dt = Math.min(0.1, (now - this.lastNow) / 1000);
    this.lastNow = now;
    this.grain = (this.grain + 1) % 997;
    var more = false;
    var todo = [];
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var reduced = this.reduced;
    this.entries.forEach(function (en) {
      if (!en.visible) return;
      var css = en.canvas.clientWidth;
      if (!css) return;
      // Smoothed liveliness: rest 0, hover 0.65, playing 1; real level when fed, else synthetic speech.
      var p = en.params;
      var target = p.playing ? 1 : p.active ? 0.9 : en.hover ? 0.65 : 0;
      en.energy += (target - en.energy) * Math.min(1, dt * (target > en.energy ? 4 : 1.6));
      en.phase += dt;
      if (typeof p.level === "number" && p.level > 0.01) en.realAt = now;
      var real = typeof p.level === "number" && now - en.realAt < 1500;
      var lv = !p.playing ? 0 : real ? p.level : speechLevel(en.phase);
      en.level += (lv - en.level) * Math.min(1, dt * 14);
      en.t += dt * (0.55 + 1.5 * en.energy + 1.2 * en.level);
      if (reduced) {
        if (en.drawnStatic) return;
      } else {
        more = true;
        if (now - en.lastDraw < (css <= SMALL ? FRAME_MS_SMALL : FRAME_MS)) return;
      }
      var want = css * (css <= SMALL ? Math.min(dpr, 1.5) : dpr);
      var px = BUCKETS[BUCKETS.length - 1];
      for (var i = 0; i < BUCKETS.length; i++) if (BUCKETS[i] >= want) { px = BUCKETS[i]; break; }
      todo.push({ en: en, px: px });
    });
    // Grouped by size: the single context only changes size once per size in use.
    todo.sort(function (a, b) { return a.px - b.px; });
    var budget = { left: NEW_TEXTURES_PER_FRAME };
    for (var i = 0; i < todo.length; i++) {
      var en = todo[i].en;
      try {
        var tex = this.texture(en, now, budget);
        if (!tex) { more = true; continue; } // not built yet: the CSS gradient stays visible
        this.draw(en, todo[i].px, tex);
      } catch (e) {
        this.fail();
        return;
      }
      en.lastDraw = now;
      en.drawnStatic = true;
    }
    if (more) this.raf = requestAnimationFrame(this.frame);
  };

  Renderer.prototype.draw = function (en, px, tex) {
    var sf = this.sf;
    var gl = sf.gl;
    if (gl.isContextLost()) throw new Error("lost");
    if (this.offscreen && sf.canvas.width !== px) { sf.canvas.width = px; sf.canvas.height = px; }
    if (en.canvas.width !== px) { en.canvas.width = px; en.canvas.height = px; }
    gl.viewport(0, 0, px, px);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform2f(sf.loc.uRes, px, px);
    gl.uniform1f(sf.loc.uTime, en.t);
    gl.uniform1f(sf.loc.uEnergy, en.energy);
    gl.uniform1f(sf.loc.uLevel, en.level);
    gl.uniform1f(sf.loc.uSeed, en.params.seedNum);
    gl.uniform1f(sf.loc.uGrain, this.grain);
    gl.uniform1f(sf.loc.uClear, en.params.fam.clearCenter ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (en.bitmap) {
      en.bitmap.transferFromImageBitmap(sf.canvas.transferToImageBitmap());
    } else if (en.ctx2d) {
      // Fallback path: the drawing sits in the bottom-left corner of the shared canvas (WebGL origin).
      var H = sf.canvas.height;
      en.ctx2d.clearRect(0, 0, px, px);
      en.ctx2d.drawImage(sf.canvas, 0, H - px, px, px, 0, 0, px, px);
    }
  };

  var shared = null;
  function renderer() { return shared || (shared = new Renderer()); }

  // ── DOM ─────────────────────────────────────────────────────────────────────
  var CSS = [
    ".vo-orb{position:relative;flex:none;display:inline-block;vertical-align:middle;border-radius:9999px;box-sizing:border-box}",
    ".vo-orb.vo-fill{display:block;width:100%;height:auto;aspect-ratio:1/1}",
    ".vo-pulse{position:absolute;inset:0;border-radius:9999px}",
    ".vo-ball{position:absolute;inset:0;overflow:hidden;border-radius:9999px;isolation:isolate;transform:translateZ(0);" +
      "background:radial-gradient(circle at 30% 26%,var(--vo-c1) 0%,transparent 58%),radial-gradient(circle at 72% 62%,var(--vo-c2) 0%,transparent 55%)," +
      "radial-gradient(circle at 40% 85%,var(--vo-c3) 0%,transparent 60%),linear-gradient(160deg,var(--vo-c1),var(--vo-c0))}",
    ".vo-shine{position:absolute;inset:0;border-radius:9999px;pointer-events:none;background:radial-gradient(circle at 50% 38%,transparent 58%,rgba(0,0,0,.22) 100%)}",
    ".vo-canvas{position:absolute;inset:0;width:100%;height:100%;border-radius:9999px;display:none}",
    ".vo-gl .vo-canvas{display:block}",
    ".vo-gl .vo-shine{display:none}",
    ".vo-playing:not(.vo-gl) .vo-pulse{animation:vo-pulse 1.6s ease-in-out infinite}",
    ".vo-active:not(.vo-gl) .vo-pulse{animation:vo-pulse 2.2s ease-in-out infinite}",
    ".vo-btn{position:absolute;inset:0;display:grid;place-items:center;margin:0;padding:0;border:0;border-radius:9999px;background:transparent;color:#000;cursor:pointer;font:inherit;-webkit-appearance:none;appearance:none;-webkit-tap-highlight-color:transparent}",
    ".vo-icon{display:block;width:42%;height:42%;transition:transform .15s ease;filter:drop-shadow(0 0 1.5px rgba(255,255,255,.45))}",
    ".vo-icon>svg{display:block;width:100%;height:100%}",
    ".vo-light-icon .vo-btn{color:#fff}",
    ".vo-light-icon .vo-icon{filter:drop-shadow(0 0 1.5px rgba(0,0,0,.45))}",
    ".vo-btn:hover .vo-icon{transform:scale(1.1)}",
    ".vo-btn:focus-visible{outline:2px solid #3987e5;outline-offset:3px}",
    "@media (pointer:coarse){.vo-btn::after{content:\"\";position:absolute;inset:-6px;border-radius:9999px}}",
    "@keyframes vo-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}",
    "@media (prefers-reduced-motion:reduce){.vo-playing:not(.vo-gl) .vo-pulse,.vo-active:not(.vo-gl) .vo-pulse{animation:none}.vo-icon{transition:none}}"
  ].join("\n");

  function injectCss() {
    if (typeof document === "undefined" || document.getElementById("voice-orb-css")) return;
    var st = document.createElement("style");
    st.id = "voice-orb-css";
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  var SVG_NS = "http://www.w3.org/2000/svg";
  // Same icons as the CRM: play / pause on voice orbs, mic / stop on the record orb.
  var ICONS = {
    play: [{ fill: "currentColor" }, [["path", { d: "M8.2 5.2c0-.9 1-1.5 1.8-1l10.2 6.8c.7.5.7 1.5 0 2L10 19.8c-.8.5-1.8-.1-1.8-1z" }]]],
    pause: [{ fill: "currentColor" }, [["rect", { x: "6", y: "4.5", width: "4.2", height: "15", rx: "1.2" }], ["rect", { x: "13.8", y: "4.5", width: "4.2", height: "15", rx: "1.2" }]]],
    mic: [{ fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round" },
      [["rect", { x: "8.5", y: "2.5", width: "7", height: "12", rx: "3.5", fill: "currentColor" }], ["path", { d: "M5 11a7 7 0 0 0 14 0M12 18v3.5" }]]],
    stop: [{ fill: "currentColor" }, [["rect", { x: "4.5", y: "4.5", width: "15", height: "15", rx: "3.5" }]]]
  };
  function iconSvg(name) {
    var spec = ICONS[name];
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    Object.keys(spec[0]).forEach(function (k) { svg.setAttribute(k, spec[0][k]); });
    spec[1].forEach(function (c) {
      var el = document.createElementNS(SVG_NS, c[0]);
      Object.keys(c[1]).forEach(function (k) { el.setAttribute(k, c[1][k]); });
      svg.appendChild(el);
    });
    return svg;
  }

  function levelOf(v) {
    if (v == null) return null;
    var n = Number(v);
    return isFinite(n) ? Math.max(0, Math.min(1, n)) : null;
  }

  /**
   * Creates an orb inside `element`. Options:
   *   family   "violet" | "record" | a palette from VoiceOrb.families   (exact colours)
   *   seed     any string (a voice id…): picks the arrangement, plus a slight per-seed shade;
   *            alone, it also picks the family
   *   colors   { dark, mid, light } hex (or { ramp: [5], accents: [5] }): your own family
   *   size     px (default 64) or "fill" (100 % of the element's width)
   *   playing  speech-like motion; level drives it when you feed setLevel
   *   level    0–1 real audio level (optional)
   *   active   livelier, without the speech rhythm (e.g. "thinking")
   *   onPlay   function(orb): adds a round play/pause button on the orb (mic/stop on "record")
   *   label    accessible name, e.g. the voice's name
   */
  function create(element, options) {
    if (!element || typeof element.appendChild !== "function") throw new TypeError("VoiceOrb.create: the first argument must be a DOM element");
    var o = options || {};
    injectCss();
    var st = {
      seed: o.seed != null && o.seed !== "" ? String(o.seed) : null,
      fam: resolveFamily(o.colors != null ? o.colors : o.family),
      playing: Boolean(o.playing),
      active: Boolean(o.active),
      level: levelOf(o.level),
      label: o.label != null ? String(o.label) : "",
      icon: o.icon === "mic" || o.icon === "play" ? o.icon : null
    };
    var destroyed = false;
    var gl = false;

    var root = document.createElement("div");
    root.className = "vo-orb";
    var pulse = document.createElement("div");
    pulse.className = "vo-pulse";
    var ball = document.createElement("div");
    ball.className = "vo-ball";
    var canvas = document.createElement("canvas");
    canvas.className = "vo-canvas";
    canvas.setAttribute("aria-hidden", "true");
    var shine = document.createElement("span");
    shine.className = "vo-shine";
    ball.appendChild(canvas);
    pulse.appendChild(ball);
    pulse.appendChild(shine);
    root.appendChild(pulse);
    var btn = null, iconBox = null;
    if (typeof o.onPlay === "function") {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vo-btn";
      iconBox = document.createElement("span");
      iconBox.className = "vo-icon";
      btn.appendChild(iconBox);
      btn.addEventListener("click", function () { o.onPlay(handle); });
      root.appendChild(btn);
    }

    function resolved() {
      var fam = st.fam || FAMILIES[familyStart(st.seed || "voice")];
      // No seed: the family's id seeds the image and colours stay exact (no per-seed shade).
      var seed = st.seed || (st.fam ? fam.id : "voice");
      return { fam: fam, seed: seed, shade: Boolean(st.seed) || !st.fam };
    }
    var params = null;
    function sync() {
      var r = resolved();
      params = { seed: r.seed, fam: r.fam, shade: r.shade, seedNum: seedNumber(r.seed), playing: st.playing, active: st.active, level: st.level };
      var c = fallbackColors(r.seed, r.fam, r.shade);
      for (var i = 0; i < 4; i++) root.style.setProperty("--vo-c" + i, c[i]);
      root.classList.toggle("vo-playing", st.playing);
      root.classList.toggle("vo-active", st.active);
      root.classList.toggle("vo-light-icon", iconTone(r.seed, r.fam, r.shade) === "light");
      root.setAttribute("data-orb", st.playing ? "playing" : "idle");
      root.setAttribute("data-orb-family", r.fam.id);
      if (btn) {
        var mic = st.icon ? st.icon === "mic" : r.fam === RECORD;
        var verb = mic ? (st.playing ? "Stop" : "Record") : (st.playing ? "Pause" : "Play");
        btn.setAttribute("aria-label", st.label ? verb + " " + st.label : verb);
        btn.setAttribute("aria-pressed", st.playing ? "true" : "false");
        btn.title = btn.getAttribute("aria-label");
        while (iconBox.firstChild) iconBox.removeChild(iconBox.firstChild);
        iconBox.appendChild(iconSvg(mic ? (st.playing ? "stop" : "mic") : (st.playing ? "pause" : "play")));
        root.removeAttribute("role");
        root.removeAttribute("aria-label");
        root.removeAttribute("aria-hidden");
      } else if (st.label) {
        root.setAttribute("role", "img");
        root.setAttribute("aria-label", st.label);
        root.removeAttribute("aria-hidden");
      } else {
        root.setAttribute("aria-hidden", "true");
      }
      if (gl) renderer().update(canvas, params);
    }
    function setSize(size) {
      if (size === "fill" || size === "100%") {
        root.classList.add("vo-fill");
        root.style.width = "";
        root.style.height = "";
      } else {
        var n = Number(size);
        if (!isFinite(n) || n <= 0) n = 64;
        root.classList.remove("vo-fill");
        root.style.width = n + "px";
        root.style.height = n + "px";
      }
    }

    var onEnter = function () { if (gl) renderer().setHover(canvas, true); };
    var onLeave = function () { if (gl) renderer().setHover(canvas, false); };
    root.addEventListener("pointerenter", onEnter);
    root.addEventListener("pointerleave", onLeave);

    setSize(o.size == null ? 64 : o.size);
    sync();
    element.appendChild(root);
    gl = renderer().register(canvas, params, function () {
      gl = false;
      root.classList.remove("vo-gl");
      root.setAttribute("data-orb-engine", "css");
    });
    root.classList.toggle("vo-gl", gl);
    root.setAttribute("data-orb-engine", gl ? "webgl" : "css");

    var handle = {
      /** The orb's root element (inside the element you passed). */
      element: root,
      /** The orb's colour family. */
      get family() { return pub(resolved().fam); },
      get playing() { return st.playing; },
      /** "webgl" while animated by the shader, "css" on the static gradient. */
      get engine() { return gl ? "webgl" : "css"; },
      setPlaying: function (on) { if (destroyed) return handle; st.playing = Boolean(on); sync(); return handle; },
      /** Real audio level 0–1 while playing; null = back to the synthetic speech level. */
      setLevel: function (v) { if (destroyed) return handle; st.level = levelOf(v); params.level = st.level; return handle; },
      setActive: function (on) { if (destroyed) return handle; st.active = Boolean(on); sync(); return handle; },
      /** A family id, a palette, { dark, mid, light } colours, or null (the seed's own family). */
      setFamily: function (f) { if (destroyed) return handle; st.fam = resolveFamily(f); sync(); return handle; },
      setSeed: function (s) { if (destroyed) return handle; st.seed = s != null && s !== "" ? String(s) : null; sync(); return handle; },
      setSize: function (size) { if (destroyed) return handle; setSize(size); return handle; },
      setLabel: function (label) { if (destroyed) return handle; st.label = label != null ? String(label) : ""; sync(); return handle; },
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        if (gl) renderer().unregister(canvas);
        gl = false;
        root.removeEventListener("pointerenter", onEnter);
        root.removeEventListener("pointerleave", onLeave);
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
    return handle;
  }

  return Object.freeze({
    version: VERSION,
    create: create,
    /** The 32 colour families, in the CRM order: { id, name, dark, mid, light, ramp, accents }. */
    families: Object.freeze(FAMILIES.map(pub)),
    /** The silver orb, reserved for recording. */
    record: pub(RECORD),
    /** A family by id ("record" included), or undefined. */
    family: function (id) {
      var f = resolveFamily(String(id || ""));
      return f ? pub(f) : undefined;
    },
    /** The family drawn from a seed (what an orb with only `seed` shows). */
    familyFor: function (seed) { return pub(FAMILIES[familyStart(seed == null ? "" : String(seed))]); },
    assignFamilies: assignFamilies,
    /** The orb's source image as RGBA pixels (same options as create: family / seed / colors). */
    texture: function (opts) {
      opts = opts || {};
      var seed = opts.seed != null && opts.seed !== "" ? String(opts.seed) : null;
      var fam = resolveFamily(opts.colors != null ? opts.colors : opts.family);
      var f = fam || FAMILIES[familyStart(seed || "voice")];
      return texturePixels(seed || (fam ? f.id : "voice"), opts.size || TEXTURE_SIZE, f, Boolean(seed) || !fam);
    }
  });
})();

export default VoiceOrb;
