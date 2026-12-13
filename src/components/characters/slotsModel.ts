// The References sheet's model (one row per slot, nothing "held", a man has no figure). Pure: no React, no DOM.
// Everything the sheet of 18 needs as data and words — her pictures by slot and her extras, the count, the Characters
// card's chips, where dropped files go and the toast that says so, the Put-in-a-slot grid, the lightbox's order, her
// 360° videos and their panels' order, the templates (three, each with its picture's ratio), the figures and the expression
// marks, every new string (SLOT_COPY).
// The 18 slots themselves (numbers, names, rows, the name rule, the label rule, the templates) are src/lib/characterSlots.ts —
// used here, never copied. CH_COPY (characterModel.ts) keeps the other strings the page draws.
// scripts/characters-ui-golden.mts pins this file.
//
// `slot` / `nobg_url` on CharacterAsset and `turn` / `templates` on Character may be absent (a row read without those
// columns), so every read here is defensive: an absent field = no slot / no copy / no turn / no template.

import {
  SLOTS,
  SLOT_COUNT,
  SLOT_ROWS_DESKTOP,
  SLOT_TEMPLATES,
  isSlot,
  nextSlotLabel,
  slotDef,
  slotOfFileName,
  slotTitle,
  type SlotMark,
  type SlotSize,
} from "@/lib/characterSlots";
import { EXTRA_ROLE, allAssetsOf, characterAvatar, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import type { AgencyVoice } from "@/lib/trending/agencyVoices";
import type { WanGender } from "@/lib/wan/types";
import { lastUsedWords, oneMeta, refChips, type RefChip } from "./characterModel";

const nnOf = (n: number): string => String(n).padStart(2, "0");
const nameOf = (n: number): string => slotDef(n)?.name ?? "";

/** The sheet's strings, with the titles and aria-labels; "{nn} · {name}" is characterSlots.slotTitle. */
export const SLOT_COPY = {
  // the head row
  count: (n: number) => `${n} of ${SLOT_COUNT}`,
  /** the References · Templates · Candid photos switch's aria-label (the lightbox's No background · Original switch says
   *  the same); CA1 (2026-12-13): "Pictures" renamed References */
  show: "Show",
  references: "References",
  templates: "Templates",
  upload: "Upload",
  uploadTip: "Upload pictures",
  // a slot (its title is slotTitle: "04 · Face from above")
  addAria: (n: number) => `Add ${nnOf(n)} ${nameOf(n)}`,
  openAria: (n: number) => `Open ${nnOf(n)} ${nameOf(n)}`,
  options: "Options",
  optionsAria: (n: number) => `Options for ${nnOf(n)} ${nameOf(n)}`,
  uploadingTip: " · uploading",
  failedTip: " · upload failed",
  /** the failed upload's toast */
  uploadFailed: "Upload failed",
  uploadFailedDetail: (file: string, reason: string) => `${file}: ${reason}`,
  // Extras: an extra's menu gains Put in a slot
  putInSlot: "Put in a slot",
  putTip: (n: number, filled: boolean) => (filled ? `${slotTitle(n)} · swaps with the picture there` : slotTitle(n)),
  putAria: (n: number) => `Put in ${nnOf(n)} ${nameOf(n)}`,
  // the slot menu (1440) and the phone's (i) sheet
  replace: "Replace",
  moveToExtras: "Move to Extras",
  downloadOriginal: "Download original",
  removePicture: "Remove picture",
  removeTitle: (n: number) => `Remove ${slotTitle(n)}?`,
  removeBody: "It leaves her slot. The file stays in storage.",
  keep: "Keep",
  // several files at once (and Upload)
  dropTitle: "Drop to add",
  dropRule: "01.png goes to 01. A file with no number goes to Extras.",
  picturesOnly: "Pictures only",
  skipped: (n: number) => `${n} skipped`,
  /** "{a} to their slots, {b} to Extras", or only the part that is not zero */
  placed: (a: number, b: number) => [a ? `${a} to their slots` : "", b ? `${b} to Extras` : ""].filter(Boolean).join(", "),
  wentToExtras: (n: number, file: string, label: string) => `${nnOf(n)} was filled, so ${file} went to Extras as ${label}.`,
  /** a picture for a slot that changed before it landed (a Replace replaces only the picture the person saw; another
   *  there by then stays) */
  changedInBetween: (n: number, file: string, label: string) => `${nnOf(n)} changed in between, so ${file} went to Extras as ${label}.`,
  needsLabel: (file: string) => `${file} needs a label.`,
  needLabels: (k: number) => `${k} files need a label.`,
  // her 360° videos (VID1; VID4: the panels left of the sheet, in the old image turn's place)
  videoAria: (label: string) => `${label} · video`,
  videoOpen: (label: string) => `Open ${label}`,
  videoClose: "Close",
  // VE1: the two panels' labels when empty (an empty slot keeps its label), and an empty one's aria / title
  videoBody: "Full body 360°",
  videoFace: "Face 360°",
  videoEmpty: (label: string) => `${label} · no video yet`,
  // MQ1: the hint on an empty panel's example, and its video's aria-label
  videoExample: "Example",
  videoExampleAria: (label: string) => `${label} · example video`,
  // the lightbox (its top bar's id is slotTitle)
  lbMeta: (character: string, i: number, total: number) => `${character} · ${i} / ${total}`,
  noBackground: "No background",
  original: "Original",
  /** the Details card: "{Character} · {nn}" over "{name}" */
  card: (character: string, n: number) => `${character} · ${nnOf(n)}`,
  infoSlot: "Slot",
  infoSize: "Size",
  infoFile: "File",
  infoAdded: "Added",
  infoAddedBy: "Added by",
  /** an extra's row in place of Slot */
  infoLabel: "Label",
  size: (w: number, h: number) => `${w} × ${h}`,
  note: "The download is the original file, never re-encoded. The no-background copy is made from it.",
  downloadNoBackground: "Download no background",
  noBackgroundFormat: "PNG",
  openOriginal: "Open original",
  copyId: "Copy id",
  // the page around it
  notUsedYet: "Not used yet",
  // the Characters card
  setChip: (n: number) => `Set · ${n} of ${SLOT_COUNT}`,
  setChipTip: (n: number) => `References: ${n} of ${SLOT_COUNT}`,
  noSet: "No set",
  noSetTip: `References: none of the ${SLOT_COUNT} yet`,
  videosChip: "360°",
  videosChipTip: "She has 360° videos",
  // templates
  templateTip: (name: string, numbers: string) => `${name} · made from ${numbers}`,
  templateOpen: (name: string) => `Open the ${name.toLowerCase()} template`,
  templateDownload: (name: string) => `Download the ${name.toLowerCase()} template`,
  download: "Download",
  /** a template made from all 18: its numbers under its name, and in its title (unused: the three use 1 to 3 slots) */
  allNumbers: `01–${SLOT_COUNT}`,
  allWords: `all ${SLOT_COUNT}`,
} as const;

// ── reading the optional fields (see the header) ──

const field = (o: object, k: string): unknown => (o as unknown as Record<string, unknown>)[k];

/** a picture's slot (1–18), else null (an extra, an old picture, a row read without the column). Private on purpose:
 *  characters.slotOfAsset is the exported reading; this one spares this file the dependency (the same rule — isSlot on
 *  the field). */
function slotNumberOf(a: CharacterAsset): number | null {
  const n = field(a, "slot");
  return isSlot(n) ? n : null;
}
/** the no-background copy's URL, else null (none made yet, or the column not read) */
export function nobgOf(a: CharacterAsset): string | null {
  const u = field(a, "nobg_url");
  return typeof u === "string" && u.trim() ? u : null;
}
/** what a tile and the lightbox's No background show: the copy, else the original (until a copy exists the tile shows
 *  the original, contained) */
export const slotPictureUrl = (a: CharacterAsset): string => nobgOf(a) ?? a.url;

/** `h264` (VID2): the derived H.264 copy every browser plays, beside the stored original (`url`, often 10-bit HEVC) */
export type TurnVideo = { url: string; poster?: string; label: string; h264?: string };
/** her 360° videos (characters.turn.videos — VID1), in their order; none → []. VID4 (2026-12-13): the image turn (`turn.base`,
 *  its frames) is no longer drawn, so the videos are read whatever else her turn holds (a base or not) */
export function herVideos(c: object): TurnVideo[] {
  const t = field(c, "turn");
  return t && typeof t === "object" && !Array.isArray(t) ? turnVideosOf(t) : [];
}
/** a full-body video: its label (else its file's name) says full body / body — "Full body 360°", ".../body-360-….mp4" */
const isFullBody = (v: TurnVideo): boolean => /full[\s_-]*body|(^|[^a-z])body([^a-z]|$)/i.test(v.label) || /(^|[^a-z])body([^a-z]|$)/i.test(v.url.split("?")[0].split("/").pop() ?? "");
/** VID4: the panels' order — her full-body video first (in the old turn's place), then the others in their order; none
 *  says full body → as stored */
export function videoPanels(videos: readonly TurnVideo[]): TurnVideo[] {
  const i = videos.findIndex(isFullBody);
  return i <= 0 ? [...videos] : [videos[i], ...videos.slice(0, i), ...videos.slice(i + 1)];
}
/** MQ1 (2026-12-13, Adam): an empty panel plays an example — the same white mannequin as the empty slots, turning once
 *  in 5 s (public/figures/mannequin/*-360-example.mp4, H.264, 3:4 like hers, its first frame the poster) */
export const VIDEO_EXAMPLES = {
  body: { url: "/figures/mannequin/full-body-360-example.mp4", poster: "/figures/mannequin/full-body-360-example.jpg", label: "Full body 360°" },
  face: { url: "/figures/mannequin/face-360-example.mp4", poster: "/figures/mannequin/face-360-example.jpg", label: "Face 360°" },
} as const satisfies Record<string, TurnVideo>;
/** VE1 (2026-12-13, Adam): the References' two left panels are always there, the same size whether filled or not — every
 *  character's page is the same template. Each panel is her video or an empty slot under its label (MQ1: playing its
 *  `example`): none → both empty (full body, face); one → the full-body one first, else the full body empty then that
 *  one; two or more → videoPanels as before (no empty slot) */
export type VideoSlot = { label: string; video: TurnVideo | null; example?: TurnVideo };
export function videoSlots(videos: readonly TurnVideo[]): VideoSlot[] {
  const panels = videoPanels(videos);
  const filled = (v: TurnVideo): VideoSlot => ({ label: v.label, video: v });
  const body: VideoSlot = { label: SLOT_COPY.videoBody, video: null, example: VIDEO_EXAMPLES.body };
  const face: VideoSlot = { label: SLOT_COPY.videoFace, video: null, example: VIDEO_EXAMPLES.face };
  if (!panels.length) return [body, face];
  if (panels.length === 1) return isFullBody(panels[0]) ? [filled(panels[0]), face] : [body, filled(panels[0])];
  return panels.map(filled);
}
/** her turn's 360° videos (characters.turn.videos — VID1), in their order; one without a URL or a label is left out */
export function turnVideosOf(t: object | null | undefined): TurnVideo[] {
  const v = t ? (t as Record<string, unknown>).videos : undefined;
  if (!Array.isArray(v)) return [];
  const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
  return v.flatMap((x): TurnVideo[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const url = str(o.url);
    const label = str(o.label);
    const poster = str(o.poster);
    const h264 = str(o.h264);
    return url && label ? [{ url, ...(poster ? { poster } : {}), label, ...(h264 ? { h264 } : {}) }] : [];
  });
}
/** her templates (characters.templates: key → URL); only string URLs are kept */
export function templatesOf(c: object): Record<string, string> {
  const t = field(c, "templates");
  if (!t || typeof t !== "object" || Array.isArray(t)) return {};
  return Object.fromEntries(Object.entries(t as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1].trim()));
}

