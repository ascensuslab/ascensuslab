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
//                                                                       npm run trending:ui-golden   (exit 0 = N/N OK)
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readItem, readProfile } from "@/lib/trending/shape";
import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";
import {
  ADDED_PROFILES,
  addedByOf,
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
  trSearch,
  type MarkLite,
  type ReelRow,
  type TrFilters,
} from "@/components/trending/trendingModel";
import { ReelTileView } from "@/components/trending/TrendingReels";
import { ProfileCards } from "@/components/trending/TrendingProfiles";
import { CharacterChips, Count, Seg, SelectButton, SoundButton, networkOpts, regionOpts } from "@/components/trending/TrendingFilter";
import { PhoneSelBar, PhoneSelSummary, QueuedToast, SetBar } from "@/components/trending/TrendingSelect";
import { selectable, selectAllOf, setBarOf, setCharacterOf, setIdsText, setEstimateFallback, toggleOf, withCopies } from "@/components/trending/trendingModel";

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
check("(c) Done from a MARK (set by hand), for the chosen character", tileOf(qRows[1], elena, chars).mark, { kind: "done", tip: "Done for Elena/Valentine" });
check("(c) a settled copy alone is NOT Done (Daniel: Done only by hand) — no mark, To do, for the character and under All", [tileOf(settledOnly, elena, chars).mark, isDoneFor(settledOnly, elena), statusOfRow(settledOnly, elena), markOf(settledOnly, null, chars), isDoneFor(settledOnly, null)], [null, false, "todo", null, false]);
check("(c) Queued for another character: its batch's run named", tileOf(qRows[1], isa, chars).mark, { kind: "queued", tip: "Queued in run c0de, for Isabelle" });
check("(c) under All characters: Queued wins (any of ours), then Done (a mark) for the first", [tileOf(qRows[1], null, chars).mark?.kind, markOf({ ...qRows[1], item: { ...qRows[1].item, copies: [{ character_id: "c-elena", run_id: RUN_D, status: "done" }] } }, null, chars)], ["queued", { kind: "done", tip: "Done for Elena/Valentine" }]);
check("(c) a failed copy is neither (the tile drops back to plain)", [tileOf(qRows[3], elena, chars).mark, isDoneFor(qRows[3], elena)], [null, false]);
check("(c) no copies field → never Queued (until H2 fills it)", [tileOf(rows[3], elena, chars).mark, tileOf(rows[0], elena, chars).mark], [null, { kind: "done", tip: "Done for Elena/Valentine" }]);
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
      sound: false,
      library: !!o.library,
    }),
  );
