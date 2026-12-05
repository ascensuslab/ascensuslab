// Retouch (fx) — P6, bloom et halation en « dual Kawase » (spec §10.8).
//
// Préfiltre à demi-résolution, en lumière linéaire :
//   bloom    : br = max(rgb), th = .5 + .45·seuil, genou = .5·th,
//              contrib = max(clamp(br − th + genou, 0, 2·genou)²/(4·genou + 1e-5), br − th)/max(br, 1e-5) ;
//   halation : h = max(0, Y − .6)/.4 · Y (scalaire : le halo argentique est rouge-orangé quelle
//              que soit la couleur de la source ; teinte (1, .32, .08) dans la passe finale).
// Réduction : (4·s + Σ4 s(uv ± hp))/8 ; agrandissement : tente à 8 lectures. Le dernier niveau
// peut être fractionnaire (mélange avec le niveau au-dessus) : le rayon varie en continu.

import { FS_HEAD, GLSL_COMMON } from "./common";

export const FS_BLOOM_PRE = `${FS_HEAD}
in vec2 vP;
out vec4 o;
uniform sampler2D uC;
uniform float uMode, uTh, uKnee;
${GLSL_COMMON}
void main() {
  vec4 pm = texture(uC, vP);
  vec3 lin = toLinear(unpremul(pm));
  if (uMode < 0.5) {
    float br = max(max(lin.r, lin.g), lin.b);
    float q = clamp(br - uTh + uKnee, 0.0, 2.0 * uKnee);
    float contrib = max(q * q / (4.0 * uKnee + 1e-5), br - uTh) / max(br, 1e-5);
    o = vec4(lin * contrib * pm.a, 1.0);
  } else {
    float Y = dot(lin, LUM);
    float h = max(0.0, Y - 0.6) / 0.4 * Y * pm.a;
    o = vec4(h, h, h, 1.0);
  }
}
`;

export const FS_KAWASE_DOWN = `${FS_HEAD}
in vec2 vP;
out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uHp;
void main() {
  vec4 s = texture(uSrc, vP) * 4.0;
  s += texture(uSrc, vP - uHp);
  s += texture(uSrc, vP + uHp);
  s += texture(uSrc, vP + vec2(uHp.x, -uHp.y));
  s += texture(uSrc, vP - vec2(uHp.x, -uHp.y));
  o = s / 8.0;
}
`;

export const FS_KAWASE_UP = `${FS_HEAD}
in vec2 vP;
out vec4 o;
uniform sampler2D uSrc, uBase;
uniform vec2 uHp;
uniform float uMixLow;
void main() {
  vec4 s = texture(uSrc, vP + vec2(-uHp.x * 2.0, 0.0));
  s += texture(uSrc, vP + vec2(-uHp.x, uHp.y)) * 2.0;
  s += texture(uSrc, vP + vec2(0.0, uHp.y * 2.0));
  s += texture(uSrc, vP + vec2(uHp.x, uHp.y)) * 2.0;
  s += texture(uSrc, vP + vec2(uHp.x * 2.0, 0.0));
  s += texture(uSrc, vP + vec2(uHp.x, -uHp.y)) * 2.0;
  s += texture(uSrc, vP + vec2(0.0, -uHp.y * 2.0));
  s += texture(uSrc, vP + vec2(-uHp.x, -uHp.y)) * 2.0;
  s /= 12.0;
  o = uMixLow < 1.0 ? mix(texture(uBase, vP), s, uMixLow) : s;
}
`;
