// Bulk · Wan 3.0 clips mode (docs/CHARACTERS_BULK_WAN.md §8): clips × one character, each clip
// one Wan 3.0 video on the user's own Atlas key. Bulk's routes, engine and UI were retired in Hairline U8
// (2026-10-13 — HAIRLINE_PLAN D10; the old batches still read in History); what stays: the batch and item params
// (§8.1 — old rows), the length rule, the plain job a clip makes (wanItemJob — the MCP's Wan job builder is pinned to
// it by mcp-act-golden), a clip's own looks (readClipLooks / resolveClipLooks — wan-golden's per-clip block), and the
// migration words + missing-column test the carousel batch cores (the MCP's) share. Client-safe: types, pure helpers.

import { readWanProps, type WanFile } from "@/lib/wan/request";
import { wardrobePic, type WardrobeItem, type WardrobeKind } from "@/lib/wardrobe";
import type { WanAnalyzeResult, WanCharacter, WanJob, WanProp, WanRatio, WanResolution } from "@/lib/wan/types";

/** bulk_batches.params of a Wan batch (kind "wan"). Written once by Bulk's batch-wan route (retired in U8) and
 *  never changed: the character is a SNAPSHOT, so editing or deleting the character — or the
 *  wardrobe pictures — later never changes a running batch.
 *  Batches made before the wardrobe library (2026-09-25b) carry `outfitAssetId` /
 *  `backgroundAssetId` (character_assets ids) instead of `outfitId` / `backgroundId`: LEGACY — no
 *  reader uses them (a batch runs with its snapshot's `character.outfit` and `background`). */
export type WanBatchParams = {
  kind: "wan";
  characterId: string;
  characterName: string;
  /** {name, gender, face:{url,name}, body?, expressions?, outfit?} — characterToWan at creation */
  character: WanCharacter;
  /** the wardrobe outfit (wardrobe_items.id) in the snapshot — the picked one, else the
   *  character's default outfit; null = none (the clips keep their own clothes) */
  outfitId: string | null;
  background: WanFile | null;
  /** the wardrobe background (wardrobe_items.id) in the snapshot; null = none */
  backgroundId: string | null;
  /** the labelled references (props, 2026-09-25d) every clip gets, after the background — a
   *  snapshot like it (readWanProps: ≤ MAX_PROPS, own-storage, label 1–120 on one line, no @).
   *  Batches made before 2026-09-25d have no `props`: readers treat that as []. */
  props: WanProp[];
  /** Notes for Gemini / the extra instruction for every clip (a clip may override them) */
  notes: string;
  extra: string;
  describe: boolean;
  /** the batch-wide Gemini toggle: analyze every clip before it is submitted */
  analyze: boolean;
  /** `audio` (Sound, 2026-09-26): batch-wide, false = silent videos; batches before it have
   *  none = on (wanSettings: only an explicit false turns it off) */
  settings: { resolution: WanResolution; ratio: WanRatio; duration: number | "auto"; audio?: boolean };
  costPerItem: 0;
  clips: number;
};

/** bulk_items.params of a Wan item (source_url = the clip's R2 URL; inserted "captioned"). */
export type WanItemParams = {
  /** the client's probe; the server measures the clip again at analyze / submit */
  name?: string;
  seconds?: number;
  /** per-clip overrides; absent = the batch's value */
  notes?: string;
  extra?: string;
  duration?: number | "auto";
  /** the clip's own outfit / background (R8, 2026-09-26) — a SNAPSHOT like the batch's: absent =
   *  the batch's, null = none (the clip keeps its own clothes / background), a picture = that
   *  wardrobe item's; `outfitId` / `backgroundId` = the wardrobe ids (null = none) for Reuse */
  outfit?: WanFile | null;
  background?: WanFile | null;
  outfitId?: string | null;
  backgroundId?: string | null;
  /** the clip's own Misc (per-clip Misc, 2026-09-30) — a SNAPSHOT like the batch's `props`: absent =
   *  the batch's, a list (possibly empty) = THIS clip's references INSTEAD of the batch's (readWanProps'
   *  rules). The URLs are our files: removing the wardrobe row later never changes the batch. */
  props?: WanProp[];
  /** written by Bulk's analyze-wan route (retired in U8) */
  analysis?: WanAnalyzeResult;
  analysisUsd?: number;
  analyzedAt?: string;
  /** the analysis cost rode on a generations row already (generate-wan bills it once) */
  analysisBilled?: boolean;
  /** the merged job (after analysis: clip {url, name, seconds} + the snapshot) generate-wan submits */
  job?: WanJob;
  /** generate-wan's submit claim (2026-09-26): an ISO time while one request is submitting this
   *  clip; dropped by the link / the failure write; older than the route's maxDuration = stale */
  submitClaim?: string;
};

