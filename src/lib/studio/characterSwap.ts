// Character swap in the Image Studio (CSW1, 2026-12-01 — the designer's handoff "Character swap as a model, in the old
// Studio", sections 3, 4, 9, 10): the engine's id, its prices, its settings, the run it sends, her three pictures, and
// a try read back as its four steps (To reproduce · Depth map · Neon's paragraph · Swap). Pure: no React, no network —
// the Studio's components, the route and scripts/character-swap-golden.mts read it.
//
// One press = one run of the system workflow "Character swap" (src/lib/characterSwap/definition.ts) through
// POST /api/studio/swap, stamped params.studio (the Studio's StudioStamp + `swap`) so it is a try of the Image Studio, in
// History, and opens again. A try is one take of a run: a press with 2 or 4 tries is one run whose swap step runs once
// per try (Neon and the depth map once), shown as 2 or 4 tries.
// A changed step is a draft on its try (SwapEdit); "Swap again" is a new run given what it reuses (the depth map, Neon's
// paragraph or the whole prompt): the steps it is given are skipped, so nothing already paid runs twice.
// CSW6 (2026-12-01): the bar's "Match" (Body = the owner's template B, the default; Pose = template A) is one of the
// engine's settings (kept in the draft, stamped, restored by Use again, sent as the run's `match`); a Body match try
// has a fifth step, "Room only" (SAM 3's mask + the room-only depth map), and Neon's row names the match and, when she
// has no look of her own, that Aria's was used.
// MS1 (2026-12-02, the owner: "it shouldn't be a toggle, it should be selectable, like, I want both of these or not"):
// Match is a SET — Body, Pose or both (never none). A press makes one run per picture per match (each with Tries takes),
// so both with Tries 2 = 2 Body + 2 Pose pictures. A run still has ONE match (its input, its stamp); the bar's set lives
// in the draft as `matches` ("body,pose").
// PC1 (2026-12-14, the owner: "that engine should basically be 'motion control' for images which should just be 'pose
// control'"; "we will have these 3 modes"): the engine is named Pose control; its Control is Depth map · Skeleton ·
// Previs (Room only stays readable for its old tries); Gemini 3.8 Flash writes the prompt, told the bar's Note; an outfit
// from her Library goes to Seedream after her body picture.

import { makerNameOf, makerUsd, type Maker } from "@/lib/describeGenerate/generators";
import { estKrea2Usd } from "@/lib/krea2/constants";
import { QWEN21_DEFAULT_STEPS, QWEN21_NAME, QWEN21_WRITER_NAME, QWEN21_WRITER_USD } from "@/lib/qwen21/constants";
import { estSwapUsd } from "@/lib/pricing";
import { KREA2_READER_DEFAULT, KREA2_READER_USD } from "@/lib/krea2/template";
import { pickAsset, type CharacterWithAssets } from "@/lib/characters";
import { POSE_WRITER, SWAP_MODEL, SWAP_NEON } from "@/lib/characterSwap/definition";
import { herBustBody } from "@/lib/characterSwap/herBody";
import { lookOf, type StoredLook } from "@/lib/characterSwap/look";
import { MATCHES, MATCH_DEFAULT, MATCH_WORDS, PC_NOTE_MAX, USER_MESSAGE, VIDEO_MATCHES, neonFields, neonSystem, pcNoteOf, pcPromptFor, readMatch, type SwapMatch } from "@/lib/characterSwap/templates";
import { PICTURE_READER_NAME, PICTURE_READER_USD, pictureReaderOf, readerNameOf } from "@/lib/llm-models";
import { outfitWordsOf } from "@/lib/happywan/model";
import { imageClassOf } from "@/lib/models/sizeClass";
import { nearestShape, ratioOf, shapeOf, usedPictures, type StudioDraft, type StudioPic, type StudioStamp, type StudioValue } from "@/lib/studio/play";
import type { RunView, StepView, WorkflowDefinition } from "@/lib/workflows/types";
import { fieldWords, settingValueOf, type SentView } from "@/lib/studio/sentView";
import { normalizeTags } from "@/lib/studio/tags";
import { joinLines, type PriceLine } from "@/lib/studio/priceLines";

/** the engine's id in the Studio's draft and stamps (no model of the catalog has a "custom:" id) */
export const CHARACTER_SWAP = "custom:character-swap";
/** PC1 (2026-12-14, the owner: "that engine should basically be 'motion control' for images which should just be 'pose
 *  control'"): the picture engine's name; its id, workflow slug and runs stay Character swap's */
export const SWAP_NAME = "Pose control";
// CB2 (2026-12-01, the owner: "It was supposed to be Nanobanana 2.0 dev with my specific prompts"): the Carousel engine is
// the Nano Banana carousel (builtin:carousel — one picture of her → her positions; lib/studio/carouselEngine.ts), NOT a
// Character swap: isCharacterSwap is Character swap's id alone again. CB1's runs (model "custom:carousel" WITH a
// params.studio.swap stamp — one swap per slide) still read as Character swap tries: the stamp's swap part decides
// (useStudioRuns.tryOfRun), never the id.
export const CAROUSEL_ENGINE = "custom:carousel";
export const CAROUSEL_NAME = "Carousel";
export const isCarouselEngine = (id: string | null | undefined): boolean => id === CAROUSEL_ENGINE;
/** the picture Character swap (its recipe, its route) */
export const isCharacterSwap = (id: string | null | undefined): boolean => id === CHARACTER_SWAP;

// ── prices (README 10: one Neon call ≈ $0.05, Depth Anything V2 $0.002, Seedream 5.5 Edit as sent $0.054 — the
// carousel test of 2026-11-30 paid $0.0626, $0.002 and $0.0536; SAM 3 $0.0055 a picture, the catalog's list price, as
// room-batch15 paid; the room-only map is made on the worker, free). Neon is paid by the word: a sum with it is "≈". ──
// PC1: the Previs map is one Seedream 5.5 Edit call with the picture alone (Atlas quoted $0.043 at 2K with one picture,
// 12-14: the 2K tier + one picture); the Skeleton map is SAM 3's mask + DWPose on the worker (free).
// PC1: Pose control's writer is Gemini 3.8 Flash (≈ $0.009 a picture, PICTURE_READERS); `neon` stays the picture
// reader's (the tools, the video swap)
export const SWAP_PRICES = { neon: PICTURE_READER_USD, writer: pictureReaderOf(POSE_WRITER).usd, depth: 0.002, sam: 0.0055, swap: 0.054, previs: 0.028 } as const;
/** PC1: the writer's name, as the Inputs popup says it */
export const POSE_WRITER_NAME = pictureReaderOf(POSE_WRITER).name;
/** PC1: what the Control's map costs once per run — Depth map: Depth Anything V2; Room only and (PC4) Blurred depth map +
 *  skeleton: + SAM 3; Previs: one Seedream call (PC4: at 1K). Pure. */
export const mapUsd = (match: SwapMatch, share = 1): number =>
  match === "previs" ? SWAP_PRICES.previs * share : SWAP_PRICES.depth + (match === "body" || match === "skeleton" ? SWAP_PRICES.sam : 0);
/** one run: the writer and the Control's map once, the swap per try. Pure. */
export const swapPressUsd = (tries: number, match: SwapMatch = MATCH_DEFAULT): number =>
  SWAP_PRICES.writer + mapUsd(match) + Math.max(1, tries) * SWAP_PRICES.swap;
/** MS1: one picture's press = one run per match picked, summed. Pure. */
export const swapMatchesUsd = (tries: number, matches: readonly SwapMatch[]): number => matches.reduce((sum, m) => sum + swapPressUsd(tries, m), 0);
/** "$0.054" · "$0.002" · "$0.11" · "$1.60": cents from a dime up, a tenth of a cent below it (the handoff's figures);
 *  under a cent, to the hundredth of a cent ("$0.0055", SAM 3). Pure. */
export function usd(v: number): string {
  if (v >= 0.1) return `$${v.toFixed(2)}`;
  if (v > 0 && v < 0.01) return `$${v.toFixed(4).replace(/0+$/, "")}`;
  return `$${v.toFixed(3).replace(/0$/, "")}`;
}

// ── the settings: Quality 1K · 2K · 4K, Shape The picture's · 9:16 · 3:4 · 1:1 (README 4; kept in the draft's
// settings under the engine's id, as a model's are) ──
export const SWAP_QUALITIES = ["1K", "2K", "4K"] as const;
export type SwapQuality = (typeof SWAP_QUALITIES)[number];
export const SWAP_SHAPES = [
  { value: "picture", label: "The picture's" },
  { value: "9:16", label: "9:16" },
  { value: "3:4", label: "3:4" },
  { value: "1:1", label: "1:1" },
] as const;
export type SwapShape = (typeof SWAP_SHAPES)[number]["value"];
/** the bar's settings: `matches` holds ONE match since CS2 (MS1's set; no Both). CS3: `params` = Seedream 5.5 Edit's own
 *  rows as set by hand (its Atlas schema: size, output format, background …; kept as "p.<name>"); `quality` / `shape`
 *  are the old Quality · Shape rows, read only to size a draft or try from before (swapLegacySize) */
export type SwapSettings = {
  quality: SwapQuality; shape: SwapShape; matches: SwapMatch[]; stop: boolean; params: Record<string, StudioValue>;
  /** PC1: the Note to the writer ("" = none) */
  note: string;
  /** PC2 (the owner: "outfit should work underneath like describe and generate"): the outfit under each picture, by the
   *  picture's url (none = her clothes come from that picture) — Describe & generate's clothing per picture */
  outfits: Record<string, SwapOutfit>;
  /** PC3 (the owner: "each note goes for a specific image, even in the bulk"): a picture's own Note in bulk, by the
   *  picture's url — its row's box (its thumbnail on the left). A picture without one follows `note` (the one box), so
   *  a picture added keeps the note typed so far; "" = no note for that picture. */
  notes: Record<string, string>;
  /** PM1 (2026-12-14, the owner: "make the pose control be able to take more models … GPT, Nano, Grok … a selection of
   *  models, the favorites"): the picture model that makes her ("" = Seedream 5.5 Edit, the default) — any model that
   *  takes reference pictures, picked in the Studio's Engine picker (Describe & generate's "Generate with"); absent = "" */
  maker?: string;
  /** PL1 (2026-12-14, the owner on the 2K / 1.5K / 1K test: "should be choosable like picture should also abide by 1.5k
   *  or 1k"): the size Like picture 1 takes on Seedream 5.5 Edit, in each picture's own shape (absent = "2K") */
  likeSize?: SwapLikeSize;
};
/** PL1: Like picture 1's sizes on Seedream 5.5 Edit (its presets, largest first; 2K the default). PL2 (the owner: "why
 *  does picture not have 4k then?"): 4K too */
