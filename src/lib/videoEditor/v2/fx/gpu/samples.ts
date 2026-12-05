// Retouch (fx) — produits d'échantillons (champ composé + table des lignes) et leurs textures.
//
// Produits : cache LRU de 24, clé (analyse, k, empreinte de la géométrie, gains) ; un raté
// appelle buildSample (WP3, synchrone, 3 à 5 ms) avec les gains du plan (enveloppés) ou, en
// attendant le plan, les gains instantanés rawGains. prefetch() les prépare à l'avance pour
// l'export (dans le Worker s'il existe, sinon ici en rendant la main entre deux échantillons) :
// même code TS des deux côtés, donc les mêmes Float32Array au bit près.
// Textures : LRU de 8, champ en RG16F (gw × gh), lignes en R16F (ROW_N × 1), toujours envoyés
// en demi-flottants convertis ICI (gpu/half.ts) : les octets ne dépendent pas du pilote.

import { ROW_N, type ClipFx, type FxAnalysis, type FxClipPlan, type FxWorkerClient, type SampleGains, type SampleProducts } from "../types";
import { fxGeoHash } from "../schema/needs";
import { buildSample, gainsKey, rawGains } from "../warp";
import type { GpuBudget } from "./context";
import { toHalfArray } from "./half";
import { fnv1aBytes } from "../debug/trace";

export const PRODUCTS_CACHE = 24;
export const SAMPLE_TEXTURES = 8;

class Lru<V> {
  private m = new Map<string, V>();
  constructor(private cap: number, private onEvict?: (k: string, v: V) => void) {}
  get(k: string): V | undefined {
    const v = this.m.get(k);
    if (v !== undefined) { this.m.delete(k); this.m.set(k, v); }
    return v;
  }
  set(k: string, v: V): void {
    if (this.m.has(k)) this.m.delete(k);
    this.m.set(k, v);
    while (this.m.size > this.cap) {
      const first = this.m.keys().next().value as string;
      const old = this.m.get(first)!;
      this.m.delete(first);
      this.onEvict?.(first, old);
    }
  }
  delete(k: string): void { this.m.delete(k); }
  clear(): void { this.m.clear(); }
  values(): IterableIterator<V> { return this.m.values(); }
  keys(): IterableIterator<string> { return this.m.keys(); }
}

export interface SampleTextures {
  field: WebGLTexture | null;
  row: WebGLTexture | null;
  /** Empreinte des octets envoyés (trace du banc). */
  hash: number;
  epoch: number;
  free: () => void;
}

/** Gains de l'échantillon k : ceux du plan s'il correspond à cette géométrie, sinon instantanés. */
export function planGains(plan: FxClipPlan | null | undefined, an: FxAnalysis, k: number, geoHash: string): SampleGains | null {
  if (!plan || plan.analysisId !== an.id || plan.geoHash !== geoHash) return null;
  const g = plan.gains;
  if (!(k >= 0 && k < g.body.length)) return null;
  return { body: g.body[k], rows: g.rows[k], face: g.face[k], composite: g.composite[k] };
}

export class SampleStore {
  private products = new Lru<SampleProducts>(PRODUCTS_CACHE);
  private raw = new Lru<SampleGains>(64);
  private tex: Lru<SampleTextures>;
  private inflight = new Map<string, Promise<void>>();

  constructor(private o: {
    worker?: FxWorkerClient | null;
    /** Octets FXA1 d'une analyse (pour le Worker), si connus. */
    bytesOf?: (analysisId: string) => Uint8Array | null;
    budget?: GpuBudget | null;
    log?: (event: string, data?: Record<string, unknown>) => void;
  } = {}) {
    this.tex = new Lru<SampleTextures>(SAMPLE_TEXTURES, (k, v) => {
      if (this.o.budget?.has(`sample:${k}`)) this.o.budget.drop(`sample:${k}`);
      else v.free();
    });
  }

  gains(an: FxAnalysis, k: number, fx: ClipFx, plan: FxClipPlan | null, geoHash = fxGeoHash(fx)): SampleGains {
    const p = planGains(plan, an, k, geoHash);
    if (p) return p;
    const key = `${an.id}|${k}|${geoHash}`;
    let g = this.raw.get(key);
    if (!g) { g = rawGains(an, k, fx); this.raw.set(key, g); }
    return g;
  }

