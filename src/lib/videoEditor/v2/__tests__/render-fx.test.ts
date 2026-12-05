// Tests de l'étage Retouch dans render.ts (spec §12.1, §18) :
//   - render.ts s'importe dans Node sans lever (ops.ts et le serveur l'importent) ;
//   - GARDE-FOU : pour des projets SANS fx (chemin direct, calque isolé, transitions,
//     incrustation, détourage), le journal des appels Canvas2D de renderFrame est
//     identique à celui capturé AVANT l'ajout de l'étage (empreintes ci-dessous) ;
//   - avec un crochet fx factice, son canvas et son recadrage sont dessinés, la géométrie
//     (geo) ne change pas ;
//   - un crochet qui lève remonte l'erreur et laisse la pile save/restore équilibrée ;
//   - fxOutSize et fxToFrame (clip plein cadre = exactement W×H ; rotation et miroir
//     identiques à drawGeo).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
// Réenregistrer les empreintes (seulement si un changement VOULU du rendu classique) :
//   FX_GOLDEN_RECORD=1 npx tsx --test lib/video-editor/v2/__tests__/render-fx.test.ts
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { type Frame, type MediaLayer, frameAt, mediaLayersOf } from "../evaluate";
import { type MediaRef, type Project, newProject } from "../model";
import * as ops from "../ops";
import * as render from "../render";
import type { FrameSources } from "../render";

/* ─────────────── Canvas 2D factice qui consigne chaque appel ─────────────── */

const LOG: string[] = [];
let nextCanvas = 0;
let nextGrad = 0;

const fnv = (bytes: ArrayLike<number>): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i] & 0xff; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
};

interface Named { __name: string }
const isNamed = (v: unknown): v is Named => !!v && typeof v === "object" && "__name" in (v as object);

function fmt(v: unknown): string {
  if (typeof v === "number") return Object.is(v, -0) ? "-0" : String(v);
  if (typeof v === "string") return JSON.stringify(v);
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  if (isNamed(v)) return v.__name;
  if (typeof v === "object" && v && "data" in v && "width" in v && "height" in v) {
    const d = v as { width: number; height: number; data: Uint8ClampedArray };
    return `ID(${d.width}x${d.height}:${fnv(d.data)})`;
  }
  return JSON.stringify(v);
}

const STATE_PROPS = new Set([
  "globalAlpha", "globalCompositeOperation", "filter", "fillStyle", "strokeStyle", "lineWidth", "lineJoin", "font", "letterSpacing",
  "textBaseline", "textAlign", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY",
]);

class FakeCtx {
  depth = 0;
  maxDepth = 0;
  state: Record<string, unknown> = { globalAlpha: 1, globalCompositeOperation: "source-over", filter: "none", font: "10px sans-serif" };
  constructor(readonly canvas: FakeCanvas) {}
}

function makeCtx(canvas: FakeCanvas): FakeCtx & Record<string, unknown> {
  const base = new FakeCtx(canvas);
  const id = canvas.__name;
  const methods: Record<string, (...a: unknown[]) => unknown> = {
    save: () => { base.depth++; base.maxDepth = Math.max(base.maxDepth, base.depth); },
    restore: () => { base.depth--; },
    measureText: (s: unknown) => ({ width: String(s).length * 7.25 }),
    getImageData: (_x: unknown, _y: unknown, w: unknown, h: unknown) => {
      const W = Number(w), H = Number(h), data = new Uint8ClampedArray(W * H * 4);
      // Motif déterministe : un fond vert, des pixels de peau, des dégradés.
      for (let i = 0; i < W * H; i++) {
        const x = i % W, y = (i / W) | 0;
        const green = (x + y) % 3 !== 0;
        data[i * 4] = green ? 20 + (x % 40) : 200;
        data[i * 4 + 1] = green ? 220 - (y % 30) : 150;
        data[i * 4 + 2] = green ? 30 : 120;
        data[i * 4 + 3] = 255;
      }
      return { width: W, height: H, data };
    },
    createRadialGradient: (...a: unknown[]) => gradient("radial", a),
    createLinearGradient: (...a: unknown[]) => gradient("linear", a),
  };
  return new Proxy(base as FakeCtx & Record<string, unknown>, {
    get(t, k) {
      if (k === "canvas") return canvas;
      if (k === "__depth") return base.depth;
      if (typeof k !== "string") return undefined;
      if (STATE_PROPS.has(k)) return base.state[k];
      return (...args: unknown[]) => {
        LOG.push(`${id}.${k}(${args.map(fmt).join(",")})`);
        const m = methods[k];
        return m ? m(...args) : undefined;
      };
    },
    set(_t, k, v) {
      if (typeof k === "string") { base.state[k] = v; LOG.push(`${id}.${k}=${fmt(v)}`); }
      return true;
    },
  });
}