export const BULK_WAN_MIGRATION = "run supabase/phase-ac-bulk-wan.sql";
/** bulk_items.params missing: Postgres 42703 (a read) / PostgREST PGRST204 (a write). */
export const isMissingColumn = (code: string | null | undefined): boolean => code === "42703" || code === "PGRST204";

/** The notes for Gemini / the extra instruction: readWanJob's limit. */
export const WAN_TEXT_MAX = 10_000;
export const WAN_LENGTH_ERROR = "The length must be auto or a whole number of seconds from 2 to 30.";

/** A Wan length as a batch or a clip gives it: "auto", or a whole number of seconds from 2 to 30
 *  → that value; anything else → null. */
export function readWanLength(v: unknown): number | "auto" | null {
  if (v === "auto") return "auto";
  return typeof v === "number" && Number.isInteger(v) && v >= 2 && v <= 30 ? v : null;
}

/** The job a clip item makes before any analysis (§8.3): the clip, the batch's character
 *  snapshot, background and labelled references, the clip's own notes / extra instruction when
 *  it has them (else the batch's), and describe. The clip's own outfit / background (R8) replace
 *  the batch's: a picture = that one, null = none, absent = the batch snapshot's. The clip's own
 *  Misc (`props`, 2026-09-30) replaces the batch's the same way: a list (possibly empty) = those
 *  references, absent = the batch's — the tokens after the background renumber per clip. */
export function wanItemJob(
  item: { source_url: string; params?: WanItemParams | null },
  batch: Pick<WanBatchParams, "character" | "background" | "notes" | "extra" | "describe"> & { props?: WanProp[] | null },
): WanJob {
  const p = item.params ?? {};
  const character = { ...batch.character };
  if (p.outfit === null) delete character.outfit;
  else if (p.outfit) character.outfit = { ...p.outfit };
  const background = p.background === undefined ? batch.background : p.background;
  const job: WanJob = {
    clip: p.name ? { url: item.source_url, name: p.name } : { url: item.source_url },
    characters: [character],
    goal: p.notes ?? batch.notes,
    user: p.extra ?? batch.extra,
    describe: batch.describe,
  };
  if (background) job.background = background;
  const props = Array.isArray(p.props) ? p.props : batch.props;
  if (props?.length) job.props = props.map((x) => ({ ...x }));
  return job;
}

// ── a clip's own outfit / background (R8) and Misc (2026-09-30): the body's clips[i].overrides ──
/** One clip's look as the body gives it: absent = the batch's, null = none, a wardrobe id; `props`
 *  absent = the batch's Misc, a list (possibly empty) = the clip's own references instead. */
export type WanClipLook = { outfitId?: string | null; backgroundId?: string | null; props?: WanProp[] };
const LOOK_KIND: Record<"outfitId" | "backgroundId", Exclude<WardrobeKind, "misc">> = { outfitId: "outfit", backgroundId: "background" };
const LOOK_WORD: Record<Exclude<WardrobeKind, "misc">, string> = { outfit: "That outfit", background: "That background" };

