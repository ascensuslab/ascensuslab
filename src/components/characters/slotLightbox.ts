// Her references as the lightbox's set (UI3, 2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI3-lightbox.md; the
// handoff design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md §7; DECISIONS.md 8, 9). Pure: the
// page hands it the character, its model names, the picture's actions and the team; the lightbox (lightbox/Lightbox.tsx,
// PhoneLightbox.tsx) draws the items in the reference mode (LbItem.reference).
//   The set: her filled slots in number order, then her extras in their row order (slotsModel.lightboxOrder) — ← →, the strip.
//   Each item: the ORIGINAL as `url` (Download original, Open original ↗, the Original view — never a thumb, never the copy)
//   and the no-background copy as `reference.cut` (the stage opens on it; null = none yet: the original, no switch); the
//   strip's thumb = the copy (else the original); the asset's id as the key and as what Copy id copies (DECISIONS 9). The top
//   bar: "{nn} · {name}" (an extra: its label), "{Character} · {i} / {total}" (ratio ""); the Details card "{Character} ·
//   {nn}" over "{name}" (an extra: "{Character} · Extras" over its label); Info: Slot "{nn} · {name}" (an extra: Label) ·
//   Size "768 × 1024" (the original's, when known) · File (the name it came with, "01.jpg") · Added "11 November" · Added by
//   (team accounts only — the person's name alone: team.ts whoRowOf with no date, the Added row says when). No Kind, no Use.
//   The phone's (i) sheet: a slot's Replace · Move to Extras · Remove picture, an extra's Remove picture — each the page's
//   handler bound to the picture (absent handler = no row; Replace's gets the file the lightbox's picker chose); Download
//   original and Copy id are the lightbox's own. A picture
//   the page says is HELD (handlers.held: one going up to its slot — a Replace in flight — or with a write in flight) offers
//   none of the three, as its tile's Options are off then (UI3 repair: a second Replace on a slot being replaced raced the first).
//   Today's Face / Body / Expression sheet rows with no slot are in no set (DECISIONS 4). scripts/slots-lightbox-golden.mts pins
//   it.

import type { LbItem, LbReference, LbRow } from "@/components/lightbox/lightboxModel";
import { slotDef, slotTitle } from "@/lib/characterSlots";
import { slotOfAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { whoRowOf } from "@/lib/team";
import { CH_COPY, extraTag, type UseNames } from "./characterModel";
import { SLOT_COPY, addedOn, lightboxOrder, nobgOf, slotAssets } from "./slotsModel";

/** the picture's actions on the phone's (i) sheet — the page's; one left out is not offered */
export type SlotLightboxHandlers = {
  /** a slot's Replace: the file the lightbox's picker chose (one picture), for that slot */
  onReplace?: (a: CharacterAsset, file: File) => void;
  /** a slot's Move to Extras: it becomes an extra under the slot's name */
  onMoveToExtras?: (a: CharacterAsset) => void;
  /** Remove picture (a slot's or an extra's): the page's remove dialog */
  onRemove?: (a: CharacterAsset) => void;
  /** a picture the page holds — a picture going up to its slot (a Replace in flight), a write on it in flight: its sheet
   *  offers none of the three above (Download original and Copy id stay); absent = none held */
  held?: (a: CharacterAsset) => boolean;
};

/** who is on the account: team mode (≥ 2 people) and the people by id (team.ts peopleNames); outside team mode no row */
export type SlotLightboxTeam = { mode: boolean; people: Readonly<Record<string, string>> };

const NO_TEAM: SlotLightboxTeam = { mode: false, people: {} };

/** the stored file's own name ("…/refs/01-3f2a.jpg" → "01-3f2a.jpg") */
const fileNameOfUrl = (url: string): string => {
  const last = url.split("#")[0].split("?")[0].split("/").pop() ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};
/** "JPG" from "01.jpg" (2 to 5 letters or digits); "" when none */
const extOf = (name: string): string => (/\.([a-z0-9]{2,5})$/i.exec(name)?.[1] ?? "").toUpperCase();

/** The lightbox's set for her references (see the header). `now` sets the year rule of the Added row (addedOn: the year
 *  only when it is not this year's). */
export function slotLightboxItems(
  c: Pick<CharacterWithAssets, "name" | "assets">,
  names: UseNames,
  handlers: SlotLightboxHandlers = {},
  team: SlotLightboxTeam = NO_TEAM,
  now: number = Date.now(),
): LbItem[] {
  return lightboxOrder(slotAssets(c)).map((a) => {
    const n = slotOfAsset(a);
    const def = n !== null ? slotDef(n) : null;
    const w = a.width ?? 0;
    const h = a.height ?? 0;
    const sized = w > 0 && h > 0;
    const stored = fileNameOfUrl(a.url);
    const file = a.name?.trim() || stored;
    const label = a.label?.trim() ?? "";
    const cut = nobgOf(a);
    const added = addedOn(a.created_at, now);
    const by = team.mode ? whoRowOf(team.mode, a.added_by, team.people, null) : null;
    const held = handlers.held?.(a) ?? false;
    const rows: LbRow[] = [
      ...(def ? [{ label: SLOT_COPY.infoSlot, value: slotTitle(def.n) }] : label ? [{ label: SLOT_COPY.infoLabel, value: label }] : []),
      ...(sized ? [{ label: SLOT_COPY.infoSize, value: SLOT_COPY.size(w, h) }] : []),
      ...(file ? [{ label: SLOT_COPY.infoFile, value: file }] : []),
      ...(added ? [{ label: SLOT_COPY.infoAdded, value: added }] : []),
      ...(by ? [{ label: SLOT_COPY.infoAddedBy, value: by, who: true as const }] : []),
    ];
    const reference: LbReference = def
      ? {
          cut,
          copyId: a.id,
          card: { a: SLOT_COPY.card(c.name, def.n), b: def.name },
          actions: held
            ? {}
            : {
                ...(handlers.onReplace ? { replace: (file: File) => handlers.onReplace?.(a, file) } : {}),
                ...(handlers.onMoveToExtras ? { moveToExtras: () => handlers.onMoveToExtras?.(a) } : {}),
                ...(handlers.onRemove ? { remove: () => handlers.onRemove?.(a) } : {}),
              },
        }
      : {
          cut,
          copyId: a.id,
          card: { a: `${c.name} · ${CH_COPY.extras}`, b: label || extraTag(a, names) },
          extra: true,
          actions: handlers.onRemove && !held ? { remove: () => handlers.onRemove?.(a) } : {},
        };
    return {
      key: a.id,
      url: a.url,
      video: false,
      ar: sized ? w / h : 3 / 4,
      ratio: "",
      id: def ? slotTitle(def.n) : label || CH_COPY.extras,
      name: c.name,
      seconds: 0,
      sources: [],
      info: rows,
      file: { type: extOf(stored) || extOf(file), bytes: null },
      link: { href: a.url, external: true },
      thumb: cut ?? a.url,
      reference,
    };
  });
}
