// Her bust and body pictures as every engine starts them. NG1 (the owner, 2026-12-15: "check the describe and generate
// and like other defaults that they dont show the grey bikinis"): her bust-up (slot 06) and her body — Motion control's
// own defaults since OF9, Describe & generate's since DG11, Pose control's and the Carousel's Grid since NG1. KU1 (the
// owner, 2026-12-15: "I want the default to be the knee-up instead of the full body for the third image most of the
// time"): her body is her knee-up (slot 07 "Half body", head to mid-thigh), else her body front (08), else her body ★,
// else her first body picture; Qwen 2.1 takes the same knee-up (herKneeUp). Her grey swap pair (two extras with fixed labels: her bust-up
// with the clothes greyed, her half body with a white circle over the face, clothes greyed — Bartolic, 2026-12-01) is
// no longer a default anywhere: it goes only when picked by hand, and the prompts then name its grey clothes and
// circle (hasCircle). Pure: the Studio, the blueprints and the server read the same rule.

import { slotOfAsset, type CharacterAsset } from "@/lib/characters";
import { BODY_SLOT, BUST_UP_SLOT, KNEE_UP_SLOT } from "@/lib/characterSlots";

/** the grey pair's labels (Characters › her extras); matched without case or outer spaces */
export const SWAP_BUST_LABEL = "Bust, clothes grey";
export const SWAP_BODY_LABEL = "Body, no face, clothes grey";

const same = (a: string | null | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.toLowerCase();
/** what these read of a character: her extras and her body pictures (a CharacterWithAssets fits) */
type Pic = Pick<CharacterAsset, "id" | "url"> & Partial<Pick<CharacterAsset, "label" | "slot" | "is_default" | "sort">>;
type HerPics = { assets?: { extra?: readonly Pic[]; body?: readonly Pic[] } } | null | undefined;

/** her slotted extra (06, 07 …): its id and url; null = she has none */
const extraInSlot = (c: HerPics, slot: number): { id: string; url: string } | null => {
  const a = (c?.assets?.extra ?? []).find((x) => slotOfAsset(x) === slot && !!x.url);
  return a ? { id: a.id, url: a.url } : null;
};
/** her bust-up picture (slot 06, an extra): its id and url; null = she has none */
export const herBustUp = (c: HerPics): { id: string; url: string } | null => extraInSlot(c, BUST_UP_SLOT);
/** her knee-up picture (slot 07 "Half body", an extra): its id and url; null = she has none (KU1) */
export const herKneeUp = (c: HerPics): { id: string; url: string } | null => extraInSlot(c, KNEE_UP_SLOT);

/** her bust and body as an engine starts them: her bust-up 06 (NG1); her knee-up 07 (KU1), else her body front 08,
 *  else her body ★, else her first body picture. Never her grey pair. */
export function herBustBody(c: HerPics): { bust: string | null; body: string | null } {
  if (!c) return { bust: null, body: null };
  const bodies = [...(c.assets?.body ?? [])].sort((a, b) => Number(!!b.is_default) - Number(!!a.is_default) || (a.sort ?? 0) - (b.sort ?? 0));
  const body = herKneeUp(c)?.url ?? bodies.find((a) => slotOfAsset(a) === BODY_SLOT)?.url ?? bodies[0]?.url ?? null;
  return { bust: herBustUp(c)?.url ?? null, body };
}

/** is this body picture her grey one with the white circle over the face (picked by hand)? Its prompt then says what
 *  the circle is. Pure. */
export function hasCircle(c: HerPics, body: string | null | undefined): boolean {
  if (!body) return false;
  return (c?.assets?.extra ?? []).some((a) => same(a.label, SWAP_BODY_LABEL) && a.url === body);
}
