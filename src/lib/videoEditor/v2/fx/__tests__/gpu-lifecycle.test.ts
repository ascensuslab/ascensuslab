// Retouch (fx) — cycle de vie GPU avec un WebGL2 factice (Proxy : chaque appel est muet,
// les constantes sont des nombres stables) et des <video>/OffscreenCanvas factices :
//   - <video> en seek : ni l'envoi ni le cache du dernier rendu ne gardent l'image d'avant ;
//     après « seeked », le même frameTime renvoie les bons pixels ;
//   - contexte perdu PENDANT le pipeline : « context-lost », jamais un canvas vide « ok » ;
//   - contexte perdu pendant la liaison des programmes : ready() attend le retour au lieu de
//     conclure « unsupported » ; Programs.poll/finish ne concluent rien tant qu'il est perdu ;
//   - copie 2D comptée dans le budget et libérée avec la texture ; clés inutilisées oubliées ;
//   - source sans CORS : souillure retenue (pas de nouvelle copie ni de drawImage à chaque
//     image) tant que la source n'est pas rechargée.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createFxEngine } from "../engine";
import { GpuBudget } from "../gpu/context";
import { Programs } from "../gpu/program";
import { SLOT_IDLE_FRAMES, SourceUploader, type UploadRequest } from "../gpu/upload";
import type { FxEngineStatus } from "../types";

/* ─────────────── Factices ─────────────── */

const counts = { copies: 0, draws: 0 };

/** Copie 2D : drawImage d'une source sans CORS la salit (comme un vrai canvas). */
class FakeOffscreenCanvas {
  tainted = false;
  constructor(public width: number, public height: number) { counts.copies++; }
  getContext(kind: string): unknown {
    if (kind !== "2d") return null;
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- test fake ported from the CRM: the 2d context hands back its canvas
    const canvas = this;
    return {
      canvas,
      setTransform() {}, globalAlpha: 1, globalCompositeOperation: "source-over", imageSmoothingEnabled: true, imageSmoothingQuality: "low",
      drawImage(src: { noCors?: boolean }) { counts.draws++; if (src.noCors) canvas.tainted = true; },
    };
  }
}

class FakeVideo {
  videoWidth = 200;
  videoHeight = 100;
  seeking = false;
  readyState = 4;
  src = "https://media.example/clip.mp4";
  currentSrc = "https://media.example/clip.mp4";
  crossOrigin: string | null = "anonymous";
  noCors = false;
}

interface FakeGlState {
  lost: boolean;
  /** Perte déclenchée au premier appel de ce nom (puis remise à null). */
  loseOn: string | null;
  texUploads: number;
}

function securityError(): Error {
  const e = new Error("The video element contains cross-origin data.");
  e.name = "SecurityError";
  return e;
}

function fakeGl(): { gl: WebGL2RenderingContext; state: FakeGlState } {
  const state: FakeGlState = { lost: false, loseOn: null, texUploads: 0 };
  const consts = new Map<string, number>();
  const K = (name: string): number => {
    let v = consts.get(name);
    if (v === undefined) { v = 0x1000 + consts.size; consts.set(name, v); }
    return v;
  };
  const hit = (name: string): void => { if (state.loseOn === name) { state.lost = true; state.loseOn = null; } };
  const upload = (name: string) => (...args: unknown[]): void => {
    hit(name);
    const px = args[args.length - 1] as { tainted?: boolean } | null;
    if (!state.lost && px && px.tainted) throw securityError();
    state.texUploads++;
  };
  const special: Record<string, unknown> = {
    isContextLost: () => state.lost,
    getExtension: () => null,
    getParameter: (p: number) => (p === K("MAX_VIEWPORT_DIMS") ? new Int32Array([4096, 4096]) : 4096),
    getProgramParameter: () => { hit("getProgramParameter"); return state.lost ? null : true; },
    getShaderInfoLog: () => "",
    getProgramInfoLog: () => "",
    texImage2D: upload("texImage2D"),
    texSubImage2D: upload("texSubImage2D"),
  };
  const gl = new Proxy({}, {
    get(_t, p) {
      if (typeof p !== "string") return undefined;
      if (p in special) return special[p];
      if (/^[A-Z0-9_]+$/.test(p)) return K(p);
      return () => { hit(p); return state.lost ? null : {}; };
    },
  }) as unknown as WebGL2RenderingContext;
  return { gl, state };
}

