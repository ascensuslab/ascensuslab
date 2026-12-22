// Retouch (fx) — graphe des passes d'un calque (spec §10.3) :
//   P1 atlas des traits → P2 déformation (MRT) → P3 pyramide peau / base de clarté →
//   P4 grade → P5 CAS → P6 bloom / halation → P7 sortie (framebuffer par défaut, retournée).
// Les passes des parties neutres sont sautées. Chaque passe lie TOUT l'état qu'elle utilise
// (framebuffer, fenêtre, programme, textures sur des unités distinctes, uniformes) : un rendu
// d'aperçu et un rendu d'export peuvent s'intercaler sans se gêner sur le contexte partagé.
// Aucun mélange (blend), pas de profondeur, pas de tramage matériel (déterminisme).

import { type FxOptionalPass, type NRect } from "../types";
import { FS_ATLAS } from "./shaders/features";
import { FS_BLOOM_PRE, FS_KAWASE_DOWN, FS_KAWASE_UP } from "./shaders/bloom";
import { FS_CAS } from "./shaders/cas";
import { FS_BLUR, FS_COPY, VS_ATLAS, VS_QUAD } from "./shaders/common";
import { fsFinal } from "./shaders/final";
import { FS_MAIN } from "./shaders/main";
import { FS_LUMA_PREP, FS_NC_PREP } from "./shaders/pyramid";
import { FS_WARP } from "./shaders/warp";
import { Programs, type Prog, type ProgramDef } from "./program";
import { type Target, type TargetFormat, type TargetPool } from "./targets";
import type { UploadedSource } from "./upload";
import { blurTaps, levelSize, pyramidLevel, type FxUniforms } from "./uniforms";
import type { FeatureGeometry } from "./features";
import { FEATURE_ATLAS_SIZE } from "../types";

export const PROGRAM_DEFS: readonly ProgramDef[] = [
  { name: "warp", vs: VS_QUAD, fs: FS_WARP },
  { name: "main", vs: VS_QUAD, fs: FS_MAIN },
  { name: "final", vs: VS_QUAD, fs: fsFinal(false) },
  { name: "copy", vs: VS_QUAD, fs: FS_COPY },
  { name: "blur", vs: VS_QUAD, fs: FS_BLUR },
  { name: "ncPrep", vs: VS_QUAD, fs: FS_NC_PREP },
  { name: "lumaPrep", vs: VS_QUAD, fs: FS_LUMA_PREP },
  { name: "atlas", vs: VS_ATLAS, fs: FS_ATLAS },
  { name: "finalAb", vs: VS_QUAD, fs: fsFinal(true), optional: "aberration" },
  { name: "cas", vs: VS_QUAD, fs: FS_CAS, optional: "cas" },
  { name: "bloomPre", vs: VS_QUAD, fs: FS_BLOOM_PRE, optional: "bloom" },
  { name: "kawaseDown", vs: VS_QUAD, fs: FS_KAWASE_DOWN, optional: "bloom" },
  { name: "kawaseUp", vs: VS_QUAD, fs: FS_KAWASE_UP, optional: "bloom" },
];

/** Ressources GL d'un contexte (à refaire après une perte). */
export interface GpuKit {
  gl: WebGL2RenderingContext;
  progs: Programs;
  pool: TargetPool;
  quad: WebGLVertexArrayObject;
  atlasVao: WebGLVertexArrayObject;
  atlasBuf: WebGLBuffer;
  zero2d: WebGLTexture;
  zero3d: WebGLTexture;
  disabled: Set<FxOptionalPass>;
}

export function createKit(gl: WebGL2RenderingContext, pool: TargetPool, parallel: { COMPLETION_STATUS_KHR: number } | null): GpuKit {
  const quad = gl.createVertexArray()!;
  gl.bindVertexArray(quad);
  const qb = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const atlasVao = gl.createVertexArray()!;
  gl.bindVertexArray(atlasVao);
  const atlasBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, atlasBuf);
  gl.bufferData(gl.ARRAY_BUFFER, 4096 * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const zero2d = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, zero2d);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const zero3d = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_3D, zero3d);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  const progs = new Programs(gl, parallel);
  progs.start(PROGRAM_DEFS);
  return { gl, progs, pool, quad, atlasVao, atlasBuf, zero2d, zero3d, disabled: new Set() };
}