function gradient(kind: string, args: unknown[]): Named & { addColorStop(o: number, c: string): void } {
  const name = `G${nextGrad++}`;
  LOG.push(`${name}=${kind}(${args.map(fmt).join(",")})`);
  return { __name: name, addColorStop: (o: number, c: string) => { LOG.push(`${name}.addColorStop(${fmt(o)},${fmt(c)})`); } };
}

class FakeCanvas implements Named {
  __name: string;
  ctx: ReturnType<typeof makeCtx> | null = null;
  constructor(public width: number, public height: number) {
    this.__name = `C${nextCanvas++}`;
    LOG.push(`new ${this.__name}(${width}x${height})`);
  }
  getContext(type: string, opts?: unknown) {
    LOG.push(`${this.__name}.getContext(${fmt(type)},${fmt(opts)})`);
    this.ctx ??= makeCtx(this);
    return this.ctx;
  }
}
(globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = FakeCanvas;

/* ─────────────── Projets de référence (sans fx) ─────────────── */

const vid = (id: string, duration: number, w = 1080, h = 1920): MediaRef => ({ id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `k/${id}` }, duration, width: w, height: h, hasAudio: true });
const img = (id: string, w = 1000, h = 1000): MediaRef => ({ id, kind: "image", name: `${id}.jpg`, source: { type: "r2", key: `k/${id}` }, width: w, height: h });

function sourcesFor(p: Project, extra: Partial<FrameSources> = {}): FrameSources {
  return {
    image: (l: MediaLayer) => {
      const m = l.media;
      if (!m) return null;
      return { __name: `src:${m.id}@${l.sourceTime.toFixed(4)}`, width: m.width ?? 0, height: m.height ?? 0 } as unknown as CanvasImageSource;
    },
    mask: (l: MediaLayer) => ({ __name: `mask:${l.item.id}`, width: 144, height: 256 }) as unknown as CanvasImageSource,
    ...extra,
  };
  void p;
}

/** Plein cadre : filtre (calques de couleur), réglages, vignette, flou d'entrée, texte, sous-titres. */
function directProject(): Project {
  let p = newProject("t@x.com");
  p = ops.addMedia(p, { media: vid("a", 10), id: "A", duration: 4 });
  p = ops.setFilter(p, { id: "A", filter: "clarendon", intensity: 0.8 });
  p = ops.setAdjust(p, { id: "A", adjust: { temperature: 30, vignette: 20, brightness: 10, sharpen: 20, highlights: -15, shadows: 25, tint: -10 } });
  p = ops.setEffect(p, { id: "A", effect: "blurIn" });
  p = ops.addMedia(p, { media: vid("b", 10, 1920, 1080), id: "B", duration: 3 });
  p = ops.setEffect(p, { id: "B", effect: "flashStrobe" });
  p = ops.addText(p, { text: "Hello there big world of Reels", id: "T", start: 0, duration: 8, style: { bg: "solid", outline: true, shadow: true, align: "left" } });
  p = ops.addText(p, { text: "Snap band", id: "S", start: 1, duration: 2, style: { snap: true } });
  p = ops.addCaptions(p, { words: [{ w: "one", s: 0.1, e: 0.5 }, { w: "two", s: 0.5, e: 0.9 }, { w: "three", s: 0.9, e: 1.6 }, { w: "four", s: 4.2, e: 4.8 }], idPrefix: "cap" });
  return p;
}

