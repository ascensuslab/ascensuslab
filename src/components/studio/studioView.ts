// The Studio — the PURE view model (slice ST1, 2026-10-17 — design/handoff-studio-2026-10-17/CHANGES.md §2–§6, §8, §9;
// opus5-changes/2026-10-17-studio/st1/BRIEF.md). No React, no network: StudioPage / VideoMode / the prompt editor and
// scripts/studio-ui-golden.mts read it. Every string a user sees is here, verbatim from CHANGES (the few the design does
// not draw are marked "not drawn").
//   - the URL (§2; round 11 SR1): /studio/wan?reel={id}&for={character} · /studio/carousel?photo={source}:{id} (+ legacy ?mode=)
//   - the inputs pane (§3): the clip's lines, the thumb rows per slot (§3.2), the slot menu (§3.7), the outfit lines
//   - the prompt pane (§4): the status block's states, the prompt's segments (the section headings, the @tokens with the
//     slot they point at, the edits marked against the prepared text), the settings per model, the price and Run
//   - the stage (§5) and the session strip; the phone's tabs (§9)
//   - what Run sends (§4.5 + the brief §2): ONE workflow run — `promptOverride` = the prompt as on the page, `analyze:
//     false` (Wan; Seedance skips every LLM step on an override), the character entry, the note as `extra`, the settings
// SR6 (2026-11-05 — opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF-SR6-less-text.md; Daniel: "there's a lot of text …
// it should be intuitive what goes where"): the Video screens (Wan single, the bulk, a reel opened; Seedance) say less — a
// word that NAMES what a picture shows or EXPLAINS a control is no longer drawn (kept here, marked "SR6", most of them now
// a title / aria-label); states, prices, actions, the inputs the model reads and the counts one acts on stay.

import { EXTRA_ROLE, extraLabelOf, type CharacterAsset, type CharacterRole, type CharacterWithAssets, type JobRole } from "@/lib/characters";
import { runShortId } from "@/lib/displayIds";
import { ITEM_ID_RE } from "@/lib/trending/shape";
import { WAN_USD_PER_SECOND } from "@/lib/pricing";
import { posterUrlOf } from "@/lib/poster";
import type { ProviderKeyStates } from "@/lib/providerKeys";
import { PROVIDERS, PROVIDER_IDS, type ProviderId } from "@/lib/providers";
import { MAX_PROPS, MAX_PROP_LABEL, propLabelOk } from "@/lib/wan/compose";
import { clock, outfitNowOf } from "@/components/trending/copy/copyModel";
import { rateOf } from "@/components/run/popoverView";
import type { OpenedLine } from "@/components/studio/fromRow";
import type { HerExtra } from "@/components/studio/imageView";
import {
  STUDIO_MODELS, assetsOf, defaultPicks, forUseTag, herAssetOf, herPictureCount, prepCost, slotChoicesOf, studioModelOf, ROLES,
  type OutfitLike, type Picks, type RolePick, type SlotChoiceGroup, type StudioKey, type StudioModel, type TokenSlot,
} from "@/components/studio/prepareView";

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** ST1 (2026-11-05): where "Connect it on Settings" / "Top up on Settings" go — Settings › Keys (the keys and the balance;
 *  "/credits" before, when the keys were on Costs) */
export const STUDIO_KEYS_HREF = "/settings#keys";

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
  /** round 11 (RULE-actions: no "…" in labels — every Studio screen): `Pick ▾` */
  pickClip: "Pick",
  hoverPlays: "Hover plays it with sound",
  /** SR6: not drawn (the clip section — the mode row's source line says where it came from; the length is on the tile) */
  metaTrending: (network: string, len: string) => `From Trending · ${network} · ${len}`,
  /** SR6: not drawn (as metaTrending) */
  metaHistory: (len: string) => `From History · ${len}`,
  /** not drawn */
  metaUpload: (len: string) => `Uploaded · ${len}`,
  // round 11 (SR2 — handoff studio-round-11 CHANGES §3.2): "its first 14 s, as a copy"
  trimmed: (cap: number) => `The clip was trimmed to its first ${cap} s, as a copy. The original stays as it is.`,
  /** SR6: not drawn (only the over-the-cap line is — a state the price depends on) */
  allIn: (s: number, model: string, cap: number) => `All ${s} s go in. ${model} takes up to ${cap} s.`,
  noClip: "No clip yet",
  noClipLine: "Trending · Saved · Library · History · Upload. Wan 3.0 Prime takes up to 14 s.",
  /** round 11: the mode's own model and cap (Wan 3.0 → noClipLine verbatim; Seedance 2.5 → "… takes up to 30 s." — not drawn) */
  noClipLineOf: (model: string, cap: number) => `Trending · Saved · Library · History · Upload. ${model} takes up to ${cap} s.`,
  preparingClip: "Copying the clip…",
  clipFailed: (why: string) => `The clip could not be brought in: ${why}`,
  // §3.2 her pictures
  character: "Character",
  pickCharacter: "Pick a character",
  noCharacters: "No characters yet — add one on Characters first.",
  charGone: "That character is not one of yours any more.",
  roles: { face: "Face", body: "Body", expressions: "Expressions", extra: "Extra" } as Record<CharacterRole, string>,
  more: (n: number) => (n > 0 ? `+${n}` : "+"),
  moreLabel: (n: number) => (n > 0 ? `${n} more of hers · Library · Upload` : "Library · Upload"),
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
  outfitChanged: (tok: string) => `The outfit changed since Prepare: the prompt still dresses her from ${tok}. Prepare again, or edit it.`,
  // ST3 scope extension (Daniel: "in Studio I can't add misc items for Wan 3.0") — Wan only: the props, the background
  props: "Props",
  propsCount: (n: number) => `${n} of ${MAX_PROPS}`,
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
  /** Seedance's Extras line only (SR6: `Her page ↗` left Wan's grid — HerPictures — and the bulk) */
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
  // round 11 (SR2 — CHANGES §3.3–§3.5, §8): her pictures as one grid of ticks, the outfit as one row, Background and Props
  // as two rows; `Library` / `Her page ↗` per RULE-actions (no "…", no underline)
  /** SR6: not drawn (the header reads herHd — the ticks show the count); herNumberingOf's `count` keeps it */
  herPictures: (on: number, all: number) => `Her pictures · ${on} of ${all} in`,
  /** SR6: the grid's header, no count */
  herHd: "Her pictures",
  /** SR6: not drawn (the line under the grid — only the red no-face line stays) */
  herLine: "Her ★ defaults are in. Check or uncheck any; pictures past the face, body and expressions ride along as extras.",
  herNoFace: "Wan 3.0 Prime needs one picture of her face. Check one to prepare or run.",
  herNoCharacter: "Her pictures show here once you pick her, with her ★ defaults already in. Take out or add any.",
  herDefaultTip: "★ her default",
  /** an extra's label under its tile ("Selfie · extra" — CHANGES §3.3); not drawn: the same for a picture added from the
   *  Library / an upload (it rides as an extra), and "Face · from the run" for a picture an opened run sent that is no
   *  longer in her set */
  extraTile: (label: string) => `${label} · extra`,
  fromRunLabel: (role: string) => `${role} · from the run`,
  /** not drawn: an added picture's tooltip */
  addedTip: "added for this run",
  orUpload: "or Upload",
  addTileTip: "Add a picture for this run · Library · Upload",
  outfitNoPicture: "No outfit picture",
  /** SR6: not drawn — the title of `No outfit picture` */
  outfitNoPictureLine: "She wears what the woman in the clip wears, or what the note says.",
  outfitBefore: "Her ★ default outfit",
  /** SR6: not drawn — the title of `Her ★ default outfit` */
  outfitBeforeLine: "It comes with her when you pick her.",
  /** not drawn: the second line under an outfit picked in the Library (the Copy sheet's words, CS_COPY.byHandLine); SR6: the
   *  picture's title after its name (her ★ default's: CS_COPY.defaultLine) — the name is no longer drawn either */
  outfitByHandLine: "Chosen by hand in the Library.",
  bgClips: "The clip’s",
  /** "None · up to 6" (CHANGES §3.5); fewer when her extras take some of the 6 (not drawn) */
  propsNone: (room: number) => `None · up to ${room}`,
  /** the props picked of the room they have ("2 of 6"; fewer than 6 when her extras take some — not drawn) */
  propsOf: (n: number, max: number) => `${n} of ${max}`,
  // §3.4 the note
  note: "Note",
  notePlaceholder: "What should our copy do differently? Optional",
  // §3.5 the model — round 11: the Model section went (the mode is the model); the note after a model change stays
  modelSwitched: (from: string, to: string, price: string) => `Written for ${from}. Prepare again for ${to} (${price}), or edit it yourself.`,
  // §3.6 the clip picker
  pickerTitle: "Clip",
  // SV1 (2026-10-19): Saved beside Trending — the user's Saved reels, a folder menu over the grid
  sources: ["Trending", "Saved", "Library", "History", "Upload"] as const,
  pickerSubTrending: (name: string | null) => (name ? `Not made yet for ${name} · newest first` : "newest first"),
  pickerSub: "newest first",
  pickerFoot: "Wan 3.0 Prime takes up to 14 s: a longer clip is trimmed from the start, as a copy. Seedance 2.5 takes up to 30 s.",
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
  /** round 11 (RULE-actions): `Library` opens the Library sheet — no "…" */
  library: "Library",
  upload: "Upload",
  // §4.1 the header
  prompt: "Prompt",
  /** the Image mode's prompt header; SR6: no longer drawn on the Video screens */
  chars: (n: number) => `${n.toLocaleString("en-US")} characters`,
  prepare: "Prepare",
  prepareAgain: "Prepare again",
  prepPrice: { wan: "≈ $0.01", seedance: "≈ $0.05" } as Record<StudioKey, string>,
  prepTip: (price: string) => `Gemini watches the clip and writes the prompt and the settings · ${price} on your key · never the video`,
  /** round 11 (CHANGES §3.7): Wan 3.0's Prepare tooltip */
  prepTipWan: "Gemini 3.8 Flash watches the clip and writes the prompt and the settings · ≈ $0.01 · the run pauses before Wan 3.0 Prime",
  /** ST4 (Daniel: "a simple prompt should not use Gemini, not any LLM — just a script"): no price, never "free" */
  simple: "Simple prompt",
  simpleTip: "Written from your inputs by a script — no model. Edit it as you like.",
  /** the phone's action bar (Prepare and Run beside it): the short word; its label stays "Simple prompt" */
  simplePhone: "Simple",
  // §4.2 the status block
  /** SR6: not drawn (the status block keeps `Open the workflow`; with no clip beforeNoClip still says pick one) */
  before: "Prepare writes it from the clip, or type your own.",
  beforeNoClip: "Pick a clip first. Prepare writes the prompt from it, or type your own.",
  preparing: (m: string) => `Preparing with ${m}…`,
  // round 11 (CHANGES §3.7): Open the run moved to the second line, with Open the workflow
  prepared: (m: string, run: string, cost: string | null) => `Prepared with ${m} · run ${run}${cost ? ` · ${cost}` : ""}`,
  openRun: "Open the run",
  openRunTip: "The run in History",
  openWorkflow: "Open the workflow",
  workflowTip: (name: string) => `${name}, in Workflows`,
  /** round 11: the status block after Simple prompt */
  typed: "Written from your inputs by a script, no model. Edit it as you like.",
  /** round 11 (CHANGES §3.7): her pictures changed after Prepare (ink) */
  picsChanged: "Her pictures changed since Prepare, so the @Image numbers moved. Prepare again, or edit the prompt.",
  edited: "Edited",
  revert: "Revert",
  notPrepared: "Not prepared",
  notPreparedWords: (w: string) => ` — ${w.replace(/[.\s]+$/, "")}. Nothing in the form changed.`,
  running: (run: string, m: string, cancelled: boolean) => `Sent as it reads · run ${run} · only ${m} is paid${cancelled ? "; the prepared run is cancelled" : ""}`,
  /** not drawn: a run that failed */
  runFailed: "Not made",
  // §4.3 the prompt
  placeholder: {
    // round 11 (CHANGES §3.7): the numbers are the tiles'
    wan: "Describe the copy, or press Prepare. Type @ to cite a picture: @Video1 the clip, then her pictures as their tiles show.",
    seedance: "Describe the copy, or press Prepare. Type @ to cite a picture: @Image 1 face, @Image 2 expressions, @Image 3 body, @Image 4 outfit, @Audio 1 the voice.",
  } as Record<StudioKey, string>,
  placeholderNoClip: "The prompt lands here.",
  placeholderPhone: "Describe the copy, or tap Prepare.",
  emptySlot: "No picture in this slot",
  /** round 11 (CHANGES §3.7): Wan 3.0's red chip — a token with no picture behind it now */
  emptyPlace: "No picture in this place now",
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
  /** SR6: the price line's title (hover) — the line itself is priceShort; the Run button carries the total */
  breakdown: (res: string, s: number, rate: string) => `${res} · ${s} s × ${rate} · on your key`,
  // QP1 (2026-10-21): the dry run's model step was QUOTED on the user's key — Wan (exact): the rate × the seconds and the
  // quote's total; Seedance (the provider estimates it): the total first, then the seconds
  /** SR6: the title, as breakdown */
  quotedBreakdown: (res: string, s: number, rate: string, total: string) => `${res} · ${rate} /s × ${s} s · quoted on your key ${total}`,
  /** SR6: the title, as breakdown */
  quotedEstimate: (res: string, s: number, total: string) => `${res} · quoted on your key ${total} · ${s} s`,
  /** SR6 (BRIEF-SR6 "The footer"): the price line without the arithmetic — "480p · 10 s · on your key" (Run carries ≈ $0.61);
   *  a quoted price keeps its word ("… · quoted on your key") */
  priceShort: (res: string, s: number, quoted: boolean) => `${res} · ${s} s · ${quoted ? "quoted on your key" : "on your key"}`,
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
  topUp: "Top up on Settings",
  noKey: (m: string) => `No key for ${m} yet. Runs are paid on your own key.`,
  /** PK1: another provider's key (the analysis, the prompt writer, the GPU) — "No OpenRouter key yet. …" */
  noProviderKey: (provider: string) => `No ${provider} key yet. Runs are paid on your own key.`,
  connect: "Connect it on Settings",
  // §5 the stage
  stage: "Stage",
  /** SR6: not drawn (the stage's header reads `Stage` alone until a run) */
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
  /** SR6: not drawn */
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
  /** round 11 (CHANGES §3.8): + the mode's cap ("Wan 3.0 takes up to 14 s."; Seedance 2.5's 30 s — not drawn) */
  dropLineOf: (model: string, cap: number) => `or bring one in. It plays here, and her version lands next to it after Run. ${model} takes up to ${cap} s.`,
  /** SR6: the Video screens draw the strip (this head, its tiles) only once a run started here */
  session: (n: number, running: number) => `This session · ${n} ${n === 1 ? "run" : "runs"}${running > 0 ? ` · ${running} running` : ""}`,
  allHistory: "All in History",
  /** the Image / Carousel strip's empty line; SR6: not drawn on the Video screens */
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
  /** SR6: not drawn — the phone's empty dashed card keeps it as its title and aria-label */
  phoneWait: "Her version lands here when you run.",
} as const;