/* ─────────────── État commun des passes ─────────────── */

function baseState(gl: WebGL2RenderingContext): void {
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.DITHER);
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  gl.disable(gl.SAMPLE_COVERAGE);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.disable(gl.RASTERIZER_DISCARD);
  gl.colorMask(true, true, true, true);
}

/** Dessine le triangle plein écran dans `fbo` (null = canvas) sur la fenêtre donnée. */
function drawQuad(kit: GpuKit, p: Prog, fbo: WebGLFramebuffer | null, x: number, y: number, w: number, h: number, flip = false): void {
  const gl = kit.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(x, y, w, h);
  p.f1("uFlipY", flip ? 1 : 0);
  gl.bindVertexArray(kit.quad);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
}

function toTarget(kit: GpuKit, p: Prog, t: Target): void {
  drawQuad(kit, p, t.fbo, 0, 0, t.w, t.h);
}

/** Flou séparable (2 passes) de `src` au σ donné (texels), dans une cible de même taille. */
function blur2(kit: GpuKit, src: Target, sigma: number, fmt: TargetFormat, temps: Target[]): Target {
  const p = kit.progs.get("blur")!.use();
  const { off, w } = blurTaps(sigma);
  const a = kit.pool.acquire(src.w, src.h, fmt), b = kit.pool.acquire(src.w, src.h, fmt);
  temps.push(a, b);
  p.f1v("uOff", off).f1v("uW", w);
  p.tex("uSrc", 0, src.tex).f2("uDir", 1 / src.w, 0);
  toTarget(kit, p, a);
  p.tex("uSrc", 0, a.tex).f2("uDir", 0, 1 / src.h);
  toTarget(kit, p, b);
  return b;
}

/** Chaîne de réductions 2×2 depuis `base` jusqu'au niveau `levels` ; [0] = base. */
function downChain(kit: GpuKit, base: Target, levels: number, fmt: TargetFormat, temps: Target[]): Target[] {
  const chain = [base];
  const p = kit.progs.get("copy")!;
  for (let l = 1; l <= levels; l++) {
    const prev = chain[l - 1];
    const s = levelSize(prev.w, prev.h, 1);
    const t = kit.pool.acquire(s.w, s.h, fmt);
    temps.push(t);
    p.use().tex("uSrc", 0, prev.tex);
    toTarget(kit, p, t);
    chain.push(t);
  }
  return chain;
}

/** Flou à σ (px de pleine résolution) par le niveau de pyramide adapté. */
function pyramidBlur(kit: GpuKit, chain: Target[], sigmaPx: number, fmt: TargetFormat, temps: Target[]): Target {
  const pl = pyramidLevel(sigmaPx, chain.length - 1);
  return blur2(kit, chain[pl.level], pl.sigma, fmt, temps);
}