/** Canvas du contexte : rend le WebGL2 factice et garde ses écouteurs (perte / retour). */
class FakeGlCanvas {
  width = 1;
  height = 1;
  listeners = new Map<string, (e: Event) => void>();
  constructor(private gl: WebGL2RenderingContext) {}
  getContext(kind: string): unknown { return kind === "webgl2" ? this.gl : null; }
  addEventListener(t: string, f: (e: Event) => void): void { this.listeners.set(t, f); }
  removeEventListener(t: string): void { this.listeners.delete(t); }
  fire(t: string): void { this.listeners.get(t)?.({ preventDefault() {} } as unknown as Event); }
}

const G = globalThis as unknown as Record<string, unknown>;
const saved: Record<string, unknown> = {};
before(() => {
  for (const k of ["OffscreenCanvas", "HTMLVideoElement"]) saved[k] = G[k];
  G.OffscreenCanvas = FakeOffscreenCanvas;
  G.HTMLVideoElement = FakeVideo;
});
after(() => {
  for (const [k, v] of Object.entries(saved)) G[k] = v;
});

const COLOR = { color: { exposure: 20 } };

function engineWith(): { engine: ReturnType<typeof createFxEngine>; state: FakeGlState; canvas: FakeGlCanvas; statuses: FxEngineStatus[] } {
  const { gl, state } = fakeGl();
  const canvas = new FakeGlCanvas(gl);
  const statuses: FxEngineStatus[] = [];
  const engine = createFxEngine({ canvas: canvas as unknown as OffscreenCanvas, onStatus: (s) => statuses.push(s) });
  return { engine, state, canvas, statuses };
}

function req(key: string, source: CanvasImageSource, frame: number, frameTime = 1): UploadRequest {
  return {
    key, source, sourceCrop: { sx: 0, sy: 0, sw: 200, sh: 100 }, srcRect: { x: 0, y: 0, w: 1, h: 1 }, region: { x: 0, y: 0, w: 1, h: 1 },
    out: { w: 400, h: 400 }, zoom: 1, frameTime, maxTexture: 4096, wantMips: () => false, epoch: 1, frame,
  };
}

/* ─────────────── Tests ─────────────── */

describe("engine: paused seek (GPU-01)", () => {
  it("never reuses the pixels read while the <video> was seeking", async () => {
    const { engine } = engineWith();
    assert.equal(await engine.ready(), true);
    const v = new FakeVideo();
    const src = v as unknown as CanvasImageSource;
    const d0 = counts.draws;
    assert.equal(engine.renderFrame(src, COLOR, null, 1, 100, 100).ok, true);
    assert.equal(counts.draws, d0 + 1);
    // Même image, rien rendu entre-temps : cache du dernier rendu.
    assert.equal(engine.renderFrame(src, COLOR, null, 1, 100, 100).ok, true);
    assert.equal(counts.draws, d0 + 1);
    // Seek : currentTime vaut déjà 2, l'élément montre encore l'image de 1.
    v.seeking = true; v.readyState = 1;
    assert.equal(engine.renderFrame(src, COLOR, null, 2, 100, 100).ok, true);
    assert.equal(counts.draws, d0 + 2);
    // « seeked » : même frameTime, l'image doit être relue.
    v.seeking = false; v.readyState = 4;
    assert.equal(engine.renderFrame(src, COLOR, null, 2, 100, 100).ok, true);
    assert.equal(counts.draws, d0 + 3, "the draw after 'seeked' re-uploads the frame");
    assert.equal(engine.renderFrame(src, COLOR, null, 2, 100, 100).ok, true);
    assert.equal(counts.draws, d0 + 3, "settled frames are cached again");
    engine.dispose();
  });

  it("uploader: a seeking or not-ready <video> upload is never reused", () => {
    const { gl } = fakeGl();
    const up = new SourceUploader(gl, new GpuBudget(1e9));
    const v = new FakeVideo();
    const src = v as unknown as CanvasImageSource;
    v.seeking = true;
    assert.equal((up.upload(req("k", src, 1)) as { reused: boolean }).reused, false);
    v.seeking = false; v.readyState = 1;
    assert.equal((up.upload(req("k", src, 2)) as { reused: boolean }).reused, false);
    v.readyState = 4;
    assert.equal((up.upload(req("k", src, 3)) as { reused: boolean }).reused, false);
    assert.equal((up.upload(req("k", src, 4)) as { reused: boolean }).reused, true);
  });
});