  private key(an: FxAnalysis, k: number, geoHash: string, gains: SampleGains): string {
    return `${an.id}|${k}|${geoHash}|${gainsKey(gains)}`;
  }

  /** Produits de l'échantillon k (synchrone ; calculés au besoin). */
  get(an: FxAnalysis, k: number, fx: ClipFx, plan: FxClipPlan | null): SampleProducts {
    const geo = fxGeoHash(fx);
    const gains = this.gains(an, k, fx, plan, geo);
    const key = this.key(an, k, geo, gains);
    let p = this.products.get(key);
    if (!p) {
      p = buildSample(an, k, fx, gains);
      this.products.set(key, p);
    }
    return p;
  }

  /** Déjà en cache (sans calcul) ? */
  has(an: FxAnalysis, k: number, fx: ClipFx, plan: FxClipPlan | null): boolean {
    const geo = fxGeoHash(fx);
    return !!this.products.get(this.key(an, k, geo, this.gains(an, k, fx, plan, geo)));
  }

  /** Prépare les échantillons k0..k1 (inclus). */
  async prefetch(an: FxAnalysis, fx: ClipFx, plan: FxClipPlan | null, k0: number, k1: number, signal?: AbortSignal): Promise<void> {
    const geo = fxGeoHash(fx);
    const worker = this.o.worker && this.o.worker.available ? this.o.worker : null;
    const bytes = worker ? this.o.bytesOf?.(an.id) ?? null : null;
    for (let k = Math.max(0, k0); k <= Math.min(an.n - 1, k1); k++) {
      if (signal?.aborted) return;
      const gains = this.gains(an, k, fx, plan, geo);
      const key = this.key(an, k, geo, gains);
      if (this.products.get(key)) continue;
      let job = this.inflight.get(key);
      if (!job) {
        job = (async () => {
          let p: SampleProducts | null = null;
          if (worker && bytes) {
            try { p = await worker.sample(an.id, bytes, k, fx, gains); } catch (e) { this.o.log?.("fx:sample-worker-failed", { error: String(e) }); }
          }
          if (!p) {
            await new Promise<void>((r) => setTimeout(r, 0));
            p = buildSample(an, k, fx, gains);
          }
          this.products.set(key, p);
        })().finally(() => this.inflight.delete(key));
        this.inflight.set(key, job);
      }
      await job;
    }
  }

  /** Textures d'un produit (RG16F / R16F, demi-flottants CPU). */
  textures(gl: WebGL2RenderingContext, p: SampleProducts, epoch: number): SampleTextures {
    const key = `${p.analysisId}|${p.k}|${p.geoHash}|${p.gainsKey}`;
    const hit = this.tex.get(key);
    if (hit && hit.epoch === epoch) { this.o.budget?.touch(`sample:${key}`); return hit; }
    let h = 0x811c9dc5;
    let field: WebGLTexture | null = null, row: WebGLTexture | null = null, bytes = 0;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (p.field) {
      const half = toHalfArray(p.field);
      h = fnv1aBytes(new Uint8Array(half.buffer, half.byteOffset, half.byteLength), h);
      field = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, field);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, p.gw, p.gh, 0, gl.RG, gl.HALF_FLOAT, half);
      setLinear(gl);
      bytes += p.gw * p.gh * 4;
    }
    if (p.row) {
      const half = toHalfArray(p.row);
      h = fnv1aBytes(new Uint8Array(half.buffer, half.byteOffset, half.byteLength), h ^ 0x9e3779b9);
      row = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, row);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, p.row.length || ROW_N, 1, 0, gl.RED, gl.HALF_FLOAT, half);
      setLinear(gl);
      bytes += (p.row.length || ROW_N) * 2;
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    let freed = false;
    const free = (): void => {
      if (freed) return;
      freed = true;
      try { if (field) gl.deleteTexture(field); if (row) gl.deleteTexture(row); } catch { /* contexte perdu */ }
      this.tex.delete(key);
    };
    const t: SampleTextures = { field, row, hash: h >>> 0, epoch, free };
    this.o.budget?.track(`sample:${key}`, bytes, free);
    this.tex.set(key, t);
    return t;
  }

  /** Contexte perdu : les textures sont mortes (les produits CPU restent). */
  forgetGl(): void {
    this.tex.clear();
  }

  clear(): void {
    this.products.clear();
    this.raw.clear();
    this.tex.clear();
  }
}

function setLinear(gl: WebGL2RenderingContext): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
