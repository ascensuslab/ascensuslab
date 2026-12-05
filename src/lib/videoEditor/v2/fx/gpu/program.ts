// Retouch (fx) — programmes GLSL : compilation (parallèle si KHR_parallel_shader_compile),
// liaison, emplacements des uniformes en cache, setters typés.
//
// Les programmes « de base » (déformation, grade, sortie, flous) sont obligatoires : un échec
// rend le moteur « unsupported ». Les facultatifs (bloom, CAS, aberration) qui ne compilent pas
// sont listés dans caps().disabled et leur passe est sautée (avertissement « pass-disabled »).
// Contexte perdu pendant la compilation : COMPLETION_STATUS_KHR vaut alors true et LINK_STATUS
// null ; poll() répond « pas fini » et finish() « perdu » sans rien conclure (sinon chaque
// programme passerait pour un échec et le moteur pour « unsupported »).
// Toujours l'attribut 0 = aPos (triangle plein écran ou triangles de l'atlas).

import type { FxOptionalPass } from "../types";

export interface ProgramDef {
  name: string;
  vs: string;
  fs: string;
  /** Passe facultative (sinon programme obligatoire). */
  optional?: FxOptionalPass;
}

export class Prog {
  private locs = new Map<string, WebGLUniformLocation | null>();
  constructor(readonly gl: WebGL2RenderingContext, readonly program: WebGLProgram, readonly name: string) {}

  use(): this {
    this.gl.useProgram(this.program);
    return this;
  }
  loc(name: string): WebGLUniformLocation | null {
    let l = this.locs.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.program, name);
      this.locs.set(name, l);
    }
    return l;
  }
  f1(n: string, x: number): this { const l = this.loc(n); if (l) this.gl.uniform1f(l, x); return this; }
  f2(n: string, x: number, y: number): this { const l = this.loc(n); if (l) this.gl.uniform2f(l, x, y); return this; }
  f3(n: string, x: number, y: number, z: number): this { const l = this.loc(n); if (l) this.gl.uniform3f(l, x, y, z); return this; }
  f4(n: string, x: number, y: number, z: number, w: number): this { const l = this.loc(n); if (l) this.gl.uniform4f(l, x, y, z, w); return this; }
  f1v(n: string, v: Float32Array | number[]): this { const l = this.loc(n); if (l) this.gl.uniform1fv(l, v); return this; }
  f4v(n: string, v: Float32Array | number[]): this { const l = this.loc(n); if (l) this.gl.uniform4fv(l, v); return this; }
  i1(n: string, x: number): this { const l = this.loc(n); if (l) this.gl.uniform1i(l, x); return this; }
  u1(n: string, x: number): this { const l = this.loc(n); if (l) this.gl.uniform1ui(l, x >>> 0); return this; }
  m2(n: string, m: Float32Array): this { const l = this.loc(n); if (l) this.gl.uniformMatrix2fv(l, false, m); return this; }
  m3(n: string, m: Float32Array): this { const l = this.loc(n); if (l) this.gl.uniformMatrix3fv(l, false, m); return this; }
  /** Lie une texture à l'unité `unit` et le sampler `n` à cette unité. */
  tex(n: string, unit: number, t: WebGLTexture | null, target: number = this.gl.TEXTURE_2D): this {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, t);
    return this.i1(n, unit);
  }
}

interface Pending { def: ProgramDef; vs: WebGLShader; fs: WebGLShader; p: WebGLProgram }

export interface CompileResult {
  /** Tous les programmes obligatoires sont liés. */
  ok: boolean;
  disabled: FxOptionalPass[];
  /** Messages des échecs (journal). */
  errors: string[];
  /** Contexte perdu pendant la liaison : rien n'est conclu, le jeu est à refaire au retour. */
  lost?: boolean;
}

const LOST: CompileResult = Object.freeze({ ok: false, disabled: [], errors: [], lost: true }) as CompileResult;

/** Jeu de programmes d'un contexte (à refaire après une perte). */
export class Programs {
  private pending: Pending[] = [];
  private ready = new Map<string, Prog>();
  private result: CompileResult | null = null;

  constructor(private gl: WebGL2RenderingContext, private parallel: { COMPLETION_STATUS_KHR: number } | null) {}

  /** Lance la compilation de tous les programmes (non bloquant avec l'extension parallèle). */
  start(defs: readonly ProgramDef[]): void {
    const gl = this.gl;
    const cache = new Map<string, WebGLShader>();
    const shader = (type: number, src: string): WebGLShader => {
      const key = `${type}:${src}`;
      let s = cache.get(key);
      if (!s) {
        s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        cache.set(key, s);
      }
      return s;
    };
    for (const def of defs) {
      const vs = shader(gl.VERTEX_SHADER, def.vs), fs = shader(gl.FRAGMENT_SHADER, def.fs);
      const p = gl.createProgram()!;
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.bindAttribLocation(p, 0, "aPos");
      gl.linkProgram(p);
      this.pending.push({ def, vs, fs, p });
    }
  }

  /** true quand tout est compilé (sans bloquer si l'extension parallèle existe). */
  poll(): boolean {
    if (this.result) return true;
    if (this.gl.isContextLost()) return false;
    if (!this.parallel) return true;
    const st = this.parallel.COMPLETION_STATUS_KHR;
    return this.pending.every((x) => this.gl.getProgramParameter(x.p, st) !== false);
  }

  /** Termine (bloquant si besoin) et range les programmes liés. */
  finish(): CompileResult {
    if (this.result) return this.result;
    const gl = this.gl;
    if (gl.isContextLost()) return LOST;
    const status = this.pending.map((x) => gl.getProgramParameter(x.p, gl.LINK_STATUS) === true);
    // Perdu pendant une liaison bloquante : les statuts lus ne veulent rien dire.
    if (gl.isContextLost()) return LOST;
    const disabled = new Set<FxOptionalPass>();
    const errors: string[] = [];
    let ok = true;
    for (let i = 0; i < this.pending.length; i++) {
      const x = this.pending[i];
      if (status[i]) {
        this.ready.set(x.def.name, new Prog(gl, x.p, x.def.name));
        continue;
      }
      const log = `${x.def.name}: ${gl.getShaderInfoLog(x.vs) || ""} ${gl.getShaderInfoLog(x.fs) || ""} ${gl.getProgramInfoLog(x.p) || ""}`.trim();
      errors.push(log.slice(0, 2000));
      gl.deleteProgram(x.p);
      if (x.def.optional) disabled.add(x.def.optional);
      else ok = false;
    }
    // Les shaders peuvent être détachés une fois les programmes liés.
    const shaders = new Set<WebGLShader>();
    for (const x of this.pending) { shaders.add(x.vs); shaders.add(x.fs); }
    for (const s of shaders) gl.deleteShader(s);
    this.pending = [];
    this.result = { ok, disabled: [...disabled], errors };
    return this.result;
  }

  get(name: string): Prog | null {
    return this.ready.get(name) ?? null;
  }

  done(): boolean {
    return !!this.result;
  }

  dispose(): void {
    for (const p of this.ready.values()) { try { this.gl.deleteProgram(p.program); } catch { /* perdu */ } }
    this.ready.clear();
  }
}
