// Retouch (fx) — P7, sortie (spec §10.8, §10.9) vers le framebuffer par défaut, retournée
// (ligne 0 de l'image = ligne 0 du canvas), dans la fenêtre (0, glH − outH, outW, outH) :
//   aberration chromatique radiale (espace du cadre, 3 lectures spectrales par côté ;
//   variante facultative du programme) ;
//   en lumière linéaire : + bloom, + halation (halo hors de la source, teinte (1, .32, .08)),
//   fuites de lumière (deux taches gaussiennes, mélange « écran ») ;
//   grain en Y′CbCr gamma, dans l'espace du CADRE (ni mis à l'échelle ni tourné avec le
//   calque) : pavage stochastique de blocs de 64 cellules (décalages pcg2d graines par fi),
//   mélange normalisé 1/√Σw², correction de variance bilinéaire (pas de réseau) ;
//   tramage TPDF ±1 LSB TOUJOURS (graine fi si grain, sinon fixe) ; sortie prémultipliée.

import { GRAIN_BLOCK, GRAIN_BLOCK_BIAS, GRAIN_TILE_SIZE } from "../grain-tile";
import { FS_HEAD, GLSL_COMMON, GLSL_PCG } from "./common";

const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : String(x));

export function fsFinal(aberration: boolean): string {
  return `${FS_HEAD}
#define ABERRATION ${aberration ? 1 : 0}
in vec2 vP;
out vec4 o;
uniform sampler2D uC, uBloom, uHalo, uGrain;
uniform vec2 uOutSize, uF;
uniform mat3 uToFrame;
uniform mat2 uInvLin;
uniform float uAbOn, uAbK;
uniform float uBloomOn, uBloomAmt, uHalOn, uHalAmt;
uniform float uLeakOn, uLeakAmt;
uniform vec4 uLeakC;
uniform vec3 uLeakCol1, uLeakCol2;
uniform float uGrainOn, uGrainSigma, uGrainChroma, uGrainRough, uGrainCell;
uniform float uGrainResp[8];
uniform vec4 uGrainRho;
uniform uint uFi, uDither;
${GLSL_COMMON}
${GLSL_PCG}
const float TILE = ${f(GRAIN_TILE_SIZE)};
vec4 grainTap(vec2 q, vec2 blk) {
  uvec2 hh = pcg2d(uvec2(blk + ${f(GRAIN_BLOCK_BIAS)}) ^ uvec2(uFi * 1664525u, 0x9E37u));
  vec2 off = floor(vec2(hh) * (TILE / 4294967296.0));
  vec2 t = mod(q + off, TILE);
  return texture(uGrain, (t + 0.5) / TILE);
}
vec4 grainAt(vec2 q) {
  vec2 bq = q / ${f(GRAIN_BLOCK)} - 0.5;
  vec2 i0 = floor(bq);
  vec2 fr = bq - i0;
  fr = fr * fr * (3.0 - 2.0 * fr);
  vec2 wx = vec2(1.0 - fr.x, fr.x), wy = vec2(1.0 - fr.y, fr.y);
  vec4 acc = grainTap(q, i0) * (wx.x * wy.x) + grainTap(q, i0 + vec2(1.0, 0.0)) * (wx.y * wy.x)
           + grainTap(q, i0 + vec2(0.0, 1.0)) * (wx.x * wy.y) + grainTap(q, i0 + vec2(1.0, 1.0)) * (wx.y * wy.y);
  float w2 = dot(wx, wx) * dot(wy, wy);
  vec2 fq = fract(q);
  vec4 vx = (1.0 - fq.x) * (1.0 - fq.x) + fq.x * fq.x + 2.0 * fq.x * (1.0 - fq.x) * uGrainRho;
  vec4 vy = (1.0 - fq.y) * (1.0 - fq.y) + fq.y * fq.y + 2.0 * fq.y * (1.0 - fq.y) * uGrainRho;
  return acc * inversesqrt(w2) * inversesqrt(vx * vy);
}
float grainResp(float y) {
  float x = clamp(y, 0.0, 1.0) * 7.0;
  int i = min(6, int(floor(x)));
  return mix(uGrainResp[i], uGrainResp[i + 1], x - float(i));
}
void main() {
  vec2 uv = vP;
  vec2 pf = (uToFrame * vec3(uv * uOutSize, 1.0)).xy;
  vec4 pm = texture(uC, uv);
  float a = pm.a;
  vec3 pc = pm.rgb;
#if ABERRATION
  if (uAbOn > 0.5) {
    vec2 q = (pf - 0.5 * uF) / (0.5 * uF);
    vec2 du = (uInvLin * ((pf - 0.5 * uF) * dot(q, q) * uAbK)) / uOutSize;
    pc.r = 0.2 * texture(uC, uv + 0.5 * du).r + 0.35 * texture(uC, uv + 0.75 * du).r + 0.45 * texture(uC, uv + du).r;
    pc.b = 0.2 * texture(uC, uv - 0.5 * du).b + 0.35 * texture(uC, uv - 0.75 * du).b + 0.45 * texture(uC, uv - du).b;
    pc = min(pc, vec3(a));
  }
#endif
  vec3 c = pc / max(a, 1e-4);
  if (uBloomOn + uHalOn + uLeakOn > 0.5) {
    vec3 lin = toLinear(c);
    if (uBloomOn > 0.5) lin += uBloomAmt * texture(uBloom, uv).rgb;
    if (uHalOn > 0.5) {
      float Y = dot(lin, LUM);
      float hl = max(0.0, Y - 0.6) / 0.4 * Y;
      float halo = max(0.0, texture(uHalo, uv).r - 0.85 * hl);
      lin += uHalAmt * vec3(1.0, 0.32, 0.08) * halo * (1.0 - smoothstep(0.85, 1.0, Y));
    }
    if (uLeakOn > 0.5) {
      vec2 pn = pf / uF;
      vec2 d1 = pn - uLeakC.xy, d2 = pn - uLeakC.zw;
      vec3 L = exp(-2.0 * dot(d1, d1) / (0.45 * 0.45)) * uLeakCol1 + exp(-2.0 * dot(d2, d2) / (0.35 * 0.35)) * uLeakCol2;
      lin = vec3(1.0) - (vec3(1.0) - clamp(lin, 0.0, 1.0)) * (vec3(1.0) - clamp(uLeakAmt * L, 0.0, 1.0));
    }
    c = toGamma(clamp(lin, 0.0, 1.0));
  }
  if (uGrainOn > 0.5) {
    vec4 g4 = grainAt(pf / uGrainCell);
    float r = uGrainRough;
    float g = mix(g4.r, g4.g, r) * inversesqrt((1.0 - r) * (1.0 - r) + r * r);
    vec3 y = toYcc(clamp(c, 0.0, 1.0));
    float sY = uGrainSigma * grainResp(y.x);
    y.x += sY * g;
    y.yz += uGrainChroma * sY * g4.ba;
    c = fromYcc(y);
  }
  // Tramage TPDF ±1 LSB, indépendant par canal.
  uvec2 px = uvec2(gl_FragCoord.xy);
  uvec2 h1 = pcg2d(px ^ uvec2(uDither * 747796405u, uDither * 2891336453u + 1u));
  uvec2 h2 = pcg2d(h1 ^ uvec2(0x9E3779B9u, 0x85EBCA6Bu));
  uvec2 h3 = pcg2d(h2 + uvec2(1u, 2u));
  vec3 u1 = vec3(float(h1.x), float(h1.y), float(h2.x)) * (1.0 / 4294967296.0);
  vec3 u2 = vec3(float(h2.y), float(h3.x), float(h3.y)) * (1.0 / 4294967296.0);
  c += (u1 + u2 - 1.0) / 255.0;
  c = clamp(c, 0.0, 1.0);
  o = vec4(c * a, a);
}
`;
}