/** Calques isolés : superpositions réduites, tournées, en miroir, recadrées, effets à tampon. */
function layerProject(): Project {
  let p = newProject("t@x.com");
  p = ops.addMedia(p, { media: vid("a", 10), id: "A", duration: 6 });
  p = ops.setEffect(p, { id: "A", effect: "glow" });
  p = ops.addOverlay(p, { media: img("s"), id: "S", at: 0, duration: 6 });
  p = ops.setTransform(p, { id: "S", transform: { scale: 0.5, rotation: 15, flipH: true, x: 0.4, y: 0.6, opacity: 0.8 } });
  p = ops.setFilter(p, { id: "S", filter: "nashville", intensity: 1 });
  p = ops.setCrop(p, { id: "S", crop: { x: 0.1, y: 0.15, w: 0.6, h: 0.7 } });
  p = ops.setAdjust(p, { id: "S", adjust: { vignette: 40 } });
  p = ops.addOverlay(p, { media: vid("v", 10, 720, 1280), id: "V", at: 0, duration: 2 });
  p = ops.setEffect(p, { id: "V", effect: "rgbSplit" });
  p = ops.setTransform(p, { id: "V", transform: { scale: 0.4, flipV: true } });
  p = ops.addOverlay(p, { media: vid("w", 10, 720, 1280), id: "W", at: 2, duration: 2 });
  p = ops.setEffect(p, { id: "W", effect: "vhs" });
  p = ops.addOverlay(p, { media: vid("x", 10, 720, 1280), id: "X", at: 4, duration: 2 });
  p = ops.setEffect(p, { id: "X", effect: "fisheye" });
  p = ops.addOverlay(p, { media: vid("y", 10, 720, 1280), id: "Y", at: 4, duration: 2 });
  p = ops.setEffect(p, { id: "Y", effect: "mirrorSplit" });
  p = ops.setTransform(p, { id: "Y", transform: { scale: 0.6 }, fit: "fill" });
  p = ops.addOverlay(p, { media: vid("z", 10, 720, 1280), id: "Z", at: 0, duration: 6 });
  p = ops.setEffect(p, { id: "Z", effect: "shake" });
  return p;
}

const KINDS = ["fade", "dissolve", "slideLeft", "slideUp", "zoomIn", "zoomOut", "spin", "blur", "flash", "glitch", "whip"] as const;

/** Transitions : une paire de clips par sorte, au milieu de la fenêtre. */
function transitionProject(kind: (typeof KINDS)[number]): Project {
  let p = newProject("t@x.com");
  p = ops.addMedia(p, { media: vid("a", 10), id: "A", duration: 3, inPoint: 1 });
  p = ops.addMedia(p, { media: vid("b", 10, 1440, 1080), id: "B", duration: 3, inPoint: 2 });
  p = ops.setFilter(p, { id: "B", filter: "lofi" });
  p = ops.setTransition(p, { id: "A", kind, duration: 1 });
  return p;
}

/** Incrustation (fond vert) et détourage. */
function chromaProject(): Project {
  let p = newProject("t@x.com");
  p = ops.addMedia(p, { media: vid("a", 10, 96, 160), id: "A", duration: 4 });
  p = ops.setChromaKey(p, { id: "A", chromaKey: { color: "#00FF00", similarity: 0.4, smoothness: 0.1 } });
  p = ops.addOverlay(p, { media: vid("c", 10, 120, 200), id: "C", at: 0, duration: 4 });
  p = ops.setChromaKey(p, { id: "C", chromaKey: { color: "#0000FF", similarity: 0.3, smoothness: 0 } });
  p = ops.setCutout(p, { id: "C", cutout: true });
  p = ops.addOverlay(p, { media: vid("m", 10), id: "M", at: 0, duration: 4 });
  p = ops.setCutout(p, { id: "M", cutout: true });
  p = ops.setTransform(p, { id: "M", transform: { scale: 0.5, rotation: -30 } });
  p = ops.setCrop(p, { id: "M", crop: { x: 0.2, y: 0, w: 0.5, h: 0.9 } });
  return p;
}

