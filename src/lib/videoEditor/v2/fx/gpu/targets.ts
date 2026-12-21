// Retouch (fx) — cibles de rendu (texture + framebuffer) réutilisées d'une image à l'autre.
//
// Formats : « rgba16f » (EXT_color_buffer_float, niveau 16f), « rgba8 ». Filtrage linéaire,
// bords prolongés. Un pool par (taille, format) : une image prend ses cibles, les rend à la
// fin ; les cibles non reprises depuis un moment sont libérées (et toutes sont comptées dans
// le budget GPU). La sortie MRT de la déformation (couleur + masques) a son propre framebuffer.

import type { GpuBudget } from "./context";

export type TargetFormat = "rgba16f" | "rgba8";

export interface Target {
  id: number;
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
  fmt: TargetFormat;
  bytes: number;
  lastUse: number;
}

export interface MrtTarget {
  fbo: WebGLFramebuffer;
  c0: Target;
  c1: Target;
  /** the skin mask for the tone (r): S before the eye / brow / lip / nostril cut-outs */
  c2: Target;
}

const BPP: Record<TargetFormat, number> = { rgba16f: 8, rgba8: 4 };

/** Crée une texture 2D vide au format donné (filtrage linéaire, bords prolongés). */
export function allocTexture(gl: WebGL2RenderingContext, w: number, h: number, fmt: TargetFormat): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (fmt === "rgba16f") gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
  else gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export class TargetPool {
  private free = new Map<string, Target[]>();
  private busy = new Set<Target>();
  private nextId = 1;
  private frame = 0;
  private mrts = new Map<string, MrtTarget>();

  constructor(private gl: WebGL2RenderingContext, private budget: GpuBudget) {}

  /** Début d'une image. */
  begin(frame: number): void {
    this.frame = frame;
  }

  acquire(w: number, h: number, fmt: TargetFormat): Target {
    const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
    const key = `${W}x${H}:${fmt}`;
    const list = this.free.get(key);
    let t = list?.pop();
    if (!t) t = this.create(W, H, fmt);
    t.lastUse = this.frame;
    this.budget.touch(`target:${t.id}`);
    this.busy.add(t);
    return t;
  }

  release(t: Target | null | undefined): void {
    if (!t || !this.busy.has(t)) return;
    this.busy.delete(t);
    const key = `${t.w}x${t.h}:${t.fmt}`;
    let list = this.free.get(key);
    if (!list) { list = []; this.free.set(key, list); }
    list.push(t);
  }

  /** Sortie MRT de la déformation : couleur (fmt0) + masques (rgba8), mêmes dimensions. */
  mrt(w: number, h: number, fmt0: TargetFormat): MrtTarget {
    const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
    const key = `${W}x${H}:${fmt0}`;
    let m = this.mrts.get(key);
    if (!m) {
      const gl = this.gl;
      const c0 = this.createTex(W, H, fmt0), c1 = this.createTex(W, H, "rgba8"), c2 = this.createTex(W, H, "rgba8");
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c0.tex, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, c1.tex, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, c2.tex, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
      m = { fbo, c0, c1, c2 };
      this.mrts.set(key, m);
      const id = `mrt:${key}`;
      this.budget.track(id, c0.bytes + c1.bytes + c2.bytes, () => {
        this.mrts.delete(key);
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(c0.tex);
        gl.deleteTexture(c1.tex);
        gl.deleteTexture(c2.tex);
      });
    }
    this.budget.touch(`mrt:${key}`);
    return m;
  }

  private createTex(W: number, H: number, fmt: TargetFormat): Target {
    const gl = this.gl;
    const tex = allocTexture(gl, W, H, fmt);
    return { id: this.nextId++, tex, fbo: null as unknown as WebGLFramebuffer, w: W, h: H, fmt, bytes: W * H * BPP[fmt], lastUse: this.frame };
  }

  private create(W: number, H: number, fmt: TargetFormat): Target {
    const gl = this.gl;
    const t = this.createTex(W, H, fmt);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    t.fbo = fbo;
    this.budget.track(`target:${t.id}`, t.bytes, () => this.destroy(t));
    return t;
  }

  private destroy(t: Target): void {
    const key = `${t.w}x${t.h}:${t.fmt}`;
    const list = this.free.get(key);
    if (list) {
      const i = list.indexOf(t);
      if (i >= 0) list.splice(i, 1);
    }
    this.busy.delete(t);
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
  }

  /** Libère les cibles libres non reprises depuis `age` images. */
  sweep(age = 90): void {
    for (const list of this.free.values()) {
      for (const t of [...list]) if (this.frame - t.lastUse > age) this.budget.drop(`target:${t.id}`);
    }
  }

  /** Libère tout ce qui n'est pas en cours d'usage (trim). */
  trim(): void {
    for (const list of this.free.values()) for (const t of [...list]) this.budget.drop(`target:${t.id}`);
    for (const key of [...this.mrts.keys()]) this.budget.drop(`mrt:${key}`);
  }

  /** Contexte perdu : poignées mortes, on oublie tout. */
  forget(): void {
    this.free.clear();
    this.busy.clear();
    this.mrts.clear();
  }
}