/** Chaîne « dual Kawase » à `levelsF` niveaux (fractionnaire), depuis un préfiltre demi-résolution. */
function kawase(kit: GpuKit, pre: Target, levelsF: number, fmt: TargetFormat, temps: Target[]): Target {
  const Lf = Math.max(1, Math.min(8, levelsF));
  const n = Math.floor(Lf), frac = Lf - n;
  const deep = n + (frac > 1e-3 ? 1 : 0);
  const d: Target[] = [pre];
  const down = kit.progs.get("kawaseDown")!;
  for (let i = 1; i <= deep; i++) {
    const prev = d[i - 1];
    const s = levelSize(prev.w, prev.h, 1);
    if (s.w < 2 && s.h < 2) break;
    const t = kit.pool.acquire(s.w, s.h, fmt);
    temps.push(t);
    down.use().tex("uSrc", 0, prev.tex).f2("uHp", 1 / prev.w, 1 / prev.h);
    toTarget(kit, down, t);
    d.push(t);
  }
  const last = d.length - 1;
  const up = kit.progs.get("kawaseUp")!;
  let u = d[last];
  let start = last - 1;
  if (last === deep && deep > n) {
    // Dernier niveau fractionnaire : u_n = mix(d_n, haut(d_{n+1}), frac).
    const t = kit.pool.acquire(d[n].w, d[n].h, fmt);
    temps.push(t);
    up.use().tex("uSrc", 0, d[n + 1].tex).tex("uBase", 1, d[n].tex).f2("uHp", 0.5 / d[n + 1].w, 0.5 / d[n + 1].h).f1("uMixLow", frac);
    toTarget(kit, up, t);
    u = t;
    start = n - 1;
  }
  for (let i = start; i >= 0; i--) {
    const t = kit.pool.acquire(d[i].w, d[i].h, fmt);
    temps.push(t);
    up.use().tex("uSrc", 0, u.tex).tex("uBase", 1, kit.zero2d).f2("uHp", 0.5 / u.w, 0.5 / u.h).f1("uMixLow", 1);
    toTarget(kit, up, t);
    u = t;
  }
  return u;
}

/* ─────────────── Atlas des traits (P1) ─────────────── */

export function drawAtlas(kit: GpuKit, g: FeatureGeometry, temps: Target[]): Target {
  const gl = kit.gl;
  const N = FEATURE_ATLAS_SIZE;
  const t = kit.pool.acquire(N, N, "rgba8");
  temps.push(t);
  baseState(gl);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
  gl.viewport(0, 0, N, N);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const p = kit.progs.get("atlas")!.use();
  p.f4("uColor", g.gate, g.gate, g.gate, g.gate);
  gl.bindVertexArray(kit.atlasVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, kit.atlasBuf);
  for (let c = 0; c < 4; c++) {
    const tris = g.tris[c];
    if (!tris.length) continue;
    gl.bufferData(gl.ARRAY_BUFFER, tris, gl.DYNAMIC_DRAW);
    gl.colorMask(c === 0, c === 1, c === 2, c === 3);
    gl.drawArrays(gl.TRIANGLES, 0, tris.length / 2);
  }
  gl.bindVertexArray(null);
  gl.colorMask(true, true, true, true);
  return blur2(kit, t, g.blurPx, "rgba8", temps);
}

/* ─────────────── Une image ─────────────── */

export interface PipelineJob {
  out: { w: number; h: number };
  /** Hauteur du canvas (la sortie occupe ses lignes 0..out.h − 1). */
  glH: number;
  fmt: TargetFormat;
  src: UploadedSource;
  region: NRect;
  stab: Float32Array;
  field0: WebGLTexture | null;
  field1: WebGLTexture | null;
  /** Grille du champ (uFieldT). */
  fieldT: [number, number, number, number];
  row0: WebGLTexture | null;
  row1: WebGLTexture | null;
  rowT: [number, number];
  mix: number;
  foot: number;
  lodRef: number;
  refTexel: number;
  mask: WebGLTexture | null;
  atlas: { geo: FeatureGeometry } | null;
  lut: { tex: WebGLTexture; size: number; dmin: [number, number, number]; dmax: [number, number, number] } | null;
  curves: WebGLTexture | null;
  grain: WebGLTexture | null;
  grainRho: [number, number, number, number];
  U: FxUniforms;
}

/** Passes facultatives voulues par ce rendu mais désactivées sur ce pilote. */
export function missingPasses(kit: GpuKit, U: FxUniforms): FxOptionalPass[] {
  const out: FxOptionalPass[] = [];
  if ((U.bloom.on || U.halation.on) && kit.disabled.has("bloom")) out.push("bloom");
  if (U.detail.sharpen > 0 && kit.disabled.has("cas")) out.push("cas");
  if (U.aberration.on && kit.disabled.has("aberration")) out.push("aberration");
  return out;
}

