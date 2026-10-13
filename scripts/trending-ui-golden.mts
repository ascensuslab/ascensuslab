// Trending UI golden (slice U6, 2026-10-12 — Hairline README §7, round 7 CHANGES §9 "Our character in Trending" +
// "Data mapping", docs/HAIRLINE_PLAN.md D14; src/components/trending/trendingModel.ts): offline, pure.
//   (a) the resolution rule — own names, the profile's names, no names, an unknown name, two characters → the first,
//       case-insensitive; the stand-in name before agency_names; the profile reel's copy; the For column
//   (b) recreated — our mark (run id), the agency mirror, nothing
//   (c) the tile's strings + its markup (chip, Done, tags, views, region, the phone aria-label, no agency name)
//   (d) the lightbox Status + Info rows (separate fields)
//   (e) the filters, the chips' strings, the meta, the sort
//   (f) the Profiles table: For column, "—", no Follow column, the grid
//   (g) the agency's models / profile_models pass through readItem / readProfile
//                                                                       npm run trending:ui-golden   (exit 0 = N/N OK)
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readItem, readProfile } from "@/lib/trending/shape";
import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";
import {
  agencyIndex,
  anyFilter,
  characterOfProfile,
  characterOfReel,
  chipsOf,
  countShort,
  countsOf,
  filterReels,
  lbItemOf,
  NO_FILTERS,
  ourCharactersOf,
  PROFILE_GRID,
  profileIndex,
  profileRowOf,
  reelRowsOf,
  regionName,
  statusOf,
  tileOf,
  TR_COPY,
  type MarkLite,
  type ReelRow,
  withoutChip,
} from "@/components/trending/trendingModel";
import { ReelTileView } from "@/components/trending/TrendingReels";
import { ProfilesTable } from "@/components/trending/TrendingProfiles";
import { FilterPopoverView } from "@/components/trending/TrendingFilter";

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