// ── her pictures by slot ──

export type SlotAssets = {
  /** 1 to 18 → the picture in that slot, or null */
  bySlot: Readonly<Record<number, CharacterAsset | null>>;
  /** her extras (role extra, no slot), in row order (sort, then the older) */
  extras: CharacterAsset[];
};
/** Her pictures by slot and her extras. A face / body / expressions row with no slot (an old picture, not on the page)
 *  is in neither. A second row for a slot already taken (the unique index refuses one) is not drawn. */
export function slotAssets(c: Pick<CharacterWithAssets, "assets">): SlotAssets {
  const bySlot: Record<number, CharacterAsset | null> = {};
  for (const s of SLOTS) bySlot[s.n] = null;
  const extras: CharacterAsset[] = [];
  for (const a of allAssetsOf(c)) {
    const n = slotNumberOf(a);
    if (n !== null) bySlot[n] ??= a;
    else if (a.role === EXTRA_ROLE) extras.push(a);
  }
  return { bySlot, extras };
}
/** the filled slots' numbers, in number order */
export const filledSlots = (sa: SlotAssets): number[] => SLOTS.filter((s) => sa.bySlot[s.n]).map((s) => s.n);
/** how many of the 18 are filled (never the extras) — the head's "{n} of 18" */
export const filledCount = (sa: SlotAssets): number => filledSlots(sa).length;

