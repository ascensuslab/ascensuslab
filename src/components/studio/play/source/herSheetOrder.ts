// Her photos' three tabs in her character page's order (SO1, 2026-12-13 — the owner picked variant A, with her 360°
// videos first; CA1, 2026-12-13: References · Templates · Candid photos). Pure: no React, no DOM. The order is the
// character page's own (components/characters/slotsModel.ts — read, never copied):
//   References, in sections with small titles —
//     360° videos      her turn's videos in the page's panel order (slotsModel.videoPanels: the full-body one first)
//     Character sheet  her filled slots in the order her page draws them, row by row (slotsModel.SHEET_ROWS_DESKTOP:
//                      03 04 01 05 02 · 16 17 14 18 15 · 06 07 10 08 09 11 12 13), the slot number on each tile
//     Extras           her extras in their row order (slotsModel.slotAssets), not the sheets
//     Other pictures   her other pictures in no slot (an old face / body / expressions row): not on her page, but Her
//                      photos always offered them, so they stay (titled "References" before the tab took that name)
//   Templates — her templates in the order the page draws them (slotsModel.templateViews: Bodies · Face · Faces, the made
//   ones only), then her sheets (the extras labelled sheet / template) in their row order; no titles.
//   Candid photos — her candid photos in the page's order (lib/characters.ts candidsOf), ref candid:<id>; no titles.
// Each picture keeps the `ref` Her photos gave it before (slot:N, template:key, url:…), so the bar's switch of character
// (lib/studio/herSwitch.ts) reads it as before. scripts/studio-source-golden.mts (SO) pins the order.

import { slotDef } from "@/lib/characterSlots";
import { CANDID_LABEL, allAssetsOf, candidsOf, isTemplateAsset, slotOfAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { SHEET_ROWS_DESKTOP, herVideos, slotAssets, templateViews, templatesOf, videoPanels } from "@/components/characters/slotsModel";

/** her sheet's slots in the order her page draws them, row by row */
export const SHEET_DRAWN_ORDER: readonly number[] = SHEET_ROWS_DESKTOP.flat(2);

export type SheetSection = "videos" | "sheet" | "extras" | "references" | "templates" | "sheets" | "candids";
export type SheetPic = {
  ref: string;
  url: string;
  label: string;
  /** a 360° video's poster (the tile's still) */
  poster?: string;
  section: SheetSection;
  /** the slot (1–18), else null */
  slot: number | null;
};
export type SheetGroup = { key: SheetSection; title: string; pics: SheetPic[] };

export const SHEET_TITLES: Readonly<Record<SheetSection, string>> = {
  videos: "360° videos",
  sheet: "Character sheet",
  extras: "Extras",
  references: "Other pictures",
  templates: "Templates",
  sheets: "Her sheets",
  candids: "Candid photos",
};

/** a tile's small label: its slot's number ("03"), else none */
export const sheetTag = (p: Pick<SheetPic, "slot">): string | null => (p.slot !== null ? (slotDef(p.slot)?.nn ?? null) : null);

type Her = Pick<CharacterWithAssets, "assets"> & object;
const extraLabel = (a: CharacterAsset): string => a.label?.trim() || a.name?.trim() || "Her picture";
const byUrl = (pics: SheetPic[], seen: Set<string>): SheetPic[] =>
  pics.filter((p) => {
    if (!p.url || seen.has(p.url)) return false;
    seen.add(p.url);
    return true;
  });

/** Her photos in her page's order, as its sections (empty ones left out). Pure. */
export function herSheetGroups(c: Her | null): SheetGroup[] {
  if (!c) return [];
  const sa = slotAssets(c);
  const seen = new Set<string>();
  // her 360° videos — the H.264 copy when there is one (every browser plays it; the original is often 10-bit HEVC)
  const videos = byUrl(
    videoPanels(herVideos(c)).map((v) => {
      const url = v.h264 ?? v.url;
      return { ref: `url:${url}`, url, label: v.label, ...(v.poster ? { poster: v.poster } : {}), section: "videos" as const, slot: null };
    }),
    seen,
  );
  const slots = byUrl(
    SHEET_DRAWN_ORDER.filter((n) => sa.bySlot[n]).map((n) => {
      const a = sa.bySlot[n] as CharacterAsset;
      return { ref: `slot:${n}`, url: a.url, label: slotDef(n)?.name ?? `Slot ${n}`, section: "sheet" as const, slot: n };
    }),
    seen,
  );
  const extras = byUrl(
    sa.extras.filter((a) => !isTemplateAsset(a)).map((a) => ({ ref: `url:${a.url}`, url: a.url, label: extraLabel(a), section: "extras" as const, slot: null })),
    seen,
  );
  const refs = byUrl(
    allAssetsOf(c)
      .filter((a) => slotOfAsset(a) === null && !sa.extras.includes(a) && !isTemplateAsset(a))
      .map((a) => ({ ref: `url:${a.url}`, url: a.url, label: extraLabel(a), section: "references" as const, slot: null })),
    seen,
  );
  const groups: SheetGroup[] = [
    { key: "videos", title: SHEET_TITLES.videos, pics: videos },
    { key: "sheet", title: SHEET_TITLES.sheet, pics: slots },
    { key: "extras", title: SHEET_TITLES.extras, pics: extras },
    { key: "references", title: SHEET_TITLES.references, pics: refs },
  ];
  return groups.filter((g) => g.pics.length);
}

/** CA1: her candid photos in her page's order, as one group (none = no group). Pure. */
export function herCandidGroups(c: Pick<CharacterWithAssets, "candids"> | null): SheetGroup[] {
  const pics = byUrl(
    candidsOf(c).map((a) => ({ ref: `candid:${a.id}`, url: a.url, label: CANDID_LABEL, section: "candids" as const, slot: null })),
    new Set(),
  );
  return pics.length ? [{ key: "candids", title: SHEET_TITLES.candids, pics }] : [];
}

/** Her templates in her page's order: the made ones (Bodies · Face · Faces), then her sheets. Pure. */
export function herTemplateGroups(c: Her | null): SheetGroup[] {
  if (!c) return [];
  const sa = slotAssets(c);
  const seen = new Set<string>();
  const made = byUrl(
    templateViews(sa, templatesOf(c)).flatMap((t) => (t.url ? [{ ref: `template:${t.key}`, url: t.url, label: `${t.name} sheet`, section: "templates" as const, slot: null }] : [])),
    seen,
  );
  // her sheets: the extras labelled sheet / template in their row order (the page's "Her sheets"), then any other such row
  const sheetAssets = [...sa.extras.filter(isTemplateAsset), ...allAssetsOf(c).filter((a) => isTemplateAsset(a) && !sa.extras.includes(a))];
  const sheets = byUrl(sheetAssets.map((a) => ({ ref: `url:${a.url}`, url: a.url, label: extraLabel(a), section: "sheets" as const, slot: null })), seen);
  const groups: SheetGroup[] = [
    { key: "templates", title: SHEET_TITLES.templates, pics: made },
    { key: "sheets", title: SHEET_TITLES.sheets, pics: sheets },
  ];
  return groups.filter((g) => g.pics.length);
}