export const SWAP_LIKE_SIZES = ["4K", "2K", "1.5K", "1K"] as const;
export type SwapLikeSize = (typeof SWAP_LIKE_SIZES)[number];
/** PL1: a Like picture 1 size as kept (anything else = "2K"). Pure. */
export const swapLikeSizeOf = (v: unknown): SwapLikeSize => SWAP_LIKE_SIZES.find((x) => x === v) ?? "2K";
/** PC1: the outfit picked — its picture and its Library label ("<words> · …") */
export type SwapOutfit = { url: string; label: string };
/** one run's settings: its one match (what a run is sent and stamped with); CS3 `params` = the bar's hand-set Seedream
 *  rows (stamped, so Use again puts them back; "Like picture 1" stays so) */
export type SwapRunSettings = { quality: SwapQuality; shape: SwapShape; match: SwapMatch; params?: Record<string, StudioValue>; note?: string; outfit?: SwapOutfit | null; likeSize?: SwapLikeSize };
export const SWAP_DEFAULTS: SwapSettings = { quality: "2K", shape: "picture", matches: [MATCH_DEFAULT], stop: false, params: {}, note: "", outfits: {}, notes: {}, maker: "", likeSize: "2K" };
/** PM1: a picked model's id as kept ("" = the default, Seedream 5.5 Edit). Pure. */
export const swapMakerOf = (v: unknown): string => (typeof v === "string" && v !== SWAP_MODEL && /^[\w.-]+\/[\w./-]+$/.test(v) && v.length <= 160 ? v : "");
/** PM1: the model a run was made with, as the run carries it (none = Seedream 5.5 Edit) */
export type SwapMaker = { id: string; name: string; spec: string };
/** PC1: the Note's longest length (Motion control's Notes') */
export const SWAP_NOTE_MAX = PC_NOTE_MAX;
/** CS3: Seedream's fields the engine fills itself (never a row of the bar's Settings, never a hand-set param) */
export const SWAP_OWN_FIELDS: readonly string[] = ["model", "prompt", "reference_images", "images", "enable_sync_mode", "enable_base64_output"];
/** DS1: what the run adds to a model call that is not the model's (lib/studio/runSteps RUN_FIELDS): never a setting */
const SWAP_RUN_FIELDS: readonly string[] = ["characterId", "note", "budget"];
/** CS3: Seedream's rows as the run sends them beside its size (`params`): plain values of fields not the engine's. Pure. */
export function swapParamsOf(sent: Readonly<Record<string, unknown>>, withSize = false): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(sent)) {
    if ((k === "size" && !withSize) || SWAP_RUN_FIELDS.includes(k) || SWAP_OWN_FIELDS.includes(k)) continue;
    // DS1: a file is never a setting (another picture model's one-picture field: `image`, `image_url` …)
    if (typeof v === "string" && /^https?:\/\//.test(v.trim())) continue;
    if (typeof v === "string" ? v.trim() !== "" : typeof v === "number" ? Number.isFinite(v) : typeof v === "boolean") out[k] = v as StudioValue;
  }
  return out;
}
/** SS1: "Stop before the swap" — the run pauses once the swap prompt is written (the Swap step's pictures and prompt to
 *  check and change), and goes on from there */
export const SWAP_STOP_AFTER = "swapPrompt";
/** the video swap's Match row: Body · Pose (PC1's Skeleton and Previs are the picture engine's alone) */
export const SWAP_MATCHES = VIDEO_MATCHES.map((m) => ({ value: m, label: MATCH_WORDS[m].seg, hint: MATCH_WORDS[m].hint }));

/** CS2 (2026-12-13, the owner: "Instead of match body pose, do … the same thing we did with motion control where we show
 *  the preview of how it looks"): the bar's Control — one pick in the Studio's dropdown, each option's picture beside its
 *  map (public/previews/character-swap/: one reel frame, its depth map and its room-only map, from a Body match run of
 *  12-11). It is Match underneath: Depth map = Pose, Room only = Body; the draft, the press, the stamp and the run are
 *  unchanged. The owner, 12-13: "just do either not both option" — no Both: one Control, so one match per press (MS1's
 *  set is now always one; a draft kept with both opens on Depth map, the default). */
/** PC1 (2026-12-14, the owner: "make the character swap be like motion control ... more options like skeleton, previs";
 *  "we will have these 3 modes"): Depth map · Skeleton (SAM 3 + DWPose: her place dark, her skeleton in it, the room as
 *  it is — Motion control's driver on one picture) · Previs (Seedream 5.5 Edit: the picture as grey clay, true to it,
 *  her face's identity stripped). Room only is no longer offered (its old tries still read as "Room only"). Each
 *  preview shows the owner's three benchmark pictures over their maps (his 12-14 ask: "for image, you can show all of
 *  the three examples"; project files pose-control-bench/). PC4 (the owner, 12-14: "instead of skeleton we will use depthmap
 *  blurr + skeleton", "blurred depthmap just as before + skeleton"): Skeleton is now "Blurred depth map + skeleton" —
 *  the depth map with her DWPose skeleton drawn on it; PC5 ("It's supposed to be just a depth map and blurred … remove
 *  the black thing"): her body on the depth map blurred, not Room only's fill (near-black where the room is far).
 *  PC7 (the owner, 12-16: "add back the old pose control which was just depth map blurred, like exactly how it was",
 *  then "put it in the pose control like the other 3 … in the dropdown"): Room only is back as "Blurred depth map" —
 *  its map exactly as it was (match `body`: SAM 3 takes her out, her place filled from the room, roomDepth.ts), run like
 *  the other three (Pose control's opening, the outfit, the Note, the model pick). His "show only one image example not
 *  3 … on a 9:16 image like we have for motion control": every preview is one 9:16 Trending picture beside its map
 *  (560 × 498, Motion control's), the same picture for all four (project files pose-control-pc7/). */
export type SwapControl = SwapMatch;
export const SWAP_CONTROLS: readonly { value: SwapControl; label: string; preview: { image: string } }[] = [
  { value: "pose", label: "Depth map", preview: { image: "/previews/character-swap/depth.jpg" } },
  { value: "body", label: "Blurred depth map", preview: { image: "/previews/character-swap/blurred.jpg" } },
  { value: "skeleton", label: "Blurred depth map + skeleton", preview: { image: "/previews/character-swap/skeleton.jpg" } },
  { value: "previs", label: "Previs", preview: { image: "/previews/character-swap/previs.jpg" } },
];
/** a run's match by the Control's name ("Depth map", "Blurred depth map" — an old Room only try's too) — the try's
 *  tag, the strip's tile. Pure. */
export const controlNameOf = (m: SwapMatch): string => SWAP_CONTROLS.find((c) => c.value === m)?.label ?? m;
/** the Control the bar's match shows (one no longer offered = Depth map, the default). Pure. */
export const swapControlOf = (matches: readonly SwapMatch[]): SwapControl =>
  matches.length === 1 && SWAP_CONTROLS.some((c) => c.value === matches[0]) ? matches[0] : MATCH_DEFAULT;
/** the match a Control picks (an unknown pick = Depth map, the default). Pure. */
export const matchesOfControl = (c: string): SwapMatch[] => [SWAP_CONTROLS.some((x) => x.value === c) ? readMatch(c, MATCH_DEFAULT) : MATCH_DEFAULT];

/** the bar's match in a value: the draft's `matches` (MS1 kept a set, "body,pose"), else one `match` (a draft from
 *  before, a run's stamp), else Pose. Always ONE since CS2 (no Both): a set of two = the default. Pure. */
export function readMatches(matches: unknown, match?: unknown): SwapMatch[] {
  const given = typeof matches === "string" ? matches.split(",") : [];
  const set = MATCHES.filter((m) => given.includes(m));
  return set.length === 1 ? set : set.length > 1 ? [MATCH_DEFAULT] : [readMatch(match, MATCH_DEFAULT)];
}
/** the settings as the draft keeps them */
export const swapSettingsValue = (s: SwapSettings): Record<string, StudioValue> => ({
  quality: s.quality,
  shape: s.shape,
  matches: s.matches.join(","),
  stop: s.stop,
  ...(s.note ? { note: s.note } : {}),
  ...(Object.keys(s.outfits).length ? { outfits: swapOutfitsValue(s.outfits) } : {}),
  ...(Object.keys(s.notes).length ? { notes: JSON.stringify(s.notes) } : {}),
  ...(s.maker ? { maker: s.maker } : {}),
  ...(s.likeSize && s.likeSize !== "2K" ? { likeSize: s.likeSize } : {}),
  ...Object.fromEntries(Object.entries(s.params).map(([k, v]) => [`p.${k}`, v])),
});
/** PC1: the Note as kept (cut to its length; spaces kept while it is typed). Pure. */
export const swapNoteOf = (v: unknown): string => (typeof v === "string" ? v.slice(0, SWAP_NOTE_MAX) : "");
/** PC1: the outfit as kept (its url on our storage) — none = null. Pure. */
export const swapOutfitOf = (url: unknown, label: unknown): SwapOutfit | null =>
  typeof url === "string" && /^https:\/\//.test(url) ? { url, label: typeof label === "string" ? label : "" } : null;
/** PC2: the outfits as kept, one line each "picture<TAB>outfit<TAB>label" (Describe & generate's clothing; Q21o: Qwen 2.1's
 *  too). Pure. */
export const swapOutfitsValue = (o: Readonly<Record<string, SwapOutfit>>): string =>
  Object.entries(o).map(([of, c]) => `${of}\t${c.url}\t${c.label.replace(/[\t\n]/g, " ")}`).join("\n");
export function readSwapOutfits(v: unknown): Record<string, SwapOutfit> {
  const out: Record<string, SwapOutfit> = {};
  if (typeof v !== "string") return out;
  for (const line of v.split("\n")) {
    const [of, url, label] = line.split("\t");
    const o = swapOutfitOf(url, label);
    if (o && /^https?:\/\//.test(of ?? "")) out[of] = o;
  }
  return out;
}
/** PC2: the outfits kept only for the pictures still in the bar. Pure. */
export const swapOutfitsIn = (s: { outfits: Readonly<Record<string, SwapOutfit>> }, places: readonly { url: string }[]): Record<string, SwapOutfit> =>
  Object.fromEntries(places.flatMap((p) => (s.outfits[p.url] ? [[p.url, s.outfits[p.url]] as const] : [])));
/** PC3: the pictures' own Notes as kept (JSON: picture url → note; each cut to the Note's length). Pure. */
function readNotes(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof v !== "string" || !v) return out;
  let o: unknown = null;
  try { o = JSON.parse(v); } catch { return out; }
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const [of, n] of Object.entries(o as Record<string, unknown>)) if (/^https?:\/\//.test(of) && typeof n === "string") out[of] = swapNoteOf(n);
  return out;
}
/** PC3: the Note a picture's run is told — its own (bulk), else the one box's. Pure. */
export const swapNoteFor = (s: Pick<SwapSettings, "note" | "notes">, of: string | null | undefined): string =>
  of && Object.prototype.hasOwnProperty.call(s.notes, of) ? s.notes[of] : s.note;
