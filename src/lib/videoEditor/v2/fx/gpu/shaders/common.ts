// Retouch (fx) — morceaux GLSL ES 3.00 partagés par toutes les passes.
//
// Convention d'orientation (spec §10.3) : chaque texture range la ligne 0 de l'image en t = 0 ;
// les passes vers un framebuffer ne retournent rien, seule la sortie (P7) retourne l'image
// (uFlipY = 1). vP = uv de sortie, origine en haut à gauche.
// Les fonctions de couleur reproduisent EXACTEMENT gpu/color-ref.ts (miroir CPU testé).

export const VS_QUAD = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform float uFlipY;
out vec2 vP;
void main() {
  vP = vec2(aPos.x * 0.5 + 0.5, uFlipY > 0.5 ? 0.5 - aPos.y * 0.5 : aPos.y * 0.5 + 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

/** Triangles de l'atlas des traits : coordonnées d'atlas 0..1 (ligne 0 en haut = t 0). */
export const VS_ATLAS = `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }
`;

export const FS_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
`;

export const GLSL_COMMON = `
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
float luma(vec3 c) { return dot(c, LUM); }
vec3 unpremul(vec4 c) { return c.rgb / max(c.a, 1e-4); }
// Y'CbCr BT.709 sur des valeurs gamma (Cb, Cr centrés sur 0).
vec3 toYcc(vec3 c) { float y = dot(c, LUM); return vec3(y, (c.b - y) / 1.8556, (c.r - y) / 1.5748); }
vec3 fromYcc(vec3 v) { float r = v.x + 1.5748 * v.z; float b = v.x + 1.8556 * v.y; float g = (v.x - 0.2126 * r - 0.0722 * b) / 0.7152; return vec3(r, g, b); }
vec3 toLinear(vec3 c) {
  vec3 x = max(c, vec3(0.0));
  return mix(pow((x + 0.055) / 1.055, vec3(2.4)), x / 12.92, vec3(lessThanEqual(x, vec3(0.04045))));
}
vec3 toGamma(vec3 c) {
  vec3 x = max(c, vec3(0.0));
  return mix(1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, x * 12.92, vec3(lessThanEqual(x, vec3(0.0031308))));
}
// Peau d'après la couleur (YCbCr BT.601), éditeur photo L353-355 : repli sans masque vivant.
float skinColor(vec3 c) {
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  float cb = (c.b - y) * 0.564 + 0.5;
  float cr = (c.r - y) * 0.713 + 0.5;
  return smoothstep(0.29, 0.33, cb) * (1.0 - smoothstep(0.49, 0.53, cb)) * smoothstep(0.51, 0.55, cr) * (1.0 - smoothstep(0.68, 0.72, cr)) * smoothstep(0.12, 0.22, y);
}
`;

/** Catmull-Rom en 9 lectures bilinéaires (éditeur photo L346-352), couleur prémultipliée. */
export const GLSL_SAMPLE_CR = `
vec4 sampleCR(sampler2D tex, vec2 uv, vec2 ts) {
  vec2 sp = uv * ts;
  vec2 t1 = floor(sp - 0.5) + 0.5;
  vec2 f = sp - t1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (t1 - 1.0) / ts, t3 = (t1 + 2.0) / ts, t12 = (t1 + w2 / w12) / ts;
  vec4 r = vec4(0.0);
  r += textureLod(tex, vec2(t0.x, t0.y), 0.0) * w0.x * w0.y + textureLod(tex, vec2(t12.x, t0.y), 0.0) * w12.x * w0.y + textureLod(tex, vec2(t3.x, t0.y), 0.0) * w3.x * w0.y;
  r += textureLod(tex, vec2(t0.x, t12.y), 0.0) * w0.x * w12.y + textureLod(tex, vec2(t12.x, t12.y), 0.0) * w12.x * w12.y + textureLod(tex, vec2(t3.x, t12.y), 0.0) * w3.x * w12.y;
  r += textureLod(tex, vec2(t0.x, t3.y), 0.0) * w0.x * w3.y + textureLod(tex, vec2(t12.x, t3.y), 0.0) * w12.x * w3.y + textureLod(tex, vec2(t3.x, t3.y), 0.0) * w3.x * w3.y;
  return r;
}
`;

/** OKLab (Ottosson) sur du sRGB linéaire : mêmes coefficients que color-ref.ts. */
export const GLSL_OKLAB = `
float cbrtS(float x) { return x < 0.0 ? -pow(-x, 1.0 / 3.0) : pow(x, 1.0 / 3.0); }
vec3 linToOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  float l_ = cbrtS(l), m_ = cbrtS(m), s_ = cbrtS(s);
  return vec3(0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
              1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
              0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_);
}
vec3 oklabToLin(vec3 L) {
  float l_ = L.x + 0.3963377774 * L.y + 0.2158037573 * L.z;
  float m_ = L.x - 0.1055613458 * L.y - 0.0638541728 * L.z;
  float s_ = L.x - 0.0894841775 * L.y - 1.2914855480 * L.z;
  float l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  return vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
             -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
             -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
}
// Désature vers la luminance jusqu'à rentrer dans [0,1]³ (gamutFit de color-ref.ts).
vec3 gamutFit(vec3 c) {
  float Y = clamp(dot(c, LUM), 0.0, 1.0);
  float t = 1.0;
  for (int i = 0; i < 3; i++) {
    float v = c[i];
    if (v > 1.0 && v - Y > 1e-9) t = min(t, (1.0 - Y) / (v - Y));
    else if (v < 0.0 && Y - v > 1e-9) t = min(t, Y / (Y - v));
  }
  return vec3(Y) + (c - vec3(Y)) * t;
}
`;

/** pcg2d (Jarzynski & Olano) : miroir exact de grain-tile.ts pcg2d. */
export const GLSL_PCG = `
uvec2 pcg2d(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> 16u);
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> 16u);
  return v;
}
`;

/** Flou séparable à 9 lectures bilinéaires (poids et décalages calculés sur le CPU). */
export const FS_BLUR = `${FS_HEAD}
in vec2 vP;
out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uDir;
uniform float uOff[5];
uniform float uW[5];
void main() {
  vec4 s = texture(uSrc, vP) * uW[0];
  for (int i = 1; i < 5; i++) {
    vec2 d = uDir * uOff[i];
    s += (texture(uSrc, vP + d) + texture(uSrc, vP - d)) * uW[i];
  }
  o = s;
}
`;

/** Copie / réduction 2×2 (une lecture bilinéaire au coin de 4 texels). */
export const FS_COPY = `${FS_HEAD}
in vec2 vP;
out vec4 o;
uniform sampler2D uSrc;
void main() { o = texture(uSrc, vP); }
`;