// ── the URL (§2; round 11 — SR1, 2026-10-31: `/studio` = the front door, `/studio/<path>` = one mode, the mode IS the
// model; the hand-offs keep their query on the new paths; a legacy `/studio?mode=…` is read and redirected) ─────────────
/** the panes a screen draws (Wan 3.0 and Seedance 2.5 both draw the Video panes, the model locked by the path) */
export type StudioMode = "video" | "image" | "carousel";
/** round 11: the mode's path — /studio/wan · /studio/seedance · /studio/image · /studio/carousel */
export type StudioPath = "wan" | "seedance" | "image" | "carousel";
export const STUDIO_PATHS: readonly StudioPath[] = ["wan", "seedance", "image", "carousel"];
export const isStudioPath = (s: unknown): s is StudioPath => typeof s === "string" && (STUDIO_PATHS as readonly string[]).includes(s);
/** the panes a path draws */
export const modeOfPath = (p: StudioPath): StudioMode => (p === "wan" || p === "seedance" ? "video" : p);
/** the path a legacy mode lands on (decision 2: video → wan) */
export const pathOfMode = (m: StudioMode | StudioPath): StudioPath => (m === "video" ? "wan" : m);
export type PhotoSource = "upload" | "library" | "history" | "trending";
/** where a set of reels came from (Trending's / Saved's panel → the bulk) */
export type ReelsSource = "trending" | "saved";
export type StudioParams = {
  mode: StudioMode; reel: string | null; for: string | null; photo: { source: PhotoSource; id: string } | null;
  /** OS1: an output's row (a generation id) or a workflow run → the draft built from it, exactly as sent (fromRow.ts) */
  from?: string | null;
  /** round 11: the path the screen sits on (present only when read with one; a legacy query has none) */
  path?: StudioPath;
  /** round 11: several reels, in order (`?reels=<id,id,…>` — the bulk, SR4); until the bulk lands `reel` = the first */
  reels?: string[];
  /** round 11: where the reels came from (`?src=trending|saved`) */
  src?: ReelsSource;
  /** round 11 (SR4): the bulk's reel opened on the single screen (`?open=3` — 1-based, as the band counts) */
  open?: number;
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO_SOURCES: readonly PhotoSource[] = ["upload", "library", "history", "trending"];
/** the page's query (+ its path, round 11) → the hand-off (bad values dropped, never thrown). With no path, the legacy
 *  rule: `mode=image|carousel`, a photo with no mode → Carousel, else Video. */
export function readStudioParams(search: string | URLSearchParams, path?: StudioPath | null): StudioParams {
  const sp = typeof search === "string" ? new URLSearchParams(search) : search;
  const photoRaw = (sp.get("photo") ?? "").trim();
  const at = photoRaw.indexOf(":");
  const src = at > 0 ? photoRaw.slice(0, at).toLowerCase() : "";
  const pid = at > 0 ? photoRaw.slice(at + 1) : "";
  const photo = (PHOTO_SOURCES as readonly string[]).includes(src) && pid ? { source: src as PhotoSource, id: pid } : null;
  const modeRaw = (sp.get("mode") ?? "").toLowerCase();
  const mode: StudioMode = path ? modeOfPath(path) : modeRaw === "image" ? "image" : modeRaw === "carousel" || (!modeRaw && photo) ? "carousel" : "video";
  const reel = (sp.get("reel") ?? "").trim();
  const reels = [...new Set((sp.get("reels") ?? "").split(",").map((x) => x.trim()).filter((x) => x && ITEM_ID_RE.test(x)))];
  const srcRaw = (sp.get("src") ?? "").trim().toLowerCase();
  const forId = (sp.get("for") ?? "").trim().toLowerCase();
  const from = (sp.get("from") ?? "").trim().toLowerCase();
  const openRaw = (sp.get("open") ?? "").trim();
  const open = /^[1-9][0-9]{0,2}$/.test(openRaw) ? Number(openRaw) : 0;
  return {
    mode, reel: reel && ITEM_ID_RE.test(reel) ? reel : (reels[0] ?? null), for: UUID_RE.test(forId) ? forId : null, photo, ...(UUID_RE.test(from) ? { from } : {}),
    ...(path ? { path } : {}), ...(reels.length ? { reels } : {}), ...(srcRaw === "trending" || srcRaw === "saved" ? { src: srcRaw as ReelsSource } : {}),
    ...(open ? { open } : {}),
  };
}
/** /studio/<path>[?k=v&…] — the keys in the order given, empty ones left out */
function studioHref(path: StudioPath, q: [string, string | null | undefined][] = []): string {
  const s = q.filter((kv): kv is [string, string] => !!kv[1]).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `/studio/${path}${s ? `?${s}` : ""}`;
}
/** /studio/wan?reel={id}&for={character} (§8: Do manually) */
export function studioVideoHref(reelId: string, forId?: string | null): string {
  return studioHref("wan", [["reel", reelId], ["for", forId]]);
}
/** round 11: /studio/wan?reels={id,id,…}&for={character}&src=trending|saved (the panel's Open in the Studio → the bulk) */
export function studioReelsHref(reelIds: readonly string[], forId?: string | null, src?: ReelsSource | null): string {
  // the ids each encoded, joined by a plain comma (readable; readStudioParams splits on it)
  const q = [reelIds.length ? `reels=${reelIds.map(encodeURIComponent).join(",")}` : "", forId ? `for=${encodeURIComponent(forId)}` : "", src ? `src=${src}` : ""].filter(Boolean).join("&");
  return `/studio/wan${q ? `?${q}` : ""}`;
}
/** /studio/carousel?photo={source}:{id} (§8: a trending carousel post — ST2 renders it) */
export function studioCarouselHref(source: PhotoSource, id: string, forId?: string | null): string {
  return studioHref("carousel", [["photo", `${source}:${id}`], ["for", forId]]);
}
/** /studio/image?photo={source}:{id}[&for={character}] (ST3 — the Image mode: a Qwen 2.1 swap by hand) */
export function studioImageHref(source: PhotoSource, id: string, forId?: string | null): string {
  return studioHref("image", [["photo", `${source}:${id}`], ["for", forId]]);
}
/** a mode's screen with nothing loaded (Start over drops the hand-off) — a legacy mode lands on its path */
export const modeHref = (mode: StudioMode | StudioPath): string => `/studio/${pathOfMode(mode)}`;
/** decision 2: a legacy `/studio?mode=…&…` (or a hand-off with no mode — the old reader's rule) → its path, the other
 *  params kept; null = the front door (nothing to hand off) */
export function legacyStudioHref(search: string | URLSearchParams): string | null {
  const sp = new URLSearchParams(typeof search === "string" ? search : search.toString());
  if (!["mode", "reel", "reels", "photo", "from", "for"].some((k) => sp.has(k))) return null;
  const raw = (sp.get("mode") ?? "").toLowerCase();
  const path = isStudioPath(raw) ? raw : pathOfMode(readStudioParams(sp).mode);
  sp.delete("mode");
  const q = sp.toString();
  return `/studio/${path}${q ? `?${q}` : ""}`;
}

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
  return { kind: "nokey", text, phone: text, action: STUDIO_COPY.connect, href: STUDIO_KEYS_HREF };
}