// ── the Characters card ──

export type SetChip = RefChip & { title?: string };
/** The card's chips: "Set · {n} of 18" (else "No set", --m-mute), "360°" when she has 360° videos (VID4 — was "Turn" for
 *  the image turn, no longer drawn; there is no "No 360°"), then the Voice chip (characterModel.refChips' last). */
export function setChips(c: Pick<CharacterWithAssets, "assets" | "agency_names">, voices: readonly AgencyVoice[] = []): SetChip[] {
  const n = filledCount(slotAssets(c));
  const chips: SetChip[] = [n ? { label: SLOT_COPY.setChip(n), ok: true, title: SLOT_COPY.setChipTip(n) } : { label: SLOT_COPY.noSet, ok: false, title: SLOT_COPY.noSetTip }];
  if (herVideos(c).length) chips.push({ label: SLOT_COPY.videosChip, ok: true, title: SLOT_COPY.videosChipTip });
  const today = refChips(c, voices);
  chips.push(today[today.length - 1]);
  return chips;
}

/** Her page's meta line: a new character (no video, never used) reads "Not used yet"; else oneMeta. */
export const pageMeta = (videos: number, lastUsed: string | null | undefined, now: number): string =>
  !videos && !lastUsedWords(lastUsed, now) ? SLOT_COPY.notUsedYet : oneMeta(videos, lastUsed, now);