export function runPipeline(kit: GpuKit, j: PipelineJob): void {
  const gl = kit.gl;
  const U = j.U;
  const W = j.out.w, H = j.out.h;
  const temps: Target[] = [];
  baseState(gl);
  try {
    // P1 — atlas des traits.
    const atlas = j.atlas ? drawAtlas(kit, j.atlas.geo, temps) : null;
    baseState(gl);

    // P2 — déformation (MRT).
    const mrt = kit.pool.mrt(W, H, j.fmt);
    const pw = kit.progs.get("warp")!.use();
    pw.tex("uSrc", 0, j.src.tex)
      .tex("uField0", 1, j.field0 ?? kit.zero2d).tex("uField1", 2, j.field1 ?? kit.zero2d)
      .tex("uRow0", 3, j.row0 ?? kit.zero2d).tex("uRow1", 4, j.row1 ?? kit.zero2d)
      .tex("uLive", 5, j.mask ?? kit.zero2d).tex("uFeat", 6, atlas ? atlas.tex : kit.zero2d);
    const r = j.region, tr = j.src.texRect;
    pw.f4("uRegion", r.x, r.y, r.w, r.h).m3("uStab", j.stab)
      .f1("uRowOn", j.row0 || j.row1 ? 1 : 0).f1("uFieldOn", j.field0 || j.field1 ? 1 : 0).f1("uMix", j.mix)
      .f4("uFieldT", j.fieldT[0], j.fieldT[1], j.fieldT[2], j.fieldT[3]).f2("uRowT", j.rowT[0], j.rowT[1])
      .f4("uTexRect", tr.x, tr.y, tr.w, tr.h).f2("uTexSize", j.src.texW, j.src.texH)
      .f1("uFoot", j.foot).f1("uLodRef", j.src.mipped ? j.lodRef : 0).f1("uRefTexel", j.refTexel)
      .f1("uDenoise", U.warp.denoise).f1("uSigY", U.warp.sigmaY).f1("uSigC", U.warp.sigmaC)
      .f1("uMaskOn", j.mask ? 1 : 0).f1("uFeatOn", atlas && j.atlas ? 1 : 0).f1("uSkinOn", U.warp.skinMask ? 1 : 0);
    if (atlas && j.atlas) { const b = j.atlas.geo.box; pw.f4("uFaceBox", b.x, b.y, b.w, b.h); } else pw.f4("uFaceBox", 0, 0, 1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mrt.fbo);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    drawQuad(kit, pw, mrt.fbo, 0, 0, W, H);
    const o0 = mrt.c0.tex, o1 = mrt.c1.tex, o2 = mrt.c2.tex;

    // P3 — pyramide de la peau (convolution normalisée) et base de la clarté.
    let L2: WebGLTexture | null = null, L3: WebGLTexture | null = null, Yb: WebGLTexture | null = null;
    if (U.skin.composite) {
      const prep = kit.pool.acquire(W, H, j.fmt);
      temps.push(prep);
      kit.progs.get("ncPrep")!.use().tex("uC", 0, o0).tex("uM", 1, o1);
      toTarget(kit, kit.progs.get("ncPrep")!, prep);
      const s2 = U.skin.sigma[1], s3 = U.skin.sigma[2];
      const need = Math.max(pyramidLevel(s2).level, pyramidLevel(s3).level);
      const chain = downChain(kit, prep, need, j.fmt, temps);
      L2 = pyramidBlur(kit, chain, s2, j.fmt, temps).tex;
      L3 = pyramidBlur(kit, chain, s3, j.fmt, temps).tex;
    }
    if (U.clarity.on) {
      const lp = kit.pool.acquire(W, H, j.fmt);
      temps.push(lp);
      const p = kit.progs.get("lumaPrep")!.use().tex("uC", 0, o0);
      toTarget(kit, p, lp);
      const chain = downChain(kit, lp, pyramidLevel(U.clarity.sigmaB).level, j.fmt, temps);
      Yb = pyramidBlur(kit, chain, U.clarity.sigmaB, j.fmt, temps).tex;
    }

    // P4 — grade principal.
    const tMain = kit.pool.acquire(W, H, j.fmt);
    temps.push(tMain);
    const pm = kit.progs.get("main")!.use();
    pm.tex("uC", 0, o0).tex("uM", 1, o1).tex("uL2", 2, L2 ?? kit.zero2d).tex("uL3", 3, L3 ?? kit.zero2d)
      .tex("uYb", 4, Yb ?? kit.zero2d).tex("uCurves", 5, j.curves ?? kit.zero2d)
      .tex("uLut", 6, j.lut ? j.lut.tex : kit.zero3d, gl.TEXTURE_3D).tex("uT", 7, o2);
    const sk = U.skin;
    const s1 = sk.sigma[0], d1 = Math.max(0.5, s1);
    const we = Math.exp(-(d1 * d1) / (2 * s1 * s1)), wsum = 1 + 4 * we + 4 * we * we;
    pm.f2("uOutSize", W, H)
      .f1("uSkinComp", sk.composite ? 1 : 0).f1("uSkinFinish", sk.finish ? 1 : 0).f1("uNeedL1", sk.composite || sk.eyes > 0 ? 1 : 0)
      .f1("uKMid", sk.kMid).f1("uKCon", sk.kCon).f1("uKEvY", sk.kEvY).f1("uKEvC", sk.kEvC).f1("uKeep", sk.keep)
      .f1("uD1", d1).f3("uW1", 1 / wsum, we / wsum, (we * we) / wsum)
      .f1("uGlow", sk.glow).f1("uBrighten", sk.brighten).f1("uShine", sk.shine).f1("uTeeth", sk.teeth).f1("uEyes", sk.eyes).f1("uCircles", sk.circles)
      .f1("uSkinTone", sk.tone).f1("uSkinWarmth", sk.warmth)
      .f1("uClarityOn", U.clarity.on ? 1 : 0).f1("uCl", U.clarity.cl).f1("uPs", U.clarity.ps);
    const co = U.color;
    pm.f1("uColorOn", co.on ? 1 : 0).f1("uExpMul", co.expMul).f1("uWBOn", co.wb ? 1 : 0);
    if (co.wb) pm.m3("uWB", co.wb);
    const tn = co.tone;
    pm.f1("uToneOn", tn ? 1 : 0).f4("uTone", tn?.contrast ?? 0, tn?.highlights ?? 0, tn?.shadows ?? 0, tn?.whites ?? 0).f1("uBlacks", tn?.blacks ?? 0);
    const ok = co.ok;
    pm.f1("uOkOn", ok.on ? 1 : 0).f1("uHslOn", ok.hsl ? 1 : 0);
    if (ok.hsl) pm.f4v("uHsl", ok.hsl);
    pm.f1("uSat", ok.saturation).f1("uVib", ok.vibrance).f1("uBal", ok.balance)
      .f2("uSplitSh", ok.splitSh[0], ok.splitSh[1]).f2("uSplitHi", ok.splitHi[0], ok.splitHi[1])
      .f1("uCurvesOn", j.curves ? 1 : 0)
      .f1("uLutOn", j.lut && U.lut ? 1 : 0).f1("uLutMix", U.lut?.mix ?? 0).f1("uLutN", j.lut?.size ?? 2);
    if (j.lut) pm.f3("uLutMin", ...j.lut.dmin).f3("uLutMax", ...j.lut.dmax);
    else pm.f3("uLutMin", 0, 0, 0).f3("uLutMax", 1, 1, 1);
    const vg = U.vignette, fr = U.frame;
    pm.f1("uFade", U.fade).f1("uVigOn", vg.on ? 1 : 0).f4("uVig", vg.amt, vg.lo, vg.round, vg.aspect)
      .f2("uF", fr.F[0], fr.F[1]).m3("uToFrame", fr.toFrame);
    toTarget(kit, pm, tMain);

    // P5 — CAS (après le lissage).
    let tCol = tMain;
    if (U.detail.sharpen > 0 && !kit.disabled.has("cas") && kit.progs.get("cas")) {
      const tS = kit.pool.acquire(W, H, j.fmt);
      temps.push(tS);
      const pc = kit.progs.get("cas")!.use();
      pc.tex("uC", 0, tMain.tex).tex("uM", 1, o1).f2("uStep", 1 / W, 1 / H).f1("uSharp", U.detail.sharpen).f1("uPs", U.detail.ps).f1("uSp", U.detail.spacing);
      toTarget(kit, pc, tS);
      tCol = tS;
    }

    // P6 — bloom et halation (dual Kawase, demi-résolution), en unités du cadre.
    let bloom: WebGLTexture | null = null, halo: WebGLTexture | null = null;
    const bloomOk = !kit.disabled.has("bloom") && !!kit.progs.get("bloomPre");
    const lvlShift = Math.log2(Math.max(1e-3, fr.uOut));
    if (bloomOk && (U.bloom.on || U.halation.on)) {
      const hs = levelSize(W, H, 1);
      const pre = kit.progs.get("bloomPre")!;
      if (U.bloom.on) {
        const t = kit.pool.acquire(hs.w, hs.h, j.fmt);
        temps.push(t);
        pre.use().tex("uC", 0, tCol.tex).f1("uMode", 0).f1("uTh", U.bloom.th).f1("uKnee", U.bloom.knee);
        toTarget(kit, pre, t);
        bloom = kawase(kit, t, U.bloom.levels + lvlShift, j.fmt, temps).tex;
      }
      if (U.halation.on) {
        const t = kit.pool.acquire(hs.w, hs.h, j.fmt);
        temps.push(t);
        pre.use().tex("uC", 0, tCol.tex).f1("uMode", 1).f1("uTh", 0).f1("uKnee", 0);
        toTarget(kit, pre, t);
        halo = kawase(kit, t, 3 + lvlShift, j.fmt, temps).tex;
      }
    }

    // P7 — sortie : framebuffer par défaut, retournée, lignes 0..H − 1 du canvas.
    const useAb = U.aberration.on && !kit.disabled.has("aberration") && !!kit.progs.get("finalAb");
    const pf = kit.progs.get(useAb ? "finalAb" : "final")!.use();
    pf.tex("uC", 0, tCol.tex).tex("uBloom", 1, bloom ?? kit.zero2d).tex("uHalo", 2, halo ?? kit.zero2d).tex("uGrain", 3, j.grain ?? kit.zero2d);
    const lk = U.leak, gr = U.grain;
    pf.f2("uOutSize", W, H).f2("uF", fr.F[0], fr.F[1]).m3("uToFrame", fr.toFrame).m2("uInvLin", fr.toFrameInvLin)
      .f1("uAbOn", useAb ? 1 : 0).f1("uAbK", U.aberration.k)
      .f1("uBloomOn", bloom ? 1 : 0).f1("uBloomAmt", U.bloom.amount).f1("uHalOn", halo ? 1 : 0).f1("uHalAmt", U.halation.amount)
      .f1("uLeakOn", lk.on ? 1 : 0).f1("uLeakAmt", lk.amount).f4("uLeakC", lk.c1[0], lk.c1[1], lk.c2[0], lk.c2[1])
      .f3("uLeakCol1", lk.col1[0], lk.col1[1], lk.col1[2]).f3("uLeakCol2", lk.col2[0], lk.col2[1], lk.col2[2])
      .f1("uGrainOn", gr.on && j.grain ? 1 : 0).f1("uGrainSigma", gr.sigma).f1("uGrainChroma", gr.chroma).f1("uGrainRough", gr.rough).f1("uGrainCell", gr.cell)
      .f1v("uGrainResp", gr.response).f4("uGrainRho", ...j.grainRho)
      .u1("uFi", U.fi).u1("uDither", U.ditherSeed);
    drawQuad(kit, pf, null, 0, j.glH - H, W, H, true);
  } finally {
    for (const t of temps) kit.pool.release(t);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
