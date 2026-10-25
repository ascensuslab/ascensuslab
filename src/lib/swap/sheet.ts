// The swap writer's instruction sheet, CONDITIONAL on the pictures that go (AR1, 2026-10-24 — opus5-changes/
// 2026-10-24-adam-review/BRIEFS.md "AR1"; Daniel: "they are engraved in there … multiple choices"). PURE, client-safe.
//
// The bfs_fullbody template (bfsFullbodyTemplate.ts — Daniel's and the specialist's wording, byte for byte) names the
// pictures by their standard numbers: its "## Images" slot list has three lines (<image1> CANVAS · <image2> FACE/HEAD and
// <image3> BODY · <image4> onward ADDITIONAL), and everything after the list reads <image3> as the BODY reference. Since
// AR1 the pictures are an ordered list (swapGraph.swapRefsOf: canvas, head, body?, expressions?, clothing?, extras), so
// the sheet follows the list:
//   · the slot list becomes a line per picture that goes — Daniel's three lines kept byte for byte whenever they hold,
//     their numbers following the list; nothing for an absent picture; NEW lines (for review) only where the template
//     has none: no BODY reference (AR1), an extra of hers with its label, a slot holding a picture of another kind (EX1);
//   · the BODY reference = the picture in the Body slot; every <image3> after the slot list is renumbered to it. No
//     body picture at all → the template's own "When there is no <image3> … there is no body swap" path: the body's
//     number is one past the last picture, a picture that does not exist (with only the photo and the face it is
//     <image3>, exactly the template's own case);
//   · the expression sheet stays an ADDITIONAL reference, as it is today (the template has no line of its own for it).
// EX1 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md; Daniel: "will the prompts adapt?"): a slot is a POSITION
// — the Face / Body / Expressions slot may hold any picture of hers (her full sheet in the Face slot, an extra in the
// Body slot). AR1's solo / full lines are gone (the sheets are extras now). Two kinds of new line, Daniel's untouched:
//   · KIND ≠ SLOT — a slot holding a picture of another kind gets a short line right under the line that names it:
//     "- <image2> — here her "Full sheet"; use the face on it." (Daniel's person line holds two slots, so the words go on
//     a line of their own, with the slot's number, never onto his line);
//   · an extra of hers (labelled) gets its own line: "- <image6>: an EXTRA reference, "Tattoo" — used for what it shows
//     (the notes say what)."; an extra without a label (a Library / Upload picture, the MCP's extra_urls) stays in the
//     template's ADDITIONAL line as before.
// The FULL standard set (canvas, head, body, expressions, then the clothing / the extras) gives back the template it was
// given, byte for byte — `npm run swap:graph` (section S) holds it, and the workflow's message script
// (builtins/scripts/image/message.js) runs the SAME steps on the composed system text (section S holds the two equal on
// every subset; builtins.ts pins its line constants to these).

/** the slots of the pictures, in <imageN> order (= swapGraph.SwapRefRoleName) */
export type SheetRole = "canvas" | "head" | "body" | "expressions" | "clothing" | "extra";
/** EX1: what the picture in a slot IS — one of her kinds (characters.CharacterRole); absent / null = the slot's own (a
 *  Library / Upload pick by URL, an unknown picture) */
export type SheetKind = "face" | "body" | "expressions" | "extra";
/** EX1: one picture: its slot, its kind when known, an extra's label */
export type SheetPicture = { role: SheetRole; kind?: SheetKind | null; label?: string | null };
/** a picture as the callers give it: its slot alone (the kind = the slot's own) or the slot with its kind / label */
export type SheetItem = SheetRole | SheetPicture;

// ── the template's own slot lines (found in the text — never copied here) ─────────────────────────────────────────
const CANVAS_START = "- <image1> CANVAS:";
const PERSON_START = "- <image2> FACE/HEAD reference and <image3> BODY reference:";
const MORE_START = "- <image4> onward: ADDITIONAL references";

