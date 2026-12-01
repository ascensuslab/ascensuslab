// Her pictures a blueprint sends (Create · Studio, Blueprint mode — Bartolic, 2026-12-01: a batch refused to start because
// Katzu had no expressions picture, which only the Video step uses; "this should be more clear to me"). A batch starts
// with whatever she has; each press asks only for the pictures the steps it runs send, and the page shows her pictures
// under the character pick with what is missing, where it is needed and a link to her page. Pure: the page and the
// server read the same rules.
//
// The reel blueprint (src/lib/recipes/reel.ts): the swap sends her face ★ and up to four body pictures (her greyed bust
// and body extras first, lib/characterSwap/herBody, then her body pictures ★ first); Wan,
// at the Video step, sends her face and her expressions picture. The expressions picture is her "Expressions" picture
// (the one for Wan first), else her Faces template — the 2×2 of her face (soft smile, three-quarter view, both
// profiles) her reference set makes (characterSlots SLOT_TEMPLATES "faces").

import { pickAsset, type CharacterWithAssets } from "@/lib/characters";
import { swapBodyRefs } from "@/lib/characterSwap/herBody";
import { REEL_SWAP, REEL_VIDEO } from "@/lib/reels/definition";
import { bandsOf, pressSteps, stopOf, type BlueprintSpec } from "./spec";

type Her = Pick<CharacterWithAssets, "assets" | "templates">;

/** one picture input of a blueprint: the batch's input key, its words, and why it is sent */
export type PictureNeed = { key: string; label: string; why: string; many?: true };

/** the reel blueprint's picture inputs */
export const REEL_PICTURE_NEEDS: readonly PictureNeed[] = [
  { key: "face", label: "Face", why: "her face, the only face the swap and Wan see" },
  { key: "bodyRefs", label: "Body", why: "her body for the swap (up to 4, ★ first)", many: true },
  { key: "expressions", label: "Expressions", why: "her face with other expressions, sent to Wan with her face (an Expressions picture, or her Faces template)" },
];

/** her pictures as the reel blueprint's inputs: null / [] = she has none */
export function reelPictures(c: Her): { face: string | null; bodyRefs: string[]; expressions: string | null; expressionsFrom: "expressions" | "faces" | null } {
  const face = pickAsset(c as CharacterWithAssets, "face", { model: REEL_SWAP })?.asset.url ?? null;
  const own = pickAsset(c as CharacterWithAssets, "expressions", { model: REEL_VIDEO })?.asset.url ?? null;
  const sheet = typeof c.templates?.faces === "string" && c.templates.faces ? c.templates.faces : null;
  const bodyRefs = swapBodyRefs(c, 4);
  return { face, bodyRefs, expressions: own ?? sheet, expressionsFrom: own ? "expressions" : sheet ? "faces" : null };
}

/** a blueprint's picture inputs filled from her pictures (the keys it sends; a missing one null / []) */
export function pictureInputs(spec: BlueprintSpec, c: Her): Record<string, string | string[] | null> {
  if (spec.workflow !== "reel") return {};
  const p = reelPictures(c);
  return { face: p.face, bodyRefs: p.bodyRefs, expressions: p.expressions };
}

export const needsOf = (spec: BlueprintSpec): readonly PictureNeed[] => (spec.workflow === "reel" ? REEL_PICTURE_NEEDS : []);

/** a value that counts as there */
export const hasValue = (v: unknown): boolean => (Array.isArray(v) ? v.some((x) => typeof x === "string" && !!x) : typeof v === "string" && !!v);

/** the picture inputs a press of this band sends that are missing from `inputs` */
export function missingFor(spec: BlueprintSpec, band: string, inputs: Readonly<Record<string, unknown>>): PictureNeed[] {
  const c = bandsOf(spec).find((x) => x.key === band);
  const keys = c?.pictures ?? [];
  return needsOf(spec).filter((n) => keys.includes(n.key) && !hasValue(inputs[n.key]));
}

/** the picture inputs one press of a check sends (every band it runs) that are missing from `inputs` */
export function missingForPress(spec: BlueprintSpec, check: string, inputs: Readonly<Record<string, unknown>>): PictureNeed[] {
  const steps = pressSteps(spec, check);
  const keys = new Set(bandsOf(spec).filter((b) => steps.includes(stopOf(b))).flatMap((b) => [...(b.pictures ?? [])]));
  return needsOf(spec).filter((n) => keys.has(n.key) && !hasValue(inputs[n.key]));
}

/** the bands whose press sends this input, in words ("Swap · Video"); null = none */
export function neededAt(spec: BlueprintSpec, key: string): string | null {
  return bandsOf(spec).filter((c) => (c.pictures ?? []).includes(key)).map((c) => c.label).join(" · ") || null;
}

/** her pictures for the page: each input, its picture(s), where it is needed, and how it was found */
export type HerPicture = { need: PictureNeed; urls: string[]; at: string | null; from: string | null };
export function herPictures(spec: BlueprintSpec, c: Her): HerPicture[] {
  const inputs = pictureInputs(spec, c);
  const p = spec.workflow === "reel" ? reelPictures(c) : null;
  return needsOf(spec).map((need) => {
    const v = inputs[need.key];
    const urls = Array.isArray(v) ? v.filter((x) => !!x) : v ? [v] : [];
    const from = need.key === "expressions" && p?.expressionsFrom === "faces" ? "Faces template" : null;
    return { need, urls, at: neededAt(spec, need.key), from };
  });
}

/** the words a press refused for a missing picture: what, where, and what to do */
export function missingWords(name: string, check: string, missing: readonly PictureNeed[]): string {
  const what = missing.map((m) => (m.key === "expressions" ? "Expressions picture (or Faces template)" : m.key === "face" ? "face picture" : "body picture")).join(" or ");
  const it = missing.length > 1 ? "them" : "it";
  return `${name} has no ${what} yet, and ${check} sends ${it}. Add ${it} on her Characters page, then press Run again. Nothing was run.`;
}
/** the same, short, for the Run button's place on the page */
export const missingShort = (missing: readonly PictureNeed[]): string => `Needs her ${missing.map((m) => m.label.toLowerCase()).join(" and ")} picture`;
