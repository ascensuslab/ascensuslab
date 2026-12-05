// Retouch (fx) — P5, netteté adaptative au contraste (CAS), APRÈS le lissage de la peau
// (spec §10.8 ; l'éditeur photo accentuait avant). Peau protégée : s = sharpen/100·(1 − .8·S·ps).
// Voisinage en croix à l'écart max(1, round(uOut)) px de sortie (même portée physique en
// aperçu et à l'export). À faible réglage, le résultat est fondu depuis l'original
// (min(1, 4s)) : CAS « à 0 » accentue déjà un peu, ce fondu évite un saut entre 0 et 1.
// Limiteur : min(mn, 1 − mx)/mx. Le « 2 − mx » d'AMD vaut pour mn et mx SOMMES de la croix et
// du 3×3 (deux fois plus grands) ; sur la croix seule (valeurs dans [0, 1]) il ne bornait
// jamais le haut, et les hautes lumières (blancs, ciel, reflets) saturaient avec un halo
// sombre à côté. min(mn, 1 − mx) redonne exactement le CAS d'AMD quand voisins = croix.
//
// Adapté de AMD FidelityFX Contrast Adaptive Sharpening (CAS) :
//
// Copyright (c) 2020 Advanced Micro Devices, Inc. All rights reserved.
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
// THE SOFTWARE.

import { FS_HEAD } from "./common";

export const CAS_NOTICE = "AMD FidelityFX CAS, Copyright (c) 2020 Advanced Micro Devices, Inc. MIT License.";

export const FS_CAS = `${FS_HEAD}
// AMD FidelityFX CAS (MIT), Copyright (c) 2020 Advanced Micro Devices, Inc.
in vec2 vP;
out vec4 o;
uniform sampler2D uC, uM;
uniform vec2 uStep;
uniform float uSharp, uPs, uSp;
void main() {
  vec2 d = uStep * uSp;
  vec4 e = texture(uC, vP);
  vec3 b = texture(uC, vP + vec2(0.0, -d.y)).rgb;
  vec3 dd = texture(uC, vP + vec2(-d.x, 0.0)).rgb;
  vec3 f = texture(uC, vP + vec2(d.x, 0.0)).rgb;
  vec3 h = texture(uC, vP + vec2(0.0, d.y)).rgb;
  vec3 mn = min(min(min(dd, e.rgb), min(f, b)), h);
  vec3 mx = max(max(max(dd, e.rgb), max(f, b)), h);
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-5)), 0.0, 1.0));
  float S = texture(uM, vP).r;
  float s = uSharp * (1.0 - 0.8 * S * uPs);
  vec3 w = -amp / mix(8.0, 5.0, s);
  vec3 r = clamp(((b + dd + f + h) * w + e.rgb) / (1.0 + 4.0 * w), 0.0, 1.0);
  r = mix(e.rgb, r, min(1.0, 4.0 * s));
  o = vec4(min(r, vec3(e.a)), e.a);
}
`;
