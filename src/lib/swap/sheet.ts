// The swap writer's instruction sheet, conditional on which pictures go. PURE, client-safe.
//
// The bfs_fullbody template (bfsFullbodyTemplate.ts — its wording is locked, byte for byte) names pictures by standard
// numbers: its "## Images" slot list (<image1> CANVAS · <image2> FACE/HEAD and <image3> BODY · <image4> onward
// ADDITIONAL), and everything after the list reads <image3> as the BODY reference. The pictures are an ordered list
// (swapGraph.swapRefsOf: canvas, head, body?, expressions?, clothing?, extras), so the sheet follows the list:
//   · one slot line per picture that goes — the template's lines kept byte for byte whenever they hold, renumbered to
//     the list; nothing for an absent picture; new lines only where the template has none (no body reference, a
//     labelled extra, a slot holding a picture of another kind);
//   · every <image3> after the slot list is renumbered to the Body slot's picture. No body picture → the template's own
//     "no <image3> … no body swap" path: the body number is one past the last picture;
//   · the expression sheet stays an ADDITIONAL reference.
// A slot is a POSITION: it may hold any picture of hers. Kind ≠ slot → a short line of its own right under the line
// naming that slot (never edited into the template's line). A labelled extra gets its own line; an unlabelled extra
// (Library / Upload / MCP extra_urls) stays in the ADDITIONAL line.
// The full standard set gives back the template unchanged. `npm run swap:graph` (section S) pins that, and the workflow
// message script (builtins/scripts/image/message.js) runs the same steps — keep the two in step.

/** the slots of the pictures, in <imageN> order (= swapGraph.SwapRefRoleName) */
export type SheetRole = "canvas" | "head" | "body" | "expressions" | "clothing" | "extra";
/** what the picture in a slot IS — one of her kinds (characters.CharacterRole); absent / null = the slot's own (a
 *  Library / Upload pick by URL, an unknown picture) */
export type SheetKind = "face" | "body" | "expressions" | "extra";
/** one picture: its slot, its kind when known, an extra's label */
export type SheetPicture = { role: SheetRole; kind?: SheetKind | null; label?: string | null };
/** a picture as the callers give it: its slot alone (the kind = the slot's own) or the slot with its kind / label */
export type SheetItem = SheetRole | SheetPicture;

// ── the template's own slot lines (found in the text — never copied here) ──
const CANVAS_START = "- <image1> CANVAS:";
const PERSON_START = "- <image2> FACE/HEAD reference and <image3> BODY reference:";
const MORE_START = "- <image4> onward: ADDITIONAL references";

// ── the new lines (the message script carries them verbatim, builtins.ts pins them) ──
/** the person line when no body picture goes */
export const SHEET_NO_BODY_LINE = "- <image2> FACE/HEAD reference: the incoming person. There is no BODY reference.";
/** an extra of hers ({tag} = its <imageN>, {label} = its label) */
export const SHEET_EXTRA_LINE = "- {tag}: an EXTRA reference, \"{label}\" — used for what it shows (the notes say what).";
/** kind ≠ slot — the three slots' short lines ({tag} = the slot's <imageN>, {what} = SHEET_CROSS_WHAT) */
export const SHEET_CROSS_LINES = {
  head: "- {tag} — here {what}; use the face on it.",
  body: "- {tag} — here {what}; use the body on it.",
  expressions: "- {tag} — here {what}; use the expressions on it.",
} as const;
/** the crossing words — what the picture in the slot is ({label} = an extra's label) */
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
/** an extra of hers with a label → its own line; any other extra → the ADDITIONAL line */
const labelled = (p: SheetPicture): boolean => p.role === "extra" && !!p.label?.trim();

/** the numbers of the ADDITIONAL references as the slot line names them: "<image4> onward" when they run to the last
 *  picture, else each one, the last run "onward" when it reaches the end ("<image4>, <image7> onward") */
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

/** the short line of a slot holding a picture of another kind (null = the slot's own kind, or unknown) */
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

/** The standard picture order (the one the template reads unchanged): canvas, head, body, expressions, then `extra`
 *  more (the clothing first when there is one) */
export const standardRoles = (o: { clothing?: boolean; extras?: number } = {}): SheetRole[] => [
  "canvas", "head", "body", "expressions", ...(o.clothing ? (["clothing"] as const) : []), ...Array.from({ length: o.extras ?? 0 }, () => "extra" as const),
];