/** PC3: a Note typed. In bulk (`of` = a picture of several) it is that picture's own; with one picture (or none) it is
 *  the one box's, and that picture follows it again. Own notes are kept only for the pictures still in the bar. Pure. */
export function swapNoteSet(s: SwapSettings, places: readonly { url: string }[], of: string | null, v: string): SwapSettings {
  const note = swapNoteOf(v);
  const kept = Object.fromEntries(places.flatMap((p) => (p.url !== of || places.length > 1) && Object.prototype.hasOwnProperty.call(s.notes, p.url) ? [[p.url, s.notes[p.url]] as const] : []));
  return of && places.length > 1 ? { ...s, notes: { ...kept, [of]: note } } : { ...s, note, notes: kept };
}

export function readSwapSettings(v: Record<string, StudioValue> | undefined): SwapSettings {
  const q = SWAP_QUALITIES.find((x) => x === v?.quality);
  const s = SWAP_SHAPES.find((x) => x.value === v?.shape)?.value;
  const params: Record<string, StudioValue> = {};
  for (const [k, x] of Object.entries(v ?? {})) if (k.startsWith("p.") && !SWAP_OWN_FIELDS.includes(k.slice(2)) && x !== "") params[k.slice(2)] = x;
  return {
    quality: q ?? SWAP_DEFAULTS.quality, shape: s ?? SWAP_DEFAULTS.shape, matches: readMatches(v?.matches, v?.match), stop: v?.stop === true, params,
    note: swapNoteOf(v?.note), outfits: readSwapOutfits(v?.outfits), notes: readNotes(v?.notes), maker: swapMakerOf(v?.maker),
    likeSize: swapLikeSizeOf(v?.likeSize),
  };
}
/** the folded Settings row: "2K · the picture's shape" · "2K · 9:16" */
export const swapSettingsLine = (s: Pick<SwapSettings, "quality" | "shape">): string => `${s.quality} · ${s.shape === "picture" ? "the picture's shape" : s.shape}`;

/** Seedream's size for the settings, from its own size options ("W*H", the model's schema): the largest option of the
 *  quality in the shape asked, or nearest the picture's shape; null = Seedream offers none (or the picture's size is
 *  not read yet). Pure. */
export function swapSize(options: readonly { value: string | number; label: string }[], s: Pick<SwapSettings, "quality" | "shape">, picture: { w: number; h: number } | null = null): string | null {
  const ofClass = options.filter((o) => {
    const sh = shapeOf(o.value);
    return sh && imageClassOf(sh.w, sh.h) === s.quality;
  });
  if (s.shape === "picture") return picture ? (nearestShape(ofClass, picture.w, picture.h)?.value.toString() ?? null) : null;
  let best: { value: string | number; area: number } | null = null;
  for (const o of ofClass) {
    const sh = shapeOf(o.value)!;
    if (ratioOf(sh.w, sh.h) !== s.shape) continue;
    if (!best || sh.w * sh.h > best.area) best = { value: o.value, area: sh.w * sh.h };
  }
  return best ? String(best.value) : null;
}
/** CS3: a draft or try from before CS3 (Quality · Shape, no hand-set size): the size its rows asked for, when a shape was
 *  picked ("the picture's shape" = none: the bar's Like picture 1). Pure. */
export function swapLegacySize(options: readonly { value: string | number; label: string }[], s: Pick<SwapSettings, "quality" | "shape" | "params">): string | null {
  if (s.params.size !== undefined || s.shape === "picture") return null;
  return swapSize(options, s);
}
/** CS3: Seedream 5.5 Edit's price tiers (Atlas readme, 2026-12-13: billed by the size's pixels — up to 2.61 MP $0.02,
 *  up to 4.63 MP $0.035 (2K), above $0.079 (max) — plus $0.008 for every picture it gets) */
export const SEEDREAM_EDIT_TIERS = { mp15: 2_610_000, mp2k: 4_630_000, low: 0.02, k2: 0.035, max: 0.079, perRef: 0.008 } as const;
/** PL1: the most pixels each Like picture 1 size takes (Seedream 5.5 Edit's presets: 1K ≈ 1.0–1.15 MP, 1.5K ≈ 2.4 MP,
 *  2K ≈ 4.2–4.5 MP, PL2 4K = its largest, ≈ 8–8.3 MP); the largest preset under it in the picture's shape is the one sent */
export const SWAP_LIKE_MP: Readonly<Record<SwapLikeSize, number>> = { "4K": Infinity, "2K": SEEDREAM_EDIT_TIERS.mp2k, "1.5K": SEEDREAM_EDIT_TIERS.mp15, "1K": 1_500_000 };
/** PL2 (the owner, on Pose control's 3:4 Size row of 4K · 2K · 1K: "doesnt show 1.5k"): a Seedream 5.5 Edit size by its
 *  own tier — "4K" · "2K" · "1.5K" · "1K" (the Studio's rows name 1344×1792 "2K" and hide it, SZ1b); not a size = "". Pure. */
export function seedreamSizeName(v: unknown): string {
  const sh = shapeOf(v);
  if (!sh) return "";
  const px = sh.w * sh.h;
  return SWAP_LIKE_SIZES.slice().reverse().find((k) => px <= SWAP_LIKE_MP[k]) ?? "4K";
}
/** PL2: the folded line with a size picked by hand that the Studio's rows do not name (a 1.5K one reads only its
 *  ratio there: "3:4 · png" → "1.5K · 3:4 · png"); a line that names it already, or no size = as it is. Pure. */
export function swapHandLine(line: string, size: unknown): string {
  const sh = shapeOf(size);
  const name = seedreamSizeName(size);
  if (!sh || !name) return line;
  const ratio = ratioOf(sh.w, sh.h);
  return line === ratio || line.startsWith(`${ratio} · `) ? `${name} · ${line}` : line;
}
/** CS3: Like picture 1 stays at Seedream's 2K tier, as Character swap's default always was (a shape picked by hand offers
 *  every size): the sizes it picks among. PL1: or at the 1.5K or 1K tier picked — from the model's own sizes, so the
 *  Studio's one-size-per-class rule (SZ1b, which hides 1.5K) does not apply here. Pure. */
export const swapLikeFrom = <O extends { value: string | number }>(opts: readonly O[], size: SwapLikeSize = "2K"): O[] => {
  const kept = opts.filter((o) => {
    const sh = shapeOf(o.value);
    return !!sh && sh.w * sh.h <= SWAP_LIKE_MP[size];
  });
  return kept.length ? kept : [...opts];
};
/** PL1: swapLikeFrom at one size, as the Shape row takes it. Pure. */
export const swapLikeFromOf = (size: SwapLikeSize) => <O extends { value: string | number }>(opts: readonly O[]): O[] => swapLikeFrom(opts, size);
/** PL1: the folded Settings line with Like picture 1's size ("Picture 1" → "Picture 1 · 1.5K"); none = as it is. Pure. */
export const swapLikeLine = (line: string, size: SwapLikeSize | null): string => (size ? line.replace(/(^|· )Picture 1(?= ·|$)/, `$1Picture 1 · ${size}`) : line);
/** CS3: one Seedream picture at that size with that many pictures sent ("W*H"; unknown = the 2K tier). PB1: the tiers are
 *  Atlas's LIST prices; `share` = the part of the list the account pays (its quote's discount: 0.7 on the team key,
 *  12-16 — every tier and picture quoted at list × 0.7). Pure. */
export function seedreamEditUsd(size: string | null, refs = 4, share = 1): number {
  const sh = size ? shapeOf(size) : null;
  const px = sh ? sh.w * sh.h : SEEDREAM_EDIT_TIERS.mp2k;
  const t = SEEDREAM_EDIT_TIERS;
  return Math.round(((px <= t.mp15 ? t.low : px <= t.mp2k ? t.k2 : t.max) + refs * t.perRef) * share * 10000) / 10000;
}
/** PM1: one picture of the picked model at that size (Seedream 5.5 Edit or none: seedreamEditUsd); another model ≈ its
 *  price at the quality its size or resolution says (makerUsd: Describe & generate's table, else its catalog's lowest
 *  row). Pure. */
export function swapTakeUsd(maker: Maker | null, size: string | null, refs = 4, params: Readonly<Record<string, unknown>> = {}, share = 1): number {
  if (!maker || maker.id === SWAP_MODEL) return seedreamEditUsd(size, refs, share);
  // a "W*H" size says its quality; an aspect ratio ("3:4") does not: the resolution row does
  const sh = size && /^\d+\s*[*x×]\s*\d+$/.test(size.trim()) ? shapeOf(size) : null;
  const res = [params.resolution, maker.resField ? params[maker.resField] : null].find((v) => typeof v === "string" && /^[124]k$/i.test(v)) as string | undefined;
  return makerUsd(maker, res ? res.toUpperCase() : sh ? imageClassOf(sh.w, sh.h) : "2K");
}
/** CS3: a press's price, each picture at its own size: one run per picture (DeepSeek, the depth map, SAM 3 for Room
 *  only), its tries at Seedream's price for that size; PM1: at the picked model's (`take`). Pure. */
export function swapSizedUsd(sizes: readonly (string | null)[], tries: number, match: SwapMatch, refs = 4, take: (size: string | null) => number = (size) => seedreamEditUsd(size, refs)): number {
  return sizes.reduce((sum, size) => sum + SWAP_PRICES.writer + mapUsd(match) + Math.max(1, tries) * take(size), 0);
}
/** PB1: a Pose control press step by step (Generate's hover; the price = their total) — per picture: the Control's map
 *  (Depth Anything V2; + SAM 3's mask for the blurred maps; or one Seedream call at 1K for the Previs, at the account's
 *  `share`), the writer's prompt, then the picture per try at the picked model's price for that picture's size; a bulk
 *  press joins each step into one line with its count. Pure. */