// ── the sheet ──

/** the sheet at 1440: rows of families — the heads row (her head turning · the expressions), the floor row
 *  (06 07 · 10 08 09 11 · 12 13); the phone's rows are characterSlots.SLOT_ROWS_PHONE */
export const SHEET_ROWS_DESKTOP: readonly (readonly (readonly number[])[])[] = [
  [SLOT_ROWS_DESKTOP.heads, SLOT_ROWS_DESKTOP.expressions],
  [SLOT_ROWS_DESKTOP.floor.slice(0, 2), SLOT_ROWS_DESKTOP.floor.slice(2, 6), SLOT_ROWS_DESKTOP.floor.slice(6)],
];
/** a tile's size at 1440, [width, height] (characters.css .ch-slot.sz-*) */
export const SLOT_SIZE_PX: Readonly<Record<SlotSize, readonly [number, number]>> = { head: [87, 116], bust: [187, 250], half: [150, 250], full: [92, 250] };

/** the five expression marks after 14 to 18's numbers: 24 × 24 strokes, drawn 10 px */
export const SLOT_MARK_PATHS: Readonly<Record<SlotMark, string>> = {
  smile: "M7.5 13.5c1.2 1.5 2.7 2.25 4.5 2.25s3.3-.75 4.5-2.25",
  left: "M19 12H5 M11 6l-6 6 6 6",
  right: "M5 12h14 M13 6l6 6-6 6",
  down: "M12 5v14 M6 13l6 6 6-6",
  upaway: "M7 17L17 7 M9 7h8v8",
};
/** the marks' svg: viewBox 0 0 24 24, no fill, currentColor, stroke 2.2, round caps and joins */
export const SLOT_MARK_STROKE = 2.2;
/** a slot's mark path, else null (only 14 to 18 carry one) */
export function slotMarkPath(n: number): string | null {
  const m = slotDef(n)?.mark;
  return m ? SLOT_MARK_PATHS[m] : null;
}

