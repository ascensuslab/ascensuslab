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
//        npm run characters:ui-golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AgencyNamesMod from "@/components/characters/AgencyNames";
import ReferencesMod from "@/components/characters/References";
import {
  CH_COPY,
  agencyRows,
  lastUsedLine,
  lastUsedWords,
  notListed,
  oneMeta,
  ownerOfName,
  refChips,
  refTiles,
  shortCharacterId,
  tagsOf,
  withName,
  withoutName,
} from "@/components/characters/characterModel";
import { emptyAssets, groupAssets, type CharacterAsset, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { familyOfId, forUseName, prettyModelName, sharedWords, workerUseName } from "@/lib/charactersUses";
import { readAgencyNames } from "@/lib/charactersServer";
import { INFLIGHT_READ_MAX, inflightIds, isInflightRow, mergeById, mergePage, newestFirst } from "@/components/characters/madeWithPages";
import { characterRowsFilter } from "@/lib/characterRows";
import MadeWithMod from "@/components/characters/MadeWith";
import * as CharacterPageMod from "@/components/characters/CharacterPage";
import type { GenRow } from "@/lib/jobs";
import { storageBase } from "@/lib/brand";
import { AGENCY_VOICES_TTL_MS, agencyVoices, forgetAgencyVoices, isPlayableSample, readVoices, voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { TrendingSourceError } from "@/lib/trending/errors";
import * as ReferencesNs from "@/components/characters/References";
import LightboxMod from "@/components/lightbox/Lightbox";
import * as LibraryPageMod from "@/components/library/LibraryPage";
import { characterPictures, type LibCharacter } from "@/components/library/libraryModel";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { VOICE_BARS, VOICE_BAR_H, VOICE_BAR_MIN, barHeights, canDecodeSample, peaksOf, seededBars, voiceClock } from "@/lib/voiceWave";
import type { WardrobeItem } from "@/lib/wardrobe";

const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const AgencyNames = comp(AgencyNamesMod);
const References = comp(ReferencesMod);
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
    lora_name: null, // K2 (phase-cf): no LoRA
    lora_strength: null,
    lora_trigger: null,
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
check("(c) face tiles: main first, the tags", refTiles(elena, "face", names).map((t) => [t.main, t.tag]), [
  [true, "Main · every model"],
  [false, "For Nano Banana 2"],
]);
check("(c) body tiles", refTiles(elena, "body", names).map((t) => [t.main, t.tag]), [
  [true, "Main · Wan 3.0"],
  [false, "For Qwen 2.1"],
]);
check("(c) an untagged second version", refTiles(character("y", "Y", [asset("face", { is_default: true }), asset("face")]), "face", names).map((t) => t.tag), [
  "Main · every model",
  "Not used yet",
]);
check("(c) kinds + an unknown tag", refTiles(character("z", "Z", [asset("face", { is_default: true, for_use: "video" }), asset("face", { for_use: "image" }), asset("face", { for_use: "acme/x" })]), "face", {}).map((t) => t.tag), [
  "Main · videos",
  "For pictures",
  "For acme/x",
]);
check("(c) no ★: the first by sort is the main", refTiles(character("w", "W", [asset("body"), asset("body")]), "body", {}).map((t) => t.main), [true, false]);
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
const refs = (phone: boolean) =>
  renderToStaticMarkup(
    h(References, {
      c: elena,
      names,
      uses: [{ tag: "qwen21-bfs", name: "Qwen 2.1" }],
      pending: [],
      working: new Set<string>(),
      phone,
      onAddFiles: noop,
      onMakeMain: noop,
      onSetUse: noop,
      onSetLabel: noop,
      onRemove: noop,
    }),
  );
const rd = refs(false);
check("(f) the heading + sub", [count(rd, ">References<"), count(rd, ">Each one can have a second version for the models it suits better<")], [1, 1]);
check("(f) the groups (EX1: + Extras)", [count(rd, ">Face<"), count(rd, ">Body<"), count(rd, ">Expression sheet<"), count(rd, ">Extras<"), count(rd, ">Solo sheet<"), count(rd, ">Full sheet<")], [1, 1, 1, 1, 0, 0]);
check("(f) the tags in order", [...rd.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]), ["Main · every model", "For Nano Banana 2", "Main · Wan 3.0", "For Qwen 2.1"]);
check("(f) the add tiles (the empty sheet group is the big one)", [count(rd, "Add a face<"), count(rd, "Add a full-length body shot<"), count(rd, 'class="ch-addref big" title="Add an expression sheet"')], [1, 1, 1]);
// CH1 §1b REPIN (2026-11-05): a tile's picture opens the lightbox — a button on the phone too (was [4, 0]: the phone's tiles were
// not tappable); the menu moved to the tile's "…" (desktop only, as the menu was)
check("(f) every tile's picture is a button (CH1 §1b: it opens the lightbox — desktop 4, the phone 4); the menu's \"…\" on the desktop's tiles only", [
  count(rd, '<button type="button" class="pic"'), count(refs(true), '<button type="button" class="pic"'), count(rd, 'data-ref-menu=""'), count(refs(true), 'data-ref-menu=""'),
], [4, 4, 4, 0]);

// (h) EX1 (2026-10-25 — was AR1's two sheet sections): the Extras group — any number of her other pictures, a label each
// (required; shown and edited in place under the tile), no ★ (no "Main", all at the version size), the label asked
// before the file goes up; the four kinds; the soft failure before phase-bp; the migration
check("(h) EX1 the four groups in order: Face · Body · Expression sheet · Extras (data-role); the Extras group's line; its add tile (never the big one) with its words", [
  [...rd.matchAll(/class="ch-group(?: ch-xgroup)?" data-role="(\w+)"><span class="gl">([^<]+)</g)].map((m) => `${m[1]}:${m[2]}`),
  count(rd, `<span class="gs">${CH_COPY.extrasSub}</span>`),
  count(rd, 'class="ch-addref" title="Add an extra" data-add="extra"'), count(rd, 'id="ch-file-extra"'), count(rd, 'id="ch-file-solo"') + count(rd, 'id="ch-file-full"'),
], [["face:Face", "body:Body", "expressions:Expression sheet", "extra:Extras"], 1, 1, 1, 0]);
{
  const withExtras: CharacterWithAssets = { ...elena, assets: { ...elena.assets, extra: [asset("extra", { label: "Full sheet", sort: 0 }), asset("extra", { label: "Tattoo", sort: 1, for_use: "qwen21-bfs" })] } };
  const rs = renderToStaticMarkup(h(References, { c: withExtras, names, uses: [], pending: [], working: new Set<string>(), onAddFiles: noop, onMakeMain: noop, onSetUse: noop, onSetLabel: noop, onRemove: noop }));
  const group = rs.slice(rs.indexOf('data-role="extra"'));
  check("(h) EX1 extras: every tile at the version size (no \"main\"), in sort order, each with its label in place (an input) and its tag — untagged \"Every model\", tagged \"For Qwen 2.1\"", [
    count(group, 'class="ch-ref main"'), count(group, 'class="ch-ref"'),
    [...group.matchAll(/<input class="ch-xlbl"[^>]*? value="([^"]*)"/g)].map((m) => m[1]),
    [...group.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map((m) => m[1]),
  ], [0, 2, ["Full sheet", "Tattoo"], ["Every model", "For Qwen 2.1"]]);
  const phone = renderToStaticMarkup(h(References, { c: withExtras, names, uses: [], pending: [], working: new Set<string>(), phone: true, onAddFiles: noop, onMakeMain: noop, onSetUse: noop, onSetLabel: noop, onRemove: noop }));
  check("(h) EX1 the phone: the labels as text under the tiles", [...phone.slice(phone.indexOf('data-role="extra"')).matchAll(/<span class="ch-xlbl t">([^<]*)<\/span>/g)].map((m) => m[1]), ["Full sheet", "Tattoo"]);
  // a picture chosen for Extras waits for its label: its preview, the label field (required), Add (off until typed) · Cancel
  const asking = renderToStaticMarkup(h(References, { c: elena, names, uses: [], pending: [], working: new Set<string>(), labelling: [{ uid: 7, preview: "blob:x", name: "tattoo.png" }], onAddFiles: noop, onMakeMain: noop, onSetUse: noop, onSetLabel: noop, onRemove: noop }));
  check("(h) EX1 the label asked before the upload: a card in the Extras group with the preview, the field (\"What is it? (required)\"), Add aria-disabled until a label is typed, Cancel", [
    count(asking, 'data-label-ask="7"'), count(asking, 'placeholder="What is it? (required)"'), count(asking, 'aria-disabled="true"'), count(asking, ">Cancel<"),
    asking.indexOf('data-label-ask="7"') > asking.indexOf('data-role="extra"'),
  ], [1, 1, 1, 1, true]);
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
  check("(h) EX1 the soft failure: the page reads GET /api/characters/roles and, for an extra while it answers false, says the words in a toast BEFORE anything is asked or uploaded (no label card, no uploadFile, no record); an extra waits for its label first", [
    /apiCall<[^>]*>\("GET", "\/api\/characters\/roles"/.test(page),
    /if \(role === EXTRA_ROLE && extrasReady\.ready === false\) \{\s*toast\(\{ title: CH_COPY\.extrasNotYet, detail: extrasReady\.words \}\);\s*return;/.test(page),
    page.indexOf("extrasReady.ready === false") < page.indexOf("setLabelling((l) => [...l") && page.indexOf("setLabelling((l) => [...l") < page.indexOf("await uploadFile(file"),
  ], [true, true, true]);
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

// (i) MP1: "Made with" read in pages of 200 (madeWithPages.mergePage)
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
  check("(i) useCharacterData: re-exports the lib's match (no copy of the words); loadMore reads below the cursor (created_at, then id) with the same match, newest first by both, 200 a page; the first page ordered the same", [
    /import \{ characterRowsFilter \} from "@\/lib\/characterRows";/.test(data), /export \{ characterRowsFilter \};/.test(data), /UUID_RE/.test(data),
    /newest\(madeWithSelect\(id\)\.or\(olderThanFilter\(\{ at: s\.oldest, id: s\.oldestId \}\)\)\)\.limit\(MADE_WITH_LIMIT\)/.test(data)
      && /q\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: false \}\)/.test(data) && /await newest\(madeWithSelect\(id\)\)\.limit\(MADE_WITH_LIMIT\)/.test(data) && !/\.lt\("created_at"/.test(data),
    /\.or\(characterRowsFilter\(id\)\)\s*\.or\(NOT_AUDIO\)\s*\.is\("archived_at", null\)\s*\.is\("dismissed_at", null\)/.test(data),
  ], [true, true, false, true, true]);
  const c0 = { id: ID, name: "Anna", agency_names: [], assets: emptyAssets() } as unknown as CharacterWithAssets;
  const mw = (more?: { hasMore: boolean; loadingMore: boolean; loadMore: () => Promise<boolean> }) =>
    renderToStaticMarkup(h(MadeWith as never, { c: c0, characters: [c0], jobs: [], count: 1032, shape: "rows", size: 2, ...(more ? { more } : {}) } as never));
  const idle = mw({ hasMore: true, loadingMore: false, loadMore: async () => true });
  const busy = mw({ hasMore: true, loadingMore: true, loadMore: async () => true });
  check("(i) the sentinel after the grid: empty while idle (0 px — nothing said), \"Reading…\" while a page is read; the heading's count untouched", [
    idle.includes('<div class="ch-more" data-testid="made-with-more"></div>'), busy.includes('<div class="ch-more" data-testid="made-with-more">Reading…</div>'), idle.indexOf("ch-madegrid") < idle.indexOf("ch-more"), idle.includes('<span class="s tnum">1032</span>'), CH_COPY.reading,
  ], [true, true, true, true, "Reading…"]);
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
  const tick = data.slice(data.indexOf("// LG1: the live tick"), data.indexOf("// the next older page (see the header)"));
  check("(j) useMadeWith: `live` = an in-flight row; the 15 s tick reads only those by id with the same match and lays them over (committed only on a change); the interval never reads the first page", [
    /const live = \(rows \?\? \[\]\)\.some\(isInflightRow\);/.test(data), /setInterval\(\(\) => void tick\(\), MADE_WITH_LIVE_MS\)/.test(data), /MADE_WITH_LIVE_MS = 15_000;/.test(data),
    /const ids = inflightIds\(s\.rows\);[\s\S]*await madeWithSelect\(id\)\.in\("id", ids\);/.test(tick), /const rows = mergeById\(cur\.rows, data as GenRow\[\]\);\s*if \(rows !== cur\.rows\) commit\(\{ \.\.\.cur, rows \}\);/.test(tick),
    /limit\(|mergePage|load\(/.test(tick), /setInterval\(\(\) => void load\(\)/.test(data),
  ], [true, true, true, true, true, false, false]);
  check("(j) the first page: on the mount and on the window's focus, ≤ once per 15 s since the last first-page read", [
    /lastFirst\.current = Date\.now\(\);\s*const \{ data, error: e \} = await newest\(madeWithSelect\(id\)\)\.limit\(MADE_WITH_LIMIT\);/.test(data),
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
  check("(k) the hook: ONE GET /api/trending/voices on the mount, the rows read again, a failure = no voices and no toast; the list reads it once for every card, the page once", [
    (hook.match(/apiCall</g) ?? []).length, /apiCall<[^>]*>\("GET", "\/api\/trending\/voices"/.test(hook), /\}, \[\]\);/.test(hook), /readVoices\(r, \(\) => \{\}\)/.test(hook), /toast\(|ui\/feedback/.test(hook),
    (list.match(/useAgencyVoices\(\)/g) ?? []).length, /refChips\(c, voices\)/.test(list), (page.match(/useAgencyVoices\(\)/g) ?? []).length, /voicesForNames\(agencyVoices\.voices, myNames\)/.test(page),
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
  const refLightboxItems = named<typeof ReferencesNs.refLightboxItems>(ReferencesNs, "refLightboxItems");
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
    count(open, `data-detail="${zip.id}"`), attrs(between(open, 'data-detail="', '<p class="note">'), "data-row"), count(open, '<span class="l">Where</span><span class="v">Anna Lush / Clean</span>'),
    count(open, `<a class="lib-act" href="${zip.url}" target="_blank" rel="noopener noreferrer">Open original</a>`),
    count(open, '<button type="button" class="lib-act" style="opacity:1" data-unlink="">Remove from Anna Lush</button>'), count(open, ">Remove<"),
    count(open, 'class="chl-body detail"'), count(open, `class="lib-tile cur" title="red-zip-set" data-id="${zip.id}"`),
  ], [1, 1, ["name", "where", "category", "garments", "colors", "tags"], 1, 1, 1, 0, 1, 1]);
  // LB6 REPIN: the tee (her ★ default before LB6, no link) is not in her grid; its detail (asked open by id) has "Remove from Anna Lush"
  // off with NO title (was the Default for… title — "The default outfit of Anna Lush stays in her Clean — Default for… changes it")
  check("(l) LB6 the tee (no link — her ★ default before): not in her grid; asked open, Remove from Anna Lush off (nothing to unlink) without a title; no Default for… words anywhere", [
    tiles(openDef).includes(tee.id), count(openDef, '<button type="button" class="lib-act" style="opacity:0.35" disabled="" data-unlink="">Remove from Anna Lush</button>'),
    count(openDef, "Default for"), count(open, "Default for"), count(openDef, "default outfit"),
  ], [false, 1, 0, 0, 0]);
  // LB5 (F4): the detail's Add to… / Move to on her character page — her Clean folders only (Raw and the other characters never)
  const addMenu = renderToStaticMarkup(h(CharacterFolder as never, { character: anna, phone: false, head: () => null, words: { drop: (n: string) => n }, preload, open: room.id } as never));
  // LB6 REPIN: Add to… is the phone's (was present on the desktop); Move to (her Clean folders) stays
  const addPhone = renderToStaticMarkup(h(CharacterFolder as never, { character: anna, phone: true, head: () => null, words: { drop: (n: string) => n }, preload, open: room.id } as never));
  check("(l) LB5 the section's detail: Where \"Anna Lush / Clean / gym girl\", Move to present (her Clean folders — the next check); LB6: Add to… only on the phone (the sheet — on document.body, so the section draws none; the body's choices are scoped)", [
    count(addMenu, '<span class="l">Where</span><span class="v">Anna Lush / Clean / gym girl</span>'), count(addMenu, 'data-move-to="">Move to'), count(addMenu, "data-add-to"), count(addPhone, "data-add-to"),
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
  // LB5 REPIN: `scope` (her Clean folders only) in place of `characterFolders`; her folder = the chosen one of her Clean (All → her row);
  // the pick links at the chosen folder's path
  check("(l) CH1 the wiring: the Library's own parts (useLibraryData · useLibraryBody with her Clean scope and the chosen folder of hers · useLibraryDetail — the Library page mounts the same detail); Add from the Library = the pick window (one picture) → ONE link POST at the chosen folder → the Library read again; a drop → body.addFiles (files only)", [
    /useLibraryData\(preload\)/.test(folderSrc), /\n    scope,\n/.test(folderSrc) && /const folder = sub === "clean" \? characterFolderOf\(character\.id\) : characterFolderOf\(character\.id, sub\);/.test(folderSrc), /useLibraryDetail\(/.test(folderSrc) && /useLibraryDetail\(/.test(libSrc),
    /openLibrary\(\{/.test(folderSrc) && /none: false,/.test(folderSrc), /lib\.patchLinks\(await linkWardrobeItems\(\[it\.id\], c\.id, true, sub\)\);\s*await lib\.refresh\(true\);/.test(folderSrc),
    /\.includes\("Files"\)/.test(folderSrc) && /void body\.addFiles\(files\)/.test(folderSrc), /window\.addEventListener\("drop"/.test(folderSrc),
  ], [true, true, true, true, true, true, false]);
  const order = ["<References", "<LibrarySection", "<VoiceSection", "<MadeWith"].map((x) => pageSrc.indexOf(x));
  check("(l) CH1 the sections' order on the page: References · Library · Voice · Made with", [order.every((x) => x > 0), order.every((x, i) => i === 0 || x > order[i - 1])], [true, true]);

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
  check("(l) CH1 the CSS: 2 px bars 1 px apart, rounded, a 28 px box, --m-mute and the played part --m-ink; ◯▶ 28 with the hairline ring", [
    css.includes(".ch-voicetile .bars{height:28px;flex:none;display:flex;align-items:center;gap:1px;"), css.includes(".ch-voicetile .bars i{display:block;width:2px;flex:none;border-radius:1px;background:var(--m-mute)}"),
    css.includes(".ch-voicetile .bars i.on{background:var(--m-ink)}"), /\.ch-voicetile \.pl\{width:28px;height:28px;[^}]*border-radius:50%;[^}]*box-shadow:inset 0 0 0 1px var\(--m-edge-2\)/.test(css),
  ], [true, true, true, true]);
  const tileSrc = readFileSync("src/components/characters/VoiceTile.tsx", "utf8");
  check("(l) CH1 the tile's wiring: the peaks decoded once (fetch → OfflineAudioContext.decodeAudioData → peaksOf), only where the browser may read the file (canDecodeSample); one voice at a time; the app's one volume", [
    /decodeAudioData\(/.test(tileSrc) && /peaksOf\(/.test(tileSrc) && /const decoded = new Map/.test(tileSrc), /!canDecodeSample\(src\)/.test(tileSrc),
    /if \(playingNow && playingNow !== a\) playingNow\.pause\(\);/.test(tileSrc), /followVolume\(/.test(tileSrc), /<audio[^>]*controls/.test(tileSrc.replace(/^\s*\/\/.*$/gm, "")),
  ], [true, true, true, true, false]);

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
  const face = refLightboxItems(elena, "face", names);
  check("(l) CH1 §1b refLightboxItems: the group's pictures in the tiles' order (the main first) — the ORIGINAL files, the asset's id (key, Copy id), \"Elena/Valentine · Face\", the tile's tag under it, 3:4, Info, Open original ↗ (the file)", [
    face.map((x) => x.key), face.map((x) => x.url), face.map((x) => x.id), face[0].name, face.map((x) => x.sub), face[0].ratio, face[0].video,
    face[0].info.map((r) => `${r.label}: ${r.value}`), face[0].link, face[0].file, face[0].sources, face[0].thumb === face[0].url,
  ], [
    refTiles(elena, "face", names).map((t) => t.asset.id), refTiles(elena, "face", names).map((t) => t.asset.url), ["Face · Main · every model", "Face · For Nano Banana 2"],
    "Elena/Valentine · Face", ["Main · every model", "For Nano Banana 2"], "3:4", false,
    ["Kind: Face", "Use: Main · every model", "Size: 900 × 1200", `File: ${refTiles(elena, "face", names)[0].asset.name}`], { href: refTiles(elena, "face", names)[0].asset.url, external: true }, { type: "JPG", bytes: null }, [], true,
  ]);
  {
    const withExtras: CharacterWithAssets = { ...elena, assets: { ...elena.assets, extra: [asset("extra", { label: "Tattoo", sort: 0, width: null, height: null })] } };
    const ex = refLightboxItems(withExtras, "extra", names);
    check("(l) CH1 §1b an extra: \"Elena/Valentine · Extras\", its label in the line and Info; no size known → no Size row, the shape not said", [ex[0].name, ex[0].sub, ex[0].info.map((r) => r.label), ex[0].ratio, refLightboxItems(elena, "expressions", names)], [
      "Elena/Valentine · Extras", "Tattoo · Every model", ["Kind", "Label", "Use", "File"], "", [],
    ]);
  }
  const lbHtml = renderToStaticMarkup(h(Lightbox, { items: face, openKey: face[1].key, onOpen: noop }));
  check("(l) CH1 §1b the lightbox on a reference: the ORIGINAL full size (the stage's <img>, never a thumb), \"Elena/Valentine · Face · 3:4 · 2 / 2\", the arrows and the strip (the group the set), Download original, Open original ↗ (the file), Copy id", [
    count(lbHtml, `<img src="${face[1].url}" alt="" class="lb-img" draggable="false"/>`), count(lbHtml, "Elena/Valentine · Face · 3:4 · 2 / 2"), count(lbHtml, 'class="lb-arrow"'), count(lbHtml, 'class="lb-th'),
    count(lbHtml, ">Download original<"), count(lbHtml, `<a class="row" href="${face[1].url}" target="_blank" rel="noopener noreferrer">`), count(lbHtml, ">Copy id<"), count(lbHtml, ">Made from<"),
  ], [1, 1, 2, 2, 1, 1, 1, 0]);
  const refSrc = readFileSync("src/components/characters/References.tsx", "utf8");
  check("(l) CH1 §1b the wiring: a tile's picture (desktop and phone — data-ref-open) → the lightbox's open key = that picture, the set = its group (refLightboxItems(c, lb.role, names)); the Lightbox on document.body (Portal); ← → stay in the group; the menu on the \"…\" (data-ref-menu, aria-expanded)", [
    /onClick=\{\(\) => openPicture\(role, t\.asset\.id\)\}/.test(refSrc), /setLb\(\{ role, key \}\)/.test(refSrc), /refLightboxItems\(c, lb\.role, names\)/.test(refSrc),
    /<Portal>\s*<Lightbox items=\{lbItems\} openKey=\{lb\?\.key \?\? null\}/.test(refSrc), count(rd, 'data-ref-open=""'), count(refs(true), 'data-ref-open=""'),
    count(rd, 'class="ch-rmore" title="Options" aria-label="Options" aria-haspopup="menu" aria-expanded="false" data-ref-menu=""'),
  ], [true, true, true, true, 4, 4, 4]);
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
  // K2 REPIN (2026-11-06): the owner's sheet carries the LoRA row under Gender (labels 0–4, was 0–3: Name · Thumbnail · Gender ·
  // Defaults for …) — still no Default outfit row anywhere
  check("(m) LB6 the settings sheet: Name · Thumbnail · Gender · LoRA (K2) · Defaults for … (no Default outfit row between Gender and the defaults, even for a character that still has one); no Library pick, no \"No default outfit\", no data-testid=\"default-outfit\"", [
    count(set, 'data-testid="character-settings"'), labels.slice(0, 5), count(set, "Default outfit"), count(set, "default-outfit"), count(set, "Change in the Library"), count(set, "No default outfit"), count(set, 'class="opick"'),
  ], [1, ["Name", "Thumbnail", "Gender", "LoRA", "Defaults for her videos"], 0, 0, 0, 0, 0]);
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
  check("(n) LB6 in the mode: the bar at the strip's right end (after New folder) — \"2 selected\", Rename (off at 2) · Move 2 pictures to · Remove 2 pictures from Anna Lush · Done; no Tag as, no Add to…; her tiles toggle (both ticked)", [
    strip.indexOf("data-folder-new") < strip.indexOf('<div class="libp-selbar">') && strip.indexOf('<div class="libp-selbar">') > 0, /data-sel-line="true">2 selected</.test(strip),
    [...strip.matchAll(/<button type="button" class="ib" aria-label="([^"]+)" title="[^"]+" aria-disabled="(true|false)"/g)].map((m) => `${m[2] === "true" ? "-" : ""}${m[1]}`),
    count(on, "data-tag-as"), count(on, "data-add-to"), count(strip, ">Done<"), count(on, 'class="lib-tile manage on" aria-pressed="true"'), count(on, 'data-select="on"'),
  ], [true, true, ["-Rename", "Move 2 pictures to", "Remove 2 pictures from Anna Lush"], 0, 0, 1, 2, 1]);
  const phOn = draw({ phone: true, startSel: [a.id] });
  check("(n) LB6 the phone in the mode: the summary line (1 selected · Select all 2 · Done) in place of the strip; the bar is on document.body (not in the section's markup)", [
    /<div class="tr-count sel" data-sel-summary="true"><span class="l" data-sel-line="true">1 selected<\/span><button type="button" class="all" aria-disabled="false" data-select-all="true">Select all 2<\/button>/.test(phOn),
    count(phOn, "chl-strip"), count(phOn, "data-sel-bar"),
  ], [true, 0, 0]);
}

// (o) K2 NEW (2026-11-06 — opus5-changes/2026-11-06-krea2/k2-lora/BRIEF.md) — her Krea 2 LoRA by name: the baked list (krea2Loras.ts), the
//     body reader's refusals in words, the server's mapping (toCharacter) and field reader (readCharacterFields: a PATCH only), and the
//     ONE row under Gender in the settings sheet — every seat edits it (a select over None + the two names; strength + trigger once one
//     is picked; no explainer line). REPIN (Fable's review, 2026-11-06 — any active seat sets her LoRA, like her name; Daniel's own seat
//     in the team is a member): the words check (no TEAM_COPY.loraOwnerOnly any more), the member check (the same editable row — was
//     no row / read-only), the wiring check (no useTeam role, no disabling — was the member flag). REPIN K2c (Daniel, 2026-11-06: "for
//     now only the latest anna and katsu loras are good"): the baked list is TWO — anna_lush · katzu (Katzu's trigger "katzu", was
//     "ariaof"); aria / elena are refused like any unknown name; the readLora cases moved onto the two; the select = None + Anna Lush ·
//     Katzu (was + Aria · elena/valentine)
{
  const L = await import("@/lib/krea2Loras");
  const T = await import("@/lib/team");
  const CS = await import("@/lib/charactersServer");
  const { TeamProvider } = await import("@/lib/useTeam");
  check("(o) K2 the baked list: anna_lush · katzu — TWO (K2c; files under krea/, the triggers, the names) — the ids in order, isKrea2LoraId exact (aria / elena no longer), krea2LoraOf",
    [L.KREA2_LORA_IDS, L.KREA2_LORAS.map((l) => [l.file, l.trigger, l.name]), L.isKrea2LoraId("katzu"), L.isKrea2LoraId("Katzu"), L.isKrea2LoraId("hina_aoki"), L.isKrea2LoraId("aria"), L.isKrea2LoraId("elena"), L.krea2LoraOf("katzu")?.trigger ?? null, L.krea2LoraOf("elena"), L.krea2LoraOf(null)],
    [["anna_lush", "katzu"], [["krea/anna_lush.safetensors", "anna lush", "Anna Lush"], ["krea/katzu.safetensors", "katzu", "Katzu"]], true, false, false, false, false, "katzu", null, null]);
  const W = L.KREA2_LORA_WORDS;
  check("(o) K2 readLora: absent = unchanged · null clears all three · a name alone takes strength 1 and the LoRA's own trigger · a given strength / trigger kept (trimmed; blank = the LoRA's)", [
    L.readLora(undefined), L.readLora(null), L.readLora({ name: "anna_lush" }), L.readLora({ name: "katzu", strength: 0.75, trigger: "  katzu girl " }), L.readLora({ name: "katzu", strength: null, trigger: "" }), L.readLora({ name: "anna_lush", strength: 0 }),
  ], [{}, { lora: { lora_name: null, lora_strength: null, lora_trigger: null } }, { lora: { lora_name: "anna_lush", lora_strength: 1, lora_trigger: "anna lush" } },
    { lora: { lora_name: "katzu", lora_strength: 0.75, lora_trigger: "katzu girl" } }, { lora: { lora_name: "katzu", lora_strength: 1, lora_trigger: "katzu" } }, { lora: { lora_name: "anna_lush", lora_strength: 0, lora_trigger: "anna lush" } }]);
  check("(o) K2 readLora's refusals in words: a name not in the image (any case, a link, none — K2c: aria / elena too) → \"That LoRA is not in the image.\"; strength outside 0–2 or not a number; a trigger over 200 or on two lines; not an object", [
    L.readLora({ name: "hina_aoki" }), L.readLora({ name: "Anna_Lush" }), L.readLora({ name: "https://huggingface.co/x/y/resolve/main/a.safetensors" }), L.readLora({}), L.readLora({ name: "aria" }), L.readLora({ name: "elena" }),
    L.readLora({ name: "katzu", strength: 2.5 }), L.readLora({ name: "katzu", strength: -0.1 }), L.readLora({ name: "katzu", strength: "1" }), L.readLora({ name: "katzu", strength: Number.NaN }),
    L.readLora({ name: "katzu", trigger: "x".repeat(201) }), L.readLora({ name: "katzu", trigger: "two\nlines" }), L.readLora({ name: "katzu", trigger: 7 }), L.readLora("anna_lush"), L.readLora(["anna_lush"]),
  ], [{ error: W.unknown }, { error: W.unknown }, { error: W.unknown }, { error: W.unknown }, { error: W.unknown }, { error: W.unknown }, { error: W.badStrength }, { error: W.badStrength }, { error: W.badStrength }, { error: W.badStrength },
    { error: W.badTrigger }, { error: W.badTrigger }, { error: W.badTrigger }, { error: W.badShape }, { error: W.badShape }]);
  // REPIN (any seat): the owner-only words are gone from TEAM_COPY (was: TEAM_COPY.loraOwnerOnly "Only an owner sets a character's LoRA.")
  check("(o) K2 the words: \"That LoRA is not in the image.\" · the strength / trigger words; no owner-only words (any seat sets her LoRA)",
    [W.unknown, "loraOwnerOnly" in T.TEAM_COPY, W.badStrength, W.badTrigger], ["That LoRA is not in the image.", false, "The LoRA's strength is a number from 0 to 2.", "The trigger word is 1 to 200 characters on one line."]);
  check("(o) K2 readCharacterFields: a PATCH's lora → the three columns (an unknown name refused in its words); a create never carries one", [
    CS.readCharacterFields({ lora: { name: "anna_lush" } }, false), CS.readCharacterFields({ lora: null, notes: "x" }, false), CS.readCharacterFields({ lora: { name: "nope" } }, false),
    CS.readCharacterFields({ name: "New", gender: "woman", lora: { name: "anna_lush" } }, true), CS.readCharacterFields({ notes: "x" }, false),
  ], [{ lora: { lora_name: "anna_lush", lora_strength: 1, lora_trigger: "anna lush" } }, { lora: { lora_name: null, lora_strength: null, lora_trigger: null }, notes: "x" }, { error: "That LoRA is not in the image." },
    { name: "New", gender: "woman" }, { notes: "x" }]);
  const base = { id: "c9", user_id: "u", name: "Anna Lush", gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null, created_at: "x", updated_at: "x" };
  const loraOf = (c: { lora_name: unknown; lora_strength: unknown; lora_trigger: unknown }) => [c.lora_name, c.lora_strength, c.lora_trigger];
  check("(o) K2 toCharacter: the three columns as read (numeric as a number; a string figure → its number) — a row read without them (before phase-cf) → null each, the thumbnail + agency names kept", [
    loraOf(CS.toCharacter({ ...base, avatar_url: "a", agency_names: ["X"], lora_name: "anna_lush", lora_strength: 0.8, lora_trigger: "anna lush" })),
    loraOf(CS.toCharacter({ ...base, lora_name: "katzu", lora_strength: "1.5", lora_trigger: "" })),
    loraOf(CS.toCharacter({ ...base, avatar_url: "a", agency_names: ["X"] })), [CS.toCharacter({ ...base, avatar_url: "a", agency_names: ["X"] }).avatar_url, CS.toCharacter({ ...base, avatar_url: "a", agency_names: ["X"] }).agency_names],
  ], [["anna_lush", 0.8, "anna lush"], ["katzu", 1.5, null], [null, null, null], ["a", ["X"]]]);

  const SetMod = await import("@/components/characters/CharacterSettings");
  const Settings = comp((SetMod as unknown as { default: unknown }).default) as unknown as (p: unknown) => null;
  const SET = ((SetMod as unknown as { SET_COPY?: Record<string, unknown> }).SET_COPY ?? (SetMod as unknown as { default: { SET_COPY: Record<string, unknown> } }).default.SET_COPY) as Record<string, unknown>;
  const router = { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
  const seed = (role: "owner" | "member") => ({ ...T.soloSeed("u", "Daniel"), mode: true, role, people: [{ id: "u", name: "Daniel" }, { id: "m", name: "mia" }] });
  const draw = (c: CharacterWithAssets, role: "owner" | "member" | null = null) => {
    const sheet = h(Settings as never, { c, onSaved: () => {}, onClose: () => {} } as never);
    return renderToStaticMarkup(h(AppRouterContext.Provider, { value: router }, role ? h(TeamProvider, { team: seed(role), children: sheet }) : sheet));
  };
  const rowOf = (html: string) => { const i = html.indexOf('data-testid="character-lora"'); return i < 0 ? "" : html.slice(html.lastIndexOf("<label", i), html.indexOf("</label>", i) + 8); };
  const labelsOf = (html: string) => [...html.matchAll(/<span class="l">([^<]+)<\/span>/g)].map((m) => m[1]);
  const anna: CharacterWithAssets = { ...elena, name: "Anna Lush", lora_name: "anna_lush", lora_strength: 1, lora_trigger: "anna lush" };
  const none = draw(elena);
  const nr = rowOf(none);
  check("(o) K2 an OWNER (outside the shell = the individual seed), no LoRA: ONE label.fld row \"LoRA\" right under Gender — a select None + Anna Lush · Katzu (None picked; K2c: the two), no strength / trigger yet, nothing disabled, no explainer line",
    [count(none, 'data-testid="character-lora"'), labelsOf(none).slice(2, 4), /^<label class="fld" data-testid="character-lora" data-lora="none">/.test(nr),
      [...nr.matchAll(/<option value="([^"]*)"( selected="")?>([^<]+)<\/option>/g)].map((m) => `${m[1]}=${m[3]}${m[2] ? "*" : ""}`), count(nr, "<input"), count(nr, "disabled"), count(nr, 'class="hint"'), count(nr, "title=")],
    [1, ["Gender", "LoRA"], true, ["=None*", "anna_lush=Anna Lush", "katzu=Katzu"], 0, 0, 0, 0]);
  const set = rowOf(draw(anna, "owner"));
  check("(o) K2 an OWNER seat, Anna's LoRA set: the select on Anna Lush, then the strength (placeholder 1, value 1) and the trigger (placeholder = the LoRA's, value hers) — editable",
    [/<option value="anna_lush" selected="">Anna Lush<\/option>/.test(set), /<input class="ch-field str tnum" aria-label="LoRA strength" inputMode="decimal" placeholder="1" value="1"\/>/.test(set),
      /<input class="ch-field trg" aria-label="trigger word" placeholder="anna lush" maxLength="200" value="anna lush"\/>/.test(set), count(set, "disabled"), /data-lora="([^"]+)"/.exec(set)?.[1] ?? null],
    [true, true, true, 0, "anna_lush"]);
  const mNone = draw(elena, "member");
  const mSet = rowOf(draw({ ...anna, lora_strength: 0.8, lora_trigger: "anna lush, film" }, "member"));
  // REPIN (any seat): a member's sheet = an owner's (was: no row when none, the row disabled ×3 with the owner words as its title when set)
  check("(o) K2 a MEMBER seat (Daniel's own in the team): the same editable row — no LoRA → the row under Gender (None picked, no fields); one set → the select and both fields enabled, no title, no line; the markup = an owner's",
    [count(mNone, 'data-testid="character-lora"'), labelsOf(mNone).slice(0, 5), rowOf(mNone) === nr, count(mSet, "disabled"), count(mSet, "title="), /value="0\.8"/.test(mSet), /value="anna lush, film"/.test(mSet), count(mSet, 'class="hint"'),
      rowOf(draw(anna, "member")) === set],
    [1, ["Name", "Thumbnail", "Gender", "LoRA", "Defaults for her videos"], true, 0, 0, true, true, 0, true]);
  check("(o) K2 SET_COPY: the row's words (LoRA · None · the two fields' names · the toast's title)", [SET.lora, SET.loraNone, SET.loraStrength, SET.loraTrigger, SET.loraRefused],
    ["LoRA", "None", "LoRA strength", "trigger word", "The LoRA could not be saved"]);
  const setSrc = readFileSync("src/components/characters/CharacterSettings.tsx", "utf8");
  check("(o) K2 the writes: a pick → PATCH { lora: { name, strength } } (None → lora null) at once; strength / trigger on blur; a refusal toasts (the page's idiom) — patch(…, SET_COPY.loraRefused)",
    [/await patch\(\{ lora: name \? \{ name, strength: cur\.lora_strength \} : null \}, SET_COPY\.loraRefused\);/.test(setSrc), /onBlur=\{\(\) => void saveStrength\(\)\}/.test(setSrc), /onBlur=\{\(\) => void saveTrigger\(\)\}/.test(setSrc),
      /if \(refusedTitle\) toast\(\{ title: refusedTitle, detail: error \}\);/.test(setSrc), /useTeam|disabled=\{member\}|loraOwnerOnly/.test(setSrc)],
    [true, true, true, true, false]); // REPIN (any seat): no role read, no disabling (was: the member flag from useTeam().role)
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
