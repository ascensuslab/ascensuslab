// Trending UI golden (slice U6, 2026-10-12; round 9 "Trending as the hub", slice H1, 2026-10-14 —
// design/handoff-trending-2026-10-14/CHANGES.md §1 §3 §6 §7 §8, reference-data/trending-filters.json; round 7 CHANGES §9,
// docs/HAIRLINE_PLAN.md D14; src/components/trending/trendingModel.ts): offline, pure.
//   (a) the resolution rule — own names, the profile's names, no names, an unknown name, two characters → the first,
//       case-insensitive; the stand-in name before agency_names; the profile reel's copy; a profile's For
//   (b) recreated — our mark (run id), the agency mirror, nothing
//   (c) the tile: its five marks (region, duration, network, our character, Done / Queued — Queued from item.copies),
//       the tooltips, under the media (handle, Open original · host, the caption), the library's, the phone's
//   (d) the lightbox Status + Info rows (separate fields)
//   (e) per character: Status (To do / Done / All; All characters = the agency's), the counts, the meta
//   (f) the filter row: every control's markup and words, the URL (every parameter, the json's examples, round trips)
//   (h) Profiles as cards: the lines, For / No character yet, Open library, no Follow; the filter
//   (i) a profile's library: Reels · n ∣ Posts · n ∣ Highlights · n, To do ∣ Done ∣ All (All by default), its URL
//   (j) the strings, verbatim from CHANGES
//   (g) the agency's models / profile_models pass through readItem / readProfile; the Type switch
//   (k) Select mode (slice H3 — CHANGES §2, §4 "Queued", §7, §8; plan calls 1 + 6): the toggle, the tiles in the mode
//       (checkbox, ring, carousels unselectable), the set bar's words (incl. `· 1 hidden`), Select all / Clear, the
//       estimate, the queued patch, the phone's summary + action bar, the toast
//   (n) AR3 (2026-10-24) Recreate … with Qwen: what a library may pick (reels + posts whose slide 1 is a picture), the set
//       split (posts / skipped reels), the verb's words (n, "1 reel skipped", "reels go through Video", the price), the set
//       bar (the Posts tab: the black Recreate + Copy as a text verb; the Reels tab: Recreate as a text verb), the phone's
//       bar (the black Recreate in place of Copy, Clear counting the whole set), the tiles (a post pickable with canPick),
//       her pictures for Qwen 2.1, the default character, the price fold (n × Qwen 2.1 + n × Gemini 3.8 Flash, "estimated"),
//       the run body (ONE run of builtin:image, one item per post, concurrency ≤ 3, no prompt), the sheet's markup
//   (o) HS1 (2026-10-25) press and hold (src/lib/ui/useHold.ts — the machine itself: feed:ui-golden (r)): what a tile's
//       hold does (holdAction with the tile's own rule): the Trending tab — a reel enters, a carousel nothing; a library —
//       a picture-first post enters, a post opening on a video nothing; a view without the mode (no onHold —
//       Highlights) nothing; in the mode the toggle; the tile's markup byte-identical with or without onHold
//   (p) SP1 (2026-10-25) drag to keep selecting (the machine itself: feed:ui-golden (u)): what a paint from a tile sets
//       (paintAction with the tile's own rule — a reel picks, a picked reel unpicks, a carousel on the Trending tab and a
//       view without the mode paint nothing, a library's post picks); setPickOf (in / out with its row, unchanged = the
//       same picks); a paint on the Trending tab end to end (the reel pressed + two entered, the carousel skipped, a
//       reel entered twice set once → `3 selected`; an unpick paint; the last unpicked → out of the mode); the tile's and
//       the grid's markup identical with / without the paint; TrendingPage's wiring (the mode = a non-empty set of this
//       view, Clear = Done, the paint only where the view has the mode); the Saved drag guard in the tile
//   (q) PI1 (2026-10-28) a picture of a post by itself: every slide of a post carries `post` (id, index 0-based, of — a
//       single photo too; a reel none), a picture tile's corner `{slide + 1}/{N}` and its own file, the Saved entry's
//       lightbox items (a picture = ONE item keyed "pic:<id>#<n>", its id the address, "Picture 2 of 4 in the post" first;
//       a whole post = its slides as Trending walks them), the keys' mapping (entryOfLbKey / lbKeyOfEntry)
//   (r) SR3 (Studio round 11, 2026-10-31 — CHANGES §4, RULE-actions.md): a set's shape (reels · posts · Saved's pictures ·
//       outputs; the main kind, the ties), its words; Where they go — every line of §4.3's table verbatim (all reels; 5 reels
//       + 2 posts) and the same rule for the undrawn shapes (all photos → Image, all posts → Carousel, one of each, posts in
//       the majority, outputs only); the panel's view (title, sub, states, the line, Open's label, the note, the dock); Open's
//       address (the bulk, one reel, one photo / post); For's default; the H4 store's `dest`; the set bar per the rule
//       (the pills, the tooltips with the count, Do in the Studio — no price, off at .4 —, Done; Saved's verbs; the phone's
//       bar); the panel rendered (desktop, mixed, collapsed, the phone's sheet); the CSS values; the pages' wiring
//                                                                       npm run trending:ui-golden   (exit 0 = N/N OK)
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readItem, readProfile } from "@/lib/trending/shape";
import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";
import {
  ADDED_PROFILES,
  addedByOf,
  addedTagOf,
  savedAddedTagOf,
  savedTagOf,
  addedChoices,
  ageShort,
  agencyIndex,
  characterOfProfile,
  characterOfReel,
  countsOf,
  filterBadge,
  filterRows,
  hostOf,
  isDoneFor,
  lbItemOf,
  libRows,
  libSearch,
  markOf,
  NETWORK_ORDER,
  ourCharactersOf,
  profileCardOf,
  profileIndex,
  profilePasses,
  profSearch,
  readTrUrl,
  reelRowsOf,
  regionsOf,
  shortName,
  SPEAKER_PATH,
  statusOf,
  statusOfRow,
  tileOf,
  todoCount,
  TR_COLS,
  TR_COLS_DEFAULT,
  TR_COPY,
  TR_DEFAULTS,
  TR_DEFAULT_SORT,
  trSearch,
  type MarkLite,
  type ReelRow,
  type TrFilters,
} from "@/components/trending/trendingModel";
import TrendingReelsMod, { ReelTileView } from "@/components/trending/TrendingReels";
import { ProfileCards } from "@/components/trending/TrendingProfiles";
import * as TFilter from "@/components/trending/TrendingFilter";
import { readFileSync } from "node:fs";
import { usesOf } from "@/lib/originals";
import { madeOfItems, mergeMade, readMadeById, runsOfItems } from "@/lib/trending/made";
import { CharacterChips, Count, Seg, networkOpts, regionOpts } from "@/components/trending/TrendingFilter";
import { ActionSetBar, PhoneActionBar, PhoneSelSummary, ToolsTrending, downloadChunksOf } from "@/components/trending/TrendingSelect";
import * as RC from "@/components/trending/recreateModel";
import * as RSheet from "@/components/trending/RecreateSheet";
import { definition as IMAGE_DEF } from "@/lib/workflows/builtins/image";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { MODELS } from "@/lib/llm-models";
import { SWAP_NO_FACE } from "@/lib/swapGraph";
import { SWAP_DO } from "@/lib/characterSwap/video";
import { NEON_VIDEO_OFF } from "@/lib/reels/definition";
import type { CharacterWithAssets } from "@/lib/characters";
import { selectable, selectAllOf, setBarOf, setCharacterOf, setIdsText, setEstimateFallback, setPickOf, toggleOf, withCopies } from "@/components/trending/trendingModel";

let pass = 0;
let fail = 0;
const count = (html: string, needle: string) => html.split(needle).length - 1;
/** CT4 (2026-12-05): the shared set bars' buttons carry hover tips (data-tip / data-tip-say); the markup pins read them without */
const noTips = (html: string) => html.replace(/ data-tip(?:-say)?="[^"]*"/g, "");
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}

// our characters (CHANGES §9's mock: Elena/Valentine = "Valentine" + "Elsa", Isabelle = "Belle"; Aria before phase-aq)
const chars = ourCharactersOf([
  { id: "c-elena", name: "Elena/Valentine", avatar: "https://storage.realstagram.ai/e.jpg", agency_names: ["Valentine", "Elsa"] },
  { id: "c-isa", name: "Isabelle", avatar: null, agency_names: ["Belle"] },
  { id: "c-aria", name: "Aria", avatar: null },
]);
const index = agencyIndex(chars);

const prof = (handle: string, models: string[] | undefined, over: Partial<TrendingProfile> = {}): TrendingProfile => ({
  handle,
  name: handle.split(".")[0],
  avatar_url: null,
  network: "instagram",
  country: "FR",
  reel_count: 48,
  post_count: 0,
  last_check_at: null,
  status: "ready",
  expected_count: null,
  ...(models ? { models } : {}),
  ...over,
});
const profiles = [prof("lena.moves", ["Valentine"]), prof("studio.amelie", ["Belle"]), prof("jules.fit", [], { country: "UK" }), prof("nightshift.nora", ["Elsa"], { network: "tiktok", country: "US" })];
const pi = profileIndex(profiles);

const item = (id: string, over: Partial<TrendingItem> = {}): TrendingItem => ({
  id,
  type: "reel",
  network: "instagram",
  country: "FR",
  status: "todo",
  author_handle: "@lena.moves",
  original_url: "",
  caption: null,
  tags: [],
  model: null,
  models: [],
  models_done: [],
  added_by: { id: "", name: "—" },
  created_at: "2026-10-10T10:00:00.000Z",
  updated_at: "2026-10-10T10:00:00.000Z",
  media: [{ kind: "video", url: "https://cdn.agency.example/r.mp4", poster_url: "https://cdn.agency.example/r.jpg", width: 0, height: 0, duration_seconds: 12, bytes: null, content_type: "video/mp4" }],
  ...over,
});
const ch = (it: TrendingItem) => characterOfReel(it, index, pi)?.name ?? null;

// (a) the resolution rule
check("(a) own name wins over the profile's", ch(item("r1", { models: ["Belle"] })), "Isabelle");
check("(a) no own names → the profile's names", ch(item("r2")), "Elena/Valentine");
check("(a) no names at all (profile unassigned) → nothing", ch(item("r3", { author_handle: "@jules.fit" })), null);
check("(a) an unknown name → nothing (looks like no name)", ch(item("r4", { models: ["Mila"], author_handle: "@jules.fit" })), null);
check("(a) an unknown own name does NOT fall back to the profile's", ch(item("r4b", { models: ["Mila"] })), null);
check("(a) two characters → the first match", ch(item("r5", { models: ["Belle", "Elsa"] })), "Isabelle");
check("(a) two characters, other order → the first match", ch(item("r5b", { models: ["Mila", "Elsa", "Belle"] })), "Elena/Valentine");
check("(a) case-insensitive", ch(item("r6", { models: ["vALENTINE"] })), "Elena/Valentine");
check("(a) several names of one character → it, once", ch(item("r6b", { models: ["Elsa", "Valentine"] })), "Elena/Valentine");
check("(a) before agency_names: the character's own name stands in", ch(item("r7", { models: ["aria"] })), "Aria");
check("(a) a profile reel's profile_models (own models empty)", ch(item("r8", { author_handle: "@x.unknown", profile_models: ["Belle"] })), "Isabelle");
check("(a) the profile by network + handle (TikTok)", ch(item("r9", { author_handle: "@nightshift.nora", network: "tiktok" })), "Elena/Valentine");
check("(a) the profile's For", profiles.map((p) => characterOfProfile(p, index)?.name ?? null), ["Elena/Valentine", "Isabelle", null, "Elena/Valentine"]);
check("(a) a profile with no models field → nothing", characterOfProfile(prof("old.answer", undefined), index), null);

// (b) recreated
const RUN = "fde5da06-1561-40dd-895b-802e50eb08f7";
const marks: MarkLite[] = [
  { source_key: "post:instagram:DPx3kQ2jA7b", character_id: "c-elena", run_id: RUN, marked_at: "2026-10-11T10:00:00Z", handle: "lena.moves", network: "instagram" },
  { source_key: "trending:-100:7", character_id: "c-isa", run_id: null, marked_at: "2026-10-11T09:00:00Z", handle: null, network: null },
];
const rows = reelRowsOf(
  [
    item("profile:instagram:DPx3kQ2jA7b", { tags: ["grwm", "gymtok", "ootd"], views: 4_100_000 } as Partial<TrendingItem>),
    item("-100:7", { models: ["Belle"], network: "tiktok", country: "US" }),
    item("-100:8", { models_done: ["elsa"], author_handle: "@jules.fit", country: "UK", created_at: "2026-09-01T00:00:00.000Z" }),
    item("-100:9", { author_handle: "@jules.fit", network: "other" }),
  ],
  chars,
  profiles,
  marks,
);
check("(b) our mark with a run → done, run fde5", rows[0].recreated, { done: true, run: "fde5" });
check("(b) our mark without a run → done, no run", rows[1].recreated, { done: true, run: null });
check("(b) the agency mirror (models_done, case-insensitive) → done", rows[2].recreated, { done: true, run: null });
check("(b) nothing → not recreated", rows[3].recreated, { done: false, run: null });

// (c) the tile
const RUN_Q = "a41c09e2-0000-4000-8000-000000000001";
const RUN_D = "b07e1111-0000-4000-8000-000000000002";
const qRows = reelRowsOf(
  [
    item("-100:20", { original_url: "https://www.instagram.com/reel/DPx3/", caption: "first match of the season,\nforgot how to walk in these", media: [{ kind: "video", url: "https://cdn.agency.example/q.mp4", poster_url: null, width: 0, height: 0, duration_seconds: 15, bytes: null, content_type: "video/mp4" }], copies: [{ character_id: "c-elena", run_id: RUN_Q, status: "queued" }] }),
    item("-100:21", { network: "tiktok", country: "US", original_url: "https://www.tiktok.com/@x/video/1", copies: [{ character_id: "c-elena", run_id: RUN_D, status: "done" }, { character_id: "c-isa", run_id: RUN_Q, batch_id: "c0de0000-0000-4000-8000-000000000003", status: "queued" }] }),
    item("-100:22", { type: "carousel", media: [rows[0].item.media[0], rows[0].item.media[0], rows[0].item.media[0], rows[0].item.media[0]] }),
    item("-100:23", { copies: [{ character_id: "c-elena", run_id: RUN_D, status: "failed" }] }),
  ],
  chars,
  profiles,
  // Daniel (2026-10-14 evening): Done is a MARK, set by hand — -100:21 is Done for Elena by its mark, not by its settled copy
  [{ source_key: "trending:-100:21", character_id: "c-elena", run_id: RUN_D, marked_at: "2026-10-12T10:00:00Z", handle: null, network: null }],
);
// a settled copy and NO mark: never Done (the rule pinned on its own row, outside the counted fixture)
const settledOnly = reelRowsOf([item("-100:26", { copies: [{ character_id: "c-elena", run_id: RUN_D, status: "done" }] })], chars, profiles, [])[0];
const elena = chars[0];
const isa = chars[1];
const tq = tileOf(qRows[0], elena, chars);
check("(c) tile: region · duration · network · our chip · Queued (from copies)", [tq.region, tq.corner, tq.platform, tq.chip?.name, tq.mark], ["FR", "0:15", "instagram", "Elena/Valentine", { kind: "queued", tip: "Queued in run a41c, for Elena/Valentine" }]);
check("(c) tile: under the media — handle, host (no www.), the caption on one line", [tq.handle, tq.host, tq.href, tq.caption, tq.aria], ["@lena.moves", "instagram.com", "https://www.instagram.com/reel/DPx3/", "first match of the season, forgot how to walk in these", "Open @lena.moves"]);
// DONE-GONE (2026-12-20, CRM Trend Hub §8): a Done mark (by hand) no longer shows on the tile — the rule stays internal
check("(c) DONE-GONE a reel Done by a MARK shows no mark on its tile", tileOf(qRows[1], elena, chars).mark, null);
check("(c) a settled copy alone is NOT Done (Daniel: Done only by hand) — no mark, To do, for the character and under All", [tileOf(settledOnly, elena, chars).mark, isDoneFor(settledOnly, elena), statusOfRow(settledOnly, elena), markOf(settledOnly, null, chars), isDoneFor(settledOnly, null)], [null, false, "todo", null, false]);
check("(c) Queued for another character: its batch's run named", tileOf(qRows[1], isa, chars).mark, { kind: "queued", tip: "Queued in run c0de, for Isabelle" });
check("(c) under All characters: Queued (any of ours); a Done mark alone → none (DONE-GONE)", [tileOf(qRows[1], null, chars).mark?.kind, markOf({ ...qRows[1], item: { ...qRows[1].item, copies: [{ character_id: "c-elena", run_id: RUN_D, status: "done" }] } }, null, chars)], ["queued", null]);
check("(c) a failed copy is neither (the tile drops back to plain)", [tileOf(qRows[3], elena, chars).mark, isDoneFor(qRows[3], elena)], [null, false]);
check("(c) no copies field → never Queued (until H2 fills it); a Done reel → no mark (DONE-GONE)", [tileOf(rows[3], elena, chars).mark, tileOf(rows[0], elena, chars).mark], [null, null]);
check("(c) a carousel: 1/N top-right, 3:4", [tileOf(qRows[2], null, chars).corner, tileOf(qRows[2], null, chars).carousel], ["1/4", true]);
check("(c) no length → no corner", tileOf(reelRowsOf([item("-100:24", { media: [{ ...rows[0].item.media[0], duration_seconds: null }] })], chars, profiles, [])[0], null, chars).corner, null);
check("(c) the phone's chip: the short name, its tooltip the full one", [tileOf(qRows[0], elena, chars, { phone: true }).chip?.name, tileOf(qRows[0], elena, chars, { phone: true }).chip?.tip, shortName("Elena/Valentine"), shortName("Aria")], ["Elena", "For Elena/Valentine", "Elena", "Aria"]);
check("(c) the library: no chip, the date", [tileOf(qRows[0], elena, chars, { library: true }).chip, tileOf(qRows[0], elena, chars, { library: true }).date], [null, "2026-10-10"]);
check("(c) hosts", [hostOf("https://www.tiktok.com/@x/video/1"), hostOf("https://t.me/c/1/2"), hostOf(""), hostOf("not a url")], ["tiktok.com", "t.me", "", ""]);
const tileHtml = (r: ReelRow, o: { phone?: boolean; library?: boolean; c?: typeof elena | null } = {}) =>
  renderToStaticMarkup(
    h(ReelTileView, {
      t: tileOf(r, o.c === undefined ? elena : o.c, chars, { phone: o.phone, library: o.library }),
      id: r.item.id,
      media: { kind: "video", url: r.item.media[0].url, poster_url: r.item.media[0].poster_url },
      square: false,
      phone: !!o.phone,
      open: false,
      library: !!o.library,
    }),
  );
