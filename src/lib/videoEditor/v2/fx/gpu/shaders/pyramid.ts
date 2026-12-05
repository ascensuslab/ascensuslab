// Retouch (fx) — P3, pyramide en convolution normalisée (spec §10.6) + base de luminance (§10.7).
//
// Préparation : (couleur prémultipliée · S, S · a). Chaque flou porte sur les deux à la fois,
// puis L_i = flou(rgb·S·a) / max(flou(S·a), 1e-3) dans la passe principale : les cheveux,
// les yeux et le fond n'entrent jamais dans une moyenne de peau (pas de halo).
// Réductions 2×2 (FS_COPY) puis flou séparable 9 lectures au niveau choisi (σ ≤ 3 texels).
// Base de luminance de la clarté : Y′ de la couleur, même chaîne, σ = 0.02·min(sortie).

import { FS_HEAD, GLSL_COMMON } from "./common";

export const FS_NC_PREP = `${FS_HEAD}
in vec2 vP;
out vec4 o;
uniform sampler2D uC, uM;
void main() {
  vec4 c = texture(uC, vP);
  float S = texture(uM, vP).r;
  o = vec4(c.rgb * S, S * c.a);
}
`;

export const FS_LUMA_PREP = `${FS_HEAD}
in vec2 vP;
out vec4 o;
uniform sampler2D uC;
${GLSL_COMMON}
void main() {
  vec4 c = texture(uC, vP);
  float y = luma(unpremul(c));
  o = vec4(y, y, y, 1.0);
}
`;
