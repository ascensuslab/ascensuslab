// Character card cover golden (2026-12-13, src/lib/characterCover.ts): offline, pure.
//   cardCoverOf — characters.settings.card_cover when a non-empty string, else null
//   coverPlacement — the face box COVER_FACE of the width, the pupils' middle on the centre line at COVER_EYE of the height;
//   enlarged only as much as a cut edge (where her picture's frame cuts her) needs to stay outside the cover
//                                                                     npm run character-cover:golden   (exit 0 = N/N OK)
import { COVER_EYE, COVER_FACE, COVER_H, COVER_W, cardCoverOf, coverPlacement, type CoverSource } from "@/lib/characterCover";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;

check("cardCoverOf: a URL", cardCoverOf({ card_cover: "https://x/y.jpg", ratio: "9:16" }), "https://x/y.jpg");
check("cardCoverOf: absent", cardCoverOf({ ratio: "9:16" }), null);
check("cardCoverOf: blank", cardCoverOf({ card_cover: "  " }), null);
check("cardCoverOf: not text", cardCoverOf({ card_cover: 42 }), null);
check("cardCoverOf: null settings", cardCoverOf(null), null);
check("cardCoverOf: an array", cardCoverOf(["https://x/y.jpg"]), null);

// a 2000 × 2000 picture, face 500 px, pupils level at (900, 800) and (1100, 800), nothing cut
const free: CoverSource = { w: 2000, h: 2000, eyes: { lx: 900, ly: 800, rx: 1100, ry: 800 }, faceW: 500, cut: {} };
const p = coverPlacement(free);
const s0 = (COVER_FACE * COVER_W) / 500;
check("free: the standard scale", r3(p.scale), r3(s0));
check("free: not enlarged", p.zoom, 1);
check("free: the pupils' middle on the centre line", r3(p.x + 1000 * p.scale), COVER_W / 2);
check("free: the eye line at COVER_EYE", r3(p.y + 800 * p.scale), r3(COVER_EYE * COVER_H));
check("free: the face box COVER_FACE of the width", r3(500 * p.scale), r3(COVER_FACE * COVER_W));

// tilted eyes: the middle of the two counts
const tilt = coverPlacement({ ...free, eyes: { lx: 900, ly: 780, rx: 1100, ry: 820 } });
check("tilted: the middle of the two pupils on the eye line", r3(tilt.y + 800 * tilt.scale), r3(COVER_EYE * COVER_H));

// a cut edge far enough out: the standard placement still hides it
const roomy = coverPlacement({ ...free, cut: { top: 0, left: 0, right: 1999, bottom: 1999 } });
check("cut but roomy: not enlarged", roomy.zoom, 1);
check("cut but roomy: the top edge above the cover", roomy.y <= 0, true);

// the top cut close above her eyes: enlarged until that edge sits exactly on the cover's top
const tight = coverPlacement({ ...free, cut: { top: 600 } });
check("tight top: enlarged", tight.zoom > 1, true);
check("tight top: the cut edge on the cover's top", r3(tight.y + 600 * tight.scale), 0);
check("tight top: the eye line still at COVER_EYE", r3(tight.y + 800 * tight.scale), r3(COVER_EYE * COVER_H));

// a side cut close to her face: enlarged until that edge sits on the cover's side
const side = coverPlacement({ ...free, cut: { right: 1150 } });
check("tight right: the cut edge on the cover's right", r3(side.x + 1150 * side.scale), COVER_W);
check("tight right: centred all the same", r3(side.x + 1000 * side.scale), COVER_W / 2);

// the biggest need wins
const both = coverPlacement({ ...free, cut: { top: 600, right: 1150 } });
check("two tight edges: the larger enlargement", r3(both.scale), r3(Math.max(tight.scale, side.scale)));

// a face on the cut edge cannot be placed
let threw = false;
try {
  coverPlacement({ ...free, cut: { top: 800 } });
} catch {
  threw = true;
}
check("a cut edge through the eye line: refused", threw, true);

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