export function swapPriceLines(o: {
  places: readonly { size: string | null; refs: number }[]; tries: number; match: SwapMatch; makerName: string;
  take: (size: string | null, refs: number) => number; sizeName?: (size: string | null) => string; share?: number;
}): PriceLine[] {
  const share = o.share ?? 1;
  const n = Math.max(1, o.tries);
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  const one = (size: string | null, refs: number): PriceLine[] => [
    ...(o.match === "previs"
      ? [{ name: "Previs", model: "Seedream 5.5 Edit · 1K", usd: r4(SWAP_PRICES.previs * share), payer: "atlas" as const }]
      : [
        { name: "Depth map", model: "Depth Anything V2", usd: SWAP_PRICES.depth, payer: "atlas" as const },
        ...(o.match === "body" || o.match === "skeleton" ? [{ name: "Her outline", model: "SAM 3", usd: SWAP_PRICES.sam, payer: "atlas" as const }] : []),
      ]),
    { name: "Prompt", model: POSE_WRITER_NAME, usd: SWAP_PRICES.writer, approx: true, payer: "openrouter" },
    { name: "Picture", model: [o.makerName, o.sizeName?.(size) ?? ""].filter(Boolean).join(" · "), usd: r4(n * o.take(size, refs)), times: n, payer: "atlas" },
  ];
  return joinLines((o.places.length ? o.places : [{ size: null, refs: 4 }]).flatMap((p) => one(p.size, p.refs)));
}
/** CS3: the settings with one of Seedream's rows set by hand (empty = back to its start). Pure. */
export function swapWithParam(s: SwapSettings, name: string, v: unknown): SwapSettings {
  const params = { ...s.params };
  if (v === null || v === undefined || v === "" || Array.isArray(v) || typeof v === "object") delete params[name];
  else params[name] = v as StudioValue;
  return { ...s, params };
}
/** PM1: the settings with another model picked — its hand-set rows were the old model's, so they go (the new model's
 *  rows start as the Studio starts them). Pure. */
export function swapWithMaker(s: SwapSettings, id: string): SwapSettings {
  const maker = swapMakerOf(id);
  return maker === (s.maker ?? "") ? s : { ...s, maker, params: {} };
}
/** CS3 · the Inputs popup (EP2): what Seedream 5.5 Edit gets from this Generate — the Control's map made from the picture
 *  during the run, her pictures in Seedream's order, the prompt as the template writes it with DeepSeek's words to come,
 *  Seedream's settings as sent. Pure. */
export const SWAP_PHOTO_TOKEN = "{the photo}";
/** Seedream's settings as rows ("Output format · png"), its own fields left out — the Inputs popup's and a try's last
 *  step's. Pure. */
export function swapSettingRows(sent: Readonly<Record<string, unknown>>, fields?: readonly { name: string; label?: string }[]): { label: string; value: string }[] {
  const label = (k: string) => fields?.find((f) => f.name === k)?.label?.trim() || fieldWords(k);
  return Object.entries(sent).flatMap(([k, v]) => (SWAP_OWN_FIELDS.includes(k) || SWAP_RUN_FIELDS.includes(k) || !settingValueOf(k, v) ? [] : [{ label: label(k), value: settingValueOf(k, v) }]));
}

/** PC1: the Control's map by name — what Seedream's image 1 is ("The depth map", "The skeleton" …). Pure. */
export const mapLabelOf = (m: SwapMatch): string =>
  m === "body" ? "The blurred depth map" : m === "skeleton" ? "The skeleton" : m === "previs" ? "The previs" : "The depth map";
/** what went to Seedream, by place: the map, her face, bust and body (the Inputs popup's img1–img4); PC1: then her outfit */
export const swapSentLabels = (m: SwapMatch, outfit = false): string[] => [mapLabelOf(m), "Her face", "Her bust", "Her body", ...(outfit ? ["Her outfit"] : [])];
/** PC1: how the Control's map is made, in the Inputs popup. Pure. */
const MAP_SAYS: Readonly<Record<SwapMatch, string>> = {
  body: "Depth Anything V2 makes the depth map, SAM 3 finds the woman and her place on it is filled from the room around her (blurred out), so Seedream gets the room's shapes and her own body",
  pose: "Depth Anything V2 makes the picture's depth map: her pose and framing follow it exactly",
  skeleton: "Depth Anything V2 makes the depth map, SAM 3 finds the woman and her body on it is blurred, then her DWPose skeleton (body, face, hands) is drawn on it",
  previs: "Seedream 5.5 Edit turns the picture into grey clay, true to it, with no face identity: her pose, framing and the room follow it",
};

/** CS4 (2026-12-13, the owner: "the most important thing is the last generation, the model that is actually used … a
 *  clear view of what's been inputted to that model … click a button from there and it will take us to that model,
 *  like, standalone model with those inputs"): a Character swap try's Seedream call as the plain model's draft over
 *  `base` — Seedream 5.5 Edit, the full prompt, the four pictures it got in order, its settings. Nothing runs. null =
 *  the call is not known yet (no prompt or no picture). Pure.
 *  DS1 (12-13, the owner: "yes same view" for Describe & generate): its generation model the same way — whichever model
 *  it was (`makerId`), her references as sent (`sentNames`). The prompt goes in with the composer's tags (normalizeTags:
 *  "Image 2" → @img2), which the Studio writes back the model's way when it sends (toModelPrompt: Seedream "Image 2"). */
export type SwapOpenFrom = Pick<SwapTryView, "prompt" | "sent" | "sentNames" | "makerSettings" | "makerId" | "kind" | "maker">;
export function swapModelDraftOf(t: SwapOpenFrom, base: StudioDraft): StudioDraft | null {
  const from = t.kind === "describe" ? "Describe & generate" : SWAP_NAME;
  const pictures: StudioPic[] = t.sent.flatMap((url, i) => (url ? [{ url, kind: "image" as const, label: t.sentNames[i] || `Picture ${i + 1}`, from }] : []));
  if (!t.prompt.trim() || !pictures.length || !t.makerId) return null;
  return { ...base, model: t.makerId, prompt: normalizeTags(t.prompt), pictures, sounds: [], settings: { ...base.settings, [t.makerId]: { ...t.makerSettings } }, template: null };
}

export function swapSentView(o: {
  place: string | null;
  her: HerThree;
  match: SwapMatch;
  look: StoredLook | null;
  /** PC1: the outfit from her Library, the Note to the writer */
  outfit?: SwapOutfit | null;
  note?: string;
  /** Seedream's settings as the bar sends them for the first picture (sentSettings) */
  sent: Readonly<Record<string, unknown>>;
  fields?: readonly { name: string; label?: string }[];
  /** BK1: pictures in the place (one run each) */
  count: number;
  /** PM1: the picked model's name (none = Seedream 5.5 Edit) */
  modelName?: string;
  /** NG1: her body picture has the white circle (hasCircle); absent = true */
  circle?: boolean;
}): SentView {
  const ctl = SWAP_CONTROLS.find((c) => c.value === o.match) ?? SWAP_CONTROLS[0];
  const made = `${mapLabelOf(o.match)}, made from this picture during the run`;
  const her = [o.her.face, o.her.bust, o.her.body].filter((u): u is string => !!u);
  const refs: SentView["refs"] = [
    ...(o.place ? [{ tag: "img1", url: o.place, kind: "image" as const, made }] : []),
    ...her.map((url, i) => ({ tag: `img${i + 2}`, url, kind: "image" as const })),
    ...(o.outfit ? [{ tag: `img${her.length + 2}`, url: o.outfit.url, kind: "image" as const }] : []),
  ];
  const settings = swapSettingRows(o.sent, o.fields);
  const outfit = o.outfit ? { words: outfitWordsOf(o.outfit.label), n: her.length + 2 } : null;
  const note = pcNoteOf(o.note);
  return {
    model: o.modelName || "Seedream 5.5 Edit",
    control: {
      label: ctl.label,
      says: MAP_SAYS[o.match],
      preview: ctl.preview ?? null,
    },
    refs,
    prompt: pcPromptFor(o.match, lookOf(o.look), SWAP_PHOTO_TOKEN, outfit, o.circle !== false),
    later: [{ token: SWAP_PHOTO_TOKEN, says: `${POSE_WRITER_NAME} reads the picture${o.match === "body" ? ", her bust and her body" : ""}${o.outfit ? ", her outfit (it writes the outfit, not the picture's clothes)" : ""}${note ? " and your note" : ""} and writes her pose, action, expression, clothes and the scene here during the run` }],
    settings,
    notes: o.count > 1 ? [`${o.count} pictures: one run each, the same references and settings`] : [],
  };
}

/** which qualities Seedream offers at all (a quality with no size is not offered). Pure. */
export const swapQualitiesOf = (options: readonly { value: string | number }[]): SwapQuality[] =>
  SWAP_QUALITIES.filter((q) => options.some((o) => {
    const sh = shapeOf(o.value);
    return sh && imageClassOf(sh.w, sh.h) === q;
  }));

// ── her three pictures: face, bust, body — her face ★ for Seedream, then (NG1, 2026-12-15: no default shows her grey
// bikini pair) her bust-up 06 and (KU1) her knee-up 07, else her body front 08, as every engine starts them
// (lib/characterSwap/herBody) ──
export type HerThree = { face: string | null; bust: string | null; body: string | null };
export function herThree(c: Pick<CharacterWithAssets, "assets"> | null): HerThree {
  if (!c) return { face: null, bust: null, body: null };
  const face = pickAsset(c as CharacterWithAssets, "face", { model: SWAP_MODEL })?.asset.url ?? null;
  return { face, ...herBustBody(c) };
}
export const HER_LABELS: Readonly<Record<keyof HerThree, { alt: string; name: string }>> = {
  face: { alt: "Her face", name: "Face" },
  bust: { alt: "Her bust", name: "Bust" },
  body: { alt: "Her body", name: "Body" },
};
/** why Generate is off (null = it can go): the picture, her, her pictures */
export function swapBlocked(place: StudioPic | null, characterId: string | null, her: HerThree, name: string | null): string | null {
  if (!place) return "Add the picture to reproduce";
  if (!characterId) return "Pick her";
  const miss = (["face", "bust", "body"] as const).filter((k) => !her[k]);
  if (miss.length) return herMissing(miss);
  return null;
}
/** CSW8: one of her three missing (she has none, or the bar took it out) — its place in the bar picks one */
export const herMissing = (miss: readonly (keyof HerThree)[]): string => `Add her ${miss.map((k) => HER_LABELS[k].name.toLowerCase()).join(" or ")} picture: a click on its place opens Her photos`;
/** the picture to reproduce: the draft's first picture in use */
export const swapPlace = (d: Pick<StudioDraft, "pictures">): StudioPic | null => usedPictures(d.pictures).find((p) => p.kind === "image") ?? null;

