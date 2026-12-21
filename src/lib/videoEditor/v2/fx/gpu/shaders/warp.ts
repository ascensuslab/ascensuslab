// Retouch (fx) — P2, déformation (MRT) : spec §10.4.
//
// Sortie → source : région du calque → stabilisation (mat3 CPU) → table des lignes (jambes,
// cou ; mélange des échantillons k0/k1 par uMix) → champ composé (corps + visage, idem) →
// lecture Catmull-Rom (ou mip si l'on réduit), couleur prémultipliée, dépassement rgb ≤ a.
// Débruitage (detail.denoise) : bilatéral joint à 8 voisins à ±refTexel (niveau lodRef), sur
// la couleur dé-prémultipliée. Masques lus AU POINT SOURCE p : masque vivant (uv du média
// entier) ou couleur de peau, atlas des traits (sur uFaceBox).
//   o0 = couleur prémultipliée ; o1 = (S peau, dents, sous l'œil, yeux) ;
//   o2.r = la peau pour le teint (Skin tone / Undertone) : S sans les découpes yeux / sourcils /
//   lèvres / narines (un teint ne laisse pas de taches claires autour des traits).

import { FS_HEAD, GLSL_COMMON, GLSL_SAMPLE_CR } from "./common";

export const FS_WARP = `${FS_HEAD}
in vec2 vP;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
uniform sampler2D uSrc, uField0, uField1, uRow0, uRow1, uLive, uFeat;
uniform vec4 uRegion;
uniform mat3 uStab;
uniform float uRowOn, uFieldOn, uMix;
uniform vec4 uFieldT;
uniform vec2 uRowT;
uniform vec4 uTexRect;
uniform vec2 uTexSize;
uniform float uFoot, uLodRef, uRefTexel;
uniform float uDenoise, uSigY, uSigC;
uniform float uMaskOn, uFeatOn, uSkinOn;
uniform vec4 uFaceBox;
${GLSL_COMMON}
${GLSL_SAMPLE_CR}
const vec2 NB[8] = vec2[8](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0), vec2(1.0, -1.0), vec2(-1.0, -1.0));
void main() {
  vec2 v = uRegion.xy + vP * uRegion.zw;
  vec2 s = (uStab * vec3(v, 1.0)).xy;
  if (uRowOn > 0.5) {
    float ry = s.y * uRowT.x + uRowT.y;
    s.y += mix(texture(uRow0, vec2(ry, 0.5)).r, texture(uRow1, vec2(ry, 0.5)).r, uMix);
  }
  vec2 d = vec2(0.0);
  if (uFieldOn > 0.5) {
    vec2 ft = s * uFieldT.xy + uFieldT.zw;
    d = mix(texture(uField0, ft).rg, texture(uField1, ft).rg, uMix);
  }
  vec2 p = s + d;
  vec2 tc = (p - uTexRect.xy) / uTexRect.zw;
  vec4 c = uFoot < 1.35 ? sampleCR(uSrc, tc, uTexSize) : textureLod(uSrc, tc, log2(uFoot));
  c = clamp(c, 0.0, 1.0);
  c.rgb = min(c.rgb, vec3(c.a));
  if (uDenoise > 0.0) {
    vec3 y0 = toYcc(unpremul(c));
    vec2 st = uRefTexel / uTexSize;
    vec4 acc = c;
    float ws = 1.0;
    float iy = 1.0 / (2.0 * uSigY * uSigY), ic = 1.0 / (2.0 * uSigC * uSigC);
    for (int i = 0; i < 8; i++) {
      vec4 ci = textureLod(uSrc, tc + NB[i] * st, uLodRef);
      vec3 dd = toYcc(unpremul(ci)) - y0;
      float w = exp(-dd.x * dd.x * iy - dot(dd.yz, dd.yz) * ic);
      acc += w * ci;
      ws += w;
    }
    c = mix(c, acc / ws, 0.75 * uDenoise);
  }
  vec4 feat = vec4(0.0);
  if (uFeatOn > 0.5) {
    vec2 fa = (p - uFaceBox.xy) / uFaceBox.zw;
    if (fa.x >= 0.0 && fa.y >= 0.0 && fa.x <= 1.0 && fa.y <= 1.0) feat = texture(uFeat, fa);
  }
  float S = 0.0, St = 0.0;
  if (uSkinOn > 0.5) {
    vec3 rgb = unpremul(c);
    float sc = skinColor(rgb);
    vec4 live = uMaskOn > 0.5 ? texture(uLive, p) : vec4(0.0);
    float prior = uMaskOn > 0.5 ? live.r : sc;
    float hair = uMaskOn > 0.5 ? live.b : 0.0;
    St = smoothstep(0.2, 0.7, prior) * mix(1.0, sc, 0.35) * (1.0 - 0.8 * hair);
    S = St * (1.0 - feat.r);
  }
  o0 = c;
  o1 = vec4(S, feat.g, feat.b, feat.a);
  o2 = vec4(St, 0.0, 0.0, 1.0);
}
`;
