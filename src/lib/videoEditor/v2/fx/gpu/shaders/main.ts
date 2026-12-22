// Retouch (fx) — P4, grade principal (spec §10.6, §10.7), dans cet ordre :
//   peau : composite par bandes en Y′CbCr (pores, imperfections, anticernes, teint unifié),
//          finitions (éclat / mat, brillance, éclaircir, dents, yeux, cernes) ;
//   clarté (luminance, rapport qui garde la teinte, peau protégée) ;
//   étape linéaire : exposition, balance des blancs Bradford (mat3 CPU) ;
//   tonalité sur y = Y^(1/2.2) (contraste à pivot, hautes lumières, ombres, blancs, noirs) ;
//   OKLCh : 8 bandes de teinte, saturation, vibrance (peau protégée), virage partiel ;
//   courbes (table 256 RGBA), LUT 3D tétraédrique (texelFetch), fondu, vignette (lumière
//   linéaire, espace du cadre).
// Entrée et sortie prémultipliées ; tout le travail se fait sur la couleur dé-prémultipliée.
// Mêmes formules que gpu/color-ref.ts (miroir CPU testé).

import { FS_HEAD, GLSL_COMMON, GLSL_OKLAB } from "./common";

export const FS_MAIN = `${FS_HEAD}
in vec2 vP;
out vec4 o;
uniform sampler2D uC, uM, uL2, uL3, uYb, uCurves, uT;
uniform sampler3D uLut;
uniform vec2 uOutSize;
uniform float uSkinComp, uSkinFinish, uNeedL1;
uniform float uKMid, uKCon, uKEvY, uKEvC, uKeep;
uniform float uD1;
uniform vec3 uW1;
uniform float uGlow, uBrighten, uShine, uTeeth, uEyes, uCircles, uSkinTone, uSkinWarmth;
uniform float uClarityOn, uCl, uPs;
uniform float uColorOn, uExpMul, uWBOn;
uniform mat3 uWB;
uniform float uToneOn;
uniform vec4 uTone;
uniform float uBlacks;
uniform float uOkOn, uHslOn;
uniform vec4 uHsl[8];
uniform float uSat, uVib, uBal;
uniform vec2 uSplitSh, uSplitHi;
uniform float uCurvesOn;
uniform float uLutOn, uLutMix, uLutN;
uniform vec3 uLutMin, uLutMax;
uniform float uFade;
uniform float uVigOn;
uniform vec4 uVig;
uniform vec2 uF;
uniform mat3 uToFrame;
${GLSL_COMMON}
${GLSL_OKLAB}
const float HUE_C[8] = float[8](25.0, 55.0, 100.0, 140.0, 195.0, 255.0, 295.0, 335.0);

float contrastCurve(float y, float k) {
  if (k == 0.0) return y;
  const float p = 0.46;
  float t = clamp(y, 0.0, 1.0);
  return t < p ? p * pow(t / p, 1.0 + k) : 1.0 - (1.0 - p) * pow((1.0 - t) / (1.0 - p), 1.0 + k);
}
float toneCurve(float y0) {
  float y = contrastCurve(y0, uTone.x);
  float h = uTone.y, s = uTone.z, w = uTone.w, b = uBlacks;
  if (h != 0.0) y += h * 0.32 * smoothstep(0.35, 1.0, y) * (h > 0.0 ? 1.0 - y : y);
  if (s != 0.0) y += s * 0.38 * (1.0 - smoothstep(0.0, 0.6, y)) * (s > 0.0 ? 1.0 - y : y);
  if (w != 0.0) y += w * 0.25 * smoothstep(0.6, 1.0, y) * (w > 0.0 ? 1.0 - y : y);
  if (b != 0.0) y += b * 0.2 * (1.0 - smoothstep(0.0, 0.3, y)) * (b > 0.0 ? 1.0 - y : y);
  return clamp(y, 0.0, 1.0);
}
vec3 toneApply(vec3 lin) {
  float Y = max(0.0, dot(lin, LUM));
  float y = pow(Y, 1.0 / 2.2);
  float Yp = pow(toneCurve(y), 2.2);
  float r = min(Yp / max(Y, 1e-5), 8.0);
  vec3 c = lin * r;
  float rest = max(Yp - dot(c, LUM), 0.0);
  return gamutFit(c + vec3(rest));
}
vec3 okGrade(vec3 lin, float S) {
  vec3 lab = linToOklab(lin);
  float L = lab.x;
  float C = length(lab.yz);
  float h = atan(lab.z, lab.y);
  if (uHslOn > 0.5) {
    float hd = degrees(h);
    float wb[8];
    float wsum = 0.0;
    for (int i = 0; i < 8; i++) {
      float d = mod(hd - HUE_C[i] + 540.0, 360.0) - 180.0;
      float cw = cos(3.14159265358979 * d / 90.0);
      float w = abs(d) < 45.0 ? cw * cw : 0.0;
      wb[i] = w;
      wsum += w;
    }
    float g = smoothstep(0.02, 0.08, C) / max(1.0, wsum);
    float dh = 0.0, ds = 0.0, dl = 0.0;
    for (int i = 0; i < 8; i++) {
      float w = wb[i] * g;
      dh += w * uHsl[i].x;
      ds += w * uHsl[i].y;
      dl += w * uHsl[i].z;
    }
    h += radians(dh);
    C *= 1.0 + ds;
    L += dl * 0.12 * smoothstep(0.02, 0.1, C);
  }
  C *= 1.0 + uSat;
  C *= 1.0 + uVib * (1.0 - smoothstep(0.0, 0.22, C)) * (1.0 - 0.5 * S);
  C = max(0.0, C);
  vec2 ab = C * vec2(cos(h), sin(h));
  float Lc = clamp(L, 0.0, 1.0);
  ab += (1.0 - Lc) * (1.0 - Lc) * (1.0 + uBal) * uSplitSh + Lc * Lc * (1.0 - uBal) * uSplitHi;
  return oklabToLin(vec3(L, ab));
}
vec3 lutT(ivec3 b, int x, int y, int z) { return texelFetch(uLut, b + ivec3(x, y, z), 0).rgb; }
vec3 lutTetra(vec3 c) {
  vec3 p = clamp((c - uLutMin) / (uLutMax - uLutMin), 0.0, 1.0) * (uLutN - 1.0);
  vec3 i = min(floor(p), vec3(uLutN - 2.0));
  vec3 f = p - i;
  ivec3 b = ivec3(i);
  vec3 c000 = lutT(b, 0, 0, 0), c111 = lutT(b, 1, 1, 1);
  if (f.r > f.g) {
    if (f.g > f.b) { vec3 c100 = lutT(b, 1, 0, 0), c110 = lutT(b, 1, 1, 0); return c000 + f.r * (c100 - c000) + f.g * (c110 - c100) + f.b * (c111 - c110); }
    if (f.r > f.b) { vec3 c100 = lutT(b, 1, 0, 0), c101 = lutT(b, 1, 0, 1); return c000 + f.r * (c100 - c000) + f.b * (c101 - c100) + f.g * (c111 - c101); }
    vec3 c001 = lutT(b, 0, 0, 1), c101 = lutT(b, 1, 0, 1);
    return c000 + f.b * (c001 - c000) + f.r * (c101 - c001) + f.g * (c111 - c101);
  }
  if (f.b > f.g) { vec3 c001 = lutT(b, 0, 0, 1), c011 = lutT(b, 0, 1, 1); return c000 + f.b * (c001 - c000) + f.g * (c011 - c001) + f.r * (c111 - c011); }
  if (f.b > f.r) { vec3 c010 = lutT(b, 0, 1, 0), c011 = lutT(b, 0, 1, 1); return c000 + f.g * (c010 - c000) + f.b * (c011 - c010) + f.r * (c111 - c011); }
  vec3 c010 = lutT(b, 0, 1, 0), c110 = lutT(b, 1, 1, 0);
  return c000 + f.g * (c010 - c000) + f.r * (c110 - c010) + f.b * (c111 - c110);
}
float curveAt(float x, int ch) {
  vec4 t = texture(uCurves, vec2(clamp(x, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0, 0.5));
  return ch == 0 ? t.r : ch == 1 ? t.g : ch == 2 ? t.b : t.a;
}

void main() {
  vec4 pm = texture(uC, vP);
  float a = pm.a;
  vec3 c = unpremul(pm);
  vec4 m = texture(uM, vP);
  float S = m.r;

  // L1 (petite bande, normalisée sur la peau) et flou simple (netteté des yeux), 3×3 en ±d.
  vec3 L1 = c, Lp = c;
  if (uNeedL1 > 0.5) {
    vec2 st = uD1 / uOutSize;
    vec4 nc = vec4(0.0), pl = vec4(0.0);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        float w = (i == 0 && j == 0) ? uW1.x : ((i == 0 || j == 0) ? uW1.y : uW1.z);
        vec2 uv = vP + vec2(float(i), float(j)) * st;
        vec4 ci = texture(uC, uv);
        float si = texture(uM, uv).r;
        nc += w * vec4(ci.rgb * si, si * ci.a);
        pl += w * ci;
      }
    }
    L1 = nc.rgb / max(nc.a, 1e-3);
    Lp = unpremul(pl);
  }

  // Peau : composite par bandes (Y′CbCr BT.709, valeurs gamma).
  vec3 Bo = vec3(0.0), Eo = vec3(0.0);
  bool comp = uSkinComp > 0.5;
  if (comp) {
    vec4 l2 = texture(uL2, vP), l3 = texture(uL3, vP);
    vec3 L2 = l2.rgb / max(l2.a, 1e-3), L3 = l3.rgb / max(l3.a, 1e-3);
    Bo = toYcc(L2);
    Eo = toYcc(L3);
    if (S > 1e-4) {
      vec3 C = toYcc(c), A = toYcc(L1), B = Bo, E = Eo;
      vec3 F = C - A, M = A - B;
      float eM = 1.0 - smoothstep(0.045, 0.13, abs(M.x) + 0.5 * length(M.yz));
      M.x *= 1.0 - uKMid * S * eM;
      M.yz *= 1.0 - min(1.0, 1.15 * uKMid) * S * eM;
      M *= 1.0 - uKCon * S * eM;
      B += (E - B) * vec3(uKEvY, uKEvC, uKEvC) * S;
      F *= 1.0 - (1.0 - uKeep) * 0.8 * uKMid * S;
      c = fromYcc(B + M + F);
    }
  }
  if (uSkinFinish > 0.5) {
    c = clamp(c, 0.0, 1.0);
    float l = luma(c);
    if (uGlow > 0.0) c += uGlow * S * smoothstep(0.42, 0.95, l) * 0.24 * (1.0 - c);
    else if (uGlow < 0.0) c += uGlow * S * smoothstep(0.55, 0.95, l) * 0.2 * c;
    if (uShine > 0.0 && comp) {
      vec3 y = toYcc(c);
      y.x -= uShine * S * max(0.0, y.x - max(Bo.x, 0.7)) * 0.6;
      c = fromYcc(y);
    }
    if (uBrighten > 0.0) c += uBrighten * S * 0.16 * (1.0 - c);
    // the tone's own skin mask (o2 of the warp): brows, lips and nostrils tan with the skin;
    // only the eyes and the teeth stay out (featGuard)
    float St = texture(uT, vP).r;
    if ((abs(uSkinTone) > 0.001 || abs(uSkinWarmth) > 0.001) && St > 0.002) {
      float featGuard = 1.0 - clamp(max(m.g, m.a) * 1.4, 0.0, 1.0);
      float hiGuard = 1.0 - smoothstep(0.84, 0.99, l) * 0.65;
      float sw = clamp(St * featGuard * hiGuard, 0.0, 1.0);
      vec3 slin = toLinear(c);
      if (uSkinTone > 0.0) {
        float t = uSkinTone * sw;
        vec3 melPow = vec3(1.0 + 0.42 * t, 1.0 + 0.66 * t, 1.0 + 0.96 * t);
        vec3 melGain = vec3(1.0 - 0.08 * t, 1.0 - 0.16 * t, 1.0 - 0.25 * t);
        slin = pow(max(slin, vec3(1e-4)), melPow) * melGain;
      } else if (uSkinTone < 0.0) {
        float p = -uSkinTone * sw;
        vec3 palePow = vec3(1.0 - 0.26 * p, 1.0 - 0.31 * p, 1.0 - 0.36 * p);
        vec3 paleGain = vec3(1.0 + 0.09 * p, 1.0 + 0.12 * p, 1.0 + 0.17 * p);
        slin = pow(max(slin, vec3(1e-4)), palePow) * paleGain;
      }
      if (abs(uSkinWarmth) > 0.001) {
        float w = uSkinWarmth * sw;
        slin *= vec3(1.0 + 0.14 * w, 1.0 + 0.04 * w, 1.0 - 0.16 * w);
      }
      c = toGamma(clamp(slin, 0.0, 1.0));
    }
    if (uTeeth > 0.0 && m.g > 0.0) {
      float sat = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
      float tw = m.g * (1.0 - smoothstep(0.10, 0.25, sat)) * smoothstep(0.30, 0.45, luma(c)) * uTeeth;
      float lw = luma(c);
      vec3 w = mix(vec3(lw), c, 0.35) * 1.1 + 0.04;
      w.b += 0.015;
      c = mix(c, clamp(w, 0.0, 1.0), tw);
    }
    if (uEyes > 0.0 && m.a > 0.0) {
      float w = m.a * uEyes;
      c = mix(c, clamp((c - 0.5) * 1.12 + 0.55, 0.0, 1.0), w);
      c += w * 0.5 * (c - Lp);
    }
    if (uCircles > 0.0 && comp && m.b > 0.0) {
      float U = m.b * uCircles;
      vec3 y = toYcc(c);
      y.x += U * max(0.0, Eo.x - Bo.x) * 0.8;
      y.yz = mix(y.yz, Eo.yz, U * 0.6);
      c = fromYcc(y);
    }
  }
  c = clamp(c, 0.0, 1.0);

  // Clarté (luminance, rapport qui garde la teinte ; halo limité ; peau protégée).
  if (uClarityOn > 0.5) {
    float Y = luma(c);
    float Yb = texture(uYb, vP).r;
    float mid = smoothstep(0.05, 0.35, Y) * (1.0 - smoothstep(0.7, 0.98, Y));
    float halo = 1.0 - smoothstep(0.15, 0.35, abs(Y - Yb));
    float Yn = Y + uCl * 0.6 * (Y - Yb) * mid * (1.0 - 0.85 * S * uPs) * halo;
    c = clamp(c * (max(Yn, 0.0) / max(Y, 1e-4)), 0.0, 1.0);
  }

  // Étape linéaire, tonalité, OKLCh.
  if (uColorOn > 0.5) {
    vec3 lin = toLinear(c) * uExpMul;
    if (uWBOn > 0.5) lin = uWB * lin;
    if (uToneOn > 0.5) lin = toneApply(lin);
    if (uOkOn > 0.5) lin = gamutFit(okGrade(lin, S));
    lin = gamutFit(lin);
    c = toGamma(clamp(lin, 0.0, 1.0));
  }
  if (uCurvesOn > 0.5) {
    vec3 mm = vec3(curveAt(c.r, 3), curveAt(c.g, 3), curveAt(c.b, 3));
    c = vec3(curveAt(mm.r, 0), curveAt(mm.g, 1), curveAt(mm.b, 2));
  }
  if (uLutOn > 0.5) c = mix(c, lutTetra(c), uLutMix);
  if (uFade > 0.0) c = c * (1.0 - 0.28 * uFade) + 0.11 * uFade;
  if (uVigOn > 0.5) {
    vec2 pf = (uToFrame * vec3(vP * uOutSize, 1.0)).xy;
    vec2 q = (pf - 0.5 * uF) / (0.5 * uF);
    float k = max(uVig.w, 1.0);
    vec2 sc = mix(vec2(1.0), vec2(uVig.w, 1.0) / k, uVig.z);
    float v = smoothstep(uVig.y, 1.0, length(q * sc) / length(sc));
    vec3 lin = toLinear(c);
    if (uVig.x > 0.0) lin *= 1.0 - 0.85 * uVig.x * v;
    else lin = mix(lin, vec3(1.0), 0.6 * (-uVig.x) * v);
    c = toGamma(lin);
  }
  c = clamp(c, 0.0, 1.0);
  o = vec4(c * a, a);
}
`;