/** round 11 (the handoff CHANGES §3.7, the brief's decision 13 — every Studio screen since the SR2 follow-up): a key the
 *  run needs is missing → the MODEL is named, never the provider: `No key for <model> yet. Runs are paid on your own key.` ·
 *  `Connect it on Settings` (Image's Qwen 2.1 and its edit models, Carousel's Nano Banana 2, Wan / Seedance); null = none
 *  missing */
export function modelKeyRefusal(label: string, missing: readonly ProviderId[] | undefined): Refusal | null {
  if (!providerKeyRefusal(missing)) return null;
  const text = STUDIO_COPY.noKey(label);
  return { kind: "nokey", text, phone: text, action: STUDIO_COPY.connect, href: STUDIO_KEYS_HREF };
}

/** §4.5 "Refused": no key → Connect it on Settings; over the balance → Top up on Settings (ST1: both → /settings#keys, the Keys box carries the balance); else null. PK1: `missing` = the other
 *  providers' keys the mode needs (missingProvidersOf) — refused the same way, the provider named. Round 11 (SR2 —
 *  CHANGES §3.7, the brief's decision 13: "no provider named — the model is named"): `modelNamed` → every missing key
 *  reads `No key for Wan 3.0 yet. Runs are paid on your own key.` (the Video modes; Carousel keeps the provider's name) */
export function refusalOf(m: StudioModel, o: { hasKey: boolean; balance: { usd: number; text: string } | null; usd: number; missing?: readonly ProviderId[]; modelNamed?: boolean }): Refusal | null {
  const noKey: Refusal = { kind: "nokey", text: STUDIO_COPY.noKey(m.label), phone: STUDIO_COPY.noKey(m.label), action: STUDIO_COPY.connect, href: STUDIO_KEYS_HREF };
  if (!o.hasKey) return noKey;
  const other = providerKeyRefusal(o.missing);
  if (other) return o.modelNamed ? modelKeyRefusal(m.label, o.missing) : other;
  const price = approxUsd(o.usd);
  if (o.balance && price && o.usd > o.balance.usd + 1e-9) {
    return { kind: "balance", text: STUDIO_COPY.overBalance(o.balance.text, price), phone: STUDIO_COPY.overBalancePhone(o.balance.text), action: STUDIO_COPY.topUp, href: STUDIO_KEYS_HREF };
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
  /** the outfit it dressed her in ("pick:<id>" · "none"; a draft from before round 11 may hold "own" = "none") — a change
   *  adds the note */
  outfitSig: string;
  /** round 11 (SR2): her pictures' places when it was asked (picsSigOf — Wan); a change adds "Her pictures changed since
   *  Prepare…"; absent (a preparation from before round 11, Seedance) = never said */
  picsSig?: string;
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
  | { kind: "running"; text: string; href?: string }
  | { kind: "runFailed"; head: string; words: string; href: string }
  /** OS1: the draft was opened from a run — `Opened from run 4b6e · exactly as sent · Open the run` + the muted notes */
  | { kind: "opened"; line: OpenedLine }
  /** round 11 (CHANGES §3.7): the prompt Simple prompt wrote (no model) — "Written from your inputs by a script, …" */
  | { kind: "typed"; text: string };
export const runHref = (id: string): string => `/history/${encodeURIComponent(id)}`;
/** round 11 (CHANGES §3.7): `Open the workflow` — the mode's built-in in Workflows (`/workflows/builtin:video`) */
export const workflowHref = (m: Pick<StudioModel, "workflow">): string => `/workflows/${m.workflow}`;
/** the built-in's name ("Video · Wan 3.0" — builtins/video.ts; the golden pins it) for the link's tooltip */
export const WORKFLOW_NAMES: Record<StudioKey, string> = { wan: "Video · Wan 3.0 Prime", seedance: "Video · Seedance 2.5" };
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
  /** round 11 (SR2): her pictures' places now (picsSigOf — Wan); differs from the preparation's → "Her pictures changed
   *  since Prepare…" (ink) in place of the outfit's note */
  picsSig?: string | null;
  /** round 11: the prompt on the page is the one Simple prompt wrote (kept while it is not emptied) */
  typed?: boolean;
  /** round 11: the outfit's token now (the grid's numbering; absent = the model's fixed one) — the outfit note names it */
  outfitTok?: string | null;
}): StatusView {
  const { model: m } = o;
  if (o.running) return { kind: "running", text: STUDIO_COPY.running(runShortId(o.running.runId), m.label, o.running.cancelledPrepared), href: runHref(o.running.runId) };
  if (o.prep.state === "preparing") return { kind: "preparing", text: STUDIO_COPY.preparing(studioModelOf(o.prep.model)?.label ?? m.label), steps: o.prep.steps };
  if (o.prep.state === "failed") return { kind: "failed", head: STUDIO_COPY.notPrepared, words: STUDIO_COPY.notPreparedWords(o.prep.words), runId: o.prep.runId, href: o.prep.runId ? runHref(o.prep.runId) : null };
  if (o.runFailed) return { kind: "runFailed", head: STUDIO_COPY.runFailed, words: ` — ${o.runFailed.words}`, href: runHref(o.runFailed.runId) };
  if (o.prepared) {
    const pm = studioModelOf(o.prepared.model) ?? m;
    const notes: { text: string; ink: boolean }[] = o.prepared.notes.map((t) => ({ text: t, ink: false }));
    // round 11: "own" (a preparation from before the merge) and "none" are the one state now
    const outfitWas = o.prepared.outfitSig === "own" ? "none" : o.prepared.outfitSig;
    const outfitNow = o.outfitSig === "own" ? "none" : o.outfitSig;
    if (pm.key !== m.key) notes.push({ text: STUDIO_COPY.modelSwitched(pm.label, m.label, STUDIO_COPY.prepPrice[m.key]), ink: true });
    else if (o.prepared.picsSig !== undefined && o.picsSig != null && o.picsSig !== o.prepared.picsSig) notes.push({ text: STUDIO_COPY.picsChanged, ink: true });
    else if (outfitNow !== outfitWas) notes.push({ text: STUDIO_COPY.outfitChanged(o.outfitTok ?? pm.tokens.outfit), ink: true });
    return { kind: "prepared", text: STUDIO_COPY.prepared(pm.label, runShortId(o.prepared.runId), prepCost(o.prepared.cost)), runId: o.prepared.runId, href: runHref(o.prepared.runId), edited: o.edited, notes };
  }
  if (o.opened) return { kind: "opened", line: o.opened };
  if (o.typed) return { kind: "typed", text: STUDIO_COPY.typed };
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
  /** round 11 (SR2, Wan): her grid's extras when one of them is not one of her Extras pictures (a second face, a Library
   *  pick) — by URL with its label, the first props (herNumberingOf's `extraProps`; the engine takes only her Extras
   *  pictures as `extras`) */
  extraProps?: readonly { url: string; label: string }[];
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
    // EX2: her extras come first (the who step puts them before these), ≤ 6 together; round 11: the grid's other extras
    // (extraProps) before the hand-added props
    const room = Math.max(0, MAX_PROPS - her.length);
    const all = [...(s.extraProps ?? []), ...(s.props ?? [])];
    if (all.length && room) inputs.props = all.slice(0, room).map((p) => ({ url: p.url, label: p.label.trim() }));
    if (s.background) inputs.backgroundId = s.background.id;
  } else {
    inputs.ratio = "9:16";
    if (s.voice) inputs.voice = s.voice;
  }
  return { ref: s.model.workflow, body: { inputs, characterId: s.characterId, id } };
}
/** the outfit's signature (the prepared run's vs now — a change adds the note); round 11: "own" and "none" are one state
 *  ("none") */
export const outfitSigOf = (o: OutfitChoice): string => (o.mode === "own" || o.mode === "none" ? "none" : `${o.mode}:${o.id ?? o.url ?? ""}`);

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

// ── round 11 (SR2, 2026-10-31 — handoff studio-round-11 CHANGES §3.3; BRIEF decision 5): her pictures are OPEN ────────
// One grid of ticks in her page's order — faces, body, expressions (each ★ first, then her order), then her extras — and
// after them the pictures added for this run. The numbering is the job's order, unchanged: the first ticked face →
// @Image1, the first ticked body → the next, the first ticked expressions → the next, the outfit → the next, the background
// → the next (compose's uploads()), then EVERY OTHER ticked picture as an extra in grid order (Wan reads an extra as a
// labelled prop — EX2's extrasAsProps; ≤ 6 together with the hand-added props), then the props. Taking one out renumbers
// the ones after it at once. The payload is today's: refAssets { face, body | null, expressions | null } (an asset id, or
// the URL of a picture that is not hers) + her extras by id in `extras` — EXCEPT when an extra is not one of her Extras
// pictures (a second face, a Library pick) or carries a label Wan cannot read: the character step refuses anything but
// her Extras pictures in `extras` (src/lib/workflows/nodes/character.ts, "That extra isn't hers"), so then every extra
// rides in the same order as a labelled prop by URL (`extraProps`, before the hand-added props) — the job and its @
// numbers are the same either way, and no engine change is needed. Pure; SR4's bulk reads it per reel.

/** a picture added for this run that is not one of hers: a Library pick / an upload (an extra), or a picture an opened
 *  run sent that is no longer in her set (in the place it went — "from the run") */
export type AddedPic = { url: string; name: string; kind: CharacterRole; fromRun?: boolean };
/** the grid's state: the ticked tiles' keys in grid order (her asset ids; an added picture's URL) and the added pictures */
export type HerPicks = { ticked: string[]; added: AddedPic[] };
export type HerTile = {
  key: string; assetId: string | null; url: string; kind: CharacterRole; star: boolean;
  /** under the tile: "Face ★", "Face", "Body ★", "Expressions ★", "Expressions", "Selfie · extra" (CHANGES §3.3 — her
   *  page's labels: the picture's label, else its kind) */
  label: string;
  /** the tooltip: the file, the label, "★ her default" */
  title: string;
  /** the label the job reads when it rides as an extra (Wan's prop line) — one line, no "@" */
  propLabel: string;
  /** one of her Extras pictures whose label Wan takes — the only kind the character entry's `extras` carries */
  herExtra: boolean;
  added?: boolean;
  fromRun?: boolean;
};
const KIND_WORD: Record<CharacterRole, string> = { face: "Face", body: "Body", expressions: "Expressions", extra: "Extra" };
const GRID_KINDS: readonly CharacterRole[] = ["face", "body", "expressions", "extra"];
const fileOf = (u: string): string => (u.split("/").pop() ?? "").split("?")[0];
/** the grid: her pictures in her page's order (characterModel.refTiles' rule: each kind ★ first — else the first — then
 *  her order; her extras in her order), then the added ones (one that turns out to be hers is her tile) */