/** `clips[i].overrides` of a Wan batch's create → each clip's look, or the 400 message. An absent /
 *  null `overrides` = none; `outfitId` / `backgroundId` absent = the batch's, null = none, else a
 *  string (checked against the wardrobe by resolveClipLooks); `props` absent = the batch's Misc, a
 *  list = the clip's own (readWanProps: ≤ MAX_PROPS, our files, a label of 1–120 characters on one
 *  line with no @ — its words prefixed with the clip), anything else — null too — → 400 "<clip>: the
 *  references must be a list of pictures (an empty list = none)." Pure. */
export function readClipLooks(
  clips: readonly Record<string, unknown>[],
  label: (i: number) => string,
): { ok: true; looks: WanClipLook[] } | { ok: false; error: string } {
  const looks: WanClipLook[] = [];
  for (const [i, c] of clips.entries()) {
    const o = c.overrides;
    if (o === undefined || o === null) {
      looks.push({});
      continue;
    }
    if (typeof o !== "object" || Array.isArray(o)) return { ok: false, error: `${label(i)}: the overrides must be an object.` };
    const look: WanClipLook = {};
    for (const k of ["outfitId", "backgroundId"] as const) {
      const v = (o as Record<string, unknown>)[k];
      if (v === undefined) continue;
      if (v !== null && (typeof v !== "string" || !v)) {
        return { ok: false, error: `${label(i)}: ${LOOK_WORD[LOOK_KIND[k]].toLowerCase()} must be a wardrobe id or null.` };
      }
      look[k] = v as string | null;
    }
    const props = (o as Record<string, unknown>).props;
    if (props !== undefined) {
      if (!Array.isArray(props)) return { ok: false, error: `${label(i)}: the references must be a list of pictures (an empty list = none).` };
      const read = readWanProps(props);
      if (!read.ok) return { ok: false, error: `${label(i)}: ${read.error.charAt(0).toLowerCase()}${read.error.slice(1)}` };
      look.props = read.props;
    }
    looks.push(look);
  }
  return { ok: true, looks };
}

/** The wardrobe ids the looks name (for ONE read of the user's items). */
export const clipLookIds = (looks: readonly WanClipLook[]): string[] => [
  ...new Set(looks.flatMap((l) => [l.outfitId, l.backgroundId]).filter((x): x is string => typeof x === "string")),
];

/** The looks → each item's params snapshot, against the user's items of that read (`items` = the
 *  user's own only): an id that is not the user's item of that kind → 400 "That outfit is not in
 *  your wardrobe." / "That background is not in your wardrobe." (prefixed with the clip). A clip's
 *  own Misc goes into the snapshot as read (`props`; no wardrobe check — like the batch's, the
 *  pictures are our files, and a Misc row removed later leaves them working). Pure. */
type ClipLookParams = Pick<WanItemParams, "outfit" | "background" | "outfitId" | "backgroundId" | "props">;
export function resolveClipLooks(
  looks: readonly WanClipLook[],
  items: readonly WardrobeItem[],
  label: (i: number) => string,
): { ok: true; params: ClipLookParams[] } | { ok: false; error: string } {
  const byId = new Map(items.map((it) => [it.id.toLowerCase(), it]));
  const out: ClipLookParams[] = [];
  for (const [i, look] of looks.entries()) {
    const p: ClipLookParams = {};
    for (const k of ["outfitId", "backgroundId"] as const) {
      const v = look[k];
      if (v === undefined) continue;
      const kind = LOOK_KIND[k];
      const pic = kind === "outfit" ? "outfit" : "background";
      if (v === null) {
        p[pic] = null;
        p[k] = null;
        continue;
      }
      const it = byId.get(v.toLowerCase());
      if (!it || it.kind !== kind) return { ok: false, error: `${label(i)}: ${LOOK_WORD[kind]} is not in your wardrobe.` };
      p[pic] = wardrobePic(it);
      p[k] = it.id;
    }
    if (look.props) p.props = look.props.map((x) => ({ ...x }));
    out.push(p);
  }
  return { ok: true, params: out };
}
