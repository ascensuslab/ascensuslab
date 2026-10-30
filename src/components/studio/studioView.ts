// The Studio — the PURE view model (slice ST1, 2026-10-17 — design/handoff-studio-2026-10-17/CHANGES.md §2–§6, §8, §9;
// opus5-changes/2026-10-17-studio/st1/BRIEF.md). No React, no network: StudioPage / VideoMode / the prompt editor and
// scripts/studio-ui-golden.mts read it. Every string a user sees is here, verbatim from CHANGES (the few the design does
// not draw are marked "not drawn").
//   - the URL (§2): /studio?mode=video&reel={id}&for={character} · /studio?mode=carousel&photo={source}:{id}
//   - the inputs pane (§3): the clip's lines, the thumb rows per slot (§3.2), the slot menu (§3.7), the outfit lines
//   - the prompt pane (§4): the status block's states, the prompt's segments (the section headings, the @tokens with the
//     slot they point at, the edits marked against the prepared text), the settings per model, the price and Run
//   - the stage (§5) and the session strip; the phone's tabs (§9)
//   - what Run sends (§4.5 + the brief §2): ONE workflow run — `promptOverride` = the prompt as on the page, `analyze:
//     false` (Wan; Seedance skips every LLM step on an override), the character entry, the note as `extra`, the settings

import { EXTRA_ROLE, extraLabelOf, type CharacterAsset, type CharacterRole, type CharacterWithAssets, type JobRole } from "@/lib/characters";
import { runShortId } from "@/lib/displayIds";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { WAN_USD_PER_SECOND } from "@/lib/pricing";
import type { ProviderKeyStates } from "@/lib/providerKeys";
import { PROVIDERS, PROVIDER_IDS, type ProviderId } from "@/lib/providers";
import { MAX_PROPS, MAX_PROP_LABEL, propLabelOk } from "@/lib/wan/compose";
import { clock } from "@/components/trending/copy/copyModel";
import { rateOf } from "@/components/run/popoverView";
import type { OpenedLine } from "@/components/studio/fromRow";
import type { HerExtra } from "@/components/studio/imageView";
import {
  STUDIO_MODELS, assetsOf, forUseTag, herAssetOf, herPictureCount, prepCost, slotChoicesOf, studioModelOf, ROLES,
  type Picks, type RolePick, type SlotChoiceGroup, type StudioKey, type StudioModel, type TokenSlot,
} from "@/components/studio/prepareView";

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const STUDIO_COPY = {
  // §2 the mode row
  title: "Studio",
  modeLabel: "Studio mode",
  modes: { video: "Video", image: "Image", carousel: "Carousel" },
  startOver: "Start over",
  fromTrending: (handle: string, len: string, forName: string | null) => `From Trending · ${handle} · ${len}${forName ? ` · for ${forName}` : ""}`,
  fromHistory: (run: string | null, forName: string | null) => `From History${run ? ` · run ${run}` : ""}${forName ? ` · for ${forName}` : ""}`,
  /** not drawn: an upload's / a Library file's source line */
  fromUpload: (len: string, forName: string | null) => `Uploaded · ${len}${forName ? ` · for ${forName}` : ""}`,
  // §3.1 the clip
  clip: "Clip",
  change: "Change",
  pickClip: "Pick…",
  hoverPlays: "Hover plays it with sound",
  metaTrending: (network: string, len: string) => `From Trending · ${network} · ${len}`,
  metaHistory: (len: string) => `From History · ${len}`,
  /** not drawn */
  metaUpload: (len: string) => `Uploaded · ${len}`,
  trimmed: (cap: number) => `The clip was trimmed to ${cap} s. The original stays as it is.`,
  allIn: (s: number, model: string, cap: number) => `All ${s} s go in. ${model} takes up to ${cap} s.`,
  noClip: "No clip yet",
  noClipLine: "Trending · Saved · Library · History · Upload. Wan 3.0 takes up to 14 s.",
  preparingClip: "Copying the clip…",
  clipFailed: (why: string) => `The clip could not be brought in: ${why}`,
  // §3.2 her pictures
  character: "Character",
  pickCharacter: "Pick a character",
  noCharacters: "No characters yet — add one on Characters first.",
  charGone: "That character is not one of yours any more.",
  roles: { face: "Face", body: "Body", expressions: "Expressions", extra: "Extra" } as Record<CharacterRole, string>,
  more: (n: number) => (n > 0 ? `+${n}` : "+"),
  moreLabel: (n: number) => (n > 0 ? `${n} more of hers · Library… · Upload` : "Library… · Upload"),
  starBadge: "her default",
  /** OS1: a picture an opened run sent that is no longer in her set */
  fromRun: "from the run",
  thumbTip: (name: string, star: boolean, tag: string) => `${name} · ${star ? "★ her default · " : ""}${tag}`,
  voice: "Voice",
  voiceAdd: "Add a voice sample · 2–30 s · optional",
  /** not drawn: the voice sample in the slot */
  voiceRemove: "Remove",
  // §3.3 the outfit
  outfit: "Outfit",
  outfitOwn: "She keeps the clothes from the clip. No outfit picture goes in.",
  outfitNone: "No outfit picture: the prompt alone says what she wears.",
  outfitChanged: (tok: string) => `The outfit changed since Prepare: the prompt still dresses her from ${tok}. Prepare again, or edit it.`,
  // ST3 scope extension (Daniel: "in Studio I can't add misc items for Wan 3.0") — Wan only: the props, the background
  props: "Props",
  propsCount: (n: number) => `${n} of ${MAX_PROPS}`,
  propsLine: "Each goes in as its own @Image with its label, after the outfit and the background. Say in the note where it goes, by its label.",
  propsFull: `${MAX_PROPS} props: remove one to add another.`,
  propAdd: "Add a prop",
  propLabel: "Label",
  propLabelTip: "The label Wan reads next to the picture, e.g. the red cup. Click to edit.",
  propLabelBad: "Give it a short label (no @, one line).",
  propRemove: (label: string) => `Remove ${label}`,
  // EX2 (2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md "EX2"): her extras as toggles (Wan: the first props, ≤ 6
  // with them; Seedance: after the outfit)
  extras: "Extras",
  extrasCount: (n: number, max: number) => `${n} of ${max}`,
  extrasLine: {
    wan: "Each goes in as its own @Image with its label, after the outfit and the background and before the props. Say in the note where it goes, by its label.",
    seedance: "Each goes in as its own @Image after the outfit, named by its label.",
  } as Record<StudioKey, string>,
  extrasNone: "None of hers yet: a sheet, an angle, a tattoo — add them on her page.",
  herPage: "Her page",
  herExtraOn: (label: string, tok: string) => `${label} · goes in as ${tok} · click to leave it out`,
  herExtraOff: (label: string) => `${label} · click to send it`,
  /** Wan: the props and her extras share the 6 */
  refsFull: `${MAX_PROPS} in all, her extras and the props: leave one out to add another.`,
  extrasFull: (max: number) => `${max} extras: leave one out to add another.`,
  extraBadLabel: (label: string) => `${label} · Wan reads a label with no @ and on one line: rename it on her page.`,
  /** a slot holding another kind of hers (the row's tooltip, the chip): `her "Full sheet"`, `her body picture` */
  inSlot: (what: string, slot: string) => `${what} in the ${slot.toLowerCase()} slot`,
  background: "Background",
  bgModes: { keep: "Keep the clip's", pick: "Pick…" },
  bgKeep: "The clip's own background and light stay.",
  bgPick: "Pick a background from the Library.",
  bgPicked: (name: string) => `Picked · ${name}`,
  bgPickedLine: "She moves through this place: the clip's background is replaced.",
  // §3.4 the note
  note: "Note",
  notePlaceholder: "What should our copy do differently? Optional",
  // §3.5 the model
  model: "Model",
  modelLine: {
    wan: "Clips up to 14 s · $0.0612 / s on your key. Pictures go in as @Image1–4, the clip as @Video1.",
    seedance: "Clips up to 30 s · ≈ $0.30 / s at 720p on your key. The clip itself is not sent: Gemini watches it and the prompt carries it.",
  } as Record<StudioKey, string>,
  /** §9: the phone's shorter line (P-Studio-Video.dc.html) */
  modelLinePhone: { wan: "Clips up to 14 s · $0.0612 / s on your key.", seedance: "Clips up to 30 s · ≈ $0.30 / s at 720p on your key." } as Record<StudioKey, string>,
  modelSwitched: (from: string, to: string, price: string) => `Written for ${from}. Prepare again for ${to} (${price}), or edit it yourself.`,
  // §3.6 the clip picker
  pickerTitle: "Clip",
  // SV1 (2026-10-19): Saved beside Trending — the user's Saved reels, a folder menu over the grid
  sources: ["Trending", "Saved", "Library", "History", "Upload"] as const,
  pickerSubTrending: (name: string | null) => (name ? `Not made yet for ${name} · newest first` : "newest first"),
  pickerSub: "newest first",
  pickerFoot: "Wan 3.0 takes up to 14 s: a longer clip is trimmed from the start, as a copy. Seedance 2.5 takes up to 30 s.",
  cancel: "Cancel",
  useClip: "Use this clip",
  /** not drawn: an empty source */
  pickerEmpty: { Trending: "No reels left to make for her.", Saved: "No saved reels here yet — Save to… on any reel in Trending.", Library: "No clips in the Library.", History: "No clips in History yet.", Upload: "Drop a clip here, or choose one." } as Record<string, string>,
  uploadChoose: "Choose a file",
  // §3.7 the slot menu
  ofHers: (n: number) => `${n} of hers`,
  /** ST4: Body / Expressions can go without a picture (the face cannot — every Wan / Seedance job needs one) */
  noPicture: "No picture",
  noPictureMeta: "Nothing goes in; the pictures after it move up one.",
  emptyTile: (role: string) => `${role}: no picture goes in · pick one`,
  library: "Library…",
  upload: "Upload",
  // §4.1 the header
  prompt: "Prompt",
  chars: (n: number) => `${n.toLocaleString("en-US")} characters`,
  prepare: "Prepare",
  prepareAgain: "Prepare again",
  prepPrice: { wan: "≈ $0.01", seedance: "≈ $0.05" } as Record<StudioKey, string>,
  prepTip: (price: string) => `Gemini watches the clip and writes the prompt and the settings · ${price} on your key · never the video`,
  /** ST4 (Daniel: "a simple prompt should not use Gemini, not any LLM — just a script"): no price, never "free" */
  simple: "Simple prompt",
  simpleTip: "Written from your inputs by a script — no model. Edit it as you like.",
  /** the phone's action bar (Prepare and Run beside it): the short word; its label stays "Simple prompt" */
  simplePhone: "Simple",
  // §4.2 the status block
  before: "Prepare writes it from the clip, or type your own.",
  beforeNoClip: "Pick a clip first. Prepare writes the prompt from it, or type your own.",
  preparing: (m: string) => `Preparing with ${m}…`,
  prepared: (m: string, run: string, cost: string | null) => `Prepared with ${m} · run ${run}${cost ? ` · ${cost}` : ""} · `,
  openRun: "Open the run",
  edited: "Edited",
  revert: "Revert",
  notPrepared: "Not prepared",
  notPreparedWords: (w: string) => ` — ${w.replace(/[.\s]+$/, "")}. Nothing in the form changed.`,
  running: (run: string, m: string, cancelled: boolean) => `Sent as it reads · run ${run} · only ${m} is paid${cancelled ? "; the prepared run is cancelled" : ""}`,
  /** not drawn: a run that failed */
  runFailed: "Not made",
  // §4.3 the prompt
  placeholder: {
    wan: "Describe the copy, or press Prepare. Type @ to cite a picture: @Video1 the clip, @Image1 face, @Image2 body, @Image3 expressions, @Image4 outfit.",
    seedance: "Describe the copy, or press Prepare. Type @ to cite a picture: @Image 1 face, @Image 2 expressions, @Image 3 body, @Image 4 outfit, @Audio 1 the voice.",
  } as Record<StudioKey, string>,
  placeholderNoClip: "The prompt lands here.",
  placeholderPhone: "Describe the copy, or tap Prepare.",
  emptySlot: "No picture in this slot",
  slotName: { clip: "the clip", face: "Face", body: "Body", expressions: "Expressions", outfit: "Outfit", voice: "Voice" } as Record<TokenSlot, string>,
  // §4.4 the settings
  settings: "Settings",
  set: { resolution: "Resolution", duration: "Length", ratio: "Ratio", audio: "Sound", seed: "Seed" },
  auto: (s: number | null) => (s ? `Auto · ${s} s` : "Auto"),
  seconds: (s: number) => `${s} s`,
  on: "On",
  off: "Off",
  random: "random",
  onlyRatio: "9:16 · its only ratio",
  // §4.5 the price and Run
  breakdown: (res: string, s: number, rate: string) => `${res} · ${s} s × ${rate} · on your key`,
  // QP1 (2026-10-21): the dry run's model step was QUOTED on the user's key — Wan (exact): the rate × the seconds and the
  // quote's total; Seedance (the provider estimates it): the total first, then the seconds
  quotedBreakdown: (res: string, s: number, rate: string, total: string) => `${res} · ${rate} /s × ${s} s · quoted on your key ${total}`,
  quotedEstimate: (res: string, s: number, total: string) => `${res} · quoted on your key ${total} · ${s} s`,
  quotedTip: "Quoted on your key — the price your key pays.",
  fromClipTip: "Quoted on your key, estimated from the clip — part of the price is only known once it runs.",
  estimatedTip: "Quoted on your key — an estimate: the final charge comes from the run.",
  needsPrompt: " · Run needs a prompt",
  pickClipPrice: "Pick a clip to see the price.",
  run: "Run",
  runAgain: "Run again",
  runningBtn: "Running",
  runTip: "Run · ⌘⏎",
  overBalance: (balance: string, price: string) => `More than the ${balance} left on your key. This run needs ${price}.`,
  overBalancePhone: (balance: string) => `More than the ${balance} left on your key.`,
  topUp: "Top up on Costs",
  noKey: (m: string) => `No key for ${m} yet. Runs are paid on your own key.`,
  /** PK1: another provider's key (the analysis, the prompt writer, the GPU) — "No OpenRouter key yet. …" */
  noProviderKey: (provider: string) => `No ${provider} key yet. Runs are paid on your own key.`,
  connect: "Connect it on Costs",
  // §5 the stage
  stage: "Stage",
  stageSub: "The clip, until you run",
  sideBySide: "Side by side",
  runningSub: (run: string, m: string) => `run ${run} · ${m}`,
  doneSub: (name: string, run: string, len: string, res: string, cost: string | null) => `${name} · run ${run} · ${len} · ${res}${cost ? ` · ${cost}` : ""}`,
  original: "The original",
  /** ST4: the speaker on the stage's cards (a toggle, remembered in the draft; the clip tile follows it) */
  sound: "Sound",
  soundOn: "Sound on · click to mute",
  soundOff: "Sound off · click to unmute",
  hoverPlaysMuted: "Hover plays it, muted",
  openFull: "Open it full size",
  uses: (len: string, cap: number) => `${len} · uses 0:00–${clock(cap)}`,
  waitLine: "Her version lands next to it when you run.",
  runningCard: (m: string) => `${m} · running`,
  runningTime: (elapsed: string) => `${elapsed} · usually 2–3 min`,
  leaveLine: "You can leave the page: it lands in Feed and History too.",
  openHistory: "Open in History",
  reuse: "Reuse",
  reuseTip: "Put this run's inputs back on the page",
  download: "Download",
  dropTitle: "Drop a clip here",
  dropLine: "or bring one in. It plays here, and her version lands next to it after Run.",
  session: (n: number, running: number) => `This session · ${n} ${n === 1 ? "run" : "runs"}${running > 0 ? ` · ${running} running` : ""}`,
  allHistory: "All in History",
  sessionEmpty: "Your runs from this visit line up here.",
  // §8 Do manually
  doManually: "Do manually in the Studio",
  dmHint: (forName: string | null) => `Opens the Studio with this clip${forName ? `, for ${forName}` : ""}. It asks nothing here, and nothing is spent until you press Run there.`,
  /** not drawn: the row on a trending carousel post */
  /** PI1: `n` = the picture you look at (1-based); absent = the post's first, as before */
  dmHintPhoto: (forName: string | null, n?: number) => `Opens the Studio with ${n ? `picture ${n} of this post` : "this post's first photo"}${forName ? `, for ${forName}` : ""}. It asks nothing here, and nothing is spent until you press Run there.`,
  // §9 the phone
  paneLabel: "Studio panes",
  panes: { inputs: "Inputs", prompt: "Prompt", stage: "Stage" },
  phoneHistory: "History",
  phoneLeave: "You can leave: it lands in Feed and History too.",
  phoneWait: "Her version lands here when you run.",
} as const;