interface Fixture { name: string; project: () => Project; times: number[]; W: number; H: number }
const FIXTURES: Fixture[] = [
  { name: "direct", project: directProject, times: [0, 0.3, 1.2, 4.5, 6.2], W: 1080, H: 1920 },
  { name: "direct-small", project: directProject, times: [0.7, 5.1], W: 405, H: 720 },
  { name: "layer", project: layerProject, times: [0.5, 2.7, 4.9], W: 1080, H: 1920 },
  ...KINDS.map((k): Fixture => ({ name: `transition-${k}`, project: () => transitionProject(k), times: [2.6, 3, 3.35], W: 540, H: 960 })),
  { name: "chroma", project: chromaProject, times: [0.4, 2], W: 360, H: 640 },
];

function runFixture(f: Fixture, extra: Partial<FrameSources> = {}, mutate?: (p: Project) => Project): { log: string[]; depth: number; target: string } {
  const p0 = f.project();
  const p = mutate ? mutate(p0) : p0;
  const target = new FakeCanvas(f.W, f.H);
  const ctx = target.getContext("2d") as unknown as CanvasRenderingContext2D;
  LOG.length = 0;
  for (const t of f.times) {
    const frame: Frame = frameAt(p, t);
    LOG.push(`# t=${t}`);
    render.renderFrame(ctx, f.W, f.H, frame, sourcesFor(p, extra));
  }
  return { log: LOG.slice(), depth: (ctx as unknown as { __depth: number }).__depth, target: target.__name };
}

const sha = (lines: string[]): string => createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 32);

/* Empreintes du journal capturées sur render.ts AVANT l'étage Retouch (commit adb7c40). « direct » et
   « direct-small » réenregistrées le 18/11/2026 : seul ctx.font diffère (polices IG, b1f176e puis 17d0277). */
const GOLDEN: Record<string, { hash: string; lines: number }> = {
  "direct": { hash: "7764971aea7b05a7b627f3c6af97ba4d", lines: 690 },
  "direct-small": { hash: "f6a1afb2a3b165ea2c9f615197d9e046", lines: 266 },
  "layer": { hash: "88db4281e4e14f0140eb844bd8401adc", lines: 1005 },
  "transition-fade": { hash: "87dda10b230960cf026271c5c93731c3", lines: 193 },
  "transition-dissolve": { hash: "fd14281f77df6c548d0a2b525e3c52af", lines: 225 },
  "transition-slideLeft": { hash: "d5e46f382e5180464f643c6667f4b735", lines: 225 },
  "transition-slideUp": { hash: "c59a979d35e7e331cc83219abdac90f6", lines: 225 },
  "transition-zoomIn": { hash: "798658ed856ba33ed97360dc501632b9", lines: 231 },
  "transition-zoomOut": { hash: "122ba56b8ccd3533788e285bbcfa0056", lines: 231 },
  "transition-spin": { hash: "e77e97dbe67f6c97ad47aa1f159fc683", lines: 216 },
  "transition-blur": { hash: "e4ffa75d7adb413a031e193ff7e74cea", lines: 231 },
  "transition-flash": { hash: "2c58c2eabfef871cea3fe540c0b6d925", lines: 249 },
  "transition-glitch": { hash: "1f9c5b30ee2f6a054902d3bb40edf3b8", lines: 244 },
  "transition-whip": { hash: "e1c9cd65ce5ce700b37e45634ed4ea23", lines: 231 },
  "chroma": { hash: "aa5644d441a68c5d536ae5cf19fc3ebf", lines: 136 },
};

describe("render.ts : import", () => {
  it("s'importe dans Node sans DOM et garde ses exports", () => {
    assert.equal(typeof render.renderFrame, "function");
    assert.ok(render.FILTER_IDS.includes("clarendon"));
  });
});

