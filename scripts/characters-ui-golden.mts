// The Characters golden (Hairline U5, 2026-10-12 — Hairline README §6; round 7 CHANGES §9 "Agency names row + picker";
// docs/HAIRLINE_PLAN.md D7 / D8 / D14; the phone package CHANGES §6). Pins:
//   (a) the cards' reference chips for known asset sets ("Face · 2", "No body", "Sheet · 1", "No voice"; VO1: "Voice" /
//       "Voice · 2" from the agency's voices for her agency names)
//   (b) the meta lines: "3 characters · 227 videos", "196 videos · last used today", the last-used words, the id chip
//   (c) the reference tiles and their tags from for_use ("Main · every model", "For Nano Banana 2", "Main · Wan 3.0",
//       "For Qwen 2.1", "Not used yet"), the main first, the tags asked once
//   (d) the agency picker's rows: free / "added" / "on {character}", alphabetical with the taken last, the search,
//       case aside; the not-listed dot; add / remove
//   (e) the agency row rendered: chips + × labels + tooltips, "none yet", the + (tooltip, label, --m-sel when open),
//       the open picker's search / section / rows / "Nothing matches"; the phone sizes' classes
//   (f) References rendered: the group labels, the add tiles' words, the tags, the tile menu's absence on the phone
//   (g) the server's for_use words (charactersUses) and readAgencyNames
//   (h) EX1 (2026-10-25 — was AR1's Solo / Full sheet sections): the Extras group (a label each, no ★, the label asked
//       before the upload), the four kinds, the soft failure before phase-bp, the migration
//   (i) MP1 (2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §A): "Made with" in pages of 200 —
//       mergePage (dedupe by id, newest first by the raw created_at then id, `hasMore` on a full page only, `oldest` /
//       `oldestId` = the last row's raw created_at with its microseconds and its id — twins share a created_at, an empty
//       page); the next page's query (below the cursor by created_at, then id; ordered so); the one match (src/lib/characterRows.ts,
//       re-exported by useCharacterData); the sentinel rendered (empty, "Reading…" while reading) and its CSS
//   (j) LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §D): the live tick reads only the in-flight rows —
//       isInflightRow (pending / processing; error / cancelled are final), inflightIds (newest first, ≤ 40), mergeById
//       (by id, in place, the order kept, nothing added or dropped, the same array when nothing changed — no `hasMore`,
//       no cursor); the hook's wiring (the tick's by-id read with the same match, `live` on the in-flight rows, the first
//       page on the mount and on focus ≤ once per 15 s — never on the tick)
//   (k) VO1 (2026-11-01 — opus5-changes/2026-11-01-agency-voices/BRIEF.md): the agency's voices — readVoices on the
//       listing's shape (3 rows) and its bad rows (no sample_url, http, another host, bad tags, a repeat: skipped, ONE
//       line), voicesForNames (case aside, several per model, no match), agencyVoices (not configured → mock with no call;
//       a failure never kept; one read an hour; callers share a read out; the bearer only in the header), the route, the
//       hook, the voice section rendered (one / two voices: names, note, <audio> only for an allowed host; none: D7's
//       empty tile), the CSS, the words (no provider named), no /speak
//   (l) CH1 (2026-11-05 — opus5-changes/2026-11-05-character-library-voices-ch1/BRIEF.md §4): the Library section (the
//       head, "Open in the Library"'s href, "Add from the Library", the empty line; her folder — two linked pictures + her ★
//       default — drawn through the Library's own parts (CharacterFolder → useLibraryBody + LibraryDetail): the tiles, the
//       Upload tile, the detail's "Remove from Anna Lush" byte for byte the Library page's; the drop words; the phone; the
//       wiring — the pick window → ONE link POST, the drop → the Library's upload; the sections' order); the voice tiles
//       (VoiceTile: 48 bars, the seeded pattern stable for an id and different between ids, ◯▶, Download / Open's hrefs, no
//       <audio controls>, the disabled state); the pure helpers (voiceWave: peaksOf, seededBars, barHeights, voiceClock,
//       canDecodeSample) pinned; §1b the References lightbox (refLightboxItems: the group's originals as the set; a tile's
//       picture → the lightbox's open key; the "…" menu control on the desktop; the phone's tiles tappable)
//   REPINS (CH1, each named where it stands): (f) the phone's tiles are buttons now (0 → 4); (k) the voice tile's <audio> has
//       no controls (the native player went); (k) the CSS: the tile's <audio> is not drawn (display:none)
//   LB6 (2026-11-06 — opus5-changes/2026-11-06-library-cuts-lb6/BRIEF.md): REPINS in (l), each named where it stands — the fixture's
//       roster carries no default outfit (the tee, Anna's ★ default before, is an ordinary unlinked picture now: her folder = her
//       links), so her grid is the zip + the room, no ★ chip, the tee's detail is gone from the section, the detail's Add to… is the
//       phone's; NEW (m) the settings sheet without its Default outfit row (and its words), (n) Select mode on her section (the hover
//       box, the bar at the strip's right end: Rename · Move to · Remove from <name> · Done; the phone's summary in place of the strip)
//   UI1 (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI1-foundation.md): NEW (o) the reference slots' model
//       (slotsModel.ts — slots and extras, the count, the card's chips, placeFiles and its toast, Put in a slot, the lightbox's
//       order, addedOn, her turn's numbers and maths, the templates, a tile's words, the figures and marks) and its CSS (the
//       tokens in both themes in hairline.css, the masks and the figure files, the sizes, the states, the turn, the phone)
//   UI2 (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md): the References sheet of 18 replaces the Face ·
//       Body · Expression sheet groups — REPINS marked "UI2 REPIN" where they stand: (c) the tile tags (five retired, an extraTag check
//       and the words' removal in their place), (f) all five, (h) the groups, the extras' class (.ch-xref), the soft failure (by
//       place), (l) §1b the lightbox's set (all of hers: slots, then extras), an extra, the lightbox on a reference, the wiring; NEW
//       (p) the sheet drawn (1440 and 390), its states, the slot menu, Put in a slot, the drop card, Templates' place, Extras going
//       up, her turn's stage (TurnStage.tsx) with and without a turn, the page's wiring, the toast's onDismiss, its CSS
//   INT1 (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-INT1-integration.md): the slices wired — REPINS marked "INT1
//       REPIN" where they stand: (l) §1b the four checks onto UI3's slotLightboxItems (refLightboxItems / withAddedBy gone), (m) the
//       settings sheet without its Thumbnail row, (p) the bar's one read per batch (dropDone by the read's number) and the Put's
//       block (the slot's red cleared, the slot held); (o) the UI1 phone block read up to the UI2 head and (p) the UI2 CSS up to
//       Fable's phone glue of the 2026-11-11 walk (pinned beside it); NEW (l) the lightbox's handlers and held pictures
//        npm run characters:ui-golden   (exit 0 = N/N OK)
// the `.css` imports of the components (lightbox.css via LibraryPage → LibrarySelect → CompareLightbox, since CP1 c4a5adde,
// 12-03) stubbed first, as library-ui does (RD5b): without it tsx stopped at lightbox.css and no check ran
import "./fixtures/css-stub.mts";
import { readFileSync, readdirSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup as renderBare } from "react-dom/server";
import type { ReactElement } from "react";
import AgencyNamesMod from "@/components/characters/AgencyNames";
import ReferencesMod from "@/components/characters/References";
import CandidPhotosMod, { GenerationPicker as GenerationPickerMod, type CandidGenerations } from "@/components/characters/CandidPhotos";
import { CANDID_COPY, CANDID_SOURCE_WORDS, candidLightboxItems, candidRatioOf, candidSourcesOf, generationPicksOf } from "@/components/characters/candidsModel";
import { ROW_FILLER } from "@/components/feed/feedItems";
import { CANDID_ROLE, candidRowsOf, candidsOf, type CandidPhoto } from "@/lib/characters";
import { candidCopyKey } from "@/lib/charactersServer";
import {
  CH_COPY,
  agencyRows,
  extraTag,
  lastUsedLine,
  lastUsedWords,
  notListed,
  oneMeta,
  ownerOfName,
  refChips,
  shortCharacterId,
  tagsOf,
  withName,
  withoutName,
} from "@/components/characters/characterModel";
import type { ReferencesProps } from "@/components/characters/References";
import { displayUrl, thumbUrl } from "@/lib/thumb";
import { emptyAssets, groupAssets, slotOfAsset, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { familyOfId, forUseName, prettyModelName, sharedWords, workerUseName } from "@/lib/charactersUses";
import { readAgencyNames, readTurnVideos } from "@/lib/charactersServer";
import { INFLIGHT_READ_MAX, inflightIds, isInflightRow, mergeById, mergePage, newestFirst } from "@/components/characters/madeWithPages";
import { characterRowsFilter } from "@/lib/characterRows";
import MadeWithMod, { finalGenerationsOf } from "@/components/characters/MadeWith";
import type { Job } from "@/lib/jobs";
import * as CharacterPageMod from "@/components/characters/CharacterPage";
import type { GenRow } from "@/lib/jobs";
import { storageBase } from "@/lib/brand";
import { AGENCY_VOICES_TTL_MS, agencyVoices, forgetAgencyVoices, isPlayableSample, readVoices, voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { TrendingSourceError } from "@/lib/trending/errors";
import { slotLightboxItems } from "@/components/characters/slotLightbox";
import LightboxMod from "@/components/lightbox/Lightbox";
import * as LibraryPageMod from "@/components/library/LibraryPage";
import { characterPictures, type LibCharacter } from "@/components/library/libraryModel";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
// CH1 (12-12): every render under the app router, as the app runs — her Library section's detail hands a picture to the
// Studio (useDetailActions → useRouter), as the Library page's does; a context provider draws nothing (the bytes are the same)
const STUB_ROUTER = { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
const renderToStaticMarkup = (el: ReactElement): string => renderBare(h(AppRouterContext.Provider, { value: STUB_ROUTER }, el));
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { claimPlayback, releasePlayback } from "@/components/voice/onePlayer";
import { VOICE_BARS, VOICE_BAR_H, VOICE_BAR_MIN, barHeights, canDecodeSample, peaksOf, seededBars, voiceClock } from "@/lib/voiceWave";
import type { WardrobeItem } from "@/lib/wardrobe";
import { SLOTS, SLOT_ROWS_PHONE, slotIsDefault, slotRole, slotTitle } from "@/lib/characterSlots";
import {
  FIGURE_NUMBERS,
  SHEET_ROWS_DESKTOP,
  SLOT_COPY,
  SLOT_MARK_PATHS,
  SLOT_SIZE_PX,
  addedOn,
  filledCount,
  filledSlots,
  lightboxOrder,
  pageMeta,
  placeFiles,
  putInSlotGrid,
  setChips,
  slotAssets,
  slotFigure,
  slotMarkPath,
  slotMatchOf,
  slotTile,
  templateViews,
  templatesFor,
  herVideos,
  videoPanels,
  videoSlots,
} from "@/components/characters/slotsModel";

const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const AgencyNames = comp(AgencyNamesMod);
const References = comp(ReferencesMod);
const CandidPhotos = comp(CandidPhotosMod);
const GenerationPicker = comp(GenerationPickerMod);
const MadeWith = comp(MadeWithMod);
// VO1: a named export of a "use client" module (tsx may hand it on the namespace or under `default`)
const VoiceSection = ((CharacterPageMod as unknown as { VoiceSection?: unknown }).VoiceSection ??
  (CharacterPageMod as unknown as { default: { VoiceSection: unknown } }).default.VoiceSection) as typeof CharacterPageMod.VoiceSection;

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const count = (html: string, needle: string) => html.split(needle).length - 1;

let n = 0;
const asset = (role: CharacterRole, over: Partial<CharacterAsset> = {}): CharacterAsset => ({
  id: `a${++n}`,
  character_id: "c1",
  role,
  url: `https://storage.realstagram.ai/characters/u/c1/refs/${role}-${n}.jpg`,
  name: `${role}-${n}.jpg`,
  width: 900,
  height: 1200,
  is_default: false,
  sort: n,
  created_at: `2026-10-0${n}T10:00:00Z`,
  for_use: "any",
  label: null,
  ...over,
});
const character = (id: string, name: string, assets: CharacterAsset[], agency: string[] = []): CharacterWithAssets => {
  const grouped = emptyAssets();
  for (const a of assets) grouped[a.role].push(a);
  return {
    id,
    user_id: "u",
    name,
    gender: "woman",
    template_id: null,
    notes: "",
    extra: "",
    settings: {},
    default_outfit_id: null,
    avatar_url: null,
    agency_names: agency,
    created_at: "2026-09-25T10:00:00Z",
    updated_at: "2026-10-12T10:00:00Z",
    assets: grouped,
    default_outfit: null,
  };
};

// Elena as drawn: face ★ any + a Nano Banana 2 version; body ★ Wan 3.0 + a Qwen 2.1 version; no sheet
const elena = character(
  "57ca70db-0000-4000-8000-000000000001",
  "Elena/Valentine",
  [
    asset("face", { is_default: true }),
    asset("face", { for_use: "google/nano-banana-2" }),
    asset("body", { is_default: true, for_use: "alibaba/wan-3.0" }),
    asset("body", { for_use: "qwen21-bfs" }),
  ],
  ["Valentine", "Elsa"],
);
const isabelle = character("a41c0e92-0000-4000-8000-000000000002", "Isabelle", [asset("face", { is_default: true })], ["Belle"]);
const aria = character("3d7b5f10-0000-4000-8000-000000000003", "Aria", [asset("face", { is_default: true }), asset("expressions", { is_default: true })], []);
const names = { "google/nano-banana-2": "Nano Banana 2", "alibaba/wan-3.0": "Wan 3.0", "qwen21-bfs": "Qwen 2.1" };

// VO1: the agency's listing in the shape it answered on 2026-11-01 (GET /api/v1/voices — 3 voices; the ids and Valentine's French tag are stand-ins) + Anna's second
// voice (Adam: several per model)
const SAMPLE = (id: string) => `https://ascensus-storage.adam-mgmt-pro.workers.dev/o/voiceovers/samples/${id}.mp3`;
const LISTING = {
  voices: [
    { model: "Anna", market: "US", voice_id: "vAnnaLush01", voice_name: "Anna Lush", tags: ["Chatting", "Marketing"], note: "Chatting · Marketing", sample_url: SAMPLE("vAnnaLush01"), updated_at: "2026-11-01T09:12:00.000Z" },
    { model: "Elena", market: "US", voice_id: "vElena01", voice_name: "Elena", tags: [], note: null, sample_url: SAMPLE("vElena01"), updated_at: "2026-11-01T09:12:00.000Z" },
    { model: "Valentine", market: "FR", voice_id: "vValentine02", voice_name: "Valentine v2", tags: ["Pour les vidéos marketing : voix posée, accent parisien léger"], note: "Pour les vidéos marketing : voix posée, accent parisien léger", sample_url: SAMPLE("vValentine02"), updated_at: "2026-11-01T09:12:00.000Z" },
  ],
  tones: [{ key: "natural", label: "Natural", hint: "as she talks" }, { key: "energetic", label: "Energetic", hint: "" }, { key: "calm", label: "Calm", hint: "" }],
  max_chars: 1000,
};
const ANNA_STORIES = { model: "Anna", market: "US", voice_id: "vAnnaStories", voice_name: "Anna Stories", tags: ["Stories"], note: "Stories", sample_url: SAMPLE("vAnnaStories"), updated_at: "2026-11-01T09:12:00.000Z" };
const VOICES: AgencyVoice[] = readVoices({ ...LISTING, voices: [...LISTING.voices, ANNA_STORIES] }, () => {});

// (a) the chips
check("(a) Elena's chips", refChips(elena), [
  { label: "Face · 2", ok: true },
  { label: "Body · 2", ok: true },
  { label: "No sheet", ok: false },
  { label: "No voice", ok: false },
]);
check("(a) Isabelle's chips", refChips(isabelle).map((c) => c.label), ["Face · 1", "No body", "No sheet", "No voice"]);
check("(a) Aria's chips", refChips(aria).map((c) => c.label), ["Face · 1", "No body", "Sheet · 1", "No voice"]);
check("(a) no face", refChips(character("x", "X", [])).map((c) => c.label)[0], "No face");
check("(a) VO1 with the agency's voices: Elena/Valentine (Valentine: one voice) → \"Voice\" ok; Isabelle (Belle: none) → \"No voice\"; Anna (two voices, \" anna \" case aside) → \"Voice · 2\"; no names → \"No voice\"", [
  refChips(elena, VOICES)[3], refChips(isabelle, VOICES)[3], refChips(character("an", "Anna", [], [" anna "]), VOICES)[3], refChips(aria, VOICES)[3], refChips(elena, [])[3],
], [{ label: "Voice", ok: true }, { label: "No voice", ok: false }, { label: "Voice · 2", ok: true }, { label: "No voice", ok: false }, { label: "No voice", ok: false }]);
check("(a) VO1 the other three chips are unchanged by the voices", refChips(elena, VOICES).slice(0, 3), refChips(elena).slice(0, 3));

// (b) meta lines
const NOW = new Date(2026, 9, 12, 15, 0).getTime();
check("(b) the title row's meta", [CH_COPY.allMeta(3, 227), CH_COPY.allMeta(1, 1)], ["3 characters · 227 videos", "1 character · 1 video"]);
check("(b) last used words", [
  lastUsedWords(new Date(2026, 9, 12, 9).toISOString(), NOW),
  lastUsedWords(new Date(2026, 9, 11, 22).toISOString(), NOW),
  lastUsedWords(new Date(2026, 9, 8, 9).toISOString(), NOW),
  lastUsedWords(new Date(2026, 8, 26, 9).toISOString(), NOW),
  lastUsedWords(new Date(2025, 8, 26, 9).toISOString(), NOW),
  lastUsedWords(null, NOW),
], ["today", "yesterday", "Thursday", "26 September", "26 September 2025", null]);
check("(b) the card's last line", [lastUsedLine(new Date(2026, 9, 12, 9).toISOString(), NOW), lastUsedLine(null, NOW)], ["Last used today", "Not used yet"]);
check("(b) the one-character meta", [oneMeta(196, new Date(2026, 9, 12, 9).toISOString(), NOW), oneMeta(1, null, NOW)], ["196 videos · last used today", "1 video"]);
check("(b) the id chip", shortCharacterId("57ca70db-0000-4000-8000-000000000001"), "57ca70db");

// (c) reference tiles + tags
// UI2 REPIN (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md; the handoff's CHANGES "Removed": per
// picture "Main · every model", "Not used yet"; a slot serves every model, one picture per slot): RETIRED "(c) face tiles", "(c) body
// tiles", "(c) an untagged second version", "(c) kinds + an unknown tag", "(c) no ★" — refTag / refTiles drew the Face · Body ·
// Expression sheet groups, which the sheet of 18 replaces (slotsModel.ts; (o) and (p) pin it). The extras keep their tags
// (extraTag), pinned here in their place.
check("(c) UI2 an extra's tag (extraTag — the only tags left on the page): untagged \"Every model\", a model's name from the uses, videos / pictures, an unknown tag as itself", [
  extraTag(asset("extra", { label: "A" }), names), extraTag(asset("extra", { label: "B", for_use: "qwen21-bfs" }), names), extraTag(asset("extra", { label: "C", for_use: "video" }), {}),
  extraTag(asset("extra", { label: "D", for_use: "image" }), {}), extraTag(asset("extra", { label: "E", for_use: "acme/x" }), {}),
], ["Every model", "For Qwen 2.1", "For videos", "For pictures", "For acme/x"]);
check("(c) UI2 the words the sheet replaced are gone from CH_COPY (the section's line, the three groups and their add tiles, Main · …, Not used yet as a tag, the Extras line); the card's \"Not used yet\" (lastUsedLine) stays", [
  ["referencesSub", "groups", "mainEvery", "main", "untagged", "extrasSub"].filter((k) => k in CH_COPY), [CH_COPY.extras, CH_COPY.extrasAdd, CH_COPY.extraOpen("Tattoo"), CH_COPY.extraOptions("Tattoo")], lastUsedLine(null, 0),
], [[], ["Extras", "Add an extra", "Open Tattoo", "Options for Tattoo"], "Not used yet"]);
check("(c) the tags to ask", tagsOf(elena).sort(), ["alibaba/wan-3.0", "google/nano-banana-2", "qwen21-bfs"]);

// (d) the picker's rows
const AGENCY = ["Valentine", "Elsa", "Belle", "Mila", "Nora", "Sasha", "Luna", "Ivy", "Jade", "Rosa"];
const owners = [elena, isabelle, aria].map((c) => ({ id: c.id, name: c.name, agency_names: c.agency_names }));
const rows = agencyRows(AGENCY, elena.id, owners, "");
check("(d) alphabetical, the taken last", rows.map((r) => r.name), ["Elsa", "Ivy", "Jade", "Luna", "Mila", "Nora", "Rosa", "Sasha", "Valentine", "Belle"]);
check("(d) the states + notes", rows.filter((r) => r.state !== "free").map((r) => [r.name, r.state, r.note]), [
  ["Elsa", "added", "added"],
  ["Valentine", "added", "added"],
  ["Belle", "other", "on Isabelle"],
]);
check("(d) from Isabelle: Valentine / Elsa on Elena/Valentine", agencyRows(AGENCY, isabelle.id, owners, "").filter((r) => r.state === "other").map((r) => r.note), ["on Elena/Valentine", "on Elena/Valentine"]);
check("(d) the search: trimmed, contained, case aside", agencyRows(AGENCY, aria.id, owners, "  LE ").map((r) => r.name), ["Belle", "Valentine"]);
check("(d) nothing matches", agencyRows(AGENCY, aria.id, owners, "zz").length, 0);
check("(d) a repeat in the list once", agencyRows(["Mila", "mila"], aria.id, owners, "").length, 1);
check("(d) the owner, case aside", [ownerOfName("valentine", owners)?.name, ownerOfName("Mila", owners)], ["Elena/Valentine", null]);
check("(d) not on the list (the dot)", [notListed("Valentine", AGENCY), notListed("Old", AGENCY), notListed("Old", null)], [false, true, false]);
check("(d) add at the end / remove", [withName(["Valentine"], "Elsa"), withName(["Valentine"], "valentine"), withoutName(["Valentine", "Elsa"], "VALENTINE")], [
  ["Valentine", "Elsa"],
  ["Valentine"],
  ["Elsa"],
]);

// (e) the agency row rendered
const noop = () => {};
const row = renderToStaticMarkup(h(AgencyNames, { me: elena.id, names: ["Valentine", "Elsa"], characters: owners, list: AGENCY, onAdd: noop, onRemove: noop }));
check("(e) the label + two chips, their × and tooltips", [
  count(row, ">Agency names<"),
  count(row, 'class="ag-chip"'),
  count(row, 'aria-label="Remove Valentine"'),
  count(row, 'title="What the agency calls her: Elsa"'),
  count(row, "none yet"),
], [1, 2, 1, 1, 0]);
check("(e) the +", [count(row, 'title="Add a name from the agency’s list"'), count(row, 'aria-label="Add an agency name"'), count(row, 'class="ag-add"')], [1, 1, 1]);
const emptyRow = renderToStaticMarkup(h(AgencyNames, { me: aria.id, names: [], characters: owners, list: AGENCY, onAdd: noop, onRemove: noop }));
check("(e) no names: none yet", [count(emptyRow, '<span class="none">none yet</span>'), count(emptyRow, 'class="ag-chip"')], [1, 0]);
const dropped = renderToStaticMarkup(h(AgencyNames, { me: aria.id, names: ["Old"], characters: owners, list: AGENCY, onAdd: noop, onRemove: noop }));
check("(e) a dropped name: the faint dot + not on the agency’s list", [count(dropped, 'class="dot"'), count(dropped, 'title="not on the agency’s list"')], [1, 1]);
const open = renderToStaticMarkup(h(AgencyNames, { me: elena.id, names: ["Valentine", "Elsa"], characters: owners, list: AGENCY, defaultOpen: true, onAdd: noop, onRemove: noop }));
check("(e) open: the + on, the picker's search + section", [
  count(open, 'class="ag-add on"'),
  count(open, 'placeholder="Search the agency’s names"'),
  count(open, ">From the agency’s list<"),
  count(open, 'class="ag-pop hl-pop"'),
], [1, 1, 1, 1]);
check("(e) open: the rows free / added / other", [count(open, 'data-state="free"'), count(open, 'data-state="added"'), count(open, 'data-state="other"'), count(open, ">on Isabelle<"), count(open, ">added<")], [7, 2, 1, 1, 2]);
const nothing = renderToStaticMarkup(h(AgencyNames, { me: elena.id, names: [], characters: owners, list: [], defaultOpen: true, onAdd: noop, onRemove: noop }));
check("(e) open with nothing to list: Nothing matches", count(nothing, ">Nothing matches<"), 1);
const phoneRow = renderToStaticMarkup(h(AgencyNames, { me: elena.id, names: ["Valentine"], characters: owners, list: AGENCY, phone: true, onAdd: noop, onRemove: noop }));
check("(e) the phone row", count(phoneRow, 'class="ag-row-wrap phone"'), 1);

// (f) References rendered
// UI2 REPIN (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md; CHANGES §1 + "Removed"): the sheet of 18
// replaces the Face · Body · Expression sheet groups — the five (f) checks are repinned for it, each marked. The fixture: Ember
// halfway (the design's "Halfway": 01 02 03 06 08 09 11 14 16, each with its no-background copy), two extras, and today's ★ face with
// no slot (it leaves the page: DECISIONS 4 — drawn nowhere).
const NBF = (n: number) => `https://storage.realstagram.ai/characters/u/c1/refs/nobg-f${String(n).padStart(2, "0")}.png`;
const inSlot = (n: number, over: Partial<CharacterAsset> = {}): CharacterAsset =>
  ({ ...asset(slotRole(n), { is_default: slotIsDefault(n), label: slotRole(n) === "extra" ? SLOTS[n - 1].name : null, ...over }), slot: n, nobg_url: NBF(n) }) as CharacterAsset;
const HALF9 = [1, 2, 3, 6, 8, 9, 11, 14, 16];
const isaRows = HALF9.map((n) => inSlot(n));
const isaOld = asset("face", { is_default: true });
const isaX1 = asset("extra", { label: "Hands at thighs", sort: 900 });
const isaX2 = asset("extra", { label: "Left profile 2", sort: 901, for_use: "qwen21-bfs" });
const isa = character("e0000000-0000-4000-8000-000000000e01", "Ember", [isaOld, ...isaRows, isaX1, isaX2], ["Isa"]);
const refProps: ReferencesProps = {
  c: isa, names, uses: [{ tag: "qwen21-bfs", name: "Qwen 2.1" }], pending: [], working: new Set<string>(),
  onAddFiles: noop, onAddExtras: noop, onMoveToExtras: noop, onPutInSlot: noop, onSetUse: noop, onSetLabel: noop, onRemove: noop,
};
const refs = (phone: boolean, more: Partial<ReferencesProps> = {}) => renderToStaticMarkup(h(References, { ...refProps, phone, ...more }));
const rd = refs(false);
const rp = refs(true);
check("(f) UI2 REPIN the head (was \"the heading + sub\": the line \"Each one can have a second version…\" is gone): References · \"9 of 18\" (her filled slots, never the extras) · References | Templates (radiogroup \"Show\", References on — CA1 REPIN: was Pictures) · Upload (\"Upload pictures\")", [
  count(rd, '<span class="t">References</span>'), count(rd, '<span class="s tnum">9 of 18</span>'), count(rd, "Each one can have a second version"),
  count(rd, '<div class="ch-viewseg" role="radiogroup" aria-label="Show"><button type="button" role="radio" aria-checked="true" data-view="references">References</button><button type="button" role="radio" aria-checked="false" data-view="templates">Templates</button></div>'),
  /<button type="button" class="ch-upload" title="Upload pictures" data-ref-upload="">[\s\S]*?Upload<\/button>/.test(rd),
], [1, 1, 0, 1, true]);
check("(f) UI2 REPIN the groups (was Face · Body · Expression sheet · Extras): no Face / Body / Expression sheet group, no Solo / Full sheet; the sheet, then Extras", [
  count(rd, ">Face<"), count(rd, ">Body<"), count(rd, ">Expression sheet<"), count(rd, ">Extras<"), count(rd, ">Solo sheet<"), count(rd, ">Full sheet<"), count(rd, "ch-groups"),
  rd.indexOf('data-sheet=""') > 0 && rd.indexOf('data-sheet=""') < rd.indexOf('data-role="extra"'),
], [0, 0, 0, 1, 0, 0, 0, true]);
check("(f) UI2 REPIN the tags in order (was Main · every model · For Nano Banana 2 · Main · Wan 3.0 · For Qwen 2.1): only the extras carry one — a slot serves every model", [...rd.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]), ["Every model", "For Qwen 2.1"]);
check("(f) UI2 REPIN the add tiles (was Add a face · Add a full-length body shot · the big Add an expression sheet): none of the three; Add an extra as built; an empty slot's add mark (1440 — 9 of the 18 empty here; none on the phone)", [
  count(rd, "Add a face"), count(rd, "Add a full-length body shot"), count(rd, "Add an expression sheet"), count(rd, 'class="ch-addref big"'),
  count(rd, '<label for="ch-file-extra" class="ch-addref" title="Add an extra" data-add="extra">'), count(rd, '<span class="add" aria-hidden="true">'), count(rp, '<span class="add" aria-hidden="true">'),
], [0, 0, 0, 0, 1, 9, 0]);
check("(f) UI2 REPIN every picture is a button (was the 4 tiles' <button class=\"pic\">): each of the 18 slots holds its full-size .hit (+ the two extras'; VID4 REPIN: her turn's went with the stage — 21 → 20), desktop and phone alike; the 9 filled slots and the 2 extras open the lightbox (data-ref-open); Options (data-ref-menu) on the desktop only", [
  count(rd, '<button type="button" class="hit"'), count(rp, '<button type="button" class="hit"'), count(rd, '<button type="button" class="pic"'),
  count(rd, 'data-ref-open=""'), count(rp, 'data-ref-open=""'), count(rd, 'data-ref-menu=""'), count(rp, 'data-ref-menu=""'),
], [20, 20, 0, 11, 11, 11, 0]);

// (h) EX1 (2026-10-25 — was AR1's two sheet sections): the Extras group — any number of her other pictures, a label each
// (required; shown and edited in place under the tile), no ★ (no "Main", all at the version size), the label asked
// before the file goes up; the four kinds; the soft failure before phase-bp; the migration
// UI2 REPIN (2026-11-11): "(h) EX1 the four groups in order" — the sheet of 18 replaced the first three groups and the Extras line is
// cut (DECISIONS 10): Extras is the one group (data-role), after the sheet, with no line; its add tile as built
check("(h) UI2 REPIN the one group left (was the four in order + the Extras line): Extras (data-role extra) after the sheet; no explainer line; its add tile (never the big one) with its words and its file input", [
  [...rd.matchAll(/class="ch-group(?: ch-xgroup)?" data-role="(\w+)"><span class="gl">([^<]+)</g)].map((m) => `${m[1]}:${m[2]}`),
  count(rd, 'class="gs"'), count(rd, "Anything else of hers"),
  count(rd, 'class="ch-addref" title="Add an extra" data-add="extra"'), count(rd, 'id="ch-file-extra"'), count(rd, 'id="ch-file-solo"') + count(rd, 'id="ch-file-full"'),
], [["extra:Extras"], 0, 0, 1, 1, 0]);
{
  const withExtras: CharacterWithAssets = { ...elena, assets: { ...elena.assets, extra: [asset("extra", { label: "Full sheet", sort: 0 }), asset("extra", { label: "Tattoo", sort: 1, for_use: "qwen21-bfs" })] } };
  const rs = renderToStaticMarkup(h(References, { ...refProps, c: withExtras, uses: [] }));
  const group = rs.slice(rs.indexOf('data-role="extra"'));
  // UI2 REPIN: an extra is a .ch-xref (its picture on a .ch-slot tile — whole, on the tile floor) — was .ch-ref (a cover crop)
  check("(h) EX1 extras: every tile at the version size (UI2 REPIN: .ch-xref, no \"main\"), in sort order, each with its label in place (an input) and its tag — untagged \"Every model\", tagged \"For Qwen 2.1\"", [
    count(group, 'class="ch-ref main"') + count(group, 'class="ch-ref"'), count(group, 'class="ch-xref"'),
    [...group.matchAll(/<input class="ch-xlbl"[^>]*? value="([^"]*)"/g)].map((m) => m[1]),
    [...group.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]),
  ], [0, 1, ["Tattoo"], ["For Qwen 2.1"]]);
  // TS1 REPIN (2026-11-26): an extra labelled as a sheet ("Full sheet") is a template — it leaves Pictures' Extras for
  // "Her sheets" under the Templates view, with the same tile and its add tile "Add a sheet"
  const rsT = renderToStaticMarkup(h(References, { ...refProps, c: withExtras, uses: [], view: "templates" }));
  const groupT = rsT.slice(rsT.indexOf('data-role="sheet"'));
  check("(h) TS1 Templates: her sheet extras under \"Her sheets\" (the same tile, its label, its tag), its add tile \"Add a sheet\"; no Extras group there", [
    count(rsT, '<span class="gl">Her sheets</span>'), count(groupT, 'class="ch-xref"'),
    [...groupT.matchAll(/<input class="ch-xlbl"[^>]*? value="([^"]*)"/g)].map((m) => m[1]),
    [...groupT.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]),
    count(rsT, 'title="Add a sheet"'), count(rsT, 'data-role="extra"'),
  ], [1, 1, ["Full sheet"], ["Every model"], 1, 0]);
  const phone = renderToStaticMarkup(h(References, { ...refProps, c: withExtras, uses: [], phone: true }));
  check("(h) EX1 the phone: the labels as text under the tiles (TS1: the sheet in Templates)", [...phone.slice(phone.indexOf('data-role="extra"')).matchAll(/<span class="ch-xlbl t">([^<]*)<\/span>/g)].map((m) => m[1]), ["Tattoo"]);
  // a picture chosen for Extras waits for its label: its preview, the label field (required), Add (off until typed) · Cancel
  const asking = renderToStaticMarkup(h(References, { ...refProps, c: elena, uses: [], labelling: [{ uid: 7, preview: "blob:x", name: "tattoo.png" }] }));
  check("(h) EX1 the label asked before the upload: a card in the Extras group with the preview, the field (\"What is it? (required)\"), Add aria-disabled until a label is typed, Cancel; UI2: its tile outlined in ink while it asks (.ch-xref.ask), the picture whole on it", [
    count(asking, 'data-label-ask="7"'), count(asking, 'placeholder="What is it? (required)"'), count(asking, 'aria-disabled="true"'), count(asking, ">Cancel<"),
    asking.indexOf('data-label-ask="7"') > asking.indexOf('data-role="extra"'),
    count(asking, '<div class="ch-xref ask ch-ask" data-label-ask="7"><div class="ch-slot" title="tattoo.png"><img class="pic full" alt="tattoo.png" src="blob:x"/></div>'),
  ], [1, 1, 1, 1, true, 1]);
  // an extra's tile menu: no "Make it the main one", no Name field (the label is edited under the tile)
  const legacy = groupAssets([{ ...asset("face"), role: "solo" as CharacterRole, is_default: true, label: null }, { ...asset("face"), role: "full" as CharacterRole, label: "Mine" }]);
  check("(h) EX1 a row still carrying an AR1 sheet role (before phase-bp) reads as an extra: \"Solo sheet\" (its own label kept: \"Mine\"), no ★; no solo / full key", [
    legacy.extra.map((a) => [a.role, a.label, a.is_default]), "solo" in legacy, "full" in legacy,
  ], [[["extra", "Solo sheet", false], ["extra", "Mine", false]], false, false]);
}
{
  const C = await import("@/lib/characters");
  check("(h) EX1 the kinds: CHARACTER_ROLES = the four (the routes, the MCP's character tools); JOB_ROLES = the three slots; the words before phase-bp / for a missing label; emptyAssets has every kind", [
    C.CHARACTER_ROLES, C.JOB_ROLES, C.EXTRAS_MIGRATION, C.EXTRA_NEEDS_LABEL, Object.keys(emptyAssets()), "SHEET_ROLES" in C,
  ], [["face", "body", "expressions", "extra"], ["face", "body", "expressions"], "the extras migration is not applied yet", "An extra needs a label.", ["face", "body", "expressions", "extra"], false]);
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  // UI2 REPIN (2026-11-11): addFiles places by name now (slotsModel.placeFiles) — the soft failure covers a slot too (SL1's
  // { slots: false, slotsWords }), still said BEFORE anything is asked or uploaded; the Extras add tile keeps the extras check
  const addSrc = page.slice(page.indexOf("async function addFiles("), page.indexOf("async function uploadMany("));
  check("(h) EX1 the soft failure (UI2 REPIN: by place — a slot before phase-cf, an extra before phase-bp): the page reads GET /api/characters/roles and, while it answers false for where a file goes, says the words in a toast BEFORE anything is asked or uploaded (no label card, no uploadFile, no record); an extra waits for its label first; the Extras add tile the same", [
    /apiCall<[^>]*>\("GET", "\/api\/characters\/roles"/.test(page),
    /if \(roles\.slots === false && places\.some\(\(p\) => p\.to === "slot"\)\) \{\s*toast\(\{ title: CH_COPY\.extrasNotYet, detail: roles\.slotsWords \}\);\s*return;/.test(addSrc) &&
      /if \(roles\.extras === false && places\.some\(\(p\) => p\.to === "extras"\)\) \{\s*toast\(\{ title: CH_COPY\.extrasNotYet, detail: roles\.words \}\);\s*return;/.test(addSrc),
    addSrc.indexOf("roles.extras === false") < addSrc.indexOf("askLabels(") && addSrc.indexOf("askLabels(") < addSrc.indexOf("await uploadMany(") && page.indexOf("await uploadMany(") < page.indexOf("await uploadFile(it.file"),
    /function addExtras\(files: File\[\]\) \{\s*if \(roles\.extras === false\) \{\s*toast\(\{ title: CH_COPY\.extrasNotYet, detail: roles\.words \}\);\s*return;/.test(page),
  ], [true, true, true, true]);
  const server = readFileSync("src/lib/charactersServer.ts", "utf8");
  check("(h) EX1 the server: the role check's 23514 on an extra → the words (409), never a thrown 500; an extra needs a label and never takes the ★ (add + update); the probe writes nothing (CHECK before the foreign key)", [
    /error\?\.code === "23514" && extra\) return \{ ok: false, status: 409, error: EXTRAS_MIGRATION \}/.test(server),
    /if \(extra && !input\.label\?\.trim\(\)\) return \{ ok: false, status: 400, error: EXTRA_NEEDS_LABEL \}/.test(server) && /let isDefault = !extra &&/.test(server),
    /a\.role === EXTRA_ROLE && change\.isDefault === true\) throw new AssetRefusal\(EXTRA_NO_DEFAULT\)/.test(server) && /a\.role === EXTRA_ROLE && change\.label !== undefined && !change\.label\?\.trim\(\)\) throw new AssetRefusal\(EXTRA_NEEDS_LABEL\)/.test(server),
    /character_id: NO_CHARACTER_ID/.test(server) && /role: EXTRA_ROLE, url: "about:blank"/.test(server) && /error\.code === "23503"/.test(server),
  ], [true, true, true, true]);
  const sql = readFileSync("supabase/phase-bp-extras.sql", "utf8");
  check("(h) EX1 the migration: FOR DANIEL TO REVIEW AND RUN, one transaction; the old check dropped first, solo → extra \"Solo sheet\" / full → extra \"Full sheet\" (a label kept, no ★), then the four kinds", [
    /FOR DANIEL TO REVIEW AND RUN/.test(sql), /^begin;$/m.test(sql) && /^commit;$/m.test(sql),
    sql.indexOf("drop constraint if exists character_assets_role_check") < sql.indexOf("where role = 'solo'") && sql.indexOf("where role = 'full'") < sql.indexOf("add constraint character_assets_role_check"),
    /set role = 'extra', label = coalesce\(label, 'Solo sheet'\), is_default = false\s+where role = 'solo';/.test(sql) && /set role = 'extra', label = coalesce\(label, 'Full sheet'\), is_default = false\s+where role = 'full';/.test(sql),
    /check \(role in \('face', 'body', 'expressions', 'extra'\)\)/.test(sql), !/\bdelete\b/i.test(sql.replace(/--.*$/gm, "")),
  ], [true, true, true, true, true, true]);
}

// (g) the server's words + readAgencyNames
check("(g) family + names", [familyOfId("alibaba/wan-3.0-prime/reference-to-video"), familyOfId("veed/lipsync"), prettyModelName("Wan-3.0-Prime"), sharedWords(["Nano Banana 2 Edit", "Nano Banana 2 Text-to-Image"]), workerUseName("Qwen 2.1 swap")], [
  "alibaba/wan-3.0-prime",
  "veed/lipsync",
  "Wan 3.0 Prime",
  "Nano Banana 2",
  "Qwen 2.1",
]);
check("(g) forUseName from the catalog", ["any", "video", "image", "qwen21-bfs", "alibaba/wan-3.0", "google/nano-banana-2"].map((t) => forUseName(t)), [
  null,
  "videos",
  "pictures",
  "Qwen 2.1",
  "Wan 3.0",
  "Nano Banana 2",
]);
check("(g) readAgencyNames: trimmed, blanks out, repeats out (first spelling kept)", readAgencyNames([" Valentine ", "", "valentine", "Elsa"]), { names: ["Valentine", "Elsa"] });
check("(g) readAgencyNames: absent / refused", [readAgencyNames(undefined), "error" in readAgencyNames("x"), "error" in readAgencyNames(["a".repeat(81)])], [{}, true, true]);

// VT2 (2026-10-25 — round 11 §2 + §4, open point 4): the character page's rows / squares · − · + float (+ the sound); the
// list has no control and the phone's strip "+" went (the dashed New character tile is the way in)
{
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  const list = readFileSync("src/components/characters/Characters.tsx", "utf8");
  const css = readFileSync("src/components/characters/characters.css", "utf8");
  check("VT2 a character's page: shape · | · − · + · | · the sound in the floating control (the phone: the sound alone)", [
    /useViewTools\(\s*<ViewToolsView phone=\{phone\}>\s*\{ready && !phone && \(\s*<>\s*<ShapeZoomTools /.test(page), /<SoundTool phone=\{phone\} \/>/.test(page), /useStripTools|fd-tool"/.test(page),
  ], [true, true, false]);
  check("VT2 the list: no strip tool, no floating control; the New character tile stays; the foot 68 / 72", [/useStripTools|useViewTools|ch-ptool/.test(list), /className="ch-newtile"/.test(list), css.includes("padding:48px 0 68px;"), css.includes("padding:0 0 72px;font-size:15px}"), css.includes(".ch-ptool")], [false, true, true, true, false]);
}

// (i) MP1: "Made with" read in pages (150 since OP4 — MADE_WITH_PAGE) (madeWithPages.mergePage)
{
  const row = (id: string, created_at: string, status = "completed"): GenRow => ({ id, provider_job_id: null, status, prompt: null, params: null, image_urls: null, error: null, created_at });
  const T = (us: string) => `2026-10-20T10:00:00.${us}+00:00`;
  const prev = [row("r5", T("500000")), row("r4", T("400000"), "processing")];
  const page = [row("r4", T("400000")), row("r3", T("300001")), row("r2", T("300001")), row("r1", T("100002"))];
  const m = mergePage(prev, page, 4);
  check("(i) mergePage: one per id (the page's copy wins — r4 completed), newest first by created_at then id (r3 before r2 at the same microsecond)", [m.rows.map((r) => r.id), m.rows.find((r) => r.id === "r4")?.status], [["r5", "r4", "r3", "r2", "r1"], "completed"]);
  check("(i) mergePage: a full page → hasMore; oldest = the last row's RAW created_at (microseconds kept) + its id", [m.hasMore, m.oldest, m.oldestId], [true, "2026-10-20T10:00:00.100002+00:00", "r1"]);
  const twins = mergePage([], [row("s9", T("300001")), row("s2", T("300001")), row("s5", T("300001"))], 3);
  check("(i) mergePage: twins (a carousel's slides share one created_at) → the cursor is the lowest id at that time", [twins.rows.map((r) => r.id), twins.oldest, twins.oldestId], [["s9", "s5", "s2"], T("300001"), "s2"]);
  const short = mergePage(m.rows, [row("r0", T("000003"))], 4);
  check("(i) mergePage: a short page → no more; the older row appended, oldest moves down", [short.hasMore, short.rows.map((r) => r.id), short.oldest], [false, ["r5", "r4", "r3", "r2", "r1", "r0"], T("000003")]);
  check("(i) mergePage: an empty page → no more, the rows kept, oldest unchanged; nothing at all → [] / null", [mergePage(prev, [], 200).hasMore, mergePage(prev, [], 200).rows.length, mergePage(prev, [], 200).oldest, mergePage([], [], 200)], [false, 2, T("400000"), { rows: [], hasMore: false, oldest: null, oldestId: null }]);
  check("(i) mergePage: a page out of order comes out newest first; the first read counts as a page (200 of 200 → more)", [
    mergePage([], [row("a", T("100000")), row("c", T("300000")), row("b", T("200000"))], 3).rows.map((r) => r.id),
    mergePage([], Array.from({ length: 200 }, (_, i) => row(`x${i}`, `2026-10-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00+00:00`)), 200).hasMore,
  ], [["c", "b", "a"], true]);
  check("(i) newestFirst: created_at descending, then id descending", [newestFirst(row("a", T("1")), row("b", T("2"))) > 0, newestFirst(row("b", T("1")), row("a", T("1"))) < 0, newestFirst(row("a", T("1")), row("a", T("1")))], [true, true, 0]);
  const ID = "bb767d08-7ecf-48e6-995b-06ff2ac7f056";
  check("(i) the one match (src/lib/characterRows.ts): X as any subject; a non-UUID → the column alone", [characterRowsFilter(ID), characterRowsFilter("legacy")], [
    `character_id.eq.${ID},params->characterIds.cs.["${ID}"],params->run->>characterId.eq.${ID}`, "character_id.eq.legacy",
  ]);
  const data = readFileSync("src/components/characters/useCharacterData.ts", "utf8");
  // OP4 repin (2026-12-07): the reads moved to the server (GET /api/characters/made-with → lib/characterRowsServer.ts);
  // the hook asks the route, which reads below the cursor (created_at, then id) with the same match, newest first by both
  const route = readFileSync("src/app/api/characters/made-with/route.ts", "utf8");
  const srv = readFileSync("src/lib/characterRowsServer.ts", "utf8");
  check("(i) useCharacterData: re-exports the lib's match (no copy of the words); the route reads below the cursor (created_at, then id) with the same match, newest first by both, one shared page size; the first page ordered the same", [
    /import \{ MADE_WITH_PAGE, characterRowsFilter \} from "@\/lib\/characterRows";/.test(data), /export \{ characterRowsFilter \};/.test(data), /UUID_RE/.test(data),
    /read = read\.or\(olderThanFilter\(\{ at, id: atId \}\)\)/.test(route)
      && /read\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: false \}\)\.limit\(MADE_WITH_PAGE\)/.test(route) && /MADE_WITH_LIMIT = MADE_WITH_PAGE;/.test(data) && !/\.lt\("created_at"/.test(route),
    /\.eq\("user_id", accountId\)\s*\.or\(characterRowsFilter\(id\)\)\s*\.or\(NOT_AUDIO\)\s*\.is\("archived_at", null\)\s*\.is\("dismissed_at", null\)/.test(srv),
  ], [true, true, false, true, true]);
  const c0 = { id: ID, name: "Anna", agency_names: [], assets: emptyAssets() } as unknown as CharacterWithAssets;
  const mw = (more?: { hasMore: boolean; loadingMore: boolean; loadMore: () => Promise<boolean> }) =>
    renderToStaticMarkup(h(MadeWith as never, { c: c0, characters: [c0], jobs: [], shape: "rows", size: 2, ...(more ? { more } : {}) } as never));
  const idle = mw({ hasMore: true, loadingMore: false, loadMore: async () => true });
  const busy = mw({ hasMore: true, loadingMore: true, loadMore: async () => true });
  // CP2 REPIN (2026-12-11): the heading is "Generations" with no count (the card's count holds every row, the grid only finals)
  check("(i) the sentinel after the grid: empty while idle (0 px — nothing said), \"Reading…\" while a page is read; the heading \"Generations\", no count", [
    idle.includes('<div class="ch-more" data-testid="made-with-more"></div>'), busy.includes('<div class="ch-more" data-testid="made-with-more">Reading…</div>'), idle.indexOf("ch-madegrid") < idle.indexOf("ch-more"), idle.includes('<span class="t">Generations</span>') && !idle.includes("tnum"), CH_COPY.reading,
  ], [true, true, true, true, "Reading…"]);
  // CP2: only final generations — no failed row, no step on the way (final: false), no Clean outfit try (step first / retry)
  // REPIN (12-12): a workflow row's stamp carries its run and step, as every writer stamps it (params.workflow { runId,
  // stepId, key, final }); the fixture had key + final alone, which feedRunOf (FG1 33d18d7d) reads as no stamp, so the
  // step on the way stayed — this check was written in CP2 8568d33 while the golden could not run (lightbox.css)
  const fj = (id: string, status: string, workflow?: Record<string, unknown>, prompt = "Elena at the beach") => ({ id, dbId: id, status, prompt, startedAt: 0, params: workflow ? { workflow: { runId: "11111111-2222-4333-8444-555555555555", stepId: `s-${id}`, ...workflow } } : {} }) as unknown as Job;
  check("(i) CP2 her grid keeps final generations only: a plain row and a final step stay; a step on the way, a failed row, a Clean outfit try and a Studio outfit extraction leave", [
    finalGenerationsOf([fj("a", "done"), fj("b", "done", { key: "swaps", final: true }), fj("c", "done", { key: "depth", final: false }), fj("d", "error"), fj("e", "done", { key: "first", final: true }), fj("f", "done", { key: "retry", final: true }), fj("g", "done", { key: "run", final: true }, "Extract the complete outfit worn by the person in this image and present it as a ghost mannequin product photo")]).map((j) => j.id),
  ], [["a", "b"]]);
  const css = readFileSync("src/components/characters/characters.css", "utf8");
  const mwSrc = readFileSync("src/components/characters/MadeWith.tsx", "utf8");
  check("(i) the sentinel: one observer rooted at .ch-scroll, 800 px ahead; asks only with more and nothing in flight; .ch-more:empty is 0 px", [
    /useMoreSentinel\("\.ch-scroll", !!more && more\.hasMore && !more\.loadingMore, /.test(mwSrc), /\.ch-more:empty\{height:0;padding:0;margin-top:-10px\}/.test(css),
    /rootMargin: MORE_ROOT_MARGIN/.test(readFileSync("src/lib/ui/useMoreSentinel.ts", "utf8")), /MORE_AHEAD_PX = 800;/.test(readFileSync("src/lib/ui/useMoreSentinel.ts", "utf8")) && /MORE_ROOT_MARGIN = `0px 0px \$\{MORE_AHEAD_PX\}px 0px`/.test(readFileSync("src/lib/ui/useMoreSentinel.ts", "utf8")),
  ], [true, true, true, true]);
}

// (j) LG1: the live tick reads only the in-flight rows (madeWithPages inflightIds / mergeById)
{
  const row = (id: string, created_at: string, status = "completed", over: Partial<GenRow> = {}): GenRow => ({ id, provider_job_id: null, status, prompt: null, params: { seed: 1 }, image_urls: null, error: null, created_at, ...over });
  const T = (us: string) => `2026-10-28T10:00:00.${us}+00:00`;
  check("(j) isInflightRow: pending / processing; completed, failed, error, cancelled are final", ["pending", "processing", "completed", "failed", "error", "cancelled"].map((st) => isInflightRow({ status: st })), [true, true, false, false, false, false]);
  const rows = [row("r6", T("600000"), "processing"), row("r5", T("500000")), row("r4", T("400000"), "pending"), row("r3", T("300000"), "error"), row("r2", T("200000"), "cancelled"), row("r1", T("100000"), "processing")];
  check("(j) inflightIds: the in-flight rows, newest first (the rows' order), ≤ 40", [inflightIds(rows), INFLIGHT_READ_MAX, inflightIds(Array.from({ length: 50 }, (_, i) => row(`p${i}`, T(String(999999 - i)), "processing"))).length], [["r6", "r4", "r1"], 40, 40]);
  const copy = <V,>(v: V): V => JSON.parse(JSON.stringify(v)) as V;
  check("(j) mergeById: the same rows read again (fresh copies) → the very same array", mergeById(rows, copy([rows[0], rows[2]])) === rows, true);
  const done = { ...copy(rows[0]), status: "completed", image_urls: ["https://storage.realstagram.ai/g/r6.mp4"], completed_at: T("700000") };
  const m = mergeById(rows, [done, copy(rows[2])]);
  check("(j) mergeById: a settled row replaces its own in place; the order kept; every other row the same object", [m !== rows, m.map((r) => r.id), m[0].status, m[0].image_urls, m.slice(1).every((r, i) => r === rows[i + 1])], [true, ["r6", "r5", "r4", "r3", "r2", "r1"], "completed", ["https://storage.realstagram.ai/g/r6.mp4"], true]);
  check("(j) mergeById: an answered row not held is not added; a held row not answered is kept; nothing answered → the same array", [mergeById(rows, [row("x9", T("900000"))]) === rows, mergeById(rows, [done]).length, mergeById(rows, []) === rows], [true, 6, true]);
  check("(j) mergeById: the jsonb compared by its text (a progress that moved → a new array)", [mergeById(rows, [{ ...copy(rows[0]), params: { seed: 1 } }]) === rows, mergeById(rows, [{ ...copy(rows[0]), params: { seed: 1, progress: { pct: 40 } } }]) !== rows], [true, true]);
  const data = readFileSync("src/components/characters/useCharacterData.ts", "utf8");
  // REPIN (12-12): the tick's comment lost its "LG1: " in CLEANUP 040f55df (11-19) and gained "one read at a time" (a
  // ticking guard) — the slice found nothing; now anchored on the comment as it reads, the guard pinned too
  const tickAt = data.indexOf("// the live tick — the in-flight rows by id");
  const tick = tickAt < 0 ? "" : data.slice(tickAt, data.indexOf("// the next older page (see the header)"));
  check("(j) useMadeWith: `live` = an in-flight row; the 15 s tick reads only those by id with the same match and lays them over (committed only on a change), one read at a time; the interval never reads the first page", [
    /const live = \(rows \?\? \[\]\)\.some\(isInflightRow\);/.test(data), /setInterval\(\(\) => void tick\(\), MADE_WITH_LIVE_MS\)/.test(data), /MADE_WITH_LIVE_MS = 15_000;/.test(data),
    /const ids = inflightIds\(s\.rows\);[\s\S]*await readMadeWith\(id, \{ ids \}\);/.test(tick), /const rows = mergeById\(cur\.rows, data\);\s*if \(rows !== cur\.rows\) commit\(\{ \.\.\.cur, rows \}\);/.test(tick),
    /\|\| ticking\.current\) return;[\s\S]*ticking\.current = true;[\s\S]*finally \{\s*ticking\.current = false;/.test(tick),
    /limit\(|mergePage|load\(/.test(tick), /setInterval\(\(\) => void load\(\)/.test(data),
  ], [true, true, true, true, true, true, false, false]);
  check("(j) the first page: on the mount and on the window's focus, ≤ once per 15 s since the last first-page read", [
    // REPIN (SH1, 12-13): the first page's answer also carries her sheet builds (`sheetHidden`)
    // REPIN (C1 / C2, 12-13): the page's first read takes the document's or a press's early read of its URL, once
    // (lib/early/characterEarly.ts; behaviour pinned in character-early-golden) — every later first-page read is the GET
    /lastFirst\.current = Date\.now\(\);\s*const early = firstRead\.current \? takeMadeWithEarly\(madeWithUrl\(id\)\) : null;\s*firstRead\.current = false;\s*const \{ rows: data, error: e, sheetHidden \} = await readMadeWith\(id, \{\}, early\);/.test(data),
    /const onFocus = \(\) => \{\s*if \(Date\.now\(\) - lastFirst\.current >= MADE_WITH_LIVE_MS\) void load\(\);\s*\};\s*window\.addEventListener\("focus", onFocus\);/.test(data),
  ], [true, true]);
}

// (k) VO1 (2026-11-01): the agency's voices
{
  // readVoices on the listing's shape
  const lines: string[] = [];
  const three = readVoices(LISTING, (l) => lines.push(l));
  check("(k) readVoices: the listing's 3 rows, every field kept (tags trimmed, note null when none), no line", [
    three.map((v) => [v.model, v.market, v.voice_id, v.voice_name, v.tags.length, v.note]), three[0].sample_url, three[2].updated_at, lines,
  ], [[["Anna", "US", "vAnnaLush01", "Anna Lush", 2, "Chatting · Marketing"], ["Elena", "US", "vElena01", "Elena", 0, null], ["Valentine", "FR", "vValentine02", "Valentine v2", 1, LISTING.voices[2].note]], SAMPLE("vAnnaLush01"), "2026-11-01T09:12:00.000Z", []]);
  const good = LISTING.voices[0];
  const own = `${storageBase()}/voiceovers/samples/vOwn.mp3`;
  const bad = [
    { ...good, voice_id: "noSample", sample_url: undefined },
    { ...good, voice_id: "http", sample_url: "http://ascensus-storage.adam-mgmt-pro.workers.dev/o/voiceovers/samples/x.mp3" },
    { ...good, voice_id: "elsewhere", sample_url: "https://evil.example/o/voiceovers/samples/x.mp3" },
    { ...good, voice_id: "badTags", tags: ["ok", 3] },
    { ...good, voice_id: "noTags", tags: undefined },
    { ...good, voice_id: "", voice_name: "Nameless" },
    { ...good, voice_id: "badNote", note: 4 },
    good, // a repeat of row 1 (same model + voice_id)
    "not a row",
    { ...good, voice_id: "vOwn", sample_url: own },
  ];
  const skipped: string[] = [];
  const read = readVoices({ voices: [good, ...bad] }, (l) => skipped.push(l));
  check("(k) readVoices: bad rows skipped (no sample_url, http, another host, tags not strings / missing, no voice_id, a bad note, a repeat, not an object); a sample on our storage kept; ONE summary line", [
    read.map((v) => v.voice_id), skipped.length, skipped[0]?.startsWith("agency voices: skipped 9 of 11 ("),
    ["no sample_url", "a sample off the agency's host", "bad tags", "no model / voice", "a bad note", "a repeat"].every((w) => skipped[0]?.includes(w)),
  ], [["vAnnaLush01", "vOwn"], 1, true, true]);
  check("(k) readVoices: the rows themselves, nothing, junk → no voices and no line", [readVoices(LISTING.voices, () => {}).length, readVoices(null, (l) => skipped.push(l)), readVoices({ voices: "x" }, (l) => skipped.push(l)), skipped.length], [3, [], [], 1]);
  check("(k) isPlayableSample: the agency's media host or our storage, https only", [isPlayableSample(SAMPLE("a")), isPlayableSample(own), isPlayableSample("https://evil.example/a.mp3"), isPlayableSample(SAMPLE("a").replace("https:", "http:")), isPlayableSample(null)], [true, true, false, false, false]);

  // voicesForNames
  check("(k) voicesForNames: case aside + trimmed; several per model in the listing's order; no match / no names → []", [
    voicesForNames(VOICES, ["  ANNA "]).map((v) => v.voice_id), voicesForNames(VOICES, ["Valentine", "Elsa"]).map((v) => v.voice_name), voicesForNames(VOICES, ["Belle"]), voicesForNames(VOICES, []), voicesForNames(VOICES, undefined),
    voicesForNames(VOICES, ["elena", "valentine"]).map((v) => v.model),
  ], [["vAnnaLush01", "vAnnaStories"], ["Valentine v2"], [], [], [], ["Elena", "Valentine"]]);

  // agencyVoices: the cache, the mock, the failures, the call (fetch stubbed — no network; test values only)
  const env = { url: process.env.TRENDING_API_URL, key: process.env.TRENDING_API_KEY };
  const realFetch = globalThis.fetch;
  const calls: { url: string; method: string; auth: string | null }[] = [];
  let answer: () => Response = () => new Response(JSON.stringify(LISTING), { status: 200 });
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(u), method: init?.method ?? "GET", auth: new Headers(init?.headers).get("authorization") });
    return answer();
  }) as typeof fetch;
  const T0 = Date.UTC(2026, 10, 1, 10, 0);
  const caught = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e);
  try {
    delete process.env.TRENDING_API_URL;
    delete process.env.TRENDING_API_KEY;
    forgetAgencyVoices();
    const mock = await agencyVoices(T0);
    check("(k) agencyVoices: the agency not configured → no voices, source mock, no call", [mock.source, mock.voices, mock.cached, calls.length], ["mock", [], false, 0]);
    process.env.TRENDING_API_URL = "https://agency.test/";
    process.env.TRENDING_API_KEY = "golden-bearer";
    answer = () => new Response(JSON.stringify({ error: "voices are not configured" }), { status: 503 });
    const e1 = (await caught(agencyVoices(T0))) as TrendingSourceError | null;
    answer = () => new Response(JSON.stringify({ error: "nope" }), { status: 401 });
    const e2 = (await caught(agencyVoices(T0))) as TrendingSourceError | null;
    answer = () => new Response("<html>", { status: 200 });
    const e3 = (await caught(agencyVoices(T0))) as TrendingSourceError | null;
    check("(k) agencyVoices: a failure → TrendingSourceError 502 with the agency's words (503), \"refused our key\" (401), unreadable JSON (200 text) — none kept (each asks again)", [
      e1 instanceof TrendingSourceError && e1.status, /HTTP 503.*voices are not configured/.test(e1?.message ?? ""), e2?.status, /refused our key/.test(e2?.message ?? ""), e3?.status, /readable JSON/.test(e3?.message ?? ""), calls.length,
      [e1, e2, e3].some((e) => (e?.message ?? "").includes("golden-bearer")),
    ], [502, true, 502, true, 502, true, 3, false]);
    answer = () => new Response(JSON.stringify(LISTING), { status: 200 });
    const [a, b] = await Promise.all([agencyVoices(T0), agencyVoices(T0)]);
    const again = await agencyVoices(T0 + AGENCY_VOICES_TTL_MS - 1);
    check("(k) agencyVoices: one read (two callers at once share it), kept an hour (cached: true, the same as_of), the hour later read again", [
      calls.length, a.source, a.voices.length, a.cached, b.cached, again.cached, again.as_of, AGENCY_VOICES_TTL_MS,
    ], [4, "agency", 3, false, false, true, new Date(T0).toISOString(), 3_600_000]);
    const later = await agencyVoices(T0 + AGENCY_VOICES_TTL_MS);
    check("(k) agencyVoices: GET {base}/api/v1/voices (the base's slash dropped) with the bearer in the header only", [later.cached, calls.length, calls[3].url, calls[3].method, calls[3].auth], [false, 5, "https://agency.test/api/v1/voices", "GET", "Bearer golden-bearer"]);
  } finally {
    globalThis.fetch = realFetch;
    if (env.url === undefined) delete process.env.TRENDING_API_URL;
    else process.env.TRENDING_API_URL = env.url;
    if (env.key === undefined) delete process.env.TRENDING_API_KEY;
    else process.env.TRENDING_API_KEY = env.key;
    forgetAgencyVoices();
  }

  // the route + the hook (their source)
  const route = readFileSync("src/app/api/trending/voices/route.ts", "utf8");
  check("(k) GET /api/trending/voices: the session gate first, agencyVoices(), private 300 s, the agency's failures as their status; GET only", [
    /const \{ user, refusal \} = await requireActiveUser\(\);\s*if \(!user\) return refusal;/.test(route), /await agencyVoices\(\)/.test(route), /"Cache-Control": "private, max-age=300"/.test(route),
    /if \(err instanceof TrendingSourceError\) return failed\(err, err\.status\);/.test(route), /export async function (POST|PATCH|PUT|DELETE)/.test(route),
  ], [true, true, true, true, false]);
  const lib = readFileSync("src/lib/trending/agencyVoices.ts", "utf8");
  check("(k) agencyVoices.ts: no import of the trending client (the Characters page imports its pure parts); no /speak; the bearer never in a log line", [
    /from "@\/lib\/trending\/agency"/.test(lib), /\/speak["'`]/.test(lib.replace(/^\s*\/\/.*$/gm, "")), /console\.\w+\([^)]*TRENDING_API_KEY/.test(lib),
  ], [false, false, false]);
  const hook = readFileSync("src/components/characters/useAgencyVoices.ts", "utf8");
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  const list = readFileSync("src/components/characters/Characters.tsx", "utf8");
  // UI4 REPIN (2026-11-11 — BRIEF-UI4-cards-avatar.md; CHANGES §9): the card's chips are slotsModel.setChips(c, voices) (Set ·
  // n of 18 / No set, Turn, then the Voice chip refChips gives — the voices reach it the same way); was refChips(c, voices).
  // The card itself: scripts/slots-cards-golden.mts.
  check("(k) the hook: ONE GET /api/trending/voices on the mount, the rows read again, a failure = no voices and no toast; the list reads it once for every card (UI4: setChips), the page once", [
    (hook.match(/apiCall</g) ?? []).length, /apiCall<[^>]*>\("GET", "\/api\/trending\/voices"/.test(hook), /\}, \[\]\);/.test(hook), /readVoices\(r, \(\) => \{\}\)/.test(hook), /toast\(|ui\/feedback/.test(hook),
    (list.match(/useAgencyVoices\(\)/g) ?? []).length, /setChips\(c, voices\)/.test(list), (page.match(/useAgencyVoices\(\)/g) ?? []).length, /voicesForNames\(agencyVoices\.voices, myNames\)/.test(page),
  ], [1, true, true, true, false, 1, true, 1, true]);
  check("(k) no /speak and no provider named anywhere on the Characters side", [
    [hook, page, list, readFileSync("src/components/characters/characterModel.ts", "utf8")].some((t) => /\/speak|ElevenLabs/i.test(t)), Object.values(CH_COPY).some((v) => typeof v === "string" && /ElevenLabs|\bAI\b/.test(v)),
  ], [false, false]);

  // the voice section rendered
  const vs = (voices: readonly AgencyVoice[], phone = false) => renderToStaticMarkup(h(VoiceSection, { voices, phone }));
  const one = vs(voicesForNames(VOICES, elena.agency_names));
  // CH1 REPIN (2026-11-05): the tile's <audio> carries no controls (the waveform and ◯▶ play it — VoiceTile); was
  // `<audio controls="" preload="none" src=…>` = 1
  check("(k) one voice: the line \"Voice from the agency…\", one tile with the name + the note, ONE <audio> (CH1: no controls — preload none, the sample), no empty tile", [
    count(one, `<span class="s">${CH_COPY.voiceFrom}</span>`), count(one, 'class="ch-voicetile"'), count(one, '<span class="vn">Valentine v2</span>'), count(one, `<span class="vs">${LISTING.voices[2].note}</span>`),
    count(one, "<audio"), count(one, `<audio preload="none" src="${SAMPLE("vValentine02")}"`), count(one, 'class="ch-voiceadd"'), count(one, CH_COPY.voiceSub), count(one, "controls"),
  ], [1, 1, 1, 1, 1, 1, 0, 0, 0]);
  const off = { ...ANNA_STORIES, voice_id: "vOff", voice_name: "Anna Off", note: null, sample_url: "https://evil.example/off.mp3" };
  const two = vs([...voicesForNames(VOICES, ["Anna"]), off]);
  check("(k) several voices: a tile each in the listing's order, the note only where given, a player only for a sample on an allowed host (the agency's) — the other host's tile has none", [
    [...two.matchAll(/<span class="vn">([^<]*)<\/span>/g)].map((m) => m[1]), [...two.matchAll(/<span class="vs">([^<]*)<\/span>/g)].map((m) => m[1]), count(two, "<audio"), count(two, "evil.example"),
    [...two.matchAll(/data-voice="([^"]*)"/g)].map((m) => m[1]),
  ], [["Anna Lush", "Anna Stories", "Anna Off"], ["Chatting · Marketing", "Stories"], 2, 0, ["vAnnaLush01", "vAnnaStories", "vOff"]]);
  const none = vs([]);
  const nonePhone = vs([], true);
  check("(k) no voice: D7's empty tile untouched (the words, the line, the + at 13 / 14 on the phone), no tile, no player", [
    count(none, 'class="ch-voiceadd"'), count(none, `${CH_COPY.voiceAdd}</div>`), count(none, `<span class="s">${CH_COPY.voiceSub}</span>`), count(none, "ch-voicetile"), count(none, "<audio"), count(none, 'width="13"'), count(nonePhone, 'width="14"'),
  ], [1, 1, 1, 0, 0, 1, 1]);
  check("(k) the words: the section's line with voices", CH_COPY.voiceFrom, "Voice from the agency — the sample, as the agent and the video workflows will use it");
  const css = readFileSync("src/components/characters/characters.css", "utf8");
  const phoneCss = css.slice(css.indexOf("/* ── the phone (phone CHANGES §6) ── */"), css.indexOf("/* EX1 (2026-10-25)"));
  // CH1 REPIN (2026-11-05): the tile's <audio> is not drawn (was `.ch-voicetile audio{display:block;width:100%;…}` — the native player)
  check("(k) the CSS: the tiles side by side within 780 (two of 386 + 8), the <audio> not drawn (CH1: the waveform is the player); the phone stacks them", [
    css.includes(".ch-voicetiles{max-width:780px;display:flex;flex-wrap:wrap;gap:8px}"), /\.ch-voicetile\{width:386px;/.test(css), css.includes(".ch-voicetile audio{display:none}"),
    phoneCss.includes(".ch-voicetiles{flex-direction:column;flex-wrap:nowrap;max-width:none}") && phoneCss.includes(".ch-voicetile{width:auto;"),
  ], [true, true, true, true]);
}

// (l) CH1 (2026-11-05): the Library section, the voice tiles, the References lightbox
{
  const named = <T,>(m: unknown, k: string): T => {
    const o = m as Record<string, unknown>;
    return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
  };
  const LibrarySection = named<typeof CharacterPageMod.LibrarySection>(CharacterPageMod, "LibrarySection");
  const Lightbox = comp(LightboxMod);
  const LibraryPage = comp((LibraryPageMod as unknown as { default: unknown }).default ?? LibraryPageMod) as unknown as (p: unknown) => null;
  const between = (x: string, a: string, b: string) => {
    const i = x.indexOf(a);
    if (i < 0) return "";
    const j = x.indexOf(b, i + a.length);
    return j < 0 ? x.slice(i) : x.slice(i, j);
  };
  const attrs = (x: string, name: string) => [...x.matchAll(new RegExp(`${name}="([^"]*)"`, "g"))].map((m) => m[1]);

  // ── the words ──
  check("(l) CH1 the words (CH_COPY): the section's, the voice tile's, the reference tile's \"…\"", [
    CH_COPY.library, CH_COPY.librarySub, CH_COPY.libraryOpen, CH_COPY.libraryAdd, CH_COPY.libraryEmpty, CH_COPY.libraryDrop("Anna Lush"),
    CH_COPY.voicePlay, CH_COPY.voicePause, CH_COPY.voiceDownload, CH_COPY.voiceOpen, CH_COPY.voiceNoSample, CH_COPY.refMore,
  ], [
    "Library", "Clean", "Open in the Library", "Add from the Library",
    "Nothing linked yet — drop pictures here or add from the Library.", "Drop to upload to Anna Lush", "Play", "Pause", "Download", "Open", "No sample from the agency", "Options",
  ]);

  // ── the Library section: Anna Lush's folder = two linked pictures (LB6 REPIN: her ★ default outfit no longer counts — links only) ──
  // LB5 (2026-11-06 — docs/LIBRARY.md "Flat (LB5)") REPIN of the fixture: the links carry their PATH — the section shows her CLEAN only
  // (the zip at clean, the room in her style folder clean/gym girl, her ★ default without a link counts at clean); a raw picture of hers
  // (raw-selfie) is never drawn here; an empty style folder of hers (clean/lounge) is a wardrobe_folders row
  const ANNA = "a0a0a0a0-0000-4000-8000-0000000000a1";
  const ARIA_ID = "a0a0a0a0-0000-4000-8000-0000000000a2";
  let k = 0;
  const pic = (folder: string, name: string, kind: WardrobeItem["kind"], over: Partial<WardrobeItem> = {}): WardrobeItem => ({
    id: `00000000-0000-4000-8000-${String(++k).padStart(12, "0")}`, user_id: "u", kind, folder,
    url: `https://storage.realstagram.ai/wardrobe/u/${kind}/${name}.jpg`, name: `${name}.jpg`, width: 900, height: 1600, sort: k, created_at: `2026-11-0${k}T10:00:00Z`, ...over,
  });
  const zip = pic("outfits/street", "red-zip-set", "outfit", {
    characters: [ANNA], paths: { [ANNA]: "clean" }, tags: ["red", "hoodie"], labels: { category: "full outfit", garments: ["red cropped zip hoodie", "black biker shorts"], colors: ["red", "black"] },
    description: "red cropped zip hoodie, black biker shorts · sporty street",
  });
  const room = pic("backgrounds/rooms", "white-room", "background", { characters: [ANNA, ARIA_ID], paths: { [ANNA]: "clean/gym girl", [ARIA_ID]: "raw" } });
  const tee = pic("outfits/gym", "black-crop-tee", "outfit"); // LB6: no link row — her ★ default before LB6; now never in her folder
  const dress = pic("outfits/dresses", "black-slip-dress", "outfit", { characters: [ARIA_ID], paths: { [ARIA_ID]: "clean" } });
  const rawpic = pic("outfits", "raw-selfie", "outfit", { characters: [ANNA], paths: { [ANNA]: "raw" } }); // LB5: hers, in Raw — never drawn here
  const libItems = [zip, room, tee, dress, rawpic];
  // LB6 REPIN: no default_outfit_id on the roster (was Anna's = the tee)
  const roster: LibCharacter[] = [{ id: ANNA, name: "Anna Lush" }, { id: ARIA_ID, name: "Aria" }];
  const preload = { items: libItems, folders: [{ path: `character:${ANNA}/clean/lounge`, made_by: "user" as const, created_at: "2026-11-06T10:00:00Z" }], characters: roster.map((r) => r.name), roster };
  const anna = { id: ANNA, name: "Anna Lush" };
  const sec = (props: Record<string, unknown> = {}) => renderToStaticMarkup(h(LibrarySection as never, { c: anna, phone: false, preload, ...props } as never));
  const d = sec();
  const tiles = (x: string) => attrs(between(x, '<div class="lib-grid">', 'title="Upload to this folder"'), "data-id");
  check("(l) CH1 the section: .ch-sec.ch-lib (a drop zone, her id), the head — \"Library\" + its line, \"Add from the Library\" (data-ch-library-add), \"Open in the Library\" → /library?folder=character:<id>", [
    count(d, '<section class="ch-sec ch-lib chl" data-testid="character-library" data-ch-library="' + ANNA + '">'),
    count(d, '<span class="t">Library</span>'), count(d, `<span class="s">${CH_COPY.librarySub}</span>`),
    /<button type="button" class="ch-libadd" data-ch-library-add="">[\s\S]*?Add from the Library<\/button>/.test(d),
    /<a class="ch-feedlink" data-ch-library-open="" href="([^"]*)">Open in the Library<\/a>/.exec(d)?.[1],
  ], [1, 1, 1, true, `/library?folder=character:${ANNA}`]);
  // LB5 REPIN: her CLEAN (All — every folder under it too) — the raw picture of hers is not drawn; the strip sits above the grid
  // LB6 REPIN: the grid = her Clean LINKS (the room, the zip — was + the tee, her ★ default), no ★ chip (was 1)
  check("(l) CH1 her folder through the Library's parts: the grid = her Clean links (the room in her style folder, the zip — the Library's order — characterPictures), no ★ chip, the Upload tile last \"to Anna Lush\", the file input; the Library's root class and grid (libp-root · libp-scroll), no tree, no search, no Manage; LB5: never her Raw", [
    tiles(d), characterPictures(libItems, roster[0]).map((x) => x.id), count(d, "★"), count(d, ">to Anna Lush<"),
    d.indexOf('title="Upload to this folder"') > d.lastIndexOf('class="lib-tile"'), count(d, 'type="file" accept="image/*" multiple=""'),
    count(d, '<div class="chl-body"><div class="libp-scroll chl-grid"><div class="lib-gridwrap" data-testid="library-grid">'),
    count(d, "lib-tree"), count(d, 'placeholder="Search the library"'), count(d, ">Manage<"), count(d, "chl-detail"), count(d, "chl-drop"), count(d, rawpic.id), count(d, ">Raw<"),
  ], [[room.id, zip.id], [room.id, zip.id], 0, 1, true, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
  // LB5 (F4): the folder strip — All (her Clean, lit) · her Clean folders (each with LB4's "…") · New folder
  const strip = between(d, '<div class="chl-strip" role="group" aria-label="Folders">', '<div class="chl-body">');
  check("(l) LB5 the strip above the grid: All (lit) · gym girl · lounge (her Clean folders, each with a \"…\" → Delete folder) · New folder (+); no Raw", [
    d.indexOf('<div class="libp-root"><div class="chl-strip"') >= 0, [...strip.matchAll(/<button type="button" class="lib-chip( on)?" aria-pressed="(?:true|false)" data-sub="([^"]+)">([^<]+)<\/button>/g)].map((m) => `${m[1] ? "*" : ""}${m[2]}|${m[3]}`),
    attrs(strip, "data-folder-menu").map((p) => p.replace(ANNA, "anna")), /<button type="button" class="lib-chip add" data-folder-new="">[\s\S]*?New folder<\/button>/.test(strip), count(strip, "Raw"),
  ], [true, ["*clean|All", "clean/gym girl|gym girl", "clean/lounge|lounge"], ["character:anna/clean/gym girl", "character:anna/clean/lounge"], true, 0]);
  const CF = await import("@/components/library/CharacterFolder");
  const CharacterFolder = comp((CF as unknown as { default: unknown }).default) as unknown as (p: unknown) => null;
  const chosen = (sub: string) => renderToStaticMarkup(h(CharacterFolder as never, { character: anna, phone: false, head: () => null, words: { drop: (n: string) => `Drop to upload to ${n}` }, preload, sub } as never));
  const gg = chosen("clean/gym girl");
  check("(l) LB5 a folder chosen: its chip lit, the grid = that folder (the room), the Upload tile \"to Anna Lush / Clean / gym girl\"; an EMPTY one: \"Nothing here yet.\"; Raw can never be chosen here (sub \"raw\" → All)", [
    count(gg, 'class="lib-chip on" aria-pressed="true" data-sub="clean/gym girl"'), tiles(gg), count(gg, ">to Anna Lush / Clean / gym girl<"), count(chosen("clean/lounge"), "Nothing here yet."),
    tiles(chosen("raw")), count(chosen("raw"), 'class="lib-chip on" aria-pressed="true" data-sub="clean"'),
  ], [1, [room.id], 1, 1, [room.id, zip.id], 1]); // LB6 REPIN: All = the room + the zip (was + the tee)
  const emptyRoster: LibCharacter[] = [...roster, { id: "a0a0a0a0-0000-4000-8000-0000000000a3", name: "Katzu" }];
  const empty = renderToStaticMarkup(h(LibrarySection as never, { c: { id: emptyRoster[2].id, name: "Katzu" }, phone: false, preload: { ...preload, roster: emptyRoster } } as never));
  // LB5 REPIN: the empty line is the Library's "Nothing here yet." (F4 — SR6-short; the section no longer reads words.empty)
  check("(l) CH1 an empty folder: \"Nothing here yet.\" (LB5 — was the frame's longer line), the Upload tile alone \"to Katzu\"", [
    count(empty, '<div class="lib-empty">Nothing here yet.</div>'), count(empty, CH_COPY.libraryEmpty), tiles(empty).length, count(empty, ">to Katzu<"),
  ], [1, 0, 0, 1]);
  const open = sec({ open: zip.id });
  const openDef = sec({ open: tee.id });
  // LB5 REPIN: the Where row (was Folder · "street") — where it sits in her folders
  check("(l) CH1 a tile → the Library's detail in the section's right panel (chl-detail; the head = its name — the derived line, displayNameOf — · ×): the picture, Name, Where (\"Anna Lush / Clean\"), the labels as rows, the tags; Open original (the file, a new tab); in her folder \"Remove from Anna Lush\" (live: linked) and no Remove; the tile ringed", [
    count(open, `<aside class="chl-detail" aria-label="Picture"><div class="hd"><span class="t" title="${zip.description}">${zip.description}</span>`),
    // RD1i REPIN: Where = the Location section's crumbs; Tags before the labels; Open original and Remove from carry their tips
    count(open, `data-detail="${zip.id}"`), attrs(between(open, 'data-detail="', '<p class="note">'), "data-row"), count(open, '>Anna Lush</button><span class="sep">›</span><button type="button" class="crumb cur"'),
    count(open, `<a class="lib-act sm" href="${zip.url}" target="_blank" rel="noopener noreferrer" title="Open the full-size original in a new tab"`),
    count(open, '<button type="button" class="lib-act sm danger" style="opacity:1" data-unlink=""'), count(open, ">Remove<"),
    count(open, 'class="chl-body detail"'), count(open, `class="lib-tile cur" title="red-zip-set" data-id="${zip.id}"`),
  ], [1, 1, ["name", "tags", "category", "garments", "colors"], 1, 1, 1, 0, 1, 1]);
  // LB6 REPIN: the tee (her ★ default before LB6, no link) is not in her grid; its detail (asked open by id) has "Remove from Anna Lush"
  // off with NO title (was the Default for… title — "The default outfit of Anna Lush stays in her Clean — Default for… changes it")
  check("(l) LB6 the tee (no link — her ★ default before): not in her grid; asked open, Remove from Anna Lush off (nothing to unlink) without a title; no Default for… words anywhere", [
    tiles(openDef).includes(tee.id), count(openDef, '<button type="button" class="lib-act sm danger" style="opacity:0.35" disabled="" data-unlink="">Remove from Anna Lush</button>'), // RD1i REPIN: red
    count(openDef, "Default for"), count(open, "Default for"), count(openDef, "default outfit"),
  ], [false, 1, 0, 0, 0]);
  // LB5 (F4): the detail's Add to… / Move to on her character page — her Clean folders only (Raw and the other characters never)
  const addMenu = renderToStaticMarkup(h(CharacterFolder as never, { character: anna, phone: false, head: () => null, words: { drop: (n: string) => n }, preload, open: room.id } as never));
  // LB6 REPIN: Add to… is the phone's (was present on the desktop); Move to (her Clean folders) stays
  const addPhone = renderToStaticMarkup(h(CharacterFolder as never, { character: anna, phone: true, head: () => null, words: { drop: (n: string) => n }, preload, open: room.id } as never));
  check("(l) LB5 the section's detail: Where \"Anna Lush / Clean / gym girl\", Move to present (her Clean folders — the next check); LB6: Add to… only on the phone (the sheet — on document.body, so the section draws none; the body's choices are scoped)", [
    // RD1i REPIN: Where = the crumbs (Anna Lush › Clean › gym girl); Move to carries its tip
    count(addMenu, `>Clean</button><span class="sep">›</span><button type="button" class="crumb cur" data-crumb="character:${ANNA}/clean/gym girl"`), count(addMenu, 'data-move-to=""'), count(addMenu, "data-add-to"), count(addPhone, "data-add-to"),
  ], [1, 1, 0, 0]);
  const BodyNs = await import("@/components/library/LibraryBody");
  const scoped = (await import("@/components/library/libraryModel")).folderChoices(libItems, preload.folders, roster, { character: ANNA, root: "clean" });
  check("(l) LB5 her character page's choices (the body's `scope`): clean · clean/gym girl · clean/lounge — no Raw, no Aria", [scoped.map((c) => `${c.character === ANNA ? "anna" : "aria"}:${c.path}`), typeof BodyNs.ChoiceMenu], [["anna:clean", "anna:clean/gym girl", "anna:clean/lounge"], "function"]);
  // the same detail as the Library page's (LibraryDetail.tsx — reused, not rewritten): her folder on /library, the same picture
  const router = { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
  const libPage = renderToStaticMarkup(
    h(AppRouterContext.Provider, { value: router }, h(SearchParamsContext.Provider, { value: new URLSearchParams(`folder=character:${ANNA}`) }, h(LibraryPage as never, { preload, open: zip.id } as never))),
  );
  const dbody = (x: string) => between(x, '<div class="libp-dbody" data-detail=', "</aside>");
  check("(l) CH1 the section's detail is the Library page's, byte for byte (her folder on /library, the same picture open) — and its grid's tiles too", [
    dbody(open).length > 500, dbody(open) === dbody(libPage), tiles(sec()).join() === tiles(renderToStaticMarkup(h(AppRouterContext.Provider, { value: router }, h(SearchParamsContext.Provider, { value: new URLSearchParams(`folder=character:${ANNA}`) }, h(LibraryPage as never, { preload } as never))))).join(),
  ], [true, true, true]);
  check("(l) CH1 the drop overlay: \"Drop to upload to Anna Lush\" over the section (takes no pointer); none while nothing is dragged", [
    /<div class="chl-drop" data-drop="" aria-hidden="true"><span class="w">Drop to upload to Anna Lush<\/span><\/div>/.test(sec({ dropping: true })), count(sec({ dropping: true }), 'class="ch-sec ch-lib chl dropping"'), count(d, "Drop to upload"),
  ], [true, 1, 0]);
  const ph = sec({ phone: true, open: zip.id });
  check("(l) CH1 the phone: the head stacked, the add row under it (Add from the Library · Open in the Library), the Library's phone root (3-across grid rules), the detail in the sheet (on document.body — nothing in the section)", [
    count(ph, '<div class="ch-libaddrow"><button type="button" class="ch-libadd" data-ch-library-add="">'), ph.indexOf("ch-libaddrow") > ph.indexOf('<span class="s">'), count(ph, "data-ch-library-open"),
    count(ph, '<div class="libp-root phone">'), tiles(ph).length, count(ph, "chl-detail"), count(ph, `data-detail="${zip.id}"`),
  ], [1, true, 1, 1, 2, 0, 0]); // LB6 REPIN: 2 tiles (was 3 — the tee)
  const css = readFileSync("src/components/characters/characters.css", "utf8");
  const phoneCss = css.slice(css.indexOf("/* ── the phone (phone CHANGES §6) ── */"), css.indexOf("/* EX1 (2026-10-25)"));
  check("(l) CH1 the CSS: the section a positioned drop zone, the overlay takes no pointer (-webkit- first), the detail panel 360 sticky, the Library's grid padding taken back; the phone full bleed with the add row", [
    css.includes(".ch-lib{position:relative}"), /\.chl-drop\{[^}]*pointer-events:none[^}]*-webkit-backdrop-filter:blur\(6px\);backdrop-filter:blur\(6px\)/.test(css),
    /\.chl-detail\{position:sticky;top:60px;z-index:5;width:360px;/.test(css), css.includes(".ch-lib .libp-scroll .lib-gridwrap{padding:0}"),
    phoneCss.includes(".ch-sec.ch-lib{padding:16px 0 18px;gap:10px}") && phoneCss.includes(".ch-libaddrow{display:flex;"),
  ], [true, true, true, true, true]);
  const folderSrc = readFileSync("src/components/library/CharacterFolder.tsx", "utf8");
  const pageSrc = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  const libSrc = readFileSync("src/components/library/LibraryPage.tsx", "utf8");
  // CH1 (12-12): the detail's extras are the Library page's own hooks (useDetailExtras.tsx) — RD1j's Use in Studio / See raw
  // photo, RD5b's pair block and View larger; what a static render cannot show is pinned here: both Lightboxes mounted, the
  // open Clean outfit's raws handed to the detail (desktop panel and phone sheet), the same hooks on the Library page
  check("(l) CH1 her section's detail extras = the Library page's hooks: the Studio hand-offs, the pair and View larger, both Lightboxes mounted (portals), the reads handed to the detail",
    [
      /const actions = useDetailActions\(lib, shownId\);/.test(folderSrc) && /\.\.\.actions\.options,/.test(folderSrc),
      /pairs: \{ of: \(it\) => extras\.pairs\.of\(it\), view: \(it\) => extras\.viewLarger\(it\) \}/.test(folderSrc),
      /useDetailPairs\(\{ lib, actions, openId: detail\.openId, open: detail\.open, close: detail\.close, openItem, charFolder, her: character\.id, byId, shown: body\.shown \}\)/.test(folderSrc),
      /\{actions\.box\}\s*\{extras\.viewer\}/.test(folderSrc),
      (folderSrc.match(/detail\.render\(body, openItem, foundOf\(openItem\), rawsOf\(openItem\)\)/g) ?? []).length,
      /const actions = useDetailActions\(lib, shownId\);/.test(libSrc) && /const extras = useDetailPairs\(\{/.test(libSrc),
    ],
    [true, true, true, true, 2, true]);
  // LB5 REPIN: `scope` (her Clean folders only) in place of `characterFolders`; her folder = the chosen one of her Clean (All → her row);
  // the pick links at the chosen folder's path
  check("(l) CH1 the wiring: the Library's own parts (useLibraryData · useLibraryBody with her Clean scope and the chosen folder of hers · useLibraryDetail — the Library page mounts the same detail); Add from the Library = the pick window (one picture) → ONE link POST at the chosen folder → the Library read again; a drop → body.addFiles (files only)", [
    /useLibraryData\(preload\)/.test(folderSrc), /\n    scope,\n/.test(folderSrc) && /const folder = sub === "clean" \? characterFolderOf\(character\.id\) : characterFolderOf\(character\.id, sub\);/.test(folderSrc), /useLibraryDetail\(/.test(folderSrc) && /useLibraryDetail\(/.test(libSrc),
    /openLibrary\(\{/.test(folderSrc) && /none: false,/.test(folderSrc), /lib\.patchLinks\(await linkWardrobeItems\(\[it\.id\], c\.id, true, sub\)\);\s*await lib\.refresh\(true\);/.test(folderSrc),
    /\.includes\("Files"\)/.test(folderSrc) && /void body\.addFiles\(files\)/.test(folderSrc), /window\.addEventListener\("drop"/.test(folderSrc),
  ], [true, true, true, true, true, true, false]);
  // CP2 REPIN (2026-12-11): the tabs first, then one tab's section at a time (References · Clothing = the Library · Looks & LoRAs · Voice), the grid last
  const order = ["<CharacterTabs", "<References", "<LibrarySection", "<HerLook", "<VoiceSection", "<MadeWith"].map((x) => pageSrc.indexOf(x));
  check("(l) CP2 the page's order: the tabs · References · Clothing · Looks & LoRAs · Voice · Generations", [order.every((x) => x > 0), order.every((x, i) => i === 0 || x > order[i - 1])], [true, true]);

  // ── the voice tiles (VoiceTile) ──
  const vs = (voices: readonly AgencyVoice[], phone = false) => renderToStaticMarkup(h(VoiceSection, { voices, phone }));
  const heights = (x: string) => [...between(x, '<div class="bars"', "</div>").matchAll(/<i(?: class="on")? style="height:(\d+)px"><\/i>/g)].map((m) => Number(m[1]));
  const [anV, stV] = voicesForNames(VOICES, ["Anna"]);
  const an = vs([anV]);
  const an2 = vs([anV]);
  const st2 = vs([stV]);
  check("(l) CH1 a voice tile: 48 bars (data-bars, 48 <i>), drawn from the voice's seeded pattern (barHeights(seededBars(id)) — 3…28 px) until a sample is decoded (data-wave=\"seed\"); stable for an id across renders, another id another pattern", [
    count(an, 'data-bars="48"'), heights(an).length, JSON.stringify(heights(an)) === JSON.stringify(barHeights(seededBars("vAnnaLush01"))), count(an, 'data-wave="seed"'),
    an === an2, JSON.stringify(heights(an)) !== JSON.stringify(heights(st2)), Math.min(...heights(an)) >= VOICE_BAR_MIN, Math.max(...heights(an)), count(an, 'class="on"'),
  ], [1, 48, true, 1, true, true, true, VOICE_BAR_H, 0]);
  check("(l) CH1 the player: ◯▶ (data-voice-play, \"Play\", on), the bars a slider, the time \"0:00 / –:––\" (nothing loaded — preload none); ONE <audio preload=\"none\"> with the sample and NO controls", [
    /<button type="button" class="pl" title="Play" aria-label="Play" data-voice-play="">/.test(an), count(an, 'role="slider"'), count(an, '<span class="tm tnum">0:00 / –:––</span>'),
    count(an, `<audio preload="none" src="${SAMPLE("vAnnaLush01")}"></audio>`), count(an, "controls"), count(an, "<audio"),
  ], [true, 1, 1, 1, 0, 1]);
  check("(l) CH1 the two actions (.ch-vact): Download (<a download> on the sample, a new tab when the host refuses the download) and Open (the sample, a new tab)", [
    /<a class="b" href="([^"]+)" download="" target="_blank" rel="noopener noreferrer" title="Download" aria-label="Download" data-voice-download="">/.exec(an)?.[1],
    /<a class="b" href="([^"]+)" target="_blank" rel="noopener noreferrer" title="Open" aria-label="Open" data-voice-open="">/.exec(an)?.[1], count(an, '<span class="ch-vact">'),
  ], [SAMPLE("vAnnaLush01"), SAMPLE("vAnnaLush01"), 1]);
  const offV = { ...ANNA_STORIES, voice_id: "vOff", voice_name: "Anna Off", note: null, sample_url: "https://evil.example/off.mp3" };
  const off = vs([offV]);
  check("(l) CH1 a sample the browser may not play: the name, the seeded bars (its own), ◯▶ off with \"No sample from the agency\", no actions, no <audio>, the other host nowhere", [
    count(off, '<span class="vn">Anna Off</span>'), JSON.stringify(heights(off)) === JSON.stringify(barHeights(seededBars("vOff"))), count(off, 'aria-hidden="true" data-bars="48"'),
    /<button type="button" class="pl" title="No sample from the agency" aria-label="No sample from the agency" disabled="" data-voice-play="">/.test(off), count(off, "ch-vact"), count(off, "<audio"), count(off, "evil.example"),
  ], [1, true, 1, true, 0, 0, 0]);
  check("(l) CH1 the phone: the same tile (the bars fill the width — CSS)", [vs([anV], true) === an, phoneCss.includes(".ch-voicetile .bars{flex:1;min-width:0;justify-content:space-between;gap:0}")], [true, true]);
  // DS1 (2026-11-27) repin: ▶ is a button, so radius 6 (var(--r-ctl)) like every pressed thing — no circles but switches
  check("(l) CH1 the CSS: 2 px bars 1 px apart, rounded, a 28 px box, --m-mute and the played part --m-ink; ▶ 28, radius 6, with the hairline ring", [
    css.includes(".ch-voicetile .bars{height:28px;flex:none;display:flex;align-items:center;gap:1px;"), css.includes(".ch-voicetile .bars i{display:block;width:2px;flex:none;border-radius:1px;background:var(--m-mute)}"),
    css.includes(".ch-voicetile .bars i.on{background:var(--m-ink)}"), /\.ch-voicetile \.pl\{width:28px;height:28px;[^}]*border-radius:var\(--r-ctl\);[^}]*box-shadow:inset 0 0 0 1px var\(--m-edge-2\)/.test(css),
  ], [true, true, true, true]);
  const tileSrc = readFileSync("src/components/characters/VoiceTile.tsx", "utf8");
  check("(l) CH1 the tile's wiring: the peaks decoded once (fetch → OfflineAudioContext.decodeAudioData → peaksOf), only where the browser may read the file (canDecodeSample); one voice at a time; the app's one volume", [
    /decodeAudioData\(/.test(tileSrc) && /peaksOf\(/.test(tileSrc) && /const decoded = new Map/.test(tileSrc), /!canDecodeSample\(src\)/.test(tileSrc),
    // REPIN (12-12): the one-voice rule moved to src/components/voice/onePlayer.ts in RV1b bfb524da (12-05), shared with the
    // RealVoice lines — the tile claims on play and lets go on pause and on unmount; the rule itself is run below
    // REPIN (12-13, VP2): the tile's player state moved to src/components/voice/useSamplePlayer.ts (shared with the lines) —
    // the tile tells it play / pause; the hook claims on the click and on play, lets go on pause / ended / error / unmount
    /onPlay=\{\(e\) => player\.note\("play", e\.currentTarget\)\}/.test(tileSrc) && /player\.note\("pause", e\.currentTarget\)/.test(tileSrc) &&
      ((h) => /if \(ev === "play"\) claimPlayback\(a\);/.test(h) && /releasePlayback\(a\);/.test(h) && /useEffect\(\(\) => \(\) => releasePlayback\(last\.current\), \[\]\);/.test(h))(readFileSync("src/components/voice/useSamplePlayer.ts", "utf8")),
    /followVolume\(/.test(tileSrc), /<audio[^>]*controls/.test(tileSrc.replace(/^\s*\/\/.*$/gm, "")),
  ], [true, true, true, true, false]);
  {
    // the one-voice rule, run: b plays → a paused; a let go → a claim of c pauses only b; a paused one let go → no pause
    const fake = () => { const f = { paused: 0, pause() { f.paused++; } }; return f; };
    const [a, b, c] = [fake(), fake(), fake()];
    const el = (x: ReturnType<typeof fake>) => x as unknown as HTMLAudioElement;
    claimPlayback(el(a)); claimPlayback(el(a)); claimPlayback(el(b));
    const one = [a.paused, b.paused];
    releasePlayback(el(a)); claimPlayback(el(c));
    const two = [a.paused, b.paused, c.paused];
    releasePlayback(el(c)); claimPlayback(el(a));
    check("(l) CH1 one voice at a time (onePlayer): a second voice pauses the first, its own replay does not; letting go of one that is not playing changes nothing; the last let go → the next claim pauses nobody",
      [one, two, [a.paused, b.paused, c.paused]], [[1, 0], [1, 1, 0], [1, 1, 0]]);
  }

  // ── voiceWave: the pure helpers ──
  const ramp = Array.from({ length: 96 }, (_, i) => (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 1) / 48);
  check("(l) CH1 peaksOf: 48 RMS buckets, the loudest = 1 (3 decimals); every channel counts; silence / nothing → zeros; fewer samples than bars → each bar reads its sample", [
    peaksOf(ramp, 48).slice(0, 4), peaksOf(ramp, 48)[47], peaksOf(ramp).length, peaksOf([Float32Array.from([0.5, 0.5]), Float32Array.from([0, 0])], 2), peaksOf([0, 0, 0, 0], 2), peaksOf(new Float32Array(0), 3), peaksOf([1, 0.5], 4),
  ], [[0.021, 0.042, 0.063, 0.083], 1, VOICE_BARS, [1, 1], [0, 0], [0, 0, 0], [1, 1, 0.5, 0.5]]);
  const ids = ["vAnnaLush01", "vAnnaStories", "vElena01", "vValentine02", "x", ""];
  const sb = ids.map((id) => seededBars(id, 48));
  check("(l) CH1 seededBars: 48 values, stable for an id, different between ids, never flat (0.15 … 1 each); the first bars pinned", [
    sb.map((b) => b.length), ids.every((id, i) => JSON.stringify(seededBars(id, 48)) === JSON.stringify(sb[i])), new Set(sb.map((b) => JSON.stringify(b))).size,
    sb.map((b) => [Math.min(...b), Math.max(...b)]), seededBars("vAnnaLush01").slice(0, 6), seededBars("vAnnaLush01", 8).length,
  ], [[48, 48, 48, 48, 48, 48], true, 6, ids.map(() => [0.15, 1]), [0.23, 0.15, 0.293, 0.249, 0.505, 0.489], 8]);
  check("(l) CH1 barHeights (0…1 → 3…28 px, clamped) · voiceClock · canDecodeSample (our storage — CORS; the agency's host never fetched)", [
    barHeights([0, 0.5, 1, 2, -1, NaN]), voiceClock(3.4, 7.9), voiceClock(65, 125), voiceClock(0, NaN), voiceClock(0, 0),
    canDecodeSample(`${storageBase()}/voiceovers/samples/v.mp3`), canDecodeSample(SAMPLE("vAnnaLush01")), canDecodeSample(null),
  ], [[3, 16, 28, 28, 3, 3], "0:03 / 0:07", "1:05 / 2:05", "0:00 / –:––", "0:00 / –:––", true, false, false]);

  // ── §1b: the References lightbox ──
  // INT1 REPIN (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-INT1-integration.md §1): References builds its set with
  // UI3's slotLightboxItems (characters/slotLightbox.ts — scripts/slots-lightbox-golden.mts pins it whole); refLightboxItems and
  // withAddedBy are gone. The four §1b checks are repinned onto it, each named "INT1 REPIN" (was UI2's: the item's url as the thumb,
  // ratio "3:4", "Ember · 3:4 · 2 / 11", an extra "Extras · Tattoo" with Kind · Label · Use, the literal refLightboxItems call and
  // openKey={lb}). What stays pinned: the set's order (slots by number, then extras), the ORIGINAL as url, the id as key, the old
  // ★ face in no set, the Portal mount, the tiles' buttons and Options.
  const set = slotLightboxItems(isa, names);
  const setOrder = [...isaRows, isaX1, isaX2]; // HALF9 is in number order
  check("(l) CH1 §1b the set (INT1 REPIN — slotLightboxItems; was refLightboxItems): her filled slots in number order, then her extras in their row order — url the ORIGINAL (never the copy, never a thumb), the no-background copy as reference.cut and the strip's thumb, the asset's id as the key and as Copy id, \"01 · Face front\" in the top bar and \"Ember\" beside it (ratio \"\": the meta reads \"Ember · {i} / {total}\"), Info Slot · Size · File first, Open original ↗ (the file); today's ★ face with no slot in no set", [
    set.map((x) => x.key), set.map((x) => x.url), set.map((x) => x.id).slice(0, 4), set[0].name, set[0].sub, set[0].ratio, set[0].video,
    set[0].info.slice(0, 3).map((r) => `${r.label}: ${r.value}`), set[0].link, set[0].file, set[0].sources, set.map((x) => x.reference?.cut ?? null), set.map((x) => x.thumb),
    set.map((x) => x.reference?.copyId), set.some((x) => x.key === isaOld.id),
  ], [
    setOrder.map((a) => a.id), setOrder.map((a) => a.url), ["01 · Face front", "02 · Left profile", "03 · Right profile", "06 · Bust-up"], "Ember", undefined, "", false,
    ["Slot: 01 · Face front", "Size: 900 × 1200", `File: ${isaRows[0].name}`], { href: isaRows[0].url, external: true }, { type: "JPG", bytes: null }, [],
    [...HALF9.map(NBF), null, null], [...HALF9.map(NBF), isaX1.url, isaX2.url], setOrder.map((a) => a.id), false,
  ]);
  {
    const withExtras: CharacterWithAssets = { ...elena, assets: { ...elena.assets, extra: [asset("extra", { label: "Tattoo", sort: 0, width: null, height: null })] } };
    const ex = slotLightboxItems(withExtras, names);
    check("(l) CH1 §1b an extra (INT1 REPIN — slotLightboxItems; was \"Extras · Tattoo\" with Kind · Label · Use): the one set — Elena has no slot, so her extra alone, her old face / body rows in none; \"Tattoo\" in the top bar, \"Elena/Valentine\" beside it, the card \"Elena/Valentine · Extras\" over \"Tattoo\"; Info Label · File (no size known → no Size row; no Kind, no Use); the shape not said", [
      ex.length, ex[0].id, ex[0].name, ex[0].sub, ex[0].reference && `${ex[0].reference.card.a} / ${ex[0].reference.card.b}`, ex[0].info.slice(0, 2).map((r) => r.label),
      ex[0].info.some((r) => r.label === "Kind" || r.label === "Use"), ex[0].ratio, slotLightboxItems(elena, names),
    ], [1, "Tattoo", "Elena/Valentine", undefined, "Elena/Valentine · Extras / Tattoo", ["Label", "File"], false, "", []]);
  }
  const lbHtml = renderToStaticMarkup(h(Lightbox, { items: set, openKey: set[1].key, onOpen: noop }));
  check("(l) CH1 §1b the lightbox on a reference (INT1 REPIN: it opens on the no-background copy, the meta without the shape; was the original on the stage and \"Ember · 3:4 · 2 / 11\"): the copy full size on the stage (.lb-media.cut, never a thumb), \"Ember · 2 / 11\", the arrows and the strip, Download original, Open original ↗ (the ORIGINAL file), Copy id", [
    // LS1 REPIN (2026-12-14): the copy's screen-sized picture first (displayUrl), the copy itself over it in the browser
    count(lbHtml, `<img src="${displayUrl(NBF(2))}" alt="" class="lb-img lb-light" draggable="false" decoding="async" data-light="true"/>`), count(lbHtml, '<div class="lb-media cut"'), count(lbHtml, '<span class="meta">Ember · 2 / 11</span>'), count(lbHtml, 'class="lb-arrow"'), count(lbHtml, 'class="lb-th') > 1,
    count(lbHtml, ">Download original<"), count(lbHtml, `<a class="row" href="${set[1].url}" target="_blank" rel="noopener noreferrer">`), count(lbHtml, ">Copy id<"), count(lbHtml, ">Made from<"),
  ], [1, 1, 1, 2, true, 1, 1, 1, 0]);
  const refSrc = readFileSync("src/components/characters/References.tsx", "utf8");
  // INT1 REPAIR REPIN (2026-11-11 — the INT1 review's finding 1/2): an empty slot's tap opens the picker with no picture seen
  // (`pick(n, null)`; was `pick(n)`) — the picker now carries the picture a Replace names. The rest unchanged.
  check("(l) CH1 §1b the wiring (INT1 REPIN: slotLightboxItems with the page's handlers, openKey={lbOpen}; was refLightboxItems(c, names) and openKey={lb}): a filled slot's or an extra's button (desktop and phone — data-ref-open) → the lightbox's open key = that picture, the set = all of hers; the open key only while its picture is in the set (a removed / replaced one closes it and is forgotten); the Lightbox on document.body (Portal); Options (data-ref-menu, aria-expanded) on the desktop's filled slots and extras; refLightboxItems / withAddedBy gone", [
    /if \(asset\) openPicture\(asset\.id\);\s*else pick\(n, null\);/.test(refSrc), /onOpen=\{\(\) => openPicture\(a\.id\)\}/.test(refSrc), /setLb\(key\)/.test(refSrc), /const lbItems = lb\s*\?\s*slotLightboxItems\(\s*c,\s*names,/.test(refSrc),
    /const lbOpen = lb !== null && lbItems\.some\(\(x\) => x\.key === lb\) \? lb : null;\s*if \(lb !== null && lbOpen === null\) setLb\(null\);/.test(refSrc),
    /<Portal>\s*<Lightbox items=\{lbItems\} openKey=\{lbOpen\} onOpen=\{setLb\} \/>/.test(refSrc), /refLightboxItems|withAddedBy/.test(refSrc), count(rd, 'data-ref-open=""'), count(rp, 'data-ref-open=""'),
    count(rd, '<button type="button" class="opt" title="Options" aria-label="Options for 01 Face front" aria-haspopup="menu" aria-expanded="false" data-ref-menu="">'),
    count(rd, '<button type="button" class="opt" title="Options" aria-label="Options for Hands at thighs" aria-haspopup="menu" aria-expanded="false" data-ref-menu="">'),
  ], [true, true, true, true, true, true, false, 11, 11, 1, 1]);
  // INT1 NEW: the page's handlers on the phone's (i) sheet, as LOG-UI3's wiring gives them — Replace gets the lightbox picker's
  // file and closes the lightbox (onAddFiles([file], n): the tile's bar shows the upload); Move to Extras and Remove are the page's
  // own; a picture going up to its slot, with a write in flight, or in a slot an extra is being put in (moving) is HELD — no
  // Replace / Move / Remove on its sheet, and its tile's Options off
  // INT1 REPAIR REPIN (2026-11-11 — the INT1 review's finding 2): the sheet's Replace names the picture it replaces
  // (`onAddFiles([file], n, a.id)`; was `onAddFiles([file], n)`); the tile's busy reads `held` (= moving.has(n), now also its drop's
  // and its tap's guard; was `moving.has(n)` inline). The rest unchanged.
  check("(l) INT1 the lightbox's handlers: Replace (the picker's file → onAddFiles([file], n, a.id) — INT1 REPAIR REPIN: the picture it replaces named —, the lightbox closed; never while that slot is going up or an extra is moving in), Move to Extras, Remove picture; held = a write in flight, an upload to its slot, an extra moving into it; the team's Added by row (team.mode, people); the tile's Options off while an extra moves into its slot", [
    /onReplace: \(a, file\) => \{\s*const n = slotOfAsset\(a\);\s*if \(n === null \|\| ups\.has\(n\) \|\| moving\.has\(n\)\) return;\s*setLb\(null\);\s*onAddFiles\(\[file\], n, a\.id\);\s*\},\s*onMoveToExtras,\s*onRemove,/.test(refSrc),
    /held: \(a\) => \{\s*const n = slotOfAsset\(a\);\s*return working\.has\(a\.id\) \|\| \(n !== null && \(ups\.has\(n\) \|\| moving\.has\(n\)\)\);\s*\},/.test(refSrc),
    /\{ mode: team\.mode, people \},/.test(refSrc), refSrc.includes("const held = moving.has(n);") && refSrc.includes("busy={!!asset && (working.has(asset.id) || held)}"),
    refs(false, { moving: new Set([1]) }).includes('aria-label="Options for 01 Face front" aria-haspopup="menu" aria-expanded="false" disabled="" data-ref-menu=""'),
    count(refs(false, { moving: new Set([1]) }), ' disabled="" data-ref-menu=""'),
  ], [true, true, true, true, true, 1]);
  // INT1 REPAIR NEW (2026-11-11 — the INT1 review's finding 1): a slot an extra is being put in takes no file and no tap — a file
  // dropped on it in that second was a Replace of the picture moving out (the server's replace read the slot's holder then). Its
  // drop handlers are not given (the tile is drawn with none), its tap returns, its button says it is off; here 01 (filled) and 04
  // (empty) are moving. Every Replace names the picture seen: the tile's drop, the menu's Replace, the picker.
  const mvd = refs(false, { moving: new Set([1, 4]) });
  check("(l) INT1 REPAIR a moving tile takes no drop and no tap: drop null while held, the tap returns, its button aria-disabled (01 filled, 04 empty — the other 16 as at rest); every Replace hands on the picture seen (the tile's drop, Options › Replace, the picker; an empty tile's tap none)", [
    refSrc.includes("drop={phone || up || held ? null : tileDrop(n, asset?.id ?? null)}"),
    /onHit=\{\(\) => \{\s*if \(up \|\| held\) return;\s*if \(asset\) openPicture\(asset\.id\);\s*else pick\(n, null\);\s*\}\}/.test(refSrc),
    refSrc.includes("aria-disabled={up || held ? true : undefined}"),
    count(mvd, '<button type="button" class="hit" aria-label="Open 01 Face front" aria-disabled="true"'), count(mvd, '<button type="button" class="hit" aria-label="Add 04 Face from above" aria-disabled="true"'),
    count(mvd, 'aria-disabled="true"') === count(rd, 'aria-disabled="true"') + 2,
    refSrc.includes("onReplace={() => pick(n, asset.id)}"), /onDrop: \(e\) => \{[\s\S]*?onAddFiles\(files, n, seen\);/.test(refSrc), refSrc.includes("if (file && p) onAddFiles([file], p.n, p.seen);"),
  ], [true, true, true, 1, 1, true, true, true, true]);
}

// (m) LB6 NEW — the settings sheet ("…"): the Default outfit row is gone (the Library pick, its clear, the PATCH of default_outfit_id),
//     nothing in its place; its words with it; the column stays (the routes, the Studio, the MCP read it — dormant)
{
  const SetMod = await import("@/components/characters/CharacterSettings");
  const Settings = comp((SetMod as unknown as { default: unknown }).default) as unknown as (p: unknown) => null;
  const SET = ((SetMod as unknown as { SET_COPY?: Record<string, unknown> }).SET_COPY ?? (SetMod as unknown as { default: { SET_COPY: Record<string, unknown> } }).default.SET_COPY) as Record<string, unknown>;
  const router = { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
  const withOutfit = { ...elena, default_outfit_id: "00000000-0000-4000-8000-0000000000aa", default_outfit: { id: "00000000-0000-4000-8000-0000000000aa", user_id: "u", kind: "outfit", folder: "outfits", url: "https://storage.realstagram.ai/wardrobe/u/outfit/x.jpg", name: "x.jpg", width: 900, height: 1600, sort: 1, created_at: "2026-11-01T10:00:00Z" } };
  const set = renderToStaticMarkup(h(AppRouterContext.Provider, { value: router }, h(Settings as never, { c: withOutfit, onSaved: () => {}, onClose: () => {} } as never)));
  const labels = [...set.matchAll(/<span class="l">([^<]+)<\/span>/g)].map((m) => m[1]);
  // INT1 REPIN (2026-11-11 — BRIEF-INT1-integration.md §2, DECISIONS 6): the Thumbnail row is gone (with slot 01 as her avatar a
  // picked thumbnail showed nowhere); was labels Name · Thumbnail · Gender · Defaults — the rest of the check unchanged
  check("(m) LB6 the settings sheet: Name · Gender · Defaults for … · Body (INT1 REPIN: no Thumbnail row) (no Default outfit row between Gender and the defaults, even for a character that still has one); no Library pick, no \"No default outfit\", no data-testid=\"default-outfit\"", [
    count(set, 'data-testid="character-settings"'), labels.slice(0, 4), count(set, "Default outfit"), count(set, "default-outfit"), count(set, "Change in the Library"), count(set, "No default outfit"), count(set, 'class="opick"'),
  ], [1, ["Name", "Gender", "Defaults for her videos", "Body"], 0, 0, 0, 0, 0]);
  check("(m) LB6 SET_COPY: the outfit words are gone (outfit · outfitNone · outfitHint · outfitChange · outfitClear); the rest stay", [Object.keys(SET).filter((k) => /^outfit/.test(k)), "gender" in SET, "defaults" in SET], [[], true, true]);
}

// (n) LB6 NEW — Select mode on her section (the body's `select`): the hover box on her tiles (desktop); in the mode the bar at the right
//     end of the strip — the selection pill · Rename · Move to (her Clean folders) · Remove from Anna Lush · Done; no Tag as, no Add to…;
//     the phone: the summary line in place of the strip (the bar itself on document.body — Portal)
{
  const ANNA = "a0a0a0a0-0000-4000-8000-0000000000a1";
  const CF = await import("@/components/library/CharacterFolder");
  const Folder = comp((CF as unknown as { default: unknown }).default) as unknown as (p: unknown) => null;
  let k = 0;
  const pic = (name: string, path: string): WardrobeItem => ({
    id: `00000000-0000-4000-8000-${String(++k).padStart(12, "0")}`, user_id: "u", kind: "outfit", folder: "outfits", url: `https://storage.realstagram.ai/wardrobe/u/outfit/${name}.jpg`, name: `${name}.jpg`,
    width: 900, height: 1600, sort: k, created_at: `2026-11-0${k}T10:00:00Z`, characters: [ANNA], paths: { [ANNA]: path },
  });
  const a = pic("a", "clean");
  const b = pic("b", "clean/gym girl");
  const roster: LibCharacter[] = [{ id: ANNA, name: "Anna Lush" }];
  const preload = { items: [a, b], folders: [], characters: ["Anna Lush"], roster };
  const draw = (props: Record<string, unknown> = {}) => renderToStaticMarkup(h(Folder as never, { character: { id: ANNA, name: "Anna Lush" }, phone: false, head: () => null, words: { drop: (n: string) => n }, preload, ...props } as never));
  const off = draw();
  check("(n) LB6 outside the mode: the hover box on each of her tiles (desktop), none on the phone; no bar, no Manage", [
    count(off, '<span class="box hov" aria-hidden="true" data-pickbox="" title="Select"></span>'), count(draw({ phone: true }), "box hov"), count(off, "data-setbar"), count(off, ">Manage<"),
  ], [2, 0, 0, 0]);
  const on = draw({ startSel: [a.id, b.id] });
  const strip = (() => { const i = on.indexOf('<div class="chl-strip"'); return i < 0 ? "" : on.slice(i, on.indexOf('<div class="chl-body">', i)); })();
  check("(n) LB6 in the mode: the bar at the strip's right end (after New folder) — \"2 selected\", Compare 2 · Rename (off at 2) · Move 2 pictures to, then Remove from Anna Lush (2) in words · Done; no Tag as, no Add to…; her tiles toggle (both ticked)", [
    strip.indexOf("data-folder-new") < strip.indexOf('<div class="libp-selbar">') && strip.indexOf('<div class="libp-selbar">') > 0, /data-sel-line="true">2 selected</.test(strip),
    [...strip.matchAll(/<button type="button" class="ib" aria-label="([^"]+)" title="[^"]+" aria-disabled="(true|false)"/g)].map((m) => `${m[2] === "true" ? "-" : ""}${m[1]}`),
    count(on, "data-tag-as"), count(on, "data-add-to"), count(strip, ">Done<"), count(on, 'class="lib-tile manage on" aria-pressed="true"'), count(on, 'data-select="on"'),
    // REPIN (12-12): CP1 c4a5adde (12-03) put Compare first among the tools; DN2 8db92064 (12-12, Adam's agent) made Remove
    // a button in words with her photo, after the tools (it was a trash icon read as Delete) — same label, same action
    /<\/div><button type="button" class="lib-btn libp-unlink" aria-disabled="false" aria-label="Remove 2 pictures from Anna Lush" data-unlink=""[^>]*>(?:(?!<\/button>)[\s\S])*Remove from Anna Lush \(2\)<\/button><button type="button" class="tr-quiet" title="Leave Select mode" data-select-done="true">Done<\/button>/.test(strip),
  ], [true, true, ["Compare 2", "-Rename", "Move 2 pictures to"], 0, 0, 1, 2, 1, true]);
  const phOn = draw({ phone: true, startSel: [a.id] });
  check("(n) LB6 the phone in the mode: the summary line (1 selected · Select all 2 · Done) in place of the strip; the bar is on document.body (not in the section's markup)", [
    /<div class="tr-count sel" data-sel-summary="true"><span class="l" data-sel-line="true">1 selected<\/span><button type="button" class="all" aria-disabled="false" data-select-all="true">Select all 2<\/button>/.test(phOn),
    count(phOn, "chl-strip"), count(phOn, "data-sel-bar"),
  ], [true, 0, 0]);
}

// (o) UI1 NEW (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI1-foundation.md; the handoff's CHANGES.md) — the
//     reference slots' model (slotsModel.ts): her pictures by slot and her extras, the count, the card's chips, where dropped
//     files go and the toast's words, the Put-in-a-slot grid, the lightbox's order, the Added date, her turn's numbers and
//     maths, the templates (the eight; three since TP1 — its REPINs), a tile's words and classes, the figures and marks; then
//     the CSS (the tokens in both themes, the masks, the sizes, the states, the phone) and the figure files. SL1's `slot` /
//     `nobg_url` / `turn` / `templates` are put on the fixtures by a cast: these checks hold before and after SL1's types land.
{
  const NB = (n: number) => `https://storage.realstagram.ai/characters/u/c1/refs/nobg-${String(n).padStart(2, "0")}.png`;
  const slotted = (n: number, over: Partial<CharacterAsset> = {}): CharacterAsset =>
    ({ ...asset(slotRole(n), { is_default: slotIsDefault(n), label: slotRole(n) === "extra" ? SLOTS[n - 1].name : null, ...over }), slot: n, nobg_url: NB(n) }) as CharacterAsset;
  // Ember halfway (the design's "Halfway": 01 02 03 06 08 09 11 14 16), today's face + sheet (no slot: they leave the page),
  // two extras; a row claiming slot 19 (not a slot) is an extra
  const HALF = [1, 2, 3, 6, 8, 9, 11, 14, 16];
  const halfRows = HALF.map((n) => slotted(n));
  const oldFace = asset("face");
  const oldSheet = asset("expressions", { is_default: true });
  const x1 = asset("extra", { label: "Hands at thighs", sort: 900 });
  const x2 = asset("extra", { label: "No make-up", sort: 901 });
  const odd = { ...asset("extra", { label: "Odd", sort: 902 }), slot: 19 } as CharacterAsset;
  const ember = character("e1", "Ember", [oldFace, oldSheet, ...halfRows, x2, x1, odd], ["Isa"]);
  const sa = slotAssets(ember);
  check("(o) UI1 slotAssets: 1–18 → her picture or null (the slotted rows by their number, whatever their kind); the extras = kind extra with no slot, in row order; today's face / sheet (no slot) in neither; slot 19 is no slot", [
    Object.keys(sa.bySlot).length, filledSlots(sa), HALF.every((n, i) => sa.bySlot[n] === halfRows[i]), sa.bySlot[4], sa.extras.map((a) => a.label), [oldFace, oldSheet].some((a) => sa.extras.includes(a) || Object.values(sa.bySlot).includes(a)),
  ], [18, HALF, true, null, ["Hands at thighs", "No make-up", "Odd"], false]);
  check("(o) UI1 the count: filled slots only, never the extras — \"9 of 18\"; before SL1's migration (no slot on any row) nothing is filled and the extras are her extras", [
    filledCount(sa), SLOT_COPY.count(filledCount(sa)), filledCount(slotAssets(elena)), slotAssets(character("p", "P", [asset("face", { is_default: true }), asset("extra", { label: "Tattoo" })])).extras.map((a) => a.label),
  ], [9, "9 of 18", 0, ["Tattoo"]]);
  check("(o) UI1 the lightbox's order: her filled slots in number order, then her extras in their row order", lightboxOrder(sa).map((a) => a.label ?? a.role), [
    "face", "Left profile", "Right profile", "Bust-up", "body", "Body left side", "Body back", "Soft smile", "Eyes to the right", "Hands at thighs", "No make-up", "Odd",
  ]);

  // the card (CHANGES §9)
  const TURN = { base: "https://storage.realstagram.ai/characters/u/e1/turn/2026-11-11", frames: 60, width: 390, height: 1244 };
  const withTurn = { ...ember, turn: TURN } as CharacterWithAssets;
  // VID4 REPIN (2026-12-13): the image turn is no longer drawn — the chip is "360°" ("She has 360° videos") with her videos (was
  // "Turn" / "She has a turn" with a turn); a turn without videos has no chip
  const withVids = { ...ember, turn: { ...TURN, videos: [{ url: "https://storage.ascensuslab.com/characters/u/e1/turn-videos/body-360-ef567890.mp4", label: "Full body 360°" }] } } as CharacterWithAssets;
  check("(o) UI1 VID4 REPIN the card's chips: \"Set · 9 of 18\" (title \"References: 9 of 18\"); \"360°\" (\"She has 360° videos\") only with her videos (a turn without any: none); the Voice chip as today (refChips' last)", [
    setChips(ember), setChips(withVids).map((c) => [c.label, c.title ?? null]), setChips(withTurn).map((c) => c.label), setChips(ember, VOICES).at(-1), setChips({ ...ember, agency_names: ["Valentine"] }, VOICES).at(-1), refChips({ ...ember, agency_names: ["Valentine"] }, VOICES)[3],
  ], [
    [{ label: "Set · 9 of 18", ok: true, title: "References: 9 of 18" }, { label: "No voice", ok: false }],
    [["Set · 9 of 18", "References: 9 of 18"], ["360°", "She has 360° videos"], ["No voice", null]],
    ["Set · 9 of 18", "No voice"],
    { label: "No voice", ok: false }, { label: "Voice", ok: true }, { label: "Voice", ok: true },
  ]);
  // VID4 REPIN: turnOf (a turn needs a base and whole frames with a size) went with the image turn; herVideos reads the videos
  // whatever else the turn holds
  check("(o) UI1 VID4 REPIN no slot filled → \"No set\" (off, \"References: none of the 18 yet\") beside the voice; there is no \"No 360°\"; no turn, a turn without videos, or not an object → no videos", [
    setChips(character("m", "Mia", [])), [TURN, { ...TURN, videos: [] }, null, "x", [TURN]].map((t) => herVideos({ ...ember, turn: t })), herVideos(ember),
  ], [[{ label: "No set", ok: false, title: "References: none of the 18 yet" }, { label: "No voice", ok: false }], [[], [], [], [], []], []]);
  // VID1 (2026-12-12): her 360° videos — characters.turn.videos, optional; without them the turn and the page are as before
  const VIDS = [{ url: "https://storage.ascensuslab.com/characters/u/e1/turn-videos/face-360-abcd1234.mp4", poster: "https://storage.ascensuslab.com/characters/u/e1/turn-videos/face-360-abcd1234.jpg", label: "Face 360°" }, { url: "https://storage.ascensuslab.com/characters/u/e1/turn-videos/body-360-ef567890.mp4", label: "Full body 360°" }];
  const vidTurn = { ...TURN, videos: [...VIDS, { url: "", label: "x" }, { url: "https://x/y.mp4", label: " " }, null, "x"] };
  const vidRd = refs(false, { c: { ...isa, turn: vidTurn } as CharacterWithAssets });
  // VID4 REPIN (2026-12-13, Adam): the videos are the References' left panels in the image turn's place (no group under the
  // sheet any more): full body first, the face beside it, then the sheet; muted, looped, inline, no controls on the panel (a
  // click opens it larger), the poster; herVideos reads them even without a base (was turnOf: none without one)
  // VE1 REPIN (2026-12-13, Adam): without videos the panels are still there, as empty slots (was: nothing) — no <video>
  check("(o) VID1 VID4 VE1 REPIN her 360° videos: herVideos keeps each with a URL and a label (poster when given), in order, with or without a base; References draws them as panels inside the sheet's wrapper, BEFORE the sheet — full body first — muted, loop, inline, preload metadata, the poster, no controls; no row under the sheet; without videos two empty panels, each playing its example (MQ1), none of hers", [
    herVideos({ ...ember, turn: vidTurn }), herVideos({ ...ember, turn: { ...TURN, base: "", videos: VIDS } }),
    (rd.match(/<figure class="ch-vpanel empty"/g) ?? []).length === 2 && count(rd, "<video") === 2 && count(rd, "-360-example.mp4") === 2, (vidRd.match(/<figure class="ch-vpanel"/g) ?? []).length, vidRd.includes("ch-vgroup") || vidRd.includes("360° videos"),
    vidRd.indexOf('class="ch-sheetwrap"') < vidRd.indexOf('class="ch-vpanels"') && vidRd.indexOf('class="ch-vpanels"') < vidRd.indexOf('data-sheet=""') && vidRd.indexOf('data-sheet=""') < vidRd.indexOf("ch-xgroup"),
    /<video poster="[^"]+face-360-abcd1234\.jpg" muted="" loop="" playsInline="" preload="metadata" aria-label="Face 360° · video" disablePictureInPicture=""><source src="[^"]+face-360-abcd1234\.mp4" type="video\/mp4"\/><\/video>/.test(vidRd),
    count(vidRd, 'controls=""'), count(vidRd, "autoPlay"),
    [...vidRd.matchAll(/<figcaption class="tag">([^<]+)<\/figcaption>/g)].map((m) => m[1]),
  ], [VIDS, VIDS, true, 2, false, true, true, 0, 0, ["Full body 360°", "Face 360°"]]);
  // VE1 (2026-12-13, Adam): the two panels are ALWAYS there — every character's page is the same template. A missing video
  // is an empty slot (the same .ch-vpanel frame + .empty, its label, nothing to click); one video → the other empty; two →
  // both filled, no empty one. MQ1 REPIN (was a dashed outline, no <video>): an empty one plays its example — the white
  // mannequin turning (slotsModel.VIDEO_EXAMPLES), muted, looped, inline, its poster — with the "Example" hint
  const oneRd = refs(false, { c: { ...isa, turn: { ...TURN, videos: [VIDS[0]] } } as CharacterWithAssets });
  const phoneRd0 = refs(true);
  check("(o) VE1 the 360° panels always there: empty slots without videos, one fills in, the other stays empty", [
    videoSlots([]).map((x) => [x.label, x.video]), videoSlots([VIDS[0]]).map((x) => [x.label, !!x.video]), videoSlots([VIDS[1]]).map((x) => [x.label, !!x.video]),
    videoSlots(VIDS).map((x) => [x.label, !!x.video]),
    [...rd.matchAll(/<figure class="ch-vpanel empty" data-video-empty="([^"]+)" title="([^"]+)"><video poster="([^"]+)" muted="" loop="" playsInline="" preload="metadata" aria-label="([^"]+)" disablePictureInPicture=""><source src="([^"]+)" type="video\/mp4"\/><\/video><span class="ex">Example<\/span><figcaption class="tag">([^<]+)<\/figcaption><\/figure>/g)].map((m) => m.slice(1)),
    rd.indexOf('class="ch-sheetwrap"') < rd.indexOf('class="ch-vpanels"') && rd.indexOf('class="ch-vpanels"') < rd.indexOf('data-sheet=""'), count(rd, 'data-video-open=""'),
    [(oneRd.match(/<figure class="ch-vpanel"/g) ?? []).length, (oneRd.match(/<figure class="ch-vpanel empty"/g) ?? []).length, oneRd.indexOf('data-video-empty="Full body 360°"') < oneRd.indexOf("face-360-abcd1234")],
    (vidRd.match(/ch-vpanel empty/g) ?? []).length,
    (phoneRd0.match(/<figure class="ch-vpanel empty"/g) ?? []).length, phoneRd0.indexOf('class="ch-vpanels"') > 0 && phoneRd0.indexOf('class="ch-vpanels"') < phoneRd0.indexOf('data-sheet=""'),
    readFileSync("src/components/characters/characters.css", "utf8").includes(".ch-vpanel .ex{position:absolute;top:8px;left:8px;z-index:2;"),
    SLOT_COPY.videoEmpty("Face 360°"),
  ], [
    [["Full body 360°", null], ["Face 360°", null]], [["Full body 360°", false], ["Face 360°", true]], [["Full body 360°", true], ["Face 360°", false]],
    [["Full body 360°", true], ["Face 360°", true]],
    [["Full body 360°", "Full body 360° · no video yet", "/figures/mannequin/full-body-360-example.jpg", "Full body 360° · example video", "/figures/mannequin/full-body-360-example.mp4", "Full body 360°"],
     ["Face 360°", "Face 360° · no video yet", "/figures/mannequin/face-360-example.jpg", "Face 360° · example video", "/figures/mannequin/face-360-example.mp4", "Face 360°"]],
    true, 0, [1, 1, true], 0, 2, true, true, "Face 360° · no video yet",
  ]);
  // VID2 (2026-12-12): the originals are 10-bit HEVC (no Firefox, many Windows browsers); an `h264` copy beside one is its
  // FIRST <source>, the original second — without a copy the original is the only source, as before
  const H264 = "https://storage.ascensuslab.com/characters/u/e1/turn-videos/face-360-abcd1234.h264.mp4";
  const OWN = `${storageBase()}/characters/u/e1/turn-videos`;
  const h264Turn = { ...TURN, videos: [{ ...VIDS[0], h264: H264 }, { ...VIDS[1], h264: " " }] };
  const h264Rd = refs(false, { c: { ...isa, turn: h264Turn } as CharacterWithAssets });
  check("(o) VID2 her 360° videos' H.264 copy: herVideos (VID4 — was turnOf) keeps `h264` (a blank one dropped); the server keeps it on our storage only; the player lists it first, the original second; a video without one has the original alone", [
    herVideos({ ...ember, turn: h264Turn }),
    readTurnVideos([{ url: `${OWN}/a.mp4`, label: "Face 360°", h264: `${OWN}/a.h264.mp4` }, { url: `${OWN}/b.mp4`, label: "Full body 360°", h264: "https://x/y.mp4" }]),
    new RegExp(`<video poster="[^"]+face-360-abcd1234\\.jpg"[^>]*><source src="${H264.replace(/\./g, "\\.")}" type="video/mp4"/><source src="[^"]+face-360-abcd1234\\.mp4" type="video/mp4"/></video>`).test(h264Rd),
    [...h264Rd.matchAll(/<source /g)].length, /<video [^>]*><source src="[^"]+body-360-ef567890\.mp4" type="video\/mp4"\/><\/video>/.test(h264Rd),
  ], [[{ ...VIDS[0], h264: H264 }, VIDS[1]], [{ url: `${OWN}/a.mp4`, label: "Face 360°", h264: `${OWN}/a.h264.mp4` }, { url: `${OWN}/b.mp4`, label: "Full body 360°" }], true, 3, true]);
  // VID4 (2026-12-13, Adam): the panels play only on screen (IntersectionObserver: play in, pause out, nothing more loaded before —
  // preload metadata), sound impossible (a volume change turned back to muted, here and in the larger one); a click opens the
  // larger one on document.body (Portal) with the browser's controls, Escape / the backdrop / × close it; the CSS: the panel the
  // old stage's 300 × ≥ 472 on --m-tile with the hairline, narrowing 300 → 220 from 1560, the phone side by side × 380
  const tvSrc = readFileSync("src/components/characters/TurnVideos.tsx", "utf8");
  const vcss = readFileSync("src/components/characters/characters.css", "utf8");
  const vBlock = vcss.slice(vcss.indexOf("/* ── VID4 (2026-12-13"));
  const phoneRdV = refs(true, { c: { ...isa, turn: vidTurn } as CharacterWithAssets });
  check("(o) VID4 the panels' playing, the larger one, the CSS, the phone", [
    /new IntersectionObserver\(\s*\(\[e\]\) => \{\s*if \(e\?\.isIntersecting\) void el\.play\(\)\.catch\(\(\) => \{\}\);\s*else el\.pause\(\);/.test(tvSrc),
    (tvSrc.match(/onVolumeChange=\{keepMuted\}/g) ?? []).length, /if \(!v\.muted\) v\.muted = true;/.test(tvSrc),
    /<Portal>\s*<div className="ch-vbig" role="dialog" aria-modal="true"/.test(tvSrc), /if \(e\.key === "Escape"\) onClose\(\);/.test(tvSrc), /e\.target === e\.currentTarget && onClose\(\)/.test(tvSrc),
    /<video[^>]*?\bcontrols\b[\s\S]*?<\/video>/.test(tvSrc.slice(tvSrc.indexOf("function Big"))), count(vidRd, 'data-video-open=""'), count(vidRd, 'aria-label="Open Full body 360°"'),
    /\.ch-vpanel\{[^}]*width:300px;min-height:472px;[^}]*background:var\(--m-tile\);box-shadow:inset 0 0 0 1px var\(--m-edge\)/.test(vBlock),
    vBlock.includes("@media (min-width:1560px){\n  .ch-vpanel{width:clamp(220px,calc((100vw - 1140px) / 2),300px)}"),
    vBlock.includes(".ch-vpanels{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:8px}") && vBlock.includes(".ch-vpanel{width:auto;height:380px;min-height:0}"),
    phoneRdV.indexOf('class="ch-vpanels"') > 0 && phoneRdV.indexOf('class="ch-vpanels"') < phoneRdV.indexOf('data-sheet=""'),
  ], [true, 2, true, true, true, true, true, 2, 1, true, true, true, true]);
  // SO1 (2026-12-13, Adam: the 360° videos play by themselves): muted, looped, inline, only on screen (VID4's observer, above);
  // with "reduce motion" on (lib/ui/useReducedMotion.ts) nothing plays by itself — the pointer over a panel plays it
  check("(o) SO1 the panels play by themselves (muted, looped, inline); reduce motion → on hover only", [
    /<video\s+ref=\{ref\}\s+poster=\{v\.poster\}\s+muted\s+loop\s+playsInline/.test(tvSrc),
    /const reduced = useReducedMotion\(\);/.test(tvSrc),
    /if \(!el \|\| reduced \|\| typeof IntersectionObserver === "undefined"\) return;/.test(tvSrc),
    /\}, \[reduced\]\);/.test(tvSrc),
    /onMouseEnter=\{reduced \? \(\) => void ref\.current\?\.play\(\)\.catch\(\(\) => \{\}\) : undefined\}/.test(tvSrc),
    /onMouseLeave=\{reduced \? \(\) => ref\.current\?\.pause\(\) : undefined\}/.test(tvSrc),
    /<video [^>]*\bmuted=""[^>]*\bloop=""[^>]*\bplaysinline=""/i.test(vidRd) || /<video [^>]*\bloop=""[^>]*\bplaysinline=""/i.test(vidRd),
  ], [true, true, true, true, true, true, true]);
  const NOW11 = new Date(2026, 10, 11, 15, 0).getTime();
  check("(o) UI1 her page's meta: a new character (no video, never used) reads \"Not used yet\"; else as built", [
    pageMeta(0, null, NOW11), pageMeta(1, null, NOW11), pageMeta(196, new Date(2026, 10, 11, 9).toISOString(), NOW11),
  ], ["Not used yet", "1 video", "196 videos · last used today"]);

  // several files at once (CHANGES §5)
  const drawn = placeFiles(["01.png", "04.png", "05.png", "07-half.webp", "IMG_2041.jpg"], [1, 2, 3], []);
  check("(o) UI1 placeFiles — the drawn drop (01 filled): 01.png → Extras as Face front 2; 04, 05, 07 → their slots; IMG_2041.jpg asks for its label; the toast exactly as drawn", [
    drawn.places, drawn.toast,
  ], [[
    { file: "01.png", to: "extras", label: "Face front 2", filled: 1 },
    { file: "04.png", to: "slot", n: 4, replace: false },
    { file: "05.png", to: "slot", n: 5, replace: false },
    { file: "07-half.webp", to: "slot", n: 7, replace: false },
    { file: "IMG_2041.jpg", to: "extras", label: null, filled: null },
  ], { title: "3 to their slots, 2 to Extras", details: ["01 was filled, so 01.png went to Extras as Face front 2.", "IMG_2041.jpg needs a label."], detail: "01 was filled, so 01.png went to Extras as Face front 2. IMG_2041.jpg needs a label." }]);
  const twins = placeFiles(["1.jpg", "01.png"], [], []);
  const taken = placeFiles(["01.png", "1.png"], new Set([1]), ["face front 2", "Hands at thighs"]);
  check("(o) UI1 placeFiles — two files with one number: the first takes the empty slot, the second goes to Extras as \"Face front 2\"; on a filled slot with \"Face front 2\" taken (case aside) → 3, then 4", [
    twins.places.map((p) => (p.to === "slot" ? `slot ${p.n}` : p.label)), twins.toast?.title, taken.places.map((p) => (p.to === "slot" ? `slot ${p.n}` : p.label)), taken.toast?.title,
  ], [["slot 1", "Face front 2"], "1 to their slots, 1 to Extras", ["Face front 3", "Face front 4"], "2 to Extras"]);
  const noNumbers = placeFiles(["19.png", "100.png", "1a.png", "IMG_2041.jpg"], [], []);
  check("(o) UI1 placeFiles — no number, one above 18, digits glued to more (100, 1a) → Extras, asking: \"4 to Extras\" / \"4 files need a label.\"; only slots → no detail; nothing → no toast", [
    noNumbers.places.map((p) => p.to === "extras" && p.label === null), noNumbers.toast, placeFiles(["02.png"], [], []).toast, placeFiles([], [1], []),
  ], [[true, true, true, true], { title: "4 to Extras", details: ["4 files need a label."], detail: "4 files need a label." }, { title: "1 to their slots", details: [], detail: "" }, { places: [], toast: null }]);
  check("(o) UI1 placeFiles — ONE file dropped on a tile takes it whatever its name (an empty one fills, a filled one is replaced), no toast; several on a tile follow the names", [
    placeFiles(["IMG_2041.jpg"], [1], [], { tile: 4 }), placeFiles(["IMG_2041.jpg"], [2], [], { tile: 2 }).places, placeFiles(["01.png", "02.png"], [], [], { tile: 7 }).places.map((p) => (p.to === "slot" ? p.n : null)),
  ], [{ places: [{ file: "IMG_2041.jpg", to: "slot", n: 4, replace: false }], toast: null }, [{ file: "IMG_2041.jpg", to: "slot", n: 2, replace: true }], [1, 2]]);
  check("(o) UI1 the words around a drop: the drop card, \"Pictures only\" / \"{n} skipped\" (today's), the failed upload's toast (today's)", [
    SLOT_COPY.dropTitle, SLOT_COPY.dropRule, SLOT_COPY.picturesOnly, SLOT_COPY.skipped(2), SLOT_COPY.uploadFailed, SLOT_COPY.uploadFailedDetail("04.png", "the connection dropped"),
  ], ["Drop to add", "01.png goes to 01. A file with no number goes to Extras.", "Pictures only", "2 skipped", "Upload failed", "04.png: the connection dropped"]);

  // an extra's Put in a slot (CHANGES §3)
  check("(o) UI1 slotMatchOf: the slot whose name the label starts with (case aside, the name ending at a word's end, the longest wins)", [
    "Left profile 2", "left profile", "Left profiles", "Face front 2", "Face from above 3", "Body front, close", "Relaxed, hand on hip 2", "Hands at thighs", "", null,
  ].map((l) => slotMatchOf(l)), [2, 2, null, 1, 4, 8, 12, null, null, null]);
  const grid = putInSlotGrid(sa, "Left profile 2");
  check("(o) UI1 Put in a slot: 18 numbers — filled on --m-sel (it swaps), empty dashed (e), the label's match --m-btn (hl); the titles and aria-labels", [
    grid.length, grid.slice(0, 5).map((p) => `${p.nn}:${p.cls}`), grid[1].title, grid[3].title, grid[3].aria, grid.filter((p) => p.match).map((p) => p.n), putInSlotGrid(sa, "Hands at thighs").some((p) => p.match),
  ], [18, ["01:pn", "02:pn hl", "03:pn", "04:pn e", "05:pn e"], "02 · Left profile · swaps with the picture there", "04 · Face from above", "Put in 04 Face from above", [2], false]);

  // the slot menu, the remove dialog, the lightbox (CHANGES §4, §7)
  check("(o) UI1 the slot menu and its remove dialog; the lightbox's new words", [
    [SLOT_COPY.replace, SLOT_COPY.moveToExtras, SLOT_COPY.downloadOriginal, SLOT_COPY.removePicture], SLOT_COPY.removeTitle(2), SLOT_COPY.removeBody, SLOT_COPY.keep,
    [SLOT_COPY.lbMeta("Ember", 1, 28), SLOT_COPY.noBackground, SLOT_COPY.original, SLOT_COPY.card("Ember", 1), SLOT_COPY.infoSlot, SLOT_COPY.infoAdded, SLOT_COPY.size(768, 1024), SLOT_COPY.downloadNoBackground, SLOT_COPY.noBackgroundFormat],
    SLOT_COPY.note,
  ], [
    ["Replace", "Move to Extras", "Download original", "Remove picture"], "Remove 02 · Left profile?", "It leaves her slot. The file stays in storage.", "Keep",
    ["Ember · 1 / 28", "No background", "Original", "Ember · 01", "Slot", "Added", "768 × 1024", "Download no background", "PNG"],
    "The download is the original file, never re-encoded. The no-background copy is made from it.",
  ]);
  check("(o) UI1 addedOn: \"11 November\" (+ the year when not this year's); no date → \"\"", [
    addedOn(new Date(2026, 10, 11, 10).toISOString(), NOW11), addedOn(new Date(2025, 10, 11, 10).toISOString(), NOW11), addedOn(null, NOW11), addedOn("nope", NOW11),
  ], ["11 November", "11 November 2025", "", ""]);

  // a tile (CHANGES §2) and the sheet (§1, §11)
  const t4 = slotTile(4, null);
  const t16 = slotTile(16, sa.bySlot[16]);
  check("(o) UI1 slotTile — empty 04: its classes, \"04 · Face from above\", \"Add 04 Face from above\", no Options, the f04 figure, no mark; uploading / failed: the title's tail, the classes (no figure while the new picture shows)", [
    [t4.cls, t4.title, t4.aria, t4.optAria, t4.figure, t4.mark, t4.src],
    [slotTile(4, null, { state: "uploading" }).cls, slotTile(4, null, { state: "uploading" }).title, slotTile(4, null, { state: "uploading" }).figure],
    [slotTile(4, null, { state: "failed" }).cls, slotTile(4, null, { state: "failed" }).title, slotTile(4, null, { state: "failed" }).figure],
  ], [
    ["ch-slot sz-head empty", "04 · Face from above", "Add 04 Face from above", null, "ch-fig f04", null, null],
    ["ch-slot sz-head empty is-up", "04 · Face from above · uploading", null],
    ["ch-slot sz-head empty is-fail", "04 · Face from above · upload failed", "ch-fig f04"],
  ]);
  check("(o) UI1 slotTile — filled 16: the no-background copy (else the original), \"Open 16 Eyes to the right\", \"Options for 16 Eyes to the right\", its → mark; being replaced = is-up; the sizes; 03 / 09 mirrored; a man has no figure", [
    [t16.cls, t16.src, t16.aria, t16.optAria, t16.mark === SLOT_MARK_PATHS.right, t16.figure],
    slotTile(1, { ...(sa.bySlot[1] as CharacterAsset), nobg_url: null } as CharacterAsset).src === (sa.bySlot[1] as CharacterAsset).url, slotTile(2, sa.bySlot[2], { state: "uploading" }).cls,
    [6, 7, 8, 13].map((n) => slotTile(n, null).cls), [slotFigure(3), slotFigure(9), slotFigure(14), slotFigure(18), slotFigure(1, "man"), slotTile(4, null, { gender: "man" }).figure],
  ], [
    ["ch-slot sz-head", NB(16), "Open 16 Eyes to the right", "Options for 16 Eyes to the right", true, null],
    true, "ch-slot sz-head is-up",
    ["ch-slot sz-bust empty", "ch-slot sz-half empty", "ch-slot sz-full empty", "ch-slot sz-full empty"], ["ch-fig f02 mir", "ch-fig f10 mir", "ch-fig f14", "ch-fig f18", null, null],
  ]);
  check("(o) UI1 the marks: 14 smile · 15 ← · 16 → · 17 ↓ · 18 ↗ (the design's MARK paths), none on 01–13", [
    [14, 15, 16, 17, 18].map(slotMarkPath), SLOTS.filter((s) => s.n < 14).some((s) => slotMarkPath(s.n) !== null),
  ], [["M7.5 13.5c1.2 1.5 2.7 2.25 4.5 2.25s3.3-.75 4.5-2.25", "M19 12H5 M11 6l-6 6 6 6", "M5 12h14 M13 6l6 6-6 6", "M12 5v14 M6 13l6 6 6-6", "M7 17L17 7 M9 7h8v8"], false]);
  const flat = (rows: readonly (readonly number[])[]) => rows.flat();
  check("(o) UI1 the sheet: 1440 — heads (03 04 01 05 02 · 16 17 14 18 15), the floor (06 07 · 10 08 09 11 · 12 13); 390 — 5 · 5 · 4 · 4; each holds the 18 once", [
    SHEET_ROWS_DESKTOP, [...flat(SHEET_ROWS_DESKTOP.flat())].sort((a, b) => a - b), SLOT_ROWS_PHONE.map((r) => r.length), [...flat(SLOT_ROWS_PHONE)].sort((a, b) => a - b),
  ], [[[[3, 4, 1, 5, 2], [16, 17, 14, 18, 15]], [[6, 7], [10, 8, 9, 11], [12, 13]]], SLOTS.map((s) => s.n), [5, 5, 4, 4], SLOTS.map((s) => s.n)]);
  check("(o) UI1 the head row's and the slot's words", [
    // CA1 REPIN (12-13, Bartolic: "We're gonna rename "pictures" to "references""): was SLOT_COPY.pictures "Pictures"
    [SLOT_COPY.show, SLOT_COPY.references, SLOT_COPY.templates, SLOT_COPY.upload, SLOT_COPY.uploadTip, SLOT_COPY.options, SLOT_COPY.putInSlot],
  ], [["Show", "References", "Templates", "Upload", "Upload pictures", "Options", "Put in a slot"]]);

  // VID4 (2026-12-13): her turn's numbers, its words, its play-once and drag maths and its floor dot went with the image turn
  // (TurnStage.tsx removed); the panels' order in their place
  const V = (label: string, file: string) => ({ url: `https://storage.ascensuslab.com/characters/u/e1/turn-videos/${file}.mp4`, label });
  const vFace = V("Face 360°", "face-360-abcd1234");
  const vBody = V("Full body 360°", "body-360-ef567890");
  const vBodyByName = V("Turnaround", "body-360-0a0a0a0a");
  const vOther = V("Hands", "hands-360-1b1b1b1b");
  check("(o) VID4 the panels' order: her full-body video first (its label says full body, else its file's name says body), the others after in their order; none says so → as stored; the words", [
    videoPanels([vFace, vBody]).map((v) => v.label), videoPanels([vBody, vFace]).map((v) => v.label), videoPanels([vFace, vOther, vBodyByName]).map((v) => v.label),
    videoPanels([vFace, vOther]).map((v) => v.label), videoPanels([]), [SLOT_COPY.videoAria("Face 360°"), SLOT_COPY.videoOpen("Face 360°"), SLOT_COPY.videoClose],
  ], [["Full body 360°", "Face 360°"], ["Full body 360°", "Face 360°"], ["Turnaround", "Face 360°", "Hands"], ["Face 360°", "Hands"], [], ["Face 360° · video", "Open Face 360°", "Close"]]);

  // templates (CHANGES §12). TP1 REPIN (2026-11-13 — opus5-changes/2026-11-13-three-templates/BRIEF.md; Daniel: "now remove all
  // other templates and just add these 3"): the eight (Face · Angles · Expressions · Body · Poses · Upper body · Character ·
  // Everything, on her HALF set) became bodies · face-front · faces. HALF fills all three, so what a template misses is read on a
  // set without 03 and 11 (01 02 08 09 14); the `face` / `body` URLs of before are old keys now — ignored. New: each view's ratio.
  const tpSa = slotAssets(character("e2", "Ember", [1, 2, 8, 9, 14].map((n) => slotted(n)), ["Isa"]));
  const KIT_BODIES = "https://storage.realstagram.ai/characters/u/e2/templates/kit-2026-11-13-bodies-2400x2070-0a1b2c3d.png";
  const tv = templateViews(tpSa, { bodies: KIT_BODIES, "face-front": "https://storage.realstagram.ai/t/face-front.png", face: "https://storage.realstagram.ai/t/face.png", body: "https://storage.realstagram.ai/t/body.png" });
  check("(o) UI1 TP1 REPIN the three templates in order (was the eight), their numbers, what each still misses for her, ready = nothing missing AND made; the ratio from the file's name, else the template's own", [
    tv.map((t) => t.key), tv.map((t) => t.name), tv.map((t) => t.nums), tv.map((t) => t.missing.join(" ")), tv.map((t) => t.chips), tv.map((t) => t.ready), tv.map((t) => t.ar),
  ], [
    ["bodies", "face-front", "faces"],
    ["Bodies", "Face", "Faces"],
    ["08 09 11", "01", "14 02 03"],
    ["11", "", "03"],
    [["11"], [], ["03"]],
    [false, true, false],
    [2400 / 2070, 0.77, 0.8],
  ]);
  check("(o) UI1 TP1 REPIN a template's words (was Face / Upper body / Everything): \"{Name} · made from {numbers}\", \"Open the {name} template\", \"Download the {name} template\"; templatesFor keeps string URLs only, and only the three keys (an old key is ignored)", [
    [tv[0].title, tv[0].aria, tv[0].downloadAria], [tv[1].aria, tv[2].title],
    templatesFor({ ...ember, templates: { bodies: KIT_BODIES, faces: 3, face: "https://storage.realstagram.ai/t/face.png", everything: "https://storage.realstagram.ai/t/all.png" } } as unknown as CharacterWithAssets).map((t) => t.url),
  ], [
    ["Bodies · made from 08, 09, 11", "Open the bodies template", "Download the bodies template"], ["Open the face template", "Faces · made from 14, 02, 03"],
    [KIT_BODIES, null, null],
  ]);

  // the CSS and the figure files
  const hcss = readFileSync("src/app/hairline.css", "utf8");
  const block = (start: string) => {
    const i = hcss.indexOf(start);
    return i < 0 ? "" : hcss.slice(i, hcss.indexOf("\n}", i));
  };
  const light = block(':root,html[data-theme="light"]{');
  const dark = block('html[data-theme="dark"]{');
  check("(o) UI1 hairline.css: --slot-hair · --slot-skin · --floor in both theme blocks (CHANGES \"New tokens\"); the light-only blur (dark: none) and the edge drop-shadows as CHANGES §2 gives them", [
    ["--slot-hair:rgba(255,255,255,.46);", "--slot-skin:rgba(255,255,255,.24);", "--floor:rgba(0,0,0,.16);", "--slot-blur:blur(6px) saturate(1.5);",
      "--slot-edge:drop-shadow(0 -1px 0 rgba(255,255,255,.5)) drop-shadow(0 1px 0 rgba(0,0,0,.07)) drop-shadow(0 8px 14px rgba(0,0,0,.05));"].map((s) => light.includes(s)),
    ["--slot-hair:rgba(0,0,0,.38);", "--slot-skin:rgba(255,255,255,.045);", "--floor:rgba(0,0,0,.45);", "--slot-blur:none;", "--slot-edge:drop-shadow(0 -1px 0 rgba(255,255,255,.06));"].map((s) => dark.includes(s)),
    (hcss.match(/--slot-hair:/g) ?? []).length,
  ], [[true, true, true, true, true], [true, true, true, true, true], 2]);
  const ccss = readFileSync("src/components/characters/characters.css", "utf8");
  const ui1 = ccss.slice(ccss.indexOf("/* ── UI1 (2026-11-11)"));
  const files = readdirSync("public/figures/mannequin").sort();
  // MQ1 REPIN (2026-12-13, Adam: the same idea, more polished): the two flat masks became one matte white 3D mannequin render
  // per drawing on <i> (public/figures/mannequin/NN.webp), <b> not drawn, dimmed by --slot-fig; 15–18 got their own head turn
  // MQ2 REPIN (2026-12-13, Adam: a real mannequin WITH hair and eyes, so each pose reads): 14 its own render (the smile)
  check("(o) UI1 MQ1 REPIN the figure: the mannequin render on <i> (contained, bottom-aligned, --slot-fig), <b> not drawn, top 8 %, mirrored by .mir; one rule for each of the 16 renders (MQ2: 14 its own smile), each file in public/figures/mannequin, the old masks gone; the turntable examples beside them", [
    /\.ch-fig\{[^}]*top:8%;/.test(ui1), ui1.includes(".ch-fig i{position:absolute;inset:0;display:block;background:no-repeat 50% 100%/contain;opacity:var(--slot-fig)}"), ui1.includes(".ch-fig b{display:none}"),
    /mask-image:url\(\/figures\//.test(ccss), ui1.includes(".ch-fig.mir{transform:scaleX(-1)}"),
    FIGURE_NUMBERS, FIGURE_NUMBERS.filter((f) => !ui1.includes(`.ch-fig.f${String(f).padStart(2, "0")} i{background-image:url(/figures/mannequin/${String(f).padStart(2, "0")}.webp)}`)),
    files.filter((f) => f.endsWith(".webp")), readdirSync("public/figures"),
    ["face-360-example.jpg", "face-360-example.mp4", "full-body-360-example.jpg", "full-body-360-example.mp4", "SOURCE.txt"].filter((f) => !files.includes(f)),
  ], [true, true, true, false, true, [1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18], [], FIGURE_NUMBERS.map((f) => `${String(f).padStart(2, "0")}.webp`), ["mannequin"], []]);
  const pairs = [...ui1.matchAll(/(-webkit-)?backdrop-filter:[^;}]+[;}]\s*(-webkit-)?backdrop-filter/g)].map((m) => (m[1] ? "webkit-first" : "plain-first"));
  check("(o) UI1 characters.css: the sizes (head 87 × 116, bust 187 × 250, half 150 × 250, full 92 × 250) as slotsModel says; every backdrop pair -webkit- first; no token of its own; the block draws none of today's References classes", [
    Object.entries(SLOT_SIZE_PX).filter(([s, [w, ht]]) => !ui1.includes(`.ch-slot.sz-${s}{width:${w}px;height:${ht}px}`)), pairs.length > 0 && pairs.every((p) => p === "webkit-first"),
    /(^|[{;\s])--[a-z0-9-]+\s*:/m.test(ccss), /\.ch-(ref|group|xgroup|addref|rmore)\b/.test(ui1.replace(/\/\*[\s\S]*?\*\//g, "")),
  ], [[], true, false, false]);
  check("(o) UI1 the states (CHANGES §2, no \"held\"): empty hover --m-glass-2 + the dashed --m-faint outline; the add mark's dashed outline; focus = the 2 px ink ring; a file over it (solid 1.5 ink, the add filled); uploading (50 %, the 2 px bar on --m-sel, no add / Options); failed (1.5 red, the add and the number red); its menu open (Options solid)", [
    ui1.includes(".ch-sheet .ch-slot.empty:hover{background:var(--m-glass-2)}") && ui1.includes(".ch-slot.empty:hover::after{opacity:1}") && /\.ch-slot::after\{[^}]*border:1px dashed var\(--m-faint\)/.test(ui1),
    /\.ch-slot \.add\{[^}]*width:24px;height:24px;[^}]*border-radius:5px;outline:1px dashed var\(--m-edge-2\)/.test(ui1), ui1.includes(".ch-slot .hit:focus-visible{outline:none;box-shadow:inset 0 0 0 2px var(--m-ink)}"),
    ui1.includes(".ch-slot.is-over::after{opacity:1;border:1.5px solid var(--m-ink)}") && ui1.includes(".ch-slot.is-over .add{outline:0;background:var(--m-btn);color:var(--m-on-btn)}"),
    ui1.includes(".ch-slot .pic.up{opacity:.5}") && /\.ch-slot \.bar\{[^}]*height:2px;background:var\(--m-sel\)\}/.test(ui1) && ui1.includes(".ch-slot.is-up .add,.ch-slot.is-up .opt{display:none}"),
    ui1.includes(".ch-slot.is-fail::after{opacity:1;border:1.5px solid var(--m-red)}") && ui1.includes(".ch-dno.fail{color:var(--m-red)}"),
    ui1.includes(".ch-slot.is-menu .opt{opacity:1;background:var(--m-btn);color:var(--m-on-btn);box-shadow:none}"), /is-held/.test(ui1),
    /\.ch-slot \.pic\{[^}]*top:8%;[^}]*height:92%;object-fit:contain;object-position:50% 100%/.test(ui1),
  ], [true, true, true, true, true, true, true, false, true]);
  // INT1 REPIN (2026-11-11): Fable's glue of the 2026-11-11 walk put a phone @media at the file's end (after the UI2 block: her turn
  // and the sheet one column that never wraps), so the file's last @media is no longer UI1's — the UI1 block is cut at the UI2 head
  // first (was ui1.slice(ui1.lastIndexOf(…)) over the rest of the file). The two checks that read `phone` are unchanged.
  const ui1Only = ui1.slice(0, ui1.indexOf("/* ── UI2 (2026-11-11"));
  const phone = ui1Only.slice(ui1Only.lastIndexOf("@media (max-width:700px){"));
  // TP1 REPIN (2026-11-13): the phone's templates 3 to a row (was 2) — the three in one row
  // VID4 REPIN (2026-12-13): the turn stage's rules are gone (none left in the file); its size lives on in the video panels
  check("(o) UI1 TP1 VID4 REPIN no turn stage left (was: 300 × ≥ 472, the dashed ring, the 7 px dot, Play 36, --floor) and the phone (§11: no add / Options, the stage's rule gone (was full width × 380), the sheet's padding 14, the switch a full row, templates 3 to a row (was 2); the grids 5 / 4, 6 apart, 12 between rows)", [
    /\.ch-stage[ .{:]/.test(ccss.replace(/\/\*[\s\S]*?\*\//g, "")), /\.ch-stage \.ring\{/.test(ui1), /\.ch-stage \.dot\{/.test(ui1), /\.ch-stage \.play\{/.test(ui1), ui1.includes("radial-gradient(closest-side,var(--floor),transparent)"),
    phone.includes(".ch-slot .add,.ch-slot .opt{display:none}"), phone.includes(".ch-stage{"), phone.includes(".ch-sheet{padding:14px;gap:12px}"), phone.includes(".ch-viewseg{align-self:stretch;margin:0 16px}"),
    phone.includes(".ch-tgrid{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 8px}"), ui1.includes(".ch-sgrid{display:grid;gap:12px 6px}") && ui1.includes(".ch-sgrid.c5{grid-template-columns:repeat(5,minmax(0,1fr))}") && ui1.includes(".ch-sgrid.c4{grid-template-columns:repeat(4,minmax(0,1fr))}"),
  ], [false, false, false, false, false, true, false, true, true, true, true]);
  // the review (2026-11-11): the 390 edges must not lean on today's .ch-refs (its 16 0 18 and its head's 0 16) — a section
  // written `ch-sec ch-slots` alone keeps the full bleed and the 16 px edges
  check("(o) UI1 the phone section stands on its own: .ch-sec.ch-slots 16 0 18 (full bleed), its head 0 16, the switch and the sheet's wrapper 16 from the sides; no rule of the block keys on .ch-refs", [
    phone.includes(".ch-sec.ch-slots{padding:16px 0 18px;gap:14px}"), /\.ch-sec\.ch-slots \.ch-sech\{[^}]*padding:0 16px\}/.test(phone),
    phone.includes(".ch-viewseg{align-self:stretch;margin:0 16px}"), /\.ch-sheetwrap\{[^}]*padding:0 16px\}/.test(phone),
    /\.ch-refs\b/.test(ui1.replace(/\/\*[\s\S]*?\*\//g, "")),
  ], [true, true, true, true, false]);
}

// (p) UI2 NEW (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md; the handoff's CHANGES §1–§6, §11) — the
//     References sheet drawn: the 18 slots in their rows (1440: heads · floor; 390: 5 · 5 · 4 · 4) with their titles, buttons'
//     labels, figures, numbers and marks; the states (a file over it, uploading, being replaced, failed, its menu open); the slot
//     menu; an extra's menu with Put in a slot; the section's drop card; the Templates place; Extras going up; her turn's stage
//     with and without a turn; the wiring (the page's placing, the bar's percent, the red's clearing, the moves) and the toast's
//     onDismiss. The fixture is (f)'s: Ember halfway, two extras, today's ★ face with no slot.
{
  const cut = (x: string, a: string, b: string) => {
    const i = x.indexOf(a);
    if (i < 0) return "";
    const j = x.indexOf(b, i + a.length);
    return j < 0 ? x.slice(i) : x.slice(i, j);
  };
  const isaSa = slotAssets(isa);
  const DESK = [3, 4, 1, 5, 2, 16, 17, 14, 18, 15, 6, 7, 10, 8, 9, 11, 12, 13];
  const nn = (n: number) => String(n).padStart(2, "0");
  const sheetOf = (x: string) => cut(x, 'data-sheet=""', 'data-role="extra"');
  const posOf = (x: string) => [...sheetOf(x).matchAll(/<div class="ch-spos" data-slot="(\d\d)">/g)].map((m) => Number(m[1]));
  const tilesOf = (x: string) => [...sheetOf(x).matchAll(/<div class="(ch-slot [^"]*)" title="([^"]*)"/g)].map((m) => [m[1], m[2]]);
  const hitsOf = (x: string) => [...sheetOf(x).matchAll(/<button type="button" class="hit" aria-label="([^"]*)"/g)].map((m) => m[1]);
  const sd = sheetOf(rd);
  check("(p) UI2 the sheet at 1440: the 18 in the drawn order — the heads row (03 04 01 05 02 · 16 17 14 18 15), the floor row (06 07 · 10 08 09 11 · 12 13; its floor line) in five families; each tile's title \"{nn} · {name}\", its sizes, empty / filled", [
    posOf(rd), count(sd, '<div class="ch-srow">'), count(sd, '<div class="ch-srow floor">'), count(sd, '<div class="ch-sfam">'),
    JSON.stringify(tilesOf(rd)) === JSON.stringify(DESK.map((n) => [slotTile(n, isaSa.bySlot[n] ?? null).cls, slotTitle(n)])), tilesOf(rd).slice(0, 3), tilesOf(rd).slice(10, 12),
  ], [DESK, 1, 1, 5, true, [["ch-slot sz-head", "03 · Right profile"], ["ch-slot sz-head empty", "04 · Face from above"], ["ch-slot sz-head", "01 · Face front"]], [["ch-slot sz-bust", "06 · Bust-up"], ["ch-slot sz-half empty", "07 · Half body"]]]);
  check("(p) UI2 every slot is a button: \"Open {nn} {name}\" filled, \"Add {nn} {name}\" empty; the 9 filled draw her no-background copy (a 400 thumb) whole, the 9 empty her figure (MQ1 REPIN: the mannequin — 03 / 09 mirrored, 14 the face-front one, 15–18 their own head turn) and the add mark; today's ★ face (no slot) nowhere on the page", [
    hitsOf(rd), [...sd.matchAll(/<img class="pic" alt="" src="([^"]*)"/g)].map((m) => m[1]),
    [...sd.matchAll(/<span class="(ch-fig[^"]*)" aria-hidden="true"><i><\/i><b><\/b><\/span>/g)].map((m) => m[1]), count(sd, '<span class="add" aria-hidden="true">'), count(rd, isaOld.url), count(rd, isaOld.id),
  ], [
    DESK.map((n) => (isaSa.bySlot[n] ? SLOT_COPY.openAria(n) : SLOT_COPY.addAria(n))), DESK.filter((n) => HALF9.includes(n)).map((n) => thumbUrl(NBF(n), 400)),
    ["ch-fig f04", "ch-fig f05", "ch-fig f17", "ch-fig f18", "ch-fig f15", "ch-fig f07", "ch-fig f10", "ch-fig f12", "ch-fig f13"], 9, 0, 0,
  ]);
  const dnos = [...sd.matchAll(/<span class="ch-dno" aria-hidden="true">(\d\d)(?:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="([^"]*)"><\/path><\/svg>)?<\/span>/g)];
  check("(p) UI2 the numbers under the tiles — the only words on the sheet — and 14–18's marks after theirs (smile · ← · → · ↓ · ↗); no name drawn", [
    dnos.map((m) => m[1]), dnos.filter((m) => m[2]).map((m) => [m[1], m[2]]), SLOTS.some((s) => sd.includes(`>${s.name}<`)),
  ], [DESK.map(nn), [16, 17, 14, 18, 15].map((n) => [nn(n), slotMarkPath(n)]), false]);
  const noCopy = { ...isa, assets: { ...isa.assets, face: isa.assets.face.map((a) => (slotOfAsset(a) === 1 ? ({ ...a, nobg_url: null } as CharacterAsset) : a)) } };
  check("(p) UI2 a slot with no copy yet shows the original, contained (DECISIONS 5); a man's empty slots have no figure — the tile, the add mark and the number (DECISIONS 12)", [
    count(sheetOf(refs(false, { c: noCopy })), `<img class="pic" alt="" src="${thumbUrl(isaRows[0].url, 400)}"`),
    count(sheetOf(refs(false, { c: { ...isa, gender: "man" } })), "ch-fig"), count(sheetOf(refs(false, { c: { ...isa, gender: "man" } })), '<span class="add" aria-hidden="true">'),
  ], [1, 0, 9]);
  const sp = sheetOf(rp);
  check("(p) UI2 the phone (§11): the head (the title over the count, Upload at the right), the switch a full-width row UNDER it, (VID4 REPIN: no turn stage — her videos' panels over the sheet; VE1 REPIN: here two empty ones, no video); the sheet as 5 · 5 · 4 · 4 (03 04 01 05 02 / 16 17 14 18 15 / 10 08 09 11 / 06 07 12 13); no add mark, no Options; the slots still buttons", [
    /<span class="sp"><\/span><button type="button" class="ch-upload"[\s\S]*?Upload<\/button><\/div><div class="ch-viewseg" role="radiogroup" aria-label="Show">/.test(rp),
    /<span class="sp"><\/span><div class="ch-viewseg" role="radiogroup" aria-label="Show">[\s\S]*?<\/div><button type="button" class="ch-upload"/.test(rd),
    rp.indexOf('class="ch-stage') < 0 && (rp.match(/<figure class="ch-vpanel empty"/g) ?? []).length === 2 && count(rp, "<video") === count(rp, "-360-example.mp4"), [...sp.matchAll(/<div class="ch-sgrid (c\d)">/g)].map((m) => m[1]), posOf(rp), SLOT_ROWS_PHONE.flat(),
    count(sp, 'class="add"'), count(sp, 'class="opt"'), count(sp, "ch-srow"), hitsOf(rp).length,
  ], [true, true, true, ["c5", "c5", "c4", "c4"], SLOT_ROWS_PHONE.flat(), [3, 4, 1, 5, 2, 16, 17, 14, 18, 15, 10, 8, 9, 11, 6, 7, 12, 13], 0, 0, 0, 18]);

  // the states (CHANGES §2 — "held" is not built: DECISIONS 2)
  const posHtml = (x: string, n: number) => cut(x, `<div class="ch-spos" data-slot="${nn(n)}">`, '<div class="ch-spos"');
  const up4 = refs(false, { pending: [{ uid: 1, slot: 4, preview: "blob:4", name: "04.png", pct: 64 }] });
  const rep2 = refs(false, { pending: [{ uid: 2, slot: 2, preview: "blob:2", name: "IMG_1.jpg", pct: 46 }] });
  const fail5 = refs(false, { failed: new Set([5]) });
  check("(p) UI2 a file over an empty slot: is-over (the solid ink outline, the add mark filled — CSS); uploading: the new picture at 50 % with the 2 px bar at its percent, \" · uploading\" in the title, no figure, no add, the button off (aria-disabled)", [
    count(refs(false, { over: 4 }), '<div class="ch-slot sz-head empty is-over" title="04 · Face from above">'),
    posHtml(up4, 4), count(up4, 'aria-disabled="true"'),
  ], [1,
    '<div class="ch-spos" data-slot="04"><div class="ch-slot sz-head empty is-up" title="04 · Face from above · uploading"><button type="button" class="hit" aria-label="Add 04 Face from above" aria-disabled="true"></button><img class="pic up" alt="" src="blob:4"/><span class="bar" aria-hidden="true"><i style="width:64%"></i></span></div><span class="ch-dno" aria-hidden="true">04</span></div>',
    1]);
  check("(p) UI2 being replaced (02, filled): the new picture at 50 % with the bar, her old one not drawn meanwhile (it leaves when the new one is in), no Options; a file over a filled slot is-over too", [
    /<div class="ch-slot sz-head is-up" title="02 · Left profile · uploading"><button type="button" class="hit" aria-label="Open 02 Left profile" aria-disabled="true"><\/button><img class="pic up" alt="" src="blob:2"\/><span class="bar" aria-hidden="true"><i style="width:46%"><\/i><\/span><\/div>/.test(rep2),
    count(posHtml(rep2, 2), thumbUrl(NBF(2), 400)), count(posHtml(rep2, 2), 'class="opt"'), count(refs(false, { over: 2 }), '<div class="ch-slot sz-head is-over" title="02 · Left profile">'),
  ], [true, 0, 0, 1]);
  check("(p) UI2 failed (05): the figure again, the red outline (is-fail), the add mark, the number red, \" · upload failed\" in the title; a new upload at the slot shows its bar, not the red", [
    posHtml(fail5, 5),
    count(refs(false, { failed: new Set([5]), pending: [{ uid: 3, slot: 5, preview: "blob:5", name: "05.png", pct: 0 }] }), "is-fail"),
  ], ['<div class="ch-spos" data-slot="05"><div class="ch-slot sz-head empty is-fail" title="05 · Face from below · upload failed"><button type="button" class="hit" aria-label="Add 05 Face from below"></button><span class="ch-fig f05" aria-hidden="true"><i></i><b></b></span><span class="add" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14 M5 12h14"></path></svg></span></div><span class="ch-dno fail" aria-hidden="true">05</span></div>', 0]);

  // the slot menu (CHANGES §4)
  const m2 = refs(false, { menu: isaRows[1].id });
  check("(p) UI2 the slot menu (02's actions open): the tile is-menu, its Options solid and expanded; Replace · Move to Extras · Download original · — · Remove picture (red), on .ch-tmenu.is-slot + .hl-pop, under the tile in its place; no Make it the main one, no Use it for, no Name; never on the phone", [
    count(m2, '<div class="ch-slot sz-head is-menu" title="02 · Left profile">'), count(m2, 'aria-label="Options for 02 Left profile" aria-haspopup="menu" aria-expanded="true"'),
    cut(m2, '<div class="ch-tmenu', "</div></div>") + "</div>",
    posHtml(m2, 2).includes("data-slot-menu"), [">Make it the main one<", ">Use it for<", 'aria-label="Name"'].map((s) => count(m2, s)), count(refs(true, { menu: isaRows[1].id }), "data-slot-menu"),
  ], [1, 1,
    '<div class="ch-tmenu is-slot hl-pop" role="menu" aria-label="Options for 02 Left profile" data-slot-menu=""><button type="button" role="menuitem" class="row"><span class="n">Replace</span></button><button type="button" role="menuitem" class="row"><span class="n">Move to Extras</span></button><button type="button" role="menuitem" class="row"><span class="n">Download original</span></button><span class="sep" role="separator"></span><button type="button" role="menuitem" class="row bad"><span class="n">Remove picture</span></button></div>',
    true, [0, 0, 0], 0]);

  // an extra's menu: Put in a slot (CHANGES §3)
  const mx = refs(false, { menu: isaX2.id });
  const xm = cut(mx, '<div class="ch-tmenu is-extra', '<span class="tag">');
  const grid = putInSlotGrid(isaSa, "Left profile 2");
  check("(p) UI2 an extra's menu: Put in a slot first — the 6 × 3 grid of 01–18 (filled on --m-sel: \"… · swaps with the picture there\"; empty dashed; 02 — her label's slot — in ink), each \"Put in {nn} {name}\"; then Use it for (the tick on Qwen 2.1), then Remove picture; 236 wide (.is-extra); the tile is-menu", [
    /^<div class="ch-tmenu is-extra hl-pop" role="menu" aria-label="Options for Left profile 2" data-extra-menu=""><span class="sec">Put in a slot<\/span><div class="pick">/.test(xm),
    JSON.stringify([...xm.matchAll(/<button type="button" role="menuitem" class="(pn[^"]*)" title="([^"]*)" aria-label="([^"]*)">(\d\d)<\/button>/g)].map((m) => [m[1], m[2], m[3], m[4]])) === JSON.stringify(grid.map((p) => [p.cls, p.title, p.aria, p.nn])),
    grid.filter((p) => p.match).map((p) => p.nn), grid.filter((p) => !p.filled).map((p) => p.nn), grid[0].title, grid[3].title,
    [...xm.matchAll(/<button type="button" role="menuitemradio" aria-checked="(true|false)" class="row"><span class="n">([^<]+)<\/span>/g)].map((m) => `${m[1] === "true" ? "✓" : ""}${m[2]}`),
    xm.indexOf(">Use it for<") > xm.indexOf('<div class="pick">') && xm.indexOf(">Remove picture<") > xm.indexOf(">Use it for<"), count(xm, 'role="separator"'),
    count(mx, '<div class="ch-slot is-menu" title="Left profile 2">'), count(refs(true, { menu: isaX2.id }), "data-extra-menu"),
  ], [true, true, ["02"], ["04", "05", "07", "10", "12", "13", "15", "17", "18"], "01 · Face front · swaps with the picture there", "04 · Face from above", ["Every model", "✓For Qwen 2.1"], true, 2, 1, 0]);
  const xt = cut(rd, `<div class="ch-xref" data-asset="${isaX1.id}">`, `<div class="ch-xref" data-asset="${isaX2.id}">`);
  check("(p) UI2 an extra's tile: the picture whole on the tile floor (.pic in a .ch-slot, the 400 thumb), its button \"Open {label}\", Options \"Options for {label}\" (1440), the label in place, its tag — as built", [
    xt.startsWith(`<div class="ch-xref" data-asset="${isaX1.id}"><div class="ch-slot" title="Hands at thighs"><button type="button" class="hit" aria-label="Open Hands at thighs" data-ref-open=""></button><img class="pic" alt="" src="${thumbUrl(isaX1.url, 400)}" draggable="false"/><button type="button" class="opt" title="Options" aria-label="Options for Hands at thighs"`),
    count(xt, 'value="Hands at thighs"'), count(xt, '<span class="tag">Every model</span>'),
  ], [true, 1, 1]);

  // files over References (CHANGES §5) · Templates · Extras going up
  const dropping = refs(false, { dropping: true });
  check("(p) UI2 files over References: the dashed outline and the card (.dm on .hl-pop) — \"Drop to add\" / \"01.png goes to 01. A file with no number goes to Extras.\"; none at rest; none on the phone (no file dragging)", [
    count(dropping, '<div class="ch-dropov" aria-hidden="true" data-drop=""><div class="dm hl-pop"><span class="t">Drop to add</span><span class="d">01.png goes to 01. A file with no number goes to Extras.</span></div></div>'),
    count(rd, "ch-dropov"), count(refs(true, { dropping: true }), "ch-dropov"),
  ], [1, 0, 0]);
  const tpl = refs(false, { view: "templates" });
  // TS1 REPIN: under Templates the group is "Her sheets" (data-role sheet), no longer Extras
  check("(p) UI2 Templates (the switch on it): the sheet's place empty and nothing else until the next slice's view lands (templatesView — drawn in its place); Her sheets (TS1) stays (VID4 REPIN: no turn stage — her videos' panels stay beside it; VE1 REPIN: here two empty ones); the switch says so", [
    count(tpl, 'data-sheet=""'), count(tpl, '<div class="ch-sheet" data-templates=""></div>'), count(tpl, 'aria-checked="true" data-view="templates"'), count(tpl, "ch-stage") + count(tpl, '<figure class="ch-vpanel"') + count(tpl, 'data-video="'), count(tpl, 'data-role="sheet"'),
    count(refs(false, { view: "templates", templatesView: h("div", { className: "tplv" }) }), '<div class="tplv"></div>'), count(refs(false, { view: "templates", templatesView: h("div", { className: "tplv" }) }), "data-templates"),
  ], [0, 1, 1, 0, 1, 1, 0]);
  const xup = refs(false, { pending: [{ uid: 9, slot: null, label: "Face front 2", preview: "blob:9", name: "01.png", pct: 30 }] });
  check("(p) UI2 a picture going up to Extras (\"01.png\" — 01 was filled — as \"Face front 2\"): a new tile after hers with the picture at 50 %, the bar, its label as text", [
    /<div class="ch-xref" data-pending="9"><div class="ch-slot is-up" title="Face front 2"><img class="pic up" alt="" src="blob:9"\/><span class="bar" aria-hidden="true"><i style="width:30%"><\/i><\/span><\/div><span class="ch-xlbl t">Face front 2<\/span>/.test(xup),
    xup.indexOf('data-pending="9"') > xup.indexOf(`data-asset="${isaX2.id}"`) && xup.indexOf('data-pending="9"') < xup.indexOf('data-add="extra"'),
  ], [true, true]);

  // VID4 (2026-12-13, Adam): the image turn — with one (her frames, the ring, Play) or without (the figure and the five chips) —
  // is gone from the page (TurnStage.tsx removed); her videos' panels stand in its place (VE1: none → the two empty panels)
  const TURN = { base: "https://storage.realstagram.ai/characters/u/e1/turn/r1/", frames: 60, width: 390, height: 1244 };
  const withTurnRd = refs(false, { c: { ...isa, turn: TURN } as CharacterWithAssets });
  check("(p) VID4 no turn stage, with a turn or without: no .ch-stage, no frames, no Play, no five chips; with a turn and no videos: (VE1 REPIN, was no left panel) the two empty panels then the sheet; TurnStage.tsx is gone", [
    count(rd, "ch-stage"), count(withTurnRd, "ch-stage"), count(withTurnRd, "data-turn"), count(withTurnRd, ".webp"), count(withTurnRd, "Play her turn"), count(rd, "Her turn"),
    cut(withTurnRd, '<div class="ch-sheetwrap">', '<div class="ch-sheet"').match(/<figure class="ch-vpanel[^"]*"/g), readdirSync("src/components/characters").includes("TurnStage.tsx"),
  ], [0, 0, 0, 0, 0, 0, ['<figure class="ch-vpanel empty"', '<figure class="ch-vpanel empty"'], false]);

  // the wiring (sources)
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  const refSrc = readFileSync("src/components/characters/References.tsx", "utf8");
  const fb = readFileSync("src/components/ui/feedback.tsx", "utf8");
  // INT1 REPAIR REPIN (2026-11-11 — the INT1 review's finding 2): a slot's upload names the picture it replaces (`replace: it.replace`
  // — the id the person saw on the tile; was `replace: true`, which the server read as whoever held the slot then), and an answer
  // that landed in Extras (the slot changed in between) is said in a toast; the Extras add unchanged
  // CA1 REPIN (12-13): a candid photo's file → addCandidPhoto, between the slot's and the extra's
  check("(p) UI2 the page places by name (placeFiles over her filled slots + the slots going up, her extras' labels + the labels going up), one file on a tile → that tile; the toast says where they went; a slot's upload → addSlotAsset (INT1 REPAIR REPIN: replace = the picture seen on the tile, a landing in Extras said), an Extras one → its label", [
    /const \{ places, toast: said \} = placeFiles\(\s*pics\.map\(\(f\) => f\.name\),\s*filled,\s*labels,\s*tile !== undefined \? \{ tile \} : \{\},\s*\);/.test(page),
    /const filled = \[\.\.\.filledSlots\(sa\), \.\.\.going\.flatMap\(\(p\) => \(p\.slot !== null \? \[p\.slot\] : \[\]\)\)\];/.test(page),
    /if \(said\) toast\(\{ kind: "ok", title: said\.title, \.\.\.\(said\.detail \? \{ detail: said\.detail \} : \{\}\) \}\);/.test(page),
    /if \("slot" in it\) \{\s*const out = await addSlotAsset\(\{ \.\.\.pic, slot: it\.slot, \.\.\.\(it\.replace \? \{ replace: it\.replace \} : \{\}\) \}\);\s*(?:\/\/[^\n]*\n\s*)*if \(out\.placed === "extras"\) toast\(\{ kind: "ok", title: SLOT_COPY\.placed\(0, 1\), detail: SLOT_COPY\.changedInBetween\(it\.slot, it\.file\.name, out\.asset\.label \?\? ""\) \}\);\s*\} else if \("candid" in it\) await addCandidPhoto\(pic\);\s*else await addCharacterAsset\(\{ \.\.\.pic, role: EXTRA_ROLE, label: it\.label \}\);/.test(page),
    page.includes("async function addFiles(files: File[], tile?: number, seen?: string | null)") && page.includes("replace: p.replace ? (seen ?? null) : null") &&
      page.includes("onAddFiles={(files, tile, seen) => void addFiles(files, tile, seen)}"),
    SLOT_COPY.changedInBetween(5, "IMG_7.jpg", "Face from below 3"),
  ], [true, true, true, true, true, "05 changed in between, so IMG_7.jpg went to Extras as Face from below 3."]);
  // INT1 REPIN (2026-11-11 — BRIEF-INT1-integration.md §2 "one re-read per upload batch"): the record no longer starts a read of
  // its own (was `set({ pct: 100, done: true }); void reload(true);`) — the batch's one read follows the last picture; the record
  // notes the read number it came after (recordedAt) and dropDone(my) drops only the bars recorded before that read began (was
  // dropDone() — every done bar, which a newer per-picture read used to guard). The rest of the check unchanged.
  check("(p) UI2 the bar is real: the upload's own progress fills 0–70 % (uploadFile's onProgress), the record 100 % (INT1 REPIN: then ONE read for the batch — none per picture); the tile leaves its bar only when a read that began after its record lands (dropDone(my) after setAll); a failed upload turns its slot red — cleared by the next try at it or by its toast's onDismiss (its own red only)", [
    page.includes("const UPLOAD_PCT = 70;"), page.includes('onProgress: (f) => set({ pct: Math.round(f * UPLOAD_PCT) })'),
    /recordedAt\.current\.set\(it\.uid, seq\.current\);\s*set\(\{ pct: 100, done: true \}\);\s*\} catch/.test(page) && !/void reload\(true\);/.test(page.slice(page.indexOf("async function uploadMany"), page.indexOf("function addLabelled"))) &&
      /\}\);\s*\/\/ the batch's one read[^\n]*\n\s*await reload\(true\);/.test(page) &&
      page.includes("const gone = pendingRef.current.filter((x) => x.done && (recordedAt.current.get(x.uid) ?? Infinity) < read);"),
    /setAll\(list\);\s*setLoad\(list\.some\(\(x\) => x\.id === cid\) \? "ok" : "notfound"\);\s*\/\/[^\n]*\n\s*dropDone\(my\);/.test(page),
    page.includes("if (n !== null) setFailed((f) => new Map(f).set(n, it.uid));") && page.includes("onDismiss: () => setFailed((f) => (f.get(n) === it.uid ? withoutSlots(f, [n]) : f))"),
    /\/\/ the next try at a slot clears its red\s*setFailed\(\(f\) => withoutSlots\(f, items\.flatMap/.test(page),
    // UI2 REPAIR (2026-11-11, after review — extended, nothing repinned): a progress event that does not move the rounded percent
    // renders nothing (the patch hands the list back; setPending skips the same list) — at most 70 renders for a file
    page.includes("if (!x || (Object.keys(patch) as (keyof PendingUpload)[]).every((k) => x[k] === patch[k])) return p;"),
    /const was = pendingRef\.current;\s*const now = next\(was\);\s*if \(now === was\) return;\s*pendingRef\.current = now;\s*setPendingState\(now\);/.test(page),
  ], [true, true, true, true, true, true, true, true]);
  // UI2 REPAIR REPIN (2026-11-11, after review): onPutInSlot became a block — it returns first when a picture is going up to slot n
  // (was the one-line `(a, n) => void changeAsset(…)`); the call itself is unchanged
  // INT1 REPIN (2026-11-11 — the UI2 review's stale red and its repair's mirror race): before the write the block clears the slot's
  // red and marks the slot `moving` (its picture held until the read lands); the same changeAsset call, then the slot let go
  // (was the guard, then `void changeAsset(…);` alone)
  // INT1 REPAIR REPIN (2026-11-11 — the INT1 review's finding 1 (b) (c)): the Put returns at a slot already moving too, and the slot
  // is let go only when a read that began after the PATCH lands (the PATCH notes the read number — movedAt; reload's letGo(my), as
  // the bars' dropDone(my)) — was `.finally(() => setMoving(… delete n …))`, which let go while a second Put was in flight or when
  // the read had been superseded; a PATCH that did not land lets go at once, a superseded read gets one more read
  check("(p) UI2 the moves and the remove: Move to Extras = setAssetSlot(id, null), Put in a slot / swap = setAssetSlot(id, n), then a read (changeAsset) — never at a slot a picture is going up to or (INT1 REPAIR REPIN) one already moving; INT1: the slot's red cleared, the slot held (moving) until a read that began after the PATCH lands; a slot's remove dialog \"Remove {nn} · {name}?\" / \"It leaves her slot…\"; no ★ write, no onMakeMain anywhere", [
    page.includes('onMoveToExtras={(a) => void changeAsset(a, () => setAssetSlot(a.id, null), "The picture could not be moved")}'),
    /onPutInSlot=\{\(a, n\) => \{\s*(?:\/\/[^\n]*\n\s*)*if \(moving\.has\(n\) \|\| pendingRef\.current\.some\(\(p\) => p\.slot === n\)\) return;\s*(?:\/\/[^\n]*\n\s*)*setFailed\(\(f\) => withoutSlots\(f, \[n\]\)\);\s*setMoving\(\(m\) => new Set\(m\)\.add\(n\)\);\s*const put = async \(\) => \{\s*await setAssetSlot\(a\.id, n\);\s*movedAt\.current\.set\(n, seq\.current\);[^\n]*\n\s*\};\s*void changeAsset\(a, put, "The picture could not be moved"\)\.finally\(\(\) => \{\s*(?:\/\/[^\n]*\n\s*)*if \(movedAt\.current\.has\(n\)\) void reload\(true\);\s*else setMoving\(\(m\) => \(m\.has\(n\) \? new Set\(\[\.\.\.m\]\.filter\(\(x\) => x !== n\)\) : m\)\);\s*\}\);\s*\}\}/.test(page) &&
      page.includes("moving={moving}"),
    page.includes("const gone = [...movedAt.current].flatMap(([n, at]) => (at < read ? [n] : []));") &&
      /dropDone\(my\);\s*(?:\/\/[^\n]*\n\s*)*letGo\(my\);\s*\} catch \(e\) \{\s*if \(my !== seq\.current\) return;\s*(?:\/\/[^\n]*\n\s*)*letGo\(my\);/.test(page) && page.includes("[cid, dropDone, letGo],"),
    /title: n !== null \? SLOT_COPY\.removeTitle\(n\) : /.test(page) && /body: n !== null \? SLOT_COPY\.removeBody : /.test(page), /setDefaultAsset|onMakeMain|makeMain/.test(page + refSrc),
  ], [true, true, true, true, false]);
  // INT1 REPAIR REPIN (2026-11-11 — the INT1 review's findings 1 (a) and 2): the tile's drop and the picker hand on the picture seen
  // (`onAddFiles(files, n, seen)`, `onAddFiles([file], p.n, p.seen)`; were `(files, n)`, `([file], n)`), and a tile an extra is
  // moving into takes no file either (`up || held`; was `up`)
  // CA1 REPIN (12-13): Upload and the section's drop go through sectionFiles — by their names, or to her candid photos when
  // Candid photos is shown
  check("(p) UI2 References' files: one file over / dropped on a tile → that tile (several go on to the section, by their names); a slot's picker and Replace → onAddFiles([file], n, seen); Upload and the section's drop → by their names; the phone drags nothing; an uploading tile — or (INT1 REPAIR REPIN) one an extra is moving into — takes no file", [
    /if \(!fileDrag\(e\) \|\| fileCount\(e\) > 1\) return;/.test(refSrc), /if \(files\.length !== 1\) return; \/\/ several follow their names/.test(refSrc), /onAddFiles\(files, n, seen\);/.test(refSrc),
    /if \(file && p\) onAddFiles\(\[file\], p\.n, p\.seen\);/.test(refSrc), (refSrc.match(/if \(files\.length\) sectionFiles\(files\);/g) ?? []).length, refSrc.includes("const sectionFiles = (files: File[]) => (onCandids && candids ? candids.onFiles(files) : onAddFiles(files));"), /const sectionDrop: Partial<DropHandlers> = phone\s*\?\s*\{\}/.test(refSrc), refSrc.includes("drop={phone || up || held ? null : tileDrop(n, asset?.id ?? null)}"),
    // the lightbox is portalled from inside the section and React bubbles portal events: a file dropped on it is no drop on References
    (refSrc.match(/if \(!fileDrag\(e\) \|\| !inside\(e\)\) return;/g) ?? []).length, refSrc.includes("const inside = (e: DragEvent) => (e.currentTarget as Node).contains(e.target as Node | null);"),
  ], [true, true, true, true, 2, true, true, true, 2, true]);
  const ccss = readFileSync("src/components/characters/characters.css", "utf8");
  // INT1 REPIN (2026-11-11): the UI2 block's own rules end where Fable's glue of the walk begins — a phone @media after them (her turn
  // and the sheet one column that never wraps; a wrapping column let the sheet shrink under its rows and the body rows ran over
  // Extras); was "no @media after the UI2 head" and "the UI2 head after the file's last @media". The rules pinned are unchanged; the
  // glue is pinned beside them.
  const glueAt = ccss.indexOf("/* the phone (Fable's glue, 2026-11-11 walk)");
  const ui2 = ccss.slice(ccss.indexOf("/* ── UI2 (2026-11-11"), glueAt < 0 ? undefined : glueAt);
  // REPIN (12-12): K2 11414bb6 (12-06) put its section after the glue, so "the glue ends the file" no longer held: the glue
  // ends at the next section's head, and nothing after it touches the sheet's wrap (the glue still has the last word)
  const glueEnd = glueAt < 0 ? -1 : ccss.indexOf("/* ── ", glueAt);
  const glue = glueAt < 0 ? "" : ccss.slice(glueAt, glueEnd < 0 ? undefined : glueEnd);
  const afterGlue = glueEnd < 0 ? "" : ccss.slice(glueEnd);
  check("(p) UI2 its CSS (after UI1's block, no @media of its own — INT1 REPIN: then Fable's phone glue): a menu near the screen's right edge opens to the left (.end), an extra's menu 236; below 1440 the sheet goes under her turn and its families wrap; her turn's drag takes the sideways moves only (pan-y: a finger still scrolls the phone's page); at 390 her turn and the sheet never wrap (the glue)", [
    ui2.length > 0, [".ch-tmenu.end{left:auto;right:0}", ".ch-tmenu.is-extra{width:236px}", ".ch-sheetwrap{flex-wrap:wrap}", ".ch-srow{flex-wrap:wrap}", ".ch-stage .hit.drag{touch-action:pan-y}"].map((r) => ui2.includes(r)),
    ui2.includes("@media"), ccss.indexOf("/* ── UI2 (2026-11-11") > ccss.lastIndexOf("@media (max-width:700px){", glueAt < 0 ? undefined : glueAt),
    /@media \(max-width:700px\)\{\s*\.ch-sheetwrap\{flex-wrap:nowrap\}\s*\.ch-sheet\{flex:0 0 auto\}\s*\}\s*$/.test(glue),
    /\.ch-sheetwrap[{ ,.:]|\.ch-sheet[{ ,:]/.test(afterGlue),
  // VID4 REPIN: the stage's pan-y rule went with the stage (the fifth: true → false)
  ], [true, [true, true, true, true, false], false, true, true, false]);
  // UI2 REPAIR NEW (2026-11-11, after review): an extra's Put in a slot knows the pictures going up. A swap into a slot being replaced
  // put the extra where the Replace landed (the server's replace deletes whoever holds the slot then); a move into an empty slot
  // uploading sent that upload to Extras. Here 02 (filled) is being replaced and 04 (empty) is uploading.
  const mxUp = refs(false, {
    menu: isaX2.id,
    pending: [{ uid: 21, slot: 2, preview: "blob:2", name: "IMG_2.jpg", pct: 40 }, { uid: 22, slot: 4, preview: "blob:4", name: "04.png", pct: 12 }],
  });
  const xmUp = cut(mxUp, '<div class="ch-tmenu is-extra', '<span class="tag">');
  const cellsUp = [...xmUp.matchAll(/<button type="button" role="menuitem" class="(pn[^"]*)" title="([^"]*)" aria-label="([^"]*)"( aria-disabled="true")?>(\d\d)<\/button>/g)]
    .map((m) => ({ nn: m[5], cls: m[1], title: m[2], aria: m[3], off: !!m[4] }));
  // INT1 REPAIR REPIN (2026-11-11 — the INT1 review's finding 1 (b)): a number is off when a picture goes up to it OR an extra is
  // being put in it (`off`; was `up` alone) — the menu also takes `moving`; the check below pins the moving cells
  check("(p) UI2 REPAIR an extra's Put in a slot while pictures go up: the number being replaced (02) and the empty one uploading (04) are off — aria-disabled, \" · uploading\" in the title, no click (faint: CSS); the other 16 as before; the page takes no Put at a slot going up either (the moves' check above)", [
    cellsUp.length, cellsUp.filter((x) => x.off).map((x) => [x.nn, x.cls, x.title, x.aria]),
    JSON.stringify(cellsUp.filter((x) => !x.off).map((x) => [x.cls, x.title, x.aria, x.nn])) === JSON.stringify(grid.filter((p) => p.n !== 2 && p.n !== 4).map((p) => [p.cls, p.title, p.aria, p.nn])),
    count(xm, "aria-disabled"), refSrc.includes("uploading={upSlots}"), refSrc.includes("onClick={off ? undefined : () => onPut(p.n)}"),
    ui2.includes('.ch-tmenu .pn[aria-disabled="true"]{opacity:.4;cursor:default}'),
  ], [18, [["02", "pn hl", "02 · Left profile · swaps with the picture there · uploading", "Put in 02 Left profile"], ["04", "pn e", "04 · Face from above · uploading", "Put in 04 Face from above"]], true, 0, true, true, true]);
  // INT1 REPAIR NEW (2026-11-11 — the INT1 review's finding 1 (b)): a number an extra is being put in is off in every other extra's
  // Put in a slot — a second Put there let the first one's hold go mid-flight. Here 03 (filled) and 05 (empty) are moving: off
  // (aria-disabled, no click), their titles as they are (no " · uploading"); the other 16 as before
  const mxMv = refs(false, { menu: isaX2.id, moving: new Set([3, 5]) });
  const cellsMv = [...cut(mxMv, '<div class="ch-tmenu is-extra', '<span class="tag">').matchAll(/<button type="button" role="menuitem" class="(pn[^"]*)" title="([^"]*)" aria-label="([^"]*)"( aria-disabled="true")?>(\d\d)<\/button>/g)]
    .map((m) => ({ nn: m[5], cls: m[1], title: m[2], aria: m[3], off: !!m[4] }));
  check("(p) INT1 REPAIR an extra's Put in a slot while extras move: the numbers being moved into (03 filled, 05 empty) are off — aria-disabled, the title as it is, no click; the other 16 as before; the menu takes `moving`", [
    cellsMv.length, cellsMv.filter((x) => x.off).map((x) => [x.nn, x.cls, x.title, x.aria]),
    JSON.stringify(cellsMv.filter((x) => !x.off).map((x) => [x.cls, x.title, x.aria, x.nn])) === JSON.stringify(grid.filter((p) => p.n !== 3 && p.n !== 5).map((p) => [p.cls, p.title, p.aria, p.nn])),
    refSrc.includes("moving={moving}") && refSrc.includes("const off = up || moving.has(p.n);") && refSrc.includes("aria-disabled={off ? true : undefined}"),
  ], [18, [["03", "pn", "03 · Right profile · swaps with the picture there", "Put in 03 Right profile"], ["05", "pn e", "05 · Face from below", "Put in 05 Face from below"]], true, true]);
  check("(p) UI2 the toast's onDismiss (feedback.tsx): runs once when it leaves — its ×, its action, an ok toast's 6 s — outside the state updater", [
    // REPIN (12-12): TR3 1539dfaa (11-27) let a toast set its own time on screen (`ms`, the Undo toast's) — the ok toast's
    // default is still 6 s and still leaves through dismissRef (so its onDismiss runs once, outside the updater)
    fb.includes("onDismiss?: () => void;"), (fb.match(/item\.onDismiss\?\.\(\)/g) ?? []).length,
    fb.includes("setTimeout(() => dismissRef.current(item.id), item.ms ?? OK_DISMISS_MS);") && fb.includes("const OK_DISMISS_MS = 6000;"), fb.includes("onClick={() => dismiss(t.id)}"), /t\.action\?\.run\(\);\s*dismiss\(t\.id\);/.test(fb),
  ], [true, 1, true, true, true]);
}

// IMG1 (2026-12-13): every picture of her sheet (slots, extras / sheets) is CrispImg — the 400 px thumb rendered first
// (the markup above, unchanged), then the Cloudflare-resized picture at the tile's drawn width × the density; the first row eager
{
  const refSrc = readFileSync("src/components/characters/References.tsx", "utf8");
  const crisp = readFileSync("src/components/ui/CrispImg.tsx", "utf8");
  check("(q) IMG1 slots and extras draw through CrispImg (the file's size only when the tile shows the original); the sheet's first row eager; CrispImg: the thumb first, the crisp set over it sized to the measured drawn width, invisible until loaded, the thumb hidden then", [
    (refSrc.match(/<CrispImg className="pic" url=\{/g) ?? []).length, /<img className="pic" alt="" src=\{thumbUrl/.test(refSrc),
    refSrc.includes("eager={(phone ? SLOT_ROWS_PHONE[0] : SHEET_ROWS_DESKTOP[0].flat()).includes(n)}"),
    refSrc.includes("a && src === a.url ? { fileWidth: a.width, fileHeight: a.height } : { fileWidth: null, fileHeight: null }"),
    crisp.includes("src={thumbUrl(url, 400)}") && crisp.includes("srcSet={set}") && crisp.includes("sizes={`${Math.ceil(drawn as number)}px`}"),
    crisp.includes("const drawn = box && ar ? Math.min(box[0], box[1] * ar) : null;"),
    crisp.includes("style={ready ? undefined : { opacity: 0 }}") && crisp.includes('style={ready ? { visibility: "hidden" } : undefined}'),
    crisp.includes('fetchPriority={eager ? "high" : "auto"}') && crisp.includes('loading={eager ? "eager" : "lazy"}'),
  ], [2, false, true, true, true, true, true, true]);
}

// CA1 (2026-12-13 — Bartolic: "add a new category, which is candid photos … implemented for all the models"): the References
// tab's third choice Candid photos (References · Templates · Candid photos), its plain list (no slots, no tags, no ★), the
// picker of her generations, the lightbox set; the stored kind `candid` stays out of her references (assets)
{
  const cand = (i: number, over: Partial<CandidPhoto> = {}): CandidPhoto =>
    ({ ...asset("extra", { label: null, sort: 50 - i }), role: CANDID_ROLE, url: `https://storage.realstagram.ai/characters/u/c1/candids/c${i}.jpg`, name: `IMG_${i}.jpg`, ...over }) as CandidPhoto;
  const c1 = cand(1, { width: 1080, height: 1920 });
  const c2 = cand(2, { width: null, height: null });
  const part = { count: 2, onFiles: noop, view: h("div", { className: "cview" }) };
  const on = refs(false, { candids: part, view: "candids" });
  const off = refs(false, { candids: part });
  check("(r) CA1 the switch: References · Templates · Candid photos (with candids given; two without); Candid photos on → its list in the sheet's place, the head counts photos, Upload photos, the drop card's rule", [
    [...off.matchAll(/data-view="([a-z]+)">([^<]+)<\/button>/g)].map((m) => `${m[1]}:${m[2]}`),
    [...rd.matchAll(/data-view="([a-z]+)">/g)].map((m) => m[1]),
    count(on, 'aria-checked="true" data-view="candids"'), count(on, '<div class="cview"></div>'), count(on, 'data-sheet=""'), count(off, '<div class="cview"></div>'),
    count(on, '<span class="s tnum">2 photos</span>'), count(on, 'title="Upload photos"'),
    count(refs(false, { candids: part, view: "candids", dropping: true }), "Every picture becomes one of her candid photos."),
  ], [["references:References", "templates:Templates", "candids:Candid photos"], ["references", "templates"], 1, 1, 0, 0, 1, 1, 1]);
  const gens: CandidGenerations = { picks: [], hasMore: false, loadingMore: false, loadMore: noop };
  const cp = (more: Record<string, unknown> = {}) =>
    renderToStaticMarkup(h(CandidPhotos, { c: { id: "c1", name: "Ember" }, photos: [c1, c2], pending: [], working: new Set<string>(), generations: gens, onAddFiles: noop, onAddFrom: noop, onRemove: noop, ...more }));
  const list = cp();
  check("(r) CA1 the list: a tile per photo in its own shape (the file's, else 3:4), the original drawn crisp, its ⋯; then ONE dashed tile, Add photos (CP2: a menu, closed; a file input, several at once); no slot number, no tag, no ★", [
    count(list, 'data-candid="'), [...list.matchAll(/--r:([0-9.]+)/g)].map((m) => Number(m[1]).toFixed(4)), count(list, 'aria-label="Open candid photo 1"'), count(list, 'aria-label="Options for candid photo 2"'),
    count(list, 'data-add="candid"'), count(list, "ch-cadd"), /<button[^>]*aria-haspopup="menu" aria-expanded="false" data-add="candid"[^>]*>.*?Add photos<\/button>/.test(list), /<input type="file" accept="image\/\*" multiple="" hidden="" data-candid-input=""/.test(list),
    count(list, 'class="tag"'), count(list, 'class="nn"'), count(list, "★"), count(cp({ phone: true }), 'class="ch-cands phone"'),
  ], [2, ["0.5625", "0.7500"], 1, 1, 1, 1, true, true, 0, 0, 0, 1]);
  const none = cp({ photos: [] });
  check("(r) CP2 no photo yet: the same one tile; the choices' order and words", [
    [...none.matchAll(/data-add="([a-z-]+)"/g)].map((m) => m[1]), count(none, "ch-cadd"), count(none, "data-candid-input"), candidSourcesOf({ opens: true, connected: true }).map((s) => CANDID_SOURCE_WORDS[s]),
  ], [["candid"], 1, 1, ["Upload from this device", "From her generations", "From Content Tracker"]]);
  // CP1 (12-14): justified rows — drawn and measured in a real browser by scripts/candid-rows-walk.mts
  const rowsCss = readFileSync("src/components/characters/characters.css", "utf8");
  check("(r) CP1 the rows: a photo and a dashed tile ask for ratio × the base height (210, the phone 115) and grow by their ratio; the trailing filler keeps the last row at it; no fixed width left", [
    rowsCss.includes(".ch-cand,.ch-cands .ch-cadd{flex:var(--r,.75) 1 calc(var(--r,.75)*210px);"), rowsCss.includes(".ch-cands.phone .ch-cand,.ch-cands.phone .ch-cadd{flex-basis:calc(var(--r,.75)*115px);"),
    rowsCss.includes(`.ch-cands::after{content:"";flex:${ROW_FILLER.replace("0px", "0")};margin-left:-8px}`), rowsCss.includes(".ch-cand .ch-slot{width:100%;aspect-ratio:var(--r,.75)}"), /\.ch-cand[^{]*\{[^}]*[^-]width:\d+px;height/.test(rowsCss),
  ], [true, true, true, true, false]);
  const up = cp({ pending: [{ uid: 7, slot: null, candid: true, preview: "blob:7", name: "beach.jpg", pct: 40 }] });
  check("(r) CA1 a photo going up: its tile after the photos, the preview faint with its bar", [count(up, 'data-pending="7"'), count(up, 'src="blob:7"'), up.indexOf('data-pending="7"') > up.lastIndexOf('data-candid="')], [1, 1, true]);
  const pk = (g: Partial<CandidGenerations>) => renderToStaticMarkup(h(GenerationPicker, { generations: { ...gens, ...g }, onCancel: noop, onAdd: noop }));
  const g3 = generationPicksOf([
    { id: "j1", status: "done", images: ["https://storage.realstagram.ai/characters/u/c1/images/a.png", "https://storage.realstagram.ai/characters/u/c1/images/v.mp4"], width: 1080, height: 1350 },
    { id: "j2", status: "failed", images: ["https://storage.realstagram.ai/characters/u/c1/images/x.png"], width: 0, height: 0 },
    { id: "j3", status: "done", images: ["https://storage.realstagram.ai/characters/u/c1/images/a.png", "https://storage.realstagram.ai/characters/u/c1/images/b.webp"], width: 0, height: 0 },
  ] as unknown as Job[]);
  check("(r) CA1 her generations' pictures: finished ones only, no video, each once, in order, the job's size when known", [
    g3.map((p) => [p.name, p.width, p.height]),
  ], [[["a.png", 1080, 1350], ["b.webp", null, null]]]);
  const pk3 = pk({ picks: g3, hasMore: true });
  check("(r) CA1 the picker: \"From her generations\", Reading… / none yet, a thumb per picture (untick­ed), Add off until one is ticked, Show older while there are more", [
    count(pk({ picks: null }), "Reading…"), count(pk({ picks: [] }), "No finished pictures of her yet."), count(pk3, 'class="pk"'), count(pk3, 'aria-label="Tick generation 2"'),
    /<button[^>]*disabled=""[^>]*data-candid-add=""[^>]*>Add<\/button>/.test(pk3), count(pk3, "Show older"), count(pk({ picks: g3 }), "Show older"), count(pk3, 'aria-label="From her generations"'),
  ], [1, 1, 2, 1, true, 1, 0, 1]);
  const lb = candidLightboxItems({ name: "Ember" }, [c1, c2], { onRemove: noop, held: (a) => a.id === c2.id }, { mode: false, people: {} }, Date.parse("2026-12-13T12:00:00Z"));
  check("(r) CA1 the lightbox set: the originals in order, the reference mode (Copy id = the row's id, card \"Ember · Candid photos\"), Remove unless a write is in flight, Size when known", [
    lb.map((x) => [x.url === c1.url || x.url === c2.url, x.id, x.reference?.copyId === (x.key), x.reference?.card?.a, Object.keys(x.reference?.actions ?? {}), x.info.map((r) => r.label)[0]]),
    candidRatioOf({ width: null, height: 10 }),
  ], [[[true, "Candid photo 1", true, "Ember · Candid photos", ["remove"], lb[0].info[0].label], [true, "Candid photo 2", true, "Ember · Candid photos", [], lb[1].info[0].label]], 0.75]);
  check("(r) CA1 Size first when the file's size is known, never when not", [lb[0].info.some((r) => r.value === "1080 × 1920" || /1080/.test(String(r.value))), lb[1].info.some((r) => /×/.test(String(r.value)))], [true, false]);
  const mixed = [cand(3, { sort: 9 }), asset("extra", { label: "Beach" }), cand(4, { sort: 2 }), asset("face")] as unknown as CharacterAsset[];
  check("(r) CA1 the stored kind: her references (groupAssets) never hold a candid photo; candidRowsOf takes them, by sort; candidsOf of none = []", [
    Object.values(groupAssets(mixed)).flat().length, Object.values(groupAssets(mixed)).flat().some((a) => (a.role as string) === CANDID_ROLE),
    candidRowsOf(mixed).map((a) => a.name), candidsOf(null), candidsOf(isa),
  ], [2, false, ["IMG_4.jpg", "IMG_3.jpg"], [], []]);
  const k1 = candidCopyKey("u1", "c1", "characters/u1/c1/images/a.png", "etag1", "png");
  check("(r) CA1 a copied photo's key: in her folder's candids/, the same source + version → the same key, another version → another, the type's extension", [
    /^characters\/u1\/c1\/candids\/[0-9a-f]{32}\.png$/.test(k1), candidCopyKey("u1", "c1", "characters/u1/c1/images/a.png", "etag1", "png") === k1,
    candidCopyKey("u1", "c1", "characters/u1/c1/images/a.png", "etag2", "png") === k1, CANDID_COPY.count(1),
  ], [true, true, false, "1 photo"]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