// ── BK1 (2026-12-01, the owner: "same goes for char swap in image studio, it should also be a bulk mode for that"):
// the place takes several — every picture in use is one run (its takes = Tries), in order; the press's price summed ──
/** the most a bulk press takes (pictures in the Image Studio, reels in the Video Studio): 20 × Tries 4 = 80 runs/takes */
export const SWAP_BULK_MAX = 20;
/** the pictures in the place: every picture of the draft in use, in order */
export const swapPlaces = (d: Pick<StudioDraft, "pictures">): StudioPic[] => usedPictures(d.pictures).filter((p) => p.kind === "image");
/** a bulk press's price: one press per picture (a run per match), summed. Pure. */
export const bulkSwapUsd = (pictures: number, tries: number, matches: readonly SwapMatch[] = [MATCH_DEFAULT]): number => Math.max(0, pictures) * swapMatchesUsd(tries, matches);
/** the words when the place is full ("Character swap takes at most 20 pictures at once") */
export const bulkFull = (what: "pictures" | "reels", name: string = SWAP_NAME): string => `${name} takes at most ${SWAP_BULK_MAX} ${what} at once. Remove one first.`;
/** "1 picture" · "3 reels" · "6 tries" */
export const countOf = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
/** Generate's words: "Generate", "Generate 6" when a press makes several tries; on its way "Sending 3/6". Pure. */
export function generateWords(tries: number): string {
  return tries > 1 ? `Generate ${tries}` : "Generate";
}
/** a bulk press's bodies: one run per picture per match (its own size: "the picture's shape" is each picture's), in
 *  order — picture 1 Body, picture 1 Pose, picture 2 Body…; `id` gives each its run id. Pure. */
export function swapPressBodies(
  places: readonly { place: StudioPic; size: string; params?: Record<string, StudioValue> }[],
  base: Omit<SwapRequest, "id" | "place" | "size" | "reuse" | "from" | "settings"> & { settings: SwapSettings },
  id: () => string,
): ReturnType<typeof swapBody>[] {
  const { settings, ...rest } = base;
  return places.flatMap((p) =>
    settings.matches.map((match) => swapBody({ ...rest, id: id(), place: p.place, size: p.size, sent: p.params, settings: { quality: settings.quality, shape: settings.shape, match, params: settings.params, note: swapNoteFor(settings, p.place.url), outfit: settings.outfits[p.place.url] ?? null, likeSize: swapLikeSizeOf(settings.likeSize) }, stop: settings.stop })),
  );
}

// ── the run ──
/** what a Swap again reuses from the try it starts from (absent = that step runs) */
export type SwapReuse = { depth?: string; mask?: string; room?: string; paragraph?: string; prompt?: string; refs?: string[] };
const REUSE_KEYS: readonly (keyof SwapReuse)[] = ["depth", "mask", "room", "paragraph", "prompt", "refs"];
/** params.studio.swap: the press (tries; the try it was swapped again from and what it reused) */
export type SwapStampPart = { tries: number; from?: { runId: string; take: number; no: number } | null; reused?: (keyof SwapReuse)[] };
export type SwapRequest = {
  id: string;
  place: StudioPic;
  characterId: string;
  her: HerThree;
  size: string;
  /** CS3: Seedream's other rows as sent (swapParamsOf: output format, background …; no size) */
  sent?: Record<string, StudioValue>;
  tries: number;
  settings: SwapRunSettings;
  /** her look (the character's settings.look) for the prompt; absent = no look words */
  look?: StoredLook | null;
  /** what SAM 3 cuts out for Body match: her gender's word ("woman" / "man") */
  samPrompt?: string;
  reuse?: SwapReuse;
  from?: SwapStampPart["from"];
  /** SS1: pause before the swap (stop_after the swap prompt) */
  stop?: boolean;
  /** PM1: the picked model (none = Seedream 5.5 Edit) */
  maker?: SwapMaker | null;
  /** NG1: her body picture is her grey one with the white circle over the face (hasCircle); false = the prompt says
   *  nothing of a circle. Absent = true (a run from before NG1: its words as they were) */
  circle?: boolean;
};
/** the POST /api/studio/swap body: the inputs, her, the note, the Studio's stamp. Pure. */
export function swapBody(r: SwapRequest): { id: string; inputs: Record<string, unknown>; characterId: string; note: string; stopAfter?: string; studio: StudioStamp & { swap: SwapStampPart } } {
  const reuse = r.reuse ?? {};
  const reused = REUSE_KEYS.filter((k) => (Array.isArray(reuse[k]) ? (reuse[k] as string[]).length > 0 : !!reuse[k]));
  return {
    id: r.id,
    ...(r.stop ? { stopAfter: SWAP_STOP_AFTER } : {}),
    characterId: r.characterId,
    note: `Studio · ${SWAP_NAME} · ${MATCH_WORDS[r.settings.match].name}${r.from ? ` · again from try ${r.from.no}` : ""}`,
    inputs: {
      place: r.place.url,
      characterId: r.characterId,
      face: r.her.face,
      bodyRefs: [r.her.bust, r.her.body].filter(Boolean),
      ...(r.circle === false ? { circle: false } : {}),
      match: r.settings.match,
      size: r.size,
      // CS3: Seedream's other rows as the bar set them (its Atlas schema)
      ...(r.sent && Object.keys(r.sent).length ? { params: r.sent } : {}),
      takes: r.tries,
      // PC1: the outfit from her Library (its words from its label) and the Note to the writer
      ...(r.settings.outfit ? { outfit: r.settings.outfit.url, ...(outfitWordsOf(r.settings.outfit.label) ? { outfitWords: outfitWordsOf(r.settings.outfit.label) } : {}) } : {}),
      ...(pcNoteOf(r.settings.note) ? { note: pcNoteOf(r.settings.note) } : {}),
      ...(r.samPrompt?.trim() ? { samPrompt: r.samPrompt.trim().slice(0, 200) } : {}),
      ...(r.look ? { look: r.look } : {}),
      // PM1: the picked model, its name for the try's lines and its fields as read from its schema (Describe & generate's)
      ...(r.maker && swapMakerOf(r.maker.id) ? { maker: r.maker.id, makerName: r.maker.name.slice(0, 120), ...(r.maker.spec ? { makerSpec: r.maker.spec.slice(0, 80) } : {}) } : {}),
      ...Object.fromEntries(reused.map((k) => [k, reuse[k]])),
    },
    studio: {
      v: 1,
      model: CHARACTER_SWAP,
      prompt: "",
      pictures: [{ url: r.place.url, kind: "image", label: r.place.label, from: r.place.from, ...(r.place.origin ? { origin: r.place.origin } : {}) }], // AM1: + its Trending original (a reel's frame says it nowhere else)
      settings: {
        quality: r.settings.quality, shape: r.settings.shape, match: r.settings.match, stop: !!r.stop,
        ...(pcNoteOf(r.settings.note) ? { note: pcNoteOf(r.settings.note) } : {}),
        ...(r.maker && swapMakerOf(r.maker.id) ? { maker: r.maker.id } : {}),
        // PL1: Like picture 1's size (Use again puts it back; absent = 2K)
        ...(r.settings.likeSize && r.settings.likeSize !== "2K" ? { likeSize: r.settings.likeSize } : {}),
        // PC2: kept under its picture, so Use again puts it back there
        ...(r.settings.outfit ? { outfits: swapOutfitsValue({ [r.place.url]: r.settings.outfit }) } : {}),
        ...Object.fromEntries(Object.entries(r.settings.params ?? {}).map(([k, v]) => [`p.${k}`, v])),
      },
      characterId: r.characterId,
      template: null,
      edited: false,
      swap: { tries: r.tries, ...(r.from ? { from: r.from } : {}), ...(reused.length ? { reused } : {}) },
    },
  };
}
/** a run's params.studio.swap read back (tries per press); anything else → null. Pure. */
export function readSwapStamp(v: unknown): SwapStampPart | null {
  const s = v && typeof v === "object" ? (v as { swap?: unknown }).swap : null;
  if (!s || typeof s !== "object") return null;
  const o = s as Record<string, unknown>;
  const tries = typeof o.tries === "number" && Number.isInteger(o.tries) ? Math.max(1, Math.min(4, o.tries)) : 1;
  const f = o.from && typeof o.from === "object" ? (o.from as Record<string, unknown>) : null;
  const from = f && typeof f.runId === "string" ? { runId: f.runId, take: Number(f.take) || 1, no: Number(f.no) || 0 } : null;
  const reused = Array.isArray(o.reused) ? o.reused.filter((k): k is keyof SwapReuse => (REUSE_KEYS as readonly unknown[]).includes(k)) : [];
  return { tries, from, reused };
}

// ── a try read back: its steps (four; five with Body match's Room only) ──
export type SwapStepKey = "source" | "depth" | "room" | "paragraph" | "swap";
export type SwapStepState = "done" | "running" | "waiting" | "failed" | "reused";
export type SwapStep = {
  key: SwapStepKey;
  name: string;
  /** the line under the name: "Depth Anything V2 · $0.002", or the reason it failed */
  line: string;
  /** a second line, when there is something to say beside it (Neon's: Aria's look was used) */
  note: string | null;
  state: SwapStepState;
  /** a picture step's picture */
  url: string | null;
  /** Neon's paragraph */
  text: string | null;
  usd: number;
};
export type SwapTryView = {
  /** SS1 "stopped": paused before the swap (Stop before the swap), waiting for a look */
  status: "running" | "stopped" | "done" | "failed" | "cancelled";
  /** DG1 / K2: "describe" = Describe & generate; "krea2" = Krea 2 i2i on RunPod RTX 5090 (neither uses depth map);
   *  Q21: "qwen21" = the Qwen 2.1 BFS head swap on RunPod (Gemini writes its prompt; no depth map) */
  kind: "swap" | "describe" | "krea2" | "qwen21";
  match: SwapMatch;
  /** PR1: the name of the model that wrote (or will write) the meta prompt: DeepSeek V4.1 Flash, Gemini 4 Neon before */
  reader: string;
  /** DG7: the picture model's name (Describe & generate: the picked one; else Seedream 5.5 Edit) */
  maker: string;
  steps: SwapStep[];
  /** what the try cost: the shared steps + this try's swap */
  total: number;
  /** the share of its steps done, 0–1 (the running bar) */
  progress: number;
  failed: { step: SwapStep; reason: string } | null;
  /** the picture made, else null */
  result: string | null;
  /** LT2 (2026-12-18 — the owner: "we are getting 2 pics from the qwen 2.1 … one has LUT in it and one not? we need to be
   *  able to see both pics"): a Qwen 2.1 try's same picture before the LUT (the worker's raw_<k>.png; `result` is the
   *  graded output_<k>.png); absent or null = none (every other engine, a try not done, an old one without its raw) */
  noLut?: string | null;
  /** what went to Seedream, in order: [depth map or room-only map, face, bust, body]; "" = not made yet (the others keep their numbers) */
  sent: string[];
  /** CS4: Seedream's own settings as the call got them (size, output format, background …; not its pictures, prompt or
   *  model) — before the call, as the run was asked */
  makerSettings: Record<string, StudioValue>;
  /** DS1: the generation model's id (Seedream 5.5 Edit for Character swap; Describe & generate's pick) */
  makerId: string;
  /** DS1: what each picture in `sent` is ("Her face", a reference's name), by place */
  sentNames: string[];
  /** DS1: the meta prompt's name (Describe & generate's template; Character swap's match) */
  metaName: string;
  /** Body match: SAM 3's mask of the woman (the room-only map's other input) */
  mask: string | null;
  prompt: string;
  /** what Neon was asked: the user message, its system prompt, and the pictures it saw ([picture] or [picture, bust,
   *  body]) */
  asked: string;
  system: string;
  neonSaw: string[];
  /** Neon's call as it was sent (Write again sends it again) */
  neon: Record<string, unknown>;
  /** the run had no look of hers: no look words were sent */
  noLook: boolean;
  paragraph: string;
  /** K2: linked RunPod generation row id for live progress polling via useSwapProgress */
  gpuGenId?: string | null;
};