export function herGridOf(c: CharacterWithAssets | null, added: readonly AddedPic[] = []): HerTile[] {
  const out: HerTile[] = [];
  if (c) {
    for (const kind of GRID_KINDS) {
      const all = assetsOf(c, kind);
      const star = kind === EXTRA_ROLE ? null : (all.find((a) => a.is_default) ?? null);
      for (const a of star ? [star, ...all.filter((x) => x !== star)] : all) {
        const extra = kind === EXTRA_ROLE;
        const base = extra ? extraLabelOf(a) : a.label?.trim() || KIND_WORD[kind];
        const st = !extra && a.is_default;
        out.push({
          key: a.id, assetId: a.id, url: a.url, kind, star: st,
          label: extra ? STUDIO_COPY.extraTile(base) : `${base}${st ? " ★" : ""}`,
          title: `${a.name?.trim() || fileOf(a.url)} · ${extra ? STUDIO_COPY.extraTile(base) : base}${st ? ` · ${STUDIO_COPY.herDefaultTip}` : ""}`,
          propLabel: propLabelOf(base), herExtra: extra && propLabelOk(base),
        });
      }
    }
  }
  for (const p of added) {
    if (out.some((t) => t.url === p.url)) continue;
    const name = p.name.trim() || fileOf(p.url);
    out.push({
      key: p.url, assetId: null, url: p.url, kind: p.kind, star: false,
      label: p.fromRun ? STUDIO_COPY.fromRunLabel(KIND_WORD[p.kind]) : STUDIO_COPY.extraTile(name),
      title: `${name} · ${p.fromRun ? STUDIO_COPY.fromRun : STUDIO_COPY.addedTip}`,
      propLabel: propLabelOf(name), herExtra: false, added: true, ...(p.fromRun ? { fromRun: true } : {}),
    });
  }
  return out;
}
/** her ★ defaults, ticked (the slots' rule kept — prepareView.defaultPicks: per kind the picture tagged for the model,
 *  else for videos, else her ★ — so a fresh draft sends what it sent before round 11) */
export function defaultTicksOf(c: CharacterWithAssets, modelId: string): string[] {
  const d = defaultPicks(c, modelId);
  return ROLES.flatMap((r) => (d[r]?.assetId ? [d[r]!.assetId!] : []));
}
/** the grid's state from slots + her extras (a draft from before round 11, Reuse, Open in the Studio, her defaults): each
 *  slot's picture ticked — hers by id; any other added in the slot's kind ("from the run" when the run sent it) — and
 *  her extras ticked. A slot left empty ("No picture") ticks nothing. */
export function herPicksFromSlots(c: CharacterWithAssets | null, picks: Picks, herExtras: readonly HerExtra[] = []): HerPicks {
  const ticked: string[] = [];
  const added: AddedPic[] = [];
  for (const role of ROLES) {
    const p = picks[role];
    if (!p) continue;
    const a = herAssetOf(c, p);
    if (a) {
      if (!ticked.includes(a.id)) ticked.push(a.id);
    } else if (!added.some((x) => x.url === p.url)) {
      added.push({ url: p.url, name: p.name ?? fileOf(p.url), kind: role, ...(p.fromRun ? { fromRun: true } : {}) });
      ticked.push(p.url);
    }
  }
  const mine = c ? GRID_KINDS.flatMap((k) => c.assets?.[k] ?? []) : [];
  for (const x of herExtras) {
    const a = mine.find((m) => m.id === x.assetId) ?? mine.find((m) => m.url === x.url);
    if (a && !ticked.includes(a.id)) ticked.push(a.id);
  }
  return { ticked: inGridOrder(herGridOf(c, added), ticked), added };
}
const inGridOrder = (grid: readonly HerTile[], keys: readonly string[]): string[] => {
  const at = new Map(grid.map((t, i) => [t.key, i]));
  return [...new Set(keys)].sort((a, b) => (at.get(a) ?? 1e9) - (at.get(b) ?? 1e9));
};
/** the ticked tiles split: the three places (the first face / body / expressions in grid order) and every other one */
function placesOf(grid: readonly HerTile[], ticked: readonly string[]) {
  const set = new Set(ticked);
  const on = grid.filter((t) => set.has(t.key));
  const first = (k: CharacterRole) => on.find((t) => t.kind === k) ?? null;
  const face = first("face");
  const body = first("body");
  const expressions = first("expressions");
  const places = [face, body, expressions].filter((t): t is HerTile => !!t);
  return { on, face, body, expressions, places, others: on.filter((t) => !places.includes(t)) };
}
export type HerNumbering = {
  grid: HerTile[];
  /** the ticked tiles, in grid order */
  on: HerTile[];
  face: HerTile | null;
  body: HerTile | null;
  expressions: HerTile | null;
  /** every other ticked picture, in grid order (≤ 6): the extras — Wan's first props */
  extras: HerTile[];
  /** the character entry's refAssets: an asset id, or a URL for a picture that is not hers; body / expressions null = none
   *  ticked (the character step leaves the role out — ST4's "No picture") */
  refAssets: { face?: string; body: string | null; expressions: string | null };
  /** her extras by id (the character entry's `extras` — today's payload) when every extra is one of her Extras pictures
   *  with a label Wan reads; else [] */
  extraIds: string[];
  /** else: every extra by URL with its label, the first props (before the hand-added ones) */
  extraProps: { url: string; label: string }[];
  /** a ticked tile's @Image token, by its key */
  tokens: Record<string, string>;
  outfit: string | null;
  background: string | null;
  /** the hand-added props' tokens (after the extras; the 6 are shared) */
  props: string[];
  /** no face ticked: Prepare, Simple prompt and Run wait (CHANGES §3.3) */
  noFace: boolean;
  /** "Her pictures · 3 of 6 in" */
  count: string;
};
/** ticked → the numbering and the payload (the brief's SR2 §2) */
export function herNumberingOf(c: CharacterWithAssets | null, pics: HerPicks, o: { outfit: boolean; background: boolean; props: number }): HerNumbering {
  const grid = herGridOf(c, pics.added);
  const { on, face, body, expressions, places, others } = placesOf(grid, pics.ticked);
  const extras = others.slice(0, MAX_PROPS);
  let n = 1;
  const next = () => `@Image${n++}`;
  const tokens: Record<string, string> = {};
  for (const t of places) tokens[t.key] = next();
  const outfit = o.outfit ? next() : null;
  const background = o.background ? next() : null;
  for (const t of extras) tokens[t.key] = next();
  const props = Array.from({ length: Math.max(0, Math.min(o.props, MAX_PROPS - extras.length)) }, () => next());
  const ref = (t: HerTile) => t.assetId ?? t.url;
  const hersOnly = extras.every((t) => t.herExtra && !!t.assetId);
  return {
    grid, on, face, body, expressions, extras,
    refAssets: { ...(face ? { face: ref(face) } : {}), body: body ? ref(body) : null, expressions: expressions ? ref(expressions) : null },
    extraIds: hersOnly ? extras.map((t) => t.assetId!) : [],
    extraProps: hersOnly ? [] : extras.map((t) => ({ url: t.url, label: t.propLabel })),
    tokens, outfit, background, props,
    noFace: !face,
    count: STUDIO_COPY.herPictures(on.length, grid.length),
  };
}
/** the numbering as today's slots (runBodyOf / prepareBodyOf / simplePromptOf / the opened signature read them): the
 *  three places (body / expressions null when none is ticked) */
export function picksOfNumbering(n: HerNumbering): Picks {
  const pick = (t: HerTile | null): RolePick | null =>
    t ? { url: t.url, assetId: t.assetId, name: t.propLabel, forUse: "any", star: t.star, rule: "picked", ...(t.fromRun ? { fromRun: true } : {}) } : null;
  return { ...(n.face ? { face: pick(n.face)! } : {}), body: pick(n.body), expressions: pick(n.expressions) };
}
/** her extras as the character entry's `extras` (the ids path), else none */
export const herExtrasOfNumbering = (n: HerNumbering): HerExtra[] =>
  n.extraIds.length ? n.extras.map((t) => ({ assetId: t.assetId!, url: t.url, label: t.propLabel })) : [];
/** a tile clicked: ticked → out (the ones after it renumber); not ticked → in, while the extras and the props still fit in
 *  6 together (`refused` = it does not — the toast says why). The keys stay in grid order. */
export function toggledHerPicks(c: CharacterWithAssets | null, pics: HerPicks, key: string, props: number): { pics: HerPicks; refused: boolean } {
  const grid = herGridOf(c, pics.added);
  if (pics.ticked.includes(key)) return { pics: { ...pics, ticked: pics.ticked.filter((k) => k !== key) }, refused: false };
  if (!grid.some((t) => t.key === key)) return { pics, refused: false };
  const ticked = inGridOrder(grid, [...pics.ticked, key]);
  if (placesOf(grid, ticked).others.length + props > MAX_PROPS) return { pics, refused: true };
  return { pics: { ...pics, ticked }, refused: false };
}
/** a picture added for this run (the grid's add tile: the Library, an upload): one of hers is ticked as hers; any other
 *  joins the grid as an extra, ticked — while it fits (`refused`) */
export function withAddedPic(c: CharacterWithAssets | null, pics: HerPicks, p: AddedPic, props: number): { pics: HerPicks; refused: boolean } {
  const hers = herGridOf(c).find((t) => t.url === p.url);
  if (hers) return pics.ticked.includes(hers.key) ? { pics, refused: false } : toggledHerPicks(c, pics, hers.key, props);
  const added = pics.added.some((x) => x.url === p.url) ? pics.added : [...pics.added, p];
  const r = toggledHerPicks(c, { ticked: pics.ticked.filter((k) => k !== p.url), added }, p.url, props);
  return r.refused ? { pics, refused: true } : r;
}
/** her pictures' places (the prepared run's vs now): each ticked tile's token, and the outfit's — a change = "Her
 *  pictures changed since Prepare, so the @Image numbers moved." */
export const picsSigOf = (n: HerNumbering): string => JSON.stringify([n.on.map((t) => [t.key, n.tokens[t.key] ?? ""]), n.outfit]);
/** the editor's chips for a Wan prompt from the grid: each token → the picture NOW in its place; every other @Image1…12
 *  red ("No picture in this place now") */