// ── the URL (§2) ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type StudioMode = "video" | "image" | "carousel";
export type PhotoSource = "upload" | "library" | "history" | "trending";
export type StudioParams = {
  mode: StudioMode; reel: string | null; for: string | null; photo: { source: PhotoSource; id: string } | null;
  /** OS1: an output's row (a generation id) or a workflow run → the draft built from it, exactly as sent (fromRow.ts) */
  from?: string | null;
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO_SOURCES: readonly PhotoSource[] = ["upload", "library", "history", "trending"];
/** the page's query → the hand-off (bad values dropped, never thrown) */
export function readStudioParams(search: string | URLSearchParams): StudioParams {
  const sp = typeof search === "string" ? new URLSearchParams(search) : search;
  const photoRaw = (sp.get("photo") ?? "").trim();
  const at = photoRaw.indexOf(":");
  const src = at > 0 ? photoRaw.slice(0, at).toLowerCase() : "";
  const pid = at > 0 ? photoRaw.slice(at + 1) : "";
  const photo = (PHOTO_SOURCES as readonly string[]).includes(src) && pid ? { source: src as PhotoSource, id: pid } : null;
  const modeRaw = (sp.get("mode") ?? "").toLowerCase();
  const mode: StudioMode = modeRaw === "image" ? "image" : modeRaw === "carousel" || (!modeRaw && photo) ? "carousel" : "video";
  const reel = (sp.get("reel") ?? "").trim();
  const forId = (sp.get("for") ?? "").trim().toLowerCase();
  const from = (sp.get("from") ?? "").trim().toLowerCase();
  return { mode, reel: reel && ITEM_ID_RE.test(reel) ? reel : null, for: UUID_RE.test(forId) ? forId : null, photo, ...(UUID_RE.test(from) ? { from } : {}) };
}
/** /studio?mode=video&reel={id}&for={character} (§8: Do manually) */
export function studioVideoHref(reelId: string, forId?: string | null): string {
  return `/studio?mode=video&reel=${encodeURIComponent(reelId)}${forId ? `&for=${encodeURIComponent(forId)}` : ""}`;
}
/** /studio?mode=carousel&photo={source}:{id} (§8: a trending carousel post — ST2 renders it) */
export function studioCarouselHref(source: PhotoSource, id: string, forId?: string | null): string {
  return `/studio?mode=carousel&photo=${encodeURIComponent(`${source}:${id}`)}${forId ? `&for=${encodeURIComponent(forId)}` : ""}`;
}
/** /studio?mode=image&photo={source}:{id}[&for={character}] (ST3 — the Image mode: a Qwen 2.1 swap by hand) */
export function studioImageHref(source: PhotoSource, id: string, forId?: string | null): string {
  return `/studio?mode=image&photo=${encodeURIComponent(`${source}:${id}`)}${forId ? `&for=${encodeURIComponent(forId)}` : ""}`;
}
export const modeHref = (mode: StudioMode): string => `/studio?mode=${mode}`;

// ── the clip (§3.1) ──────────────────────────────────────────────────────────────────────────────────────────────────
export type ClipSource = "trending" | "history" | "upload" | "library";
export type StudioClip = {
  /** our stored copy (the original — never re-encoded; a trim is a copy made at Prepare / Run) */
  url: string;
  /** its length; 0 = not read yet */
  seconds: number;
  poster: string | null;
  source: ClipSource;
  reelId?: string | null;
  handle?: string | null;
  network?: string | null;
  /** History: the run it came from (the source line's "run 3c90") */
  runId?: string | null;
};
const NETWORK_NAMES: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", telegram: "Telegram", youtube: "YouTube", x: "X" };
export const networkName = (n: string | null | undefined): string => {
  const k = (n ?? "").trim().toLowerCase();
  return NETWORK_NAMES[k] ?? (k ? k[0].toUpperCase() + k.slice(1) : "");
};
/** the seconds that go in: the chosen length, else the clip's length capped at the model's cap (a longer clip is cut
 *  from the start) — copyModel.sentSeconds' rounding */
export function sentSecondsOf(m: StudioModel, clipSeconds: number, duration: Duration): number {
  if (typeof duration === "number" && duration > 0) return duration;
  const s = Number.isFinite(clipSeconds) && clipSeconds > 0 ? clipSeconds : 0;
  return Math.round(Math.min(s, m.cap));
}
export const isOverCap = (m: StudioModel, clipSeconds: number): boolean => clipSeconds > m.cap + 0.05;
/** the clip's lines (§3.1): the handle, the meta, the trim line (ink when trimmed, mute otherwise) */
export function clipLinesOf(m: StudioModel, c: StudioClip): { handle: string; meta: string; trim: string; trimInk: boolean; usedPct: number } {
  const len = clock(c.seconds);
  const handle = c.handle ? (c.handle.startsWith("@") ? c.handle : `@${c.handle}`) : (c.url.split("/").pop() ?? "").split("?")[0];
  const meta = c.source === "trending" ? STUDIO_COPY.metaTrending(networkName(c.network) || "Trending", len) : c.source === "history" ? STUDIO_COPY.metaHistory(len) : STUDIO_COPY.metaUpload(len);
  const over = isOverCap(m, c.seconds);
  const s = Math.round(c.seconds);
  const trim = over ? STUDIO_COPY.trimmed(m.cap) : s > 0 ? STUDIO_COPY.allIn(s, m.label, m.cap) : "";
  const usedPct = over && c.seconds > 0 ? Math.round((m.cap / c.seconds) * 1000) / 10 : 100;
  return { handle, meta, trim, trimInk: over, usedPct };
}
/** the mode row's source line (§2) */
export function sourceLineOf(c: StudioClip | null, forName: string | null): string {
  if (!c) return "";
  const handle = c.handle ? (c.handle.startsWith("@") ? c.handle : `@${c.handle}`) : "";
  if (c.source === "trending") return STUDIO_COPY.fromTrending(handle, clock(c.seconds), forName);
  if (c.source === "history") return STUDIO_COPY.fromHistory(c.runId ? runShortId(c.runId) : null, forName);
  return STUDIO_COPY.fromUpload(clock(c.seconds), forName);
}

// ── her pictures (§3.2) ──────────────────────────────────────────────────────────────────────────────────────────────
/** the thumb widths per role at 56 high (face 40, body 52, expression sheets 84) and how many fit in the row */
export const THUMB_W: Record<CharacterRole, number> = { face: 40, body: 52, expressions: 84, extra: 56 };
export const THUMB_W_PHONE: Record<CharacterRole, number> = { face: 46, body: 60, expressions: 96, extra: 64 };
const VISIBLE: Record<CharacterRole, number> = { face: 4, body: 3, expressions: 2, extra: 3 };
export type Thumb = {
  key: string; url: string; assetId: string | null; star: boolean; on: boolean; title: string; width: number;
  /** EX2: another kind of hers in the slot — its own width on the phone */
  widthPhone?: number;
  /** OS1: the picture an opened run sent, no longer in her set (labelled "from the run") */
  fromRun?: boolean;
};
export type SlotRow = {
  role: CharacterRole; label: string; token: string; thumbs: Thumb[]; hidden: number; more: string; moreLabel: string;
  /** ST4: the slot holds no picture (its "No picture", or none of hers) — the dashed tile, no token */
  empty: boolean; emptyTitle: string;
};
/** EX2: a picture of hers in words when it sits in a slot of another kind (`her "Full sheet"`, `her body picture`), else
 *  null — the row's tooltip, the editor's chip (imageView's words for the Image mode) */
const CROSS_SAID: Record<CharacterRole, string> = { face: "her face picture", body: "her body picture", expressions: "her expression sheet", extra: "" };
export function crossSaidOf(slot: CharacterRole, a: CharacterAsset | null): string | null {
  if (!a || a.role === slot) return null;
  return a.role === EXTRA_ROLE ? `her "${extraLabelOf(a)}"` : CROSS_SAID[a.role];
}
/** EX2: a picture's thumb width at 56 high — its kind's (40 / 52 / 84), an extra's by its shape (40–84) */
export function pictureWidthOf(a: Pick<CharacterAsset, "role" | "width" | "height"> | null, slot: CharacterRole, phone = false): number {
  const base = phone ? THUMB_W_PHONE : THUMB_W;
  if (!a) return base[slot];
  if (a.role !== EXTRA_ROLE) return base[a.role];
  const h = phone ? 64 : 56;
  const ar = a.width && a.height ? a.width / a.height : 1;
  return Math.round(Math.min(phone ? 96 : 84, Math.max(phone ? 46 : 40, h * ar)));
}
/** one row per slot: her pictures of the role (★ first, then her order), the one in the slot always among the visible
 *  (a Library pick / an upload shows first; EX2 — a slot is a POSITION: a picture of hers of another kind shows first too,
 *  at its own width, said by what it is), `+N` = the rest of her pictures (the menu lists them all — EX1's rule) */
export function slotRowOf(m: StudioModel, c: CharacterWithAssets | null, role: CharacterRole, cur: RolePick | null | undefined, token?: string | null): SlotRow {
  const all = c ? assetsOf(c, role) : [];
  const star = all.find((a) => a.is_default) ?? null;
  const ordered = star ? [star, ...all.filter((a) => a !== star)] : all;
  const thumbs: Thumb[] = ordered.map((a) => ({
    key: a.id,
    url: a.url,
    assetId: a.id,
    star: a.is_default,
    on: !!cur && (cur.assetId ? cur.assetId === a.id : cur.url === a.url),
    title: STUDIO_COPY.thumbTip(a.label?.trim() || a.name?.trim() || STUDIO_COPY.roles[role], a.is_default, forUseTag(a.for_use ?? "")),
    width: THUMB_W[role],
  }));
  if (cur && !thumbs.some((t) => t.on)) {
    const her = herAssetOf(c, cur);
    const cross = crossSaidOf(role, her);
    if (her && cross) {
      // EX2: another kind of hers in this slot (her full sheet as the face): hers, shown first, by what it is
      thumbs.unshift({ key: her.id, url: her.url, assetId: her.id, star: false, on: true, width: pictureWidthOf(her, role), widthPhone: pictureWidthOf(her, role, true), title: `${STUDIO_COPY.inSlot(cross, STUDIO_COPY.roles[role])} · ${forUseTag(her.for_use ?? "")}` });
    } else {
      thumbs.unshift({
        key: `picked:${cur.url}`, url: cur.url, assetId: null, star: false, on: true, width: THUMB_W[role],
        title: cur.fromRun ? `${cur.name ?? STUDIO_COPY.roles[role]} · ${STUDIO_COPY.fromRun}` : STUDIO_COPY.thumbTip(cur.name ?? STUDIO_COPY.roles[role], false, cur.forUse || "any"),
        ...(cur.fromRun ? { fromRun: true } : {}),
      });
    }
  }
  // ST4: an empty slot draws a dashed tile first — one thumb fewer fits beside it
  const empty = !cur;
  const cap = VISIBLE[role] - (empty ? 1 : 0);
  let shown = thumbs.slice(0, cap);
  const sel = thumbs.find((t) => t.on);
  if (sel && !shown.includes(sel)) shown = [...shown.slice(0, cap - 1), sel];
  // EX2: `+N` = her pictures not on the row (every kind — the menu lists them all)
  const hidden = Math.max(0, herPictureCount(c) - shown.filter((t) => t.assetId).length);
  const tok = token === undefined ? ((m.tokens as Partial<Record<CharacterRole, string>>)[role] ?? "") : (token ?? "");
  return { role, label: STUDIO_COPY.roles[role], token: empty ? "" : tok, thumbs: shown, hidden, more: STUDIO_COPY.more(hidden), moreLabel: STUDIO_COPY.moreLabel(hidden), empty, emptyTitle: STUDIO_COPY.emptyTile(STUDIO_COPY.roles[role]) };
}
/** the slot menu (§3.7; EX2 — a slot is a POSITION): ALL her pictures, grouped (prepareView.slotChoicesOf: the slot's own
 *  kind ★ first, the other two kinds, her extras by label — EX1's menu, shared with the Image mode), then No picture (Body
 *  / Expressions; the Face is required in Video — Daniel: "face is required in video swap"), Library…, Upload */
export function slotMenuOf(m: StudioModel, c: CharacterWithAssets | null, role: JobRole, cur: RolePick | null | undefined, token?: string | null): {
  title: string; token: string; count: string; groups: SlotChoiceGroup[];
  /** ST4: the "No picture" row (Body / Expressions; null for the face — it is required) */
  none: { label: string; meta: string; on: boolean } | null;
} {
  const none = role === "face" ? null : { label: STUDIO_COPY.noPicture, meta: STUDIO_COPY.noPictureMeta, on: !cur };
  return {
    title: STUDIO_COPY.roles[role],
    token: token === undefined ? ((m.tokens as Partial<Record<CharacterRole, string>>)[role] ?? "") : (token ?? ""),
    count: STUDIO_COPY.ofHers(herPictureCount(c)),
    groups: slotChoicesOf(c, role, cur),
    none,
  };
}
/** the roles in the inputs pane's order (Face · Body · Expressions — the same for both models; only the tokens differ) */
export const SLOT_ROLES: readonly JobRole[] = ROLES;

// ── the settings (§4.4) ──────────────────────────────────────────────────────────────────────────────────────────────
export type Duration = "auto" | number;
export type Settings = { resolution: string; duration: Duration; ratio: string; audio: boolean; seed: string };
export const DEFAULT_SETTINGS: Record<StudioKey, Settings> = {
  wan: { resolution: "480p", duration: "auto", ratio: "adaptive", audio: true, seed: "" },
  seedance: { resolution: "720p", duration: "auto", ratio: "9:16", audio: true, seed: "" },
};
export const SETTING_OPTIONS = {
  wan: {
    resolution: ["480p", "720p", "1080p"],
    duration: ["auto", 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as Duration[],
    ratio: ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"],
  },
  seedance: {
    resolution: ["480p", "720p", "1080p"],
    duration: ["auto", ...Array.from({ length: 27 }, (_, i) => i + 4)] as Duration[],
    ratio: ["9:16"],
  },
} as const;
export type SettingKey = keyof Settings;
export type SettingRow = { key: SettingKey; label: string; value: string; menu: boolean; options: { value: string; label: string }[]; edited: boolean };
const durLabel = (d: Duration, autoSeconds: number | null) => (d === "auto" ? STUDIO_COPY.auto(autoSeconds) : STUDIO_COPY.seconds(d));
/** the grid's rows (Wan five, Seedance three with the fixed ratio line); `prepared` marks a changed setting */
export function settingsRows(m: StudioModel, s: Settings, autoSeconds: number | null, prepared: Settings | null): SettingRow[] {
  const ed = (k: SettingKey) => !!prepared && String(prepared[k]) !== String(s[k]);
  const o = SETTING_OPTIONS[m.key];
  const rows: SettingRow[] = [
    { key: "resolution", label: STUDIO_COPY.set.resolution, value: s.resolution, menu: true, options: o.resolution.map((v) => ({ value: v, label: v })), edited: ed("resolution") },
    { key: "duration", label: STUDIO_COPY.set.duration, value: durLabel(s.duration, autoSeconds), menu: true, options: o.duration.map((v) => ({ value: String(v), label: durLabel(v, autoSeconds) })), edited: ed("duration") },
  ];
  if (m.key === "wan") {
    rows.push(
      { key: "ratio", label: STUDIO_COPY.set.ratio, value: s.ratio, menu: true, options: o.ratio.map((v) => ({ value: v, label: v })), edited: ed("ratio") },
      { key: "audio", label: STUDIO_COPY.set.audio, value: s.audio ? STUDIO_COPY.on : STUDIO_COPY.off, menu: true, options: [{ value: "true", label: STUDIO_COPY.on }, { value: "false", label: STUDIO_COPY.off }], edited: ed("audio") },
      { key: "seed", label: STUDIO_COPY.set.seed, value: s.seed.trim() || STUDIO_COPY.random, menu: true, options: [], edited: ed("seed") },
    );
  } else {
    rows.push({ key: "ratio", label: STUDIO_COPY.set.ratio, value: STUDIO_COPY.onlyRatio, menu: false, options: [], edited: false });
  }
  return rows;
}
/** a prepared answer's model inputs → the page's settings (the duration stays the page's: Prepare's "auto" is the clip's
 *  length, which the Length row already says) */
export function settingsFromPrepared(m: StudioModel, cur: Settings, inputs: Record<string, unknown>): Settings {
  const out: Settings = { ...cur };
  if (typeof inputs.resolution === "string" && (SETTING_OPTIONS[m.key].resolution as readonly string[]).includes(inputs.resolution.toLowerCase())) out.resolution = inputs.resolution.toLowerCase();
  if (m.key === "wan") {
    if (typeof inputs.ratio === "string" && (SETTING_OPTIONS.wan.ratio as readonly string[]).includes(inputs.ratio)) out.ratio = inputs.ratio;
    if (typeof inputs.audio === "boolean") out.audio = inputs.audio;
    out.seed = typeof inputs.seed === "number" && Number.isFinite(inputs.seed) && inputs.seed >= 0 ? String(Math.round(inputs.seed)) : "";
  }
  return out;
}

// ── the price (§4.5, prices.md) ──────────────────────────────────────────────────────────────────────────────────────
/** the model's own rate per output second at a resolution, until the route's dry run answers (§12.1: the breakdown
 *  follows the model table): Wan = pricing.ts's table; Seedance = the catalog's estimated rows (≈, the 720p one ≈ $0.30) */
export const FALLBACK_RATE: Record<StudioKey, Record<string, number>> = {
  wan: { ...WAN_USD_PER_SECOND },
  seedance: { "480p": 0.13971204, "720p": 0.300456, "1080p": 0.591364559916 },
};
/** Seedance's per-second price is an estimate (billed by video tokens) → "≈ $0.30"; Wan's is exact → "$0.0612" */
export const RATE_IS_ESTIMATE: Record<StudioKey, boolean> = { wan: false, seedance: true };
/** the model step's rate from the dry run's estimate steps (the one paid step; "480P · $0.0612 /s × 14 s ≈ …" — a quoted
 *  step keeps its rate in the words: "720P · $0.126 /s × 14 s · quoted on your key $1.76") */
export function rateFromEstimate(steps: readonly { kind: string; usd: number; text: string }[] | null | undefined): number | null {
  const s = (steps ?? []).find((x) => x.kind === "model" && x.usd > 0);
  const r = s ? rateOf(s.text) : null;
  return r && /^\/\s*s/i.test(r.unit) ? r.usd : null;
}
/** QP1 (2026-10-21): what the dry run says of its model step's price — quoted on the user's key (`estimated` = the
 *  provider estimates it, the quote's ≈; `partial` = part of it only known once it runs: "estimated from the clip"); null =
 *  the price list's figure (not quoted) */
export type RateQuote = { estimated: boolean; partial: boolean };
export function quoteFromEstimate(steps: readonly { kind: string; usd: number; text: string; quoted?: boolean; partial?: boolean }[] | null | undefined): RateQuote | null {
  const s = (steps ?? []).find((x) => x.kind === "model" && x.usd > 0);
  if (!s || s.quoted !== true) return null;
  return { estimated: /quoted on your key ≈/.test(s.text) || s.partial === true, partial: s.partial === true };
}
/** "$0.0612" (exact: three significant digits, at least two decimals) · "≈ $0.30" (an estimate: cents) */
export function rateText(usd: number, estimate: boolean): string {
  if (estimate) return `≈ $${usd.toFixed(2)}`;
  let s = usd >= 1 ? usd.toFixed(2) : String(Number(usd.toPrecision(3)));
  if (!s.includes(".")) s += ".00";
  else if (s.split(".")[1].length < 2) s += "0";
  return `$${s}`;
}
/** "≈ $0.86" (never a zero) */
export const approxUsd = (usd: number): string | null => {
  const c = Math.round((Number.isFinite(usd) ? usd : 0) * 100);
  return c > 0 ? `≈ $${(c / 100).toFixed(2)}` : null;
};
export type PriceView = { seconds: number; rate: number; usd: number; breakdown: string; runPrice: string | null; quoted?: boolean; tip?: string };
/** "$1.26" — a quoted exact total (cents) */
const exactUsd = (usd: number): string | null => {
  const c = Math.round((Number.isFinite(usd) ? usd : 0) * 100);
  return c > 0 ? `$${(c / 100).toFixed(2)}` : null;
};
/** the footer's breakdown and Run's estimate: seconds × the model's rate at the resolution, on the key (only the model is
 *  paid: Run switches the analysis off). No clip → "Pick a clip to see the price."; no prompt → "… · Run needs a prompt".
 *  QP1 (2026-10-21): `quote` (the dry run's model step was quoted on the user's key — quoteFromEstimate) → the quoted
 *  words: Wan "720p · $0.126 /s × 10 s · quoted on your key $1.26" (Run "$1.26"); the provider's estimate (Seedance)
 *  "720p · quoted on your key ≈ $1.27 · 7 s" (the tooltip "estimated from the clip" when partial). The rate is the
 *  quote's per second over the dry run's stand-in length; FALLBACK_RATE stays for the first paint only. */
export function priceOf(m: StudioModel, o: { clipSeconds: number | null; settings: Settings; rate: number | null; hasPrompt: boolean; quote?: RateQuote | null }): PriceView {
  if (o.clipSeconds === null) return { seconds: 0, rate: 0, usd: 0, breakdown: STUDIO_COPY.pickClipPrice, runPrice: null };
  const seconds = sentSecondsOf(m, o.clipSeconds, o.settings.duration);
  const rate = o.rate ?? FALLBACK_RATE[m.key][o.settings.resolution] ?? 0;
  const usd = seconds * rate;
  const q = o.rate !== null && o.quote ? o.quote : null;
  if (q) {
    const approx = approxUsd(usd);
    const total = q.estimated ? approx : exactUsd(usd);
    const line = q.estimated
      ? STUDIO_COPY.quotedEstimate(o.settings.resolution, seconds, approx ?? "")
      : STUDIO_COPY.quotedBreakdown(o.settings.resolution, seconds, rateText(rate, false), total ?? "");
    const tip = q.partial ? STUDIO_COPY.fromClipTip : q.estimated ? STUDIO_COPY.estimatedTip : STUDIO_COPY.quotedTip;
    return { seconds, rate, usd, breakdown: o.hasPrompt ? line : line + STUDIO_COPY.needsPrompt, runPrice: total, quoted: true, tip };
  }
  const line = STUDIO_COPY.breakdown(o.settings.resolution, seconds, rateText(rate, RATE_IS_ESTIMATE[m.key]));
  return { seconds, rate, usd, breakdown: o.hasPrompt ? line : line + STUDIO_COPY.needsPrompt, runPrice: approxUsd(usd) };
}
export type Refusal = { kind: "balance" | "nokey"; text: string; phone: string; action: string; href: string };

/** PK1 (2026-10-30 — docs/PROVIDER_KEYS.md): what each Studio mode runs on — the Video and the Carousel the media key +
 *  the LLM key (the analysis / the photo reading), the Image's Qwen swap the LLM key (the prompt writer) + the GPU key,
 *  an edit model the media key + the LLM key. */
export const STUDIO_PROVIDERS = {
  video: ["atlas", "openrouter"],
  carousel: ["atlas", "openrouter"],
  swap: ["openrouter", "runpod"],
  edit: ["atlas", "openrouter"],
} as const satisfies Record<string, readonly ProviderId[]>;

/** The providers among `need` with no usable key in the shell's states (no active key; a RunPod key without an endpoint
 *  id), registry order; unknown states (outside the shell) → none. */
export function missingProvidersOf(states: ProviderKeyStates | null | undefined, need: readonly ProviderId[]): ProviderId[] {
  if (!states) return [];
  return PROVIDER_IDS.filter((p) => need.includes(p)).filter((p) => {
    const active = states[p].keys.find((k) => k.active);
    return !active || (PROVIDERS[p].needsEndpoint && !Object.keys(active.extra?.endpoints ?? {}).length);
  });
}

/** The refusal for the first missing key that is not the media key's (that one keeps its own words), else null. */
export function providerKeyRefusal(missing: readonly ProviderId[] | undefined): Refusal | null {
  const p = (missing ?? []).find((x) => x !== "atlas");
  if (!p) return null;
  const text = STUDIO_COPY.noProviderKey(PROVIDERS[p].name);
  return { kind: "nokey", text, phone: text, action: STUDIO_COPY.connect, href: "/credits" };
}

/** §4.5 "Refused": no key → Connect it on Costs; over the balance → Top up on Costs; else null. PK1: `missing` = the other
 *  providers' keys the mode needs (missingProvidersOf) — refused the same way, the provider named. */
export function refusalOf(m: StudioModel, o: { hasKey: boolean; balance: { usd: number; text: string } | null; usd: number; missing?: readonly ProviderId[] }): Refusal | null {
  if (!o.hasKey) return { kind: "nokey", text: STUDIO_COPY.noKey(m.label), phone: STUDIO_COPY.noKey(m.label), action: STUDIO_COPY.connect, href: "/credits" };
  const other = providerKeyRefusal(o.missing);
  if (other) return other;
  const price = approxUsd(o.usd);
  if (o.balance && price && o.usd > o.balance.usd + 1e-9) {
    return { kind: "balance", text: STUDIO_COPY.overBalance(o.balance.text, price), phone: STUDIO_COPY.overBalancePhone(o.balance.text), action: STUDIO_COPY.topUp, href: "/credits" };
  }
  return null;
}

// ── the status block (§4.2) ──────────────────────────────────────────────────────────────────────────────────────────
/** the named steps of a preparation (CHANGES §4.2) and the run steps each one covers; the model in a name is the step's
 *  own (the run view's title after " · ", else the definition's — the golden pins both) */
export const PREP_STEPS: Record<StudioKey, { base: string; model?: string; keys: string[] }[]> = {
  wan: [
    { base: "Measure the clip", keys: ["measure"] },
    { base: "Characters", keys: ["who"] },
    { base: "Analyze the clip", model: "Gemini 3.8 Flash", keys: ["whoMessage", "analysis", "checkWho", "merge"] },
    { base: "Assemble the prompt", keys: ["prompt"] },
  ],
  seedance: [
    { base: "Describe", model: "Gemini 3.5 Flash", keys: ["measure", "who", "plan", "describe"] },
    { base: "Transcribe", keys: ["transcribeA", "transcribeB", "transcriptAgree", "transcribeTiebreak", "transcriptPick"] },
    { base: "Observe", keys: ["observe", "listen"] },
    { base: "Brief", keys: ["briefMessage", "brief", "briefCheck", "briefRepair"] },
    { base: "Write", keys: ["writeMessage", "write", "patches", "check", "settings"] },
  ],
};
export type StepLine = { text: string; state: "done" | "current" | "waiting" };
const DONE_LIKE = new Set(["done", "skipped"]);
/** the preparing line's steps: done "✓" (mute), the current one "…" (ink), the waiting ones (faint) */
export function prepStepsOf(m: StudioModel, steps: readonly { key: string; title: string; status: string }[] | null): StepLine[] {
  return stepLinesOf(PREP_STEPS[m.key], steps);
}
/** the named groups of a preparation → its lines (prepStepsOf's rule; the Image mode's groups too — ST3) */
export function stepLinesOf(groups: readonly { base: string; model?: string; keys: string[] }[], steps: readonly { key: string; title: string; status: string }[] | null): StepLine[] {
  const byKey = new Map((steps ?? []).map((s) => [s.key, s]));
  let current = -1;
  const states = groups.map((g) => {
    const mine = g.keys.map((k) => byKey.get(k)).filter((x): x is NonNullable<typeof x> => !!x);
    return mine.length > 0 && mine.every((s) => DONE_LIKE.has(s.status));
  });
  current = states.findIndex((d) => !d);
  return groups.map((g, i) => {
    const llm = g.model ? (g.keys.map((k) => byKey.get(k)?.title ?? "").find((t) => t.includes(" · "))?.split(" · ").pop() ?? g.model) : null;
    const name = llm ? `${g.base} · ${llm}` : g.base;
    const state: StepLine["state"] = states[i] ? "done" : i === current ? "current" : "waiting";
    return { text: state === "done" ? `${name} ✓` : state === "current" ? `${name}…` : name, state };
  });
}

export type PreparedState = {
  runId: string;
  model: StudioKey;
  /** the prompt as Prepare wrote it (the edits are marked against it; Revert puts it back) */
  text: string;
  cost: number;
  notes: string[];
  /** the clip the run measured (a trimmed copy when over the cap) and the clip it was asked with */
  clipUsed: string | null;
  clipAsked: string;
  /** the outfit it dressed her in ("pick:<id>" · "own" · "none") — a change adds the note */
  outfitSig: string;
  settings: Settings;
  /** the run was cancelled (Run went, Start over, a new Prepare) */
  cancelled?: boolean;
};
export type PrepPhase = { state: "idle" } | { state: "preparing"; runId: string; model: StudioKey; steps: StepLine[] } | { state: "failed"; words: string; runId: string | null };
export type StatusView =
  | { kind: "before"; text: string }
  | { kind: "preparing"; text: string; steps: StepLine[] }
  | { kind: "prepared"; text: string; runId: string; href: string; edited: boolean; notes: { text: string; ink: boolean }[] }
  | { kind: "failed"; head: string; words: string; runId: string | null; href: string | null }
  | { kind: "running"; text: string }
  | { kind: "runFailed"; head: string; words: string; href: string }
  /** OS1: the draft was opened from a run — `Opened from run 4b6e · exactly as sent · Open the run` + the muted notes */
  | { kind: "opened"; line: OpenedLine };
export const runHref = (id: string): string => `/history/${encodeURIComponent(id)}`;
/** the status block (§4.2) from the page's state */
export function statusOf(o: {
  model: StudioModel;
  hasClip: boolean;
  prep: PrepPhase;
  prepared: PreparedState | null;
  edited: boolean;
  outfitSig: string;
  running: { runId: string; cancelledPrepared: boolean } | null;
  runFailed: { runId: string; words: string } | null;
  /** OS1: the opened run's line (fromRow.openedLineOf) — after a preparation's line, before the "before" words */
  opened?: OpenedLine | null;
}): StatusView {
  const { model: m } = o;
  if (o.running) return { kind: "running", text: STUDIO_COPY.running(runShortId(o.running.runId), m.label, o.running.cancelledPrepared) };
  if (o.prep.state === "preparing") return { kind: "preparing", text: STUDIO_COPY.preparing(studioModelOf(o.prep.model)?.label ?? m.label), steps: o.prep.steps };
  if (o.prep.state === "failed") return { kind: "failed", head: STUDIO_COPY.notPrepared, words: STUDIO_COPY.notPreparedWords(o.prep.words), runId: o.prep.runId, href: o.prep.runId ? runHref(o.prep.runId) : null };
  if (o.runFailed) return { kind: "runFailed", head: STUDIO_COPY.runFailed, words: ` — ${o.runFailed.words}`, href: runHref(o.runFailed.runId) };
  if (o.prepared) {
    const pm = studioModelOf(o.prepared.model) ?? m;
    const notes: { text: string; ink: boolean }[] = o.prepared.notes.map((t) => ({ text: t, ink: false }));
    if (pm.key !== m.key) notes.push({ text: STUDIO_COPY.modelSwitched(pm.label, m.label, STUDIO_COPY.prepPrice[m.key]), ink: true });
    else if (o.outfitSig !== o.prepared.outfitSig) notes.push({ text: STUDIO_COPY.outfitChanged(pm.tokens.outfit), ink: true });
    return { kind: "prepared", text: STUDIO_COPY.prepared(pm.label, runShortId(o.prepared.runId), prepCost(o.prepared.cost)), runId: o.prepared.runId, href: runHref(o.prepared.runId), edited: o.edited, notes };
  }
  if (o.opened) return { kind: "opened", line: o.opened };
  return { kind: "before", text: o.hasClip ? STUDIO_COPY.before : STUDIO_COPY.beforeNoClip };
}

// ── the prompt (§4.3) ────────────────────────────────────────────────────────────────────────────────────────────────
/** @Video1, @Image1…12 (Wan — @Image5 on are the background and the props, ST3's scope extension; the editor finds
 *  their pictures by token text) · @Image 1…4, @Audio 1 (Seedance) */
/** Wan's / Seedance's @tokens, and the Image workflow's <imageN> tags (Daniel, 2026-10-17: "that's how Qwen works, so make sure
 *  that also has a connection just like @Image for Wan") — a <imageN> has no static slot; ImageMode maps it by text (byTok) */
/** AR2 (2026-10-24): + Grok Imagine Image 2.0's <IMAGE_0>…<IMAGE_4> (its schema's own citations, 0-based) */
/** EX2 (2026-10-25): @Image 1…30 — Seedance's own cap (its references after the outfit are her extras); Wan's go to 12 */
export const TOKEN_RE = /@(?:Video1|Image ?(?:30|[12][0-9]|[1-9])|Audio ?1)(?![0-9A-Za-z])|<image(?:1[0-2]|[1-9])>|<IMAGE_[0-9]>/g;
/** the slot a token points at (by its spelling: Wan's without a space, Seedance's with one — their citation orders differ) */
export function slotOfToken(tok: string): TokenSlot | null {
  const t = tok.trim();
  if (t === "@Video1") return "clip";
  if (/^@Audio ?1$/.test(t)) return "voice";
  const wan = /^@Image([1-4])$/.exec(t);
  if (wan) return (["face", "body", "expressions", "outfit"] as const)[Number(wan[1]) - 1];
  const sd = /^@Image ([1-4])$/.exec(t);
  if (sd) return (["face", "expressions", "body", "outfit"] as const)[Number(sd[1]) - 1];
  return null;
}
/** the section headings: the text's own section names at the start of a paragraph ("Task:", "References:", "Shot list:" —
 *  an upper-case start, no "@", ≤ 80 characters, then ":" and a space / a line end) */
export function headingRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  const re = /(^|\n\n|^\s*\n)([A-Z][^:\n@]{0,79}:)(?=[ \n]|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index + m[1].length;
    out.push([start, start + m[2].length]);
    if (re.lastIndex === m.index) re.lastIndex++;
  }
  return out;
}
/** the ranges of `cur` that differ from `prep` (the prefix and suffix they share, then a word-level LCS of the middle) */
export function markRanges(prep: string, cur: string): [number, number][] {
  if (prep === cur) return [];
  let p = 0;
  const max = Math.min(prep.length, cur.length);
  while (p < max && prep[p] === cur[p]) p++;
  let q = 0;
  while (q < max - p && prep[prep.length - 1 - q] === cur[cur.length - 1 - q]) q++;
  const a = prep.slice(p, prep.length - q);
  const b = cur.slice(p, cur.length - q);
  if (!b) return [];
  if (!a) return [[p, p + b.length]];
  const tok = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];
  const A = tok(a);
  const B = tok(b);
  if (A.length * B.length > 4_000_000) return [[p, p + b.length]];
  // LCS table over the tokens (the middle only — the edit's neighbourhood)
  const n = A.length;
  const mlen = B.length;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(mlen + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = mlen - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const keep = new Array<boolean>(mlen).fill(false);
  for (let i = 0, j = 0; i < n && j < mlen; ) {
    if (A[i] === B[j]) {
      keep[j] = true;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const out: [number, number][] = [];
  let at = p;
  for (let j = 0; j < mlen; j++) {
    const len = B[j].length;
    if (!keep[j]) {
      const last = out[out.length - 1];
      if (last && last[1] === at) last[1] = at + len;
      else out.push([at, at + len]);
    }
    at += len;
  }
  // a lone whitespace mark says nothing; a mark is words — two marks with only spaces between them are one
  const words = out.filter(([s, e]) => /\S/.test(cur.slice(s, e)));
  const merged: [number, number][] = [];
  for (const r of words) {
    const last = merged[merged.length - 1];
    if (last && !/\S/.test(cur.slice(last[1], r[0]))) last[1] = r[1];
    else merged.push([r[0], r[1]]);
  }
  return merged;
}
export type Seg =
  | { kind: "text"; text: string; mark: boolean; head: boolean }
  | { kind: "tok"; text: string; slot: TokenSlot | null; mark: boolean };
/** the prompt → its segments: the headings (styled), the tokens (chips), the marked edits; joined they are the text */
export function segmentsOf(text: string, prepared: string | null): Seg[] {
  const heads = headingRanges(text);
  const marks = prepared === null ? [] : markRanges(prepared, text);
  const toks: [number, number][] = [];
  for (const m of text.matchAll(TOKEN_RE)) toks.push([m.index!, m.index! + m[0].length]);
  const inR = (rs: [number, number][], i: number) => rs.some(([s, e]) => i >= s && i < e);
  const out: Seg[] = [];
  let i = 0;
  while (i < text.length) {
    const t = toks.find(([s]) => s === i);
    if (t) {
      const [s, e] = t;
      out.push({ kind: "tok", text: text.slice(s, e), slot: slotOfToken(text.slice(s, e)), mark: marks.some(([ms, me]) => ms < e && me > s) });
      i = e;
      continue;
    }
    const mark = inR(marks, i);
    const head = inR(heads, i);
    let j = i + 1;
    while (j < text.length && inR(marks, j) === mark && inR(heads, j) === head && !toks.some(([s]) => s === j)) j++;
    const last = out[out.length - 1];
    if (last && last.kind === "text" && last.mark === mark && last.head === head) last.text += text.slice(i, j);
    else out.push({ kind: "text", text: text.slice(i, j), mark, head });
    i = j;
  }
  return out;
}

// ── the stage (§5) ───────────────────────────────────────────────────────────────────────────────────────────────────
export type StageRun = {
  runId: string;
  model: StudioKey;
  status: "running" | "done" | "failed";
  startedAt: number;
  /** the output (done) */
  video: string | null;
  error: string | null;
  characterName: string;
  resolution: string;
  seconds: number;
  usd: number;
  clip: { url: string; poster: string | null; seconds: number } | null;
};
export type StageView =
  | { kind: "drop" }
  | { kind: "clip"; title: string; sub: string }
  | { kind: "running"; title: string; sub: string; card: string; time: string }
  | { kind: "done"; title: string; sub: string }
  | { kind: "failed"; title: string; sub: string; words: string };
export function stageOf(o: { model: StudioModel; hasClip: boolean; run: StageRun | null; now: number }): StageView {
  const r = o.run;
  if (r) {
    const rm = studioModelOf(r.model) ?? o.model;
    const run = runShortId(r.runId);
    if (r.status === "running") return { kind: "running", title: STUDIO_COPY.stage, sub: STUDIO_COPY.runningSub(run, rm.label), card: STUDIO_COPY.runningCard(rm.label), time: STUDIO_COPY.runningTime(clock((o.now - r.startedAt) / 1000)) };
    if (r.status === "done") return { kind: "done", title: STUDIO_COPY.sideBySide, sub: STUDIO_COPY.doneSub(r.characterName, run, clock(r.seconds), r.resolution, r.usd > 0 ? `$${r.usd.toFixed(2)}` : null) };
    return { kind: "failed", title: STUDIO_COPY.stage, sub: STUDIO_COPY.runningSub(run, rm.label), words: r.error ?? "" };
  }
  if (!o.hasClip) return { kind: "drop" };
  return { kind: "clip", title: STUDIO_COPY.stage, sub: STUDIO_COPY.stageSub };
}
export type SessionTile = { runId: string; title: string; thumb: string | null; current: boolean; running: boolean };
/** the session strip: the runs started here this visit, newest first; the current one ringed, a running one blurred */
export function sessionOf(runs: readonly StageRun[], currentId: string | null): { head: string; tiles: SessionTile[] } {
  const sorted = [...runs].sort((a, b) => b.startedAt - a.startedAt);
  const running = sorted.filter((r) => r.status === "running").length;
  return {
    head: STUDIO_COPY.session(sorted.length, running),
    tiles: sorted.map((r) => ({
      runId: r.runId,
      title: `run ${runShortId(r.runId)} · ${studioModelOf(r.model)?.label ?? ""} · ${clock(r.seconds)}`,
      thumb: r.status === "done" && r.video ? r.video : (r.clip?.poster ?? r.clip?.url ?? null),
      current: r.runId === currentId,
      running: r.status === "running",
    })),
  };
}

// ── what Run sends (§4.5; the brief §2) ──────────────────────────────────────────────────────────────────────────────
export type OutfitChoice = { mode: "pick" | "own" | "none"; id: string | null; url: string | null };
export type RunInputsSource = {
  model: StudioModel;
  clip: string;
  characterId: string;
  picks: Picks;
  outfit: OutfitChoice;
  note: string;
  prompt: string;
  settings: Settings;
  voice: string | null;
  /** Wan only (ST3 scope extension): the labelled props and the background */
  props?: readonly Prop[];
  background?: Background | null;
  /** EX2: her extras toggled on → the character entry's `extras` (ids; Wan: the first props, ≤ 6 with them; Seedance: after
   *  the outfit) */
  herExtras?: readonly HerExtra[];
};
/** ONE workflow run: the clip, the character entry (outfitId: the outfit's id / URL; null for Own clothes / None), the
 *  note as `extra`, the prompt EXACTLY as on the page as `promptOverride`, `analyze: false` (Wan — only the model is
 *  paid; Seedance has no switch: an override skips its every LLM step), the settings, the Seedance voice */
export function runBodyOf(s: RunInputsSource, id: string): { ref: StudioModel["workflow"]; body: { inputs: Record<string, unknown>; characterId: string; id: string } } {
  const refAssets: Record<string, string | null> = {};
  for (const role of ROLES) {
    const p = s.picks[role];
    if (p) refAssets[role] = p.assetId ?? p.url;
    // ST4: "No picture" — null tells the character step to leave the role out (absent would be her picker's picture)
    else if (p === null && role !== "face") refAssets[role] = null;
  }
  const outfitId = s.outfit.mode === "own" || s.outfit.mode === "none" ? null : (s.outfit.id ?? s.outfit.url ?? null);
  const person: Record<string, unknown> = { characterId: s.characterId, outfitId };
  if (Object.keys(refAssets).length) person.refAssets = refAssets;
  const her = (s.herExtras ?? []).slice(0, s.model.extrasMax);
  if (her.length) person.extras = her.map((x) => x.assetId);
  const note = s.note.replace(/\s+/g, " ").trim();
  const st = s.settings;
  const inputs: Record<string, unknown> = {
    clip: s.clip,
    characters: [person],
    ...(note ? { extra: note } : {}),
    promptOverride: s.prompt,
    resolution: st.resolution,
    duration: st.duration,
  };
  if (s.model.key === "wan") {
    inputs.analyze = false;
    inputs.ratio = st.ratio;
    inputs.audio = st.audio;
    const seed = st.seed.trim();
    if (/^\d{1,10}$/.test(seed)) inputs.seed = Number(seed);
    // EX2: her extras come first (the who step puts them before these), ≤ 6 together
    const room = Math.max(0, MAX_PROPS - her.length);
    if (s.props?.length && room) inputs.props = s.props.slice(0, room).map((p) => ({ url: p.url, label: p.label.trim() }));
    if (s.background) inputs.backgroundId = s.background.id;
  } else {
    inputs.ratio = "9:16";
    if (s.voice) inputs.voice = s.voice;
  }
  return { ref: s.model.workflow, body: { inputs, characterId: s.characterId, id } };
}
/** the outfit's signature (the prepared run's vs now — a change adds the note) */
export const outfitSigOf = (o: OutfitChoice): string => (o.mode === "own" || o.mode === "none" ? o.mode : `${o.mode}:${o.id ?? o.url ?? ""}`);

// ── the props and the background (ST3 scope extension — Wan only; builtin:video's `props` / `backgroundId`) ────────
export type Prop = { url: string; label: string; name: string };
export type Background = { id: string; url: string; name: string };
export { MAX_PROPS };
/** a picture's name → a label Wan takes (one line, no "@", ≤ 120 — compose.propLabelOk); empty → "the prop" */
export function propLabelOf(name: string): string {
  const base = name.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[@\n\r\v\f\u0085\u2028\u2029]+/g, " ").replace(/[_\s]+/g, " ").trim().slice(0, MAX_PROP_LABEL).trim();
  return base || "the prop";
}
export const propLabelValid = (label: string): boolean => propLabelOk(label);
/** one more prop (a seventh is refused — the workflow's `props` takes 6; EX2: `herCount` of her extras already go, they
 *  share the 6) */
export const withProp = (props: readonly Prop[], p: Prop, herCount = 0): Prop[] => (props.length + herCount >= MAX_PROPS ? [...props] : [...props, p]);
/** the Wan job's @ order (src/lib/wan compose's uploads(): the face always, the body and the expressions when there, the
 *  outfit when it goes, the background, then the props) → the token each picture is cited by. EX2: her extras ARE the
 *  first props (the who step's extrasAsProps) — `extras` are the props' first tokens, `props` the hand-added ones after
 *  them, ≤ 6 together (nothing new in the numbering) */
export function wanTokensOf(o: { body: boolean; expressions: boolean; outfit: boolean; background: boolean; props: number; extras?: number }): {
  face: string; body: string | null; expressions: string | null; outfit: string | null; background: string | null; props: string[]; extras: string[];
} {
  let n = 1;
  const next = () => `@Image${n++}`;
  const face = next();
  const body = o.body ? next() : null;
  const expressions = o.expressions ? next() : null;
  const outfit = o.outfit ? next() : null;
  const background = o.background ? next() : null;
  const ex = Math.min(o.extras ?? 0, MAX_PROPS);
  const extras = Array.from({ length: ex }, () => next());
  const props = Array.from({ length: Math.min(o.props, MAX_PROPS - ex) }, () => next());
  return { face, body, expressions, outfit, background, props, extras };
}
/** EX2: a slot's chip title — the slot's name, or what of hers sits in it when it is another kind (`her "Full sheet" in
 *  the face slot`) */
const slotChipTitle = (c: CharacterWithAssets | null | undefined, role: JobRole, p: RolePick | null | undefined): string => {
  const cross = c ? crossSaidOf(role, herAssetOf(c, p ?? null)) : null;
  return cross ? STUDIO_COPY.inSlot(cross, STUDIO_COPY.roles[role]) : STUDIO_COPY.slotName[role];
};
/** EX2: her extra's chip title (the @ menu reads it as "extra · Full sheet") */
const extraChipTitle = (label: string): string => `${STUDIO_COPY.roles.extra} · ${label}`;
/** the editor's chips by token text for a Wan prompt: each token → the picture NOW in its place (a background and props
 *  shift the numbers after the outfit; EX2: her extras are the first props) */
export function wanTokenThumbsOf(o: {
  picks: Picks; outfitUrl: string | null; background: Background | null; props: readonly Prop[]; thumb: (url: string) => string;
  /** EX2: her extras toggled on, and her (a slot holding another kind is said by what it is) */
  herExtras?: readonly HerExtra[]; c?: CharacterWithAssets | null;
}): Record<string, { thumb: string | null; title: string }> {
  const her = o.herExtras ?? [];
  const t = wanTokensOf({ body: !!o.picks.body, expressions: !!o.picks.expressions, outfit: !!o.outfitUrl, background: !!o.background, props: o.props.length, extras: her.length });
  const out: Record<string, { thumb: string | null; title: string }> = {};
  const put = (tok: string | null, url: string | null | undefined, title: string) => {
    if (tok) out[tok] = { thumb: url ? o.thumb(url) : null, title };
  };
  put(t.face, o.picks.face?.url, slotChipTitle(o.c, "face", o.picks.face));
  put(t.body, o.picks.body?.url, slotChipTitle(o.c, "body", o.picks.body));
  put(t.expressions, o.picks.expressions?.url, slotChipTitle(o.c, "expressions", o.picks.expressions));
  put(t.outfit, o.outfitUrl, STUDIO_COPY.slotName.outfit);
  put(t.background, o.background?.url, STUDIO_COPY.background);
  t.extras.forEach((tok, i) => put(tok, her[i]?.url, extraChipTitle(her[i]?.label ?? "")));
  t.props.forEach((tok, i) => put(tok, o.props[i]?.url, o.props[i]?.label ?? STUDIO_COPY.props));
  return out;
}

// ── ST4 (2026-10-17): the tokens from what is present, the Simple prompt, the @ menu, the sound, the widths ─────────
/** the @ tokens of the slots as they are NOW (a slot with no picture is left out and the ones after it move up — Wan:
 *  compose's uploads(); Seedance: its plan's references, each only when present: face, expressions, body, outfit). EX2:
 *  + `extras` — her extras' tokens (Wan: the first props; Seedance: after the outfit, ≤ its extrasMax) */
export function slotTokensOf(m: StudioModel, o: { body: boolean; expressions: boolean; outfit: boolean; background?: boolean; props?: number; extras?: number }): {
  face: string; body: string | null; expressions: string | null; outfit: string | null; background: string | null; props: string[]; extras: string[];
} & Partial<Record<"extra", null>> /* EX1: indexable by any CharacterRole — an extra is no slot of its own */ {
  if (m.key === "wan") return wanTokensOf({ body: o.body, expressions: o.expressions, outfit: o.outfit, background: !!o.background, props: o.props ?? 0, extras: o.extras ?? 0 });
  let n = 1;
  const next = () => `@Image ${n++}`;
  const face = next();
  const expressions = o.expressions ? next() : null;
  const body = o.body ? next() : null;
  const outfit = o.outfit ? next() : null;
  const extras = Array.from({ length: Math.max(0, Math.min(o.extras ?? 0, m.extrasMax, m.maxImages - (n - 1))) }, () => next());
  return { face, body, expressions, outfit, background: null, props: [], extras };
}
/** the editor's chips by token text for either model: the picture now behind each token, and every other picture token
 *  of the model drawn empty (red, "No picture in this slot") — a prompt written before a slot was emptied shows it. EX2:
 *  Seedance draws @Image 1…its cap (30 — the model's, no longer 4); her extras' chips after the outfit (Wan: the first
 *  props) */
export function videoTokenThumbsOf(m: StudioModel, o: {
  picks: Picks; outfitUrl: string | null; background: Background | null; props: readonly Prop[]; thumb: (url: string) => string;
  herExtras?: readonly HerExtra[]; c?: CharacterWithAssets | null;
}): Record<string, { thumb: string | null; title: string }> {
  const out: Record<string, { thumb: string | null; title: string }> = {};
  const spaced = m.key === "seedance";
  for (let i = 1; i <= (spaced ? m.maxImages : 12); i++) out[spaced ? `@Image ${i}` : `@Image${i}`] = { thumb: null, title: STUDIO_COPY.emptySlot };
  if (m.key === "wan") return { ...out, ...wanTokenThumbsOf(o) };
  const her = o.herExtras ?? [];
  const t = slotTokensOf(m, { body: !!o.picks.body, expressions: !!o.picks.expressions, outfit: !!o.outfitUrl, extras: her.length });
  const put = (tok: string | null, url: string | null | undefined, title: string) => {
    if (tok) out[tok] = { thumb: url ? o.thumb(url) : null, title };
  };
  put(t.face, o.picks.face?.url, slotChipTitle(o.c, "face", o.picks.face));
  put(t.expressions, o.picks.expressions?.url, slotChipTitle(o.c, "expressions", o.picks.expressions));
  put(t.body, o.picks.body?.url, slotChipTitle(o.c, "body", o.picks.body));
  put(t.outfit, o.outfitUrl, STUDIO_COPY.slotName.outfit);
  t.extras.forEach((tok, i) => put(tok, her[i]?.url, extraChipTitle(her[i]?.label ?? "")));
  return out;
}

// ── EX2 (2026-10-25): the Extras row — her extras as toggles ───────────────────────────────────────────────────────
export type VideoExtraToggle = { assetId: string; url: string; label: string; on: boolean; tok: string; title: string; width: number; widthPhone: number; /** Wan cannot read its label (an @, a line break) */ bad: boolean };
/** the Extras row (between the slots and Props): her extras as toggles (by label, A–Z — the slot menu's order; off by
 *  default, the label under each, its @Image when it goes), the count (Wan: hers + the props of 6; Seedance: hers of its
 *  extrasMax), whether one more fits, the line under the row (`full` when not) */
export function videoExtrasOf(m: StudioModel, c: CharacterWithAssets | null, on: readonly HerExtra[], o: { picks: Picks; outfit: boolean; background: boolean; props: number }): {
  toggles: VideoExtraToggle[]; count: string; room: boolean; line: string; none: boolean;
} {
  const mine = c ? [...assetsOf(c, EXTRA_ROLE)].sort((a, b) => extraLabelOf(a).localeCompare(extraLabelOf(b), "en", { sensitivity: "base", numeric: true })) : [];
  const her = on.slice(0, m.extrasMax);
  const props = m.key === "wan" ? Math.min(o.props, Math.max(0, MAX_PROPS - her.length)) : 0;
  const t = slotTokensOf(m, { body: !!o.picks.body, expressions: !!o.picks.expressions, outfit: o.outfit, background: m.key === "wan" && o.background, props, extras: her.length });
  const n = her.length + props;
  const max = m.key === "wan" ? MAX_PROPS : m.extrasMax;
  const room = n < max;
  const toggles = mine.map((a): VideoExtraToggle => {
    const k = her.findIndex((x) => x.assetId === a.id);
    const tok = k >= 0 ? (t.extras[k] ?? "") : "";
    const label = extraLabelOf(a);
    const bad = m.key === "wan" && !propLabelOk(label);
    const w = Math.max(56, pictureWidthOf(a, "body"));
    return {
      assetId: a.id, url: a.url, label, on: k >= 0, tok, width: w, widthPhone: Math.round((w * 64) / 56), bad,
      title: bad ? STUDIO_COPY.extraBadLabel(label) : k >= 0 ? STUDIO_COPY.herExtraOn(label, tok) : STUDIO_COPY.herExtraOff(label),
    };
  });
  const line = room ? STUDIO_COPY.extrasLine[m.key] : m.key === "wan" ? STUDIO_COPY.refsFull : STUDIO_COPY.extrasFull(max);
  return { toggles, count: STUDIO_COPY.extrasCount(n, max), room, line, none: !mine.length };
}
/** her extras with one toggled: on → off; off → on at the end while one more fits (Wan: with the props, ≤ 6; Seedance: its
 *  extrasMax); the rest kept in the order toggled */
export function toggledVideoExtras(m: StudioModel, on: readonly HerExtra[], a: Pick<CharacterAsset, "id" | "url" | "label" | "name">, props: number): HerExtra[] {
  if (on.some((x) => x.assetId === a.id)) return on.filter((x) => x.assetId !== a.id);
  const max = m.key === "wan" ? MAX_PROPS - props : m.extrasMax;
  if (on.length >= Math.min(max, m.extrasMax)) return [...on];
  return [...on, { assetId: a.id, url: a.url, label: extraLabelOf(a) }];
}

/** Simple prompt (Daniel, 2026-10-17: "a simple prompt should not use Gemini, not any LLM — it should just use a script";
 *  Adam's prompts that worked on Wan 3.0): written from what is in the slots, in the job's @ numbering, so the chips light
 *  up and Run sends exactly these refers. The pictures of her that are present (face, body, expressions) are listed; the
 *  outfit picture is "the outfit of"; a picked background is "the place of"; props / extras are NEVER named (they still
 *  ride after the background — the note says what they are for); the note, when there is one, closes it as typed. Wan only
 *  (Seedance's prompt is a structured text) → null; null without a face picture or a name. */
export function simplePromptOf(o: {
  model: StudioModel; name: string; gender?: string | null; picks: Picks; outfit: boolean; background: boolean; note?: string;
}): string | null {
  if (o.model.key !== "wan" || !o.picks.face || !o.name.trim()) return null;
  const t = wanTokensOf({ body: !!o.picks.body, expressions: !!o.picks.expressions, outfit: o.outfit, background: o.background, props: 0 });
  const refs = [t.face, t.body, t.expressions].filter((x): x is string => !!x).join(", ");
  const obj = o.gender === "man" ? "him" : "her";
  let text = `Create me a video same as @Video1 but replace the character with the character ${o.name.trim()} (${refs})`;
  if (t.outfit) text += ` and make ${obj} wear the outfit of ${t.outfit}`;
  if (t.background) text += ` and put ${obj} in the place of ${t.background}`;
  text += ".";
  const note = (o.note ?? "").trim();
  return note ? `${text} ${note}` : text;
}

/** Scope extension 2 (Daniel: "when you type @ it should automatically show a dropdown of what images are available"): the
 *  menu's rows — one per reference that HAS a picture, in the mode's numbering, from the chips' own source (the slots +
 *  the chips by token). Wan: @Video1 the clip, then @Image1…; Seedance: @Image 1… then @Audio 1 (the voice); Image (Qwen):
 *  <image1>… — the `@` is only the trigger. `query` = what was typed after the @ ("im2", "out"): a row stays when its
 *  words contain it, or its token (lower case, no "@", "<", ">", spaces) contains it or holds its letters in order. */
export type TokenMenuMode = "wan" | "seedance" | "image";
export type TokenMenuRow = { token: string; words: string; thumb: string | null };
type ChipLike = { thumb: string | null; title: string };
/** a chip's title → the menu's words ("Face" → "her face", "Clothing · red dress" → "the clothing", a prop's label as is) */
export function tokenWordsOf(title: string): string {
  const head = title.split(" · ")[0].trim();
  const k = head.toLowerCase();
  const fixed: Record<string, string> = {
    "the clip": "the clip", face: "her face", body: "her body", expressions: "her expressions", outfit: "the outfit", background: "the background",
    voice: "her voice", "the photo": "the photo", "her head": "her head", "her body": "her body", "her expressions": "her expressions", clothing: "the clothing",
    // AR1: the Image mode's five roles
    "her face": "her face", "her solo": "her solo sheet", "her full": "her full sheet",
  };
  if (fixed[k]) return fixed[k];
  if (k === "extra") return `extra · ${title.split(" · ").slice(1).join(" · ")}`.replace(/ · $/, "");
  return title;
}
const tokNum = (t: string): number => Number(/(\d+)/.exec(t)?.[1] ?? 0);
const tokNorm = (t: string): string => t.toLowerCase().replace(/[@<>\s]/g, "");
const inOrder = (q: string, s: string): boolean => {
  let i = 0;
  for (const ch of s) if (ch === q[i]) i++;
  return i === q.length;
};
export function tokenMenuOf(mode: TokenMenuMode, slots: Partial<Record<TokenSlot, ChipLike>>, byTok: Record<string, ChipLike> | null, query = ""): TokenMenuRow[] {
  const rows: TokenMenuRow[] = [];
  if (mode === "wan" && slots.clip) rows.push({ token: "@Video1", words: "the clip", thumb: slots.clip.thumb });
  const present = Object.entries(byTok ?? {}).filter(([tok, v]) => !!v.thumb && (mode === "image" ? /^<(?:image\d+|IMAGE_\d)>$/.test(tok) : /^@Image ?\d+$/.test(tok)));
  present.sort((a, b) => tokNum(a[0]) - tokNum(b[0]));
  for (const [tok, v] of present) rows.push({ token: tok, words: tokenWordsOf(v.title), thumb: v.thumb });
  if (mode === "seedance" && slots.voice) rows.push({ token: "@Audio 1", words: "her voice", thumb: null });
  const q = query.toLowerCase().replace(/[@<>\s]/g, "");
  if (!q) return rows;
  return rows.filter((r) => r.words.toLowerCase().includes(q) || tokNorm(r.token).includes(q) || inOrder(q, tokNorm(r.token)));
}
/** a pick from the @ menu: the typed "@…" (prefixLen characters before the caret) becomes the token with a space after it
 *  (an existing space after the caret is reused); the caret lands after that space */
export function applyTokenPick(text: string, caret: number, prefixLen: number, token: string): { text: string; caret: number } {
  const at = Math.max(0, Math.min(caret, text.length));
  const start = Math.max(0, at - prefixLen);
  const rest = text.slice(at);
  const space = /^[ \t]/.test(rest) ? "" : " ";
  const head = text.slice(0, start) + token + space;
  return { text: head + rest, caret: head.length + (space ? 0 : 1) };
}
/** the trigger: the "@…" being typed right before the caret (letters / digits; a space or any other key ends it), at
 *  a word's start (never inside an e-mail address) → its offset and the query; null = no menu */
export function tokenQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, Math.max(0, caret));
  const m = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9]{0,12})$/.exec(before);
  if (!m) return null;
  return { start: before.length - m[2].length - 1, query: m[2] };
}