// (c) the tile's strings
const t0 = tileOf(rows[0]);
check("(c) tile 0", [t0.platform, t0.done, t0.doneTip, t0.chip, t0.tags, t0.views, t0.region], ["instagram", true, "Recreated in run fde5", { name: "Elena/Valentine", avatar: "https://storage.realstagram.ai/e.jpg", tip: "For Elena/Valentine" }, ["#grwm", "#gymtok"], "4.1M", "FR"]);
check("(c) tile 0 phone aria-label", t0.aria, "profile:instagram:DPx3kQ2jA7b, @lena.moves, Instagram, 4.1M views, Done, for Elena/Valentine");
const t1 = tileOf(rows[1]);
check("(c) tile 1: TikTok, Done without a run, Isabelle, no views", [t1.platform, t1.doneTip, t1.chip?.tip, t1.views, t1.aria], ["tiktok", "Recreated", "For Isabelle", null, "-100:7, @lena.moves, TikTok, Done, for Isabelle"]);
const t3 = tileOf(rows[3]);
check("(c) tile 3: another network has no glyph, no chip, no Done", [t3.platform, t3.chip, t3.done], [null, null, false]);
check("(c) views formatting", [countShort(4_100_000), countShort(986_000), countShort(471_000), countShort(512)], ["4.1M", "986K", "471K", "512"]);
const tileHtml = (r: ReelRow, phone = false) => renderToStaticMarkup(h(ReelTileView, { r, square: false, h: 220, open: false, phone }));
const m0 = tileHtml(rows[0]);
check("(c) markup: the chip, its tooltip, our name", [/class="tr-ch" title="For Elena\/Valentine"/.test(m0), /<span class="nm">Elena\/Valentine<\/span>/.test(m0)], [true, true]);
check("(c) markup: Done with its tooltip", /class="tr-done" title="Recreated in run fde5"[^>]*>.*Done<\/span>/.test(m0), true);
check("(c) markup: the tags clickable (desktop), titled", (m0.match(/class="tg" title="Show only #(grwm|gymtok)"/g) ?? []).length, 2);
check("(c) markup: views + region", [/class="tr-views">.*4\.1M<\/span>/.test(m0), /class="tr-rg">FR<\/span>/.test(m0)], [true, true]);
check("(c) markup: the row flex 9:16 at 220", /flex:0\.5625 1 124px/.test(m0), true);
check("(c) markup: the agency's names never show", [/Valentine"|>Valentine</.test(m0.replace(/Elena\/Valentine/g, "")), /Belle/.test(tileHtml(rows[1]))], [false, false]);
const p0 = tileHtml(rows[0], true);
check("(c) phone markup: a button with the aria-label, the tag line not tappable", [/^<button type="button" class="tr-tile" data-id="[^"]+" aria-label="profile:instagram:DPx3kQ2jA7b, @lena.moves, Instagram, 4.1M views, Done, for Elena\/Valentine">/.test(p0), /<span class="tr-tags">#grwm #gymtok<\/span>/.test(p0)], [true, true]);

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

// (e) the filters
check("(e) regions by name", ["US", "FR", "UK", "DE", "BR"].map(regionName), ["United States", "France", "United Kingdom", "Germany", "Brazil"]);
const f1 = { ...NO_FILTERS, platforms: ["tiktok" as const], regions: ["US"], tags: ["grwm"], recreated: "yes" as const, character: "c-elena" };
check("(e) the chips' strings, in order", chipsOf(f1, chars, { handle: "lena.moves", character: chars[0] }).map((c) => c.label), ["@lena.moves · Elena/Valentine", "TikTok", "United States", "#grwm", "Recreated", "Elena/Valentine"]);
check("(e) chips: Not yet, Unassigned, a profile with no character", chipsOf({ ...NO_FILTERS, recreated: "no", character: "none" }, chars, { handle: "jules.fit", character: null }).map((c) => c.label), ["@jules.fit", "Not yet", "Unassigned"]);
check("(e) a chip's × removes only it", withoutChip(f1, "region:US").regions, []);
const by = (f: Partial<typeof NO_FILTERS>) => filterReels(rows, { ...NO_FILTERS, ...f }).map((r) => r.item.id);
check("(e) platform", by({ platforms: ["tiktok"] }), ["-100:7"]);
check("(e) region", by({ regions: ["UK"] }), ["-100:8"]);
check("(e) tag", by({ tags: ["ootd"] }), ["profile:instagram:DPx3kQ2jA7b"]);
check("(e) recreated: yes / not yet", [by({ recreated: "yes" }).length, by({ recreated: "no" })], [3, ["-100:9"]]);
check("(e) character / unassigned", [by({ character: "c-isa" }), by({ character: "none" })], [["-100:7"], ["-100:9", "-100:8"]]);
check("(e) sort: most viewed (views first, then newest)", by({ sort: "views" })[0], "profile:instagram:DPx3kQ2jA7b");
check("(e) sort: newest", by({ sort: "newest" }).at(-1), "-100:8");
const c = countsOf(rows, Date.parse("2026-10-12T12:00:00Z"));
check("(e) the meta (this week, recreated)", TR_COPY.meta(c.tracked, c.recreated, null), "3 reels tracked this week · 3 recreated");
check("(e) the meta while filtered", TR_COPY.meta(1284, 212, 24), "1,284 reels tracked this week · 212 recreated · 24 shown");
check("(e) the profiles meta (Fable, 2026-10-12: not \"you follow or watch\")", TR_COPY.profilesMeta(46), "46 profiles the agency tracks");
const pop = renderToStaticMarkup(
  h(FilterPopoverView, { filters: NO_FILTERS, onChange: () => {}, regions: ["US", "FR"], tags: ["grwm"], tagName: (s: string) => s, chars, counts: new Map([["c-elena", 8]]), onClose: () => {} }),
);
check("(e) the popover's groups in order", [...pop.matchAll(/<span class="lab">([^<]+)<\/span>/g)].map((m) => m[1]), ["Type", "Platform", "Region", "Tags", "Recreated", "Sort", "Character"]);
check("(e) the popover's words", [/aria-label="Instagram"/.test(pop), /aria-label="TikTok"/.test(pop), />United States</.test(pop), />#grwm</.test(pop), />All<.*>Yes<.*>Not yet</.test(pop), />Most viewed<.*>Newest</.test(pop)], [true, true, true, true, true, true]);
check("(e) the Character rows: Any · each character · Unassigned", [...pop.matchAll(/data-character="([^"]+)"/g)].map((m) => m[1]), ["any", "c-elena", "c-isa", "c-aria", "none"]);
check("(e) the popover holds no agency name", /Valentine"|>Valentine<|Belle|Elsa/.test(pop.replace(/Elena\/Valentine/g, "")), false);

// (f) the Profiles table
const prow = profiles.map((p) => ({ profile: p, row: profileRowOf(p, index, marks) }));
check("(f) For per row", prow.map((r) => r.row.character?.name ?? TR_COPY.dash), ["Elena/Valentine", "Isabelle", "—", "Elena/Valentine"]);
check("(f) row 0's cells", [prow[0].row.at, prow[0].row.platformName, prow[0].row.regionName, prow[0].row.followers, prow[0].row.tracked, prow[0].row.recreated, prow[0].row.sub, prow[0].row.aria], ["@lena.moves", "Instagram", "France", "—", "48", "1", "lena · France", "Show the reels of @lena.moves"]);
const table = renderToStaticMarkup(h(ProfilesTable, { rows: prow, latest: () => [], onPick: () => {} }));
check("(f) the header: no Follow column", [...table.matchAll(/role="columnheader"[^>]*>([^<]*)</g)].map((m) => m[1]), ["Profile", "For", "", "Region", "Followers", "Tracked", "Recreated", "Latest"]);
check("(f) no Follow / Following anywhere", /Follow(ing)?</.test(table), false);
check("(f) the grid: Latest takes the Follow column's width", PROFILE_GRID, "minmax(0,1.4fr) 170px 32px 130px 90px 80px 90px 246px");
check("(f) the For cell: round avatar + our name, else —", [(table.match(/class="cn">([^<]+)</g) ?? []).length, (table.match(/class="no">—</g) ?? []).length], [3, 1]);

// (g) the agency's fields pass through
const ri = readItem({ id: "profile:instagram:X1", type: "reel", network: "instagram", created_at: "2026-10-12T09:00:00Z", models: [], models_done: ["Elsa"], profile_models: ["Elsa", "Valentine"], media: [{ kind: "video", url: "https://a.example/x.mp4" }] });
check("(g) readItem: models / models_done / profile_models", [ri?.models, ri?.models_done, ri?.profile_models], [[], ["Elsa"], ["Elsa", "Valentine"]]);
check("(g) readItem without profile_models: no field", "profile_models" in (readItem({ id: "a1", type: "reel", network: "instagram", created_at: "2026-10-12T09:00:00Z", media: [{ kind: "video", url: "https://a.example/x.mp4" }] }) ?? {}), false);
check("(g) readProfile: models", readProfile({ handle: "profile_x", network: "instagram", models: ["Elsa", "Valentine"] })?.models, ["Elsa", "Valentine"]);
check("(g) readProfile without models: no field", "models" in (readProfile({ handle: "profile_x" }) ?? {}), false);

// (g) the Type switch (Daniel, 2026-10-13: Reels | Carousels, the old app's, back)
{
  const car = { ...rows[0], item: { ...rows[0].item, id: "car-1", type: "carousel" as const, media: [rows[0].item.media[0], rows[0].item.media[0]] } };
  check("(g) NO_FILTERS asks for reels", NO_FILTERS.type, "reel");
  check("(g) reels only by default; Carousels → the carousel alone", [filterReels([...rows, car], NO_FILTERS).every((r) => r.item.type === "reel"), filterReels([...rows, car], { ...NO_FILTERS, type: "carousel" }).map((r) => r.item.id)], [true, ["car-1"]]);
  check("(g) the Carousels chip first; removing it → reels; it counts as a filter", [chipsOf({ ...NO_FILTERS, type: "carousel" }, chars, null).map((c) => `${c.key}=${c.label}`), withoutChip({ ...NO_FILTERS, type: "carousel" }, "type").type, anyFilter({ ...NO_FILTERS, type: "carousel" }, false), anyFilter(NO_FILTERS, false)], [["type=Carousels"], "reel", true, false]);
  check("(g) a carousel in the lightbox: one item per slide (key id#n past the first, the slide in the sub)", [lbItemOf(car).key, lbItemOf(car).sub, lbItemOf(car, (x) => x, 1).key, lbItemOf(car, (x) => x, 1).sub], ["car-1", "On Trending · 1/2", "car-1#1", "On Trending · 2/2"]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