// ── the NEW lines (AR1 / EX1 — for Fable's review; the message script carries them verbatim, builtins.ts pins them) ──
/** AR1: the person line when no body picture goes */
export const SHEET_NO_BODY_LINE = "- <image2> FACE/HEAD reference: the incoming person. There is no BODY reference.";
/** EX1: an extra of hers ({tag} = its <imageN>, {label} = its label) */
export const SHEET_EXTRA_LINE = "- {tag}: an EXTRA reference, \"{label}\" — used for what it shows (the notes say what).";
/** EX1: kind ≠ slot — the three slots' short lines ({tag} = the slot's <imageN>, {what} = SHEET_CROSS_WHAT) */
export const SHEET_CROSS_LINES = {
  head: "- {tag} — here {what}; use the face on it.",
  body: "- {tag} — here {what}; use the body on it.",
  expressions: "- {tag} — here {what}; use the expressions on it.",
} as const;
/** EX1: the crossing words — what the picture in the slot is ({label} = an extra's label) */
export const SHEET_CROSS_WHAT = {
  face: "her face picture",
  body: "her body picture",
  expressions: "her expression sheet",
  extra: "her \"{label}\"",
} as const;
/** a slot's own kind (no crossing line when the picture is of it) */
const OWN_KIND: Partial<Record<SheetRole, SheetKind>> = { head: "face", body: "body", expressions: "expressions" };

const tag = (n: number): string => `<image${n}>`;
/** split / join, never replace(): a label with "$" in it stays as it is */
const fill = (text: string, key: string, value: string): string => text.split(key).join(value);
const pictureOf = (x: SheetItem): SheetPicture => (typeof x === "string" ? { role: x } : x);
/** an extra of hers with a label → its own line; any other extra → the ADDITIONAL line (as before EX1) */
const labelled = (p: SheetPicture): boolean => p.role === "extra" && !!p.label?.trim();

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

/** EX1: the short line of a slot holding a picture of another kind (null = the slot's own kind, or unknown) */
export function crossLineOf(p: SheetPicture, n: number): string | null {
  const own = OWN_KIND[p.role];
  const kind = p.kind ?? null;
  if (!own || !kind || kind === own) return null;
  const what = kind === "extra" ? fill(SHEET_CROSS_WHAT.extra, "{label}", p.label?.trim() || "extra") : SHEET_CROSS_WHAT[kind];
  return fill(fill(SHEET_CROSS_LINES[p.role as keyof typeof SHEET_CROSS_LINES], "{tag}", tag(n)), "{what}", what);
}

/** The sheet for these pictures (see the header). `text` = the template, or the system text composed from it (the
 *  workflow's message script gets the composed one) — the same steps work on both. Throws when the text has not the
 *  template's slot list (a programming error). */
export function sheetFor(text: string, items: readonly SheetItem[]): string {
  const lines = text.split("\n");
  const i = lines.findIndex((l) => l.startsWith(CANVAS_START));
  if (i < 0 || !lines[i + 1]?.startsWith(PERSON_START) || !lines[i + 2]?.startsWith(MORE_START)) {
    throw new Error("swap sheet: the template's slot list (<image1> CANVAS · <image2> FACE/HEAD and <image3> BODY · <image4> onward) is not in the text");
  }
  const pics = items.map(pictureOf);
  const roles = pics.map((p) => p.role);
  if (roles[0] !== "canvas" || roles[1] !== "head") throw new Error("swap sheet: the pictures start with the canvas and the head");
  const at = (role: SheetRole): number => roles.indexOf(role) + 1; // 0 = absent
  const last = roles.length;
  const bodyN = at("body");
  const bodyTag = tag(bodyN || last + 1);
  const cross = (role: SheetRole): string[] => {
    const n = at(role);
    const l = n ? crossLineOf(pics[n - 1], n) : null;
    return l ? [l] : [];
  };
  const out = [lines[i]];
  out.push(bodyN ? lines[i + 1].split("<image3>").join(bodyTag) : SHEET_NO_BODY_LINE);
  out.push(...cross("head"), ...cross("body"));
  const more = pics.flatMap((p, k) => (p.role === "expressions" || p.role === "clothing" || (p.role === "extra" && !labelled(p)) ? [k + 1] : []));
  if (more.length) out.push(lines[i + 2].replace("<image4> onward", moreTagsOf(more, last)));
  out.push(...cross("expressions"));
  pics.forEach((p, k) => {
    if (labelled(p)) out.push(fill(fill(SHEET_EXTRA_LINE, "{tag}", tag(k + 1)), "{label}", p.label!.trim()));
  });
  const rest = lines.slice(i + 3).join("\n").split("<image3>").join(bodyTag);
  return [...lines.slice(0, i), ...out].join("\n") + "\n" + rest;
}

/** The standard order of today's pictures (what the sheet reads as "the template, unchanged"): canvas, head, body,
 *  expressions, then `extra` more (the clothing first when there is one) */
export const standardRoles = (o: { clothing?: boolean; extras?: number } = {}): SheetRole[] => [
  "canvas", "head", "body", "expressions", ...(o.clothing ? (["clothing"] as const) : []), ...Array.from({ length: o.extras ?? 0 }, () => "extra" as const),
];
