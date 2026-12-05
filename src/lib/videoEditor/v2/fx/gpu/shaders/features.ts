// Retouch (fx) — P1, atlas des traits du visage (spec §10.5) : triangles tracés canal par
// canal (masque d'écriture des couleurs), valeur = porte du visage, puis flou séparable
// (FS_BLUR) de σ = 0.03·IOD. R exclusion, G dents, B sous l'œil, A yeux.

import { FS_HEAD } from "./common";

export const FS_ATLAS = `${FS_HEAD}
out vec4 o;
uniform vec4 uColor;
void main() { o = uColor; }
`;