describe("render.ts : rendu classique inchangé (garde-fou)", () => {
  const record = process.env.FX_GOLDEN_RECORD === "1";
  const recorded: Record<string, { hash: string; lines: number }> = {};
  // Les canvas de travail de render.ts sont partagés entre les appels : l'ordre des
  // projets est fixe, chaque projet est rendu une fois dans cet ordre.
  for (const f of FIXTURES) {
    it(`journal identique : ${f.name}`, () => {
      const r = runFixture(f);
      assert.equal(r.depth, 0, "save/restore équilibrés");
      const got = { hash: sha(r.log), lines: r.log.length };
      recorded[f.name] = got;
      if (record) return;
      assert.deepEqual(got, GOLDEN[f.name], `journal Canvas2D changé pour « ${f.name} »`);
    });
  }
  it("enregistrement des empreintes", () => {
    if (record) console.log(`FX_GOLDEN ${JSON.stringify(recorded)}`);
    assert.ok(true);
  });
});

/* ─────────────── Étage Retouch (crochet sources.fx) ─────────────── */

const withFx = (p: Project): Project => {
  // fx posé directement (comme un projet relu) : seul render.ts est testé ici.
  const tracks = p.tracks.map((tr) => ({ ...tr, items: tr.items.map((it) => (it.type === "media" ? { ...it, fx: { grain: { amount: 30 } } } : it)) }));
  return { ...p, tracks };
};
/** Journal comparable d'une passe à l'autre : canvas de sortie renommé, créations retirées. */
const strip = (r: { log: string[]; target: string }): string[] => {
  const grads = new Map<string, string>();
  return r.log
    .filter((l) => !l.startsWith("new C") && !/\.getContext\(/.test(l))
    .map((l) => (l.startsWith(`${r.target}.`) ? `OUT${l.slice(r.target.length)}` : l))
    .map((l) => l.replace(/\bG\d+\b/g, (g) => { if (!grads.has(g)) grads.set(g, `g${grads.size}`); return grads.get(g)!; }));
};

describe("render.ts : étage Retouch", () => {
  it("fx sans crochet, ou crochet qui rend null : journal identique au rendu classique", () => {
    for (const f of FIXTURES) {
      runFixture(f); // canvas de travail chauds : les trois passes suivantes partent du même état
      const classic = strip(runFixture(f));
      const noHook = strip(runFixture(f, {}, withFx));
      let calls = 0;
      const nullHook = runFixture(f, { fx: () => { calls++; return null; } }, withFx);
      assert.deepEqual(noHook, classic, `fx sans crochet : ${f.name}`);
      assert.deepEqual(strip(nullHook), classic, `crochet null : ${f.name}`);
      assert.equal(nullHook.depth, 0);
      assert.ok(calls > 0, `le crochet est appelé : ${f.name}`);
    }
  });

  it("le canvas et le recadrage du crochet sont dessinés à la même place (geo inchangé)", () => {
    const f: Fixture = { name: "hook", project: () => {
      let p = newProject("t@x.com");
      p = ops.addMedia(p, { media: vid("a", 10), id: "A", duration: 4 });
      p = ops.setFilter(p, { id: "A", filter: "clarendon" });
      p = ops.addOverlay(p, { media: vid("o", 10, 720, 1280), id: "O", at: 0, duration: 4 });
      p = ops.setTransform(p, { id: "O", transform: { scale: 0.5, rotation: 20, flipH: true, x: 0.3, y: 0.7 } });
      p = ops.setCrop(p, { id: "O", crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.6 } });
      return withFx(p);
    }, times: [1.5], W: 1080, H: 1920 };
    const classic = runFixture(f, { fx: () => null });
    const reqs: { id: string; req: render.LayerFxRequest }[] = [];
    const hooked = runFixture(f, {
      fx: (l, req) => {
        reqs.push({ id: l.item.id, req });
        const c = new FakeCanvas(req.outW, req.outH);
        c.__name = `FX:${l.item.id}`;
        return { canvas: c as unknown as CanvasImageSource, crop: { sx: 0, sy: 0, sw: req.outW, sh: req.outH } };
      },
    });
    assert.equal(hooked.depth, 0);
    const draws = (log: string[], who: RegExp) => log.filter((l) => l.includes(".drawImage(") && who.test(l)).map((l) => l.replace(/^[^(]*\(([^,]+),(.*)\)$/, "$2").split(",").map(Number));
    const cDraw = draws(classic.log, /drawImage\(src:/), hDraw = draws(hooked.log, /drawImage\(FX:/);
    assert.equal(cDraw.length, 2);
    assert.equal(hDraw.length, 2);
    for (let i = 0; i < 2; i++) {
      // Destination identique (dx, dy, dw, dh) ; source = tout le canvas du crochet.
      assert.deepEqual(hDraw[i].slice(4), cDraw[i].slice(4), "même rectangle de destination");
      const r = reqs[i].req;
      assert.deepEqual(hDraw[i].slice(0, 4), [0, 0, r.outW, r.outH]);
    }
    // Clip principal plein cadre : traité exactement à la taille du cadre.
    const main = reqs.find((r) => r.id === "A")!.req;
    assert.equal(main.outW, 1080);
    assert.equal(main.outH, 1920);
    assert.deepEqual(main.srcRect, { x: 0, y: 0, w: 1, h: 1 });
    assert.deepEqual(main.region, { x: 0, y: 0, w: 1, h: 1 });
    assert.deepEqual(main.srcSize, { w: 1080, h: 1920 });
    assert.deepEqual(main.crop, { sx: 0, sy: 0, sw: 1080, sh: 1920 });
    assert.equal(main.timelineTime, 1.5);
    [1, 0, 0, 1, 0, 0].forEach((v, i) => assert.ok(Math.abs(main.toFrame[i] - v) < 1e-9, `toFrame[${i}]`));
    const ov = reqs.find((r) => r.id === "O")!.req;
    assert.deepEqual(ov.region, { x: 0.1, y: 0.2, w: 0.5, h: 0.6 });
    assert.deepEqual(ov.srcRect, { x: 0, y: 0, w: 1, h: 1 }, "sans incrustation : srcRect = média entier");
    assert.deepEqual(ov.crop, { sx: 72, sy: 256, sw: 360, sh: 768 });
  });

  it("après incrustation ou détourage, srcRect = le recadrage du clip", () => {
    const f: Fixture = { name: "hook-chroma", project: () => {
      let p = newProject("t@x.com");
      p = ops.addMedia(p, { media: vid("a", 10, 96, 160), id: "A", duration: 4 });
      p = ops.setCrop(p, { id: "A", crop: { x: 0.25, y: 0.1, w: 0.5, h: 0.8 } });
      p = ops.setChromaKey(p, { id: "A", chromaKey: { color: "#00FF00", similarity: 0.4, smoothness: 0.1 } });
      p = ops.addOverlay(p, { media: vid("m", 10, 120, 200), id: "M", at: 0, duration: 4 });
      p = ops.setCutout(p, { id: "M", cutout: true });
      return withFx(p);
    }, times: [1], W: 360, H: 640 };
    const reqs = new Map<string, render.LayerFxRequest>();
    runFixture(f, { fx: (l, req) => { reqs.set(l.item.id, req); return null; } });
    assert.deepEqual(reqs.get("A")!.srcRect, { x: 0.25, y: 0.1, w: 0.5, h: 0.8 });
    assert.deepEqual(reqs.get("A")!.region, { x: 0.25, y: 0.1, w: 0.5, h: 0.8 });
    assert.equal(reqs.get("A")!.crop.sx, 0, "l'image incrustée commence au recadrage");
    assert.deepEqual(reqs.get("M")!.srcRect, { x: 0, y: 0, w: 1, h: 1 }, "détourage sans recadrage : média entier");
    assert.deepEqual(reqs.get("A")!.srcSize, { w: 96, h: 160 });
  });

  it("un crochet qui lève remonte l'erreur et laisse save/restore équilibrés", () => {
    for (const f of [FIXTURES[0], FIXTURES[2], FIXTURES[5]]) {
      const target = new FakeCanvas(f.W, f.H);
      const ctx = target.getContext("2d") as unknown as CanvasRenderingContext2D;
      const p = withFx(f.project());
      const t = f.name.startsWith("transition") ? 3 : f.times[0];
      assert.throws(() => render.renderFrame(ctx, f.W, f.H, frameAt(p, t), sourcesFor(p, { fx: () => { throw new Error("context lost"); } })), /context lost/);
      assert.equal((ctx as unknown as { __depth: number }).__depth, 0, `pile équilibrée : ${f.name}`);
      // Le canvas reste utilisable : un rendu suivant se passe normalement.
      render.renderFrame(ctx, f.W, f.H, frameAt(p, t), sourcesFor(p));
      assert.equal((ctx as unknown as { __depth: number }).__depth, 0);
    }
  });
});

describe("fxOutSize / fxToFrame", () => {
  const geo = (o: Partial<render.Geo>): render.Geo => ({ cx: 540, cy: 960, dw: 1080, dh: 1920, rot: 0, flipH: false, flipV: false, ...o });

  it("clip plein cadre : exactement W×H, transformation identité", () => {
    for (const [W, H] of [[1080, 1920], [2160, 3840], [540, 960], [1920, 1080]] as const) {
      const g = geo({ cx: W / 2, cy: H / 2, dw: W, dh: H });
      assert.deepEqual(render.fxOutSize(g, W, H), { w: W, h: H });
      const m = render.fxToFrame(g, W, H);
      const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`);
      [1, 0, 0, 1, 0, 0].forEach((v, i) => near(m[i], v));
    }
  });

  it("plafonds : 1,2 × l'aire du cadre et 4096 px de côté, jamais agrandi", () => {
    const big = render.fxOutSize(geo({ dw: 4000, dh: 6000 }), 1080, 1920);
    assert.ok(big.w * big.h <= 1.2 * 1080 * 1920 * 1.01, "aire plafonnée");
    assert.ok(Math.abs(big.w / big.h - 4000 / 6000) < 0.01, "proportions gardées");
    const tall = render.fxOutSize(geo({ dw: 500, dh: 9000 }), 4000, 8000);
    assert.ok(Math.max(tall.w, tall.h) <= 4096);
    const small = render.fxOutSize(geo({ dw: 300, dh: 400 }), 1080, 1920);
    assert.deepEqual(small, { w: 300, h: 400 });
    const neg = render.fxOutSize(geo({ dw: -300, dh: 400 }), 1080, 1920);
    assert.deepEqual(neg, { w: 300, h: 400 });
    assert.deepEqual(render.fxOutSize(geo({ dw: 0.2, dh: 0.1 }), 1080, 1920), { w: 1, h: 1 });
  });

  it("rotation et miroirs : mêmes coins que drawGeo", () => {
    // drawGeo : translate(cx, cy) · rotate(rot) · scale(±1, ±1) · drawImage(-dw/2, -dh/2, dw, dh).
    const viaDrawGeo = (g: render.Geo, u: number, v: number): [number, number] => {
      let x = -g.dw / 2 + u * g.dw, y = -g.dh / 2 + v * g.dh;
      if (g.flipH) x = -x;
      if (g.flipV) y = -y;
      const r = (g.rot * Math.PI) / 180;
      const xr = g.rot ? x * Math.cos(r) - y * Math.sin(r) : x, yr = g.rot ? x * Math.sin(r) + y * Math.cos(r) : y;
      return [xr + g.cx, yr + g.cy];
    };
    const cases: render.Geo[] = [
      geo({ cx: 300, cy: 700, dw: 640, dh: 480, rot: 30, flipH: true }),
      geo({ cx: 200, cy: 100, dw: 500, dh: 900, rot: -75, flipV: true }),
      geo({ cx: 540, cy: 960, dw: 1200, dh: 2133, rot: 180, flipH: true, flipV: true }),
      geo({ cx: 10, cy: 20, dw: 320, dh: 240 }),
    ];
    for (const g of cases) {
      const o = render.fxOutSize(g, 1080, 1920);
      const m = render.fxToFrame(g, o.w, o.h);
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.25, 0.6]]) {
        const x = u * o.w, y = v * o.h;
        const got = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
        const want = viaDrawGeo(g, u, v);
        assert.ok(Math.abs(got[0] - want[0]) < 1e-6 && Math.abs(got[1] - want[1]) < 1e-6, `coin (${u}, ${v}) : ${got} ≠ ${want}`);
      }
    }
  });
});
