// Her photos / Templates in her character page's order (SO1 — three variants to choose from, LOCAL ONLY). Pure: no
// React, no DOM. The order is the character page's own (components/characters/slotsModel.ts — read, never copied):
//   Her photos — her sheet's filled slots in the order her page draws them (slotsModel.SHEET_ROWS_DESKTOP), then
//   her Extras in their row order (slotsModel.slotAssets), then her other reference pictures (a face / body / expressions
//   row with no slot: not on her page, but offered today, so kept), then her 360° videos in the page's panel order
//   (slotsModel.videoPanels — the full-body one first). Templates — her templates in the order the page draws them
//   (slotsModel.templateViews: Bodies · Face · Faces, the made ones only), then her sheets (the extras labelled
//   sheet / template) in their row order.
// The variants (?sheetOrder=a|b|c, read only in development — useSheetOrder; without it the Studio is as before):
//   a — her page's sections with small titles, the slot number on each sheet tile
//   b — one grid, no titles, a small label on each tile (01…18 · Extra · Ref · 360°)
//   c — grouped by use: Faces (face + expressions) · Body · Extras · References · 360°, each in the sheet's drawn order
// Templates are the same in all three. Each picture keeps the `ref` Her photos gives it today (slot:N, template:key,
// url:…), so the bar's switch of character (lib/studio/herSwitch.ts) reads it as before.

import { slotDef } from "@/lib/characterSlots";
import { allAssetsOf, isTemplateAsset, slotOfAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { SHEET_ROWS_DESKTOP, herVideos, slotAssets, templateViews, templatesOf, videoPanels } from "@/components/characters/slotsModel";

/** her sheet's slots in the order her page draws them, row by row (slotsModel.SHEET_ROWS_DESKTOP): 03 04 01 05 02 ·
 *  16 17 14 18 15 · 06 07 10 08 09 11 12 13 */
const DRAWN: readonly number[] = SHEET_ROWS_DESKTOP.flat(2);

export type SheetOrder = "a" | "b" | "c";
export const SHEET_ORDERS: readonly SheetOrder[] = ["a", "b", "c"];
/** "?sheetOrder=b" → "b"; anything else → null (today's order) */
export const sheetOrderOf = (search: string): SheetOrder | null => {
  const v = new URLSearchParams(search).get("sheetOrder")?.trim().toLowerCase();
  return (SHEET_ORDERS as readonly string[]).includes(v ?? "") ? (v as SheetOrder) : null;
};

export type SheetSection = "sheet" | "faces" | "body" | "extras" | "references" | "videos" | "templates" | "sheets";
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
  sheet: "Character sheet",
  faces: "Faces",
  body: "Body",
  extras: "Extras",
  references: "References",
  videos: "360° videos",
  templates: "Templates",
  sheets: "Her sheets",
};

/** a tile's small label in variant b (01…18 · Extra · Ref · 360°); a and c show only the slot number */
export function sheetTag(p: SheetPic, order: SheetOrder): string | null {
  if (p.slot !== null) return slotDef(p.slot)?.nn ?? null;
  if (order !== "b") return null;
  return p.section === "extras" ? "Extra" : p.section === "references" ? "Ref" : p.section === "videos" ? "360°" : null;
}

type Her = Pick<CharacterWithAssets, "assets"> & object;
const extraLabel = (a: CharacterAsset): string => a.label?.trim() || a.name?.trim() || "Her picture";
const byUrl = (pics: SheetPic[], seen: Set<string>): SheetPic[] =>
  pics.filter((p) => {
    if (!p.url || seen.has(p.url)) return false;
    seen.add(p.url);
    return true;
  });

/** Her photos in her page's order, as its sections (empty ones left out). Pure. */
export function herSheetGroups(c: Her | null, order: SheetOrder): SheetGroup[] {
  if (!c) return [];
  const sa = slotAssets(c);
  const seen = new Set<string>();
  const slots = byUrl(
    DRAWN.filter((n) => sa.bySlot[n]).map((n) => {
      const a = sa.bySlot[n] as CharacterAsset;
      return { ref: `slot:${n}`, url: a.url, label: slotDef(n)?.name ?? `Slot ${n}`, section: "sheet" as const, slot: n };
    }),
    seen,
  );
  const extras = byUrl(
    sa.extras.filter((a) => !isTemplateAsset(a)).map((a) => ({ ref: `url:${a.url}`, url: a.url, label: extraLabel(a), section: "extras" as const, slot: null })),
    seen,
  );
  // her other pictures in no slot (an old face / body / expressions row) — Her photos offered them; her page does not show them
  const refs = byUrl(
    allAssetsOf(c)
      .filter((a) => slotOfAsset(a) === null && !sa.extras.includes(a) && !isTemplateAsset(a))
      .map((a) => ({ ref: `url:${a.url}`, url: a.url, label: extraLabel(a), section: "references" as const, slot: null })),
    seen,
  );
  // her 360° videos — the H.264 copy when there is one (every browser plays it; the original is often 10-bit HEVC)
  const videos = byUrl(
    videoPanels(herVideos(c)).map((v) => {
      const url = v.h264 ?? v.url;
      return { ref: `url:${url}`, url, label: v.label, ...(v.poster ? { poster: v.poster } : {}), section: "videos" as const, slot: null };
    }),
    seen,
  );
  const groups: SheetGroup[] =
    order === "c"
      ? [
          { key: "faces", title: SHEET_TITLES.faces, pics: slots.filter((p) => slotDef(p.slot as number)?.family !== "body").map((p) => ({ ...p, section: "faces" as const })) },
          { key: "body", title: SHEET_TITLES.body, pics: slots.filter((p) => slotDef(p.slot as number)?.family === "body").map((p) => ({ ...p, section: "body" as const })) },
        ]
      : [{ key: "sheet", title: SHEET_TITLES.sheet, pics: slots }];
  groups.push(
    { key: "extras", title: SHEET_TITLES.extras, pics: extras },
    { key: "references", title: SHEET_TITLES.references, pics: refs },
    { key: "videos", title: SHEET_TITLES.videos, pics: videos },
  );
  return groups.filter((g) => g.pics.length);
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
  return [
    { key: "templates" as const, title: SHEET_TITLES.templates, pics: made },
    { key: "sheets" as const, title: SHEET_TITLES.sheets, pics: sheets },
  ].filter((g) => g.pics.length);
}