/** the sixteen mannequin renders in public/figures/mannequin/ (NN.webp — MQ1/MQ2; 03 is 02 mirrored, 09 is 10) */
export const FIGURE_NUMBERS: readonly number[] = [...new Set(SLOTS.map((s) => s.figure))].sort((a, b) => a - b);
/** an empty slot's figure as the classes of its `.ch-fig` element ("ch-fig f02 mir"); a man has none (the tile, its
 *  add mark and its number only) */
export function slotFigure(n: number, gender: WanGender = "woman"): string | null {
  const s = slotDef(n);
  if (!s || gender === "man") return null;
  return `ch-fig f${nnOf(s.figure)}${s.mirror ? " mir" : ""}`;
}

export type SlotState = "rest" | "uploading" | "failed";
export type SlotTile = {
  n: number;
  nn: string;
  name: string;
  size: SlotSize;
  asset: CharacterAsset | null;
  /** what the filled tile shows (the copy, else the original); null = empty */
  src: string | null;
  /** the tile's classes: ch-slot sz-{size} [empty] [is-up | is-fail] */
  cls: string;
  /** the tile's title: "{nn} · {name}" (+ " · uploading" / " · upload failed") */
  title: string;
  /** its button: "Add {nn} {name}" / "Open {nn} {name}" */
  aria: string;
  /** Options' aria-label on a filled tile ("Options for {nn} {name}"), else null */
  optAria: string | null;
  /** the empty tile's figure (slotFigure), else null (filled, uploading — the new picture shows — or a man) */
  figure: string | null;
  /** the expression mark's path (14–18), else null */
  mark: string | null;
};
/** One tile as drawn. Uploading = the new picture at 50 % with the bar (an empty slot or one being replaced); failed =
 *  the figure again with the red outline, add mark and number. */
export function slotTile(n: number, asset: CharacterAsset | null, opts: { state?: SlotState; gender?: WanGender } = {}): SlotTile {
  const s = slotDef(n);
  if (!s) throw new Error(`no slot ${n}`);
  const state = opts.state ?? "rest";
  const filled = !!asset;
  return {
    n,
    nn: s.nn,
    name: s.name,
    size: s.size,
    asset,
    src: asset ? slotPictureUrl(asset) : null,
    cls: `ch-slot sz-${s.size}${filled ? "" : " empty"}${state === "uploading" ? " is-up" : state === "failed" ? " is-fail" : ""}`,
    title: slotTitle(n) + (state === "uploading" ? SLOT_COPY.uploadingTip : state === "failed" ? SLOT_COPY.failedTip : ""),
    aria: filled ? SLOT_COPY.openAria(n) : SLOT_COPY.addAria(n),
    optAria: filled ? SLOT_COPY.optionsAria(n) : null,
    figure: filled || state === "uploading" ? null : slotFigure(n, opts.gender),
    mark: slotMarkPath(n),
  };
}

// ── several files at once ──

export type FilePlace =
  /** to slot n — `replace` only when the file was dropped on that filled tile */
  | { file: string; to: "slot"; n: number; replace: boolean }
  /** its number's slot was filled: to Extras under the slot's name, "{name} 2" (or 3…) — nothing is replaced by a name */
  | { file: string; to: "extras"; label: string; filled: number }
  /** no number (or one above 18): to Extras, asking for its label */
  | { file: string; to: "extras"; label: null; filled: null };
export type PlaceToast = { title: string; details: string[]; detail: string };