// (SOUND_VOLUME — the stage at half volume, ST4 — went with VT2, 2026-10-25: the stage plays at the app's one volume,
// src/lib/ui/volume.ts, default 0.3)
/** the desktop panes (ST4, Daniel: "the preview in the Side by side should be bigger"): one card → inputs 360 · the prompt
 *  540 · the stage 540; two cards (running / done / failed) → 360 · 440 · 640, the pair 300 × 533 each, gap 12, 14 px
 *  from the pane's edges (the three still sum to 1440; below it the stage and the pair shrink with the window) */
export const PANE_WIDTHS = { one: [360, 540, 540], two: [360, 440, 640] } as const;
export const PAIR_CARD = { w: 300, h: 533, gap: 12, pad: 14 } as const;
export const stageHasTwo = (v: StageView): boolean => v.kind === "running" || v.kind === "done" || v.kind === "failed";

/** a card clicked → the Panel lightbox: her version (with the original as its "Made from" clip — the lightbox's Side by
 *  side compares them) and the original on its own; keys "out" / "orig" */
export function stageLightboxItemsOf(o: { run: StageRun | null; clip: { url: string; poster: string | null; seconds: number } | null; name: string }): {
  key: "out" | "orig"; url: string; video: true; ar: number; ratio: string; id: string; name: string; seconds: number;
  sources: { label: string; meta: string; thumb: string | null; video: boolean; url: string }[]; info: { label: string; value: string }[]; file: { type: string; bytes: null }; thumb: string; poster?: string;
}[] {
  const out: ReturnType<typeof stageLightboxItemsOf> = [];
  const clip = o.run?.clip ?? o.clip;
  const ext = (u: string) => (u.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "mp4").toUpperCase();
  const clipSrc = clip ? [{ label: "Clip", meta: clock(clip.seconds), thumb: clip.poster, video: true, url: clip.url }] : [];
  if (o.run?.status === "done" && o.run.video) {
    const rm = studioModelOf(o.run.model);
    out.push({
      key: "out", url: o.run.video, video: true, ar: 9 / 16, ratio: "9:16", id: runShortId(o.run.runId), name: `${o.name || o.run.characterName}${rm ? ` · ${rm.label}` : ""}`,
      seconds: o.run.seconds, sources: clipSrc, info: [{ label: "Run", value: runShortId(o.run.runId) }, { label: "Resolution", value: o.run.resolution }],
      file: { type: ext(o.run.video), bytes: null }, thumb: o.run.video,
    });
  }
  if (clip) {
    out.push({
      key: "orig", url: clip.url, video: true, ar: 9 / 16, ratio: "9:16", id: (clip.url.split("/").pop() ?? "").split("?")[0], name: STUDIO_COPY.original,
      seconds: clip.seconds, sources: [], info: [], file: { type: ext(clip.url), bytes: null }, thumb: clip.url, ...(clip.poster ? { poster: clip.poster } : {}),
    });
  }
  return out;
}

// ── the phone (§9) ───────────────────────────────────────────────────────────────────────────────────────────────────
export type PhonePane = "inputs" | "prompt" | "stage";
export const PHONE_PANES: readonly PhonePane[] = ["inputs", "prompt", "stage"];
/** the tabs Inputs ∣ Prompt ∣ Stage, the 6 px dot on Stage while a result is new or running and another tab is lit */
export function phoneTabsOf(active: PhonePane, stageNews: boolean): { key: PhonePane; label: string; on: boolean; dot: boolean }[] {
  return PHONE_PANES.map((k) => ({ key: k, label: STUDIO_COPY.panes[k], on: k === active, dot: k === "stage" && stageNews && active !== "stage" }));
}

export { STUDIO_MODELS, studioModelOf };
