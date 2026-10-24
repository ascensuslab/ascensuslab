// The swap writer's instruction sheet, CONDITIONAL on the pictures that go (AR1, 2026-10-24 — opus5-changes/
// 2026-10-24-adam-review/BRIEFS.md "AR1"; Daniel: "they are engraved in there … multiple choices"). PURE, client-safe.
//
// The bfs_fullbody template (bfsFullbodyTemplate.ts — Daniel's and the specialist's wording, byte for byte) names the
// pictures by their standard numbers: its "## Images" slot list has three lines (<image1> CANVAS · <image2> FACE/HEAD and
// <image3> BODY · <image4> onward ADDITIONAL), and everything after the list reads <image3> as the BODY reference. Since
// AR1 the pictures are an ordered list (swapGraph.swapRefsOf: canvas, head, body?, expressions?, solo?, full?, clothing?,
// extras), so the sheet follows the list:
//   · the slot list becomes a line per picture that goes — Daniel's three lines kept byte for byte whenever they hold,
//     their numbers following the list; nothing for an absent picture; NEW lines (for review) only where the template
//     has none: no BODY reference, the SOLO sheet, the FULL sheet;
//   · the BODY reference = the body picture, else the full sheet (it holds her body); every <image3> after the slot
//     list is renumbered to it. No body-bearing picture at all → the template's own "When there is no <image3> … there
//     is no body swap" path: the body's number is one past the last picture, a picture that does not exist (with only
//     the photo and the face it is <image3>, exactly the template's own case);
//   · the expression sheet stays an ADDITIONAL reference, as it is today (the template has no line of its own for it).
// The FULL standard set (canvas, head, body, expressions, then the clothing / the extras) gives back the template it was
// given, byte for byte — `npm run swap:graph` (section S) holds it, and the workflow's message script
// (builtins/scripts/image/message.js) runs the SAME steps on the composed system text (section S holds the two equal on
// every subset; builtins.ts pins its line constants to these).

/** the roles of the pictures, in <imageN> order (= swapGraph.SwapRefRoleName) */
export type SheetRole = "canvas" | "head" | "body" | "expressions" | "solo" | "full" | "clothing" | "extra";

// ── the template's own slot lines (found in the text — never copied here) ─────────────────────────────────────────
const CANVAS_START = "- <image1> CANVAS:";
const PERSON_START = "- <image2> FACE/HEAD reference and <image3> BODY reference:";
const MORE_START = "- <image4> onward: ADDITIONAL references";

// ── the NEW lines (AR1 — for Fable's review; the message script carries them verbatim, builtins.ts pins them) ────────
/** the person line when no body-bearing picture goes */
export const SHEET_NO_BODY_LINE = "- <image2> FACE/HEAD reference: the incoming person. There is no BODY reference.";
/** the solo sheet ({tag} = its <imageN>) */
export const SHEET_SOLO_LINE = "- {tag} SOLO reference: the same incoming person in one front picture. Its pose, framing, clothing and background are not used.";
/** the full sheet ({tag} = its <imageN>) */
export const SHEET_FULL_LINE = "- {tag} FULL reference: the same incoming person on one sheet, her face, expressions and body together. Its poses, clothing and background are not used.";

const tag = (n: number): string => `<image${n}>`;

/** the numbers of the ADDITIONAL references as the slot line names them: "<image4> onward" when they run to the last
 *  picture (today's words), else each one, the last run "onward" when it reaches the end ("<image4>, <image7> onward") */
export function moreTagsOf(nums: readonly number[], last: number): string {
  const runs: number[][] = [];
  for (const n of nums) {
    const r = runs[runs.length - 1];
    if (r && r[r.length - 1] + 1 === n) r.push(n);
    else runs.push([n]);
  }
  const parts: string[] = [];
  runs.forEach((r, i) => {
    if (i === runs.length - 1 && r[r.length - 1] === last) parts.push(`${tag(r[0])} onward`);
    else for (const n of r) parts.push(tag(n));
  });
  return parts.join(", ");
}

/** The sheet for these pictures (see the header). `text` = the template, or the system text composed from it (the
 *  workflow's message script gets the composed one) — the same steps work on both. Throws when the text has not the
 *  template's slot list (a programming error). */
export function sheetFor(text: string, roles: readonly SheetRole[]): string {
  const lines = text.split("\n");
  const i = lines.findIndex((l) => l.startsWith(CANVAS_START));
  if (i < 0 || !lines[i + 1]?.startsWith(PERSON_START) || !lines[i + 2]?.startsWith(MORE_START)) {
    throw new Error("swap sheet: the template's slot list (<image1> CANVAS · <image2> FACE/HEAD and <image3> BODY · <image4> onward) is not in the text");
  }
  if (roles[0] !== "canvas" || roles[1] !== "head") throw new Error("swap sheet: the pictures start with the canvas and the head");
  const at = (role: SheetRole): number => roles.indexOf(role) + 1; // 0 = absent
  const last = roles.length;
  const bodyN = at("body") || at("full");
  const bodyTag = tag(bodyN || last + 1);
  const out = [lines[i]];
  out.push(bodyN ? lines[i + 1].split("<image3>").join(bodyTag) : SHEET_NO_BODY_LINE);
  if (at("solo")) out.push(SHEET_SOLO_LINE.split("{tag}").join(tag(at("solo"))));
  if (at("full")) out.push(SHEET_FULL_LINE.split("{tag}").join(tag(at("full"))));
  const more = roles.flatMap((r, k) => (r === "expressions" || r === "clothing" || r === "extra" ? [k + 1] : []));
  if (more.length) out.push(lines[i + 2].replace("<image4> onward", moreTagsOf(more, last)));
  const rest = lines.slice(i + 3).join("\n").split("<image3>").join(bodyTag);
  return [...lines.slice(0, i), ...out].join("\n") + "\n" + rest;
}

/** The standard order of today's pictures (what the sheet reads as "the template, unchanged"): canvas, head, body,
 *  expressions, then `extra` more (the clothing first when there is one) */
export const standardRoles = (o: { clothing?: boolean; extras?: number } = {}): SheetRole[] => [
  "canvas", "head", "body", "expressions", ...(o.clothing ? (["clothing"] as const) : []), ...Array.from({ length: o.extras ?? 0 }, () => "extra" as const),
];