/** Where each file goes, by its name (characterSlots.slotOfFileName), in the order given; `filled` = her filled slots,
 *  `extrasLabels` = her extras' labels (a label is never given twice, case aside). A file whose slot this same drop already
 *  filled goes to Extras as if the slot had been filled before. `tile`: ONE file dropped on a tile takes that tile whatever
 *  its name (an empty one fills, a filled one is replaced) and says nothing; several files dropped on a tile follow the
 *  names. The toast: "{a} to their slots, {b} to Extras" (only the parts that are not zero), then a line per file that
 *  went to Extras because its slot was filled, then the files that need a label ("{file} needs a label." / "{k} files need a
 *  label."); null when nothing was placed. The caller filters the pictures first (SLOT_COPY.picturesOnly). */
export function placeFiles(
  names: readonly string[],
  filled: Iterable<number>,
  extrasLabels: readonly string[],
  opts: { tile?: number } = {},
): { places: FilePlace[]; toast: PlaceToast | null } {
  const taken = new Set(filled);
  if (names.length === 1 && opts.tile !== undefined && isSlot(opts.tile)) {
    return { places: [{ file: names[0], to: "slot", n: opts.tile, replace: taken.has(opts.tile) }], toast: null };
  }
  const labels = [...extrasLabels];
  const places: FilePlace[] = names.map((file) => {
    const n = slotOfFileName(file);
    if (n === null) return { file, to: "extras", label: null, filled: null };
    if (!taken.has(n)) {
      taken.add(n);
      return { file, to: "slot", n, replace: false };
    }
    // the slot's own picture holds the bare name, so the extra starts at "{name} 2"
    const name = nameOf(n);
    const label = nextSlotLabel(name, [...labels, name]);
    labels.push(label);
    return { file, to: "extras", label, filled: n };
  });
  if (!places.length) return { places, toast: null };
  const a = places.filter((p) => p.to === "slot").length;
  const details = places.flatMap((p) => (p.to === "extras" && p.filled !== null ? [SLOT_COPY.wentToExtras(p.filled, p.file, p.label)] : []));
  const ask = places.filter((p) => p.to === "extras" && p.filled === null);
  if (ask.length === 1) details.push(SLOT_COPY.needsLabel(ask[0].file));
  else if (ask.length > 1) details.push(SLOT_COPY.needLabels(ask.length));
  return { places, toast: { title: SLOT_COPY.placed(a, places.length - a), details, detail: details.join(" ") } };
}

// ── an extra's Put in a slot ──

/** the slot whose name an extra's label starts with ("Left profile 2" → 2; the longest name wins; the name must end at a
 *  word's end — "Left profiles" is none), else null */
export function slotMatchOf(label: string | null | undefined): number | null {
  const l = (label ?? "").trim().toLowerCase();
  let best: { n: number; len: number } | null = null;
  for (const s of SLOTS) {
    const name = s.name.toLowerCase();
    if (l.startsWith(name) && !/^[a-z0-9]/.test(l.slice(name.length)) && (!best || name.length > best.len)) best = { n: s.n, len: name.length };
  }
  return best?.n ?? null;
}

export type PickCell = { n: number; nn: string; filled: boolean; match: boolean; cls: string; title: string; aria: string };
/** the 6 × 3 grid of 01–18 in an extra's menu: a filled number on --m-sel (it swaps), an empty one dashed (`e`), the one its
 *  label matches in --m-btn (`hl`) */
export function putInSlotGrid(sa: SlotAssets, label: string | null | undefined): PickCell[] {
  const match = slotMatchOf(label);
  return SLOTS.map((s) => {
    const filled = !!sa.bySlot[s.n];
    return {
      n: s.n,
      nn: s.nn,
      filled,
      match: s.n === match,
      cls: `pn${filled ? "" : " e"}${s.n === match ? " hl" : ""}`,
      title: SLOT_COPY.putTip(s.n, filled),
      aria: SLOT_COPY.putAria(s.n),
    };
  });
}

// ── the lightbox ──

/** ← →: her filled slots in number order, then her extras in their row order (the strip shows them all) */
export const lightboxOrder = (sa: SlotAssets): CharacterAsset[] => [...filledSlots(sa).map((n) => sa.bySlot[n] as CharacterAsset), ...sa.extras];

