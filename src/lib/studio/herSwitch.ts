// Her pictures follow her (CSW7, 2026-12-01 — Bartolic, parked "for after the redesign": switching the character in the
// Studio's bar replaces her reference pictures). When the bar's character changes, every picture in it that is one of
// the PREVIOUS character's reference pictures becomes the new character's picture of the same place, in the same spot of
// the bar, with the same tick (so the same img tag): the same slot of the 18 (lib/characterSlots.ts) first; else her
// picture of the same kind — face → face, bust → bust (slots 06–07), body → body, expressions → expressions — her ★ /
// default first, then in Her photos' order; a made sheet → the same sheet; an extra → her extra of the same label; a
// candid photo (CA1) → her next candid photo not in the bar yet, in her page's order (never one of her references). A
// picture with no match is taken out, named in the toast ("Elena has no Expressions picture: it was taken out.").
// Everything else (Trending frames, uploads, tries, cut-outs, depth maps, another character's pictures) stays as it is.
// A picture's origin is its `her` mark (Her photos stamps it); without one, its file is looked up among the previous
// character's pictures (a bar kept from before the mark, a try's "Use again"). Pure.

import { characterPictures } from "@/lib/blueprints/model";
import { CANDID_LABEL, candidsOf, isTemplateAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { SLOT_TEMPLATES, slotDef, slotIsDefault } from "@/lib/characterSlots";
import { kindOfUrl, type StudioPic } from "@/lib/studio/play";

export type Her = Pick<CharacterWithAssets, "id" | "name" | "assets" | "templates"> & Partial<Pick<CharacterWithAssets, "candids">>;
/** the kinds a picture of hers is matched by when the new character has no picture in its exact slot */
export type HerRole = "face" | "bust" | "body" | "expressions";
export const HER_ROLE_NAME: Readonly<Record<HerRole, string>> = { face: "Face", bust: "Bust", body: "Body", expressions: "Expressions" };

/** a slot's kind: 01–05 face, 06–07 bust (bust-up, half body), 08–13 body, 14–18 expressions; null = no slot. Pure. */
export function roleOfSlot(n: number): HerRole | null {
  const s = slotDef(n);
  if (!s) return null;
  if (s.family === "face") return "face";
  if (s.family === "expression") return "expressions";
  return s.size === "full" ? "body" : "bust";
}
/** a picture's kind: its slot's, else the role it was stored with (an extra has none) */
const roleOfAsset = (a: Pick<CharacterAsset, "slot" | "role">): HerRole | null =>
  typeof a.slot === "number" ? roleOfSlot(a.slot) : a.role === "face" || a.role === "body" || a.role === "expressions" ? a.role : null;

/** one of her pictures as the matcher sees it (`candid`: one of her candid photos, CA1) */
type Place = { ref: string; url: string; label: string; slot: number | null; template: string | null; role: HerRole | null; star: boolean; sheet: boolean; candid: boolean };
const CANDID_REF = "candid:";
const CANDID_WHAT = "candid photo";
const candidPlace = (ref: string, url: string, label: string): Place => ({ ref, url, label, slot: null, template: null, role: null, star: false, sheet: false, candid: true });

/** her pictures in Her photos' order (characterPictures), with each one's slot, kind and star; then her candid photos.
 *  Pure. */
export function herPlaces(c: Her): Place[] {
  const assets: CharacterAsset[] = Object.values(c.assets ?? {}).flat();
  const candids = candidsOf(c).map((a) => candidPlace(`${CANDID_REF}${a.id}`, a.url, CANDID_LABEL));
  return [...characterPictures(c).map((p) => {
    const a = assets.find((x) => x.url === p.url);
    const slot = p.ref.startsWith("slot:") ? Number(p.ref.slice(5)) : null;
    const template = p.ref.startsWith("template:") ? p.ref.slice(9) : null;
    const sheet = p.group === "template" || (!!a && isTemplateAsset(a));
    return {
      ref: p.ref,
      url: p.url,
      label: p.label,
      slot,
      template,
      role: slot !== null ? roleOfSlot(slot) : a && !sheet ? roleOfAsset(a) : null,
      star: slot !== null ? slotIsDefault(slot) || !!a?.is_default : !!a?.is_default,
      sheet,
      candid: false,
    };
  }), ...candids];
}

/** where a bar picture sits among the previous character's pictures; null = not one of hers (it stays). Pure. */
function placeOf(p: StudioPic, prev: Her, prevPlaces: readonly Place[]): Omit<Place, "url"> | null {
  if (p.her && p.her.id !== prev.id.toLowerCase()) return null;
  const ref = p.her?.ref ?? prevPlaces.find((x) => x.url === p.url)?.ref;
  if (!ref) return null;
  const known = prevPlaces.find((x) => x.ref === ref);
  if (ref.startsWith("slot:")) {
    const slot = Number(ref.slice(5));
    return { ref, label: known?.label ?? p.label, slot, template: null, role: roleOfSlot(slot), star: slotIsDefault(slot), sheet: false, candid: false };
  }
  if (ref.startsWith("template:")) return { ref, label: known?.label ?? p.label, slot: null, template: ref.slice(9), role: null, star: false, sheet: true, candid: false };
  // a candid photo of hers (one removed since too)
  if (ref.startsWith(CANDID_REF)) return candidPlace(ref, p.url, known?.label ?? p.label);
  // an extra: as she has it now, else as the bar knows it (an extra of hers deleted since)
  return known ?? { ref, label: p.label, slot: null, template: null, role: null, star: false, sheet: /\b(sheet|template)s?\b/i.test(p.label), candid: false };
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
/** the new character's pictures that can take a place, best first, and the words for it when none is free. Pure. */
export function matchesOf(place: Omit<Place, "url">, next: readonly Place[]): { list: Place[]; what: string } {
  if (place.candid) return { list: next.filter((x) => x.candid), what: CANDID_WHAT };
  if (place.template) {
    const name = SLOT_TEMPLATES.find((t) => t.key === place.template)?.name ?? place.template;
    return { list: next.filter((x) => x.template === place.template), what: `${name} sheet` };
  }
  if (place.role) {
    const exact = place.slot !== null ? next.filter((x) => x.slot === place.slot) : [];
    // the same kind: ★ / default first, then Her photos' order (slots before her other pictures of that kind)
    const kind = next.filter((x) => x.role === place.role && !x.template && !x.sheet && !x.candid && !exact.includes(x)).sort((a, b) => Number(b.star) - Number(a.star));
    return { list: [...exact, ...kind], what: `${HER_ROLE_NAME[place.role]} picture` };
  }
  const want = norm(place.label);
  return {
    list: want ? next.filter((x) => x.slot === null && !x.template && x.role === null && !x.candid && x.sheet === place.sheet && norm(x.label) === want) : [],
    what: `“${place.label.trim() || "Her picture"}” ${place.sheet ? "sheet" : "picture"}`,
  };
}

export type HerSwitch = {
  /** the pictures after the switch, in the same order (the unmatched ones taken out) */
  pics: StudioPic[];
  /** how many of hers became the new character's */
  replaced: number;
  /** the ones taken out: what each was, and whether she has such a picture at all (taken by another place) */
  out: { what: string; other: boolean }[];
};

/** the bar's pictures after the character changes from `prev` to `next` (see the header). No change of character, or
 *  none on either side → as they are. Pure. */
export function switchHerPictures(pics: readonly StudioPic[], prev: Her | null, next: Her | null): HerSwitch {
  if (!prev || !next || prev.id.toLowerCase() === next.id.toLowerCase()) return { pics: [...pics], replaced: 0, out: [] };
  const prevPlaces = herPlaces(prev);
  const nextPlaces = herPlaces(next);
  const places = pics.map((p) => placeOf(p, prev, prevPlaces));
  // the files that stay are taken: a match never doubles a picture already in the bar
  const taken = new Set(pics.filter((_, i) => !places[i]).map((p) => p.url));
  const out: HerSwitch["out"] = [];
  const kept: StudioPic[] = [];
  let replaced = 0;
  pics.forEach((p, i) => {
    const place = places[i];
    if (!place) return void kept.push(p);
    const m = matchesOf(place, nextPlaces);
    const hit = m.list.find((x) => !taken.has(x.url));
    if (!hit) return void out.push({ what: m.what, other: m.list.length > 0 });
    taken.add(hit.url);
    replaced++;
    kept.push({ url: hit.url, kind: kindOfUrl(hit.url), label: hit.label, from: next.name, ...(p.off ? { off: true as const } : {}), her: { id: next.id.toLowerCase(), ref: hit.ref } });
  });
  return { pics: kept, replaced, out };
}

/** a references field kept as { url, label } (Describe & generate's References, RS1 2026-12-03 — Bartolic: "when we
 *  switch models, the references that are there should switch automatically … if a reference is for one model and the
 *  other one is missing, then just don't use that"): the same matching as the bar's pictures, by file. Pure. */
export function switchHerRefs<R extends { url: string; label: string }>(refs: readonly R[], prev: Her | null, next: Her | null): { refs: { url: string; label: string }[] } & Omit<HerSwitch, "pics"> {
  const r = switchHerPictures(refs.map((x) => ({ url: x.url, kind: "image" as const, label: x.label, from: "" })), prev, next);
  return { refs: r.pics.map((p) => ({ url: p.url, label: p.label })), replaced: r.replaced, out: r.out };
}

/** the toast after a switch: the pictures taken out ("Elena has no Expressions picture: it was taken out."), else the
 *  ones replaced; null = none of hers was in the bar. Pure. */
export function herSwitchWords(r: Pick<HerSwitch, "replaced" | "out">, prevName: string, nextName: string): { title: string; detail?: string } | null {
  const swapped = r.replaced ? `${r.replaced === 1 ? `${prevName}'s picture is` : `${r.replaced} of ${prevName}'s pictures are`} now ${nextName}'s, in the same place${r.replaced === 1 ? "" : "s"}.` : "";
  if (r.out.length) {
    const whats = [...new Set(r.out.map((o) => `${o.other ? "other " : ""}${o.what}`))];
    const list = whats.length > 1 ? `${whats.slice(0, -1).join(", ")} or ${whats[whats.length - 1]}` : whats[0];
    return { title: `${nextName} has no ${list}: ${r.out.length === 1 ? "it was" : "they were"} taken out.`, ...(swapped ? { detail: swapped } : {}) };
  }
  return r.replaced ? { title: `${nextName}'s pictures are in the bar`, detail: swapped } : null;
}