export function wanGridTokenThumbsOf(n: HerNumbering, o: { outfitUrl: string | null; background: Background | null; props: readonly Prop[]; thumb: (url: string) => string }): Record<string, { thumb: string | null; title: string }> {
  const out: Record<string, { thumb: string | null; title: string }> = {};
  for (let i = 1; i <= 12; i++) out[`@Image${i}`] = { thumb: null, title: STUDIO_COPY.emptyPlace };
  const put = (tok: string | null | undefined, url: string | null | undefined, title: string) => {
    if (tok && url) out[tok] = { thumb: o.thumb(url), title };
  };
  if (n.face) put(n.tokens[n.face.key], n.face.url, STUDIO_COPY.slotName.face);
  if (n.body) put(n.tokens[n.body.key], n.body.url, STUDIO_COPY.slotName.body);
  if (n.expressions) put(n.tokens[n.expressions.key], n.expressions.url, STUDIO_COPY.slotName.expressions);
  put(n.outfit, o.outfitUrl, STUDIO_COPY.slotName.outfit);
  put(n.background, o.background?.url, STUDIO_COPY.background);
  for (const t of n.extras) put(n.tokens[t.key], t.url, extraChipTitle(t.propLabel));
  n.props.forEach((tok, i) => put(tok, o.props[i]?.url, o.props[i]?.label || STUDIO_COPY.props));
  return out;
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

// ── the bulk (round 11, slice SR4, 2026-10-31 — handoff studio-round-11 CHANGES §5–§7; round 12, slice SR5, 2026-11-05 —
// handoff wan-bulk-round-12 CHANGES §1–§3, Bulk2*.dc.html; opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF.md F1–F11) ──────
// The Wan 3.0 draft is a single OR a bulk (`kind: "bulk"`, the same `.video` key). The bulk = the shared inputs (the left
// pane: her pictures, the note, the settings — round 12 F1: NEVER an outfit, a background or props; her ★ default outfit
// does not apply) + one row per reel: its clip, its OWN changes (`own` — its outfit, background and props live only here;
// her pictures, the note and the settings when changed on its screen; a key absent = as for all), its prompt, its paused
// prepared run, its run, and `stale` (F4: its pictures changed after its prompt was written). Pure: useStudio composes it
// with the store, bulk/BulkMode.tsx draws it, scripts/studio-ui-golden.mts sections SR4 + SR5 pin it. Strings: the
// handoffs', verbatim; the ones they do not draw are marked "not drawn" (listed in docs/changes/2026-11-05-wan-bulk-round-12.md).
export const BULK_COPY = {
  // round 12 §2.1 the left pane: for all the reels
  forAll: (n: number) => `For all ${n} ${n === 1 ? "reel" : "reels"}`,
  /** SR6: not drawn (the band reads `For all n reels` alone) */
  forAllLine: "Her pictures, the note and the settings go to every reel. Outfits and other pictures are added per reel, on the right.",
  /** SR6: not drawn (the line under the grid) */
  herLine: "Ticked ones go to every reel, in this order. Her ★ defaults start ticked.",
  herNoFace: "Wan 3.0 Prime needs one picture of her face.",
  /** SR6: not drawn (`Her page` is gone) */
  herPageTip: "Open her page",
  addHerTip: "Add a picture of her · Library or Upload",
  notePlaceholder: "For every reel. Optional",
  /** SR6: not drawn — the title of the Settings header */
  settingsLine: "Length is each reel’s own, up to 14 s. A longer reel is trimmed to its first 14 s, as a copy.",
  // §2.2 the header and the status line (round 11 §5.3 otherwise)
  reels: "Reels",
  countIn: (n: number, out: number, alone: number) => `${n} in${out ? ` · ${out} left out` : ""}${alone ? ` · ${alone} run on their own` : ""}`,
  simple: "Simple prompts",
  simpleTip: "Each reel’s prompt written from your inputs by a script — no model. Free.",
  prepareAll: "Prepare all",
  prepareAllAgain: "Prepare all again",
  prepTip: "Gemini 3.8 Flash watches each clip and writes its prompt · ≈ $0.01 a reel · every run pauses before Wan 3.0 Prime",
  /** SR6: not drawn (set up, the status line says nothing yet — `Open the workflow` stays); bulkViewOf keeps the words */
  setup: (outfits: number, n: number) => `Add each reel’s outfit and pictures on its row · ${outfits} of ${n} have an outfit. Prepare all writes each prompt from its own clip.`,
  preparing: (n: number) => `Preparing ${n} with Wan 3.0 Prime… each run pauses before the paid step`,
  prepared: (n: number, cost: string | null, edited: number) =>
    `Prepared ${n} with Wan 3.0 Prime${cost ? ` · ${cost}` : ""}${edited ? ` · ${edited} ${edited === 1 ? "prompt" : "prompts"} edited by hand` : ""} · run them all, the ticked ones, or one with its ▶`,
  typed: (n: number) => `Written by the script for ${n} ${n === 1 ? "reel" : "reels"}, no model. Open one to read or edit it.`,
  running: (done: number, running: number) => `Sent as they read · ${done} finished, ${running} running · each lands in Feed and History too`,
  /** not drawn: `, 1 failed` after the count */
  finished: (done: number, usd: string, failed: number) => `${done} finished${failed ? `, ${failed} failed` : ""} · ${usd} on your key · each is in History`,
  // §2.3 the rows
  selectAll: "Select every reel",
  selectOne: (n: number) => `Select reel ${n}`,
  len: (len: string, price: string | null) => (price ? `${len} · ${price}` : len),
  trimmed: "· trimmed to its first 14 s",
  original: "Original",
  originalTip: (sound: boolean) => (sound ? "The original · hover plays it with sound" : "The original · hover plays it, muted"),
  herVersion: "Her version",
  herVersionTip: (sound: boolean) => (sound ? "Her version · hover plays it with sound" : "Her version · hover plays it, muted"),
  /** her version's slot, by state (§2.3's table); `about 3 min` is not drawn as a word of its own */
  slot: { lands: "lands here after Run", preparing: "Preparing", writing: "writing its prompt", ready: "ready to run", running: "Running", about: (elapsed: string) => `${elapsed} · about 3 min`, out: "Left out" },
  /** SR6: the groups' labels are `For all` ∣ `This reel`; `Her pictures · for all` / `This reel · only here` are their titles */
  forAllGroup: "For all",
  hers: "Her pictures",
  forAllMark: "· for all",
  mine: "This reel",
  onlyHere: "· only here",
  herTileTip: (tok: string, label: string) => `${tok} · ${label} · from the left, in every reel`,
  ownTileTip: (tok: string, what: string) => `${tok} · ${what} · this reel only`,
  outfitTile: "Outfit",
  backgroundTile: "Background",
  takeOutfit: (n: number) => `Take the outfit off reel ${n}`,
  /** not drawn: the × on a background / a prop of the reel's own */
  takeBackground: (n: number) => `Take the background off reel ${n}`,
  takePicture: (label: string, n: number) => `Take ${label} off reel ${n}`,
  addOutfit: "Outfit",
  /** SR6: not drawn (the add tile reads `+ Outfit` alone) */
  addOutfitSub: "none yet",
  addOutfitTip: "An outfit for this reel · Library or Upload",
  addPicture: "Picture",
  /** SR6: not drawn (the add tile reads `+ Picture` alone) */
  addPictureSub: "any other",
  addPictureTip: "A prop, a background, any picture for this reel · Library or Upload",
  /** not drawn: the Library's context line for `+ Picture` ("Picking for Picture") */
  pictureFor: "Picture",
  outLine: "Left out of this bulk. Nothing is prepared or run for it.",
  tagNote: (note: string) => `Note: ${note}`,
  tagPrompt: "Prompt edited",
  /** not drawn: the other inputs a reel can have of its own on its screen (the pictures show the rest) */
  tagNoNote: "No note",
  tagPics: "Her pictures",
  tagSettings: (what: string) => `Settings: ${what}`,
  status: {
    waiting: "Not prepared",
    preparing: "Preparing…",
    prepared: "Prepared",
    typed: "Written",
    running: "Running",
    done: "Finished",
    out: "Left out",
    /** round 11 BRIEF decision 11 (not drawn): a run that failed — --m-red, its title the error's first line; ▶ runs it again */
    failed: "Failed",
    /** not drawn: the reel's copy is on its way / could not be made (its title says why) */
    loading: "Copying the clip…",
    noclip: "No clip",
    /** round 12 F4 (not drawn): its pictures changed after its prompt was written — ink, no check */
    stale: "Pictures changed",
  },
  staleTip: "Its pictures changed since the prompt was written. Prepare all, or Simple prompts, writes it again.",
  subRun: (run: string) => `run ${run}`,
  subSimple: "Simple prompt",
  /** not drawn: a prompt typed by hand on the reel's screen (no Prepare, no script) */
  subHand: "By hand",
  runOne: (price: string | null) => `Run just this reel${price ? ` · ${price}` : ""}`,
  open: "Open",
  openTip: "Open this reel: its whole prompt and its pictures, changed for this one only",
  leave: "Leave this reel out",
  putBack: "Put back",
  // round 11 §5.5 the footer
  /** SR6: no arithmetic (`× $0.0612` and `· 8 run at once` went — Run all carries the total) */
  priceLine: (n: number, s: number) => `${n} ${n === 1 ? "reel" : "reels"} · ${s} s · on your key`,
  /** SR6: as priceLine, after a run */
  priceLinePaid: (n: number, s: number) => `${n} ${n === 1 ? "reel" : "reels"} · ${s} s · paid on your key`,
  runTicked: (n: number) => `Run ${n} ticked`,
  runTickedTip: "Runs only the reels you ticked",
  runAll: (n: number) => `Run all ${n}`,
  runOther: (n: number) => `Run the other ${n}`,
  runningBtn: "Running",
  download: (n: number) => `Download ${n}`,
  runAllTip: "Runs every reel with its prompt exactly as written · ⌘⏎",
  downloadTip: "Her versions, as they were made",
  // round 12 §3 a reel opened from the bulk: the mode row (`‹ Wan 3.0 Prime bulk` · `Reel 3 of 7` · ‹ ›)
  back: (mode: string) => `${mode} bulk`,
  /** not drawn as a pattern: the count is the bulk's */
  backTip: (n: number) => `Back to the bulk, all ${n} ${n === 1 ? "reel" : "reels"}`,
  reelOf: (i: number, n: number) => `Reel ${i} of ${n}`,
  changesHere: "Changes here are for this reel only",
  onlyThisReel: "Only this reel",
  // §1 / round 11 §5.1 / round 12 §3 the mode row's source line
  source: (n: number, src: string | null, forName: string | null) => `${n} ${n === 1 ? "reel" : "reels"}${src ? ` from ${src}` : ""}${forName ? ` · for ${forName}` : ""}`,
  sourceReel: (handle: string, len: string, forName: string | null) => [handle, len, forName ? `for ${forName}` : ""].filter(Boolean).join(" · "),
  srcNames: { trending: "Trending", saved: "Saved" } as Record<ReelsSource, string>,
  // round 11 BRIEF decision 11 (not drawn): the phone's two tabs
  tabs: { inputs: "Inputs", reels: "Reels" },
  tabsLabel: "Bulk panes",
  /** not drawn: the batch run's note (History shows it; the single Prepare's is "Prepared in the Studio") */
  runNote: (n: number) => `Bulk in the Studio · ${n} ${n === 1 ? "reel" : "reels"}`,
} as const;

/** the outfit as the bulk keeps it (useStudio's VideoDraft["outfit"]). Round 12 (F1): "pick" + `byHand` = the reel's outfit;
 *  anything else = no outfit picture (her ★ default never applies in a bulk) */
export type BulkOutfit = { mode: "pick" | "none" | null; byHand: OutfitLike | null };
/** the inputs every reel shares (the left pane) — and, per reel, the same shape with its own changes over them */
export type BulkInputs = {
  characterId: string | null;
  /** her default slots (the grid reads its ★ ticks from them while `pics` is null) */
  picks: Picks;
  pics: HerPicks | null;
  herExtras: HerExtra[];
  /** round 12 (F1): always no outfit in the shared inputs — a reel's own */
  outfit: BulkOutfit;
  note: string;
  /** round 12 (F1): always none in the shared inputs — a reel's own */
  props: Prop[];
  /** round 12 (F1): always none in the shared inputs — a reel's own */
  background: Background | null;
  settings: Settings;
};
/** the inputs a reel has of its own; a key absent = as for all (round 12: the outfit, background and props are only ever
 *  here) */
export type BulkOwn = Partial<Pick<BulkInputs, "pics" | "outfit" | "note" | "props" | "background" | "settings">>;
export const BULK_OWN_KEYS = ["pics", "outfit", "note", "props", "background", "settings"] as const;
export type BulkOwnKey = (typeof BULK_OWN_KEYS)[number];
/** a reel's run: ▶ / its own screen (one run, `alone`), Run ticked (a batch, `alone`), Run all / the other n (a batch). A
 *  batch child's id is read from the parent's view (`children`, in item order); until then `runId` is "" */
export type BulkRun = {
  runId: string; batchId: string | null; item: number | null; alone: boolean;
  status: "running" | "done" | "failed"; startedAt: number;
  /** her version (the generation the run made — its id for Download's zip) */
  video: string | null; genId: string | null;
  error: string | null;
  /** what the run paid (the run's own cost, once known) */
  usd: number;
};
export type BulkReel = {
  /** the trending / saved reel's id (the address's) */
  id: string;
  /** our copy (POST /api/studio/clip); null while it is made */
  clip: StudioClip | null;
  clipError: string | null;
  out: boolean;
  ticked: boolean;
  own: BulkOwn;
  prompt: string;
  /** the prompt was written by Simple prompts (the script) */
  simple: boolean;
  prepared: PreparedState | null;
  prep: PrepPhase;
  run: BulkRun | null;
  /** round 12 (F4): its pictures changed after its prompt was written (the prompt kept; Prepare all / Simple prompts / its
   *  screen write it again) */
  stale?: boolean;
};
export type BulkDraft = {
  v: 1;
  kind: "bulk";
  model: "wan";
  src: ReelsSource | null;
  /** the address it was opened from (bulkHandoffOf) — the same reels and For again keep it */
  handoff: string;
  shared: BulkInputs;
  reels: BulkReel[];
  savedAt?: number;
};
export type BulkReelState = "out" | "loading" | "noclip" | "waiting" | "unprepared" | "preparing" | "prepared" | "typed" | "stale" | "running" | "done" | "failed";

const WAN_MODEL = (): StudioModel => studioModelOf("wan") ?? STUDIO_MODELS[0];
/** Run ticked / Run all: ONE batch, this many at once (the Copy sheet's — the engine's WORKFLOW_LIMITS.maxConcurrency;
 *  the footer's "8 run at once") */
export const BULK_CONCURRENCY = 8;
/** the address's key: the reels in order and For (the source is a word, not a different bulk) */
export const bulkHandoffOf = (ids: readonly string[], forId: string | null | undefined): string => `bulk:${ids.join(",")}|${forId ?? ""}`;
const NO_OUTFIT: BulkOutfit = { mode: "none", byHand: null };
/** round 12 (F1): the shared inputs as a bulk keeps them — no outfit, no background, no props (they are each reel's own) */
export const bulkSharedOf = (x: BulkInputs): BulkInputs => ({ ...x, outfit: { ...NO_OUTFIT }, background: null, props: [] });
/** the address → a fresh bulk: the reels in order, nothing loaded, nothing prepared, her ★ defaults (filled once she is read) */
export function newBulkOf(ids: readonly string[], forId: string | null, src: ReelsSource | null): BulkDraft {
  return {
    v: 1, kind: "bulk", model: "wan", src, handoff: bulkHandoffOf(ids, forId),
    shared: { characterId: forId, picks: {}, pics: null, herExtras: [], outfit: { ...NO_OUTFIT }, note: "", props: [], background: null, settings: { ...DEFAULT_SETTINGS.wan } },
    reels: ids.map((id) => ({ id, clip: null, clipError: null, out: false, ticked: false, own: {}, prompt: "", simple: false, prepared: null, prep: { state: "idle" }, run: null })),
  };
}
/** a reel's inputs: its own changes over the shared ones (`i` null = the shared) */
export function bulkEffectiveOf(b: BulkDraft, i: number | null): BulkInputs {
  const own = i === null ? {} : (b.reels[i]?.own ?? {});
  return { ...b.shared, ...own } as BulkInputs;
}
const picsOfInputs = (c: CharacterWithAssets | null, x: BulkInputs): HerPicks => x.pics ?? herPicksFromSlots(c, x.picks, x.herExtras);
const picsKey = (p: HerPicks): string => JSON.stringify([p.ticked, p.added.map((a) => a.url)]);
/** the outfit a reel wears (round 12, F1): the one it was given on its row / its screen, else none — never her ★ default */
export const bulkOutfitOf = (o: BulkOutfit): OutfitLike | null => (o.mode === "pick" && o.byHand?.url ? o.byHand : null);
const propsKey = (ps: readonly Prop[]): string => JSON.stringify(ps.map((p) => [p.url, p.label]));
const settingsKey = (s: Settings): string => JSON.stringify([s.resolution, String(s.duration), s.ratio, s.audio, s.seed.trim()]);
/** what of `eff` differs from the shared inputs (the reel's own changes): her pictures, the outfit worn, the note, the
 *  props, the background, the settings. Equal again = as for all (the key goes). */
export function bulkOwnOf(shared: BulkInputs, eff: BulkInputs, c: CharacterWithAssets | null): BulkOwn {
  const own: BulkOwn = {};
  if (picsKey(picsOfInputs(c, eff)) !== picsKey(picsOfInputs(c, shared))) own.pics = picsOfInputs(c, eff);
  if ((bulkOutfitOf(eff.outfit)?.url ?? null) !== (bulkOutfitOf(shared.outfit)?.url ?? null)) own.outfit = eff.outfit;
  if (eff.note !== shared.note) own.note = eff.note;
  if (propsKey(eff.props) !== propsKey(shared.props)) own.props = eff.props;
  if ((eff.background?.id ?? null) !== (shared.background?.id ?? null)) own.background = eff.background;
  if (settingsKey(eff.settings) !== settingsKey(shared.settings)) own.settings = eff.settings;
  return own;
}
/** the shared inputs changed (the left pane, her switched): kept empty of an outfit, a background and props (F1); each reel
 *  keeps its own values for the keys it had of its own (equal to the new shared = gone). Her switched: the reels' own
 *  pictures of HER go; their outfits, backgrounds and props stay (Library pictures, not hers — round 12) */
export function bulkRediffOf(b: BulkDraft, next: BulkInputs, c: CharacterWithAssets | null): BulkDraft {
  const shared = bulkSharedOf(next);
  const switched = shared.characterId !== b.shared.characterId;
  const reels = b.reels.map((r, i) => {
    const keys = (Object.keys(r.own) as BulkOwnKey[]).filter((k) => !(switched && k === "pics"));
    if (!keys.length) return Object.keys(r.own).length ? { ...r, own: {} } : r;
    const prev = bulkEffectiveOf(b, i);
    const own = bulkOwnOf(shared, { ...shared, ...Object.fromEntries(keys.map((k) => [k, prev[k]])) } as BulkInputs, c);
    return { ...r, own: Object.fromEntries(keys.filter((k) => k in own).map((k) => [k, own[k]])) as BulkOwn };
  });
  return { ...b, shared, reels };
}
/** a bulk saved before round 12, read now (F1): the shared outfit, background and props dropped; each reel's own kept —
 *  an own "no outfit" / no background / no props is as for all now (the key goes) */
export function bulkRound12Of(b: BulkDraft): BulkDraft {
  const reels = b.reels.map((r) => {
    const own: BulkOwn = { ...r.own };
    if (own.outfit !== undefined && !bulkOutfitOf(own.outfit)) delete own.outfit;
    if (own.background !== undefined && !own.background) delete own.background;
    if (own.props !== undefined && !own.props.length) delete own.props;
    return Object.keys(own).length === Object.keys(r.own).length ? r : { ...r, own };
  });
  return { ...b, shared: bulkSharedOf(b.shared), reels };
}
/** the numbering and the payload of a reel's pictures (the shared ones, or its own — studioView.herNumberingOf: her places,
 *  the outfit, the background, her extras, the props — F2: the job's order) */
export function bulkNumberingOf(b: BulkDraft, i: number | null, c: CharacterWithAssets | null): HerNumbering {
  const eff = bulkEffectiveOf(b, i);
  return herNumberingOf(c, picsOfInputs(c, eff), { outfit: !!bulkOutfitOf(eff.outfit), background: !!eff.background, props: eff.props.length });
}
/** a reel's state (line 1's status) */
export function bulkStateOf(r: BulkReel): BulkReelState {
  if (r.out) return "out";
  if (r.run) return r.run.status;
  if (!r.clip) return r.clipError ? "noclip" : "loading";
  if (r.prep.state === "preparing") return "preparing";
  if (r.prep.state === "failed") return "unprepared";
  if (r.stale && r.prompt.trim()) return "stale";
  if (r.prepared && !r.prepared.cancelled) return "prepared";
  if (r.prompt.trim()) return "typed";
  return "waiting";
}
/** the seconds that go in (min(length, 14) — or the reel's own Length) */
export function bulkSecondsOf(b: BulkDraft, i: number): number {
  const r = b.reels[i];
  return r?.clip ? sentSecondsOf(WAN_MODEL(), r.clip.seconds, bulkEffectiveOf(b, i).settings.duration) : 0;
}
const firstLine = (s: string | null | undefined): string => (s ?? "").split(/\r?\n/)[0].trim();
const baseLabel = (t: HerTile): string => t.label.replace(/ ★$/, "");

// ── round 12 (F4): a reel's pictures changed after its prompt was written ─────────────────────────────────────────────
/** what a reel's prompt names, by picture: her ticked pictures in their places, its outfit, its background, its props */
export function bulkPicsSigOf(b: BulkDraft, i: number, c: CharacterWithAssets | null): string {
  const eff = bulkEffectiveOf(b, i);
  const n = bulkNumberingOf(b, i, c);
  return JSON.stringify([n.on.map((t) => [t.key, n.tokens[t.key] ?? ""]), bulkOutfitOf(eff.outfit)?.url ?? null, eff.background?.url ?? null, eff.props.map((p) => p.url)]);
}
const STALE_FROM: ReadonlySet<BulkReelState> = new Set(["prepared", "typed", "failed"]);
/** one change to the bulk (prev → next), settled: a reel whose prompt was written again (Prepare, Simple prompts, its screen
 *  — by hand too), or that runs, is not stale any more; a reel prepared or written (or failed) whose pictures changed goes
 *  stale — its paused prepared run is cancelled (`cancel`), `prepared` → null, `simple` → false, a failed run's word goes,
 *  unticked; its prompt is KEPT. A reel with no prompt yet just stays Not prepared. Same object back when nothing moved. */
export function bulkStaleOf(prev: BulkDraft, next: BulkDraft, c: CharacterWithAssets | null): { bulk: BulkDraft; cancel: string[] } {
  if (prev === next || prev.handoff !== next.handoff) return { bulk: next, cancel: [] };
  const cancel: string[] = [];
  let moved = false;
  const reels = next.reels.map((r, i) => {
    const p = prev.reels[i];
    if (!p || p.id !== r.id) return r;
    if (r.stale) {
      const written = r.prep.state === "preparing" || (!!r.prepared && !r.prepared.cancelled) || r.simple || r.prompt !== p.prompt || !r.prompt.trim() || r.run?.status === "running" || r.run?.status === "done";
      if (!written) return r;
      moved = true;
      return { ...r, stale: false };
    }
    if (!STALE_FROM.has(bulkStateOf(p)) || !STALE_FROM.has(bulkStateOf(r)) || !r.prompt.trim() || r.prompt !== p.prompt) return r;
    if (bulkPicsSigOf(prev, i, c) === bulkPicsSigOf(next, i, c)) return r;
    if (r.prepared && !r.prepared.cancelled) cancel.push(r.prepared.runId);
    moved = true;
    return { ...r, stale: true, prepared: null, simple: false, ticked: false, run: r.run?.status === "failed" ? null : r.run };
  });
  return moved ? { bulk: { ...next, reels }, cancel } : { bulk: next, cancel };
}

// ── round 12 §2.3 the rows ──────────────────────────────────────────────────────────────────────────────────────────────
/** a 60 × 80 tile in a row's References: `@Image1` · its name under it · its title; `remove` = the × (this reel's only) */
export type BulkTile = { key: string; url: string; tok: string; label: string; title: string; remove: { key: string; label: string } | null };
/** References (§2.3): `Her pictures · for all` (her ticked pictures in their places, then her extras — read-only here) and
 *  `This reel · only here` (its outfit, its background, its props — each with ×); the tokens as the job numbers them (F2) */
export function bulkRefGroupsOf(b: BulkDraft, i: number, c: CharacterWithAssets | null): { hers: BulkTile[]; mine: BulkTile[]; room: number; outfit: boolean } {
  const r = b.reels[i];
  const eff = bulkEffectiveOf(b, i);
  const n = bulkNumberingOf(b, i, c);
  const ownPics = r?.own.pics !== undefined;
  const hers: BulkTile[] = [];
  for (const t of [n.face, n.body, n.expressions, ...n.extras]) {
    const tok = t ? n.tokens[t.key] : undefined;
    if (!t || !tok) continue;
    const label = baseLabel(t);
    hers.push({ key: t.key, url: t.url, tok, label, title: ownPics ? BULK_COPY.ownTileTip(tok, label) : BULK_COPY.herTileTip(tok, label), remove: null });
  }
  const reel = i + 1;
  const mine: BulkTile[] = [];
  const o = bulkOutfitOf(eff.outfit);
  if (o && n.outfit) mine.push({ key: "outfit", url: o.url, tok: n.outfit, label: BULK_COPY.outfitTile, title: BULK_COPY.ownTileTip(n.outfit, `${BULK_COPY.outfitTile} · ${o.name}`), remove: { key: "outfit", label: BULK_COPY.takeOutfit(reel) } });
  if (eff.background && n.background)
    mine.push({ key: "bg", url: eff.background.url, tok: n.background, label: BULK_COPY.backgroundTile, title: BULK_COPY.ownTileTip(n.background, `${BULK_COPY.backgroundTile} · ${eff.background.name}`), remove: { key: "bg", label: BULK_COPY.takeBackground(reel) } });
  eff.props.forEach((p, k) => {
    const tok = n.props[k];
    const label = p.label.trim() || p.name || BULK_COPY.addPicture;
    if (tok) mine.push({ key: `prop:${k}`, url: p.url, tok, label, title: BULK_COPY.ownTileTip(tok, label), remove: { key: `prop:${k}`, label: BULK_COPY.takePicture(label, reel) } });
  });
  return { hers, mine, room: Math.max(0, MAX_PROPS - n.extras.length - eff.props.length), outfit: !!o };
}
const settingWords = (s: Settings, shared: Settings): string =>
  (["resolution", "duration", "ratio", "audio", "seed"] as const)
    .filter((k) => String(s[k]).trim() !== String(shared[k]).trim())
    .map((k) => (k === "duration" ? (s.duration === "auto" ? STUDIO_COPY.auto(null) : STUDIO_COPY.seconds(s.duration)) : k === "audio" ? `${STUDIO_COPY.set.audio} ${s.audio ? STUDIO_COPY.on : STUDIO_COPY.off}` : k === "seed" ? `${STUDIO_COPY.set.seed} ${s.seed.trim() || STUDIO_COPY.random}` : String(s[k])))
    .join(" · ");
/** §2.3 Only this reel: the yellow chips — its own note, the prompt edited by hand (and, not drawn, her pictures or the
 *  settings changed on its screen). Its outfit and other pictures are not chips: the row's tiles show them (round 12). */
export function bulkTagsOf(b: BulkDraft, i: number): string[] {
  const r = b.reels[i];
  if (!r || r.out) return [];
  const own = r.own;
  const tags: string[] = [];
  if (own.note !== undefined) tags.push(own.note.trim() ? BULK_COPY.tagNote(own.note.trim()) : BULK_COPY.tagNoNote);
  if (own.pics !== undefined) tags.push(BULK_COPY.tagPics);
  if (own.settings !== undefined) tags.push(BULK_COPY.tagSettings(settingWords(own.settings, b.shared.settings)));
  const st = bulkStateOf(r);
  if (r.prepared && r.prompt !== r.prepared.text && st !== "waiting" && st !== "preparing") tags.push(BULK_COPY.tagPrompt);
  return tags;
}
const handleOf = (c: StudioClip | null): string => (c?.handle ? (c.handle.startsWith("@") ? c.handle : `@${c.handle}`) : "");
/** her version's 112 × 199 slot (§2.3's table): a dashed slot with two lines (a spinner while preparing / running), her
 *  video (finished, read), or the stub (finished, not read yet) */
export type BulkSlot = { kind: "dash" | "video" | "stub"; spin: boolean; t1: string; t2: string; video: string | null; poster: string | null };
export type BulkRowView = {
  i: number; n: number; id: string; clip: StudioClip | null;
  handle: string; len: string; trim: boolean; out: boolean;
  /** the original's gradient: its whole length; the 2 px bar's used part (14 / length, over 14 s) */
  clipLen: string; usedPct: number;
  /** the seconds that go in, as a clock (her version's) */
  used: string;
  hers: BulkTile[]; mine: BulkTile[];
  /** `+ Outfit` (no outfit yet) · `+ Picture` (room left) — never while it prepares, runs or has run (F3) */
  askOutfit: boolean; askPicture: boolean; editable: boolean; outfit: boolean;
  tags: string[];
  state: BulkReelState; status: string; sub: string; title: string | null; tone: "mute" | "ink" | "faint" | "red"; strong: boolean; spin: boolean; check: boolean;
  slot: BulkSlot;
  /** the phone's status cell (round 11's): her version's still once finished (null = the stub tile) */
  her: { thumb: string | null } | null;
  ticked: boolean; canTick: boolean; canRun: boolean; runTitle: string; canLeave: boolean; noFace: boolean;
  seconds: number; usd: number; price: string | null;
};
/** one row (§2.3): the original ∣ her version ∣ line 1 (the reel, its price, its status) · References · Only this reel ∣
 *  ▶ Open › ×; `rate(resolution)` = $ per second */
export function bulkRowOf(b: BulkDraft, i: number, o: { c: CharacterWithAssets | null; rate: (resolution: string) => number; now: number }): BulkRowView {
  const r = b.reels[i];
  const st = bulkStateOf(r);
  const eff = bulkEffectiveOf(b, i);
  const seconds = bulkSecondsOf(b, i);
  const usd = seconds * o.rate(eff.settings.resolution);
  const price = approxUsd(usd);
  const len = r.clip ? clock(r.clip.seconds) : "";
  const out = st === "out";
  const n = bulkNumberingOf(b, i, o.c);
  const noFace = !!o.c && n.noFace;
  const run = r.run;
  const short = run?.runId ? runShortId(run.runId) : "";
  const elapsed = run ? clock((o.now - run.startedAt) / 1000) : "";
  const words: Record<BulkReelState, { status: string; sub: string; title: string | null; tone: BulkRowView["tone"]; strong?: boolean; spin?: boolean; check?: boolean }> = {
    out: { status: BULK_COPY.status.out, sub: "", title: null, tone: "faint" },
    loading: { status: BULK_COPY.status.loading, sub: "", title: null, tone: "mute", spin: true },
    noclip: { status: BULK_COPY.status.noclip, sub: "", title: firstLine(r.clipError) || null, tone: "red" },
    waiting: { status: BULK_COPY.status.waiting, sub: "", title: null, tone: "mute" },
    unprepared: { status: BULK_COPY.status.waiting, sub: "", title: r.prep.state === "failed" ? firstLine(r.prep.words) || null : null, tone: "red" },
    preparing: { status: BULK_COPY.status.preparing, sub: "", title: null, tone: "mute", spin: true },
    prepared: { status: BULK_COPY.status.prepared, sub: r.prepared ? BULK_COPY.subRun(runShortId(r.prepared.runId)) : "", title: null, tone: "ink", check: true },
    typed: { status: BULK_COPY.status.typed, sub: r.simple ? BULK_COPY.subSimple : BULK_COPY.subHand, title: null, tone: "ink", check: true },
    stale: { status: BULK_COPY.status.stale, sub: "", title: BULK_COPY.staleTip, tone: "ink" },
    running: { status: BULK_COPY.status.running, sub: elapsed, title: null, tone: "ink", spin: true },
    done: { status: BULK_COPY.status.done, sub: short ? BULK_COPY.subRun(short) : "", title: null, tone: "ink", strong: true },
    failed: { status: BULK_COPY.status.failed, sub: "", title: firstLine(run?.error) || null, tone: "red" },
  };
  const w = words[st];
  const canTick = (st === "prepared" || st === "typed") && !noFace;
  const canRun = (canTick || (st === "failed" && !!r.prompt.trim() && !noFace)) && !!r.clip;
  const editable = !out && st !== "preparing" && st !== "running" && st !== "done";
  const g = out ? { hers: [], mine: [], room: 0, outfit: false } : bulkRefGroupsOf(b, i, o.c);
  const S = BULK_COPY.slot;
  const dash = (t1: string, t2: string, spin = false): BulkSlot => ({ kind: "dash", spin, t1, t2, video: null, poster: null });
  const slot: BulkSlot =
    st === "out" ? dash(S.out, "")
    : st === "preparing" ? dash(S.preparing, S.writing, true)
    : st === "prepared" || st === "typed" ? dash(BULK_COPY.herVersion, S.ready)
    : st === "running" ? dash(S.running, S.about(elapsed || clock(0)), true)
    : st === "done" ? (run?.video ? { kind: "video", spin: false, t1: BULK_COPY.herVersion, t2: "", video: run.video, poster: posterUrlOf(run.video) ?? null } : { kind: "stub", spin: false, t1: BULK_COPY.herVersion, t2: "", video: null, poster: null })
    : dash(BULK_COPY.herVersion, S.lands);
  return {
    i, n: i + 1, id: r.id, clip: r.clip, handle: handleOf(r.clip), len: out ? len : BULK_COPY.len(len, price), trim: !out && !!r.clip && isOverCap(WAN_MODEL(), r.clip.seconds), out,
    clipLen: len, usedPct: r.clip && isOverCap(WAN_MODEL(), r.clip.seconds) ? Math.round((WAN_MODEL().cap / r.clip.seconds) * 1000) / 10 : 100, used: clock(seconds),
    hers: g.hers, mine: g.mine, askOutfit: editable && !g.outfit, askPicture: editable && g.room > 0, editable, outfit: g.outfit,
    tags: bulkTagsOf(b, i),
    state: st, status: w.status, sub: w.sub, title: w.title, tone: w.tone, strong: !!w.strong, spin: !!w.spin, check: !!w.check,
    slot,
    her: st === "done" ? { thumb: run?.video ? (posterUrlOf(run.video) ?? null) : null } : null,
    ticked: r.ticked && canTick, canTick, canRun, runTitle: BULK_COPY.runOne(price), canLeave: !out && st !== "running" && st !== "done" && st !== "preparing", noFace,
    seconds, usd, price,
  };
}
export type BulkView = {
  forAll: string;
  count: string;
  prep: { label: string; price: string; disabled: boolean; again: boolean };
  simpleDisabled: boolean;
  status: { kind: "setup" | "preparing" | "prepared" | "typed" | "running" | "finished"; text: string; spin: boolean; check: boolean };
  rows: BulkRowView[];
  all: { checked: "true" | "false" | "mixed"; disabled: boolean };
  footer: {
    price: string;
    ticked: { n: number; label: string; price: string | null; disabled: boolean; idx: number[] } | null;
    main: { kind: "run" | "running" | "download"; label: string; price: string | null; disabled: boolean; title: string; idx: number[] };
  };
  /** the reels the left pane's band counts (n in) */
  inCount: number;
  busy: boolean;
};
/** the whole bulk screen's words and states (§2.1–§2.5); `rate(resolution)` = the dry run's $ per second at that resolution
 *  (FALLBACK_RATE until it answers) */
export function bulkViewOf(b: BulkDraft, o: { c: CharacterWithAssets | null; rate: (resolution: string) => number; now: number }): BulkView {
  const rows = b.reels.map((_, i) => bulkRowOf(b, i, o));
  const inRows = rows.filter((r) => !r.out);
  const of = (s: BulkReelState) => inRows.filter((r) => r.state === s);
  const preparing = of("preparing").length;
  const running = of("running").length;
  const done = of("done");
  const failed = of("failed").length;
  const prepared = of("prepared");
  const typed = of("typed").length;
  const busy = preparing > 0 || running > 0;
  const noFace = !!o.c && bulkNumberingOf(b, null, o.c).noFace;
  const loading = of("loading").length > 0;
  const toPrepare = inRows.filter((r) => ["waiting", "unprepared", "prepared", "typed", "stale"].includes(r.state));
  const prepDisabled = busy || loading || !o.c || noFace || !toPrepare.length;
  const ranAll = inRows.length > 0 && inRows.every((r) => r.state === "done" || r.state === "failed");
  const alone = inRows.filter((r) => b.reels[r.i].run?.alone).length;
  const money = (usd: number) => `$${(Math.round(usd * 100) / 100).toFixed(2)}`;
  let status: BulkView["status"];
  if (preparing) status = { kind: "preparing", text: BULK_COPY.preparing(preparing), spin: true, check: false };
  else if (running) status = { kind: "running", text: BULK_COPY.running(done.length, running), spin: true, check: false };
  else if (ranAll && done.length) {
    const usd = done.reduce((a, r) => a + (b.reels[r.i].run?.usd || r.usd), 0);
    status = { kind: "finished", text: BULK_COPY.finished(done.length, money(usd), failed), spin: false, check: true };
  } else if (prepared.length) {
    const cost = prepared.reduce((a, r) => a + (b.reels[r.i].prepared?.cost ?? 0), 0);
    const edited = prepared.filter((r) => b.reels[r.i].prompt !== b.reels[r.i].prepared?.text).length;
    status = { kind: "prepared", text: BULK_COPY.prepared(prepared.length, cost > 0 ? `$${cost.toFixed(3)}` : null, edited), spin: false, check: true };
  } else if (typed) status = { kind: "typed", text: BULK_COPY.typed(typed), spin: false, check: true };
  else status = { kind: "setup", text: BULK_COPY.setup(inRows.filter((r) => r.outfit).length, inRows.length), spin: false, check: false };
  const tickable = rows.filter((r) => r.canTick);
  const ticked = rows.filter((r) => r.ticked);
  const seconds = inRows.reduce((a, r) => a + r.seconds, 0);
  const toRun = inRows.filter((r) => !b.reels[r.i].run);
  const ready = (r: BulkRowView) => (r.state === "prepared" || r.state === "typed") && !r.noFace && !!r.clip;
  const sum = (rs: readonly BulkRowView[]) => approxUsd(rs.reduce((a, r) => a + r.usd, 0));
  const anyRan = inRows.some((r) => !!b.reels[r.i].run);
  // §2.5: running with no outfit is allowed — nothing here asks for one; a reel whose pictures changed (stale) waits
  const main: BulkView["footer"]["main"] = running
    ? { kind: "running", label: BULK_COPY.runningBtn, price: null, disabled: true, title: BULK_COPY.runAllTip, idx: [] }
    : toRun.length
      ? { kind: "run", label: anyRan ? BULK_COPY.runOther(toRun.length) : BULK_COPY.runAll(toRun.length), price: sum(toRun), disabled: preparing > 0 || noFace || !toRun.every(ready), title: BULK_COPY.runAllTip, idx: toRun.map((r) => r.i) }
      : { kind: "download", label: BULK_COPY.download(done.length), price: null, disabled: !done.length, title: BULK_COPY.downloadTip, idx: done.map((r) => r.i) };
  return {
    forAll: BULK_COPY.forAll(inRows.length),
    count: BULK_COPY.countIn(inRows.length, rows.length - inRows.length, alone),
    // round 11 §7 `≈ $0.01 × reels in` — the reels it would prepare now (all in while it is off: running, finished); never a $0
    prep: { label: prepared.length ? BULK_COPY.prepareAllAgain : BULK_COPY.prepareAll, price: (toPrepare.length || inRows.length) ? `≈ $${((toPrepare.length || inRows.length) * 0.01).toFixed(2)}` : "", disabled: prepDisabled, again: prepared.length > 0 },
    simpleDisabled: prepDisabled,
    status,
    rows,
    all: { checked: tickable.length && ticked.length === tickable.length ? "true" : ticked.length ? "mixed" : "false", disabled: !tickable.length || busy },
    footer: {
      price: ranAll && done.length ? BULK_COPY.priceLinePaid(inRows.length, seconds) : BULK_COPY.priceLine(inRows.length, seconds),
      ticked: ticked.length && !busy ? { n: ticked.length, label: BULK_COPY.runTicked(ticked.length), price: sum(ticked), disabled: noFace, idx: ticked.map((r) => r.i) } : null,
      main,
    },
    inCount: inRows.length,
    busy,
  };
}
/** the mode row's source line (§1: `7 reels from Trending · for Elena/Valentine`; round 12 §3, a reel opened: `@lena.moves ·
 *  0:12 · for Elena/Valentine` — `Reel 3 of 7` is the h1 now) */
export function bulkSourceLineOf(b: BulkDraft, view: number | null, forName: string | null): string {
  const r = view === null ? null : b.reels[view];
  if (!r) return BULK_COPY.source(b.reels.length, b.src ? BULK_COPY.srcNames[b.src] : null, forName);
  return BULK_COPY.sourceReel(handleOf(r.clip), r.clip ? clock(r.clip.seconds) : "", forName);
}
/** round 12 §3 (F5): a reel opened — the mode row's `Reel 3 of 7`, the back link's title, and ‹ › — the reel before / after
 *  it that is in (left-out reels skipped; round the end, as the drawing does); null = no other reel in */
export function bulkReelNavOf(b: BulkDraft, view: number): { title: string; backTip: string; prev: { i: number; label: string } | null; next: { i: number; label: string } | null } {
  const n = b.reels.length;
  const step = (d: 1 | -1) => {
    for (let k = 1; k < n; k++) {
      const i = (view + d * k + n * k) % n;
      if (!b.reels[i]?.out) return { i, label: BULK_COPY.reelOf(i + 1, n) };
    }
    return null;
  };
  return { title: BULK_COPY.reelOf(view + 1, n), backTip: BULK_COPY.backTip(n), prev: step(-1), next: step(1) };
}
/** the opened reel's inputs that carry `Only this reel` (round 11 §3.6; round 12 F6: her pictures and the note only — the
 *  outfit, background and props on its screen are always this reel's) */
export function bulkOwnFlagsOf(b: BulkDraft, view: number): Record<"pics" | "note", boolean> {
  const own = b.reels[view]?.own ?? {};
  return { pics: own.pics !== undefined, note: own.note !== undefined };
}
/** what one reel's Run sends (runBodyOf's source — the single Run's, the reel's own inputs over the shared ones: its own
 *  outfit, background and props; `clip` = the copy that goes: the prepared run's trimmed one, else the reel's, trimmed
 *  first when over 14 s) */
export function bulkRunSourceOf(b: BulkDraft, i: number, o: { c: CharacterWithAssets; clip: string }): RunInputsSource {
  const r = b.reels[i];
  const eff = bulkEffectiveOf(b, i);
  const n = bulkNumberingOf(b, i, o.c);
  const o2 = bulkOutfitOf(eff.outfit);
  const worn = outfitNowOf(o2 ? "pick" : "none", o2, null);
  return {
    model: WAN_MODEL(), clip: o.clip, characterId: o.c.id, picks: picksOfNumbering(n), outfit: { mode: worn.mode, id: worn.outfit?.id ?? null, url: worn.outfit?.url ?? null },
    note: eff.note, prompt: r.prompt, settings: eff.settings, voice: null, props: eff.props, background: eff.background,
    herExtras: herExtrasOfNumbering(n), ...(n.extraProps.length ? { extraProps: n.extraProps } : {}),
  };
}
/** Simple prompts: the script's prompt for one reel (its own pictures, outfit, background and note) */
export function bulkSimplePromptOf(b: BulkDraft, i: number, o: { c: CharacterWithAssets }): string | null {
  const eff = bulkEffectiveOf(b, i);
  const n = bulkNumberingOf(b, i, o.c);
  return simplePromptOf({ model: WAN_MODEL(), name: o.c.name, gender: o.c.gender, picks: picksOfNumbering(n), outfit: !!bulkOutfitOf(eff.outfit), background: !!eff.background, note: eff.note });
}
/** the address with the reel opened (`?open=3`) or the table again (null) — the other params kept */
export function bulkOpenHref(path: string, search: string, view: number | null): string {
  const sp = new URLSearchParams(search);
  if (view === null) sp.delete("open");
  else sp.set("open", String(view + 1));
  const q = sp.toString().replace(/%2C/gi, ",");
  return `${path}${q ? `?${q}` : ""}`;
}

export { STUDIO_MODELS, studioModelOf };