const NAMES: Record<SwapStepKey, string> = { source: "To reproduce", depth: "Depth map", room: "Room only", paragraph: "Meta prompt", swap: "Swap" };
/** DG1: a Describe & generate try's step names where they differ */
const DESCRIBE_NAMES: Partial<Record<SwapStepKey, string>> = { source: "Original", swap: "Generate" };
export const SWAP_STEP_NAMES = NAMES;
/** the try's words when she has no look of her own */
export const NO_LOOK_NOTE = "(No look words: set hers on her page)";
const isObjV = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const s = (v: unknown): string => (typeof v === "string" ? v : "");

/** "A frame from Trending" · "A slide from Trending" · "Uploaded" · "Try 4" — where the picture came from (its stamp). Pure. */
export function sourceLine(p: Pick<StudioPic, "label" | "from"> | null): string {
  if (!p) return "The picture";
  if (/^Try \d+$/.test(p.label)) return p.label;
  if (/trending/i.test(p.from)) return /slide/i.test(p.label) ? "A slide from Trending" : "A frame from Trending";
  if (/upload/i.test(`${p.from} ${p.label}`)) return "Uploaded";
  return p.from || p.label || "The picture";
}

// a step the run cancelled (Cancel, or a failure before it) never ran: not started, not failed (KP2, 12-02)
const stateOf = (st: StepView | undefined): SwapStepState =>
  !st ? "waiting" : st.status === "done" ? "done" : st.status === "failed" ? "failed" : st.status === "running" ? "running" : st.status === "skipped" ? "reused" : "waiting";

/** a run's match: its input, else Pose (a run of version 1, before the templates, had none — its words were A's). Pure. */
export const runMatch = (inputs: Record<string, unknown>): SwapMatch => readMatch(inputs.match, "pose");

/** Q21: what went to Qwen 2.1 — the GPU step's own pictures (her face, body, expressions, Q21o: her outfit, then the
 *  extras) once it is built, else the pictures the character step picked and the run's outfit — with each one's name. Pure. */
function qwen21SentOf(gpu: Record<string, unknown> | null, who: unknown, outfit: unknown): { urls: string[]; names: string[] } {
  const her = isObjV(who) && isObjV(who.job) && Array.isArray(who.job.characters) && isObjV(who.job.characters[0]) ? who.job.characters[0] : null;
  const urlOf = (role: "face" | "body" | "expressions"): string =>
    gpu ? s(gpu[role === "face" ? "head" : role]) : her && isObjV(her[role]) ? s((her[role] as Record<string, unknown>).url) : "";
  const urls: string[] = [];
  const names: string[] = [];
  for (const [role, name] of [["face", "Her face"], ["body", "Her body"], ["expressions", "Her expressions"]] as const) {
    const u = urlOf(role);
    if (!u) continue;
    urls.push(u);
    names.push(name);
  }
  const clothing = gpu ? s(gpu.clothing) : s(outfit);
  if (clothing) {
    urls.push(clothing);
    names.push("Her outfit");
  }
  const extras = gpu && Array.isArray(gpu.extras) ? gpu.extras.map(s).filter(Boolean) : [];
  for (const u of extras) {
    urls.push(u);
    names.push("Extra");
  }
  return { urls, names };
}
/** Q21: Qwen 2.1's own settings as the job got them (steps, and the seed it drew once done). Pure. */
function qwen21SettingsOf(sent: Record<string, unknown>, made: unknown): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = {};
  if (typeof sent.steps === "number" && Number.isFinite(sent.steps)) out.steps = sent.steps;
  const seed = isObjV(made) ? made.seed : undefined;
  if (typeof seed === "number" && Number.isFinite(seed)) out.seed = seed;
  return out;
}

/** a run of Character swap, at one take (1-based), as the try's steps. `source` = its picture's stamp. Pure. */
/** `bothMaps` (VM1, the video swap): the run makes the depth map AND the room-only map whatever its match, so the Room
 *  only row shows in Pose match too (the map the swap used is the match's) */
/** `describe` (DG1): a run of Describe & generate (lib/describeGenerate) — the same step keys without the depth map; its
 *  pictures are her references, its prompt Neon's words */