/** the picture the ambient blurs behind her page and the list — her avatar (characterAvatar: slot 01's original, else
 *  her thumbnail), else her first picture on the page (lightboxOrder: a slot by number, then an extra; the original);
 *  null = no picture: the ambient off */
export const ambientPicture = (c: Pick<CharacterWithAssets, "assets" | "avatar_url">): string | null =>
  characterAvatar(c) ?? lightboxOrder(slotAssets(c))[0]?.url ?? null;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** the Added row: "11 November" (+ the year when it is not this year's); "" for no date */
export function addedOn(iso: string | null | undefined, now: number = Date.now()): string {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

// ── templates ──

/** a template picture's width / height, read from its stored file's name. The kit's pictures go up as
 *  "…/templates/kit-2026-11-13-<key>-<W>x<H>-<8 hex>.png" (scripts/references/import-kit.mts), so
 *  "kit-2026-11-13-bodies-2400x2070-0a1b2c3d.png" → 2400 / 2070. A name (or a URL: its last part, no query, no hash) that
 *  does not end "-<W>x<H>-<8 hex>.<ext>" (older sheets, "set-2026-11-10-face-0a1b2c3d.jpg") or a zero size → null (the
 *  template's own `ar` stands). */
export function templateRatioOf(nameOrUrl: string): number | null {
  const size = templateSizeOf(nameOrUrl);
  return size ? size[0] / size[1] : null;
}
/** a template picture's [width, height] in pixels, read from its stored file's name as templateRatioOf does; else null */
export function templateSizeOf(nameOrUrl: string): readonly [number, number] | null {
  const name = nameOrUrl.split("#")[0].split("?")[0].split("/").pop() ?? "";
  const m = /-(\d{1,5})x(\d{1,5})-[0-9a-f]{8}\.[a-z0-9]{2,5}$/i.exec(name);
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  return w > 0 && h > 0 ? [w, h] : null;
}

export type TemplateView = {
  key: string;
  name: string;
  slots: readonly number[];
  /** the numbers under its name: "08 09 11" (a template of all 18 would read "01–18") */
  nums: string;
  /** the numbers still missing, in its order */
  missing: string[];
  /** the dashed chips in place of the picture: the missing numbers, or the first five and "+N" when more than six */
  chips: string[];
  /** made and nothing missing: the picture and its Download */
  ready: boolean;
  url: string | null;
  /** the picture's width / height — from its file's name (templateRatioOf), else the template's own (SLOT_TEMPLATES) */
  ar: number;
  title: string;
  aria: string;
  downloadAria: string;
};
/** The templates in the order drawn, each with what it is still missing for her and its picture's ratio. Only
 *  SLOT_TEMPLATES' keys are read from `urls`: any other key there is ignored. */
export function templateViews(sa: SlotAssets, urls: Readonly<Record<string, string>> = {}): TemplateView[] {
  return SLOT_TEMPLATES.map((t) => {
    const all = t.slots.length === SLOT_COUNT;
    const missing = t.slots.filter((n) => !sa.bySlot[n]).map(nnOf);
    const url = urls[t.key] ?? null;
    return {
      key: t.key,
      name: t.name,
      slots: t.slots,
      nums: all ? SLOT_COPY.allNumbers : t.slots.map(nnOf).join(" "),
      missing,
      chips: missing.length > 6 ? [...missing.slice(0, 5), `+${missing.length - 5}`] : missing,
      ready: !missing.length && !!url,
      url,
      ar: (url ? templateRatioOf(url) : null) ?? t.ar,
      title: SLOT_COPY.templateTip(t.name, all ? SLOT_COPY.allWords : t.slots.map(nnOf).join(", ")),
      aria: SLOT_COPY.templateOpen(t.name),
      downloadAria: SLOT_COPY.templateDownload(t.name),
    };
  });
}
/** a character's templates (her slots + characters.templates) */
export const templatesFor = (c: Pick<CharacterWithAssets, "assets">): TemplateView[] => templateViews(slotAssets(c), templatesOf(c));
