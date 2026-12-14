// Her candid photos (CA1, 2026-12-13 — Bartolic: "candid photos, like real photos … very good examples of photos of her.
// Sometimes we're gonna have generations that are good, and sometimes we're gonna import images … good representations of
// the model that we can use for references"). Pure: the words, the lightbox's set, the pictures her generations offer.
// CandidPhotos.tsx draws them on the References tab (References · Templates · Candid photos); the Studio's Her photos ›
// Candid photos shows the same list (studio/play/source/herSheetOrder.ts herCandidGroups). The stored kind is
// character_assets.role `candid` (lib/characters.ts CANDID_ROLE): never the ★, in no slot, no label — one plain list.

import type { LbItem, LbRow } from "@/components/lightbox/lightboxModel";
import { CANDID_LABEL, type CandidPhoto, type CharacterWithAssets } from "@/lib/characters";
import type { Job } from "@/lib/jobs";
import { kindOfUrl } from "@/lib/studio/play";
import { whoRowOf } from "@/lib/team";
import { SLOT_COPY, addedOn } from "./slotsModel";
import { extOf, fileNameOfUrl, type SlotLightboxTeam } from "./slotLightbox";

/** every word of Candid photos (the working name — Bartolic had not settled one) */
export const CANDID_COPY = {
  /** the switch's third choice, and the lightbox card's group */
  title: "Candid photos",
  /** the head's count */
  count: (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`,
  uploadTip: "Upload photos",
  /** the drop card's line under "Drop to add" */
  dropRule: "Every picture becomes one of her candid photos.",
  add: "Add photos",
  // CP2: where they come from (the menu of Add photos)
  fromDevice: "Upload from this device",
  fromGenerations: "From her generations",
  open: (i: number) => `Open candid photo ${i}`,
  options: (i: number) => `Options for candid photo ${i}`,
  one: CANDID_LABEL,
  downloadOriginal: "Download original",
  remove: "Remove photo",
  removeTitle: "Remove this candid photo?",
  removeBody: "It leaves her candid photos. The file stays in storage.",
  keep: "Keep",
  removeFailed: "The photo could not be removed",
  // the picker of her generations
  pickTitle: "From her generations",
  pickAdd: (n: number) => (n ? `Add ${n}` : "Add"),
  pickCancel: "Cancel",
  pickNone: "No finished pictures of her yet.",
  pickReading: "Reading…",
  pickOlder: "Show older",
  pickTile: (i: number, on: boolean) => `${on ? "Untick" : "Tick"} generation ${i}`,
  // CA2: her Content Tracker photos, picked there
  fromCt: "From Content Tracker",
  ctBlocked: "Your browser blocked the Content Tracker window",
  ctBlockedDetail: "Allow pop-ups for this site, then try again.",
  ctFailed: (n: number) => (n === 1 ? "A photo could not be added" : `${n} photos could not be added`),
  // after an add
  added: (n: number) => `${n} added to her candid photos`,
  addFailed: "The photo could not be added",
  notYet: "Not added",
} as const;

/** a picture of hers to pick from her generations: one finished picture output */
export type GenerationPick = { key: string; url: string; width: number | null; height: number | null; name: string };

/** her generations' finished PICTURES (no video), in the given order (her page's: newest first), each once. Pure. */
export function generationPicksOf(jobs: readonly Job[]): GenerationPick[] {
  const seen = new Set<string>();
  const out: GenerationPick[] = [];
  for (const j of jobs) {
    if (j.status !== "done") continue;
    for (const url of j.images ?? []) {
      if (!url || seen.has(url) || kindOfUrl(url) !== "image") continue;
      seen.add(url);
      const sized = j.width > 0 && j.height > 0;
      out.push({ key: url, url, width: sized ? j.width : null, height: sized ? j.height : null, name: fileNameOfUrl(url) });
    }
  }
  return out;
}

/** where Add photos can take them from, in the menu's order: this device, her generations and, for a person connected in
 *  Settings › Trend Hub on a page that opens it, the Content Tracker. Pure. */
export type CandidSource = "device" | "generations" | "ct";
export const candidSourcesOf = (ct: { opens: boolean; connected: boolean }): CandidSource[] => ["device", "generations", ...(ct.opens && ct.connected ? (["ct"] as const) : [])];
export const CANDID_SOURCE_WORDS: Record<CandidSource, string> = { device: CANDID_COPY.fromDevice, generations: CANDID_COPY.fromGenerations, ct: CANDID_COPY.fromCt };

/** a candid tile's shape (width / height) — the file's own, else 3:4 */
export const candidRatioOf = (a: Pick<CandidPhoto, "width" | "height">): number => (a.width && a.height ? a.width / a.height : 3 / 4);

export type CandidLightboxHandlers = {
  onRemove?: (a: CandidPhoto) => void;
  /** a photo with a write in flight: its sheet offers no Remove */
  held?: (a: CandidPhoto) => boolean;
};

/** Her candid photos as the lightbox's set, in their order — the reference mode (Copy id = the asset's uuid, the phone's
 *  (i) Remove), the ORIGINAL as the file (never a copy, never a thumb). Info: Size · File · Added · Added by (team). Pure. */
export function candidLightboxItems(
  c: Pick<CharacterWithAssets, "name">,
  photos: readonly CandidPhoto[],
  handlers: CandidLightboxHandlers = {},
  team: SlotLightboxTeam = { mode: false, people: {} },
  now: number = Date.now(),
): LbItem[] {
  return photos.map((a, i) => {
    const w = a.width ?? 0;
    const h = a.height ?? 0;
    const sized = w > 0 && h > 0;
    const stored = fileNameOfUrl(a.url);
    const file = a.name?.trim() || stored;
    const added = addedOn(a.created_at, now);
    const by = team.mode ? whoRowOf(team.mode, a.added_by, team.people, null) : null;
    const held = handlers.held?.(a) ?? false;
    const rows: LbRow[] = [
      ...(sized ? [{ label: SLOT_COPY.infoSize, value: SLOT_COPY.size(w, h) }] : []),
      ...(file ? [{ label: SLOT_COPY.infoFile, value: file }] : []),
      ...(added ? [{ label: SLOT_COPY.infoAdded, value: added }] : []),
      ...(by ? [{ label: SLOT_COPY.infoAddedBy, value: by, who: true as const }] : []),
    ];
    return {
      key: a.id,
      url: a.url,
      video: false,
      ar: sized ? w / h : 3 / 4,
      ratio: "",
      id: `${CANDID_COPY.one} ${i + 1}`,
      name: c.name,
      seconds: 0,
      sources: [],
      info: rows,
      file: { type: extOf(stored) || extOf(file), bytes: null },
      link: { href: a.url, external: true },
      thumb: a.url,
      reference: {
        cut: null,
        copyId: a.id,
        card: { a: `${c.name} · ${CANDID_COPY.title}`, b: `${CANDID_COPY.one} ${i + 1}` },
        extra: true,
        actions: handlers.onRemove && !held ? { remove: () => handlers.onRemove?.(a) } : {},
      },
    };
  });
}

/** the photos that could not be added, in one line: "{name}: {why}" — a reason they share is said once. Pure. */
export function ctFailedDetail(failed: readonly { name: string; error: string }[]): string {
  const why = [...new Set(failed.map((f) => f.error))];
  if (failed.length > 1 && why.length === 1) return why[0];
  const said = failed.slice(0, 3).map((f) => `${f.name}: ${f.error}`);
  return [...said, ...(failed.length > 3 ? [`and ${failed.length - 3} more`] : [])].join(" · ");
}