describe("engine: context lost during a frame (GPU-02)", () => {
  it("returns context-lost instead of an empty ok canvas", async () => {
    const { engine, state } = engineWith();
    assert.equal(await engine.ready(), true);
    const src = new FakeVideo() as unknown as CanvasImageSource;
    state.loseOn = "drawArrays";
    const r = engine.renderFrame(src, COLOR, null, 1, 100, 100);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.reason, "context-lost");
    assert.equal(engine.status, "lost");
    engine.dispose();
  });
});

describe("compile: context lost while linking (GPU-04)", () => {
  it("Programs.poll/finish conclude nothing while the context is lost", () => {
    const { gl, state } = fakeGl();
    const progs = new Programs(gl, null);
    progs.start([{ name: "a", vs: "v", fs: "f" }, { name: "b", vs: "v", fs: "g", optional: "cas" }]);
    state.lost = true;
    assert.equal(progs.poll(), false);
    const res = progs.finish();
    assert.equal(res.lost, true);
    assert.equal(progs.done(), false);
    state.lost = false;
    const ok = progs.finish();
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.disabled, []);
    assert.equal(progs.done(), true);
  });

  it("ready() waits for the restore instead of reporting unsupported", async () => {
    const { engine, state, canvas, statuses } = engineWith();
    state.loseOn = "getProgramParameter";
    const job = engine.ready();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(engine.status, "lost");
    state.lost = false;
    canvas.fire("webglcontextrestored");
    assert.equal(await job, true);
    assert.equal(engine.status, "ready");
    assert.equal(statuses.includes("unsupported"), false, `statuses: ${statuses.join(" → ")}`);
    engine.dispose();
  });
});

describe("uploader: 2D copy memory (GPU-06)", () => {
  it("counts the copy in the budget and frees it with the texture", () => {
    const { gl } = fakeGl();
    const budget = new GpuBudget(1e9);
    const up = new SourceUploader(gl, budget);
    const src = new FakeVideo() as unknown as CanvasImageSource;
    const c0 = counts.copies;
    assert.equal(up.upload(req("k", src, 1)).ok, true);
    assert.equal(counts.copies, c0 + 1);
    assert.equal(budget.total, 200 * 100 * 4 * 2, "texture + copy");
    budget.drop("src:k");
    assert.equal(budget.total, 0);
    // La copie est partie avec la texture : le prochain envoi en refait une.
    const r = up.upload(req("k", src, 2));
    assert.equal(r.ok && r.reused, false);
    assert.equal(counts.copies, c0 + 2);
  });

  it("forgets keys no render has read for SLOT_IDLE_FRAMES renders", () => {
    const { gl } = fakeGl();
    const budget = new GpuBudget(1e9);
    const up = new SourceUploader(gl, budget);
    const src = new FakeVideo() as unknown as CanvasImageSource;
    up.upload(req("old|preview", src, 1));
    up.upload(req("live|preview", src, SLOT_IDLE_FRAMES + 2));
    up.sweep(SLOT_IDLE_FRAMES + 2);
    assert.deepEqual(up.keys(), ["live|preview"]);
    assert.equal(budget.has("src:old|preview"), false);
    assert.equal(budget.has("src:live|preview"), true);
  });
});

describe("uploader: tainted source (GPU-07)", () => {
  it("remembers the taint until the source is reloaded", () => {
    const { gl, state } = fakeGl();
    const up = new SourceUploader(gl, new GpuBudget(1e9));
    const v = new FakeVideo();
    v.noCors = true; v.crossOrigin = null;
    const src = v as unknown as CanvasImageSource;
    const c0 = counts.copies, d0 = counts.draws, t0 = state.texUploads;
    const first = up.upload(req("k", src, 1));
    assert.equal(!first.ok && first.reason, "tainted");
    assert.equal(counts.copies, c0 + 1);
    assert.equal(counts.draws, d0 + 1);
    for (let i = 2; i < 10; i++) {
      const r = up.upload(req("k", src, i, i / 30));
      assert.equal(!r.ok && r.reason, "tainted");
    }
    assert.equal(counts.copies, c0 + 1, "no new copy per frame");
    assert.equal(counts.draws, d0 + 1, "no drawImage per frame");
    assert.equal(state.texUploads, t0);
    // refreshMedia : même élément, nouvelle URL (blob: locale) lue avec CORS.
    v.src = v.currentSrc = "blob:local-copy"; v.noCors = false; v.crossOrigin = "anonymous";
    const ok = up.upload(req("k", src, 10));
    assert.equal(ok.ok, true);
    assert.equal(counts.copies, c0 + 2);
  });
});