export function swapTryOf(view: Pick<RunView, "status" | "steps" | "inputs" | "error">, take: number, source: Pick<StudioPic, "label" | "from"> | null, opts: { bothMaps?: boolean; describe?: boolean; krea2?: boolean; qwen21?: boolean; video?: boolean } = {}): SwapTryView {
  const step = (key: string) => view.steps.find((x) => x.key === key && x.mapIndex === null);
  const child = view.steps.find((x) => x.key === "swaps" && x.mapIndex === take - 1);
  const inputs = isObjV(view.inputs) ? view.inputs : {};
  const ended = view.status === "done" || view.status === "failed";
  const cancelled = view.status === "cancelled";
  const paused = view.status === "paused";
  const match = runMatch(inputs);
  const body = match === "body";
  const bodyRefs = (Array.isArray(inputs.bodyRefs) ? inputs.bodyRefs : []).map(s).filter(Boolean);
  // PC1: Skeleton's and Previs's map stands in the depth map's row (its own step: skeleton after SAM 3's mask, previs)
  const ownMap = match === "skeleton" || match === "previs";

  const depthStep = step(ownMap ? match : "depth");
  const depthGiven = s(inputs.depth);
  const depthUrl = s(depthStep?.outputs?.url) || depthGiven || null;
  const maskStep = step("mask");
  const roomStep = step("room");
  const roomGiven = depthGiven ? s(inputs.room) : "";
  const maskUrl = s(maskStep?.outputs?.url) || s(inputs.mask) || null;
  const roomUrl = s(roomStep?.outputs?.url) || roomGiven || null;
  const describe = step("describe");
  const para = step("paragraph");
  const paraGiven = s(inputs.paragraph);
  const promptGiven = s(inputs.prompt);
  const paragraph = s(para?.outputs?.paragraph) || paraGiven || s(describe?.outputs?.text);
  const swapUrl = s(child?.outputs?.url) || s(child?.outputs?.image) || null;
  // LT2: the GPU step's raw decode (runpodWorkers qwen21 outputs: graded / raw, one each per take)
  const rawOut = Array.isArray(child?.outputs?.raw) ? s(child.outputs.raw[0]) : s(child?.outputs?.raw);

  // a run that failed with a row left open: that row is the one that failed; a cancelled run's open rows were stopped
  const waitingAfterEnd = (st: SwapStepState): SwapStepState => (ended && (st === "waiting" || st === "running") ? "failed" : cancelled && st === "running" ? "waiting" : st);
  // Room only = SAM 3's mask, then the fill: failed when either did, done with the map, running from the mask on
  const m = stateOf(maskStep), r = stateOf(roomStep);
  // PC1: Skeleton = SAM 3's mask, then the drawing, the same way; PC4: the depth map, the mask and the blurred map first
  const k = stateOf(depthStep);
  const sk = match === "skeleton" ? [stateOf(step("depth")), m, r] : [];
  const depthState: SwapStepState = depthGiven && depthStep?.status !== "done" ? "reused"
    : match === "skeleton" ? waitingAfterEnd(sk.includes("failed") || k === "failed" ? "failed" : k === "done" ? "done" : k === "running" || sk.some((x) => x === "running" || x === "done") || m === "reused" ? "running" : "waiting")
    : waitingAfterEnd(k);
  const roomState: SwapStepState = roomGiven && roomStep?.status !== "done" ? "reused"
    : waitingAfterEnd(m === "failed" || r === "failed" ? "failed" : r === "done" ? "done" : m === "running" || r === "running" || m === "done" || m === "reused" ? "running" : "waiting");
  const paraState: SwapStepState = paraGiven || promptGiven ? "reused" : describe?.status === "done" && para?.status === "failed" ? "failed" : waitingAfterEnd(stateOf(describe));
  // the swap: its own try's step, else (not started yet) the map step's state
  // DG13: a take the model refused (its map row skipped with the provider's words) is a failure, not "reused"
  const swapState = child?.status === "skipped" && (child.error ?? "").trim() ? "failed" : child ? waitingAfterEnd(stateOf(child)) : waitingAfterEnd(stateOf(step("swaps")) === "running" ? "running" : "waiting");

  const reason = (st: StepView | undefined) => ((st?.error ?? "").trim() || view.error || "It did not run.").replace(/^Step "[^"]*":\s*/, "");
  // DG13 (the owner: "we need to know where this … doesnt work like is it the metaprompt model or what"): a failed
  // step's line names the model that failed, then the provider's own words
  const line = (state: SwapStepState, ok: string, st: StepView | undefined, reused: string, who?: string) =>
    state === "failed" ? (who ? `${who} failed: ${reason(st)}` : reason(st)) : state === "reused" ? reused : state === "running" ? "Running" : state === "waiting" ? "Waiting" : ok;
  // PC1: a model step's price is its outputs' usd (the row's is 0): Previs's Seedream call; Skeleton's drawing is free
  const mapPrice = match === "previs" ? SWAP_PRICES.previs : match === "skeleton" ? 0 : SWAP_PRICES.depth;
  // PC4: Blurred depth map + skeleton pays the depth map and SAM 3 (a try from before it: SAM 3 alone)
  const realDepth = match === "skeleton" ? step("depth") : undefined;
  const realDepthUsd = realDepth?.status === "done" ? realDepth.usd || (typeof realDepth.outputs?.usd === "number" ? realDepth.outputs.usd : 0) || SWAP_PRICES.depth : 0;
  const depthUsd = depthStep?.status === "done" ? depthStep.usd || (typeof depthStep.outputs?.usd === "number" ? depthStep.outputs.usd : 0) || mapPrice : 0;
  const maskUsd = maskStep?.status === "done" ? maskStep.usd || SWAP_PRICES.sam : 0;
  // PC1: the writer as called (Pose control's: Gemini 3.8 Flash; an older try's: DeepSeek), at its price
  const writerOf = (m: unknown) => pictureReaderOf(m).usd;
  const neonUsd = describe?.status === "done" ? describe.usd || writerOf(isObjV(describe.inputs) ? describe.inputs.model : null) : 0;
  const swapUsd = child?.status === "done" ? child.usd || SWAP_PRICES.swap : 0;
  // a run without `match` (made before the templates, or the video swap — the reel's words): its row reads as before
  const templated = typeof inputs.match === "string";
  const isKrea2 = !!opts.krea2;
  // Q21: Qwen 2.1 reads like Krea 2 — no depth map, a writer, then the GPU swap per try
  const isQwen = !!opts.qwen21 && !isKrea2;
  const described = !!opts.describe || isKrea2 || isQwen;
  const names = isKrea2 ? { ...NAMES, source: "Original", swap: "Krea 2 i2i" } : isQwen ? { ...NAMES, source: "Original", swap: QWEN21_NAME } : described ? { ...NAMES, ...DESCRIBE_NAMES } : NAMES;
  // PC1: Pose control's tries (the Image Studio's, not described) are written by its writer; the video swap's by the picture reader
  const poseTry = !described && !opts.video;
  const readerId = isObjV(describe?.inputs) ? describe.inputs.model : isKrea2 ? (inputs.reader ?? KREA2_READER_DEFAULT) : poseTry ? POSE_WRITER : null;
  const reader = isQwen && !isObjV(describe?.inputs) ? QWEN21_WRITER_NAME : readerNameOf(readerId);
  const neonName = described ? reader : templated ? `${reader} · ${MATCH_WORDS[match].name}` : reader;
  const noLook = templated && !isObjV(inputs.look) && !promptGiven;
  const krea2Steps = typeof inputs.steps === "number" && Number.isFinite(inputs.steps) ? inputs.steps : 20;
  const krea2Cost = estKrea2Usd(krea2Steps);
  const qwenCost = estSwapUsd(typeof inputs.steps === "number" && Number.isFinite(inputs.steps) ? inputs.steps : QWEN21_DEFAULT_STEPS, 1);
  const swapEst = isKrea2 ? krea2Cost : isQwen ? qwenCost : SWAP_PRICES.swap;
  // DG13: the picture model's own name (the run carries it since DG13; older runs: the table's, else from its id)
  // PM1: Pose control's picked model too (none = Seedream 5.5 Edit)
  const makerName = isQwen ? QWEN21_NAME : makerNameOf(inputs.maker, inputs.makerName);
  const neonEst = isKrea2 ? KREA2_READER_USD : isQwen ? QWEN21_WRITER_USD : writerOf(readerId);

  const steps: SwapStep[] = [
    { key: "source", name: names.source, line: sourceLine(source), note: null, state: "done", url: s(inputs.place) || null, text: null, usd: 0 },
    ...(described ? [] : [{
      key: "depth" as const,
      name: ownMap ? controlNameOf(match) : names.depth,
      line: match === "skeleton" ? line(depthState, `${realDepthUsd ? "Depth Anything V2 + " : ""}SAM 3 + DWPose · ${usd(realDepthUsd + (maskUsd || SWAP_PRICES.sam))}`, stateOf(realDepth) === "failed" ? realDepth : m === "failed" ? maskStep : r === "failed" ? roomStep : depthStep, "SAM 3 + DWPose · reused")
        : match === "previs" ? line(depthState, `Seedream 5.5 Edit · ${usd(depthUsd || SWAP_PRICES.previs)}`, depthStep, "Seedream 5.5 Edit · reused", "Seedream 5.5 Edit")
        : line(depthState, `Depth Anything V2 · ${usd(depthUsd || SWAP_PRICES.depth)}`, depthStep, "Depth Anything V2 · reused"),
      note: null, state: depthState, url: depthUrl,
      // PC1: the Previs call's prompt, to read and copy (the picture is its only image)
      text: match === "previs" ? s(isObjV(depthStep?.inputs) ? depthStep.inputs.prompt : "") || null : null,
      usd: depthUsd + (match === "skeleton" ? maskUsd : 0),
    }]),
    ...(!described && (body || opts.bothMaps)
      ? [{ key: "room" as const, name: names.room, line: line(roomState, `SAM 3 · ${usd(maskUsd || SWAP_PRICES.sam)}`, m === "failed" ? maskStep : roomStep, "SAM 3 · reused"), note: null, state: roomState, url: roomUrl, text: null, usd: maskUsd }]
      : []),
    {
      key: "paragraph", name: names.paragraph,
      line: line(paraState, `${neonName} · ≈ ${usd(neonUsd || neonEst)}`, para?.status === "failed" ? para : describe, promptGiven ? HAND_PROMPT_LINE : `${neonName} · reused`, para?.status === "failed" ? undefined : reader),
      note: noLook ? NO_LOOK_NOTE : null,
      state: paraState, url: null, text: paragraph || null, usd: neonUsd,
    },
    { key: "swap", name: names.swap, line: paused ? "Stopped here: check the prompt before generating" : line(swapState, `${isKrea2 ? "Krea 2 i2i · RTX 5090" : isQwen ? `${QWEN21_NAME} · RunPod` : makerName} · ${usd(swapUsd || swapEst)}`, child ?? step("swaps"), "", isKrea2 ? "Krea 2 i2i" : makerName), note: null, state: swapState, url: swapUrl, text: null, usd: swapUsd },
  ];
  // KP2: a cancelled try is not a failure — the first step that did not finish says "Cancelled", the rest wait
  if (cancelled) {
    const i = steps.findIndex((x) => x.state === "waiting");
    if (i >= 0) steps[i] = { ...steps[i], line: "Cancelled" };
  }
  const failedStep = cancelled ? null : (steps.find((x) => x.state === "failed") ?? null);
  const counted = steps.slice(1);
  const progress = counted.filter((x) => x.state === "done" || x.state === "reused").length / counted.length;
  // SS1: the pictures given (changed on a try) go as they are
  // Q21: Qwen 2.1's pictures are the GPU step's own (her face, body, expressions, then the extras), else what the
  // character step picked — named by place
  const qwenSent = isQwen ? qwen21SentOf(isObjV(child?.inputs) ? child.inputs : null, step("who")?.outputs, inputs.outfit) : null;
  const sentRaw = qwenSent ? qwenSent.urls
    : isObjV(child?.inputs) && Array.isArray(child.inputs.reference_images) ? child.inputs.reference_images
    : Array.isArray(inputs.refs) && inputs.refs.length ? inputs.refs : [body ? roomUrl : depthUrl, inputs.face, ...bodyRefs, ...(s(inputs.outfit) ? [inputs.outfit] : [])];
  // PC1: the outfit from her Library is Seedream's last picture
  const outfitSent = !qwenSent && !!s(inputs.outfit) && sentRaw.length > 2 && s(sentRaw[sentRaw.length - 1]) === s(inputs.outfit);
  // Neon's call as sent (a version-1 run's had no system prompt: the template's stands in for Write again)
  const neon = isObjV(describe?.inputs) && typeof describe.inputs.system === "string" ? describe.inputs
    : described ? { model: SWAP_NEON, system: s(inputs.system), parts: [{ file: s(inputs.place), kind: "image" }, { text: s(inputs.ask) }] }
    : neonFields(match, s(inputs.place), bodyRefs, poseTry ? { model: POSE_WRITER, note: s(inputs.note) } : {});
  const parts = Array.isArray(neon.parts) ? neon.parts.filter(isObjV) : [];
  const asked = parts.map((p) => s(p.text)).filter(Boolean).join("\n") || (described ? s(inputs.ask) : USER_MESSAGE);
  const prompt = s(isObjV(child?.inputs) ? child.inputs.prompt : "") || s(step("swapPrompt")?.outputs?.prompt) || promptGiven;
  const status = cancelled ? "cancelled" : swapUrl && swapState === "done" ? "done" : failedStep || view.status === "failed" ? "failed" : paused ? "stopped" : "running";
  return {
    status,
    kind: isKrea2 ? "krea2" : isQwen ? "qwen21" : described ? "describe" : "swap",
    match,
    reader,
    maker: isKrea2 ? "Krea 2 i2i" : makerName,
    steps,
    total: depthUsd + maskUsd + neonUsd + (isKrea2 && child?.status === "done" ? swapUsd || krea2Cost : isQwen && child?.status === "done" ? swapUsd || qwenCost : swapUsd),
    progress,
    failed: failedStep ? { step: failedStep, reason: failedStep.line } : status === "failed" ? { step: steps[steps.length - 1], reason: (view.error ?? "The run failed.").replace(/^Step "[^"]*":\s*/, "") } : null,
    result: status === "done" ? swapUrl : null,
    ...(isQwen ? { noLut: status === "done" && rawOut && rawOut !== swapUrl ? rawOut : null } : {}),
    sent: sentRaw.map(s),
    makerSettings: isQwen ? qwen21SettingsOf(isObjV(child?.inputs) ? child.inputs : inputs, child?.outputs)
      : isObjV(child?.inputs) ? swapParamsOf({ ...child.inputs, characterId: "" }, true) : swapParamsOf({ ...(s(inputs.size) ? { size: s(inputs.size) } : {}), ...(isObjV(inputs.params) ? inputs.params : {}) }, true),
    makerId: isKrea2 || isQwen ? "" : s(isObjV(child?.inputs) ? child.inputs.model : "") || s(inputs.maker) || SWAP_MODEL,
    sentNames: qwenSent ? qwenSent.names : described ? sentRaw.map((_, i) => (Array.isArray(inputs.refLabels) ? s(inputs.refLabels[i]) : "")) : outfitSent ? [...swapSentLabels(match).slice(0, sentRaw.length - 1), "Her outfit"] : swapSentLabels(match),
    metaName: isQwen ? "The Qwen 2.1 swap sheet" : described ? s(inputs.templateName) || "Meta prompt" : `For ${controlNameOf(match)}`,
    mask: maskUrl,
    prompt,
    asked,
    system: s(neon.system) || (described ? s(inputs.system) : neonSystem(match)),
    neonSaw: parts.map((p) => s(p.file)).filter(Boolean),
    neon,
    noLook,
    paragraph,
    gpuGenId: child?.generationId ?? null,
  };
}

// ── changing a step: a draft on the try (README 4, "Changing a step") ──
/** what was changed on a try: Neon's words, the prompt as written, or the depth map to make again */
export type SwapEdit = {
  paragraph?: string;
  prompt?: string;
  depthAgain?: true;
  refs?: string[];
  /** SA1 (12-02, the owner: "how can I remake the swap?"): the same pictures and prompt, a new take — only the swap runs */
  again?: true;
};
/** the paragraph step's line on a try whose prompt was written by hand (its prompt is reused as it is) */
const HAND_PROMPT_LINE = "Not used: the prompt was written by hand";
/** the try's prompt was written by hand (not made from Neon's paragraph). Pure. */
export const handPrompt = (t: Pick<SwapTryView, "steps">): boolean => t.steps.some((x) => x.key === "paragraph" && x.line === HAND_PROMPT_LINE);
/** SS1: the pictures for Seedream changed (added, replaced, removed or moved). Pure. */
export const refsChanged = (edit: Pick<SwapEdit, "refs">, t: Pick<SwapTryView, "sent">): boolean =>
  edit.refs !== undefined && edit.refs.join("\n") !== t.sent.filter(Boolean).join("\n");
const stepOf = (t: Pick<SwapTryView, "steps">, k: SwapStepKey) => t.steps.find((x) => x.key === k);
/** the edit's Next row: what changed, what runs again and what it costs; null = nothing changed. Pure. */
export function swapChange(edit: SwapEdit, t: Pick<SwapTryView, "paragraph" | "prompt" | "match" | "sent"> & Partial<Pick<SwapTryView, "kind">>): { line: string; usd: number; button: string } | null {
  const refs = refsChanged(edit, t);
  const para = edit.paragraph !== undefined && edit.paragraph.trim() !== t.paragraph.trim();
  const prompt = edit.prompt !== undefined && edit.prompt.trim() !== t.prompt.trim();
  // DG1 / K2: Describe & generate and Krea 2 name their last step Generate
  const krea2 = t.kind === "krea2";
  const qwen = t.kind === "qwen21";
  const described = t.kind === "describe" || krea2 || qwen;
  const runs = krea2 ? "Only Krea 2 runs again." : qwen ? `Only ${QWEN21_NAME} runs again.` : described ? "Only Seedream runs again." : "Only the swap runs again.";
  const button = described ? "Generate again" : "Swap again";
  const stepUsd = krea2 ? estKrea2Usd() : qwen ? estSwapUsd(QWEN21_DEFAULT_STEPS, 1) : SWAP_PRICES.swap;
  if (edit.depthAgain && !described) {
    const line = t.match === "body" ? "Depth map to make again. The depth map, the room-only map and the swap run again." : "Depth map to make again. The depth map and the swap run again.";
    // PC1: the Control's map again (Room only keeps its mask: the depth map alone is paid again)
    return { line, usd: (t.match === "body" ? SWAP_PRICES.depth : mapUsd(t.match)) + SWAP_PRICES.swap, button };
  }
  if (prompt && refs) return { line: `The pictures and the prompt changed. ${runs}`, usd: stepUsd, button };
  if (refs) return { line: `The pictures changed. ${runs}`, usd: stepUsd, button };
  if (prompt) return { line: `The prompt changed. ${runs}`, usd: stepUsd, button };
  if (para) return { line: `The meta prompt's result changed. ${runs}`, usd: stepUsd, button };
  if (edit.again) return { line: `The same pictures and prompt, a new take. ${runs}`, usd: stepUsd, button };
  return null;
}
/** what a Swap again reuses: the try's depth map (and room-only map) unless it is made again, SAM 3's mask always; the
 *  changed prompt, else the (changed or kept) paragraph. Pure. */
export function swapReuse(edit: SwapEdit, t: Pick<SwapTryView, "paragraph" | "prompt" | "steps" | "mask" | "sent">): SwapReuse {
  // SS1: the pictures as changed go as they are (a depth map made again replaces them: its new map is image 1); SA1:
  // Swap again sends the try's own pictures as they went
  const own = t.sent.filter(Boolean);
  const refs = !edit.depthAgain && refsChanged(edit, t) && edit.refs!.length ? edit.refs : edit.again && !edit.depthAgain && own.length ? own : undefined;
  const depth = stepOf(t, "depth")?.url ?? undefined;
  const room = stepOf(t, "room")?.url ?? undefined;
  const prompt = edit.prompt !== undefined && edit.prompt.trim() !== t.prompt.trim() ? edit.prompt.trim()
    // SA1: a hand-written prompt goes again as it is (else it is made from the paragraph again, as it was)
    : edit.again && handPrompt(t) && t.prompt.trim() ? t.prompt.trim() : undefined;
  const paragraph = prompt ? undefined : (edit.paragraph ?? t.paragraph).trim() || undefined;
  return {
    ...(depth && !edit.depthAgain ? { depth } : {}),
    ...(t.mask ? { mask: t.mask } : {}),
    ...(room && depth && !edit.depthAgain ? { room } : {}),
    ...(paragraph ? { paragraph } : {}),
    ...(prompt ? { prompt } : {}),
    ...(refs ? { refs } : {}),
  };
}
/** KP2: a cancelled try's one plain line — where it stopped. Pure. */
export function cancelledLine(t: Pick<SwapTryView, "steps">): string {
  const at = t.steps.find((x) => x.line === "Cancelled");
  return at ? `Cancelled at ${at.name}. Nothing after it ran.` : "Cancelled.";
}
/** a failed or cancelled try's "Try it again": what finished is reused, the rest runs; its price. Pure. */
export function swapRetry(t: Pick<SwapTryView, "steps" | "paragraph" | "mask" | "match" | "kind">): { reuse: SwapReuse; usd: number } {
  const ok = (k: SwapStepKey) => {
    const st = stepOf(t, k)?.state;
    return st === "done" || st === "reused";
  };
  const depth = ok("depth") ? stepOf(t, "depth")?.url ?? undefined : undefined;
  const room = depth && ok("room") ? stepOf(t, "room")?.url ?? undefined : undefined;
  const paragraph = t.paragraph && stepOf(t, "paragraph")?.state !== "failed" ? t.paragraph : undefined;
  const reuse: SwapReuse = { ...(depth ? { depth } : {}), ...(t.mask ? { mask: t.mask } : {}), ...(room ? { room } : {}), ...(paragraph ? { paragraph } : {}) };
  const krea2 = t.kind === "krea2";
  const qwen = t.kind === "qwen21";
  const noDepth = t.kind === "describe" || krea2 || qwen;
  // PC1: the Control's map again when it did not finish (Skeleton: SAM 3 only when its mask is not kept)
  const mapAgain = t.match === "skeleton" ? (t.mask ? 0 : SWAP_PRICES.sam) : t.match === "previs" ? SWAP_PRICES.previs : SWAP_PRICES.depth;
  const usdOf =
    (depth || noDepth ? 0 : mapAgain) +
    (t.match === "body" && !t.mask && !noDepth ? SWAP_PRICES.sam : 0) +
    (paragraph ? 0 : krea2 ? KREA2_READER_USD : qwen ? QWEN21_WRITER_USD : SWAP_PRICES.neon) +
    (krea2 ? estKrea2Usd() : qwen ? estSwapUsd(QWEN21_DEFAULT_STEPS, 1) : SWAP_PRICES.swap);
  return { reuse, usd: usdOf };
}
/** the words that differ from the original, as [same, changed] runs — the marked words on the stage. Pure. */
export function markedRuns(before: string, after: string): { text: string; changed: boolean }[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const out = [
    { text: b.slice(0, p).join(""), changed: false },
    { text: b.slice(p, b.length - q).join(""), changed: true },
    { text: b.slice(b.length - q).join(""), changed: false },
  ];
  return out.filter((r) => r.text);
}

/** Write again for a run written with the reel's words (the video swap, CSW4): Neon alone with what it was asked and the
 *  picture, as the reel's describe step sends it (no system prompt, reasoning on). MP1: `system` = instructions typed
 *  on the try's Meta prompt (none by default; empty = none). Pure. */
export function writeAgainAskedDefinition(asked: string, place: string, system: string | null = null): WorkflowDefinition {
  return {
    name: `${SWAP_NAME} · Meta prompt`,
    version: 1,
    inputs: [],
    steps: [{ key: "run", kind: "llm", title: `LLM · ${PICTURE_READER_NAME}`, with: { model: SWAP_NEON, ...(system?.trim() ? { system } : {}), parts: [{ text: asked }, { file: place, kind: "image" }], reasoning: true }, retry: { on: "transient", times: 1 }, timeoutS: 300 }],
    outputs: [{ key: "text", from: "$steps.run.outputs.text" }],
  };
}

/** Write again (README 4): Neon alone, sent exactly what the try's Neon was sent (CSW6: the template's system prompt,
 *  the picture — and her bust and body for Body match — and the user message) — a one-step run (the `one` recipe;
 *  History shows its request and answer). Its words replace the paragraph in the try's draft. `asked` (a Template
 *  picked on Neon's paragraph, CSW3's menu) replaces only what Neon is asked — the text part; the match's system prompt,
 *  its pictures and its settings stay, so a Body match still writes HER body. MP1 (2026-12-02, "Write with this"): the
 *  meta prompt edited on the try — `system` replaces the instructions (null = as sent; empty = none); the pictures stay.
 *  PR1: always on today's picture reader (a try written by Neon is written again by DeepSeek). Pure. */
export function writeAgainDefinition(sent: Record<string, unknown>, asked: string | null = null, system: string | null = null): WorkflowDefinition {
  const neon: Record<string, unknown> = { ...sent, model: SWAP_NEON };
  const parts = Array.isArray(neon.parts) ? neon.parts : [];
  const asks = asked?.trim() ? { ...neon, parts: [...parts.filter((x) => !(isObjV(x) && typeof x.text === "string")), { text: asked }] } : { ...neon };
  const call = system === null ? asks : system.trim() ? { ...asks, system } : Object.fromEntries(Object.entries(asks).filter(([k]) => k !== "system"));
  return {
    name: `${SWAP_NAME} · Meta prompt`,
    version: 1,
    inputs: [],
    steps: [{ key: "run", kind: "llm", title: `LLM · ${PICTURE_READER_NAME}`, with: call, retry: { on: "transient", times: 1 }, timeoutS: 300 }],
    outputs: [{ key: "text", from: "$steps.run.outputs.text" }],
  };
}