const m0 = tileHtml(qRows[0]);
check("(c) markup: a cell, the media a button 9:16 labelled 'Open @handle'", /^<div class="tr-cell" data-id="-100:20"><button type="button" class="tr-tile" data-id="-100:20" style="aspect-ratio:9 \/ 16" aria-label="Open @lena.moves">/.test(m0), true);
check("(c) markup: the five marks on the media", [/class="tr-rg">FR 🇫🇷</.test(m0), /class="tr-dur">0:15</.test(m0), /class="tr-pf" title="Instagram"/.test(m0), /class="tr-ch" title="For Elena\/Valentine"/.test(m0), /class="tr-mark queued" title="Queued in run a41c, for Elena\/Valentine">.*Queued<\/span>/.test(m0)], [true, true, true, true, true]);
check("(c) markup: DONE-GONE no Done white mark", /class="tr-mark done"/.test(tileHtml(qRows[1])), false);
check("(c) markup: under the media — handle, ↗ Open original · host (a new tab), the caption", [/<span class="hd">@lena\.moves<\/span>/.test(m0), /<a class="og" href="https:\/\/www\.instagram\.com\/reel\/DPx3\/" target="_blank" rel="noopener noreferrer">.*Open original<span class="host">· instagram\.com<\/span><\/a>/.test(m0), /<span class="cap">first match of the season, forgot how to walk in these<\/span>/.test(m0)], [true, true, true]);
const pm = tileHtml(qRows[0], { phone: true });
check("(c) phone markup: no host, the short chip name", [/class="host"/.test(pm), /<span class="nm">Elena<\/span>/.test(pm)], [false, true]);
const lm = tileHtml(qRows[1], { library: true });
check("(c) library markup: no chip; caption 2 lines; the date · ↗ · ↓ — no done check (DONE-GONE)", [/class="tr-ch"/.test(lm), /class="cap2"/.test(lm), /<span class="dt">2026-10-10<\/span>/.test(lm), /class="ok"/.test(lm), /aria-label="Open original"/.test(lm), /aria-label="Download original"/.test(lm), /class="tr-mark done"/.test(lm)], [false, true, true, false, true, true, false]);
check("(c) library markup: Queued stays on the media", /class="tr-mark queued"/.test(tileHtml(qRows[0], { library: true })), true);
check("(c) markup: the agency's names never show", [/Valentine"|>Valentine</.test(m0.replace(/Elena\/Valentine/g, "")), /Belle|Elsa/.test(tileHtml(rows[1]))], [false, false]);

// (d) the lightbox
// DONE-GONE (2026-12-20): no "recreated" words (they read the Done marks) — the phone caption names the character
check("(d) DONE-GONE the caption's line: For the character, else nothing", [statusOf(rows[0]), statusOf({ character: chars[1] }), statusOf(rows[3]), statusOf({ character: null })], ["For Elena/Valentine", "For Isabelle", "", ""]);
const lb = lbItemOf(rows[0]);
check("(d) Info rows, each a field", lb.info, [
  { label: "Platform", value: "Instagram", glyph: lb.info[0].glyph },
  { label: "Region", value: "France 🇫🇷" },
  { label: "Views", value: "4.1M" },
  { label: "Tags", value: "#grwm #gymtok #ootd" },
]);
// LT1 REPIN (2026-11-04, Daniel: "rename the trending to 'Trending Hub'"): the second line names the page
check("(d) the item: the reel id, @handle, On Trending, the original, 9:16", [lb.id, lb.name, lb.sub, lb.url, lb.ratio, lb.video, lb.seconds, lb.link], ["profile:instagram:DPx3kQ2jA7b", "@lena.moves", "On Trending Hub", "https://cdn.agency.example/r.mp4", "9:16", true, 12, null]);
check("(d) the reel's poster rides on the item (no mp4 probe in the strips)", lb.poster, "https://cdn.agency.example/r.jpg");
check("(d) the Platform row carries the logo for the phone", [lb.info[0].glyph?.startsWith("M7 3h10"), lbItemOf(rows[3]).info[0].glyph], [true, undefined]);
check("(d) the phone caption", lb.caption, { glyph: lb.info[0].glyph, platform: "Instagram", handle: "@lena.moves", views: "4.1M", avatar: "https://storage.realstagram.ai/e.jpg", status: "For Elena/Valentine" });
check("(d) the phone caption without views / character", [lbItemOf(rows[3]).caption?.views, lbItemOf(rows[3]).caption?.avatar, lbItemOf(rows[3]).caption?.status], [null, null, ""]);
check("(d) no views / no tags → those rows left out; no Status row (DONE-GONE)", lbItemOf(rows[3]).info.map((r) => r.label), ["Platform", "Region"]);

// (e) per character: Status, the counts, the meta
check("(e) Status: To do = not marked for the chosen one; a mark / the mirror / retired = Done; a settled copy alone = To do", [statusOfRow(rows[0], elena), statusOfRow(rows[1], elena), statusOfRow(rows[1], isa), statusOfRow(rows[2], elena), statusOfRow(qRows[1], elena), statusOfRow({ ...rows[3], item: { ...rows[3].item, status: "done" } }, isa), statusOfRow(settledOnly, elena)], ["done", "todo", "done", "done", "done", "done", "todo"]);
// HD1 (2026-12-19): under All characters, Done = retired, any of our Done marks, or made for anyone
check("(e) HD1 under All characters: retired, any of our marks or made = Done", [statusOfRow(rows[3], null), statusOfRow({ ...rows[3], item: { ...rows[3].item, status: "done" } }, null), statusOfRow(rows[0], null), statusOfRow({ ...rows[3], made: [""] }, null)], ["todo", "done", "done", "done"]);
check("(e) HD1 made: Done for the character it was made for (or anyone under All), To do for another", [statusOfRow({ ...rows[3], made: [isa.id] }, isa), statusOfRow({ ...rows[3], made: [isa.id] }, elena), statusOfRow({ ...rows[3], made: [""] }, elena), statusOfRow({ ...rows[3], made: [isa.id] }, null)], ["done", "todo", "todo", "done"]);
check("(e) HD1 reelRowsOf carries the made of its items only", [reelRowsOf([rows[3].item], [elena, isa], null, [], { [rows[3].item.id]: [isa.id], other: [""] })[0].made, reelRowsOf([rows[3].item], [elena, isa], null, [], {})[0].made], [[isa.id], undefined]);
{
  // HD1: made = the ✦ badge's runs (runsOf over the whole item) with a finished output; the characters they were made for
  const u = usesOf([
    { id: "r1", at: "2026-12-03T00:00:00Z", originals: ["-100:20#0"], character: isa.id },
    { id: "r2", at: "2026-12-02T00:00:00Z", originals: ["-100:21#0", "-100:20#0"], character: null },
    { id: "r3", at: "2026-12-01T00:00:00Z", originals: ["-100:23#0"], character: elena.id },
  ]);
  const its = [{ id: "-100:20", original_url: "" }, { id: "-100:21", original_url: "" }, { id: "-100:23", original_url: "" }, { id: "-100:9", original_url: "" }];
  check("(e) HD1 runsOfItems: every run that used one of them, once", runsOfItems(its, u).sort(), ["r1", "r2", "r3"]);
  check("(e) HD1 madeOfItems: only runs with a finished output count; their characters, '' for none", madeOfItems(its, u, new Map([["r1", 2], ["r2", 1], ["r3", 0]])), { "-100:20": [isa.id, ""], "-100:21": [""] });
  check("(e) HD1 the answer's made read back and merged", [readMadeById({ a: ["x"], b: "no", c: [1] }), readMadeById(null), mergeMade({ a: ["x"] }, { b: [""] })], [{ a: ["x"] }, {}, { a: ["x"], b: [""] }]);
}
const all = [...rows, ...qRows];
const F = (f: Partial<TrFilters>) => ({ ...TR_DEFAULTS, ...f });
// TB4: Trending is the default Sort — these pin the filters on Newest
const ids = (f: Partial<TrFilters>, c: typeof elena | null = elena) => filterRows(all, F({ sort: "newest", status: "todo", ...f }), c).map((r) => r.item.id);
check("(e) To do for Elena/Valentine (reels only, newest first; the id breaks a tie)", ids({}), ["-100:20", "-100:23", "-100:7", "-100:9"]);
check("(e) Done for Elena/Valentine", ids({ status: "done" }), ["-100:21", "profile:instagram:DPx3kQ2jA7b", "-100:8"]);
check("(e) All", ids({ status: "all" }).length, 7);
check("(e) To do · n = the rows every other filter leaves that are to do", [todoCount(all, F({ status: "todo" }), elena), todoCount(all, F({ status: "done" }), elena), todoCount(all, F({ network: "tiktok" }), elena)], [4, 4, 1]);
check("(e) region · network · tags · added by", [ids({ status: "all", country: "UK" }), ids({ status: "all", network: "tiktok" }), ids({ status: "all", tags: ["ootd"] }), ids({ status: "all", addedBy: "Mia" })], [["-100:8"], ["-100:21", "-100:7"], ["profile:instagram:DPx3kQ2jA7b"], []]);
check("(e) carousels", ids({ type: "carousel", status: "all" }), ["-100:22"]);
const c = countsOf(rows, Date.parse("2026-10-12T12:00:00Z"));
check("(e) the meta (this week; DONE-GONE: no recreated count)", TR_COPY.meta(c.tracked), "3 reels tracked this week");
check("(e) the profiles meta", TR_COPY.profilesMeta(9), "9 profiles the agency follows");
check("(e) the count", [TR_COPY.count(20), TR_COPY.count(1), TR_COPY.count(3, "carousel"), TR_COPY.profilesCount(9)], ["20 reels", "1 reel", "3 carousels", "9 profiles"]);
const ab = (id: string) => addedByOf({ added_by: { id, name: id } });
check("(e) Added by: a member, a followed profile", [ab("Adam"), ab("profile:@lena.moves"), ab("—")], [{ key: "Adam", label: "Adam" }, { key: "profile:@lena.moves", label: "Followed profile @lena.moves" }, null]);
check("(f) the tile's who-added tag: a member's first name and the day, a followed profile's @handle (no date known: none), nobody → none; the library has none", [addedTagOf({ added_by: { id: "u-adam", name: "Adam Smith" }, created_at: "2026-11-27T12:00:00Z" }), addedTagOf({ added_by: { id: "profile:@lena.moves", name: "profile:@lena.moves" }, created_at: "" }), addedTagOf({ added_by: { id: "", name: "—" }, created_at: "2026-11-27T12:00:00Z" }), tileOf(reelRowsOf([item("t1", { added_by: { id: "Adam", name: "Adam" } })], chars, profiles, [])[0], null, chars, { library: true }).by], [{ name: "Adam", date: "27 Nov", tip: "Added by: Adam Smith · 27 Nov" }, { name: "@lena.moves", date: "", tip: "Added by: Followed profile @lena.moves" }, null, null]);
check("(f) Saved's tags: the top one only for a person, name only + the Trending mark (no followed profile, no date); the bookmark one = the saver and the save's day", [savedAddedTagOf({ added_by: { id: "u-adam", name: "Adam Smith" }, created_at: "2026-11-27T12:00:00Z" }), savedAddedTagOf({ added_by: { id: "profile:@lena.moves", name: "x" }, created_at: "2026-10-27T12:00:00Z" }), savedAddedTagOf({ added_by: { id: "f1", name: "Followed profile" }, created_at: "2026-10-27T12:00:00Z" }), savedTagOf("daniel", "2026-11-28T09:00:00Z"), savedTagOf(null, "2026-11-28T09:00:00Z")], [{ name: "Adam", date: "", tip: "Added to the Trending Hub by: Adam Smith", trending: true }, null, null, { name: "daniel", date: "28 Nov", tip: "Saved by daniel · 28 Nov" }, null]);
const abRows = reelRowsOf([item("a1", { added_by: { id: "Mia", name: "Mia" } }), item("a2", { added_by: { id: "profile:@lena.moves", name: "profile:@lena.moves" } }), item("a3", { added_by: { id: "Adam", name: "Adam" } }), item("a4", { added_by: { id: "Adam", name: "Adam" } })], chars, profiles, []);
check("(e) Added by choices: members by count, then the profiles; the phone's 'Followed profiles' = any", [addedChoices(abRows).map((a) => a.label), filterRows(abRows, F({ status: "all", addedBy: ADDED_PROFILES }), null).map((r) => r.item.id)], [["Adam", "Mia", "Followed profile @lena.moves"], ["a2"]]);

// (f) the filter row (Trending.dc.html values; the menus are AnchoredPop, not drawn)
const segHtml = renderToStaticMarkup(h(Seg, { label: "Type", opts: [{ key: "reel", label: "Reels", count: 22 }, { key: "carousel", label: "Carousels", count: 3 }], value: "reel", onPick: () => {} }));
check("(f) Type: 'Reels · 22' on ∣ 'Carousels · 3'", [/aria-pressed="true"[^>]*>Reels<span class="n">· 22<\/span>/.test(segHtml), /aria-pressed="false"[^>]*>Carousels<span class="n">· 3<\/span>/.test(segHtml)], [true, true]);
const netHtml = renderToStaticMarkup(h(Seg, { label: "Network", opts: networkOpts(NETWORK_ORDER), value: "all", onPick: () => {} }));
check("(f) Network: All · the TikTok glyph · the Instagram glyph (no words)", [...netHtml.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]), ["Network", "All networks", "TikTok", "Instagram"]);
check("(f) Network: logos, not words", [/>TikTok</.test(netHtml), /M14 3v11\.3/.test(netHtml), /M7 3h10/.test(netHtml)], [false, true, true]);
check("(f) Region: All · US · FR", [...renderToStaticMarkup(h(Seg, { label: "Region", opts: regionOpts(regionsOf(["FR", "US", "us"])), value: "all", onPick: () => {} })).matchAll(/data-key="([^"]+)"/g)].map((m) => m[1]), ["all", "US", "FR"]);
const statusHtml = renderToStaticMarkup(h(Seg, { label: "Status", opts: [{ key: "todo", label: "To do", count: 20 }, { key: "done", label: "Done", count: null }, { key: "all", label: "All", count: null }], value: "todo", onPick: () => {} }));
check("(f) Status: 'To do · 20' ∣ Done ∣ All", statusHtml.replace(/<[^>]+>/g, "|").split("|").filter(Boolean), ["To do", "· 20", "Done", "All"]);
// VT2 (2026-10-25 — Daniel's changes A and B; repinned: the row's Sound toggle and Select button are gone — the app's one
// volume in the floating control, the hover box / the hold enter Select mode; the speaker glyph pair stays, the control's)
check("(f) VT2 the row has no Sound and no Select any more (TrendingFilter exports neither)", ["SoundButton" in TFilter, "SelectButton" in TFilter], [false, false]);
check("(f) VT2 the speaker pair is the floating control's sound glyph (SPEAKER_PATH = ViewTools' VT_ICON)", [SPEAKER_PATH.on, SPEAKER_PATH.off], [
  "M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a7.5 7.5 0 0 1 0 11", "M4 9.5h4l5-4v13l-5-4H4z M17 9.5l5 5 M22 9.5l-5 5",
]);
check("(f) the count", renderToStaticMarkup(h(Count, { text: TR_COPY.count(20) })), '<span class="tr-count-r" data-control="count">20 reels</span>');
check("(f) the phone's Character chips", [[...renderToStaticMarkup(h(CharacterChips, { chars, value: "c-elena", onPick: () => {}, short: shortName })).matchAll(/data-character="([^"]+)"[^>]*>(?:<img[^>]*>|<i><\/i>)?([^<]+)</g)].map((m) => `${m[1]}=${m[2]}`)], [["all=All", "c-elena=Elena", "c-isa=Isabelle", "c-aria=Aria"]]);
// the URL (trending-filters.json)
const rd = (q: string, last: string | null = null) => readTrUrl(new URLSearchParams(q), last);
check("(e) DONE-GONE no Status: the URL's status / window ignored (an old link opens on All, All time)", [TR_DEFAULTS.status, rd("").tr.status, rd("status=todo").tr.status, rd("profile=lena.moves&status=done").lib.status, rd("view=content&status=todo").content.status, trSearch(TR_DEFAULTS).includes("status="), rd("window=week").tr.win, rd("profile=lena.moves&window=day").lib.win, rd("view=content&window=month").content.win], ["all", "all", "all", "all", "all", false, undefined, undefined, undefined]);
check("(f) URL: the defaults (Type Reels, Region All, Status All, Network All, no tags, Added by all)", rd("").tr, { ...TR_DEFAULTS });
check("(f) URL: Character = the last used when the URL names none; the URL's wins; 'all' = All characters", [rd("", "c-elena").tr.character, rd("character=c-isa", "c-elena").tr.character, rd("character=all", "c-elena").tr.character, rd("", "c-elena").characterGiven, rd("character=all").characterGiven], ["c-elena", "c-isa", null, false, true]);
check("(f) URL: the json's examples (DONE-GONE: status ignored)", [rd("status=todo&character=b990f6fe&country=FR").tr, rd("type=carousels&network=instagram&tag=%23ootd&tag=%23grwm").tr], [F({ character: "b990f6fe", country: "FR" }), F({ type: "carousel", network: "instagram", tags: ["ootd", "grwm"] })]);
check("(f) URL: status=done|all ignored · added_by · the old ?type=carousel", [rd("status=done").tr.status, rd("status=all").tr.status, rd("added_by=Adam").tr.addedBy, rd("added_by=profile%3A%40lena.moves").tr.addedBy, rd("type=carousel").tr.type], ["all", "all", "Adam", "profile:@lena.moves", "carousel"]);
check("(f) URL: each control → its parameter", [trSearch(F({})), trSearch(F({ type: "carousel" })), trSearch(F({ country: "US" })), trSearch(F({ status: "done" })), trSearch(F({ network: "tiktok" })), trSearch(F({ tags: ["grwm", "ootd"] })), trSearch(F({ character: "c-elena" })), trSearch(F({ addedBy: "Mia" }))], ["character=all", "type=carousels&character=all", "country=US&character=all", "status=done&character=all", "network=tiktok&character=all", "tag=grwm&tag=ootd&character=all", "character=c-elena", "character=all&added_by=Mia"]);
const full = F({ type: "carousel", country: "FR", status: "all", network: "instagram", tags: ["a", "b"], character: "c-isa", addedBy: "profile:@x" });
check("(f) URL: a round trip keeps every filter", rd(trSearch(full)).tr, full);
check("(f) URL: Sound is never in it", /sound/.test(trSearch(full)), false);
check("(f) the views: reels · profiles · a library (?profile=)", [rd("").view, rd("view=profiles").view, rd("scope=profiles").view, rd("profile=lena.moves").view, rd("profile=lena.moves&network=tiktok").profile], ["reels", "profiles", "profiles", "library", { handle: "lena.moves", network: "tiktok" }]);
check("(f) the phone's Filter badge (the filters off their defaults; a chosen character counts — the prototype's)", [filterBadge("reels", rd("")), filterBadge("reels", rd("character=c-elena")), filterBadge("reels", rd("status=todo&tag=x&country=US")), filterBadge("library", rd("profile=x&status=all")), filterBadge("profiles", rd("view=profiles&network=tiktok&country=US"))], [0, 1, 2, 0, 2]);
check("(f) the columns: 9 · 8 · 7 · 6 · 5 · 4, 6 by default", [TR_COLS, TR_COLS[TR_COLS_DEFAULT]], [[9, 8, 7, 6, 5, 4], 6]);

// (h) Profiles as cards
const NOW = Date.parse("2026-10-14T12:00:00Z");
const cardsIn = [prof("lena.moves", ["Valentine"], { name: "Lena Moreau", post_count: 12, last_check_at: "2026-10-14T11:00:00Z" }), prof("maya.daily", [], { network: "tiktok", country: "US", reel_count: 27, last_check_at: "2026-10-14T03:00:00Z" }), prof("jules.fit", undefined, { country: "US", reel_count: 19, post_count: 5, last_check_at: "2026-10-13T12:00:00Z" })];
const cards = cardsIn.map((p) => ({ profile: p, card: profileCardOf(p, index, NOW) }));
check("(h) the stats line: '{n} reels · {n} posts · last check {age}'", cards.map((c) => c.card.stats), ["48 reels · 12 posts · last check 1 h", "27 reels · 0 posts · last check 9 h", "19 reels · 5 posts · last check 1 d"]);
check("(h) '+n new' only when the agency's numbers say it (none today → left out)", [cards[0].card.fresh, profileCardOf(cardsIn[0], index, NOW, 1).fresh, profileCardOf(cardsIn[0], index, NOW, 0).fresh], [null, "+1 new", null]);
check("(h) one of each: 'reel', 'post'", TR_COPY.profileStats(1, 1, "12 h"), "1 reel · 1 post · last check 12 h");
check("(h) no last check → the part left out", profileCardOf(prof("x.y", []), index, NOW).stats, "48 reels · 0 posts");
check("(h) ages", [ageShort("2026-10-14T11:59:30Z", NOW), ageShort("2026-10-14T11:48:00Z", NOW), ageShort(null, NOW)], ["now", "12 min", null]);
check("(h) For / none", cards.map((c) => c.card.character?.name ?? null), ["Elena/Valentine", null, null]);
const cardHtml = renderToStaticMarkup(h(ProfileCards, { cards, onOpen: () => {} }));
check("(h) the card: network glyph + @handle + region; the name; For Elena/Valentine; No character yet; Open library", [/role="img" aria-label="Instagram".*<span class="h">@lena\.moves<\/span><span class="rg">FR 🇫🇷<\/span>/.test(cardHtml), /<span class="n">Lena Moreau<\/span>/.test(cardHtml), /<span class="cn">For Elena\/Valentine<\/span>/.test(cardHtml), (cardHtml.match(/<span class="no">No character yet<\/span>/g) ?? []).length, (cardHtml.match(/>Open library</g) ?? []).length], [true, true, true, 2, 3]);
check("(h) not ours: no Follow / Remove / Scrap Stories / Auto-follow", /Follow|Remove|Scrap|Auto-follow/.test(cardHtml), false);
check("(h) the filter: Network · Region · Character (For)", [cards.filter((c) => profilePasses(c.card, { network: "tiktok", country: null, character: null })).length, cards.filter((c) => profilePasses(c.card, { network: null, country: "US", character: null })).length, cards.filter((c) => profilePasses(c.card, { network: null, country: null, character: "c-elena" })).map((c) => c.card.handle)], [1, 2, ["lena.moves"]]);
check("(h) the URL", [profSearch({ network: "tiktok", country: "US", character: "c-elena" }), rd("view=profiles&network=tiktok&country=US&character=c-elena").prof, rd("view=profiles", "c-elena").prof.character], ["view=profiles&network=tiktok&country=US&character=c-elena", { network: "tiktok", country: "US", character: "c-elena" }, null]);

check("US1 the search: @handle (a leading @ ignored; a lone @ = none yet) or the name, case aside; with the other filters", [
  cards.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, q: "LENA" })).map((c) => c.card.handle),
  cards.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, q: "@ma" })).map((c) => c.card.handle),
  cards.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, q: "moreau" })).map((c) => c.card.handle),
  cards.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, q: "  " })).length,
  cards.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, q: "@" })).length,
  cards.filter((c) => profilePasses(c.card, { network: null, country: "US", character: null, q: "a" })).map((c) => c.card.handle),
], [["lena.moves"], ["maya.daily"], ["lena.moves"], 3, 3, ["maya.daily"]]);
check("US1 the search in the URL: q= both ways, absent when not typed; only on Profiles; the phone's badge counts it", [
  profSearch({ network: null, country: null, character: null, q: "lena" }),
  rd("view=profiles&q=lena").prof.q,
  "q" in rd("view=profiles").prof,
  "q" in rd("view=types&q=lena").prof,
  filterBadge("profiles", rd("view=profiles&q=lena")),
  filterBadge("profiles", rd("view=profiles&q=%20")),
], ["view=profiles&q=lena", "lena", false, false, 1, 0]);

// (i) a profile's library
check("(i) URL: Reels and All by default (like the agency); kind / character (status ignored — DONE-GONE)", [rd("profile=lena.moves").lib, rd("profile=lena.moves&kind=posts&status=todo&character=c-isa").lib, rd("profile=lena.moves&kind=highlights").lib.kind], [{ kind: "reels", status: "all", character: null }, { kind: "posts", status: "all", character: "c-isa" }, "highlights"]);
check("(i) the json's example + a round trip", [rd("profile=lena.moves&kind=reels&status=all").lib, libSearch({ handle: "lena.moves" }, { kind: "reels", status: "all", character: null }), libSearch({ handle: "lena.moves", network: "instagram" }, { kind: "posts", status: "done", character: "c-elena" })], [{ kind: "reels", status: "all", character: null }, "profile=lena.moves&character=all", "profile=lena.moves&network=instagram&kind=posts&status=done&character=c-elena"]);
const libHtml = renderToStaticMarkup(h(Seg, { label: "Library", opts: [{ key: "reels", label: "Reels", count: 48 }, { key: "posts", label: "Posts", count: 12 }, { key: "highlights", label: "Highlights", count: 0 }], value: "reels", onPick: () => {} }));
check("(i) the seg: 'Reels · 48' ∣ 'Posts · 12' ∣ 'Highlights · 0'", libHtml.replace(/<[^>]+>/g, "|").split("|").filter(Boolean), ["Reels", "· 48", "Posts", "· 12", "Highlights", "· 0"]);
check("(i) To do ∣ Done ∣ All per character", [libRows(all, { kind: "reels", status: "todo", character: "c-elena" }, elena).length, libRows(all, { kind: "reels", status: "done", character: "c-elena" }, elena).length, libRows(all, { kind: "reels", status: "all", character: null }, null).length], [5, 3, 8]);
check("(i) the summary lines (phone; DONE-GONE: no Status word)", [TR_COPY.libSummary("Elena/Valentine", 6), TR_COPY.libSummary(null, 9), TR_COPY.summary("Elena/Valentine", 20), TR_COPY.summary(null, 3, "carousel")], ["Elena/Valentine · 6", "All characters · 9", "For Elena/Valentine · 20 reels", "For all characters · 3 carousels"]);
check("(i) the crumb and the phone's pushed strip", [TR_COPY.crumbStats(48, 12), TR_COPY.libStats(48, 12)], ["· 48 reels · 12 posts", "48 reels · 12 posts"]);

// (j) the strings, verbatim from CHANGES
check("(j) the row", [TR_COPY.allTags, TR_COPY.allCharacters, TR_COPY.addedBy, TR_COPY.select, TR_COPY.reels, TR_COPY.carousels], ["All tags", "All characters", "Added by", "Select", "Reels", "Carousels"]);
check("(j) DONE-GONE no Status / To do / Done / Done-tip / Posted words left", ["status", "todo", "done", "doneTip", "window", "windowTip", "windowDay"].filter((k) => k in TR_COPY), []);
check("(j) the tile", [TR_COPY.queuedTip("a41c", "Elena/Valentine"), TR_COPY.openOriginal, TR_COPY.downloadOriginal, TR_COPY.queued], ["Queued in run a41c, for Elena/Valentine", "Open original", "Download original", "Queued"]);
check("(j) the cards + the library + the phone", [TR_COPY.forLine("Isabelle"), TR_COPY.noCharacter, TR_COPY.openLibrary, TR_COPY.fresh(2), TR_COPY.highlightsHint, TR_COPY.crumbBack, TR_COPY.followedProfiles, TR_COPY.anyone, TR_COPY.characterTip], ["For Isabelle", "No character yet", "Open library", "+2 new", "Highlights hold videos only.", "Profiles", "Followed profiles", "Anyone", "Character · whose Queued mark and made ✦ badge the tiles show"]);

// (g) the agency's fields pass through
const ri = readItem({ id: "profile:instagram:X1", type: "reel", network: "instagram", created_at: "2026-10-12T09:00:00Z", models: [], models_done: ["Elsa"], profile_models: ["Elsa", "Valentine"], media: [{ kind: "video", url: "https://a.example/x.mp4" }] });
check("(g) readItem: models / models_done / profile_models", [ri?.models, ri?.models_done, ri?.profile_models], [[], ["Elsa"], ["Elsa", "Valentine"]]);
check("(g) readItem without profile_models: no field", "profile_models" in (readItem({ id: "a1", type: "reel", network: "instagram", created_at: "2026-10-12T09:00:00Z", media: [{ kind: "video", url: "https://a.example/x.mp4" }] }) ?? {}), false);
check("(g) readProfile: models", readProfile({ handle: "profile_x", network: "instagram", models: ["Elsa", "Valentine"] })?.models, ["Elsa", "Valentine"]);
check("(g) readProfile without models: no field", "models" in (readProfile({ handle: "profile_x" }) ?? {}), false);

// (g) the Type switch (Daniel, 2026-10-13: Reels | Carousels)
{
  const car = { ...rows[0], item: { ...rows[0].item, id: "car-1", type: "carousel" as const, media: [rows[0].item.media[0], rows[0].item.media[0]] } };
  check("(g) the defaults ask for reels", TR_DEFAULTS.type, "reel");
  check("(g) reels only by default; Carousels → the carousel alone", [filterRows([...rows, car], F({ status: "all" }), null).every((r) => r.item.type === "reel"), filterRows([...rows, car], F({ type: "carousel", status: "all" }), null).map((r) => r.item.id)], [true, ["car-1"]]);
  check("(g) a carousel in the lightbox: one item per slide (key id#n past the first, the slide in the sub)", [lbItemOf(car).key, lbItemOf(car).sub, lbItemOf(car, (x) => x, 1).key, lbItemOf(car, (x) => x, 1).sub], ["car-1", "On Trending Hub · 1/2", "car-1#1", "On Trending Hub · 2/2"]); // LT1 REPIN: "Trending Hub"
}

// (k) Select mode and the set bar (H3)
{
  const strip = (x: string) => x.replace(/<svg.*?<\/svg>/g, "");
  // VT2 (repinned: the Select toggle is gone — Done leaves the mode): the words
  check("(k) VT2 Done's words", [TR_COPY.selectDone, TR_COPY.leaveSelectTip], ["Done", "Leave Select mode (esc)"]);
  check("(k) the words (CHANGES §2, §8)", [TR_COPY.selected(3), TR_COPY.selected(3, 1), TR_COPY.selected(2, 0), TR_COPY.selectNone, TR_COPY.selectNonePhone, TR_COPY.selectAll(20), TR_COPY.clear, TR_COPY.copySet(3), TR_COPY.copySet(1), TR_COPY.copySet(0)], [
    "3 selected", "3 selected · 1 hidden", "2 selected", "Click reels to select them", "Tap reels to select them", "Select all 20", "Clear", "Copy 3 reels…", "Copy 1 reel…", "Copy…",
  ]);

  // the tiles in the mode
  const selHtml = (r: ReelRow, on: boolean, o: { phone?: boolean } = {}) =>
    renderToStaticMarkup(
      h(ReelTileView, {
        t: tileOf(r, elena, chars, { phone: o.phone }),
        id: r.item.id,
        media: { kind: "video", url: r.item.media[0].url, poster_url: r.item.media[0].poster_url },
        square: false,
        phone: !!o.phone,
        open: false,
          library: false,
        select: true,
        selected: on,
      }),
    );
  const s0 = selHtml(qRows[0], false);
  const s1 = selHtml(qRows[0], true);
  check("(k) a tile in the mode: the cell marked, the checkbox (off), labelled 'Select @handle', pressed false", [/^<div class="tr-cell sel" data-id="-100:20">/.test(s0), /<span class="tr-chk" aria-hidden="true"><\/span>/.test(s0), /aria-label="Select @lena\.moves" aria-pressed="false"/.test(s0), /tr-ring/.test(s0)], [true, true, true, false]);
  check("(k) selected: the checkbox on with its tick, the 2 px ring, 'Unselect @handle', pressed true", [/<span class="tr-chk on" aria-hidden="true"><svg/.test(s1), /<span class="tr-ring" aria-hidden="true"><\/span>/.test(s1), /aria-label="Unselect @lena\.moves" aria-pressed="true"/.test(s1), /class="tr-tile on"/.test(s1)], [true, true, true, true]);
  check("(k) the mode keeps the marks (region, duration, Queued)", [/class="tr-rg">FR 🇫🇷</.test(s1), /class="tr-dur">0:15</.test(s1), /tr-mark queued/.test(s1)], [true, true, true]);
  const car = selHtml(qRows[2], true);
  check("(k) a carousel in the mode: dimmed (off), no checkbox, no ring, aria-disabled, still 'Open @handle'", [/^<div class="tr-cell sel off"/.test(car), /tr-chk/.test(car), /tr-ring/.test(car), /aria-label="Open @lena\.moves" aria-disabled="true"/.test(car)], [true, false, false, true]);
  check("(k) the phone's checkbox tick is 13 px (24 × 24 box in the css)", /<span class="tr-chk on" aria-hidden="true"><svg width="13"/.test(selHtml(qRows[0], true, { phone: true })), true);
  check("(k) out of the mode: no checkbox, no pressed state", [/tr-chk|aria-pressed/.test(tileHtml(qRows[0]))], [false]);

  // the set bar's model: a hidden pick stays selected (plan call 1), Select all = what the filters leave, Clear = all
  check("(k) selectable: reels with a video; carousels never", [selectable(qRows[0]), selectable(qRows[2]), selectable({ ...qRows[0], item: { ...qRows[0].item, media: [] } })], [true, false, false]);
  const shownE = filterRows(all, F({ status: "todo" }), elena); // To do for Elena: -100:20, -100:23, -100:7, -100:9
  const picked = new Set(["-100:7", "-100:20", "-100:21", "-100:22"]); // -100:21 is Done for Elena by its MARK (hidden by To do); -100:22 a carousel
  const b = setBarOf(picked, all, shownE);
  check("(k) the bar: the picks in grid order (newest first), the carousel left out, 1 hidden", [b.rows.map((r) => r.item.id), b.hidden, b.allN], [["-100:20", "-100:21", "-100:7"], 1, 4]);
  check("(k) the bar's line: '3 selected · 1 hidden'", TR_COPY.selected(b.rows.length, b.hidden), "3 selected · 1 hidden");
  check("(k) Select all: every selectable reel the filters leave, the hidden pick kept", [...selectAllOf(new Set(["-100:21"]), shownE)].sort(), ["-100:20", "-100:21", "-100:23", "-100:7", "-100:9"]);
  check("(k) Select all never takes a carousel", [...selectAllOf(new Set(), filterRows(all, F({ type: "carousel", status: "all" }), null))], []);
  check("(k) a click toggles", [[...toggleOf(new Set(["a"]), "b")], [...toggleOf(new Set(["a", "b"]), "a")]], [["a", "b"], ["b"]]);
  check("(k) nothing selected → the bar has no rows (Copy… disabled), Select all still counts", [setBarOf(new Set(), all, shownE).rows.length, setBarOf(new Set(), all, shownE).allN], [0, 4]);

  // the estimate before the dry run answers: seconds × $0.0612 + $0.01 per reel, 14 s cap (plan call 3)
  check("(k) the fallback estimate: 15 s (→ 14) + 11 s + 11 s", Math.round(setEstimateFallback([15, 11, 11]) * 10000) / 10000, Math.round((14 * 0.0612 + 0.01 + 2 * (11 * 0.0612 + 0.01)) * 10000) / 10000);
  check("(k) the fallback: no seconds → the prompt enhance alone; nothing → 0 (never shown)", [setEstimateFallback([0]), setEstimateFallback([])], [0.01, 0]);
  check("(k) the price's character = the sheet's default: shared For → the filter → the last used → the first", [
    setCharacterOf([qRows[0], qRows[1]], "c-isa", null, ["c-elena", "c-isa"]),
    setCharacterOf([qRows[0], rows[1]], "c-isa", null, ["c-elena", "c-isa"]),
    setCharacterOf([qRows[0], rows[1]], null, "c-aria", ["c-elena", "c-isa", "c-aria"]),
    setCharacterOf([qRows[0], rows[1]], "gone", null, ["c-elena", "c-isa"]),
  ], ["c-elena", "c-isa", "c-aria", "c-elena"]);

  // after Queue: the answered runs patched onto the loaded items → Queued at once; a stored run is never doubled
  const RUN_N = "d00d0000-0000-4000-8000-000000000004";
  const BATCH = "e1e10000-0000-4000-8000-000000000005";
  const patched = withCopies([rows[3].item, qRows[3].item], { [rows[3].item.id]: [{ character_id: "c-elena", run_id: RUN_N, batch_id: BATCH, status: "queued" }] });
  const pr = reelRowsOf(patched, chars, profiles, []);
  check("(k) the patch: Queued for the character, the batch named", [tileOf(pr[0], elena, chars).mark, tileOf(pr[1], elena, chars).mark], [{ kind: "queued", tip: "Queued in run e1e1, for Elena/Valentine" }, null]);
  const again = withCopies(patched, { [rows[3].item.id]: [{ character_id: "c-elena", run_id: RUN_N, batch_id: BATCH, status: "queued" }] });
  check("(k) the patch twice / the stored row back: one copy per run", again[0].copies?.length, 1);
  check("(k) no patch → the items untouched", withCopies([rows[0].item], {})[0] === rows[0].item, true);

  // the set bar's markup — SR3 follow-up repin (2026-10-31): H3's underlined bar (`Select all · Clear · Copy ids` + the
  // black `Copy {n} reels… ≈ $x`, its sheet-open line) is gone everywhere; the rule's bar (ActionSetBar) — (r) pins its
  // full markup; here: the line, Select all, Copy ids' text and no price
  const noop = () => {};
  const bar3 = noTips(renderToStaticMarkup(h(ActionSetBar, { n: b.rows.length, hidden: b.hidden, allN: b.allN, title: "3 reels", onSelectAll: noop, onClear: noop, tools: h(ToolsTrending, { n: 3, ids: setIdsText(b.rows), onSave: noop, onDownload: noop, busy: false }), canDo: true, onDo: noop, onDone: noop })));
  check("(k) the set bar: '3 selected · 1 hidden', Select all 4 (the icon's label), Copy 3 ids, the black Do in the Studio — no Copy {n} reels…, no price", [
    />3 selected · 1 hidden</.test(bar3), /aria-label="Select all 4"/.test(bar3), /aria-label="Copy 3 ids"/.test(bar3), /data-do-studio="true">/.test(bar3), /Copy 3 reels|≈ \$|data-copy-set/.test(bar3),
  ], [true, true, true, true, false]);
  // R1 addendum (2026-10-15): Copy ids = the set's agency ids, one a line, newest first (what get_trending_item {ids} takes)
  check("(k) R1 Copy ids: the joined text = the selected reels' ids, one per line, in the set's order", setIdsText(b.rows), "-100:20\n-100:21\n-100:7");
  check("(k) R1 Copy ids words: 'Copy ids' → 'Copied' (the lightbox's word)", [TR_COPY.copyIds, TR_COPY.copied], ["Copy ids", "Copied"]);

  // the phone: the summary line + the action bar
  check("(k) phone summary: '3 selected · 1 hidden' + 'Select all 4'", renderToStaticMarkup(h(PhoneSelSummary, { bar: b, onSelectAll: noop })), '<div class="tr-count sel" data-sel-summary="true"><span class="l" data-sel-line="true">3 selected · 1 hidden</span><button type="button" class="all" aria-disabled="false" data-select-all="true">Select all 4</button></div>');
  check("(k) VT2 phone summary + Done at its right end (the phone's way out — the hold enters)", renderToStaticMarkup(h(PhoneSelSummary, { bar: b, onSelectAll: noop, onDone: noop })), '<div class="tr-count sel" data-sel-summary="true"><span class="l" data-sel-line="true">3 selected · 1 hidden</span><button type="button" class="all" aria-disabled="false" data-select-all="true">Select all 4</button><button type="button" class="all done" data-select-done="true">Done</button></div>');
  check("(k) phone summary, nothing yet: 'Tap reels to select them'", />Tap reels to select them</.test(renderToStaticMarkup(h(PhoneSelSummary, { bar: setBarOf(new Set(), all, shownE), onSelectAll: noop }))), true);
  // SR3 follow-up repin: the phone's action bar is the rule's (PhoneActionBar — (r) pins it); Queue for a set and its
  // Queued toast are retired (the lightbox's one-reel sheet shows its own queued line)
  const pbar = strip(renderToStaticMarkup(h(PhoneActionBar, { tools: h(ToolsTrending, { phone: true, n: 3, ids: setIdsText(b.rows), onSave: noop, onDownload: noop, busy: false }), canDo: true, onDo: noop })));
  check("(k) phone action bar: the glass, Save · Download · Copy ids (44 × 48), the black Do in the Studio — no Clear, no Copy 3 reels…, no price", [
    [...pbar.matchAll(/<button type="button" class="([^"]+)"/g)].map((m) => m[1]), /Clear|Copy 3 reels|≈ \$/.test(pbar),
  ], [["sec", "sec", "sec", "pri do"], false]);
}