const m0 = tileHtml(qRows[0]);
check("(c) markup: a cell, the media a button 9:16 labelled 'Open @handle'", /^<div class="tr-cell" data-id="-100:20"><button type="button" class="tr-tile" data-id="-100:20" style="aspect-ratio:9 \/ 16" aria-label="Open @lena.moves">/.test(m0), true);
check("(c) markup: the five marks on the media", [/class="tr-rg">FR</.test(m0), /class="tr-dur">0:15</.test(m0), /class="tr-pf" title="Instagram"/.test(m0), /class="tr-ch" title="For Elena\/Valentine"/.test(m0), /class="tr-mark queued" title="Queued in run a41c, for Elena\/Valentine">.*Queued<\/span>/.test(m0)], [true, true, true, true, true]);
check("(c) markup: Done's white mark", /class="tr-mark done" title="Done for Elena\/Valentine">.*Done<\/span>/.test(tileHtml(qRows[1])), true);
check("(c) markup: under the media — handle, ↗ Open original · host (a new tab), the caption", [/<span class="hd">@lena\.moves<\/span>/.test(m0), /<a class="og" href="https:\/\/www\.instagram\.com\/reel\/DPx3\/" target="_blank" rel="noopener noreferrer">.*Open original<span class="host">· instagram\.com<\/span><\/a>/.test(m0), /<span class="cap">first match of the season, forgot how to walk in these<\/span>/.test(m0)], [true, true, true]);
const pm = tileHtml(qRows[0], { phone: true });
check("(c) phone markup: no host, the short chip name", [/class="host"/.test(pm), /<span class="nm">Elena<\/span>/.test(pm)], [false, true]);
const lm = tileHtml(qRows[1], { library: true });
check("(c) library markup: no chip; caption 2 lines; the date · the done check · ↗ · ↓", [/class="tr-ch"/.test(lm), /class="cap2"/.test(lm), /<span class="dt">2026-10-10<\/span><span class="ok" title="Done for Elena\/Valentine"/.test(lm), /aria-label="Open original"/.test(lm), /aria-label="Download original"/.test(lm), /class="tr-mark done"/.test(lm)], [false, true, true, true, true, false]);
check("(c) library markup: Queued stays on the media", /class="tr-mark queued"/.test(tileHtml(qRows[0], { library: true })), true);
check("(c) markup: the agency's names never show", [/Valentine"|>Valentine</.test(m0.replace(/Elena\/Valentine/g, "")), /Belle|Elsa/.test(tileHtml(rows[1]))], [false, false]);

// (d) the lightbox
check("(d) Status: recreated in run, for", statusOf(rows[0]), "recreated in run fde5, for Elena/Valentine");
check("(d) Status: not recreated yet, for", statusOf({ recreated: { done: false, run: null }, character: chars[1] }), "not recreated yet, for Isabelle");
check("(d) Status: no character — the words alone", [statusOf(rows[3]), statusOf({ recreated: { done: true, run: "b07e" }, character: null })], ["not recreated yet", "recreated in run b07e"]);
const lb = lbItemOf(rows[0]);
check("(d) Info rows, each a field", lb.info, [
  { label: "Platform", value: "Instagram", glyph: lb.info[0].glyph },
  { label: "Region", value: "France" },
  { label: "Views", value: "4.1M" },
  { label: "Status", value: "recreated in run fde5, for Elena/Valentine" },
  { label: "Tags", value: "#grwm #gymtok #ootd" },
]);
check("(d) the item: the reel id, @handle, On Trending, the original, 9:16", [lb.id, lb.name, lb.sub, lb.url, lb.ratio, lb.video, lb.seconds, lb.link], ["profile:instagram:DPx3kQ2jA7b", "@lena.moves", "On Trending", "https://cdn.agency.example/r.mp4", "9:16", true, 12, null]);
check("(d) the reel's poster rides on the item (no mp4 probe in the strips)", lb.poster, "https://cdn.agency.example/r.jpg");
check("(d) the Platform row carries the logo for the phone", [lb.info[0].glyph?.startsWith("M7 3h10"), lbItemOf(rows[3]).info[0].glyph], [true, undefined]);
check("(d) the phone caption", lb.caption, { glyph: lb.info[0].glyph, platform: "Instagram", handle: "@lena.moves", views: "4.1M", avatar: "https://storage.realstagram.ai/e.jpg", status: "recreated in run fde5, for Elena/Valentine" });
check("(d) the phone caption without views / character", [lbItemOf(rows[3]).caption?.views, lbItemOf(rows[3]).caption?.avatar, lbItemOf(rows[3]).caption?.status], [null, null, "not recreated yet"]);
check("(d) no views / no tags → those rows left out", lbItemOf(rows[3]).info.map((r) => r.label), ["Platform", "Region", "Status"]);

// (e) per character: Status, the counts, the meta
check("(e) Status: To do = not marked for the chosen one; a mark / the mirror / retired = Done; a settled copy alone = To do", [statusOfRow(rows[0], elena), statusOfRow(rows[1], elena), statusOfRow(rows[1], isa), statusOfRow(rows[2], elena), statusOfRow(qRows[1], elena), statusOfRow({ ...rows[3], item: { ...rows[3].item, status: "done" } }, isa), statusOfRow(settledOnly, elena)], ["done", "todo", "done", "done", "done", "done", "todo"]);
check("(e) under All characters: the agency's own status", [statusOfRow(rows[0], null), statusOfRow({ ...rows[0], item: { ...rows[0].item, status: "done" } }, null)], ["todo", "done"]);
const all = [...rows, ...qRows];
const F = (f: Partial<TrFilters>) => ({ ...TR_DEFAULTS, ...f });
const ids = (f: Partial<TrFilters>, c: typeof elena | null = elena) => filterRows(all, F(f), c).map((r) => r.item.id);
check("(e) To do for Elena/Valentine (reels only, newest first; the id breaks a tie)", ids({}), ["-100:20", "-100:23", "-100:7", "-100:9"]);
check("(e) Done for Elena/Valentine", ids({ status: "done" }), ["-100:21", "profile:instagram:DPx3kQ2jA7b", "-100:8"]);
check("(e) All", ids({ status: "all" }).length, 7);
check("(e) To do · n = the rows every other filter leaves that are to do", [todoCount(all, F({}), elena), todoCount(all, F({ status: "done" }), elena), todoCount(all, F({ network: "tiktok" }), elena)], [4, 4, 1]);
check("(e) region · network · tags · added by", [ids({ status: "all", country: "UK" }), ids({ status: "all", network: "tiktok" }), ids({ status: "all", tags: ["ootd"] }), ids({ status: "all", addedBy: "Mia" })], [["-100:8"], ["-100:21", "-100:7"], ["profile:instagram:DPx3kQ2jA7b"], []]);
check("(e) carousels", ids({ type: "carousel", status: "all" }), ["-100:22"]);
const c = countsOf(rows, Date.parse("2026-10-12T12:00:00Z"));
check("(e) the meta (this week, recreated)", TR_COPY.meta(c.tracked, c.recreated), "3 reels tracked this week · 3 recreated");
check("(e) the profiles meta", TR_COPY.profilesMeta(9), "9 profiles the agency follows");
check("(e) the count", [TR_COPY.count(20), TR_COPY.count(1), TR_COPY.count(3, "carousel"), TR_COPY.profilesCount(9)], ["20 reels", "1 reel", "3 carousels", "9 profiles"]);
const ab = (id: string) => addedByOf({ added_by: { id, name: id } });
check("(e) Added by: a member, a followed profile", [ab("Adam"), ab("profile:@lena.moves"), ab("—")], [{ key: "Adam", label: "Adam" }, { key: "profile:@lena.moves", label: "Followed profile @lena.moves" }, null]);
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
const sOff = renderToStaticMarkup(h(SoundButton, { on: false, onToggle: () => {} }));
const sOn = renderToStaticMarkup(h(SoundButton, { on: true, onToggle: () => {} }));
check("(f) Sound: the tooltips and the two glyphs", [/aria-label="Sound on hover · off" title="Sound on hover · off" aria-pressed="false"/.test(sOff), sOff.includes(SPEAKER_PATH.off), /aria-label="Sound on hover · on"/.test(sOn), sOn.includes(SPEAKER_PATH.on), /class="tr-sound on"/.test(sOn)], [true, true, true, true, true]);
check("(f) Sound on the phone: 'Sound · off'", /aria-label="Sound · off"/.test(renderToStaticMarkup(h(SoundButton, { on: false, onToggle: () => {}, phone: true }))), true);
check("(f) Select: drawn (H1), off by default", renderToStaticMarkup(h(SelectButton, {})).replace(/<svg.*<\/svg>/, ""), '<button type="button" class="tr-select" aria-pressed="false" data-slice="h3" data-control="select">Select</button>');
check("(f) the count", renderToStaticMarkup(h(Count, { text: TR_COPY.count(20) })), '<span class="tr-count-r" data-control="count">20 reels</span>');
check("(f) the phone's Character chips", [[...renderToStaticMarkup(h(CharacterChips, { chars, value: "c-elena", onPick: () => {}, short: shortName })).matchAll(/data-character="([^"]+)"[^>]*>(?:<img[^>]*>|<i><\/i>)?([^<]+)</g)].map((m) => `${m[1]}=${m[2]}`)], [["all=All", "c-elena=Elena", "c-isa=Isabelle", "c-aria=Aria"]]);
// the URL (trending-filters.json)
const rd = (q: string, last: string | null = null) => readTrUrl(new URLSearchParams(q), last);
check("(f) URL: the defaults (Type Reels, Region All, Status To do, Network All, no tags, Added by all)", rd("").tr, { ...TR_DEFAULTS });
check("(f) URL: Character = the last used when the URL names none; the URL's wins; 'all' = All characters", [rd("", "c-elena").tr.character, rd("character=c-isa", "c-elena").tr.character, rd("character=all", "c-elena").tr.character, rd("", "c-elena").characterGiven, rd("character=all").characterGiven], ["c-elena", "c-isa", null, false, true]);
check("(f) URL: the json's examples", [rd("status=todo&character=b990f6fe&country=FR").tr, rd("type=carousels&network=instagram&tag=%23ootd&tag=%23grwm").tr], [F({ character: "b990f6fe", country: "FR" }), F({ type: "carousel", network: "instagram", tags: ["ootd", "grwm"] })]);
check("(f) URL: status=done|all · added_by · the old ?type=carousel", [rd("status=done").tr.status, rd("status=all").tr.status, rd("added_by=Adam").tr.addedBy, rd("added_by=profile%3A%40lena.moves").tr.addedBy, rd("type=carousel").tr.type], ["done", "all", "Adam", "profile:@lena.moves", "carousel"]);
check("(f) URL: each control → its parameter", [trSearch(F({})), trSearch(F({ type: "carousel" })), trSearch(F({ country: "US" })), trSearch(F({ status: "done" })), trSearch(F({ network: "tiktok" })), trSearch(F({ tags: ["grwm", "ootd"] })), trSearch(F({ character: "c-elena" })), trSearch(F({ addedBy: "Mia" }))], ["character=all", "type=carousels&character=all", "country=US&character=all", "status=done&character=all", "network=tiktok&character=all", "tag=grwm&tag=ootd&character=all", "character=c-elena", "character=all&added_by=Mia"]);
const full = F({ type: "carousel", country: "FR", status: "all", network: "instagram", tags: ["a", "b"], character: "c-isa", addedBy: "profile:@x" });
check("(f) URL: a round trip keeps every filter", rd(trSearch(full)).tr, full);
check("(f) URL: Sound is never in it", /sound/.test(trSearch(full)), false);
check("(f) the views: reels · profiles · a library (?profile=)", [rd("").view, rd("view=profiles").view, rd("scope=profiles").view, rd("profile=lena.moves").view, rd("profile=lena.moves&network=tiktok").profile], ["reels", "profiles", "profiles", "library", { handle: "lena.moves", network: "tiktok" }]);
check("(f) the phone's Filter badge (the filters off their defaults; a chosen character counts — the prototype's)", [filterBadge("reels", rd("")), filterBadge("reels", rd("character=c-elena")), filterBadge("reels", rd("status=all&tag=x&country=US")), filterBadge("library", rd("profile=x&status=all")), filterBadge("profiles", rd("view=profiles&network=tiktok&country=US"))], [0, 1, 3, 0, 2]);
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
check("(h) the card: network glyph + @handle + region; the name; For Elena/Valentine; No character yet; Open library", [/role="img" aria-label="Instagram".*<span class="h">@lena\.moves<\/span><span class="rg">FR<\/span>/.test(cardHtml), /<span class="n">Lena Moreau<\/span>/.test(cardHtml), /<span class="cn">For Elena\/Valentine<\/span>/.test(cardHtml), (cardHtml.match(/<span class="no">No character yet<\/span>/g) ?? []).length, (cardHtml.match(/>Open library</g) ?? []).length], [true, true, true, 2, 3]);
check("(h) not ours: no Follow / Remove / Scrap Stories / Auto-follow", /Follow|Remove|Scrap|Auto-follow/.test(cardHtml), false);
check("(h) the filter: Network · Region · Character (For)", [cards.filter((c) => profilePasses(c.card, { network: "tiktok", country: null, character: null })).length, cards.filter((c) => profilePasses(c.card, { network: null, country: "US", character: null })).length, cards.filter((c) => profilePasses(c.card, { network: null, country: null, character: "c-elena" })).map((c) => c.card.handle)], [1, 2, ["lena.moves"]]);
check("(h) the URL", [profSearch({ network: "tiktok", country: "US", character: "c-elena" }), rd("view=profiles&network=tiktok&country=US&character=c-elena").prof, rd("view=profiles", "c-elena").prof.character], ["view=profiles&network=tiktok&country=US&character=c-elena", { network: "tiktok", country: "US", character: "c-elena" }, null]);

// (i) a profile's library
check("(i) URL: Reels and All by default (like the agency); kind / status / character", [rd("profile=lena.moves").lib, rd("profile=lena.moves&kind=posts&status=todo&character=c-isa").lib, rd("profile=lena.moves&kind=highlights").lib.kind], [{ kind: "reels", status: "all", character: null }, { kind: "posts", status: "todo", character: "c-isa" }, "highlights"]);
check("(i) the json's example + a round trip", [rd("profile=lena.moves&kind=reels&status=all").lib, libSearch({ handle: "lena.moves" }, { kind: "reels", status: "all", character: null }), libSearch({ handle: "lena.moves", network: "instagram" }, { kind: "posts", status: "done", character: "c-elena" })], [{ kind: "reels", status: "all", character: null }, "profile=lena.moves&character=all", "profile=lena.moves&network=instagram&kind=posts&status=done&character=c-elena"]);
const libHtml = renderToStaticMarkup(h(Seg, { label: "Library", opts: [{ key: "reels", label: "Reels", count: 48 }, { key: "posts", label: "Posts", count: 12 }, { key: "highlights", label: "Highlights", count: 0 }], value: "reels", onPick: () => {} }));
check("(i) the seg: 'Reels · 48' ∣ 'Posts · 12' ∣ 'Highlights · 0'", libHtml.replace(/<[^>]+>/g, "|").split("|").filter(Boolean), ["Reels", "· 48", "Posts", "· 12", "Highlights", "· 0"]);
check("(i) To do ∣ Done ∣ All per character", [libRows(all, { kind: "reels", status: "todo", character: "c-elena" }, elena).length, libRows(all, { kind: "reels", status: "done", character: "c-elena" }, elena).length, libRows(all, { kind: "reels", status: "all", character: null }, null).length], [5, 3, 8]);
check("(i) the summary lines (phone)", [TR_COPY.libSummary("all", "Elena/Valentine", 6), TR_COPY.libSummary("todo", null, 9), TR_COPY.summary("todo", "Elena/Valentine", 20), TR_COPY.summary("done", null, 3, "carousel")], ["All · Elena/Valentine · 6", "To do · All characters · 9", "To do for Elena/Valentine · 20 reels", "Done for all characters · 3 carousels"]);
check("(i) the crumb and the phone's pushed strip", [TR_COPY.crumbStats(48, 12), TR_COPY.libStats(48, 12)], ["· 48 reels · 12 posts", "48 reels · 12 posts"]);

// (j) the strings, verbatim from CHANGES
check("(j) the row", [TR_COPY.allTags, TR_COPY.allCharacters, TR_COPY.addedBy, TR_COPY.select, TR_COPY.todo, TR_COPY.reels, TR_COPY.carousels], ["All tags", "All characters", "Added by", "Select", "To do", "Reels", "Carousels"]);
check("(j) the tile", [TR_COPY.doneTip("Elena/Valentine"), TR_COPY.queuedTip("a41c", "Elena/Valentine"), TR_COPY.openOriginal, TR_COPY.downloadOriginal, TR_COPY.queued], ["Done for Elena/Valentine", "Queued in run a41c, for Elena/Valentine", "Open original", "Download original", "Queued"]);
check("(j) the cards + the library + the phone", [TR_COPY.forLine("Isabelle"), TR_COPY.noCharacter, TR_COPY.openLibrary, TR_COPY.fresh(2), TR_COPY.highlightsHint, TR_COPY.crumbBack, TR_COPY.followedProfiles, TR_COPY.anyone, TR_COPY.sound(true), TR_COPY.characterTip], ["For Isabelle", "No character yet", "Open library", "+2 new", "Highlights hold videos only.", "Profiles", "Followed profiles", "Anyone", "Sound on hover · on", "Character · drives Status and the Done mark"]);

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
  check("(g) a carousel in the lightbox: one item per slide (key id#n past the first, the slide in the sub)", [lbItemOf(car).key, lbItemOf(car).sub, lbItemOf(car, (x) => x, 1).key, lbItemOf(car, (x) => x, 1).sub], ["car-1", "On Trending · 1/2", "car-1#1", "On Trending · 2/2"]);
}

// (k) Select mode and the set bar (H3)
{
  const strip = (x: string) => x.replace(/<svg.*?<\/svg>/g, "");
  check("(k) the toggle on: pressed, the on class", strip(renderToStaticMarkup(h(SelectButton, { on: true }))), '<button type="button" class="tr-select on" aria-pressed="true" data-slice="h3" data-control="select">Select</button>');
  check("(k) the phone's toggle reads Done in the mode", [strip(renderToStaticMarkup(h(SelectButton, { phone: true }))), strip(renderToStaticMarkup(h(SelectButton, { phone: true, on: true })))], [
    '<button type="button" class="tr-select ph" aria-pressed="false" data-slice="h3" data-control="select">Select</button>',
    '<button type="button" class="tr-select ph on" aria-pressed="true" data-slice="h3" data-control="select">Done</button>',
  ]);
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
        sound: false,
        library: false,
        select: true,
        selected: on,
      }),
    );
  const s0 = selHtml(qRows[0], false);
  const s1 = selHtml(qRows[0], true);
  check("(k) a tile in the mode: the cell marked, the checkbox (off), labelled 'Select @handle', pressed false", [/^<div class="tr-cell sel" data-id="-100:20">/.test(s0), /<span class="tr-chk" aria-hidden="true"><\/span>/.test(s0), /aria-label="Select @lena\.moves" aria-pressed="false"/.test(s0), /tr-ring/.test(s0)], [true, true, true, false]);
  check("(k) selected: the checkbox on with its tick, the 2 px ring, 'Unselect @handle', pressed true", [/<span class="tr-chk on" aria-hidden="true"><svg/.test(s1), /<span class="tr-ring" aria-hidden="true"><\/span>/.test(s1), /aria-label="Unselect @lena\.moves" aria-pressed="true"/.test(s1), /class="tr-tile on"/.test(s1)], [true, true, true, true]);
  check("(k) the mode keeps the marks (region, duration, Queued)", [/class="tr-rg">FR</.test(s1), /class="tr-dur">0:15</.test(s1), /tr-mark queued/.test(s1)], [true, true, true]);
  const car = selHtml(qRows[2], true);
  check("(k) a carousel in the mode: dimmed (off), no checkbox, no ring, aria-disabled, still 'Open @handle'", [/^<div class="tr-cell sel off"/.test(car), /tr-chk/.test(car), /tr-ring/.test(car), /aria-label="Open @lena\.moves" aria-disabled="true"/.test(car)], [true, false, false, true]);
  check("(k) the phone's checkbox tick is 13 px (24 × 24 box in the css)", /<span class="tr-chk on" aria-hidden="true"><svg width="13"/.test(selHtml(qRows[0], true, { phone: true })), true);
  check("(k) out of the mode: no checkbox, no pressed state", [/tr-chk|aria-pressed/.test(tileHtml(qRows[0]))], [false]);

  // the set bar's model: a hidden pick stays selected (plan call 1), Select all = what the filters leave, Clear = all
  check("(k) selectable: reels with a video; carousels never", [selectable(qRows[0]), selectable(qRows[2]), selectable({ ...qRows[0], item: { ...qRows[0].item, media: [] } })], [true, false, false]);
  const shownE = filterRows(all, F({}), elena); // To do for Elena: -100:20, -100:23, -100:7, -100:9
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

  // the set bar's markup
  const noop = () => {};
  const bar3 = renderToStaticMarkup(h(SetBar, { bar: b, sheetOpen: false, price: "≈ $2.29", onSelectAll: noop, onClear: noop, onCopy: noop }));
  check("(k) the set bar: the line, Select all {n}, Clear, the black Copy {n} reels… ≈ $x", strip(bar3), '<div class="tr-setbar" data-setbar="true"><span class="n" data-sel-line="true">3 selected · 1 hidden</span><button type="button" class="ln" aria-disabled="false" data-select-all="true">Select all 4</button><button type="button" class="ln" aria-disabled="false" data-clear="true">Clear</button><button type="button" class="ln" aria-disabled="false" title="Copy the selected reels&#x27; ids, one per line — paste them to Claude (get_trending_item takes them)" data-copy-ids="-100:20\n-100:21\n-100:7">Copy ids</button><button type="button" class="tr-copyset" aria-disabled="false" data-copy-set="true">Copy 3 reels…<span class="p">≈ $2.29</span></button></div>');
  // R1 addendum (2026-10-15): Copy ids = the set's agency ids, one a line, newest first (what get_trending_item {ids} takes)
  check("(k) R1 Copy ids: the joined text = the selected reels' ids, one per line, in the set's order", setIdsText(b.rows), "-100:20\n-100:21\n-100:7");
  check("(k) R1 Copy ids words: 'Copy ids' → 'Copied' (the lightbox's word)", [TR_COPY.copyIds, TR_COPY.copied], ["Copy ids", "Copied"]);
  check("(k) the set bar's Copy carries the dashed-frame glyph", /data-copy-set="true"><svg[^>]*><path d="M3\.5 4\.5h7v15h-7z"><\/path><path d="M13\.5 4\.5h7v15h-7z" stroke-dasharray="2\.2 2">/.test(bar3), true);
  const bar0 = strip(renderToStaticMarkup(h(SetBar, { bar: setBarOf(new Set(), all, shownE), sheetOpen: false, price: null, onSelectAll: noop, onClear: noop, onCopy: noop })));
  check("(k) nothing selected: 'Click reels to select them', Clear and Copy… disabled, no price", [/>Click reels to select them</.test(bar0), /aria-disabled="true" data-clear="true">Clear/.test(bar0), /aria-disabled="true" data-copy-set="true">Copy…<\/button>/.test(bar0)], [true, true, true]);
  check("(k) never a zero: no price → no estimate on the button", /class="p"/.test(strip(renderToStaticMarkup(h(SetBar, { bar: b, sheetOpen: false, price: null, onSelectAll: noop, onClear: noop, onCopy: noop })))), false);
  check("(k) the sheet open: the bar shows only '{n} selected'", strip(renderToStaticMarkup(h(SetBar, { bar: b, sheetOpen: true, price: "≈ $2.29", onSelectAll: noop, onClear: noop, onCopy: noop }))), '<div class="tr-setbar" data-setbar="true"><span class="n" data-sel-line="true">3 selected · 1 hidden</span></div>');

  // the phone: the summary line + the action bar
  check("(k) phone summary: '3 selected · 1 hidden' + 'Select all 4'", renderToStaticMarkup(h(PhoneSelSummary, { bar: b, onSelectAll: noop })), '<div class="tr-count sel" data-sel-summary="true"><span class="l" data-sel-line="true">3 selected · 1 hidden</span><button type="button" class="all" aria-disabled="false" data-select-all="true">Select all 4</button></div>');
  check("(k) phone summary, nothing yet: 'Tap reels to select them'", />Tap reels to select them</.test(renderToStaticMarkup(h(PhoneSelSummary, { bar: setBarOf(new Set(), all, shownE), onSelectAll: noop }))), true);
  const pbar = strip(renderToStaticMarkup(h(PhoneSelBar, { n: 3, ids: setIdsText(b.rows), price: "≈ $2.29", onClear: noop, onCopy: noop })));
  check("(k) phone action bar: the glass, Clear (outline), the black Copy 3 reels… ≈ $2.29", pbar, '<div class="hl-abar tr-abar" role="toolbar" aria-label="Select" data-sel-bar="true"><span class="hl-glass up" aria-hidden="true"></span><button type="button" class="clr" aria-disabled="false" data-clear="true">Clear</button><button type="button" class="clr" aria-disabled="false" aria-label="Copy the selected reels&#x27; ids, one per line — paste them to Claude (get_trending_item takes them)" data-copy-ids="-100:20\n-100:21\n-100:7">Copy ids</button><button type="button" class="pri" aria-disabled="false" data-copy-set="true"><span class="t">Copy 3 reels…</span><span class="p">≈ $2.29</span></button></div>');
  check("(k) phone action bar, nothing selected: both disabled, 'Copy…', no price", strip(renderToStaticMarkup(h(PhoneSelBar, { n: 0, price: "≈ $0.93", onClear: noop, onCopy: noop }))), '<div class="hl-abar tr-abar" role="toolbar" aria-label="Select" data-sel-bar="true"><span class="hl-glass up" aria-hidden="true"></span><button type="button" class="clr" aria-disabled="true" data-clear="true">Clear</button><button type="button" class="clr" aria-disabled="true" aria-label="Copy the selected reels&#x27; ids, one per line — paste them to Claude (get_trending_item takes them)">Copy ids</button><button type="button" class="pri" aria-disabled="true" data-copy-set="true"><span class="t">Copy…</span></button></div>');

  // the toast (§4 "Toast (Trending)", §8 "Queued toast")
  const td = strip(renderToStaticMarkup(h(QueuedToast, { n: 3, run: BATCH, phone: false })));
  check("(k) the toast: '3 copies queued · follow them in History' + 'Open History' → the batch in History", td, `<div class="tr-toast" role="status" data-toast="true"><span class="t"><b>3 copies queued</b> · follow them in History</span><a class="go" href="/history?run=${BATCH}">Open History</a></div>`);
  check("(k) the phone's toast: '3 copies queued' + 'History'; one copy", [strip(renderToStaticMarkup(h(QueuedToast, { n: 3, run: BATCH, phone: true }))), />1 copy queued</.test(renderToStaticMarkup(h(QueuedToast, { n: 1, run: null, phone: false })))], [`<div class="tr-toast ph" role="status" data-toast="true"><span class="t">3 copies queued</span><a class="go" href="/history?run=${BATCH}">History</a></div>`, true]);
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
    { id: T2, name: "Biker girl", country: "US", position: 1, models: ["Katzu"], notion_url: null, profiles: [acc("moto.mia", "not_followed", { network: "tiktok", reel_count: 0, post_count: 0 })], links: [], created_at: null, updated_at: null },
    { id: T3, name: "fille d'à côté", country: "FR", position: 0, models: ["Elsa"], notion_url: null, profiles: [acc("lena.moves", "ready")], links: [], created_at: null, updated_at: null },
    { id: T1, name: "viral seedance reels", country: "US", position: 0, models: ["Valentine", "Elena", "Elsa"], notion_url: "https://www.notion.so/x", profiles: [acc("lena.moves", "downloading"), acc("nora.night", "downloading", { in_notion: false, reel_count: 7, post_count: 1 }), acc("june.out", "not_followed")], links: [], created_at: null, updated_at: null },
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

  // the sections and the blocks
  const secs = M.typeSectionsOf(types, all, index, followed);
  check("(l) Country = All: the countries as sections (US, FR), position ascending within", secs.map((x) => [x.country, x.label, x.blocks.map((b) => b.name)]), [["US", "United States", ["viral seedance reels", "Biker girl"]], ["FR", "France", ["fille d'à côté"]]]);
  const b0 = secs[0].blocks[0];
  check("(l) a block's header: '{n} accounts · {reels} reels' (the followed account's own count), the chips, Notion", [b0.stats, b0.chips.map((c) => c.label), b0.notion], ["3 accounts · 65 reels", ["Elena/Valentine", "Elena"], "https://www.notion.so/x"]);
  check("(l) one of each: 'account', 'reel'", TR_COPY.typeStats(1, 1), "1 account · 1 reel");
  const pick = (f: Partial<import("@/components/trending/trendingModel").TypeFilters>) => M.typeSectionsOf(types, { ...all, ...f }, index, followed).flatMap((x) => x.blocks.map((b) => b.id));
  check("(l) filters: country · model (Elena: only the types whose models include Elena — the spec's acceptance) · the character's spellings · search by name / @handle · the type", [pick({ country: "FR" }), pick({ model: "Elena" }), pick({ model: "Valentine" }), pick({ q: "BIKER" }), pick({ q: "@june" }), pick({ q: "nobody" }), pick({ type: T2 })], [[T3], [T1], [T1, T3], [T2], [T1], [], [T2]]);
  check("(l) the meta: '21 account types · 96 accounts' — the distinct accounts across the types", [TR_COPY.typesMeta(21, 96), M.typesMetaOf(types), TR_COPY.typesMeta(1, 1)], ["21 account types · 96 accounts", { types: 3, accounts: 4 }, "1 account type · 1 account"]);
  check("(l) the Country control: All · US · FR always (the spec's two), any other code after", [M.typeCountriesOf([]), M.typeCountriesOf([{ country: "DE" }])], [["US", "FR"], ["US", "FR", "DE"]]);
  check("(l) the empty words", [TR_COPY.noTypes, TR_COPY.nothingMatches], ["No account types yet", "Nothing matches"]);

  const closed = strip(renderToStaticMarkup(h(TypeBlockView, { b: b0, open: false, onToggle: () => {}, onOpen: () => {} })));
  check("(l) a block CLOSED (the default): the disclosure (aria-expanded false), name · stats · chips, Notion ↗ — no cards", [/aria-expanded="false" aria-label="Open viral seedance reels"/.test(closed), /<span class="nm">viral seedance reels<\/span><span class="ct">3 accounts · 65 reels<\/span><span class="chips"><span class="tr-mchip ch" data-model="Valentine"><img class="av" src="https:\/\/storage.realstagram.ai\/e.jpg" alt="" loading="lazy"\/><span class="l">Elena\/Valentine<\/span><\/span><span class="tr-mchip" data-model="Elena"><span class="l">Elena<\/span><\/span><\/span>/.test(closed), /<a class="nt" href="https:\/\/www.notion.so\/x" target="_blank" rel="noopener noreferrer">Notion ↗<\/a>/.test(closed), /tr-acard/.test(closed)], [true, true, true, false]);
  const opened = renderToStaticMarkup(h(TypeBlockView, { b: b0, open: true, onToggle: () => {}, onOpen: () => {} }));
  check("(l) a block OPEN: aria-expanded true, 'Close …', its three cards", [/class="tr-type open"/.test(opened), /aria-expanded="true" aria-label="Close viral seedance reels"/.test(opened), (opened.match(/class="tr-pcard tr-acard/g) ?? []).length], [true, true, 3]);
  const list = renderToStaticMarkup(h(AccountTypeList, { sections: secs, sectioned: true, open: new Set([T2]), onToggle: () => {}, onOpen: () => {} }));
  check("(l) the list: the country headings with their counts, only the opened block's cards", [[...list.matchAll(/<h2 class="tr-tysh">([^<]+)<span class="n">(\d+)<\/span><\/h2>/g)].map((m) => `${m[1]}=${m[2]}`), (list.match(/class="tr-pcard tr-acard/g) ?? []).length, /data-type="0f6a0f1e-0000-4000-8000-000000000002"><div class="tr-tyh"><button type="button" class="tg" aria-expanded="true"/.test(list)], [["United States=2", "France=1"], 1, true]);
  check("(l) one country chosen: no headings", /tr-tysh/.test(renderToStaticMarkup(h(AccountTypeList, { sections: M.typeSectionsOf(types, { ...all, country: "US" }, index, followed), sectioned: false, open: new Set<string>(), onToggle: () => {}, onOpen: () => {} }))), false);
  check("(l) the search box: 'Name or @handle', 16 px on the phone (the class)", [strip(renderToStaticMarkup(h(TypeSearch, { value: "mo", onChange: () => {} }))), /class="tr-search ph"/.test(renderToStaticMarkup(h(TypeSearch, { value: "", onChange: () => {}, phone: true })))], ['<label class="tr-search" data-control="search"><input type="search" placeholder="Name or @handle" aria-label="Search" spellCheck="false" autoComplete="off" value="mo"/></label>', true]);

  // the Profiles: each card's account types as tags; the Account type ▾ filter
  const pt = [prof("lena.moves", ["Valentine"], { account_types: [{ id: T1, name: "viral seedance reels" }, { id: T3, name: "fille d'à côté" }] }), prof("maya.daily", [], { account_types: [] }), prof("jules.fit", undefined)];
  const ptc = pt.map((p) => ({ profile: p, card: profileCardOf(p, index, NOW) }));
  check("(l) a profile card's tags = its account_types ([] when none / not said)", ptc.map((c) => c.card.types.map((t) => t.name)), [["viral seedance reels", "fille d'à côté"], [], []]);
  const tagHtml = renderToStaticMarkup(h(ProfileCards, { cards: ptc, onOpen: () => {}, onType: () => {} }));
  check("(l) the tags drawn under the stats, one button per type (data-type-tag = its id → ?view=types&type=<id>)", [[...tagHtml.matchAll(/data-type-tag="([^"]+)"[^>]*>([^<]+)</g)].map((m) => `${m[1].slice(0, 8)}=${m[2]}`), (tagHtml.match(/class="tr-ttags"/g) ?? []).length, /<span class="st">[^]*?<\/span><span class="tr-ttags">/.test(tagHtml)], [["c131c122=viral seedance reels", "0f6a0f1e=fille d&#x27;à côté"], 1, true]);
  check("(l) no types → no tag row", renderToStaticMarkup(h(TypeTags, { types: [] })), "");
  check("(l) Account type ▾: the choices from the loaded profiles, by name; the filter", [M.profileTypeChoices(pt).map((t) => t.name), ptc.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, accountType: T3 })).map((c) => c.card.handle), ptc.filter((c) => profilePasses(c.card, { network: null, country: null, character: null, accountType: null })).length], [["fille d'à côté", "viral seedance reels"], ["lena.moves"], 3]);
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
    /^<div class="tr-cell" data-id="-100:20" draggable="true">/.test(renderToStaticMarkup(h(ReelTileView, { t: tileOf(qRows[0], elena, chars), id: qRows[0].item.id, media: null, square: false, phone: false, open: false, sound: false, library: false, onDragStart: noop }))),
    /draggable/.test(renderToStaticMarkup(h(ReelTileView, { t: tileOf(qRows[0], elena, chars), id: qRows[0].item.id, media: null, square: false, phone: true, open: false, sound: false, library: false, onDragStart: noop }))),
    /draggable/.test(bm),
  ], [true, false, false]);
  const sel = setBarOf(new Set([qRows[0].item.id]), qRows, qRows);
  const bar = strip(renderToStaticMarkup(h(SetBar, { bar: sel, sheetOpen: false, price: null, onSelectAll: noop, onClear: noop, onCopy: noop, extra: h(SB.SetSaveButton, { n: 1, onClick: noop }) })));
  check("(m) the set bar: Save to… after Clear, before Copy ids (the same underlined text button)", /data-clear="true">Clear<\/button><button type="button" class="ln" aria-disabled="false" title="Save this reel into one of your folders — a pointer, nothing is copied" data-set-save="true">Save to…<\/button><button type="button" class="ln"[^>]*data-copy-ids/.test(bar), true);
  check("(m) Save to… disabled with nothing selected", /aria-disabled="true"[^>]*data-set-save="true">Save to…/.test(renderToStaticMarkup(h(SB.SetSaveButton, { n: 0, onClick: noop }))), true);
  const pbar = strip(renderToStaticMarkup(h(PhoneSelBar, { n: 2, ids: "a\nb", price: null, onClear: noop, onCopy: noop, extra: h(SB.PhoneSetSaveButton, { n: 2, onClick: noop }) })));
  check("(m) the phone's bar: Clear · the bookmark (48, aria 'Save to…') · Copy ids · Copy…", [...pbar.matchAll(/<button type="button" class="([^"]+)"[^>]*?(?:aria-label="([^"]+)")?[^>]*>/g)].map((m) => m[1]), ["clr", "clr svd-ib", "clr", "pri"]);
  check("(m) the phone's bookmark is labelled", /class="clr svd-ib" aria-disabled="false" aria-label="Save to…" data-set-save="true"/.test(pbar), true);
  const mv = strip(renderToStaticMarkup(h(SB.SetMoveButtons, { n: 2, onMove: noop, onRemove: noop })));
  check("(m) the Saved tab's set verbs: Move to… · Remove (All saved: 'Remove from Saved')", [mv, />Remove from Saved</.test(renderToStaticMarkup(h(SB.SetMoveButtons, { n: 2, onMove: noop, onRemove: noop, removeLabel: "Remove from Saved" })))], [
    '<button type="button" class="ln" aria-disabled="false" data-set-move="true">Move to…</button><button type="button" class="ln" aria-disabled="false" data-set-remove="true">Remove</button>', true,
  ]);
  check("(m) the phone's Saved bar leaves Copy ids out (noIds)", /data-copy-ids/.test(renderToStaticMarkup(h(PhoneSelBar, { n: 2, ids: "a", price: null, onClear: noop, onCopy: noop, noIds: true }))), false);
  // the picker (the phone sheet renders on the server; the desktop popover is portalled — nothing before the browser)
  const pk = renderToStaticMarkup(h(SP.default, { mode: { kind: "save", ids: ["-100:20"], characterId: null }, anchor: null, phone: true, onClose: noop, onDone: noop }));
  check("(m) the picker (phone): 'Save to' sheet, the search 'Find a folder', New folder…, Save (disabled until a folder is picked), no price", [
    /<section class="hl-sheet tall" aria-label="Save to">/.test(pk), /placeholder="Find a folder"/.test(pk), />New folder…<\/button>/.test(pk), /aria-disabled="true" data-picker-go="true">Save<\/button>/.test(pk), /\$/.test(pk),
  ], [true, true, true, true, false]);
  const pm = renderToStaticMarkup(h(SP.default, { mode: { kind: "move", groups: [{ from: "f1", ids: ["-100:20"] }] }, anchor: null, phone: true, onClose: noop, onDone: noop }));
  check("(m) the picker (move): 'Move to', 'Move here'", [/aria-label="Move to"/.test(pm), />Move here<\/button>/.test(pm)], [true, true]);
  check("(m) the desktop picker renders nothing on the server (portalled in the browser)", renderToStaticMarkup(h(SP.default, { mode: { kind: "save", ids: ["x"], characterId: null }, anchor: null, phone: false, onClose: noop, onDone: noop })), "");
  check("(m) the words", [TR_COPY.savedTip(1), TR_COPY.savedTip(3)], ["Saved", "Saved in 3 folders"]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