// (l) Account types (AT1, 2026-10-16 — BRIEF §3; the agency's spec "UI to build")
{
  const M = await import("@/components/trending/trendingModel");
  const { TypeBlockView, AccountCardView, AccountTypeList, TypeSearch } = await import("@/components/trending/TrendingAccountTypes");
  const { TypeTags } = await import("@/components/trending/TrendingProfiles");
  const T1 = "c131c122-3267-450e-8d13-91f4542378a6";
  const T2 = "0f6a0f1e-0000-4000-8000-000000000002";
  const T3 = "0f6a0f1e-0000-4000-8000-000000000003";
  const acc = (handle: string, status: string, over: Record<string, unknown> = {}) => ({ handle, network: "instagram", status, in_notion: true, added_at: null, name: handle, avatar_url: null, reel_count: 10, post_count: 2, ...over });
  const types = [
    { id: T2, name: "Biker girl", country: "US", position: 1, favorite: false, models: ["Katzu"], notion_url: null, profiles: [acc("moto.mia", "not_followed", { network: "tiktok", reel_count: 0, post_count: 0 })], links: [], created_at: null, updated_at: null },
    { id: T3, name: "fille d'à côté", country: "FR", position: 0, favorite: false, models: ["Elsa"], notion_url: null, profiles: [acc("lena.moves", "ready")], links: [], created_at: null, updated_at: null },
    { id: T1, name: "viral seedance reels", country: "US", position: 0, favorite: false, models: ["Valentine", "Elena", "Elsa"], notion_url: "https://www.notion.so/x", profiles: [acc("lena.moves", "downloading"), acc("nora.night", "downloading", { in_notion: false, reel_count: 7, post_count: 1 }), acc("june.out", "not_followed")], links: [], created_at: null, updated_at: null },
  ];
  // lena.moves is followed (/profiles: 48 reels · 12 posts, ready) — its counts and status win over the type's copy
  const followed = [prof("lena.moves", ["Valentine"], { post_count: 12, status: "ready" })];
  const all: import("@/components/trending/trendingModel").TypeFilters = { country: null, model: null, q: "", type: null };

  // the URL
  check("(l) URL: view=types → the scope; country · model · q · type read; a uuid type never reads as Carousels", [rd("view=types").view, rd(`view=types&country=us&model=Elena&q=%40moto&type=${T1.toUpperCase()}`).types, rd(`view=types&type=${T1}`).tr.type], ["types", { country: "US", model: "Elena", q: "@moto", type: T1 }, "reel"]);
  check("(l) URL: Trending's type=carousels stays Trending's; outside the scope no type filter", [rd("type=carousels").tr.type, rd(`type=${T1}`).types.type, rd("view=types&type=carousels").types.type], ["carousel", null, null]);
  check("(l) URL: typesSearch both ways", [M.typesSearch({ country: "US", model: "Elena", q: "moto", type: T1 }), rd(M.typesSearch({ country: "US", model: "Elena", q: "moto", type: T1 })).types, M.typesSearch(all)], [`view=types&country=US&model=Elena&q=moto&type=${T1}`, { country: "US", model: "Elena", q: "moto", type: T1 }, "view=types"]);
  check("(l) URL: the Profiles' account_type (the spec's ?account_type=<id>) both ways; absent = not in the filters", [M.profSearch({ network: null, country: null, character: null, accountType: T2 }), rd(`view=profiles&account_type=${T2}`).prof.accountType, "accountType" in rd("view=profiles").prof], [`view=profiles&account_type=${T2}`, T2, false]);
  check("(l) the phone's Filter badge: country + model + search + type; Profiles + the account type", [M.filterBadge("types", { ...rd(""), types: { country: "US", model: "Elena", q: " x ", type: T1 } }), M.filterBadge("types", { ...rd(""), types: { ...all, q: "  " } }), M.filterBadge("profiles", { ...rd(`view=profiles&account_type=${T2}`) })], [4, 0, 1]);

  // the model chips and the Model ▾ choices (D14: our character when mapped, the agency's name otherwise)
  check("(l) chips: Valentine + Elsa = ONE Elena/Valentine chip (with its avatar); Elena unmapped = a plain chip", M.modelChipsOf(types[2].models, index).map((c) => [c.label, c.avatar, !!c.character]), [["Elena/Valentine", "https://storage.realstagram.ai/e.jpg", true], ["Elena", null, false]]);
  const choices = M.modelChoicesOf(types, index);
  check("(l) Model ▾: one row per character (its spellings together), then the unmapped names, by label", choices.map((c) => [c.key, c.label, c.names]), [["Elsa", "Elena/Valentine", ["Elsa", "Valentine"]], ["Elena", "Elena", ["Elena"]], ["Katzu", "Katzu", ["Katzu"]]]);
  check("(l) Model ▾: a URL value in any spelling names its row", [M.modelChoiceOf(choices, "valentine")?.label, M.modelChoiceOf(choices, "nobody"), M.modelChoiceOf(choices, null)], ["Elena/Valentine", null, null]);

  // the cards
  const c1 = M.accountCardOf(types[2].profiles[0], followed[0]);
  const c2 = M.accountCardOf(types[2].profiles[1], null);
  const c3 = M.accountCardOf(types[2].profiles[2], null);
  check("(l) a followed account: /profiles' counts + status (the spec) → ready, no badge, opens", [c1.stats, c1.status, c1.badge, c1.open, c1.removed], ["48 reels · 12 posts", "ready", null, true, false]);
  check("(l) downloading → the muted 'downloading' chip, opens; in_notion false → 'removed'", [c2.badge, c2.open, c2.removed, c2.stats], ["downloading", true, true, "7 reels · 1 post"]);
  check("(l) not_followed → 'not followed', never opens", [c3.badge, c3.open], ["not followed", false]);
  const strip = (x: string) => x.replace(/<svg[\s\S]*?<\/svg>/g, "");
  const card2 = strip(renderToStaticMarkup(h(AccountCardView, { c: c2, onOpen: () => {} })));
  check("(l) the card markup: a button 'Open @nora.night's library', the Profiles card's parts, the two muted chips", card2, '<button type="button" class="tr-pcard tr-acard" data-handle="nora.night" data-status="downloading" aria-label="Open @nora.night&#x27;s library"><div class="who"><i class="av"></i><div class="tx"><div class="l1"><span class="pf" role="img" aria-label="Instagram"></span><span class="h">@nora.night</span></div><span class="n">nora.night</span></div></div><span class="st">7 reels · 1 post</span><span class="bd"><span class="tr-badge" data-status="downloading">downloading</span><span class="tr-badge rm" data-removed="true" title="Removed from the agency&#x27;s page — kept in this account type">removed</span></span></button>');
  const card3 = strip(renderToStaticMarkup(h(AccountCardView, { c: c3, onOpen: () => {} })));
  check("(l) not followed: a plain div (not clickable), its chip's tooltip", [card3.startsWith('<div class="tr-pcard tr-acard off"'), /<button/.test(card3), /title="Not followed yet — no reel or post history to open">not followed</.test(card3)], [true, false, true]);
  check("(l) ready: no chip at all (free of noise)", /tr-badge/.test(renderToStaticMarkup(h(AccountCardView, { c: c1, onOpen: () => {} }))), false);

  // the blocks
  const list0 = M.typeBlocksOf(types, all, index, followed);
  check("(l) Country = All: one list, by name whatever the country (no favorite: the position does not order them)", list0.map((b) => [b.name, b.country]), [["Biker girl", ""], ["fille d'à côté", ""], ["viral seedance reels", ""]]);
  const b0 = list0[2];
  check("(l) a block's header: '{n} accounts · {reels} reels' (the followed account's own count), the chips, Notion", [b0.stats, b0.chips.map((c) => c.label), b0.notion], ["3 accounts · 65 reels", ["Elena/Valentine", "Elena"], "https://www.notion.so/x"]);
  check("(l) one of each: 'account', 'reel'", TR_COPY.typeStats(1, 1), "1 account · 1 reel");
  const pick = (f: Partial<import("@/components/trending/trendingModel").TypeFilters>) => M.typeBlocksOf(types, { ...all, ...f }, index, followed).map((b) => b.id);
  check("(l) filters: country · model (Elena: only the types whose models include Elena — the spec's acceptance) · the character's spellings · search by name / @handle · the type", [pick({ country: "FR" }), pick({ model: "Elena" }), pick({ model: "Valentine" }), pick({ q: "BIKER" }), pick({ q: "@june" }), pick({ q: "nobody" }), pick({ type: T2 })], [[T3], [T1], [T3, T1], [T2], [T1], [], [T2]]);
  check("(l) the meta: '21 account types · 96 accounts' — the distinct accounts across the types", [TR_COPY.typesMeta(21, 96), M.typesMetaOf(types), TR_COPY.typesMeta(1, 1)], ["21 account types · 96 accounts", { types: 3, accounts: 4 }, "1 account type · 1 account"]);
  check("(l) the Country control: All · US · FR always (the spec's two), any other code after", [M.typeCountriesOf([]), M.typeCountriesOf([{ country: "DE" }])], [["US", "FR"], ["US", "FR", "DE"]]);
  check("(l) the empty words", [TR_COPY.noTypes, TR_COPY.nothingMatches], ["No account types yet", "Nothing matches"]);

  const closed = strip(renderToStaticMarkup(h(TypeBlockView, { b: b0, open: false, onToggle: () => {}, onOpen: () => {} })));
  check("(l) a block CLOSED (the default): the disclosure (aria-expanded false), name · stats · chips, Notion ↗ — no cards", [/aria-expanded="false" aria-label="Open viral seedance reels"/.test(closed), /<span class="nl"><span class="nm">viral seedance reels<\/span><\/span><span class="ct">3 accounts · 65 reels<\/span><span class="chips"><span class="tr-mchip ch" data-model="Valentine"><img class="av" src="https:\/\/storage.realstagram.ai\/cdn-cgi\/image\/width=64,quality=78,format=auto\/e.jpg" alt="" loading="lazy"\/><span class="l">Elena\/Valentine<\/span><\/span><span class="tr-mchip" data-model="Elena"><span class="l">Elena<\/span><\/span><\/span>/.test(closed), /<a class="nt" href="https:\/\/www.notion.so\/x" target="_blank" rel="noopener noreferrer">Notion ↗<\/a>/.test(closed), /tr-acard/.test(closed)], [true, true, true, false]);
  const opened = renderToStaticMarkup(h(TypeBlockView, { b: b0, open: true, onToggle: () => {}, onOpen: () => {} }));
  check("(l) a block OPEN: aria-expanded true, 'Close …', its three cards", [/class="tr-type open"/.test(opened), /aria-expanded="true" aria-label="Close viral seedance reels"/.test(opened), (opened.match(/class="tr-pcard tr-acard/g) ?? []).length], [true, true, 3]);
  const list = renderToStaticMarkup(h(AccountTypeList, { blocks: list0, open: new Set([T2]), onToggle: () => {}, onOpen: () => {} }));
  check("(l) the list: no country heading, each type once, only the opened block's cards", [/<h2/.test(list), [...list.matchAll(/<span class="nm">([^<]+)</g)].length, (list.match(/class="tr-pcard tr-acard/g) ?? []).length, /data-type="0f6a0f1e-0000-4000-8000-000000000002"><div class="tr-tyh"><button type="button" class="tg" aria-expanded="true"/.test(list)], [false, 3, 1, true]);
  check("(l) the search box: 'Name or @handle', 16 px on the phone (the class)", [strip(renderToStaticMarkup(h(TypeSearch, { value: "mo", onChange: () => {} }))), /class="tr-search ph"/.test(renderToStaticMarkup(h(TypeSearch, { value: "", onChange: () => {}, phone: true })))], ['<label class="tr-search" data-control="search"><input type="search" placeholder="Name or @handle" aria-label="Search" spellCheck="false" autoComplete="off" value="mo"/></label>', true]);

  // the Profiles: each card's account types as tags; the Account type ▾ filter
  const pt = [prof("lena.moves", ["Valentine"], { account_types: [{ id: T1, name: "viral seedance reels" }, { id: T3, name: "fille d'à côté" }] }), prof("maya.daily", [], { account_types: [] }), prof("jules.fit", undefined)];
  const ptc = pt.map((p) => ({ profile: p, card: profileCardOf(p, index, NOW) }));
  check("(l) a profile card's tags = its account_types ([] when none / not said)", ptc.map((c) => c.card.types.map((t) => t.name)), [["viral seedance reels", "fille d'à côté"], [], []]);
  const tagHtml = renderToStaticMarkup(h(ProfileCards, { cards: ptc, onOpen: () => {}, onType: () => {} }));
  check("(l) the tags drawn under the stats, one button per type (data-type-tag = its id → ?view=types&type=<id>)", [[...tagHtml.matchAll(/data-type-tag="([^"]+)"[^>]*>([^<]+)</g)].map((m) => `${m[1].slice(0, 8)}=${m[2]}`), (tagHtml.match(/class="tr-ttags"/g) ?? []).length, /<span class="st">[^]*?<\/span><span class="tr-ttags">/.test(tagHtml)], [["0f6a0f1e=fille d&#x27;à côté", "c131c122=viral seedance reels"], 1, true]);
  check("(l) no types → no tag row", renderToStaticMarkup(h(TypeTags, { types: [] })), "");
  check("(l) Account type ▾: the choices from the loaded profiles, by name; the filter", [M.profileTypeChoices(pt).map((t) => t.name), ptc.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, accountType: T3 })).map((c) => c.card.handle), ptc.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, accountType: null })).length], [["fille d'à côté", "viral seedance reels"], ["lena.moves"], 3]);

  // 2026-12-21: the CRM keeps one record per market — one choice per name, any market's id resolves to it
  {
    const TC = await import("@/lib/trending/typeChoices");
    const { ContentSheet } = await import("@/components/trending/TrendingContent");
    const [US, FR, DE, GYM] = ["c131c122-3267-450e-8d13-91f4542378a6", "crm:FR:aa11", "crm:DE:bb22", "crm:US:cc33"];
    const mp = [
      prof("de.one", undefined, { country: "DE", account_types: [{ id: DE, name: " big ASS " }] }),
      prof("us.one", undefined, { country: "US", account_types: [{ id: US, name: "Big ass" }, { id: GYM, name: "Gym" }] }),
      prof("fr.one", undefined, { country: "FR", account_types: [{ id: FR, name: "big ass" }] }),
      prof("us.two", undefined, { country: "US", account_types: [] }),
    ];
    const ch = M.profileTypeChoices(mp);
    check("(l) Account type ▾: one row per name (trimmed, case aside), every market's id in it, a representative", ch, [{ id: US, name: "Big ass", ids: [US, DE, FR], favorite: false }, { id: GYM, name: "Gym", ids: [GYM], favorite: false }]);
    check("(l) … the same whatever the profiles' order; an id under two spellings is in ONE choice; no name = alone", [
      JSON.stringify(M.profileTypeChoices([...mp].reverse())) === JSON.stringify(ch),
      TC.typeChoicesOf([{ id: "a", name: "New" }, { id: "a", name: "Old" }, { id: "b", name: "old" }]).map((c) => c.ids),
      TC.typeChoicesOf([{ id: "x", name: "" }, { id: "y", name: " " }]).map((c) => c.ids),
    ], [true, [["a"], ["b"]], [["x"], ["y"]]]);
    check("(l) … any id of it → its row and its ids; an id no choice has → itself, no row; none → the All row", [
      [US, FR, DE].map((id) => [TC.typeChoiceOf(ch, id)?.name, TC.typeKeyOf(ch, id)]), TC.typeChoiceOf(ch, "crm:US:zz"), TC.typeKeyOf(ch, "crm:US:zz"), TC.typeIdsOf(ch, "crm:US:zz"), TC.typeKeyOf(ch, null), TC.typeIdsOf(ch, null),
    ], [[["Big ass", US], ["Big ass", US], ["Big ass", US]], null, "crm:US:zz", ["crm:US:zz"], "", []]);
    const cards = mp.map((p) => profileCardOf(p, index, NOW));
    const pass = (id: string, country: string | null = null) => cards.filter((c) => profilePasses(c, { network: null, country, character: null, accountType: id }, TC.typeIdsOf(ch, id))).map((c) => c.handle);
    check("(l) … the filter keeps every market's profiles, Region then narrows; an unknown id keeps none", [pass(US), pass(DE), pass(DE, "FR"), pass(GYM), pass("crm:US:zz")], [["de.one", "us.one", "fr.one"], ["de.one", "us.one", "fr.one"], ["fr.one"], ["us.one"], []]);
    const drop = (value: string | null) => strip(renderToStaticMarkup(h(TFilter.TypeDrop, { types: ch, value, onPick: () => {} })));
    check("(l) … the button names the type from any market's id; an unknown id: 'Account type'", [/Big ass/.test(drop(DE)), /Big ass/.test(drop("crm:US:zz")), /Account type/.test(drop("crm:US:zz")), /All account types/.test(drop(null))], [true, false, true, true]);
    const chips = (id: string) => {
      const html = renderToStaticMarkup(h(ContentSheet, { f: { network: null, country: null, kind: "reels", status: "all", character: null, accountType: id }, regions: [], chars: [], types: ch, total: null, onChange: () => {} }));
      const from = html.slice(html.indexOf('data-chips="account_type"'));
      return [(html.match(/>Big ass</g) ?? []).length, [...from.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)</g)][0]?.[1]];
    };
    check("(l) … the phone's chips (All content): one chip, pressed from any market's id; an unknown id keeps its own chip", [chips(FR), chips("crm:US:zz")], [[1, "Big ass"], [1, "Account type"]]);
    // the Account types view (2026-12-21, Adam): one block per name — All = every market's accounts, a country = its own
    const ty = (id: string, name: string, country: string, over: Record<string, unknown> = {}) => ({ ...types[0], id, name, country, position: 0, models: [] as string[], profiles: [] as (typeof types)[number]["profiles"], ...over });
    const tl = [
      ty(FR, "big ass", "FR", { models: ["Elsa"], profiles: [acc("fr.one", "ready"), acc("Both.One", "ready", { reel_count: 5 })] }),
      ty(US, "Big ass", "US", { models: ["Katzu"], profiles: [acc("us.one", "ready"), acc("both.one", "ready", { reel_count: 5, pending: true, in_notion: false })] }),
      ty(DE, "Big ass", "DE", { models: ["Katzu"], profiles: [acc("us.one", "ready", { network: "tiktok" })] }),
      ty(GYM, "Gym", "US", { profiles: [acc("us.one", "ready")] }),
    ];
    const blocks = (f: Partial<import("@/components/trending/trendingModel").TypeFilters>) => M.typeBlocksOf(tl, { ...all, ...f }, index, []);
    const seen = (f: Partial<import("@/components/trending/trendingModel").TypeFilters>) => blocks(f).map((b) => [b.name, b.country, b.cards.map((c) => `${c.network === "tiktok" ? "tt:" : ""}${c.handle}`)]);
    check("(l) Account types, All: each name once, the accounts of every market (US, FR, then the others); one account in two markets = one card, the same handle on two networks = two", seen({}), [["Big ass", "", ["us.one", "both.one", "fr.one", "tt:us.one"]], ["Gym", "", ["us.one"]]]);
    check("(l) … a country: its own accounts alone; a country without the type: no block", [seen({ country: "US" }), seen({ country: "FR" }), seen({ country: "DE" }), seen({ country: "IT" })], [[["Big ass", "US", ["us.one", "both.one"]], ["Gym", "US", ["us.one"]]], [["big ass", "FR", ["fr.one", "Both.One"]]], [["Big ass", "DE", ["tt:us.one"]]], []]);
    const big = blocks({})[0];
    check("(l) … the merged block: the choice's id, the counts of its cards, every market's models, an account filed for good in one market = no AI chip and not removed", [big.id, big.stats, big.chips.map((c) => c.label).sort(), big.cards.filter((c) => c.ai || c.removed).length, blocks({ country: "US" })[0].cards.filter((c) => c.ai && c.removed).length], [US, "4 accounts · 35 reels", ["Elena/Valentine", "Katzu"], 0, 1]);
    const flags = (b: ReturnType<typeof blocks>[number]) => [...renderToStaticMarkup(h(TypeBlockView, { b, open: true, onToggle: () => {}, onOpen: () => {} })).matchAll(/<span class="h">([^<]+)<\/span>((?:<span class="rg"[^>]*>[^<]*<\/span>)*)/g)].map((m) => `${m[1]} ${m[2].replace(/<[^>]+>/g, "")}`);
    check("(l) … each account's flag, no code (listed in two markets = both); with a country, its flag; the hover names it", [flags(big), flags(blocks({ country: "FR" })[0]), /<span class="rg" role="img" aria-label="France" title="France">🇫🇷<\/span>/.test(renderToStaticMarkup(h(TypeBlockView, { b: big, open: true, onToggle: () => {}, onOpen: () => {} })))], [["@us.one 🇺🇸", "@both.one 🇺🇸🇫🇷", "@fr.one 🇫🇷", "@us.one 🇩🇪"], ["@fr.one 🇫🇷", "@Both.One 🇫🇷"], true]);
    check("(l) … the pick from any market's id; + Country = that market's; an unknown id: none", [{ type: US }, { type: DE }, { type: DE, country: "FR" }, { type: "crm:US:zz" }].map((f) => blocks(f).map((b) => b.id)), [[US], [US], [FR], []]);
    check("(l) … the search and the model read the whole type; the same whatever the list's order", [blocks({ q: "@fr.one" }).map((b) => b.cards.length), blocks({ model: "Elsa" }).map((b) => b.name), JSON.stringify(M.typeBlocksOf([...tl].reverse(), all, index, [])) === JSON.stringify(blocks({}))], [[4], ["Big ass"], true]);
    check("(l) … the meta counts the names, not the records", M.typesMetaOf(tl), { types: 2, accounts: 4 });
    check("(l) a tag's market: the type's own, else its profile's, else none", [M.typeCountryOf(DE, tl, []), M.typeCountryOf(DE, null, mp), M.typeCountryOf("crm:US:zz", tl, mp)], ["DE", "DE", null]);
  }

  // 2026-12-21: the owners' favorites (the CRM's `favorite` + `position`) first in their order, then the others by name
  {
    const TC = await import("@/lib/trending/typeChoices");
    const { ContentSheet } = await import("@/components/trending/TrendingContent");
    const { MenuRow } = TFilter;
    const refs = [
      { id: "u-yoga", name: "yoga" },
      { id: "f-gym", name: "Gym", favorite: true as const, position: 1 },
      { id: "u-asian", name: "Asian" },
      { id: "u-beach", name: "beach" },
      { id: "u-viral", name: "Viral reels", favorite: true as const, position: 0 },
      // one market not yet told: the merged choice is a favorite all the same
      { id: "u-gym", name: "gym" },
    ];
    const ch = TC.typeChoicesOf(refs);
    const want = ["Viral reels", "Gym", "Asian", "beach", "yoga"];
    check("(l) favorites: first, by position; the others by name, case aside; a merged choice is one when any record is", [ch.map((c) => c.name), ch.map((c) => [c.favorite, c.position ?? null]), ch[1].ids], [want, [[true, 0], [true, 1], [false, null], [false, null], [false, null]], ["f-gym", "u-gym"]]);
    check("(l) favorites: the same whatever the list's order; two positions for one name = the first; equal or missing positions = by name; no favorite said = by name", [
      JSON.stringify(TC.typeChoicesOf([...refs].reverse())) === JSON.stringify(ch),
      TC.typeChoicesOf([{ id: "b", name: "B", favorite: true, position: 5 }, { id: "a", name: "A", favorite: true, position: 3 }, { id: "b2", name: "b", favorite: true, position: 2 }]).map((c) => [c.name, c.position]),
      TC.typeChoicesOf([{ id: "3", name: "c", favorite: true }, { id: "2", name: "b", favorite: true, position: 4 }, { id: "1", name: "a", favorite: true, position: 4 }]).map((c) => c.name),
      TC.typeChoicesOf(refs.map(({ id, name }) => ({ id, name }))).map((c) => c.name),
    ], [true, [["b", 2], ["A", 3]].map(([n, p]) => [n === "b" ? "B" : n, p]), ["a", "b", "c"], ["Asian", "beach", "Gym", "Viral reels", "yoga"]]);

    // the menu: AnchoredPop draws it on the client only → TypeDrop's children are read off the element
    const menuOf = (types: typeof ch) => {
      const drop = TFilter.TypeDrop({ types, value: null, onPick: () => {} }) as unknown as { props: { children: (close: () => void) => Parameters<typeof renderToStaticMarkup>[0] } };
      return renderToStaticMarkup(drop.props.children(() => {}));
    };
    const seq = (html: string) => [...html.matchAll(/class="tr-mhd"[^>]*>([^<]+)<|(role="separator")|<span class="l">([^<]+)<\/span>(<span class="tr-fav")?/g)].map((m) => (m[1] ? `# ${m[1]}` : m[2] ? "—" : m[3] + (m[4] ? " ★" : "")));
    check("(l) favorites: Account type ▾ = All · « Favorites » · the ★ ones · a line · the others", seq(menuOf(ch)), ["All account types", "# Favorites", "Viral reels ★", "Gym ★", "—", "Asian", "beach", "yoga"]);
    check("(l) favorites: none → no heading, no line; all of them → no line", [seq(menuOf(ch.filter((c) => !c.favorite))), seq(menuOf(ch.filter((c) => c.favorite)))], [["All account types", "Asian", "beach", "yoga"], ["All account types", "# Favorites", "Viral reels ★", "Gym ★"]]);
    const starRow = renderToStaticMarkup(h(MenuRow, { on: false, star: true, label: "Gym", title: TR_COPY.favoriteRow("Gym"), onPick: () => {} }));
    check("(l) favorites: the row explains itself on hover; the ★ is out of its name", [/title="Gym · favorite account type, chosen in the agency&#x27;s CRM"/.test(starRow), /<span class="tr-fav" aria-hidden="true">/.test(starRow)], [true, true]);

    const sheet = renderToStaticMarkup(h(ContentSheet, { f: { network: null, country: null, kind: "reels", status: "all", character: null, accountType: null }, regions: [], chars: [], types: ch, total: null, onChange: () => {} }));
    const acc1 = sheet.slice(sheet.indexOf('data-chips="account_type"'));
    check("(l) favorites: the phone's chips — the same order, the ★ on them", [...acc1.slice(0, acc1.indexOf("</div>")).replace(/<svg[\s\S]*?<\/svg>/g, "").matchAll(/<button[^>]*>(<span class="tr-fav"[^>]*><\/span>)?([^<]+)</g)].map((m) => m[2] + (m[1] ? " ★" : "")), ["All", "Viral reels ★", "Gym ★", "Asian", "beach", "yoga"]);

    // the Account types view
    const ty = (id: string, name: string, country: string, position: number, favorite = false) => ({ ...types[0], id, name, country, position, favorite, profiles: [] });
    const tl = [ty("1", "yoga", "US", 2), ty("2", "Gym", "US", 1, true), ty("3", "Asian", "US", 3), ty("4", "Viral reels", "US", 0, true), ty("5", "gym", "FR", 1, true), ty("6", "Asian", "FR", 3)];
    const fs = M.typeBlocksOf(tl, all, index, []);
    check("(l) favorites: the Account types view — first, then by name, each once; the same with a country", [fs, M.typeBlocksOf(tl, { ...all, country: "FR" }, index, [])].map((x) => x.map((b) => b.name + (b.favorite ? " ★" : ""))), [["Viral reels ★", "Gym ★", "Asian", "yoga"], ["gym ★", "Asian"]]);
    const block = (b: (typeof fs)[number]) => renderToStaticMarkup(h(TypeBlockView, { b, open: false, onToggle: () => {}, onOpen: () => {} }));
    check("(l) favorites: a block's ★ after its name, with its hover words; none on another", [/<span class="nm">Viral reels<\/span><span class="tr-fav" aria-hidden="true" title="Favorite account type[^"]*">/.test(block(fs[0])), /tr-fav/.test(block(fs[2]))], [true, false]);

    // the tags on a profile card and in a library's crumb
    const tags = renderToStaticMarkup(h(TypeTags, { types: refs.slice(0, 5) })).replace(/<svg[\s\S]*?<\/svg>/g, "");
    check("(l) favorites: a profile's tags — the same order; a favorite's tag says so", [[...tags.matchAll(/aria-label="([^"]+)"[^>]*>(<span class="tr-fav"[^>]*><\/span>)?/g)].map((m) => m[1] + (m[2] ? " ★" : ""))], [["Account type Viral reels (favorite) ★", "Account type Gym (favorite) ★", "Account type Asian", "Account type beach", "Account type yoga"]]);
  }
  check("(l) readProfile passes account_types through (only when sent)", [readProfile({ handle: "a", account_types: [{ id: T1, name: "x" }] })?.account_types, "account_types" in (readProfile({ handle: "a" }) ?? {})], [[{ id: T1, name: "x" }], false]);
}

// (m) Saved (SV1, 2026-10-19 — opus5-changes/2026-10-19-saved/BRIEF.md §3): the tile's bookmark, the set bar's Save to…,
//     the phone's bookmark button, the picker's parts
{
  const SB = await import("@/components/saved/SetButtons");
  const SP = await import("@/components/saved/SavePicker");
  const noop = () => {};
  const strip = (x: string) => x.replace(/<svg[\s\S]*?<\/svg>/g, "");
  const savedRow = { ...qRows[0], item: { ...qRows[0].item, saved: 2 } };
  const one = { ...qRows[0], item: { ...qRows[0].item, saved: 1 } };
  check("(m) tileOf: saved = how many folders hold it (0 when the answer has none)", [tileOf(savedRow, elena, chars).saved, tileOf(one, elena, chars).saved, tileOf(qRows[0], elena, chars).saved], [2, 1, 0]);
  const bm = tileHtml(savedRow);
  check("(m) the bookmark on the media: white, under the duration, its tooltip ('Saved in 2 folders' / 'Saved')", [
    /<span class="tr-bm" title="Saved in 2 folders" aria-label="Saved in 2 folders" data-saved-mark="true"><svg[^>]*><path d="M6\.5 3\.5h11v17l-5\.5-4-5\.5 4z"><\/path><\/svg><\/span>/.test(bm),
    /class="tr-bm" title="Saved"/.test(tileHtml(one)), /class="tr-bm"/.test(tileHtml(qRows[0])), /class="tr-bm"/.test(tileHtml(savedRow, { phone: true })),
  ], [true, true, false, true]);
  check("(m) a tile is draggable only with onDragStart (the Saved tab) and never on the phone", [
    /^<div class="tr-cell" data-id="-100:20" draggable="true">/.test(renderToStaticMarkup(h(ReelTileView, { t: tileOf(qRows[0], elena, chars), id: qRows[0].item.id, media: null, square: false, phone: false, open: false, library: false, onDragStart: noop }))),
    /draggable/.test(renderToStaticMarkup(h(ReelTileView, { t: tileOf(qRows[0], elena, chars), id: qRows[0].item.id, media: null, square: false, phone: true, open: false, library: false, onDragStart: noop }))),
    /draggable/.test(bm),
  ], [true, false, false]);
  const sel = setBarOf(new Set([qRows[0].item.id]), qRows, qRows);
  // SR3 follow-up repin: Save to… on Trending's bar is the tools pill's `Save to a collection` (desktop: the picker under
  // it; the phone: a 44 × 48 icon — the picker as a sheet); SetButtons' Save to… still serves the Feed
  void sel;
  const tb = strip(renderToStaticMarkup(h(ToolsTrending, { n: 1, ids: qRows[0].item.id, onSave: noop, onDownload: noop, busy: false })));
  check("(m) the set bar: Save to a collection first in the tools pill, then Download, Copy ids", [...tb.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]), ["Save to a collection", "Download 1 original", "Copy 1 id"]);
  check("(m) Save to… disabled with nothing selected (SetButtons — the Feed's)", /aria-disabled="true"[^>]*data-set-save="true"><svg[\s\S]*?<\/svg>Save to…/.test(noTips(renderToStaticMarkup(h(SB.SetSaveButton, { n: 0, onClick: noop })))), true);
  const pbar = noTips(strip(renderToStaticMarkup(h(ToolsTrending, { phone: true, n: 2, ids: "a\nb", onSave: noop, onDownload: noop, busy: false }))));
  check("(m) the phone's Save to a collection: a 44 × 48 icon, labelled", /<button type="button" class="sec" aria-label="Save to a collection" title="Save to a collection" aria-disabled="false" data-set-save="true">/.test(pbar), true);
  const mv = strip(renderToStaticMarkup(h(SB.SetMoveButtons, { n: 2, onMove: noop, onRemove: noop })));
  check("(m) the Saved tab's set verbs: Move to… · Remove (All saved: 'Remove from Saved')", [mv, />Remove from Saved</.test(renderToStaticMarkup(h(SB.SetMoveButtons, { n: 2, onMove: noop, onRemove: noop, removeLabel: "Remove from Saved" })))], [
    '<button type="button" class="ln" aria-disabled="false" data-set-move="true">Move to…</button><button type="button" class="ln" aria-disabled="false" data-set-remove="true">Remove</button>', true,
  ]);
  // SR3 repin: Saved's phone tools leave Copy ids out (ToolsSaved — (r) pins it)
  // the picker (the phone sheet renders on the server; the desktop popover is portalled — nothing before the browser)
  const pk = renderToStaticMarkup(h(SP.default, { mode: { kind: "save", ids: ["-100:20"], characterId: null }, anchor: null, phone: true, onClose: noop, onDone: noop }));
  check("(m) the picker (phone): 'Save to' sheet, the search 'Find a folder', no New folder (SP3: folders are made in Saved), Save (disabled until a folder is picked), no price", [
    /<section class="hl-sheet tall" aria-label="Save to">/.test(pk), /placeholder="Find a folder"/.test(pk), />New folder…<\/button>/.test(pk), /aria-disabled="true" data-picker-go="true">Save<\/button>/.test(pk), /\$/.test(pk),
  ], [true, true, false, true, false]);
  const pm = renderToStaticMarkup(h(SP.default, { mode: { kind: "move", groups: [{ from: "f1", ids: ["-100:20"] }] }, anchor: null, phone: true, onClose: noop, onDone: noop }));
  check("(m) the picker (move): 'Move to', 'Move here'", [/aria-label="Move to"/.test(pm), />Move here<\/button>/.test(pm)], [true, true]);
  check("(m) the desktop picker renders nothing on the server (portalled in the browser)", renderToStaticMarkup(h(SP.default, { mode: { kind: "save", ids: ["x"], characterId: null }, anchor: null, phone: false, onClose: noop, onDone: noop })), "");
  check("(m) the words", [TR_COPY.savedTip(1), TR_COPY.savedTip(3)], ["Saved", "Saved in 3 folders"]);
}

// (n) AR3 — Recreate {n} with Qwen… (a profile's posts → builtin:image in bulk)
{
  const strip = (x: string) => x.replace(/<svg.*?<\/svg>/g, "");
  const noop = () => {};
  const pic = (url: string) => ({ kind: "image" as const, url, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: null, content_type: "image/jpeg" });
  const vid = rows[0].item.media[0];
  const lib = reelRowsOf(
    [
      item("profile:instagram:P1", { type: "carousel", created_at: "2026-10-12T10:00:00.000Z", media: [pic("https://cdn.agency.example/p1-0.jpg"), pic("https://cdn.agency.example/p1-1.jpg")] }),
      item("profile:instagram:P2", { type: "carousel", created_at: "2026-10-11T10:00:00.000Z", media: [pic("https://storage.realstagram.ai/trending/instagram/P2/0.jpg")] }),
      item("profile:instagram:P3", { type: "carousel", created_at: "2026-10-10T12:00:00.000Z", media: [vid, pic("https://cdn.agency.example/p3-1.jpg")] }),
      item("profile:instagram:R1", { created_at: "2026-10-09T10:00:00.000Z" }),
      item("profile:instagram:P4", { type: "carousel", created_at: "2026-10-08T10:00:00.000Z", media: [] }),
    ],
    chars,
    profiles,
    [],
  );
  const [p1, p2, p3, r1, p4] = lib;
  check("(n) recreatable: a post whose slide 1 is a picture; a post opening on a video, a reel, a post with no media: no", [p1, p2, p3, r1, p4].map(RC.recreatable), [true, true, false, false, false]);
  check("(n) a library picks reels (Copy) and posts (Recreate); Trending's rule unchanged", [[p1, p2, p3, r1, p4].map(RC.libraryPick), [p1, r1].map(selectable)], [[true, true, false, true, false], [false, true]]);
  const sel = new Set([p1, p2, p3, r1].map((r) => r.item.id));
  const posts = lib.filter((r) => r.item.type === "carousel");
  const lb = setBarOf(sel, lib, posts, RC.libraryPick);
  check("(n) the library's bar (on Posts): the posts AND the reel, newest first; the reel hidden; the video-first post never in", [lb.rows.map((r) => r.item.id), lb.hidden, lb.allN], [["profile:instagram:P1", "profile:instagram:P2", "profile:instagram:R1"], 1, 2]);
  check("(n) the default rule still leaves the posts out (the Trending tab)", setBarOf(sel, lib, posts).rows.map((r) => r.item.id), ["profile:instagram:R1"]);
  check("(n) Select all on Posts: the pickable posts, the reel kept", [...selectAllOf(new Set([r1.item.id]), posts, RC.libraryPick)].sort(), ["profile:instagram:P1", "profile:instagram:P2", "profile:instagram:R1"]);
  const rs = RC.recreateSetOf(lb.rows);
  check("(n) the set: Recreate takes the posts; the reel is skipped", [rs.posts.map((r) => r.item.id), rs.reels], [["profile:instagram:P1", "profile:instagram:P2"], 1]);

  // the verb's words
  check("(n) the words", [RC.RC_COPY.verb(2), RC.RC_COPY.verb(1), RC.RC_COPY.verb(0), RC.RC_COPY.skipped(1), RC.RC_COPY.skipped(3), RC.RC_COPY.reelsGo, RC.RC_COPY.title(2), RC.RC_COPY.title(1)], [
    "Recreate 2 with Qwen…", "Recreate 1 with Qwen…", "Recreate with Qwen…", "1 reel skipped", "3 reels skipped", "reels go through Video", "Recreate 2 posts with Qwen", "Recreate 1 post with Qwen",
  ]);
  const vMixed = RC.recreateVerbOf({ posts: 2, reels: 1 }, "≈ $0.14");
  const vPosts = RC.recreateVerbOf({ posts: 2, reels: 0 }, "≈ $0.14");
  const vReels = RC.recreateVerbOf({ posts: 0, reels: 2 }, "≈ $0.14");
  const vNone = RC.recreateVerbOf({ posts: 0, reels: 0 });
  check("(n) two posts + a reel: enabled, '1 reel skipped' (the price gives way); its tooltip says why", [vMixed.label, vMixed.sub, vMixed.disabled, vMixed.tip], ["Recreate 2 with Qwen…", "1 reel skipped", false, "1 reel is skipped — reels go through Video (Copy … reels)"]);
  check("(n) two posts: the price; reels only: disabled, 'reels go through Video'; nothing: disabled, no sub", [[vPosts.sub, vPosts.disabled], [vReels.label, vReels.sub, vReels.disabled], [vNone.sub, vNone.disabled]], [["≈ $0.14", false], ["Recreate with Qwen…", "reels go through Video", true], [null, true]]);
  check("(n) no price yet → no sub (never a zero)", RC.recreateVerbOf({ posts: 2, reels: 0 }, null).sub, null);

  // the set bar — SR3 follow-up repin (2026-10-31): a library takes the rule's bar too; Recreate is an icon in the tools
  // pill (the sheet's title as its tooltip, off with no post; priced in its sheet, not on the bar); Copy … reels is gone
  // (the set goes through the Studio panel)
  const tl = (posts: number, phone = false) => noTips(strip(renderToStaticMarkup(h(ToolsTrending, { phone, n: lb.rows.length, ids: setIdsText(lb.rows), onSave: noop, onDownload: noop, busy: false, recreate: { posts, onClick: noop } }))));
  check("(n) a library's tools: Save to a collection · Download 3 originals · Copy 3 ids · Recreate 2 posts with Qwen", [...tl(2).matchAll(/aria-label="([^"]+)"[^>]*aria-disabled="(true|false)"/g)].map((m) => `${m[1]}:${m[2]}`), [
    "Save to a collection:false", "Download 3 originals:false", "Copy 3 ids:false", "Recreate 2 posts with Qwen:false",
  ]);
  check("(n) Copy ids takes the whole set (posts too)", /data-copy-ids/.test(tl(2)) && setIdsText(lb.rows) === "profile:instagram:P1\nprofile:instagram:P2\nprofile:instagram:R1", true);
  check("(n) reels only: Recreate off ('Recreate posts with Qwen'); one post: 'Recreate 1 post with Qwen'; the picture glyph", [
    /aria-label="Recreate posts with Qwen" title="Recreate posts with Qwen" aria-disabled="true" data-recreate-set="true"/.test(tl(0)), /aria-label="Recreate 1 post with Qwen"/.test(tl(1)),
    /data-recreate-set="true"><svg[^>]*><path d="M4 5h16v14H4z M4 16l4\.5-4\.5 4 4 2\.5-2\.5L20 18"><\/path>/.test(noTips(renderToStaticMarkup(h(ToolsTrending, { n: 1, ids: "x", onSave: noop, onDownload: noop, busy: false, recreate: { posts: 1, onClick: noop } })))),
  ], [true, true, true]);
  check("(n) without `recreate` (the Trending tab, Saved) no Recreate", /data-recreate-set/.test(strip(renderToStaticMarkup(h(ToolsTrending, { n: 1, ids: "x", onSave: noop, onDownload: noop, busy: false })))), false);
  check("(n) the phone's library tools: Save · Download · Recreate (44 × 48; Copy ids gives Recreate its room)", [...tl(2, true).matchAll(/class="sec" aria-label="([^"]+)"/g)].map((m) => m[1]), ["Save to a collection", "Download 3 originals", "Recreate 2 posts with Qwen"]);

  // the tiles: a post is pickable in a library (canPick), not elsewhere
  const postTile = (canPick?: boolean) =>
    renderToStaticMarkup(h(ReelTileView, { t: tileOf(p1, elena, chars, { library: true }), id: p1.item.id, media: { kind: "image", url: p1.item.media[0].url, poster_url: null }, square: false, phone: false, open: false, library: true, select: true, selected: true, ...(canPick === undefined ? {} : { canPick }) }));
  check("(n) a post with canPick: the checkbox, the ring, 'Unselect @…'; without: dimmed (the H3 rule)", [/tr-chk on/.test(postTile(true)), /tr-ring/.test(postTile(true)), /aria-label="Unselect @lena\.moves"/.test(postTile(true)), /^<div class="tr-cell lib sel off"/.test(postTile()), /tr-chk/.test(postTile())], [true, true, true, true, false]);
  check("(n) canPick false dims a reel too (a post opening on a video is never pickable)", /^<div class="tr-cell lib sel off"/.test(renderToStaticMarkup(h(ReelTileView, { t: tileOf(p3, elena, chars, { library: true }), id: p3.item.id, media: null, square: false, phone: false, open: false, library: true, select: true, canPick: false }))), true);

  // her pictures for Qwen 2.1 (the character step's own rule), the default character
  const asset = (id: string, role: "face" | "body" | "expressions", o: { star?: boolean; sort?: number; for_use?: string } = {}) => ({
    id, character_id: "c-elena", role, url: `https://storage.realstagram.ai/characters/u/c-elena/${id}.png`, name: null, width: null, height: null, is_default: !!o.star, sort: o.sort ?? 0, created_at: "2026-10-01T00:00:00Z", ...(o.for_use ? { for_use: o.for_use } : {}),
  });
  const cw = (id: string, a: ReturnType<typeof asset>[]) => ({ id, name: id, assets: { face: a.filter((x) => x.role === "face"), body: a.filter((x) => x.role === "body"), expressions: a.filter((x) => x.role === "expressions"), solo: [], full: [] } }) as unknown as CharacterWithAssets;
  const refs = RC.recreateRefsOf(cw("c-elena", [asset("f1", "face", { sort: 0 }), asset("f2", "face", { star: true, sort: 1 }), asset("b1", "body", { star: true }), asset("b2", "body", { sort: 1, for_use: "qwen21-bfs" })]));
  check("(n) her pictures: the ★ face, a body tagged for Qwen 2.1 over the ★ one, no expressions sheet → none", [refs.face?.id, refs.body?.id, refs.expressions], ["f2", "b2", null]);
  const rcs = [
    { id: "c-elena", name: "Elena/Valentine", avatar: null, refs },
    { id: "c-isa", name: "Isabelle", avatar: null, refs: { face: null, body: null, expressions: null } },
    { id: "c-aria", name: "Aria", avatar: null, refs },
  ];
  check("(n) the default character: the posts' shared For → the filter → the last used → the first with a face", [
    RC.recreateCharacterOf([p1, p2], "c-aria", null, rcs),
    RC.recreateCharacterOf([p1, { ...p2, character: null }], "c-aria", null, rcs),
    RC.recreateCharacterOf([{ ...p1, character: null }], null, "c-aria", rcs),
    RC.recreateCharacterOf([{ ...p1, character: null }], "gone", null, [rcs[1], rcs[2]]),
  ], ["c-elena", "c-aria", "c-aria", "c-aria"]);

  // the price: ONE run's dry-run steps × n (the Run popover's maths), the model names as the steps disclose them
  const steps = [
    { key: "who", kind: "character", usd: 0, paidBy: "none", text: "" },
    { key: "message", kind: "script", usd: 0, paidBy: "none", text: "" },
    { key: "write", kind: "llm", usd: 0.004, paidBy: "app", text: "≈ $0.004 · app" },
    { key: "final", kind: "script", usd: 0, paidBy: "none", text: "" },
    { key: "swap", kind: "gpu", usd: 0.064, paidBy: "app", text: "Qwen 2.1 swap ≈ $0.064 · app GPU" },
  ];
  const p2v = RC.recreatePriceOf(steps, 2);
  check("(n) 2 posts: `Qwen 2.1 · 2 × $0.064` $0.13 · `Gemini 3.8 Flash · 2 × $0.004` $0.01 → ≈ $0.14 estimated (free steps never shown)", [p2v.lines.map((l) => `${l.label}=${l.amount}`), p2v.totalText, p2v.words], [["Qwen 2.1 · 2 × $0.064=$0.13", "Gemini 3.8 Flash · 2 × $0.004=$0.01"], "≈ $0.14", "≈ $0.14 estimated"]);
  check("(n) 1 post: the writer's sub-cent figure said as it is; nothing → no words", [RC.recreatePriceOf(steps, 1).lines.map((l) => l.amount), RC.recreatePriceOf(steps, 0).words, RC.recreatePriceOf(null, 2).words], [["$0.06", "$0.0040"], "", ""]);
  check("(n) Run's label", [RC.runLabelOf(2, "≈ $0.14"), RC.runLabelOf(2, ""), RC.runLabelOf(0, "≈ $0.14")], ["Run 2 · ≈ $0.14", "Run", "Run"]);
  check("(n) the names are the steps' own: the gpu step's title (no ' swap'), the writer's catalog name; SWAP_NO_FACE's words", [
    IMAGE_DEF.steps.find((x) => x.key === "swap")?.title, IMAGE_DEF.steps.find((x) => x.key === "write")?.kind, getLlmModel(MODELS.swapPrompt)?.name, RC.RC_COPY.noFace === SWAP_NO_FACE,
  ], [RC.RECREATE_MODEL, "llm", RC.RECREATE_WRITER, true]);

  // the bodies
  const pb2 = RC.recreatePriceBodyOf("c-elena");
  check("(n) the price's dry run: ONE run of builtin:image on the stand-in photo, Steps 80, Batch 1, no outfit picture", pb2, { ref: "builtin:image", body: { inputs: { photo: "https://storage.realstagram.ai/estimate/stand-in.jpg", characterId: "c-elena", steps: 80, batch: 1, outfitId: null }, characterId: "c-elena", dryRun: true } });
  const photos = ["a", "b", "c", "d", "e"].map((x) => `https://storage.realstagram.ai/trending/instagram/${x}/0.jpg`);
  const rb5 = RC.recreateRunBodyOf({ characterId: "c-elena", refs, photos });
  check("(n) the run: ONE run, the shared inputs (her, her pictures by id, no outfit, 80 / 1), one item per post, concurrency 3, the note, no prompt", rb5, {
    ref: "builtin:image",
    body: { inputs: { characterId: "c-elena", refAssets: { face: "f2", body: "b2", expressions: null }, outfitId: null, steps: 80, batch: 1 }, items: photos.map((photo) => ({ photo })), characterId: "c-elena", concurrency: 3, note: "Recreated from Trending" },
  });
  check("(n) concurrency follows a small set (1 post → 1, 2 → 2); never more than 3", [1, 2, 3, 9].map((k) => RC.recreateRunBodyOf({ characterId: "c", refs, photos: Array.from({ length: k }, () => photos[0]) }).body.concurrency), [1, 2, 3, 3]);
  check("(n) the copy route's body: slide 1 of each post", RC.recreateCopyBodyOf(["p1", "p2"]), { items: [{ id: "p1", media: [0] }, { id: "p2", media: [0] }] });
  check("(n) the limits: ≤ 50 posts a run (the copy route's batch), 3 in flight", [RC.RECREATE_MAX, RC.RECREATE_CONCURRENCY, RC.RC_COPY.overMax(64)], [50, 3, "At most 50 posts per run — the first 50 of 64 go."]);

  // the sheet (its markup from props — the data hooks never run here)
  const RV = (typeof RSheet.RecreateSheetView === "function" ? RSheet : (RSheet as unknown as { default: typeof RSheet }).default).RecreateSheetView;
  const sheetHtml = (o: Partial<Parameters<typeof RV>[0]> = {}) =>
    renderToStaticMarkup(h(RV, {
      phone: false, posts: [p1, p2].map(RSheet.recreatePostOf), skipped: 1, chars: rcs, charId: "c-elena", onPick: noop, price: p2v, priceError: null, state: { kind: "idle" }, onRun: noop, onClose: noop, ...o,
    }));
  const sh = sheetHtml();
  check("(n) the sheet: the page placement, the title, the subtitle, the collapse glyph", [/<aside class="cs-sheet page" aria-label="Recreate 2 posts with Qwen" data-recreate-sheet="true">/.test(sh), />Image · Qwen 2\.1 · slide 1 of each post · a paid run</.test(sh), /aria-label="Collapse" title="Collapse — your settings stay"/.test(sh)], [true, true, true]);
  check("(n) the sheet: the posts' slide 1 (two thumbs), '2 posts · slide 1 of each', the skipped reel's line", [(sh.match(/<span class="th" title="@lena\.moves">/g) ?? []).length, />2 posts · slide 1 of each</.test(sh), /data-rc-skipped="true">1 reel in the selection is skipped — reels go through Video\.</.test(sh)], [2, true, true]);
  check("(n) the sheet: ONE character (radio chips), Elena picked; a character without a face marked", [(sh.match(/role="radio"/g) ?? []).length, /aria-checked="true" class="on"[^>]*data-character="c-elena"/.test(sh), /data-character="c-isa" data-noface=""/.test(sh)], [3, true, true]);
  check("(n) the sheet: her pictures Face · Body (sent) · Expressions · none", [...sh.matchAll(/data-role="([a-z]+)" data-sent="([01])"><span class="th">(?:<img[^>]*\/>)?<\/span><span class="l">([^<]+)</g)].map((m) => `${m[1]}:${m[2]}:${m[3]}`), ["face:1:Face", "body:1:Body", "expressions:0:Expressions · none"]);
  check("(n) the sheet: Steps 80 · Batch 1 fixed (not editable), the prompt written per post by Gemini 3.8 Flash", [/data-rc-fixed="true"><span aria-disabled="true">Steps <b>80<\/b><\/span><span aria-disabled="true">Batch <b>1<\/b><\/span>/.test(sh), /Written per post by Gemini 3\.8 Flash/.test(sh), /<input|<textarea/.test(sh)], [true, true, false]);
  check("(n) the sheet's foot: ≈ $0.14, '2 pictures · estimated', the two lines, Run 2 · ≈ $0.14 (on), the hint", [/<span class="v">≈ \$0\.14<\/span><span class="s">2 pictures · estimated<\/span>/.test(sh), (sh.match(/class="cs-line"/g) ?? []).length, /aria-disabled="false" data-rc-run="true">Run 2 · ≈ \$0\.14</.test(sh), /Run is the only step that spends/.test(sh)], [true, 2, true, true]);
  const nf = sheetHtml({ charId: "c-isa" });
  check("(n) a character with no face: the words, Run off", [/rc-warn" data-rc-refs-line="true">Isabelle has no face picture yet — Qwen 2\.1 needs a face picture: its head swap is built on it\.</.test(nf), /aria-disabled="true" data-rc-run="true"/.test(nf)], [true, true]);
  check("(n) no price yet: Run off, 'Asking the price…'; busy: Run says what it does; a refusal shown in its words", [
    /aria-disabled="true" data-rc-run="true">Run</.test(sheetHtml({ price: RC.recreatePriceOf(null, 2) })) && /Asking the price…/.test(sheetHtml({ price: RC.recreatePriceOf(null, 2) })),
    /aria-disabled="true" data-rc-run="true">Copying the photos…</.test(sheetHtml({ state: { kind: "busy", words: RC.RC_COPY.copying } })),
    /data-refused="true"><span class="t">The daily cap is reached\.</.test(sheetHtml({ state: { kind: "error", words: "The daily cap is reached." } })),
  ], [true, true, true]);
  const ph = sheetHtml({ phone: true });
  check("(n) the phone's sheet: the page sheet over a scrim, Collapse, short names, one price line", [/<div class="cs-phone page" data-recreate-sheet="true"><button type="button" class="cs-scrim"/.test(ph), /data-collapse="true">Collapse</.test(ph), />Elena<\/button>/.test(ph), /data-rc-price="true">Qwen 2\.1 \$0\.13 · Gemini 3\.8 Flash \$0\.01 · estimated</.test(ph)], [true, true, true, true]);
  check("(n) no provider named anywhere in the sheet", /atlas|openrouter|runpod/i.test(sh + ph), false);
}

// ── (o) HS1: press and hold ──────────────────────────────────────────────────────────────────────────────────────
{
  const { holdAction } = await import("@/lib/ui/useHold");
  const noop = () => {};
  const pic = (url: string) => ({ kind: "image" as const, url, poster_url: null, width: 1080, height: 1350, duration_seconds: null, bytes: null, content_type: "image/jpeg" });
  const vid = qRows[0].item.media[0];
  const [post, vpost] = reelRowsOf(
    [
      item("profile:instagram:H1", { type: "carousel", created_at: "2026-10-12T10:00:00.000Z", media: [pic("https://cdn.agency.example/h1-0.jpg"), pic("https://cdn.agency.example/h1-1.jpg")] }),
      item("profile:instagram:H2", { type: "carousel", created_at: "2026-10-11T10:00:00.000Z", media: [vid, pic("https://cdn.agency.example/h2-1.jpg")] }),
    ],
    chars,
    profiles,
    [],
  );
  // the tile's own rule (ReelTileView: `may = canPick ?? !t.carousel`), then holdAction — as the tile asks it
  const tileMay = (r: ReelRow, canPick?: boolean) => canPick ?? !tileOf(r, elena, chars).carousel;
  const act = (r: ReelRow, o: { select?: boolean; canPick?: boolean; enter?: boolean } = {}) => holdAction({ select: !!o.select, may: tileMay(r, o.canPick), enter: o.enter ?? true });
  check("(o) the Trending tab: a reel's hold enters the mode, a carousel's does nothing", [act(qRows[0]), act(qRows[2])], ["enter", null]);
  check("(o) a library (canPick = libraryPick): a picture-first post enters, a post opening on a video does nothing", [act(post, { canPick: RC.libraryPick(post) }), act(vpost, { canPick: RC.libraryPick(vpost) })], ["enter", null]);
  check("(o) a view without Select mode (no onHold — Highlights): nothing", act(qRows[0], { enter: false }), null);
  check("(o) in the mode a hold is the click: the toggle (a carousel on the Trending tab: still nothing)", [act(qRows[0], { select: true }), act(post, { select: true, canPick: true }), act(qRows[2], { select: true })], ["toggle", "toggle", null]);
  // the handlers never render (VT2 repinned: out of the mode onHold now also draws the hover box — the rest is the same)
  const tile = (o: Record<string, unknown>, r: ReelRow = qRows[0]) =>
    renderToStaticMarkup(h(ReelTileView, { t: tileOf(r, elena, chars), id: r.item.id, media: { kind: "video", url: r.item.media[0].url, poster_url: r.item.media[0].poster_url }, square: false, phone: false, open: false, library: false, ...o }));
  const HOV = '<span class="tr-chk hov" aria-hidden="true" data-pickbox="true" title="Select"></span>';
  check("(o) the tile's markup with onHold = without + the hover box (out of the mode); the same in it", [tile({ onHold: noop }).replace(HOV, "") === tile({}), tile({ select: true, selected: true, onToggle: noop, onHold: noop }) === tile({ select: true, selected: true, onToggle: noop })], [true, true]);
  // VT2 (Daniel's change A): the hover box — a pickable tile, the desktop, outside the mode, a view with the mode (onHold)
  // SR3 follow-up: the Trending tab hands each tile `pick` (libraryPick) — a tile without it (here) keeps the tile's own rule
  check("(o) VT2 the hover box: before the region code (it moves over on hover, as in the mode); none on a carousel without `pick` (a post opening on a video, any tab), the phone, in the mode, or without onHold (Highlights)", [
    tile({ onHold: noop }).includes(`${HOV}<span class="tr-rg">`), count(tile({ onHold: noop }, qRows[2]), "tr-chk"), count(tile({ onHold: noop, phone: true }), "tr-chk"), count(tile({ onHold: noop, select: true, onToggle: noop }), "tr-chk hov"), count(tile({}), "tr-chk"),
  ], [true, 0, 0, 0, 0]);
  check("(o) VT2 a picture-first post (canPick — a library's, and since SR3 the Trending tab's) wears the box too", count(tile({ onHold: noop, canPick: true }, qRows[2]), "tr-chk hov"), 1);
  const trCss = readFileSync("src/components/trending/trending.css", "utf8");
  check("(o) VT2 the box's CSS: hidden at rest (opacity 0, 120 ms), shown on hover / focus with the region at 34, never on a touch screen; the grid's foot 68 / 72 clear of the control", [
    trCss.includes(".tr-tile>.tr-chk.hov{opacity:0;pointer-events:auto;cursor:pointer;transition:opacity 120ms ease-out}"),
    trCss.includes("@media (hover:hover){.tr-tile:hover>.tr-chk.hov{opacity:1}.tr-tile:hover>.tr-chk.hov~.tr-rg{left:34px}}"),
    trCss.includes("@media (hover:none){.tr-tile>.tr-chk.hov{display:none}}"),
    // DS1 (2026-11-27) repin: the band's row 1 is the 60 px title row, so the grid starts at 153 (48 + 60 + 44 + the hairline)
    trCss.includes(".tr-scroll{position:fixed;left:0;right:0;top:153px;bottom:0;overflow-y:auto;overflow-x:hidden;padding:2px 2px 68px;"), // OV1 REPIN (12-11)
    trCss.includes("padding:0 0 72px;font-size:15px;scrollbar-width:none}"),
  ], [true, true, true, true, true]);
}

// ── (p) SP1: drag to keep selecting; the empty set leaves the mode ───────────────────────────────────────────────────
{
  const HM = await import("@/lib/ui/useHold");
  const TrendingReels = (typeof TrendingReelsMod === "function" ? TrendingReelsMod : (TrendingReelsMod as unknown as { default: typeof TrendingReelsMod }).default);
  const noop = () => {};
  // the tile's own rule (ReelTileView: may = canPick ?? !carousel), then paintAction — as the tile asks it
  const tileMay = (r: ReelRow, canPick?: boolean) => canPick ?? !tileOf(r, elena, chars).carousel;
  const pa = (r: ReelRow, o: { select?: boolean; picked?: boolean; canPick?: boolean; enter?: boolean } = {}) =>
    HM.paintAction({ select: !!o.select, may: tileMay(r, o.canPick), enter: o.enter ?? true, picked: !!o.picked });
  check("(p) paintAction on Trending's tiles: a reel picks (out of the mode: the way in), a picked reel unpicks, an unpicked one picks; a carousel on the Trending tab, a view without the mode (Highlights): no paint; a library's post (canPick) picks", [
    pa(qRows[0]), pa(qRows[0], { select: true, picked: true }), pa(qRows[0], { select: true }), pa(qRows[2]), pa(qRows[2], { select: true }), pa(qRows[0], { enter: false }), pa(qRows[2], { canPick: true }),
  ], [true, false, true, null, null, null, true]);
  const m0: ReadonlyMap<string, string> = new Map([["a", "A"]]);
  check("(p) setPickOf: in (with its row), out, unchanged → the same picks", [[...setPickOf(m0, "b", "B", true)], [...setPickOf(m0, "a", "A", false)], setPickOf(m0, "a", "A", true) === m0, setPickOf(m0, "b", "B", false) === m0], [
    [["a", "A"], ["b", "B"]], [], true, true,
  ]);

  // the Trending tab end to end: TrendingPage's handlers (holdSelect / onToggle / paintPick) over ReelTileView's wiring.
  // SR3 follow-up repin (2026-10-31): the tab picks what a library picks (`pick = libraryPick`, each tile handed it) — a reel
  // with its video, a post whose slide 1 is a picture; qRows[2] opens on a video (still skipped), `postT` a picture (picked)
  type Sel = { key: string; picks: ReadonlyMap<string, ReelRow> } | null;
  let st = null as Sel;
  const KEY = "reels";
  const [postT] = reelRowsOf([item("-100:30", { type: "carousel", media: [{ kind: "image", url: "https://cdn.agency.example/p.jpg", poster_url: null, width: 0, height: 0, duration_seconds: null, bytes: null, content_type: "image/jpeg" }] })], chars, profiles, []);
  const tabRows = [...qRows, postT!];
  const rowOf = (id: string) => tabRows.find((r) => r.item.id === id)!;
  const tabMay = (r: ReelRow) => tileMay(r, RC.libraryPick(r));
  const PMm = await import("@/components/trending/panel/panelModel");
  const PM_shape = (x: Sel) => PMm.countWordsOf(PMm.setShapeOf(setBarOf(new Set(x ? [...x.picks.keys()] : []), tabRows, tabRows, RC.libraryPick).rows));
  const on = () => !!st && st.key === KEY && HM.selectModeOn(st.picks);
  const page = {
    holdSelect: (id: string) => {
      const r = rowOf(id);
      if (!RC.libraryPick(r)) return false;
      st = { key: KEY, picks: new Map([[id, r]]) };
    },
    onToggle: (id: string) => {
      const r = rowOf(id);
      if (!st) return;
      const ids = toggleOf(new Set(st.picks.keys()), id);
      const m = new Map(st.picks);
      if (ids.has(id)) m.set(id, r);
      else m.delete(id);
      st = { ...st, picks: m };
    },
    paintPick: (id: string, value: boolean) => {
      const r = rowOf(id);
      if (!RC.libraryPick(r) || !st || st.key !== KEY) return;
      const m = setPickOf(st.picks, id, r, value);
      st = m === st.picks ? st : { ...st, picks: m };
    },
  };
  const grid = HM.paintMachine({ apply: page.paintPick, may: (id) => tabMay(rowOf(id)) });
  const press = (id: string, over: (string | null)[]) => {
    const r = rowOf(id);
    const select = on();
    const may = tabMay(r);
    const a = HM.holdAction({ select, may, enter: true });
    const act: (() => boolean | void) | null = a === "toggle" ? () => page.onToggle(id) : a === "enter" ? () => page.holdSelect(id) : null;
    const v = HM.paintAction({ select, may, enter: true, picked: select && !!st?.picks.has(id) });
    const t = HM.holdMachine({ set: () => 0, clear: noop }, { onHold: act, onPaint: act && v !== null ? (p) => (act() === false ? false : void grid.start(id, v, p.pointerId)) : null });
    t.down({ pointerId: 1, isPrimary: true, button: 0, clientX: 0, clientY: 0, pointerType: "mouse" });
    t.move({ pointerId: 1, isPrimary: true, button: 0, clientX: 20, clientY: 0, pointerType: "mouse" });
    for (const k of over) grid.over(k, 1);
    t.end({ pointerId: 1 });
    grid.end(1);
    const e = { prevented: false, preventDefault: () => void (e.prevented = true), stopPropagation: noop };
    t.click(e);
    return [t.state().phase, e.prevented];
  };
  const [r0, r1, car, r3] = qRows.map((r) => r.item.id);
  const p1 = press(r0, [r1, car, r3, r1, null]);
  check("(p) the Trending tab: press on a reel, drag over a reel · the carousel · a reel · the first again → the mode on, `3 selected` (the carousel skipped, each once), the click after swallowed", [on(), st ? [...st.picks.keys()] : null, p1], [true, [r0, r1, r3], ["idle", true]]);
  const bar = setBarOf(new Set(st ? [...st.picks.keys()] : []), qRows, qRows);
  check("(p) … the set bar reads them (newest first)", bar.rows.length, 3);
  press(r1, [r3]);
  check("(p) a press on a picked reel unpicks it and the picked reel it enters → `1 selected`, still on", [on(), st ? [...st.picks.keys()] : null], [true, [r0]]);
  press(car, [r0]);
  check("(p) a press on the carousel that opens on a video (not pickable) paints nothing", [on(), st ? [...st.picks.keys()] : null], [true, [r0]]);
  press(postT!.item.id, [car, r1]);
  check("(p) SR3: a press on a picture-first post on the Trending tab paints it in, with the reel it enters (the video-first post skipped) → a mixed set", [on(), st ? [...st.picks.keys()] : null, PM_shape(st)], [true, [r0, postT!.item.id, r1], "2 reels and 1 post"]);
  press(postT!.item.id, [r1]);
  page.onToggle(r0);
  check("(p) the empty set leaves the mode: the last reel's box clicked → off (the set bar gone, the hover boxes back)", on(), false);
  press(r3, [r0]);
  const both = [on(), st ? [...st.picks.keys()] : null];
  press(r3, [r0]);
  check("(p) out of the mode a paint enters it with both (the way in, then the paint); a paint from a picked reel that unpicks the last two ends it at once", [both, on()], [[true, [r3, r0]], false]);

  // the handlers never render
  const tile = (o: Record<string, unknown>, r: ReelRow = qRows[0]) =>
    renderToStaticMarkup(h(ReelTileView, { t: tileOf(r, elena, chars), id: r.item.id, media: { kind: "video", url: r.item.media[0].url, poster_url: r.item.media[0].poster_url }, square: false, phone: false, open: false, library: false, onHold: noop, ...o }));
  const paint = { start: noop };
  check("(p) the tile's markup with the paint = without (out of the mode, in it, Saved's draggable cell)", [
    tile({ paint }) === tile({}), tile({ paint, select: true, selected: true, onToggle: noop }) === tile({ select: true, selected: true, onToggle: noop }), tile({ paint, onDragStart: noop }) === tile({ onDragStart: noop }), /<div class="tr-cell" data-id="[^"]+" draggable="true">/.test(tile({ paint, onDragStart: noop })),
  ], [true, true, true, true]);
  const gridRows = qRows.map((r) => ({ id: r.item.id, t: tileOf(r, elena, chars), media: { kind: "video" as const, url: r.item.media[0].url, poster_url: r.item.media[0].poster_url } }));
  const g = (o: Record<string, unknown>) => renderToStaticMarkup(h(TrendingReels, { rows: gridRows, cols: 6, shape: "rows", phone: false, openKey: null, onOpen: noop, onHold: noop, ...o }));
  // SD1 (2026-12-14): Saved's draggable cell in Select mode — the checkbox a real target; nowhere else
  check("(p) SD1: the checkbox is a hit target (data-selbox) on a draggable cell in Select mode alone — not out of the mode, not on the phone, not without a drag", [
    tile({ paint, onDragStart: noop, select: true, selected: true, onToggle: noop }), tile({ paint, onDragStart: noop }), tile({ paint, onDragStart: noop, phone: true, select: true, onToggle: noop }), tile({ paint, select: true, onToggle: noop }),
  ].map((x) => [x.includes('draggable="true"'), x.includes("data-selbox")]), [[true, true], [true, false], [false, false], [false, false]]);
  check("(p) the grid's markup with onPaint = without", [g({ onPaint: noop }) === g({}), g({ onPaint: noop, select: true, selected: new Set([r0]), onToggle: noop }) === g({ select: true, selected: new Set([r0]), onToggle: noop })], [true, true]);

  // the wiring (source)
  const pg = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
  const rl = readFileSync("src/components/trending/TrendingReels.tsx", "utf8");
  check("(p) TrendingPage: the mode = this view's NON-EMPTY set; Clear = Done (the phone's too); a paint sets picks (setPickOf); the paint only where the view has the mode", [
    /const selOn = !!selState && !!selKey && selState\.key === selKey && selectModeOn\(selState\.picks\);/.test(pg), /const clearSel = endSelect;/.test(pg), /const m = setPickOf\(s\.picks, id, r, value\);/.test(pg), /onPaint=\{selKey && \(!embed \|\| selOn\) \? gridPaint : undefined\}/.test(pg), // ST1 REPIN (2026-12-01): not in the Studio, where a drag goes into the bar — DS1 REPIN (12-03): in the Studio while Select is on; OP3 (12-07) the stable gridPaint
  ], [true, true, true, true]);
  check("(p) TrendingReels: one usePaint per grid (the media under the pointer by its data-id — the line under it is not the tile); the tile paints through its hold's own action; Saved's cell refuses the browser's drag of a press on the media younger than the hold", [
    /const paint = usePaint\(onPaint, /.test(rl), /el\.closest\("\.tr-tile\[data-id\]"\)/.test(rl), /if \(held\(\) === false\) return false;\s*paint\.start\(id, value, p\);/.test(rl), /if \(dragAction\(press\.current, performance\.now\(\)\) === "paint"\) \{\s*e\.preventDefault\(\);\s*return;\s*\}\s*onDragStart\(id, e\);/.test(rl), /closest\?\.\("\.tr-tile"\) \? dragPressOf\(e, on, performance\.now\(\)\) : null/.test(rl), // SD1 REPIN (2026-12-14): the rule is useHold.ts dragAction (feed:ui-golden (sd1)) — a selected tile's picture drags at once
  ], [true, true, true, true, true]);
}

// ── (q) PI1: a picture of a post by itself ───────────────────────────────────────────────────────────────────────────
{
  const TM = await import("@/components/trending/trendingModel");
  const media = [0, 1, 2, 3].map((n) => ({ kind: (n === 1 ? "video" : "image") as "video" | "image", url: `https://storage.realstagram.ai/trending/instagram/p/${n}.${n === 1 ? "mp4" : "jpg"}`, poster_url: n === 1 ? "https://storage.realstagram.ai/trending/instagram/p/1.poster.jpg" : null, width: 1080, height: 1350, duration_seconds: n === 1 ? 6 : null, bytes: null, content_type: n === 1 ? "video/mp4" : "image/jpeg" }));
  const [post, single] = reelRowsOf([item("-100:77", { type: "carousel", media }), item("-100:78", { type: "carousel", media: [media[0]] })], chars, profiles, []);
  check("(q) every slide of a post carries `post` {id, index (0-based), of}; a single photo too; a reel none", [lbItemOf(post).post, lbItemOf(post, (x) => x, 2).post, lbItemOf(single).post, lbItemOf(qRows[0]).post], [
    { id: "-100:77", index: 0, of: 4 }, { id: "-100:77", index: 2, of: 4 }, { id: "-100:78", index: 0, of: 1 }, undefined,
  ]);
  check("(q) … the walk's keys unchanged (the bare id, then \"#<index>\")", TM.lbItemsOfEntry(post, null).map((x) => x.key), ["-100:77", "-100:77#1", "-100:77#2", "-100:77#3"]);
  check("(q) a picture tile: the corner `{slide + 1}/{N}` (the carousel corner), 3:4; the whole post `1/N`", [tileOf(post, null, chars, { slide: 1 }).corner, tileOf(post, null, chars, { slide: 3 }).corner, tileOf(post, null, chars).corner, tileOf(post, null, chars, { slide: 1 }).carousel], ["2/4", "4/4", "1/4", true]);
  const { thumbUrl } = await import("@/lib/thumb");
  const picHtml = renderToStaticMarkup(h(ReelTileView, { t: tileOf(post, null, chars, { slide: 2 }), id: "-100:77#3", media: { kind: media[2].kind, url: media[2].url, poster_url: null }, square: false, phone: false, open: false, library: false }));
  check("(q) … drawn: its own file (media[2]), the corner 3/4, the entry's id on the cell", [picHtml.includes(`src="${thumbUrl(media[2].url, 400)}"`) /* perf REPIN (12-06): its own file's 400 px preview */, /3\/4/.test(picHtml), /data-id="-100:77#3"/.test(picHtml)], [true, true, true]);
  const one = TM.lbItemsOfEntry(post, 1);
  check("(q) a picture entry's lightbox: ONE item — keyed pic:<id>#<n>, its id the address, that slide's file, `post` its picture, \"Picture 2 of 4 in the post\" leading the Info rows", [
    one.length, one[0].key, one[0].id, one[0].url, one[0].video, one[0].post, one[0].info[0], one[0].info.slice(1).map((r) => r.label),
  ], [1, "pic:-100:77#2", "-100:77#2", media[1].url, true, { id: "-100:77", index: 1, of: 4 }, { label: "Picture", value: "2 of 4 in the post" }, lbItemOf(post).info.map((r) => r.label)]);
  check("(q) the keys: entryOfLbKey (a picture's → its address; a whole post's slide → the post; an output's → its row) and lbKeyOfEntry (a picture tile opens its own item)", [
    TM.entryOfLbKey("pic:-100:77#2"), TM.entryOfLbKey("-100:77#2"), TM.entryOfLbKey("-100:77"), TM.entryOfLbKey("0a000000-0000-4000-8000-000000000001#0"),
    TM.lbKeyOfEntry("-100:77#2"), TM.lbKeyOfEntry("-100:77"), TM.PIC_KEY,
  ], ["-100:77#2", "-100:77", "-100:77", "0a000000-0000-4000-8000-000000000001", "pic:-100:77#2", "-100:77", "pic:"]);
}

// ── (r) SR3: Trending's and Saved's set bars per the rule, and the Studio panel ──────────────────────────────────────
{
  const PM = await import("@/components/trending/panel/panelModel");
  const SP = await import("@/components/trending/panel/StudioPanel");
  const TS = await import("@/components/trending/TrendingSelect");
  const CD = await import("@/components/trending/copy/useCopyData");
  const noop = () => {};
  const strip = (x: string) => x.replace(/<svg[\s\S]*?<\/svg>/g, "");
  const img = (n = 0) => ({ kind: "image" as const, url: `https://cdn.agency.example/p${n}.jpg`, poster_url: null, width: 0, height: 0, duration_seconds: null, bytes: null, content_type: "image/jpeg" });
  const reels = (n: number, from = 0) => reelRowsOf(Array.from({ length: n }, (_, i) => item(`-200:${from + i}`)), chars, profiles, []);
  const posts = (n: number, from = 0) => reelRowsOf(Array.from({ length: n }, (_, i) => item(`-300:${from + i}`, { type: "carousel", media: [img(0), img(1)] })), chars, profiles, []);
  /** Saved's picture of a post (PI1: the entry's id `<id>#<n>`, `slide` 0-based) */
  const pics = (n: number) => posts(n, 50).map((r, i) => ({ ...r, item: { ...r.item, id: `${r.item.id}#${(i % 2) + 1}` }, slide: i % 2 }));

  // the shape
  const s7 = PM.setShapeOf(reels(7));
  const mix = PM.setShapeOf([...reels(5), ...posts(2)]);
  check("(r) the shape: 7 reels → main reel; 5 reels + 2 posts → main reel, both kinds said in order; a reel row / a post row / a picture row", [
    [s7.n, s7.main, s7.kinds], [mix.n, mix.main, mix.kinds, mix.counts], [PM.kindOfRow(reels(1)[0]!), PM.kindOfRow(posts(1)[0]!), PM.kindOfRow(pics(1)[0]!), PM.kindOfRow(qRows[2]!)],
  ], [[7, "reel", ["reel"]], [7, "reel", ["reel", "post"], { reel: 5, post: 2, photo: 0, output: 0 }], ["reel", "post", "photo", "post"]]);
  const tie = PM.setShapeOf([...posts(1), ...reels(1)]);
  const pm = PM.setShapeOf([...reels(2), ...posts(5)]);
  const outs = PM.setShapeOf([], 3);
  check("(r) the main kind: a tie → the destinations' order (reel first); posts in the majority → post; outputs only → none (n counts them)", [tie.main, pm.main, [outs.main, outs.n, outs.entries.length]], ["reel", "post", [null, 3, 0]]);
  check("(r) the words: '7 reels' · '5 reels and 2 posts' · '1 reel' · '5 reels, 2 posts and 1 output' · '2 photos'", [
    PM.countWordsOf(s7), PM.countWordsOf(mix), PM.countWordsOf(PM.setShapeOf(reels(1))), PM.countWordsOf(PM.setShapeOf([...reels(5), ...posts(2)], 1)), PM.countWordsOf(PM.setShapeOf(pics(2))),
  ], ["7 reels", "5 reels and 2 posts", "1 reel", "5 reels, 2 posts and 1 output", "2 photos"]);

  // §4.3 Where they go — the drawn table, verbatim
  const lines = (s: ReturnType<typeof PM.setShapeOf>) => PM.PANEL_DESTS.map((d) => PM.destLineOf(d, s));
  check("(r) §4.3 all reels: Wan 3.0 · Seedance 2.5 · Image · Carousel", lines(s7), [
    "Copies each reel. Opens them lined up in bulk.", "Takes no reel. It makes originals from templates.", "Takes photos, not reels.", "Takes posts, not reels.",
  ]);
  check("(r) §4.3 5 reels + 2 posts", lines(mix), [
    "Opens the 5 reels in bulk. Leaves out 2 posts.", "Takes no reel or post. It makes originals from templates.", "5 of the 7 are reels. Pick photos only to use it.", "5 of the 7 are reels. Pick posts only to use it.",
  ]);
  // the undrawn shapes: the same rule, said the same way (docs/changes/2026-10-31-studio-round-11.md "SR3 — Strings")
  check("(r) all photos (3) → Image picked; all posts (3) → Carousel picked (one at a time this round)", [lines(PM.setShapeOf(pics(3))), lines(PM.setShapeOf(posts(3)))], [
    ["Takes reels, not photos.", "Takes no photo. It makes originals from templates.", "One photo at a time for now: opens the first of the 3.", "Takes posts, not photos."],
    ["Takes reels, not posts.", "Takes no post. It makes originals from templates.", "Takes photos, not posts.", "One post at a time for now: opens the first of the 3."],
  ]);
  check("(r) one photo · one post · one reel (the picked line)", [PM.destLineOf("image", PM.setShapeOf(pics(1))), PM.destLineOf("carousel", PM.setShapeOf(posts(1))), PM.destLineOf("wan", PM.setShapeOf(reels(1)))], [
    "Puts her in the photo. Opens it in Image.", "Makes her version of the post. Opens it in Carousel.", "Copies the reel. Opens it in Wan 3.0 Prime.",
  ]);
  check("(r) 2 reels + 5 posts (posts the majority): Carousel picked, the rest greyed with the counts", lines(pm), [
    "5 of the 7 are posts. Pick reels only to use it.", "Takes no reel or post. It makes originals from templates.", "5 of the 7 are posts. Pick photos only to use it.", "Opens the first of the 5 posts. Leaves out 2 reels.",
  ]);
  check("(r) a tie (1 reel + 1 post): 'is a'; reels + outputs: the outputs left out; outputs only: nothing can go", [
    lines(tie), PM.destLineOf("wan", PM.setShapeOf(reels(3), 2)), lines(outs).map((l) => l),
  ], [
    ["Opens the reel. Leaves out 1 post.", "Takes no reel or post. It makes originals from templates.", "1 of the 2 is a reel. Pick photos only to use it.", "1 of the 2 is a reel. Pick posts only to use it."],
    "Opens the 3 reels in bulk. Leaves out 2 outputs.",
    ["Takes reels, not outputs.", "Takes no output. It makes originals from templates.", "Takes photos, not outputs.", "Takes posts, not outputs."],
  ]);

  // the panel's view
  const v7 = PM.panelViewOf(s7, "trending", null);
  check("(r) §4.2 all reels: 'Do 7 in the Studio' / '7 reels from Trending'; Wan 3.0 Prime picked, the rest greyed; the line; 'Open 7 in the Studio'; the note; the dock", [
    v7.title, v7.sub, v7.dests.map((d) => `${d.name}:${d.state}:${d.picture}`), v7.dest, v7.explain, v7.openLabel, v7.note, v7.dockTitle, v7.dockPicture, v7.dests[0]!.strong,
  ], [
    "Do 7 in the Studio", "7 reels from Trending", ["Wan 3.0 Prime:picked:/studio/door/wan.webp", "Seedance 2.5:greyed:/studio/door/seedance.webp", "Image:greyed:/studio/door/image.webp", "Carousel:greyed:/studio/door/carousel.webp"], "wan",
    "Opens Wan 3.0 Prime with the 7 reels lined up in bulk. Her pictures, the outfit, a note and the settings are set there, each reel shows its price, and nothing runs until you press Run.",
    "Open 7 in the Studio", "Nothing is paid here. Each reel shows its price in the Studio.", "Wan 3.0 Prime · 7 reels", "/studio/door/wan.webp", false,
  ]);
  const vm = PM.panelViewOf(mix, "trending", "wan");
  check("(r) §4.2 mixed: '5 reels and 2 posts, from Trending' (the comma); the picked line strong (ink 500); 'Open 5 reels in the Studio'; the line counts the reels", [
    vm.title, vm.sub, vm.dests[0]!.strong, vm.openLabel, vm.explain.startsWith("Opens Wan 3.0 Prime with the 5 reels lined up in bulk."), vm.dockTitle,
  ], ["Do 7 in the Studio", "5 reels and 2 posts, from Trending", true, "Open 5 reels in the Studio", true, "Wan 3.0 Prime · 5 reels"]);
  const vp = PM.panelViewOf(PM.setShapeOf(pics(3)), "saved", null);
  const vc = PM.panelViewOf(PM.setShapeOf(posts(1)), "saved", null);
  check("(r) Saved's 3 photos: Image picked, 'Open 1 photo in the Studio' (the first — several are out of this round), its note; one post: 'Open 1 in the Studio'", [
    [vp.sub, vp.dest, vp.openLabel, vp.explain, vp.note, vp.dockTitle], [vc.sub, vc.dest, vc.openLabel, vc.explain, vc.dockTitle],
  ], [
    ["3 photos from Saved", "image", "Open 1 photo in the Studio", "Opens Image with the first photo. The settings are set there, it shows its price, and nothing runs until you press Run.", "Nothing is paid here. It shows its price in the Studio.", "Image · 1 photo"],
    ["1 post from Saved", "carousel", "Open 1 in the Studio", "Opens Carousel with the post. The settings are set there, it shows its price, and nothing runs until you press Run.", "Carousel · 1 post"],
  ]);
  check("(r) the picked destination: kept when it can be picked; a greyed one (Seedance, a stale pick) → the set's default; outputs only → none, Open off", [
    PM.destOf(s7, "wan"), PM.destOf(s7, "seedance"), PM.destOf(s7, "carousel"), PM.destOf(pm, "wan"), PM.destOf(outs, "wan"), PM.panelViewOf(outs, "saved", null).openLabel, PM.openHrefOf(outs, null, null),
  ], ["wan", "wan", "wan", "carousel", null, "Open in the Studio", null]);

  // §4.5 Open in the Studio
  // CB1 REPIN (2026-12-01): Carousel → the Image Studio's Carousel engine with the post's slides (the Carousels page was removed)
  // CB2 REPIN (2026-12-01): Carousel → the Image Studio's Character swap with the post's slides (swap first, then the Carousel)
  check("(r) §4.5 Open: Wan 3.0 → the reels in the set's order, for, src (the bulk); one reel → the single screen; Image → the first photo (its address); Carousel → the first post on the Image Studio's Character swap", [
    PM.openHrefOf(PM.setShapeOf(reels(3)), "wan", "c-elena"), PM.openHrefOf(mix, "wan", "c-elena"), PM.openHrefOf(PM.setShapeOf(reels(1)), "wan", "c-elena"),
    PM.openHrefOf(PM.setShapeOf(pics(2)), "image", "c-isa"), PM.openHrefOf(PM.setShapeOf(posts(2)), "carousel", null), PM.openHrefOf(s7, "seedance", null),
  ], [
    // OS2 REPIN (2026-12-03): the old /studio/wan · /studio/image screens are gone — reels → the Video Studio's Character swap,
    // a photo → the Image Studio's Character swap with its post
    "/studio?engine=character-swap&reels=-200%3A0%2C-200%3A1%2C-200%3A2&for=c-elena&kind=video", "/studio?engine=character-swap&reels=-200%3A0%2C-200%3A1%2C-200%3A2%2C-200%3A3%2C-200%3A4&for=c-elena&kind=video", "/studio?engine=character-swap&reels=-200%3A0&for=c-elena&kind=video",
    "/studio?engine=character-swap&carousel=-300%3A50&for=c-isa&kind=image", "/studio?engine=character-swap&carousel=-300%3A0&kind=image", null,
  ]);
  check("(r) For's default (the Copy sheet's rule): a pick of ours → the shared For → the filter → the last used → the first", [
    PM.panelCharacterOf({ picked: "c-isa", forIds: ["c-elena"], hint: null, last: null, ids: ["c-elena", "c-isa"] }),
    PM.panelCharacterOf({ picked: "gone", forIds: ["c-elena", "c-elena"], hint: "c-isa", last: null, ids: ["c-elena", "c-isa"] }),
    PM.panelCharacterOf({ picked: null, forIds: ["c-elena", null], hint: "c-isa", last: "c-aria", ids: ["c-elena", "c-isa", "c-aria"] }),
    PM.panelCharacterOf({ picked: null, forIds: [null], hint: null, last: "c-aria", ids: ["c-elena", "c-isa", "c-aria"] }),
    PM.panelCharacterOf({ picked: null, forIds: [], hint: "gone", last: null, ids: ["c-isa"] }), PM.panelCharacterOf({ picked: null, forIds: [], hint: null, last: null, ids: [] }),
  ], ["c-isa", "c-elena", "c-isa", "c-aria", "c-isa", null]);

  // the H4 store keeps `dest` (Open clears the set's key; leaving Select mode the scope)
  const K = CD.inputsKey("set", ["-200:1", "-200:0"]);
  CD.saveInputs(K, { ...CD.EMPTY_INPUTS, dest: "wan", charPicked: "c-isa" });
  const kept = CD.loadInputs("set", ["-200:0", "-200:1"]);
  const moved = CD.loadInputs("set", ["-200:0", "-200:1", "-200:2"]);
  CD.clearInputs({ key: K });
  check("(r) the H4 store: dest + For kept under the set's key (collapse / reopen), carried to a changed set; Open clears the key; EMPTY_INPUTS.dest null", [[kept?.dest, kept?.charPicked], [moved?.dest, moved?.charPicked], CD.loadInputs("set", ["-200:0", "-200:1"]), CD.EMPTY_INPUTS.dest], [["wan", "c-isa"], ["wan", "c-isa"], null, null]);

  // the set bar per the rule (§4.1)
  const tools = h(TS.ToolsTrending, { n: 7, ids: "a\nb", onSave: noop, onDownload: noop, busy: false });
  const sbTipped = renderToStaticMarkup(h(TS.ActionSetBar, { n: 7, hidden: 0, allN: 225, title: "7 reels", onSelectAll: noop, onClear: noop, tools, canDo: true, onDo: noop, onDone: noop }));
  const sb = noTips(sbTipped);
  // CT4: the shared set bar's tools carry the hover tips (data-tip + data-tip-say); the pins below read the bar without them
  check("(r) CT4 every button of the set bar carries a hover tip", [(sbTipped.match(/<button /g) ?? []).length === (sbTipped.match(/ data-tip="/g) ?? []).length, / data-tip="Save to a collection" data-tip-say="Saves the selected items into one of your folders\. Nothing is copied\."/.test(sbTipped)], [true, true]);
  check("(r) §4.1 the set bar: the selection pill (Select all 225 · '7 selected' titled '7 reels' · Clear the selection) · the tools pill (Save to a collection · Download 7 originals · Copy 7 ids) · Do in the Studio (titled, no price) · Done (Leave Select mode)", strip(sb),
    '<div class="tr-acts" data-setbar="true"><div class="tr-pill" role="group" aria-label="The selection" data-sel-pill="true"><button type="button" class="ib sq" aria-label="Select all 225" title="Select all 225" aria-disabled="false" data-select-all="true"></button><span class="n" title="7 reels" data-sel-line="true">7 selected</span><button type="button" class="ib sq x" aria-label="Clear the selection" title="Clear the selection" data-clear="true"></button></div><div class="tr-pill" role="group" aria-label="Do with the selection" data-tools="true"><button type="button" class="ib" aria-label="Save to a collection" title="Save to a collection" aria-disabled="false" data-set-save="true"></button><button type="button" class="ib" aria-label="Download 7 originals" title="Download 7 originals" aria-disabled="false" data-set-download="true"></button><button type="button" class="ib" aria-label="Copy 7 ids" title="Copy 7 ids" aria-disabled="false" data-copy-ids="true"></button></div><button type="button" class="tr-do" aria-disabled="false" title="Pick where they go: Wan 3.0 Prime, Seedance 2.5, Image or Carousel" data-do-studio="true">Do in the Studio</button><button type="button" class="tr-quiet" title="Leave Select mode" data-select-done="true">Done</button></div>');
  const icons = [...sb.matchAll(/<svg width="(\d+)" height="\d+" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="([\d.]+)"/g)].map((m) => `${m[1]}/${m[2]}`);
  check("(r) one icon set: select all 15 · × 13 (stroke 2) · the tools 16 at stroke 1.8 · the Studio glyph 14; no '…', no '$', no underline class", [icons, /…|\$|class="ln"/.test(sb)], [["15/1.8", "13/2", "16/1.8", "16/1.8", "16/1.8", "14/1.8"], false]);
  check("(r) the drawn paths: folder-plus, download, copy, the Studio frame + play", [
    sb.includes('d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z M12 10.5v5 M9.5 13h5"'), sb.includes('d="M12 4v11 M7 10l5 5 5-5 M5 20h14"'), sb.includes('d="M9 9h11v11H9z M5 15H4V4h11v1"'),
    sb.includes('<path d="M3.5 5h17v14h-17z"></path><path d="M10 9.5v5l4.2-2.5z" fill="currentColor"></path>'), sb.includes('d="M8 8h12v12H8z M4 16V4h12 M11 14l2 2 4-4"'),
  ], [true, true, true, true, true]);
  const off = strip(renderToStaticMarkup(h(TS.ActionSetBar, { n: 0, hidden: 0, allN: 0, title: "", onSelectAll: noop, onClear: noop, tools: h(TS.ToolsTrending, { n: 0, ids: "", onSave: noop, onDownload: noop, busy: false }), canDo: false, onDo: noop, onDone: noop })));
  check("(r) nothing selected: Do in the Studio off (aria-disabled — .4 in the css), the tools off, the hint in the pill; a filter hiding some: '3 selected · 1 hidden'; a download running: off + aria-busy", [
    /class="tr-do" aria-disabled="true"/.test(off), (off.match(/class="ib" [^>]*aria-disabled="true"/g) ?? []).length, />Click reels to select them</.test(off), PM.selLineOf(3, 1),
    /aria-label="Download 7 originals" title="Download 7 originals" aria-disabled="true" aria-busy="true"/.test(renderToStaticMarkup(h(TS.ToolsTrending, { n: 7, ids: "a", onSave: noop, onDownload: noop, busy: true }))),
  ], [true, 3, true, "3 selected · 1 hidden", true]);
  check("(r) one: 'Download 1 original' · 'Copy 1 id'", [PM.PANEL_COPY.download(1), PM.PANEL_COPY.copyIds(1)], ["Download 1 original", "Copy 1 id"]);
  // SR3 follow-up: Download takes posts too (every file) — the copy route's calls stay ≤ 8 items and ≤ 60 files
  const dl = (n: number, post = false, files = 1) => Array.from({ length: n }, (_, i) => ({ id: `x${post ? "p" : "r"}${i}`, post, files }));
  check("(r) Download's calls: 10 reels → 8 + 2; 7 posts of 20 files → 3 + 3 + 1 (≤ 60 files); 2 posts of 30 + a reel (one file whatever it says) → 2 + 1 (the 61st file waits)", [
    downloadChunksOf(dl(10)).map((c) => c.length), downloadChunksOf(dl(7, true, 20)).map((c) => c.length), downloadChunksOf([...dl(2, true, 30), ...dl(1, false, 99)]).map((c) => c.length), downloadChunksOf([]).length,
  ], [[8, 2], [3, 3, 1], [2, 1], 0]);
  const sv = strip(renderToStaticMarkup(h(TS.ToolsSaved, { n: 9, ids: "a", idsN: 7, onMove: noop, onDownload: noop, busy: false, onRemove: noop, removeLabel: "Remove from folder", removeSay: "Says where they stay." })));
  check("(r) Saved's tools (SR3's words): Move to a collection · Download 9 originals · Copy 7 ids (the entries) · RS1: Remove from folder, the one in words", [
    [...sv.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]), [...sv.matchAll(/<span class="t">([^<]+)</g)].map((m) => m[1]),
  ], [["Move to a collection", "Download 9 originals", "Copy 7 ids", "Remove from folder"], ["Remove from folder"]]);
  const pb = noTips(strip(renderToStaticMarkup(h(TS.PhoneActionBar, { tools: h(TS.ToolsTrending, { phone: true, n: 3, ids: "a", onSave: noop, onDownload: noop, busy: false }), canDo: true, onDo: noop }))));
  check("(r) the phone's bar (390): the tools as 44 × 48 icon buttons (.sec) + the black Do in the Studio (no price); Saved's leaves Copy ids out", [
    pb, [...strip(renderToStaticMarkup(h(TS.ToolsSaved, { phone: true, n: 2, ids: "a", idsN: 2, onMove: noop, onDownload: noop, busy: false, onRemove: noop, removeLabel: "Remove from Saved", removeSay: "Says where they stay." }))).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]),
  ], [
    '<div class="hl-abar tr-abar" role="toolbar" aria-label="Select" data-sel-bar="true"><span class="hl-glass up" aria-hidden="true"></span><button type="button" class="sec" aria-label="Save to a collection" title="Save to a collection" aria-disabled="false" data-set-save="true"></button><button type="button" class="sec" aria-label="Download 3 originals" title="Download 3 originals" aria-disabled="false" data-set-download="true"></button><button type="button" class="sec" aria-label="Copy 3 ids" title="Copy 3 ids" aria-disabled="false" data-copy-ids="true"></button><button type="button" class="pri do" aria-disabled="false" title="Pick where they go: Wan 3.0 Prime, Seedance 2.5, Image or Carousel" data-do-studio="true"><span class="t">Do in the Studio</span></button></div>',
    ["Move to a collection", "Download 2 originals", "Remove from Saved"],
  ]);

  // the panel rendered
  const pchars = [{ id: "c-elena", name: "Elena/Valentine", avatar: "https://storage.realstagram.ai/e.jpg" }, { id: "c-isa", name: "Isabelle", avatar: null }];
  // (React 19 hoists an image preload link into static markup — not the panel's own markup)
  const panel = (o: Record<string, unknown> = {}) =>
    renderToStaticMarkup(h(SP.StudioPanelView, { v: v7, chars: pchars, charId: "c-elena", canOpen: true, onPick: noop, onChar: noop, onCollapse: noop, onExpand: noop, onOpen: noop, ...o })).replace(/<link rel="preload"[^>]*\/>/g, "");
  const pd = panel();
  check("(r) §4.2 the panel: the aside, the collapse button (aria 'Collapse', title 'Collapse — your settings stay'), the title over the sub", [
    /^<aside class="tp-panel" aria-label="Do in the Studio" data-studio-panel="true"><div class="tp-head"><button type="button" class="tp-ib" aria-label="Collapse" title="Collapse — your settings stay" data-collapse="true"><svg[^>]*><path d="M6 6l6 6-6 6 M13 6l6 6-6 6"><\/path><\/svg><\/button><span class="tx"><span class="t">Do 7 in the Studio<\/span><span class="s">7 reels from Trending<\/span><\/span><\/div>/.test(pd),
  ], [true]);
  check("(r) Where they go: a radiogroup of four radios — Wan 3.0 Prime checked; the greyed aria-disabled; the door's pictures; the lines", [
    /<span class="tp-lab">Where they go<\/span><div class="tp-dests" role="radiogroup" aria-label="Where they go">/.test(pd),
    [...pd.matchAll(/<button type="button" role="radio" aria-checked="(true|false)" aria-disabled="(true|false)" class="tp-dest (\w+)" data-dest="(\w+)"><img src="([^"]+)" alt=""\/><span class="tx"><span class="n">([^<]+)<\/span><span class="(l(?: strong)?)">([^<]+)</g)].map((m) => [m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]]),
  ], [true, [
    ["true", "false", "picked", "wan", "/studio/door/wan.webp", "Wan 3.0 Prime", "l", "Copies each reel. Opens them lined up in bulk."],
    ["false", "true", "greyed", "seedance", "/studio/door/seedance.webp", "Seedance 2.5", "l", "Takes no reel. It makes originals from templates."],
    ["false", "true", "greyed", "image", "/studio/door/image.webp", "Image", "l", "Takes photos, not reels."],
    ["false", "true", "greyed", "carousel", "/studio/door/carousel.webp", "Carousel", "l", "Takes posts, not reels."],
  ]]);
  check("(r) For: the character chips (radios, the avatar or the blank), Elena checked; the line; the footer — Open 7 in the Studio + the arrow, the note; no '$', no outfit", [
    /<span class="tp-lab">For<\/span><div class="tp-chars" role="radiogroup" aria-label="For which character"><button type="button" role="radio" aria-checked="true" class="tp-char on" data-char="c-elena"><img src="[^"]+" alt=""\/>Elena\/Valentine<\/button><button type="button" role="radio" aria-checked="false" class="tp-char" data-char="c-isa"><span class="av"><\/span>Isabelle<\/button><\/div><\/section>/.test(pd),
    pd.includes(`<span class="tp-line">${v7.explain}</span>`),
    /<div class="tp-foot"><button type="button" class="tp-open" aria-disabled="false" data-open-studio="true">Open 7 in the Studio<svg[^>]*><path d="M5 12h14 M13 6l6 6-6 6"><\/path><\/svg><\/button><span class="tp-note">Nothing is paid here\. Each reel shows its price in the Studio\.<\/span><\/div><\/aside>$/.test(pd),
    /\$|[Oo]utfit/.test(pd.replace(v7.explain, "")),
  ], [true, true, true, false]);
  check("(r) the mixed panel: the Wan line strong; no characters yet (null) → For waits empty; none ([]) → no For", [
    /data-dest="wan"><img[^>]*\/><span class="tx"><span class="n">Wan 3\.0 Prime<\/span><span class="l strong">Opens the 5 reels in bulk\. Leaves out 2 posts\.<\/span>/.test(panel({ v: vm })),
    /tp-chars" role="radiogroup" aria-label="For which character"><\/div>/.test(panel({ chars: null })), /tp-chars/.test(panel({ chars: [] })),
  ], [true, true, false]);
  check("(r) §4.4 collapsed: the dock — expand (aria + title 'Open the panel again'), the picture, 'Wan 3.0 Prime · 7 reels' over 'for Elena/Valentine', Open in the Studio", strip(panel({ collapsed: true })),
    '<div class="tp-dock" role="region" aria-label="Do in the Studio, collapsed" data-studio-dock="true"><button type="button" class="tp-ib" aria-label="Open the panel again" title="Open the panel again" data-expand="true"></button><img class="pic" src="/studio/door/wan.webp" alt=""/><span class="tx"><span class="t">Wan 3.0 Prime · 7 reels</span><span class="s">for Elena/Valentine</span></span><button type="button" class="go" aria-disabled="false" data-open-studio="true">Open in the Studio</button></div>');
  const ph = panel({ phone: true });
  check("(r) the phone (not drawn): the shell's bottom sheet — the title, Done reads 'Collapse', the sub, the same body (short names), Open; collapsed on the phone draws nothing", [
    /<section class="hl-sheet" aria-label="Do 7 in the Studio">[\s\S]*<span class="t">Do 7 in the Studio<\/span><button type="button" class="done">Collapse<\/button>/.test(ph), /<button type="button" class="hl-sheet-scrim" aria-label="Collapse — your settings stay"><\/button>/.test(ph),
    /<div class="tp-psheet" data-studio-panel="phone"><span class="tp-psub">7 reels from Trending<\/span>/.test(ph), />Elena<\/button>/.test(ph), /class="tp-pfoot"><button type="button" class="tp-open"/.test(ph), panel({ phone: true, collapsed: true }),
  ], [true, true, true, true, true, ""]);

  // the CSS values (§1.2 §4.1 §4.2 §4.4)
  const css = readFileSync("src/components/trending/panel/panel.css", "utf8");
  const tcss = readFileSync("src/components/trending/trending.css", "utf8");
  // SR3 follow-up repin: the denser glass is a hairline token, --m-panel-2 (light .92 / dark .86), next to --m-lift; round
  // 10's --m-panel stays as it was
  const hcss = readFileSync("src/app/hairline.css", "utf8");
  check("(r) the CSS: the panel 360 at right 0 / top 48 / bottom 0 over the grid; --m-panel-2 (light .92, dark .86 — hairline.css) on the panel and the dock with the blur; the dock 392 × 64 at right 16 / bottom 16; the pills, the 30 × 26 buttons, hover --m-glass-3, Do off at .4", [
    css.includes(".tp-panel{position:fixed;right:0;top:48px;bottom:0;width:360px;"), [/--m-panel-2:rgba\(250,250,252,\.92\);/.test(hcss), /--m-panel-2:rgba\(34,34,40,\.86\);/.test(hcss), /--m-panel:rgba\(250,250,252,\.8\);/.test(hcss), /--m-panel:rgba\(34,34,40,\.62\);/.test(hcss), (css.match(/background:var\(--m-panel-2\)/g) ?? []).length, /--m-panel:/.test(css)],
    css.includes("-webkit-backdrop-filter:blur(40px) saturate(1.8);backdrop-filter:blur(40px) saturate(1.8);"), css.includes(".tp-dock{position:fixed;right:16px;bottom:16px;z-index:30;width:392px;height:64px;"),
    css.includes(".tp-dest img{width:44px;height:78px;flex:none;border-radius:3px;object-fit:cover;box-shadow:var(--m-lift);"), css.includes(".tp-dest.picked{background:var(--m-glass-3);box-shadow:0 0 0 2px var(--m-ink)}"), css.includes(".tp-dest.greyed img{opacity:.35}"),
    tcss.includes(".tr-pill{height:30px;flex:none;box-sizing:border-box;padding:0 2px;border-radius:6px;background:var(--m-glass-2);box-shadow:inset 0 0 0 1px var(--m-edge-2);"),
    tcss.includes(".tr-root .tr-pill .ib{appearance:none;width:30px;height:26px;"), tcss.includes(".tr-pill .ib:hover{background:var(--m-glass-3)}"), tcss.includes(".tr-do[aria-disabled=\"true\"]{opacity:.4;cursor:default}"),
    /#[0-9a-f]{3,6}\b/i.test(css),
  ], [true, [true, true, true, true, 2, false], true, true, true, true, true, true, true, true, true, false]);

  // the wiring (the sources)
  const tp = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
  const sp = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  // SR3 follow-up repin (2026-10-31): the library takes the same bar; the set Copy sheet, its price and the toast are gone
  // BP7 repin (2026-11-26, Bartolic: "from trending selection to blueprints now instead of studio"): Trending's black
  // button opens the set's reels in Blueprints as a batch; the Studio panel stays on Saved
  // BK1 repin (2026-12-01, the owner: "remove blueprint entirely and just use that engine but in like bulk mode"): the
  // set's reels go to the Video Studio's Character swap (swapHandoffHref: ?engine=character-swap&reels=…&for=…)
  check("(r) Trending (the tab AND a library): ActionSetBar + PhoneActionBar, Open in Character swap (no Studio panel), it ends Select mode and goes to the Video Studio's Character swap with the reels; a library's tools add Recreate; no set Copy sheet, no price, no Queued toast; the tab picks posts (libraryPick)", [
    // HR1 repin (2026-12-12): the label is SWAP_DO's (lib/characterSwap/video.ts, shared with Saved) — "Open in the Studio"
    // while the video Character swap is off (the reels go into the Video Studio's drop box), else "Open in Character swap"
    /<ActionSetBar\s/.test(tp), /<PhoneActionBar tools=\{toolsOf\(true\)\}/.test(tp), /onDo=\{openSwap\}/.test(tp), !/<StudioPanel\b/.test(tp) && /doLabel=\{SWAP_DO\.label\}/.test(tp) && /import \{ SWAP_DO, swapHandoffHref \} from "@\/lib\/characterSwap\/video"/.test(tp) && SWAP_DO.label === (NEON_VIDEO_OFF ? "Open in the Studio" : "Open in Character swap"),
    /setSelState\(null\);[\s\S]{0,80}router\.push\(swapHandoffHref\(reelIds, forId\)\)/.test(tp), /\.\.\.\(libSel \? \{ recreate: \{ posts: rset\.posts\.length, onClick: openRecreate \} \} : \{\}\)/.test(tp),
    /<CopySheet|useSetPrice|QueuedToast|onQueued|<SetBar\b|<PhoneSelBar\b|ruleBar/.test(tp), /const pick = libraryPick;/.test(tp), /pick: pick\(r\),/.test(tp), tp.includes('import "@/components/trending/panel/panel.css";'),
  ], [true, true, true, true, true, true, false, true, true, true]);
  // BP9 repin (2026-11-26): Saved's black button opens the reels in Blueprints too (no Studio panel); BK1 repin: in Character swap
  check("(r) Saved: ActionSetBar + the phone's PhoneActionBar, Open in Character swap (no Studio panel); no set Copy sheet, no price, no Queued toast", [
    /<ActionSetBar\s/.test(sp), /<PhoneActionBar\s/.test(sp), /onDo=\{openSwap\}/.test(sp) && !/<StudioPanel\b/.test(sp) && /router\.push\(swapHandoffHref\(reelIds, forId\)\)/.test(sp), /<CopySheet|useSetPrice|QueuedToast|onQueued/.test(sp), sp.includes('import "@/components/trending/panel/panel.css";'),
  ], [true, true, true, false, true]);
}

// ── EN1 (2026-12-05): the agency CRM's engagement (`stats`) on the tile, in the lightbox, and the Sort ──
{
  const TM = await import("@/components/trending/trendingModel");
  const ST = { views: 120_500, likes: 9_800, comments: 310, shares: 42, saves: 1_200, followers: 48_000, posted_at: "2026-12-01T18:00:00Z", engagement_rate: 0.0941, measured_at: "2026-12-05T09:00:00Z" };
  const nul = { views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null };
  const [full, part, legacy, none] = reelRowsOf(
    [
      item("e1", { stats: ST }),
      item("e2", { stats: { ...nul, views: 5_000, likes: 200, comments: 10, shares: 5, saves: 35 }, created_at: "2026-10-11T10:00:00.000Z" }),
      item("e3", { views: 4_100_000, created_at: "2026-10-12T10:00:00.000Z" } as Partial<TrendingItem>),
      item("e4", { created_at: "2026-10-13T10:00:00.000Z" }),
    ],
    chars,
    profiles,
    [],
  );
  check("EN1 the row: stats as sent, views folded in; the legacy `views` alone; none → null", [full.stats, full.views, legacy.stats?.views, legacy.views, none.stats, none.views], [ST, 120_500, 4_100_000, 4_100_000, null, null]);
  check("EN1 the engagement rate: the CRM's, else (likes + comments + shares + saves) / views when all are known", [full.stats?.engagement_rate, part.stats?.engagement_rate, legacy.stats?.engagement_rate], [0.0941, 0.05, null]);
  check("EN1 the tile's line: views · likes · comments compact, the tip in full; a missing number left out; none → null", [tileOf(full, elena, chars).stats, tileOf(legacy, elena, chars).stats, tileOf(none, elena, chars).stats], [
    { views: "121K", likes: "10K", comments: "310", tip: "120,500 views · 9,800 likes · 310 comments" },
    { views: "4.1M", likes: null, comments: null, tip: "4,100,000 views" },
    null,
  ]);
  const lb = lbItemOf(full);
  // DONE-GONE (2026-12-20): no Status row (it read the Done marks)
  check("EN1 the lightbox's Info: every number in its own row (no Status — DONE-GONE)", lb.info.map((r) => `${r.label}=${r.value}`), [
    "Platform=Instagram", `Region=${lb.info[1].value}`, "Views=121K", "Likes=10K", "Comments=310", "Shares=42", "Saves=1K", "Engagement=9.4%", "Followers=48K", "Views ÷ followers=2.5×", "Posted=1 Dec 2026",
  ]);
  check("EN1 a null number is left out (no followers → no ratio; no date → no Posted)", lbItemOf(part).info.map((r) => r.label), ["Platform", "Region", "Views", "Likes", "Comments", "Shares", "Saves", "Engagement"]);
  check("EN1 the caption's views (the phone)", [lb.caption?.views, lbItemOf(none).caption?.views], ["121K", null]);
  const four = [full, part, legacy, none];
  const order = (sort: TrFilters["sort"]) => filterRows(four, { ...TR_DEFAULTS, status: "all", sort }, null).map((r) => r.item.id);
  // repinned 2026-12-05 (TB3): Best engagement removed; (TB4) the default (no sort) = Trending
  // repinned 2026-12-12 (RA1): the Trending tab's default Sort is Recently added (newest); Trending = sort=trending
  check("EN1 Sort: Recently added (default — RA1) · Trending · Newest · Most views · Most likes — no number goes last, newest first among them", [order(undefined), order("trending"), order("newest"), order("views"), order("likes")], [
    ["e4", "e3", "e2", "e1"], ["e3", "e1", "e2", "e4"], ["e4", "e3", "e2", "e1"], ["e3", "e1", "e2", "e4"], ["e1", "e2", "e4", "e3"],
  ]);
  check("EN1 Sort in a library too", libRows(four, { kind: "reels", status: "all", character: null, sort: "views" }, null).map((r) => r.item.id), ["e3", "e1", "e2", "e4"]);
  // repinned 2026-12-05 (TB3): an old sort=engagement now reads as Trending
  // repinned 2026-12-05 (TB4): Trending the default — never written; Newest written as sort=newest
  // repinned 2026-12-12 (RA1): the tab's default is Recently added — sort=newest never written there, sort=trending is
  check("EN1 the URL: sort=views|likes|trending read and written, the tab's default (Recently added) never written; a bad value → the default; both scopes", [
    rd("sort=likes").tr.sort, rd("").tr.sort ?? TR_DEFAULT_SORT, rd("sort=bogus").tr.sort ?? TR_DEFAULT_SORT, rd("profile=lena.moves&sort=engagement").lib.sort,
    trSearch({ ...TR_DEFAULTS, sort: "views" }), trSearch({ ...TR_DEFAULTS, sort: "newest" }), trSearch({ ...TR_DEFAULTS, sort: "trending" }), libSearch({ handle: "lena.moves" }, { kind: "reels", status: "all", character: null, sort: "likes" }),
  ], ["likes", "newest", "newest", "trending", "character=all&sort=views", "character=all", "character=all&sort=trending", "profile=lena.moves&character=all&sort=likes"]);
  check("EN1 the phone's badge counts a Sort", [filterBadge("reels", { tr: { ...TR_DEFAULTS, sort: "views" }, lib: { kind: "reels", status: "all", character: null }, prof: { network: null, country: null, character: null } }), filterBadge("reels", { tr: TR_DEFAULTS, lib: { kind: "reels", status: "all", character: null }, prof: { network: null, country: null, character: null } })], [1, 0]);
  // repinned 2026-12-05 (OFM tile preview): Trending joins the Sort, second
  // repinned 2026-12-05 (TU1): Underperforming joins the Sort, right after Trending
  // repinned 2026-12-05 (TB3): Underperforming and Best engagement removed
  // repinned 2026-12-07 (TS1): the CRM's Trend Hub Sort — its words and order
  check("EN1 the words", [TM.SORT_ORDER.map((k) => TM.SORT_WORD[k]), TR_COPY.sort], [["Trending now", "Trending (all time)", "Latest", "Recently added", "Most viewed", "Most liked"], "Sort"]);
  const html = renderToStaticMarkup(h(ReelTileView, { t: tileOf(full, elena, chars), id: full.item.id, media: null, square: false, phone: false, open: false, library: false }));
  const libHtml = renderToStaticMarkup(h(ReelTileView, { t: tileOf(full, elena, chars, { library: true }), id: full.item.id, media: null, square: false, phone: false, open: false, library: true }));
  check("EN1 the tile draws the line (glyphs, no emoji) — under the handle, and beside a library's date; nothing without numbers", [
    /<span class="st" title="120,500 views · 9,800 likes · 310 comments"[^>]*><span class="s" data-stat="views"><svg[^>]*>.*?<\/svg>121K<\/span>/.test(html),
    /<div class="row"><span class="dt">[^<]*<\/span><span class="st"/.test(libHtml),
    /class="st"/.test(renderToStaticMarkup(h(ReelTileView, { t: tileOf(none, elena, chars), id: "e4", media: null, square: false, phone: false, open: false, library: false }))),
  ], [true, true, false]);
  const pg = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
  check("EN1 the page: Sort on the Trending row and the library's (not Highlights), and in the phone's sheet for both", [
    /<SortDrop value=\{trSortOf\(url\.tr\)\}/.test(pg), /libKind !== "highlights" && <SortDrop value=\{url\.lib\.sort \?\? DEFAULT_SORT\}/.test(pg), (pg.match(/<SortChips /g) ?? []).length,
  ], [true, true, 2]);
}

// ── OFM tile preview (2026-12-05, Adam: "like OFM Pro's"): `?tile=ofm`, the Trending sort, the posted window ──
{
  const TM = await import("@/components/trending/trendingModel");
  const NOW = Date.parse("2026-12-05T12:00:00Z");
  const nul = { views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null };
  const [hot, warm, bare, old] = reelRowsOf(
    [
      item("o1", { original_url: "https://www.instagram.com/reel/AAA/", stats: { ...nul, views: 1_300_000, likes: 32_800, comments: 294, posted_at: "2026-12-04T12:00:00Z", engagement_rate: 0.0262, viral_multiplier: 661, author_median_views: 1_967, sound: "Original audio" }, created_at: "2026-12-04T13:00:00.000Z" }),
      item("o2", { stats: { ...nul, views: 50_000, posted_at: "2026-12-05T02:00:00Z", viral_multiplier: 2.43 }, created_at: "2026-12-05T03:00:00.000Z" }),
      item("o3", { stats: { ...nul, views: 900_000, posted_at: "2026-11-28T12:00:00Z" }, created_at: "2026-11-28T13:00:00.000Z" }),
      item("o4", { created_at: "2026-10-01T10:00:00.000Z" }),
    ],
    chars,
    profiles,
    [],
  );
  check("OFM the multiplier and the age words", [TM.multiplierText(661), TM.multiplierText(2.43), TM.multiplierText(12.4), TM.multiplierText(1_234), TM.agoOf("2026-12-04T12:00:00Z", NOW), TM.agoOf("2026-12-05T09:00:00Z", NOW), TM.agoOf("2026-11-20T12:00:00Z", NOW), TM.agoOf("nope", NOW)], [
    "661x", "2.4x", "12x", "1Kx", "1 day ago", "3 hours ago", "2 weeks ago", "",
  ]);
  check("OFM the tile's facts: posted (the network's date, else added), the multiplier with its base, the rate, the sound, the length", [tileOf(hot, elena, chars).ofm, tileOf(old, elena, chars).ofm], [
    { posted: "2026-12-04T12:00:00Z", postedReal: true, multiplier: "661x", multiplierTip: "Viral · top performer", tier: "viral", engagement: "2.6%", sound: "Original audio", duration: "0:12" },
    { posted: "2026-10-01T10:00:00.000Z", postedReal: false, multiplier: null, multiplierTip: "", engagement: null, sound: null, duration: "0:12" },
  ]);
  const four = [hot, warm, bare, old];
  const sorted = (f: Partial<TrFilters>, rows = four) => filterRows(rows, { ...TR_DEFAULTS, status: "all", ...f }, null).map((r) => r.item.id);
  check("OFM Trending sort: the CRM's multiplier high to low, none last (newest first among them)", sorted({ sort: "trending" }), ["o1", "o2", "o3", "o4"]);
  check("OFM Trending sort without any multiplier: views per hour since posting; the fallback is detected", [
    TM.sortRows("trending", { velocity: true, now: NOW }) && [bare, warm].map((r) => Math.round(TM.velocityOf(r, NOW) ?? -1)),
    TM.trendingFallback([bare, old]), TM.trendingFallback(four),
  ], [[5357, 5000], true, false]);
  check("OFM the window: posted within a day / week / month (posted_at, else added); All keeps everything", [
    four.filter((r) => TM.inWindow(r, "day", NOW)).map((r) => r.item.id),
    four.filter((r) => TM.inWindow(r, "week", NOW)).map((r) => r.item.id),
    four.filter((r) => TM.inWindow(r, "month", NOW)).map((r) => r.item.id),
    four.filter((r) => TM.inWindow(r, "all", NOW)).length,
  ], [["o1", "o2"], ["o1", "o2", "o3"], ["o1", "o2", "o3"], 4]);
  // repinned 2026-12-05 (TB4): sort=trending read, never written (the default)
  // repinned 2026-12-12 (RA1): the tab's default is Recently added — sort=trending written again
  // repinned 2026-12-20 (DONE-GONE: the "Posted" filter is gone): the URL's `window` is no longer read (null); the writers
  // still write a `win` they are given (none of the pages sets one)
  check("OFM the URL: sort=trending read and written, window no longer read (All never written), tile=ofm read and kept by withOfmTile", [
    rd("sort=trending&window=week").tr.sort, rd("sort=trending&window=week").tr.win, rd("window=year").tr.win ?? "all", rd("profile=lena.moves&window=month").lib.win,
    trSearch({ ...TR_DEFAULTS, sort: "trending", win: "day" }), trSearch({ ...TR_DEFAULTS, win: "all" }), libSearch({ handle: "lena.moves" }, { kind: "reels", status: "all", character: null, win: "week" }),
    rd("tile=ofm").ofm, "ofm" in rd(""), TM.withOfmTile("character=all", true), TM.withOfmTile("character=all", false),
  ], ["trending", null, "all", null, "character=all&sort=trending&window=day", "character=all", "profile=lena.moves&character=all&window=week", true, false, "character=all&tile=ofm", "character=all"]);
  check("OFM the phone's badge counts a window", filterBadge("reels", { tr: { ...TR_DEFAULTS, win: "week" }, lib: { kind: "reels", status: "all", character: null }, prof: { network: null, country: null, character: null } }), 1);
  const tile = (o: Record<string, unknown> = {}) =>
    renderToStaticMarkup(h(ReelTileView, { t: tileOf(hot, elena, chars), id: hot.item.id, media: { kind: "video", url: hot.item.media[0].url, poster_url: hot.item.media[0].poster_url }, square: false, phone: false, open: false, library: false, onHold: () => {}, onDownload: () => {}, ...o }));
  const plain = tile();
  const ofm = tile({ ofm: { now: NOW } });
  check("OFM without the flag nothing changes: no overlay class, the line under the media as before", [/tr-o-|ofm/.test(plain), /^<div class="tr-cell" data-id="o1">/.test(plain), /class="tr-under"/.test(plain)], [false, true, true]);
  check("OFM the tile: everything on the media, no line under it; date, ↗ 661x, @handle with the network glyph, the stacked numbers, the sound line", [
    /^<div class="tr-cell ofm" data-id="o1">/.test(ofm), /class="tr-under"/.test(ofm),
    /data-ofm="posted"[^>]*><svg[^>]*>.*?<\/svg><span class="ag">1 day ago<\/span><span class="ag2">1 d<\/span><span class="rg">· FR<\/span>/.test(ofm),
    /<span class="tr-o-p big v-viral" title="Viral · top performer" data-tip="Viral · top performer" data-ofm="multiplier"><svg[^>]*>.*?<\/svg>661x<\/span>/.test(ofm),
    /data-ofm="handle"><svg[^>]*>.*?<\/svg><span class="nm">@lena.moves<\/span>/.test(ofm),
    [...ofm.matchAll(/<span class="tr-o-p" data-stat="(\w+)"><svg[^>]*>.*?<\/svg>([^<]+)<\/span>/g)].map((m) => `${m[1]}=${m[2]}`),
    /data-ofm="sound"><svg[^>]*>.*?<\/svg><span class="nm">Sound: Original audio · 0:12<\/span>/.test(ofm),
  ], [true, false, true, true, true, ["views=1.3M", "likes=33K", "comments=294"], true]);
  const btn = ofm.indexOf("</button>");
  const acts = ofm.slice(btn);
  check("OFM the actions: Mute, Download original, Open original — real buttons beside the media's (never inside it), the select box kept", [
    /^<\/button><span class="tr-o-acts pk"><button type="button" class="tr-o-ic" draggable="false" aria-label="(Mute|Unmute)"/.test(acts),
    /aria-label="Download original"/.test(acts), /<a class="tr-o-ic" href="https:\/\/www.instagram.com\/reel\/AAA\/"/.test(acts),
    /tr-o-ic/.test(ofm.slice(0, btn)), /class="tr-chk hov"[^>]*data-pickbox/.test(ofm),
  ], [true, true, true, false, true]);
  check("OFM no multiplier → no ↗ pill; Select mode hides the actions", [/data-ofm="multiplier"/.test(renderToStaticMarkup(h(ReelTileView, { t: tileOf(bare, elena, chars), id: "o3", media: null, square: false, phone: false, open: false, library: false, ofm: { now: NOW } }))), /tr-o-acts/.test(tile({ ofm: { now: NOW }, select: true }))], [false, false]);
  const pg = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
  const sv = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  // repinned 2026-12-05 (MX1): the pages read the flag as `tileFlag` (ofm or mix) and keep whichever is on
  // repinned 2026-12-07 (OP3): the grid's clock object is memoized once (`tileClock`) and shared by ofm / mix; the
  // og-wrap draws the host's wrap through its stable aliases (embedWrap, wrapSelect); avatars are 64 px thumbnails
  // repinned 2026-12-20 (DONE-GONE): no window control beside the Sort any more
  check("OFM the pages: the flag rides every URL rewrite (Trending, Saved), the grid gets it only when on; no window control", [
    /withOfmTile\(q, tileFlag\)/.test(pg), /ofm=\{url\.ofm \? tileClock : null\}/.test(pg) && /const tileClock = useMemo\(\(\) => \(\{ sort: tileSort, now \}\), \[tileSort, now\]\)/.test(pg), /withOfmTile\(q, tileFlag\)/.test(sv), /ofm=\{tileFlag === "ofm" \? \{ now \} : null\}/.test(sv), (pg.match(/<WindowDrop /g) ?? []).length, (pg.match(/<WindowChips /g) ?? []).length,
  ], [true, true, true, true, 0, 0]);

  // ── MX1 (2026-12-05, Adam: EN1's tile with OF1's numbers on the media): `?tile=mix` ──
  check("MX1 the URL: tile=mix read (not ofm), kept by withOfmTile; an unknown value is no flag", [
    rd("tile=mix").mix, "ofm" in rd("tile=mix"), "mix" in rd("tile=ofm"), "mix" in rd(""), TM.withOfmTile("character=all", "mix"), TM.withOfmTile("character=all", null), TM.tileFlagOf(new URLSearchParams("tile=zzz")),
  ], [true, false, false, false, "character=all&tile=mix", "character=all", null]);
  const mix = tile({ mix: { now: NOW } });
  const mixUnder = mix.slice(mix.indexOf("</button>"));
  check("MX1 the tile: EN1's (region row, length, network glyph, @handle + Open original under the media) without the numbers line", [
    /^<div class="tr-cell mix" data-id="o1">/.test(mix), /class="tr-rg"/.test(mix), /class="tr-dur"/.test(mix), /class="tr-pf"/.test(mix),
    /^<\/button><div class="tr-under"><span class="hd">@lena.moves<\/span><a class="og" href="https:\/\/www.instagram.com\/reel\/AAA\/"/.test(mixUnder), /class="st"/.test(mix),
    /data-ofm="(handle|sound|posted)"|tr-o-acts|tr-o-tl|tr-o-b/.test(mix),
  ], [true, true, true, true, true, false, false]);
  check("MX1 on the media: OF1's stacked numbers bottom-right; ↗ 661x top-left after the region row, our character's chip under it", [
    [...mix.matchAll(/<span class="tr-o-p" data-stat="(\w+)"><svg[^>]*>.*?<\/svg>([^<]+)<\/span>/g)].map((m) => `${m[1]}=${m[2]}`),
    /<span class="tr-x-br"><span class="tr-o-r" title="[^"]+"><span class="tr-o-p" data-stat="views">/.test(mix),
    /class="tr-rg".*<span class="tr-x-tl"><span class="tr-o-p big v-viral" title="Viral · top performer" data-tip="Viral · top performer" data-ofm="multiplier"><svg[^>]*>.*?<\/svg>661x<\/span><span class="tr-ch"/.test(mix),
    (mix.match(/class="tr-ch"/g) ?? []).length,
  ], [["views=1.3M", "likes=33K", "comments=294"], true, true, 1]);
  const mixBare = renderToStaticMarkup(h(ReelTileView, { t: { ...tileOf(bare, elena, chars), chip: null, mark: { kind: "queued", tip: "q" } }, id: "o3", media: null, square: false, phone: false, open: false, library: false, mix: { now: NOW } }));
  check("MX1 no multiplier and no chip → no top-left stack; Done / Queued sits under the stacked numbers", [
    /tr-x-tl|data-ofm="multiplier"/.test(mixBare), /<span class="tr-x-br"><span class="tr-o-r"[^>]*>.*?<\/span><\/span><span class="tr-mark queued" title="q">/.test(mixBare), /class="tr-mark/.test(mixBare.replace(/<span class="tr-x-br">.*$/, "")),
  ], [false, true, false]);
  const mixLib = tile({ mix: { now: NOW }, library: true });
  check("MX1 a library's tile keeps its row under the media without the numbers; ofm wins over mix; Select keeps EN1's box", [
    /class="cap2"/.test(mixLib), /class="st"/.test(mixLib), /class="tr-x-br"/.test(mixLib),
    /^<div class="tr-cell ofm" data-id="o1">/.test(tile({ ofm: { now: NOW }, mix: { now: NOW } })), /tr-x-/.test(tile({ ofm: { now: NOW }, mix: { now: NOW } })),
    /^<div class="tr-cell sel mix" data-id="o1">/.test(tile({ mix: { now: NOW }, select: true })),
  ], [true, false, true, true, false, true]);
  // repinned 2026-12-05 (MX1b, validated by Adam): the mix tile is the default — the pages pass it unless `?tile=ofm`
  // (`?tile=mix` a no-op alias). Repinned 2026-12-12 (ST2 — Adam: the Studio's Trending still showed the old card): the
  // Studio's right side (embed) gets the mix tile too
  check("MX1b the pages: the grid gets mix by default — not under ofm; the Studio's right side too (Trending with its Sort, Saved)", [/mix=\{url\.ofm \? null : tileClock\}/.test(pg), /mix=\{tileFlag === "ofm" \? null : \{ now \}\}/.test(sv), /mix=\{url\.mix/.test(pg), /tileFlag === "mix"/.test(sv)], [true, true, false, false]);
  // MX1b (Adam saw « ✦ 2 » over « 💬 68 »): OG1's use badge never covers a number. The badge is the page's button beside the
  // media (.og-wrap > .og-uses, both pages); its height from originals.css; the offsets from trending.css, read as numbers.
  const ogCss = readFileSync("src/components/originals/originals.css", "utf8");
  const tc = readFileSync("src/components/trending/trending.css", "utf8");
  const px = (css: string, sel: string, prop: string): number | null => {
    const at = css.indexOf(`${sel}{`);
    if (at < 0) return null;
    const body = css.slice(at + sel.length + 1, css.indexOf("}", at));
    const m = body.match(new RegExp(`(?:^|;)${prop}:(-?[\\d.]+)px`));
    return m ? Number(m[1]) : null;
  };
  const badgeH = px(ogCss, ".og-uses,.tr-root .og-uses", "height")!;
  const icH = px(tc, ".tr-o-ic", "height")!;
  const mixUse = px(tc, ".tr-cell.mix .og-wrap .og-uses", "bottom")!;
  const mixCol = px(tc, ".tr-cell.mix .og-wrap:has(>.og-uses) .tr-x-br", "bottom")!;
  const mixUseP = px(tc, "  .tr-grid.phone .tr-cell.mix .og-wrap .og-uses", "bottom")!;
  const mixColP = px(tc, "  .tr-grid.phone .tr-cell.mix .og-wrap:has(>.og-uses) .tr-x-br", "bottom")!;
  const ofmTop = px(tc, ".tr-cell.ofm .og-wrap .og-uses", "top")!;
  const ofmTopP = px(tc, "@media (max-width:700px){.tr-cell.ofm .og-wrap .og-uses", "top")!;
  const ofmTl = px(tc, ".tr-cell.ofm .og-wrap:has(>.og-uses) .tr-o-tl", "right")!;
  const ofmUseR = px(tc, ".tr-cell.ofm .og-wrap .og-uses", "right")!;
  check("MX1b no overlap: mix — the badge in the corner, the numbers column above it (desktop, phone); ofm — the badge under the actions (desktop 24 high, phone 28), the top-left stack clear of it; the badge a direct child of .og-wrap on both pages", [
    mixCol >= mixUse + badgeH + 4, mixColP >= mixUseP + badgeH + 4, /\.tr-cell\.ofm \.og-wrap \.og-uses\{[^}]*bottom:auto/.test(tc),
    ofmTop >= 5 + icH + 4, ofmTopP >= 5 + 28 + 4, ofmTl >= ofmUseR + 36 + 6,
    /<div className="og-wrap">\s*\{embedWrap \? embedWrap\(p\.item, p\.slide, media, wrapSelect\) : media\}[\s\S]{0,200}<UsesBadge /.test(pg), /<div className="og-wrap">\s*\{embed \? embed\.wrapEntry\(e, media, selOn\) : media\}\s*<UsesBadge /.test(sv) /* SL2 REPIN: the Studio wraps Saved's media too */,
  ], [true, true, true, true, true, true, true, true]);
  // ST2 (2026-12-12 — Adam: the Studio's Trending still showed the old card): the Studio's right side draws the mix tile,
  // so OG2's Done by (bottom-left) and the numbers column (bottom-right) must not meet, nor the tag and the phone's +
  const hub = readFileSync("src/components/studio/play/source/trending/hub.css", "utf8");
  const doneH = px(ogCss, ".og-done,.tr-root .og-done", "height")!;
  const doneB = px(hub, ".sth .tr-cell.mix .og-wrap .og-done", "bottom")!;
  const colDone = px(hub, ".sth .tr-cell.mix .og-wrap:has(>.og-done) .tr-x-br", "bottom")!;
  const doneBP = px(hub, "  .sth .tr-cell.mix .og-wrap:has(.sth-use) .og-done", "bottom")!;
  const colDoneP = px(hub, "  .sth .tr-grid.phone .tr-cell.mix .og-wrap:has(>.og-done) .tr-x-br", "bottom")!;
  const useB = px(hub, ".sth .tr-cell.mix .sth-drag .sth-use", "bottom")!;
  const useH = px(hub, ".sth .sth-use", "height")!;
  check("ST2 the Studio's mix tile: Done by in the corner, the numbers column above it (desktop, phone); the phone's + under the tag", [
    doneB === mixUse, colDone >= doneB + doneH + 4, colDone >= mixCol, colDoneP >= doneBP + doneH + 4, doneBP >= useB + useH + 4,
  ], [true, true, true, true, true]);
}

// ── TU1 (2026-12-05, Adam: "reels that underperform must be visible too"): ↘ below 1, the Underperforming sort ──
{
  const TM = await import("@/components/trending/trendingModel");
  const NOW = Date.parse("2026-12-05T12:00:00Z");
  const nul = { views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null };
  const rows = reelRowsOf(
    [
      item("u1", { stats: { ...nul, views: 800, posted_at: "2026-12-05T02:00:00Z", engagement_rate: 0.031, viral_multiplier: 0.42, author_median_views: 1_900 }, created_at: "2026-12-05T03:00:00.000Z" }),
      item("u2", { stats: { ...nul, views: 90, posted_at: "2026-11-30T12:00:00Z", viral_multiplier: 0.04 }, created_at: "2026-11-30T13:00:00.000Z" }),
      item("u3", { stats: { ...nul, views: 9_000, posted_at: "2026-12-05T06:00:00Z", viral_multiplier: 3.1 }, created_at: "2026-12-05T07:00:00.000Z" }),
      item("u4", { created_at: "2026-12-05T08:00:00.000Z" }),
    ],
    chars,
    profiles,
    [],
  );
  const [low, lowest, high] = rows;
  check("TU1 the multiplier below 1: one decimal, two below 0.1, never « 1x » (0.96 → 0.9x), never « 0x » above 0; 1 and up unchanged", [
    TM.multiplierText(0.42), TM.multiplierText(0.04), TM.multiplierText(0.96), TM.multiplierText(0.099), TM.multiplierText(0.004), TM.multiplierText(0), TM.multiplierText(1), TM.multiplierText(2.43), TM.multiplierText(661),
  ], ["0.4x", "0.04x", "0.9x", "0.1x", "0.01x", "0x", "1x", "2.4x", "661x"]);
  // repinned 2026-12-05 (TB3): the tooltip = the tier's short label
  check("TU1 the tile's facts: below 1 → down + its tier's tooltip; 1 and up → no down", [
    [tileOf(low, elena, chars).ofm.multiplier, tileOf(low, elena, chars).ofm.multiplierTip, tileOf(low, elena, chars).ofm.down, tileOf(lowest, elena, chars).ofm.multiplier],
    ["down" in tileOf(high, elena, chars).ofm, tileOf(high, elena, chars).ofm.multiplierTip],
  ], [["0.4x", "Weak · below usual", true, "0.04x"], [false, "Trending · well above usual"]]);
  const sorted = (f: Partial<TrFilters>) => filterRows(rows, { ...TR_DEFAULTS, status: "all", ...f }, null).map((r) => r.item.id);
  // TB3 (2026-12-05 — Adam): the Underperforming sort removed; an old sort=underperforming reads as Trending
  // repinned 2026-12-05 (TB4): Trending is the default — not written back; a bad value → the default
  // repinned 2026-12-12 (RA1): on the tab Trending is no longer the default — written back as sort=trending
  check("TB3 the URL: sort=underperforming|engagement fall back to Trending (both scopes), written back as sort=trending on the tab (RA1); a bad value → the library's Trending", [
    rd("sort=underperforming&window=day").tr.sort, rd("sort=underperforming&window=day").tr.win, rd("profile=lena.moves&sort=underperforming").lib.sort,
    rd("sort=engagement").tr.sort, rd("profile=lena.moves&sort=engagement").lib.sort, rd("sort=bogus").tr.sort ?? TM.DEFAULT_SORT,
    TM.sortParam("underperforming"), TM.sortParam("engagement"), TM.sortParam("views"), TM.sortParam(null),
    trSearch(rd("sort=underperforming&window=day").tr), sorted({ sort: rd("sort=underperforming").tr.sort }),
  ], ["trending", null, "trending", "trending", "trending", "trending", "trending", "trending", "views", null, "character=all&sort=trending", ["u3", "u1", "u2", "u4"]]);
  // repinned 2026-12-07 (TS1): the CRM's Trend Hub order; Trending's hint says « of all time » (Trending now beside it)
  check("TB3 the Sort's words and Trending's short hint", [TM.SORT_ORDER, TR_COPY.sortTrendingTip, "sortUnderperformingTip" in TR_COPY, "sortEngagement" in TR_COPY], [
    ["trending_now", "trending", "latest", "newest", "views", "likes"], "Hottest reels of all time", false, false,
  ]);
  const flt = readFileSync("src/components/trending/TrendingFilter.tsx", "utf8");
  // repinned 2026-12-07 (TS1): every row's hint (SORT_TIP through tipOf)
  check("TB3 the dropdown: Trending's hint on its row and on the button", [/title=\{tipOf\(value\) \?\? TR_COPY\.sortTip\}/.test(flt), /title=\{tipOf\(k\)\}/.test(flt), /underperforming|engagement/i.test(flt)], [true, true, false]);
  const at = (r: (typeof rows)[number], o: Record<string, unknown>) =>
    renderToStaticMarkup(h(ReelTileView, { t: tileOf(r, elena, chars), id: r.item.id, media: null, square: false, phone: false, open: false, library: false, ...o }));
  // repinned 2026-12-05 (TB2): the tier class and the tier's name first in the tooltip
  // repinned 2026-12-05 (TB3): the tooltip = the tier's short label only
  const DOWN = /<span class="tr-o-p big down v-weak" title="Weak · below usual" data-tip="Weak · below usual" data-ofm="multiplier"><svg[^>]*><path d="M4 7l6 6 4-4 6 7 M14.5 16H20v-5.5"[^>]*><\/path><\/svg>0.4x<\/span>/;
  const UP = /<span class="tr-o-p big v-trending" title="Trending · well above usual" data-tip="Trending · well above usual" data-ofm="multiplier"><svg[^>]*><path d="M4 17l6-6 4 4 6-7 M14.5 8H20v5.5"[^>]*><\/path><\/svg>3.1x<\/span>/;
  // repinned 2026-12-05 (TB3): no Best engagement any more — the badge is the multiplier whatever the Sort
  check("TU1 the badge: ↘ 0.4x below 1 (mix and ofm, any Sort), ↗ unchanged from 1 up; never the rate", [
    DOWN.test(at(low, { mix: { now: NOW } })), DOWN.test(at(low, { ofm: { now: NOW } })), DOWN.test(at(low, { mix: { now: NOW, sort: "likes" } })),
    UP.test(at(high, { mix: { now: NOW } })), UP.test(at(high, { ofm: { now: NOW } })), /big down/.test(at(high, { mix: { now: NOW } })),
    /data-ofm="engagement"/.test(at(low, { mix: { now: NOW, sort: "trending" } })),
  ], [true, true, true, true, true, false, false]);
  const tcss = readFileSync("src/components/trending/trending.css", "utf8");
  // TB2 (2026-12-05 — Adam): the badge's colour = six tiers on the RAW multiplier (TU1's red tint on ↘ replaced)
  check("TB2 viralTier: the boundaries, read on the raw value", [
    TM.viralTier(0.29), TM.viralTier(0.3), TM.viralTier(0.69), TM.viralTier(0.7), TM.viralTier(1.49), TM.viralTier(1.5),
    TM.viralTier(2.99), TM.viralTier(3), TM.viralTier(9.99), TM.viralTier(10), TM.viralTier(0), TM.viralTier(661), TM.viralTier(0.96), TM.viralTier(1),
  ], ["poor", "weak", "weak", "normal", "normal", "good", "good", "trending", "trending", "viral", "poor", "viral", "normal", "normal"]);
  // the raw value, not the text: 9.96 reads « 10x » but is still Trending; 2.98 reads « 3x » but is still Good; 0.299 reads « 0.3x » but is Poor
  check("TB2 the tier is the raw multiplier's, never the rounded text's", [
    [TM.multiplierText(9.96), TM.viralTier(9.96)], [TM.multiplierText(2.98), TM.viralTier(2.98)], [TM.multiplierText(0.299), TM.viralTier(0.299)],
  ], [["10x", "trending"], ["3x", "good"], ["0.3x", "poor"]]);
  // repinned 2026-12-05 (TB3): the rate's untinted badge (Best engagement) removed
  check("TB2 the tile's tier: weak (0.42), poor (0.04), trending (3.1); none without a multiplier", [
    tileOf(low, elena, chars).ofm.tier, tileOf(lowest, elena, chars).ofm.tier, tileOf(high, elena, chars).ofm.tier, "tier" in tileOf(rows[3], elena, chars).ofm,
    /class="tr-o-p big v-poor"|class="tr-o-p big down v-poor"/.test(at(lowest, { mix: { now: NOW } })),
  ], ["weak", "poor", "trending", false, true]);
  const tierCss = (k: string) => tcss.match(new RegExp(`\\.tr-o-p\\.big\\.v-${k}\\{background:([^}]+)\\}`))?.[1] ?? null;
  check("TB2 the colours: forest green rising, the stats' glass, bordeaux rising; no red tint left on .down; text white", [
    ["viral", "trending", "good", "normal", "weak", "poor"].map(tierCss), /\.tr-o-p\.big\.down\{/.test(tcss), /\.tr-o-p\{[^}]*color:#fff/.test(tcss),
    tierCss("normal") === tcss.match(/\.tr-o-p\{[^}]*background:([^;]+);/)?.[1],
    // REPIN 2026-12-12 (TB3): normal = the stats' glass, .62 since perf 31cda4ac (the CSS badge had stayed .45)
  ], [["rgba(21,128,61,1)", "rgba(21,128,61,.75)", "rgba(21,128,61,.45)", "rgba(0,0,0,.62)", "rgba(153,27,27,.55)", "rgba(153,27,27,1)"], false, true, true]);
  // TB1 (2026-12-05 — Adam: the ↗ badge "too big"): the badge is sized exactly like the views / likes / comments (no `.big`
  // size anywhere, the container steps included) and its icon is theirs (14, stroke 2); the stack's order unchanged (↗, then the chip)
  const svgOf = (html: string, sel: RegExp) => (html.match(sel)?.[1] ?? "").match(/<svg [^>]*>/)?.[0].replace(/ class="[^"]*"/, "");
  const hiMix = at(high, { mix: { now: NOW } });
  const hiOfm = at(high, { ofm: { now: NOW } });
  check("TB1 the ↗ / ↘ badge: the stats' size (no .big height / font / padding rule), the stats' icon on mix and ofm", [
    /\.tr-o-p\.big\{/.test(tcss), /\.big\{[^}]*(height|font|padding)/.test(tcss),
    svgOf(hiMix, /data-ofm="multiplier">(<svg[^>]*>)/) === svgOf(hiMix, /data-stat="views">(<svg[^>]*>)/),
    svgOf(hiOfm, /data-ofm="multiplier">(<svg[^>]*>)/) === svgOf(hiOfm, /data-stat="views">(<svg[^>]*>)/),
    /data-ofm="multiplier"><svg width="14" height="14"[^>]*stroke-width="2"/.test(hiMix), /data-ofm="multiplier"><svg width="14" height="14"[^>]*stroke-width="2"/.test(at(low, { mix: { now: NOW } })),
  ], [false, false, true, true, true, true]);
  check("TB1 the stack keeps its order: the ↗ badge first under the region row, the chip under it", /<span class="tr-x-tl[^"]*"><span class="tr-o-p big[^"]*"[^>]*><svg[^>]*>.*?<\/svg>[^<]+<\/span><span class="tr-ch"/.test(hiMix), true);
}

// ── TB3 (2026-12-05, Adam): Trending = the multiplier nudged by engagement; the badge's short tooltips ──
{
  const TM = await import("@/components/trending/trendingModel");
  check("TB3 trendingScore: no engagement (or 0, or no median) → m; √(e ÷ E) clamped to 0.7 … 1.3", [
    TM.trendingScore(12, null, 0.04), TM.trendingScore(12, 0.05, null), TM.trendingScore(12, 0, 0.04), TM.trendingScore(12, 0.05, 0), TM.trendingScore(12, undefined, undefined),
    TM.trendingScore(10, 0.04, 0.04), TM.trendingScore(10, 0.09, 0.04), TM.trendingScore(10, 0.5, 0.04), TM.trendingScore(10, 0.001, 0.04), Math.round(TM.trendingScore(10, 0.05, 0.04) * 1e6) / 1e6,
  ], [12, 12, 12, 12, 12, 10, 13, 13, 7, Math.round(10 * Math.sqrt(1.25) * 1e6) / 1e6]);
  check("TB3 a 20x high-engagement reel outranks a 25x low-engagement one", TM.trendingScore(20, 0.1, 0.04) > TM.trendingScore(25, 0.01, 0.04), true);
  const nul = { views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null };
  const rows = reelRowsOf(
    [
      item("s1", { stats: { ...nul, views: 50_000, engagement_rate: 0.01, viral_multiplier: 25 }, created_at: "2026-12-05T01:00:00.000Z" }),
      item("s2", { stats: { ...nul, views: 40_000, engagement_rate: 0.1, viral_multiplier: 20 }, created_at: "2026-12-05T02:00:00.000Z" }),
      item("s3", { stats: { ...nul, views: 30_000, engagement_rate: 0.04, viral_multiplier: 18 }, created_at: "2026-12-05T03:00:00.000Z" }),
      item("s4", { stats: { ...nul, views: 9_000, viral_multiplier: 22 }, created_at: "2026-12-05T04:00:00.000Z" }),
      item("s5", { stats: { ...nul, views: 99_000, engagement_rate: 0.04 }, created_at: "2026-12-05T05:00:00.000Z" }),
      item("s6", { created_at: "2026-12-05T06:00:00.000Z" }),
    ],
    chars,
    profiles,
    [],
  );
  // E = median(0.01, 0.1, 0.04, 0.04) = 0.04 → s2 20 × 1.3 = 26 · s4 22 (no rate) · s1 25 × 0.7 = 17.5 · s3 18 × 1 = 18; no multiplier last, newest first
  check("TB3 the Trending sort: score high to low (the list's median engagement), no multiplier last newest first; the badge still the raw m", [
    TM.medianEngagement(rows), filterRows(rows, { ...TR_DEFAULTS, status: "all", sort: "trending" }, null).map((r) => r.item.id),
    libRows(rows, { kind: "reels", status: "all", character: null, sort: "trending" }, null).map((r) => r.item.id),
    [rows[0], rows[1]].map((r) => tileOf(r, elena, chars).ofm.multiplier),
  ], [0.04, ["s2", "s4", "s3", "s1", "s6", "s5"], ["s2", "s4", "s3", "s1", "s6", "s5"], ["25x", "20x"]]);
  check("TB3 the badge's tooltips: the tier's short label only", (["viral", "trending", "good", "normal", "weak", "poor"] as const).map((k) => TM.VIRAL_TIER_TIP[k]), [
    "Viral · top performer", "Trending · well above usual", "Good · above usual", "Normal · usual level", "Weak · below usual", "Poor · far below usual",
  ]);
}

// ── TB4 (2026-12-05 — Adam): Trending the default Sort (feed + library, desk + phone); Newest = sort=newest ──
{
  const TM = await import("@/components/trending/trendingModel");
  const L = { kind: "reels", status: "all", character: null } as const;
  const P = { network: null, country: null, character: null };
  // repinned 2026-12-12 (RA1 — Bartolic: "the recently added should probably be the default view"): the Trending tab's
  // default is Recently added (TR_DEFAULT_SORT = newest, never written; sort=trending written); a library keeps Trending
  check("RA1 the tab's default Sort is Recently added, a library's Trending; sort=newest written only for a library; sort=trending only on the tab", [
    TM.DEFAULT_SORT, TM.TR_DEFAULT_SORT, TM.trSortOf(rd("").tr), rd("profile=lena.moves").lib.sort ?? TM.DEFAULT_SORT,
    rd("sort=newest").tr.sort, rd("profile=lena.moves&sort=newest").lib.sort, TM.sortParam("newest"),
    trSearch(rd("sort=newest").tr), libSearch({ handle: "lena.moves" }, rd("profile=lena.moves&sort=newest").lib),
    trSearch({ ...TR_DEFAULTS, sort: "trending" }), libSearch({ handle: "lena.moves" }, { ...L, sort: "trending" }),
  ], ["trending", "newest", "newest", "trending", "newest", "newest", "newest", "character=all", "profile=lena.moves&character=all&sort=newest", "character=all&sort=trending", "profile=lena.moves&character=all"]);
  check("RA1 the phone's badge: the tab — Recently added (or none) off, Trending on; a library — Trending (or none) off, Newest on", [
    filterBadge("reels", { tr: { ...TR_DEFAULTS, sort: "trending" }, lib: L, prof: P }), filterBadge("reels", { tr: { ...TR_DEFAULTS, sort: "newest" }, lib: L, prof: P }), filterBadge("reels", { tr: TR_DEFAULTS, lib: L, prof: P }),
    filterBadge("library", { tr: TR_DEFAULTS, lib: { ...L, sort: "trending" }, prof: P }), filterBadge("library", { tr: TR_DEFAULTS, lib: { ...L, sort: "newest" }, prof: P }),
  ], [1, 0, 0, 0, 1]);
  const pg = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
  const flt = readFileSync("src/components/trending/TrendingFilter.tsx", "utf8");
  // repinned 2026-12-12 (RA1): the tab's SortDrop + SortChips read trSortOf (its own default), the library's DEFAULT_SORT
  check("RA1 the page: the library's SortDrop + SortChips fall back on DEFAULT_SORT, the tab's on trSortOf; Highlights (no Sort) stay Newest; the Sort lit off its own default", [
    (pg.match(/<Sort(?:Drop|Chips) value=\{url\.lib\.sort \?\? DEFAULT_SORT\}/g) ?? []).length, (pg.match(/<Sort(?:Drop|Chips) value=\{trSortOf\(url\.tr\)\}/g) ?? []).length,
    /"newest"/.test(pg.replace(/libKind === "highlights" \? \{ sort: "newest" as const \}/, "")),
    /libKind === "highlights" \? \{ sort: "newest" as const \}/.test(pg), /chosen=\{value !== \(lib \? DEFAULT_SORT : TR_DEFAULT_SORT\)\}/.test(flt),
  ], [2, 2, false, true, true]);
}

// ── LT1 (2026-11-04, Daniel: "rename the trending to 'Trending Hub'"): the page's NAME, wherever a user reads it ──
{
  const { LB_COPY, lbMetaOf } = await import("@/components/lightbox/lightboxModel");
  check("LT1 the page's name: the header's first segment + its group's name, the lightbox's meta and second line; the view words inside a sentence unchanged", [
    TR_COPY.trending, TR_COPY.viewsAll, LB_COPY.trending, LB_COPY.onTrending, lbMetaOf({ name: "@lena.moves", ratio: "9:16" }, 2, 40, "trending"), TR_COPY.profiles, TR_COPY.reels,
  ], ["Trending Hub", "Trending Hub, profiles or account types", "Trending Hub", "On Trending Hub", "Trending Hub · 9:16 · 3 / 40", "Profiles", "Reels"]);
  // TR2 (2026-12-06): Lightbox Download original on carousel slides parses #<slide> via keyParts
  const pg = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
  check("TR2 Lightbox onDownload parses #<slide> via keyParts before calling download(k.id, k.slide)", /const onDownload = useCallback\(\s*\(it: LbItem\) => \{\s*const k = keyParts\(it\.key\);\s*return download\(k\.id, k\.slide\);/.test(pg), true);
}

// ── TS1 (2026-12-07 — Adam): the Trending tab's Sort = the CRM's Trend Hub (Trending now · Trending (all time) · Latest ·
// Recently added · Most viewed · Most liked) ──
{
  const TM = await import("@/components/trending/trendingModel");
  const NOW = Date.parse("2026-12-07T12:00:00Z");
  const day = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
  const nul = { views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null };
  const st = (o: Record<string, unknown>) => ({ ...nul, ...o }) as unknown as TrendingItem["stats"];
  // old: posted a year ago, added yesterday, 200x · young: posted 3 days ago, added 10 days ago, 3x · bare: no stats, added 5 days ago
  const [old, young, bare] = reelRowsOf(
    [
      item("s-old", { created_at: day(1), stats: st({ views: 1_000_000, likes: 10_000, posted_at: day(365), viral_multiplier: 200 }) }),
      item("s-young", { created_at: day(10), stats: st({ views: 90_000, likes: 900, posted_at: day(3), viral_multiplier: 3 }) }),
      item("s-bare", { created_at: day(5) }),
    ],
    chars,
    profiles,
    [],
  );
  const ids = (s: TrSortT) => [old, young, bare].sort(TM.sortRows(s, { now: NOW })).map((r) => r.item.id);
  type TrSortT = Parameters<typeof TM.sortRows>[0];
  check("TS1 the order: Trending now (score ÷ (1 + age/14)²) puts the 3-day 3x over the 1-year 200x; Trending (all time) the 200x; no score last", [ids("trending_now"), ids("trending")], [
    ["s-young", "s-old", "s-bare"], ["s-old", "s-young", "s-bare"],
  ]);
  check("TS1 Latest = posted on the network (else added), newest first; Recently added = added to the Hub, newest first", [ids("latest"), ids("newest")], [
    ["s-young", "s-bare", "s-old"], ["s-old", "s-bare", "s-young"],
  ]);
  check("TS1 Most viewed · Most liked: high to low, unknown last", [ids("views"), ids("likes")], [["s-old", "s-young", "s-bare"], ["s-old", "s-young", "s-bare"]]);
  check("TS1 sortRows trending_now = trendingNowScore(trendingScore) (the CRM's: scale 14 days, power 2)", [
    TM.trendingNowScore(3, NOW - 14 * 86_400_000, NOW), TM.trendingNowScore(3, NOW, NOW),
  ], [0.75, 3]);
  // repinned 2026-12-12 (RA1): the tab's default is Recently added — sort=trending written, an absent sort = newest
  check("TS1 the URL: trending_now and latest read and written on the Trending tab; old values still read; Recently added (the default — RA1) never written", [
    rd("sort=trending_now").tr.sort, rd("sort=latest").tr.sort, rd("sort=trending").tr.sort, rd("sort=views").tr.sort, rd("sort=likes").tr.sort, rd("sort=engagement").tr.sort, TM.trSortOf(rd("").tr),
    TM.sortParam("latest"), TM.sortParam("trending_now"), TM.sortParam("oldest"),
    trSearch({ ...TR_DEFAULTS, sort: "trending_now" }), trSearch({ ...TR_DEFAULTS, sort: "latest" }), trSearch({ ...TR_DEFAULTS, sort: "trending" }),
  ], ["trending_now", "latest", "trending", "views", "likes", "trending", "newest", "latest", "trending_now", null, "character=all&sort=trending_now", "character=all&sort=latest", "character=all&sort=trending"]);
  check("TS1 a library: no Latest (read as its default); its words: Newest kept, Most viewed / Most liked", [
    rd("profile=lena.moves&sort=latest").lib.sort ?? TM.DEFAULT_SORT, TM.LIB_SORT_ORDER.map((k) => TM.LIB_SORT_WORD[k]),
  ], ["trending", ["Trending now", "Trending (all time)", "Newest", "Most viewed", "Most liked"]]);
  check("TS1 every Sort has its one-line hint", TM.SORT_ORDER.map((k) => TM.SORT_TIP[k]), [
    "Hottest reels right now", "Hottest reels of all time", "Newest posted on the network first", "Last added to the Trending Hub first", "Most views first", "Most likes first",
  ]);
  const chips = renderToStaticMarkup(h(TFilter.SortChips, { value: "trending", onPick: () => {} }));
  const at = (w: string) => chips.indexOf(`>${w}<`);
  const pos = TM.SORT_ORDER.map((k) => at(TM.SORT_WORD[k]));
  check("TS1 the phone's chips follow SORT_ORDER (the CRM's order)", [pos.every((p) => p >= 0), pos.every((p, i) => i === 0 || p > pos[i - 1])], [true, true]);
  const drop = renderToStaticMarkup(h(TFilter.SortDrop, { value: "trending", onPick: () => {} }));
  check("TS1 the closed dropdown: « Trending (all time) », its hint on the button", [drop.includes("Trending (all time)"), drop.includes('title="Hottest reels of all time"')], [true, true]);
}

// ── OP1 (2026-12-07): the grid's ONE reading decision — All content never reads the whole feed by itself ──
{
  const TM = await import("@/components/trending/trendingModel");
  const page = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
  const o = { canMore: true, hasMore: true, ready: true, failed: false, cap: 300, thin: false, fillTo: 800 };
  const r = (x: Partial<typeof o> & { loaded: number }) => TM.feedReadOf({ ...o, ...x });
  check("OP1 the first read goes on by itself up to the cap, then it is the scroll's (the end seen)", [r({ loaded: 48 }), r({ loaded: 248 }), r({ loaded: 348 })], [
    { auto: true, atEnd: true, note: null }, { auto: true, atEnd: true, note: null }, { auto: false, atEnd: true, note: null },
  ]);
  check("OP1 a thin grid (filters showing less than a page) reads on to its budget and STOPS there — never the scroll, never the end seen", [
    r({ loaded: 348, thin: true }), r({ loaded: 748, thin: true }), r({ loaded: 848, thin: true }), r({ loaded: 133_000, thin: true }),
  ], [
    { auto: true, atEnd: false, note: "reading" }, { auto: true, atEnd: false, note: "reading" }, { auto: false, atEnd: false, note: "stopped" }, { auto: false, atEnd: false, note: "stopped" },
  ]);
  check("OP1 Search further moves the budget on (a press = one more step), and the reading stops again", [r({ loaded: 848, thin: true, fillTo: 1348 }), r({ loaded: 1348, thin: true, fillTo: 1348 })], [
    { auto: true, atEnd: false, note: "reading" }, { auto: false, atEnd: false, note: "stopped" },
  ]);
  check("OP1 a page on its way: nothing asked twice, the thin grid says it is reading; the list's end, a failed page or no list yet: nothing to say", [
    r({ loaded: 448, thin: true, canMore: false }), r({ loaded: 448, thin: true, canMore: false, hasMore: false }), r({ loaded: 448, thin: true, canMore: false, failed: true }), r({ loaded: 0, thin: true, canMore: false, ready: false }),
  ], [
    { auto: false, atEnd: false, note: "reading" }, { auto: false, atEnd: false, note: null }, { auto: false, atEnd: false, note: null }, { auto: false, atEnd: false, note: null },
  ]);
  check("OP1 the page: one reading effect (feedReadOf), the scroll and the end seen follow it, the row's words", [
    (page.match(/queueMicrotask\((?:loadMore|readOn)\)/g) ?? []).length, /const read = feedReadOf\(\{ canMore, hasMore: feed\.hasMore, ready: !!feed\.items, failed: !!feed\.error, loaded, cap, thin, fillTo \}\);/.test(page),
    /const moreAtEnd = read\.atEnd && /.test(page), /\{embed && moreAtEnd && <MoreWhenSeen onMore=\{loadMore\} \/>\}/.test(page), /if \(moreAtEnd && el\.scrollTop/.test(page),
    TM.TR_COPY.searching(848, 133214), TM.TR_COPY.searchedSoFar(848, 133214), TM.TR_COPY.searchFurther,
  ], [1, true, true, true, true, "Looking through 133,214 · 848 so far…", "Looked through 848 of 133,214", "Search further"]);
}

// ── OP3 (2026-12-07): memoized tiles — wrapMedia is a render function, so the page passes a real useCallback (a tile
// that renders gets this pass's function, never the last commit's), and a tile skips a new wrapMedia alone (its row's
// og signature says when what it draws changes) ──
{
  const { sameTile } = await import("@/components/trending/TrendingReels");
  const pgSrc = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
  const base = { t: tileOf(reelRowsOf([item("s1")], chars, profiles, [])[0], null, chars), id: "s1", media: null, square: false, phone: false, open: false, library: false };
  const w1 = (_: string, m: unknown) => m as never;
  const w2 = (_: string, m: unknown) => m as never;
  check("OP3 sameTile: a new wrapMedia alone is the same tile; a new row (t), open or select is not; mix by truthiness", [
    sameTile({ ...base, wrapMedia: w1 }, { ...base, wrapMedia: w2 }),
    sameTile(base, { ...base, t: { ...base.t } }),
    sameTile(base, { ...base, open: true }),
    sameTile({ ...base, select: false }, { ...base, select: true }),
    sameTile({ ...base, mix: { now: 1 } }, { ...base, mix: { now: 2 } }),
    sameTile({ ...base, mix: { now: 1 } }, { ...base, mix: null }),
  ], [true, false, false, false, true, false]);
  check("OP3 the page: wrapMedia is a useCallback on what it draws (not a stable ref read in render); the row's og signature covers uses, her, Select", [
    /const wrapMedia = useCallback\(\(id: string, media: ReactNode\) => \{[\s\S]{0,900}\}, \[gridById, ogOf, embedWrap, wrapSelect, her, openOg\]\);/.test(pgSrc),
    /const wrapMedia = useStableCallback/.test(pgSrc),
    /og: ogSigOf\(r\)/.test(pgSrc), /\$\{o\.runs\.join\(","\)\}\|\$\{o\.hers\.join\(","\)\}\|\$\{her\?\.name \?\? ""\}\|\$\{wrapSelect \? 1 : 0\}/.test(pgSrc),
  ], [true, false, true, true]);
}

// ── OP3 (the audit's asks): every Studio Generate hands the prompt box's held keys over first (never on blur alone — a
// paid run); a return to Trending inside the focus gap runs at the gap's end, not never ──
{
  const sp = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const tp = readFileSync("src/components/studio/play/composer/TagPrompt.tsx", "utf8");
  // EP1 repin: the Generate button and the prompt box live in the shared foot (composer/PromptFoot), the page hands it press and the flush
  const pf = readFileSync("src/components/studio/play/composer/PromptFoot.tsx", "utf8");
  const fr = readFileSync("src/components/trending/useFocusRefresh.ts", "utf8");
  check("OP3 Generate: one press = flush the prompt, then generate; every button, foot and ⌘↵ goes through it", [
    /const press = useCallback\(\(\) => \{\s*promptFlush\.current\?\.\(\);\s*void genRef\.current\(\);\s*\}, \[\]\);/.test(sp),
    /onGenerate=\{\(\) => void generate\(\)\}/.test(sp),
    /onGenerate: press,/.test(sp) && /className="bp-gen" onClick=\{onGenerate\}/.test(pf),
    /if \(e\.repeat\) return e\.preventDefault\(\);\s*e\.preventDefault\(\);\s*press\(\);/.test(sp),
    /flushRef: promptFlush,/.test(sp) && /flushRef=\{flushRef\}/.test(pf),
    /flushRef\.current = flush;/.test(tp) && /flushRef\.current = null;/.test(tp),
  ], [true, false, true, true, true, true]);
  check("OP3 focus gap: a skipped return sets one timer for the gap's end", [
    /if \(now - last < FOCUS_GAP_MS\) \{\s*[\s\S]{0,200}if \(!later\) \{\s*later = setTimeout\(/.test(fr),
    /FOCUS_GAP_MS - \(now - last\)/.test(fr),
  ], [true, true]);
}


// ── OP11 (2026-12-08): the Trending tile's open mark and keyboard ring sit ABOVE the picture and its shade (::after, z 2)
// and UNDER the tile's controls (z 3: the check box, the mark, the bookmark, the tags) and the Select ring (z 4). An
// outline with a negative offset was painted under the absolutely placed picture: neither showed. ──
{
  const css = readFileSync("src/components/trending/trending.css", "utf8");
  const zOf = (sel: RegExp) => Number(/z-index:(\d+)/.exec(sel.exec(css)?.[0] ?? "")?.[1] ?? NaN);
  check("OP11 Trending tile ring: ::after above the picture and shade, under the controls; no outline left on the tile", [
    css.includes('.tr-tile.open::after,.tr-tile:focus-visible::after{content:"";position:absolute;inset:0;z-index:2;border-radius:inherit;box-shadow:inset 0 0 0 2px var(--m-ink);pointer-events:none}'),
    css.includes(".tr-tile:focus-visible{outline:none}"),
    /\.tr-tile(\.open|:focus-visible)[^{]*\{[^}]*outline:2px/.test(css),
    (css.match(/\.tr-tile[^{,]*::(after|before)/g) ?? []).length,
    zOf(/\.tr-shade\{[^}]*\}/) <= 2, zOf(/\.tr-rg,\.tr-dur,\.tr-ch,\.tr-pf,\.tr-mark,\.tr-prog\{[^}]*\}/), zOf(/\.tr-chk\{[^}]*\}/), zOf(/\.tr-bm\{[^}]*\}/), zOf(/\.tr-sv\{[^}]*\}/), zOf(/\.tr-ring\{[^}]*\}/),
  ], [true, true, false, 2, true, 3, 3, 3, 3, 4]);
}
console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
