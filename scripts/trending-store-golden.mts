// Trending store golden (slice T1, 2026-10-14 — opus5-changes/2026-10-14-trending-store/BRIEF.md §8; docs/TRENDING.md
// "Stored (T1)"): offline, pure — no network, no database (an in-memory fake admin), no Trigger.dev (a fake trigger).
//   (a) the item → row mapping (store.itemColumns over shape.readItem; `media: []` kept as a skipped row)
//   (b) the writer's rules (store.planItem): newer-or-equal wins, the copy_status transitions, profile_handle kept
//   (c) the shared key builders with every ugly id (copy.ts sharedItemKey / sharedHighlightKey / sharedAvatarKey)
//   (d) the keyset cursor both ways (stored.encodeCursor / decodeCursor / keysetFilter)
//   (e) the URL choice copy-vs-agency (stored.chooseMedia / itemOut / highlightOut)
//   (f) the webhook's three events (+ unknown, malformed) → the writer calls (webhook.handleWebhook with a fake writer);
//       RT1 (2026-10-31): the ring — a stored trend's item.created and a marked item.deleted ring, nothing else does
//   (g) upsertItems / markDeleted / upsertHighlights against a fake admin; enqueueCopies' chunks + idempotency keys
//   (h) the copier (storeCopy.copyStored): the shared key, files, a media change → new indexes, a failure, a race
//   (j) copies on demand (CP1, 2026-10-17): lazy / the backfill rule / the demand rule, the webhook's trend-only enqueue,
//       the walk's filter (step 6), the daily cap, ⌈n/25⌉ runs, the ask (+ its memo), the library read's ask of the
//       displayed page, copyStoredNow, the writer before phase-bf (the check refuses lazy → pending)
//   SY1 (2026-10-31, the mirror): (f) the webhook's six new events + the item.updated etag skip; (i) the CRM ids read,
//       removals SOFT (removed_at) under the 50 % guard, a removed type listed again comes back, jsonb's key order is not a
//       change. The mirror's own rules: npm run trending:mirror-golden.
//   OS1 (2026-11-01, one storage): (k) the agency's keys 1:1 under trends/ on our host — the poster rule (storeCopy
//       posterForStored: a pass-through video records the agency's own-host poster, no still made), the real copier's
//       pass-through (nothing fetched), the display hosts (mediaHosts), the URL choice, an old trending/… copy re-pointed.
//                                                                    npm run trending:store-golden   (exit 0 = N/N OK)
import { highlightAsItem, readItem } from "@/lib/trending/shape";
import { sharedAvatarKey, sharedCoverKey, sharedHighlightKey, sharedItemKey } from "@/lib/trending/copy";
import {
  COPY_CHUNK,
  copyKey,
  enqueueCopies,
  itemColumns,
  ITEM_STATE_COLS,
  markDeleted,
  mediaUrls,
  mergeStats,
  libraryCurrent, planItem,
  SEEN_RESTAMP_MS,
  SEEN_SPREAD_MS,
  UPDATE_BATCH,
  seenSpreadOf,
  seenWrites,
  planHighlight,
  setStoreDeps,
  upsertHighlights,
  upsertItems,
  type ItemState,
  type StoredFile,
} from "@/lib/trending/store";
import { VISIBLE_FILTER, chooseMedia, feedItemsOut, decodeCursor, encodeCursor, highlightOut, isUnrecoverable, itemOut, keysetFilter, type StoredItemRow } from "@/lib/trending/stored";
import { handleWebhook, type WebhookWriter } from "@/lib/trending/webhook";
import { DUE_FILTER, UNREAD_PAGE, countUnreadLibrary, countUnseenLibrary, queueCopies, walkLibrary } from "@/lib/trending/reconcile";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TrendingHighlight, TrendingItem, TrendingMedia } from "@/lib/trending/types";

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
const section = (s: string) => console.log(`· ${s}`);

const AG = "https://ascensus-storage.adam-mgmt-pro.workers.dev";
const OURS = (process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai").replace(/\/+$/, "");
const NOW = "2026-10-14T05:00:00.000Z";

// the live feed's shapes (docs/TRENDING.md): a Telegram trend, a profile reel, a profile post, a `media: []` item
const rawTrend = {
  id: "-1004285810078:3095",
  type: "reel",
  network: "telegram",
  country: "us",
  status: "todo",
  source: "telegram",
  profile: null,
  author_handle: "lina.moves",
  original_url: "https://www.instagram.com/reel/ABC/",
  caption: "try this",
  notes: ["first note", { by: "adam", text: "second" }],
  tags: ["dance", { slug: "gym", name: "Gym" }],
  models: ["Valentine", "Elsa"],
  models_done: ["Elsa"],
  added_by: "Adam - VA WORK",
  created_at: "2026-10-13T10:00:00.000Z",
  updated_at: "2026-10-13T11:00:00.000Z",
  media: [{ kind: "video", url: `${AG}/t/3095.mp4`, poster_url: `${AG}/t/3095.jpg`, width: null, height: null, bytes: null, duration_seconds: 9.5, content_type: "video/mp4" }],
  unavailable_reason: null,
  extra_field_we_do_not_map: { kept: true },
};
const rawReel = {
  id: "profile:instagram:Dd-ASSQDx3l",
  type: "reel",
  network: "instagram",
  country: "FR",
  status: "todo",
  source: "profile",
  profile: { handle: "ameliaaaa18xo" },
  author_handle: "ameliaaaa18xo",
  original_url: "https://www.instagram.com/reel/Dd-ASSQDx3l/",
  caption: null,
  notes: [],
  tags: [],
  models: [],
  models_done: [],
  added_by: "profile-sync",
  created_at: "2026-10-01T08:00:00.000Z",
  updated_at: "2026-10-02T08:00:00.000Z",
  media: [{ kind: "video", url: `${AG}/p/Dd-ASSQDx3l.mp4`, poster_url: null, duration_seconds: 12, content_type: "video/mp4" }],
  profile_models: ["Belle"],
};
const rawEmpty = { ...rawTrend, id: "-1004285810078:3096", media: [], unavailable_reason: "deleted by the author" };

const trend = readItem(rawTrend)!;
const reel = readItem(rawReel)!;
const empty = readItem(rawEmpty, undefined, { keepEmpty: true })!;

section("(a) the item → row mapping");
{
  check("a: readItem without keepEmpty skips media: []", readItem(rawEmpty), null);
  check("a: keepEmpty keeps it, media []", empty?.media, []);
  check("a: keepEmpty still refuses a bad id", readItem({ ...rawEmpty, id: "" }, undefined, { keepEmpty: true }), null);
  const c = itemColumns(trend, rawTrend);
  check("a: trend columns", {
    id: c.id, type: c.type, network: c.network, country: c.country, source: c.source, status: c.status, profile_handle: c.profile_handle,
    author_handle: c.author_handle, caption: c.caption, notes: c.notes, tags: c.tags, models: c.models, models_done: c.models_done,
    profile_models: c.profile_models, added_by: c.added_by, unavailable_reason: c.unavailable_reason, created: c.agency_created_at, updated: c.agency_updated_at, media_count: c.media_count,
  }, {
    id: "-1004285810078:3095", type: "reel", network: "telegram", country: "US", source: "telegram", status: "todo", profile_handle: null,
    author_handle: "@lina.moves", caption: "try this", notes: ["first note", { by: "adam", text: "second" }], tags: ["dance", "gym"], models: ["Valentine", "Elsa"], models_done: ["Elsa"],
    profile_models: null, added_by: "Adam - VA WORK", unavailable_reason: null, created: "2026-10-13T10:00:00.000Z", updated: "2026-10-13T11:00:00.000Z", media_count: 1,
  });
  check("a: raw kept verbatim (an unmapped field is not lost)", (c.raw as Record<string, unknown>).extra_field_we_do_not_map, { kept: true });
  check("a: media as read (the reader's shape)", c.media[0], { kind: "video", url: `${AG}/t/3095.mp4`, poster_url: `${AG}/t/3095.jpg`, width: 0, height: 0, duration_seconds: 9.5, bytes: null, content_type: "video/mp4" });
  const r = itemColumns(reel, rawReel, { source: "profile", handle: "ameliaaaa18xo" });
  check("a: profile reel → its library + profile_models", [r.source, r.profile_handle, r.profile_models], ["profile", "ameliaaaa18xo", ["Belle"]]);
  const noSource = readItem({ ...rawReel, source: undefined, profile: undefined })!;
  check("a: no source + read from a library → the context's", [itemColumns(noSource, {}, { source: "profile", handle: "h1" }).source, itemColumns(noSource, {}, { source: "profile", handle: "h1" }).profile_handle], ["profile", "h1"]);
  check("a: no source, no context → a trend", itemColumns(noSource, {}).source, "telegram");
  check("a: empty → media_count 0 + the reason", [itemColumns(empty, rawEmpty).media_count, itemColumns(empty, rawEmpty).unavailable_reason], [0, "deleted by the author"]);
}

section("(b) the writer's rules");
const stateOf = (item: TrendingItem, raw: unknown, over: Partial<ItemState> = {}): ItemState => {
  const c = itemColumns(item, raw);
  return {
    id: c.id, agency_updated_at: c.agency_updated_at, media: c.media, copy_status: "done", copy_attempts: 0, profile_handle: c.profile_handle, source: c.source,
    status: c.status, models: c.models, models_done: c.models_done, tags: c.tags, caption: c.caption, unavailable_reason: c.unavailable_reason, profile_models: c.profile_models, deleted_at: null, ...over,
  };
};
{
  const ins = planItem(null, trend, rawTrend, {}, NOW);
  check("b: new → insert pending", [ins.kind, ins.kind === "insert" && ins.row.copy_status, ins.kind === "insert" && ins.row.first_seen_at], ["insert", "pending", NOW]);
  const insE = planItem(null, empty, rawEmpty, {}, NOW);
  check("b: new with media [] → skipped", insE.kind === "insert" && insE.row.copy_status, "skipped");
  const insU = planItem(null, trend, { ...rawTrend, unavailable_reason: "private" }, {}, NOW);
  check("b: new with an unavailable_reason → skipped", insU.kind === "insert" && insU.row.copy_status, "skipped");

  const prev = stateOf(trend, rawTrend);
  const older = readItem({ ...rawTrend, updated_at: "2026-10-13T09:00:00.000Z", status: "done" })!;
  check("b: an OLDER version (a late webhook) → seen only", planItem(prev, older, rawTrend, {}, NOW), { kind: "seen", older: true });
  check("b: the same version, nothing changed → seen", planItem(prev, trend, rawTrend, {}, NOW), { kind: "seen", older: false });
  // TO1: a LIBRARY read with a different etag is the CRM's current version, whatever the dates (the CRM's updated_at of a
  // library item is its posting date; rows stored at mirroring time looked newer forever and kept no stats)
  {
    const rawOlder = { ...rawTrend, updated_at: "2026-10-13T09:00:00.000Z", etag: "e-new" };
    const olderLib = readItem(rawOlder)!;
    const lib = { source: "profile" as const, handle: "harleyystein" };
    const prevOwned = { ...prev, etag: null, profile_handle: "galgool_" };
    const p0 = planItem(prevOwned, olderLib, rawOlder, lib, NOW);
    check("b: TO1 a library read, a new etag, older date → update (the CRM's current version)", p0.kind, "update");
    check("b: TO1 …the owner kept (a collab reel never flips to the other library)", p0.kind === "update" && p0.row.profile_handle, "galgool_");
    check("b: TO1 the same etag → the date order as before", planItem({ ...prevOwned, etag: "e-new" }, olderLib, rawOlder, lib, NOW).kind, "seen");
    check("b: TO1 a webhook (no library ctx) keeps the date order", planItem(prevOwned, olderLib, rawOlder, {}, NOW), { kind: "seen", older: true });
    check("b: TO1 libraryCurrent", [libraryCurrent(prevOwned, rawOlder, lib), libraryCurrent(prevOwned, rawOlder, {}), libraryCurrent({ etag: undefined }, rawOlder, lib)], [true, false, false]);
  }
  const sameStampChanged = readItem({ ...rawTrend, models_done: ["Elsa", "Valentine"] })!;
  const p1 = planItem(prev, sameStampChanged, rawTrend, {}, NOW);
  check("b: equal stamp + a change → update (newer-OR-EQUAL wins)", [p1.kind, p1.kind === "update" && p1.row.models_done], ["update", ["Elsa", "Valentine"]]);
  const newerSame = readItem({ ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", status: "done" })!;
  const p2 = planItem(prev, newerSame, rawTrend, {}, NOW);
  check("b: newer, same media → copy stays done", [p2.kind, p2.kind === "update" && p2.row.copy_status, p2.kind === "update" && "copy_attempts" in p2.row], ["update", "done", false]);
  const p2f = planItem({ ...prev, copy_status: "failed", copy_attempts: 2 }, newerSame, rawTrend, {}, NOW);
  check("b: newer, same media, failed → stays failed (attempts kept)", [p2f.kind === "update" && p2f.row.copy_status, p2f.kind === "update" && "copy_attempts" in p2f.row], ["failed", false]);
  const newerMedia = readItem({ ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", media: [{ ...rawTrend.media[0], url: `${AG}/t/3095-v2.mp4` }] })!;
  const p3 = planItem({ ...prev, copy_status: "failed", copy_attempts: 3 }, newerMedia, rawTrend, {}, NOW);
  check("b: newer, media changed → pending, attempts 0, error cleared", [p3.kind, p3.kind === "update" && p3.row.copy_status, p3.kind === "update" && p3.row.copy_attempts, p3.kind === "update" && p3.row.copy_error, p3.kind === "update" && p3.mediaChanged], ["update", "pending", 0, null, true]);
  const newerEmpty = readItem({ ...rawEmpty, id: rawTrend.id, updated_at: "2026-10-13T12:00:00.000Z" }, undefined, { keepEmpty: true })!;
  const p4 = planItem(prev, newerEmpty, { ...rawEmpty, id: rawTrend.id }, {}, NOW);
  // KP1 (Adam, 2026-12-05): deleted / private on its network → the media we hold stay (media, media_count, raw.media),
  // the copy stands as it was; the reason is recorded
  check("b/KP1: newer with media [] → the held media KEPT (media_count, raw.media), copy as it was, files untouched, reason recorded", [
    p4.kind, p4.kind === "update" && p4.row.media_count, p4.kind === "update" && mediaUrls(p4.row.media), p4.kind === "update" && mediaUrls((p4.row.raw as { media: TrendingMedia[] }).media),
    p4.kind === "update" && p4.row.copy_status, p4.kind === "update" && "files" in p4.row, p4.kind === "update" && p4.row.unavailable_reason, p4.kind === "update" && p4.row.deleted_at,
  ], ["update", 1, mediaUrls(trend.media), mediaUrls(trend.media), "done", false, "deleted by the author", null]);
  check("b/KP1: …and the reader still answers it with its media (stored.ts itemOut reads raw)", p4.kind === "update" && readItem(p4.row.raw, undefined, { keepEmpty: true })?.media.length, 1);
  const p4b = planItem(prev, newerSame, "not an object", {}, NOW);
  check("b/KP1: a raw that is not an object never replaces the stored raw (no `raw` in the patch)", [p4b.kind, p4b.kind === "update" && "raw" in p4b.row], ["update", false]);
  const p5 = planItem({ ...prev, copy_status: "skipped", media: trend.media }, newerSame, rawTrend, {}, NOW);
  check("b: a skipped row whose files are back → pending", p5.kind === "update" && p5.row.copy_status, "pending");
  const p6 = planItem({ ...prev, deleted_at: "2026-10-12T00:00:00.000Z" }, newerSame, rawTrend, {}, NOW);
  check("b: a write clears deleted_at", p6.kind === "update" && p6.row.deleted_at, null);

  // the source flip (docs/TRENDING.md "The source rule"): a profile reel re-posted on Telegram
  const libPrev = stateOf(reel, rawReel);
  const flipped = readItem({ ...rawReel, source: "telegram", profile: null, added_by: "Adam - VA WORK", caption: "do not reproduce", updated_at: "2026-10-03T09:00:00.000Z" })!;
  const p7 = planItem(libPrev, flipped, rawReel, { source: "telegram" }, NOW);
  check("b: the flip → a trend, profile_handle KEPT", [p7.kind, p7.kind === "update" && p7.row.source, p7.kind === "update" && p7.row.profile_handle], ["update", "telegram", "ameliaaaa18xo"]);
  const trendFirst = stateOf(flipped, rawReel, { profile_handle: null });
  const p8 = planItem(trendFirst, reel, rawReel, { source: "profile", handle: "ameliaaaa18xo" }, NOW);
  check("b: the library's older copy after the trend → seen, but it learns the handle", p8, { kind: "seen", older: true, profile_handle: "ameliaaaa18xo" });
}

section("(c) the shared keys");
{
  check("c: a Telegram id", sharedItemKey("telegram", "-1004285810078:3095", 0, "mp4"), "trending/telegram/-1004285810078_3095/0.mp4");
  check("c: a profile id", sharedItemKey("instagram", "profile:instagram:Dd-ASSQDx3l", 2, "jpg"), "trending/instagram/profile_instagram_Dd-ASSQDx3l/2.jpg");
  check("c: a media change → new indexes", sharedItemKey("instagram", "profile:instagram:Dd-ASSQDx3l", 3, "mp4"), "trending/instagram/profile_instagram_Dd-ASSQDx3l/3.mp4");
  check("c: no dot / slash survives", sharedItemKey("../x", "a/../b c", 0, "mp4"), "trending/___x/a____b_c/0.mp4");
  const h: TrendingHighlight = { id: "highlight:instagram:17", title: "Highlights", cover_url: null, original_url: "", scraped_at: "2026-10-03T05:53:23.732Z", scraped_by: "bot", media: [{ kind: "video", url: `${AG}/h/1.mp4`, poster_url: null, duration_seconds: 5, taken_at: null, content_type: "video/mp4" }] };
  const hid = highlightAsItem({ handle: "coral.sharon", network: "instagram", country: "" }, h).id;
  check("c: a highlight (its id carries scraped_at)", sharedHighlightKey("coral.sharon", hid, 0, "mp4"), "trending/highlights/coral_sharon/highlight_instagram_17_20261003055323732/0.mp4");
  check("c: a highlight's cover", sharedCoverKey("coral.sharon", hid, "jpg"), "trending/highlights/coral_sharon/highlight_instagram_17_20261003055323732/cover.jpg");
  const av = sharedAvatarKey("instagram", "lina.moves", `${AG}/a/lina.jpg`, "jpg");
  check("c: an avatar (keyed by its source)", /^trending\/profiles\/instagram\/lina_moves\/avatar-[0-9a-f]{10}\.jpg$/.test(av), true);
  check("c: a new avatar → a new key", av === sharedAvatarKey("instagram", "lina.moves", `${AG}/a/lina-2.jpg`, "jpg"), false);
}

section("(d) the keyset cursor");
{
  const k = { at: "2026-10-13T10:00:00.123456+00:00", id: "-1004285810078:3095" };
  const c = encodeCursor(k);
  check("d: printable, no spaces (readQuery's CURSOR_RE)", /^[\x21-\x7e]{1,512}$/.test(c), true);
  check("d: both ways", decodeCursor(c), k);
  check("d: a profile id both ways", decodeCursor(encodeCursor({ at: k.at, id: "profile:instagram:Dd-ASSQDx3l" })), { at: k.at, id: "profile:instagram:Dd-ASSQDx3l" });
  check("d: the agency's cursor (not ours) → the first page", decodeCursor("eyJpZCI6MTIzfQ"), null);
  check("d: garbage after the prefix → null", decodeCursor("k1.!!!"), null);
  // OP4 (audit C2): the list's count rides in the cursor (counted on the first page only)
  check("d: the total both ways; a bad total is dropped (the next page counts again)", [
    decodeCursor(encodeCursor({ ...k, total: 1234 })), decodeCursor(encodeCursor({ ...k, total: 0 }))?.total,
    decodeCursor("k1." + Buffer.from(JSON.stringify([k.at, k.id, -1])).toString("base64url")), decodeCursor("k1." + Buffer.from(JSON.stringify([k.at, k.id, "9"])).toString("base64url")),
  ], [{ ...k, total: 1234 }, 0, k, k]);
  check("d: a bad id inside → null", decodeCursor(`k1.${Buffer.from(JSON.stringify([k.at, 'x"),id.gt.(0'])).toString("base64url")}`), null);
  check("d: the filter", keysetFilter(k), 'agency_created_at.lt."2026-10-13T10:00:00.123456+00:00",and(agency_created_at.eq."2026-10-13T10:00:00.123456+00:00",id.gt."-1004285810078:3095")');
}

section("(e) the URL choice");
{
  const file = (k: number, src: string, over: Partial<StoredFile> = {}): StoredFile => ({ n: k, key: `trending/telegram/x/${k}.mp4`, url: `${OURS}/trending/telegram/x/${k}.mp4`, poster_url: `${OURS}/trending/telegram/x/${k}.mp4.poster.jpg`, bytes: 1234, content_type: "video/mp4", src, ...over });
  const m = trend.media;
  check("e: no files → the agency's", chooseMedia(m, null)[0].url, `${AG}/t/3095.mp4`);
  check("e: a copy of this URL → ours + our poster + bytes", (({ url, poster_url, bytes }) => ({ url, poster_url, bytes }))(chooseMedia(m, [file(0, m[0].url)])[0]), { url: `${OURS}/trending/telegram/x/0.mp4`, poster_url: `${OURS}/trending/telegram/x/0.mp4.poster.jpg`, bytes: 1234 });
  check("e: a copy of an OLDER URL → the agency's (re-copy pending)", chooseMedia(m, [file(0, `${AG}/t/old.mp4`)])[0].url, `${AG}/t/3095.mp4`);
  check("e: our copy without a poster → the agency's poster", chooseMedia(m, [file(0, m[0].url, { poster_url: null })])[0].poster_url, `${AG}/t/3095.jpg`);
  const carousel = readItem({ ...rawTrend, type: "carousel", media: [rawTrend.media[0], { kind: "image", url: `${AG}/t/2.jpg`, content_type: "image/jpeg" }] })!;
  const mixed = chooseMedia(carousel.media, [file(0, carousel.media[0].url)]);
  check("e: a carousel half copied → ours, then the agency's", mixed.map((x) => x.url), [`${OURS}/trending/telegram/x/0.mp4`, `${AG}/t/2.jpg`]);
  const row: StoredItemRow = { id: trend.id, raw: rawTrend, media: trend.media, files: [file(0, trend.media[0].url)], status: "done", models_done: ["Elsa", "Valentine"], source: "telegram", profile_handle: null, profile_models: null, agency_created_at: trend.created_at };
  const out = itemOut(row)!;
  check("e: itemOut — the reader's item, the columns' status / done-by, our URL", [out.id, out.status, out.models_done, out.media[0].url, out.source, out.author_handle, out.model], [trend.id, "done", ["Elsa", "Valentine"], `${OURS}/trending/telegram/x/0.mp4`, "telegram", "@lina.moves", { id: "Valentine", name: "Valentine" }]);
  const flippedRow: StoredItemRow = { id: reel.id, raw: { ...rawReel, source: "telegram", profile: null }, media: reel.media, files: null, status: "todo", models_done: [], source: "telegram", profile_handle: "ameliaaaa18xo", profile_models: ["Belle"], agency_created_at: reel.created_at };
  const lib = itemOut(flippedRow, { library: { handle: "ameliaaaa18xo", models: ["Belle", "Aria"] } })!;
  check("e: from a library → answered as the library (source profile, the profile, its models now)", [lib.source, lib.profile, lib.profile_models], ["profile", { handle: "ameliaaaa18xo" }, ["Belle", "Aria"]]);
  check("e: from the Trending tab → the trend", [itemOut(flippedRow)!.source, itemOut(flippedRow)!.profile ?? null], ["telegram", null]);
  check("e: an unreadable raw → null", itemOut({ ...row, raw: { id: "" } }), null);
  const h: TrendingHighlight = { id: "highlight:instagram:17", title: "x", cover_url: `${AG}/h/c.jpg`, original_url: "", scraped_at: "2026-10-03T05:53:23.732Z", scraped_by: "", media: [{ kind: "image", url: `${AG}/h/1.jpg`, poster_url: null, duration_seconds: null, taken_at: null, content_type: "image/jpeg" }] };
  const ho = highlightOut(h, { files: [file(0, `${AG}/h/1.jpg`, { url: `${OURS}/trending/highlights/a/b/0.jpg`, poster_url: null })], cover_key: "trending/highlights/a/b/cover.jpg", cover_url: `${AG}/h/c.jpg` });
  check("e: a highlight → our stories + our cover", [ho.media[0].url, ho.cover_url], [`${OURS}/trending/highlights/a/b/0.jpg`, `${OURS}/trending/highlights/a/b/cover.jpg`]);
  check("e: a highlight whose cover moved → the agency's cover", highlightOut(h, { files: null, cover_key: "k", cover_url: `${AG}/h/old.jpg` }).cover_url, `${AG}/h/c.jpg`);
}

section("(f) the webhook → the writer");
{
  const calls: string[] = [];
  const logs: string[] = [];
  type FakeOpts = { throws?: boolean; action?: "new" | "changed" | "unchanged"; marked?: boolean; enqueueThrows?: boolean; ringThrows?: boolean; etag?: string | null; etagThrows?: boolean };
  const fake = (pending: boolean, opts: FakeOpts = {}): WebhookWriter => ({
    async upsertItem(item) {
      if (opts.throws) throw new Error("db down");
      calls.push(`upsertItem ${item.id} media ${item.media.length}`);
      return { action: opts.action ?? "new", pending };
    },
    async markDeleted(id) {
      calls.push(`markDeleted ${id}`);
      return opts.marked ?? true;
    },
    async upsertProfile(raw) {
      calls.push(`upsertProfile ${(raw as { handle: string }).handle}`);
      return { created: true, profile: { handle: "x", name: "", avatar_url: null, network: "instagram", country: "", reel_count: 0, post_count: 0, last_check_at: null, status: "ready", expected_count: null } };
    },
    async enqueueCopies(ids) {
      if (opts.enqueueThrows) throw new Error("trigger down");
      calls.push(`enqueueCopies ${ids.join(",")}`);
      return 1;
    },
    async ring(event) {
      if (opts.ringThrows) throw new Error("realtime down");
      calls.push(`ring ${event}`);
    },
    log: (line) => void logs.push(line),
    // SY1
    async storedEtag(id) {
      if (opts.etagThrows) throw new Error("db down");
      calls.push(`storedEtag ${id}`);
      return opts.etag ?? null;
    },
    async removeProfile(p) {
      if (opts.throws) throw new Error("db down");
      calls.push(`removeProfile ${p.network}:${p.handle}`);
      return { profiles: 1, items: 12, highlights: 2 };
    },
    async upsertAccountType(raw) {
      calls.push(`upsertAccountType ${(raw as { id: string }).id}`);
      return { created: true };
    },
    async removeAccountType(id) {
      calls.push(`removeAccountType ${id}`);
      return true;
    },
    async upsertModelBrief(raw) {
      calls.push(`upsertModelBrief ${(raw as { id: string }).id}`);
      return { created: true };
    },
    async deleteModelBrief(id) {
      calls.push(`deleteModelBrief ${id}`);
      return true;
    },
  });
  const run = async (body: unknown, w: WebhookWriter) => {
    calls.length = 0;
    logs.length = 0;
    const a = await handleWebhook(body, w);
    return { status: a.status, body: a.body, calls: [...calls] };
  };
  check("f: item.created → upsert + enqueue + ring item.created (RT1)", await run({ event: "item.created", item: rawTrend }, fake(true)), { status: 200, body: { ok: true }, calls: [`upsertItem ${rawTrend.id} media 1`, `enqueueCopies ${rawTrend.id}`, "ring item.created"] });
  check("f: item.updated, copy not pending → no enqueue (a known row changed — RT1: no ring)", await run({ event: "item.updated", item: rawTrend }, fake(false, { action: "changed" })), { status: 200, body: { ok: true }, calls: [`upsertItem ${rawTrend.id} media 1`] });
  check("f: item.updated with media [] → stored (skipped row)", (await run({ event: "item.updated", item: rawEmpty }, fake(false))).calls, [`upsertItem ${rawEmpty.id} media 0`]);
  check("f: item.deleted → markDeleted + ring item.deleted (RT1)", await run({ event: "item.deleted", item: { id: rawTrend.id } }, fake(false)), { status: 200, body: { ok: true }, calls: [`markDeleted ${rawTrend.id}`, "ring item.deleted"] });
  check("f: profile.updated → upsertProfile", await run({ event: "profile.updated", profile: { handle: "lina.moves", network: "instagram", models: ["Aria"] } }, fake(false)), { status: 200, body: { ok: true }, calls: ["upsertProfile lina.moves"] });
  check("f: an unknown event → 200 ignored, no write", await run({ event: "item.liked", item: rawTrend }, fake(true)), { status: 200, body: { ok: true, ignored: true }, calls: [] });
  check("f: no event → 400", (await run({ item: rawTrend }, fake(true))).status, 400);
  check("f: no item.id → 400", (await run({ event: "item.created", item: {} }, fake(true))).status, 400);
  check("f: no profile.handle → 400", (await run({ event: "profile.updated", profile: {} }, fake(true))).status, 400);
  check("f: not JSON → 400", (await run(null, fake(true))).status, 400);
  check("f: an unreadable item → 200, nothing written", await run({ event: "item.created", item: { id: "x:1", type: "story" } }, fake(true)), { status: 200, body: { ok: true }, calls: [] });
  check("f: the write throws → still 200 (no retry from the agency)", (await run({ event: "item.created", item: rawTrend }, fake(true, { throws: true }))).status, 200);

  // RT1 (2026-10-31): when the webhook rings the open Trending pages
  check("f/RT1: item.created of a library item (source profile) → stored, never queued, NO ring", await run({ event: "item.created", item: rawReel }, fake(true)), { status: 200, body: { ok: true }, calls: [`upsertItem ${rawReel.id} media 1`] });
  check("f/RT1: item.updated of a known trend → NO ring (≈ 36 000 a day — the 3-min poll covers them)", (await run({ event: "item.updated", item: rawTrend }, fake(true, { action: "changed" }))).calls, [`upsertItem ${rawTrend.id} media 1`, `enqueueCopies ${rawTrend.id}`]);
  check("f/RT1: item.updated that stores a NEW trend row → rings (a trend first seen through an update; Fable at review)", (await run({ event: "item.updated", item: rawTrend }, fake(false, { action: "new" }))).calls, [`upsertItem ${rawTrend.id} media 1`, "ring item.created"]);
  check("f/RT1: item.updated that CHANGED a known trend row → NO ring", (await run({ event: "item.updated", item: rawTrend }, fake(false, { action: "changed" }))).calls, [`upsertItem ${rawTrend.id} media 1`]);
  check("f/RT1: item.created of a trend whose row was unchanged (already stored) → NO ring", (await run({ event: "item.created", item: rawTrend }, fake(false, { action: "unchanged" }))).calls, [`upsertItem ${rawTrend.id} media 1`]);
  check("f/RT1: item.created of a trend whose row changed (a library row re-posted as a trend) → ring", (await run({ event: "item.created", item: rawTrend }, fake(false, { action: "changed" }))).calls, [`upsertItem ${rawTrend.id} media 1`, "ring item.created"]);
  check("f/RT1: item.created with media [] (a skipped row — never listed) → stored, NO ring", (await run({ event: "item.created", item: rawEmpty }, fake(false))).calls, [`upsertItem ${rawEmpty.id} media 0`]);
  check("f/RT1: item.deleted that marked nothing (unknown / already deleted) → NO ring", (await run({ event: "item.deleted", item: { id: "nope:1" } }, fake(false, { marked: false }))).calls, ["markDeleted nope:1"]);
  const thrown = await run({ event: "item.created", item: rawTrend }, fake(true, { throws: true }));
  check("f/RT1: the write throws → NO ring, still 200", [thrown.status, thrown.calls], [200, []]);
  const noQueue = await run({ event: "item.created", item: rawTrend }, fake(true, { enqueueThrows: true }));
  check("f/RT1: the row written, the queue throws → still rings (the write landed), 200", [noQueue.status, noQueue.calls], [200, [`upsertItem ${rawTrend.id} media 1`, "ring item.created"]]);
  const badRing = await run({ event: "item.created", item: rawTrend }, fake(true, { ringThrows: true }));
  check("f/RT1: a ring that throws → still 200 {ok}, the row stays written, one log line", [badRing.status, badRing.body, badRing.calls, logs.filter((l) => l.startsWith("trending live:"))], [200, { ok: true }, [`upsertItem ${rawTrend.id} media 1`, `enqueueCopies ${rawTrend.id}`], ["trending live: ring failed (realtime down)"]]);
  check("f/RT1: profile.updated → NO ring", (await run({ event: "profile.updated", profile: { handle: "lina.moves", network: "instagram", models: [] } }, fake(false))).calls, ["upsertProfile lina.moves"]);
  check("f/RT1: an unknown event / a malformed body → NO ring", [(await run({ event: "item.liked", item: rawTrend }, fake(true))).calls, (await run({ item: rawTrend }, fake(true))).calls], [[], []]);

  // SY1 (2026-10-31): the etag skip, the mirror contract's events
  const withEtag = { ...rawTrend, etag: "e-2" };
  const skipped = await run({ event: "item.updated", item: withEtag }, fake(true, { etag: "e-2", action: "new" }));
  check("f/SY1: item.updated whose etag equals the stored one → NOTHING written, queued or rung; 200; one log line 'unchanged (etag)'", [skipped.status, skipped.body, skipped.calls, logs], [200, { ok: true }, [`storedEtag ${rawTrend.id}`], [`trending webhook: item.updated ${rawTrend.id} unchanged (etag)`]]);
  check("f/SY1: item.updated with another etag → written as before", (await run({ event: "item.updated", item: withEtag }, fake(true, { etag: "e-1", action: "changed" }))).calls, [`storedEtag ${rawTrend.id}`, `upsertItem ${rawTrend.id} media 1`, `enqueueCopies ${rawTrend.id}`]);
  check("f/SY1: item.updated, none stored yet → written", (await run({ event: "item.updated", item: withEtag }, fake(false, { etag: null, action: "changed" }))).calls, [`storedEtag ${rawTrend.id}`, `upsertItem ${rawTrend.id} media 1`]);
  check("f/SY1: item.updated with no etag → no read, written as before", (await run({ event: "item.updated", item: rawTrend }, fake(false, { etag: "e-2", action: "changed" }))).calls, [`upsertItem ${rawTrend.id} media 1`]);
  check("f/SY1: item.created with the stored etag → written as before (the skip is item.updated's)", (await run({ event: "item.created", item: withEtag }, fake(false, { etag: "e-2", action: "unchanged" }))).calls, [`upsertItem ${rawTrend.id} media 1`]);
  check("f/SY1: the stored etag unread (db down) → written as usual", (await run({ event: "item.updated", item: withEtag }, fake(false, { etagThrows: true, action: "changed" }))).calls, [`upsertItem ${rawTrend.id} media 1`]);
  const pd = await run({ event: "profile.deleted", profile: { id: "instagram:lina.moves", handle: "lina.moves", network: "instagram" } }, fake(false));
  check("f/SY1: profile.deleted → removeProfile (the cascade is the writer's), 200, one log line, no ring", [pd.status, pd.body, pd.calls, logs], [200, { ok: true }, ["removeProfile instagram:lina.moves"], ["trending webhook: profile.deleted instagram:lina.moves"]]);
  check("f/SY1: profile.deleted with the id only → its network + handle", (await run({ event: "profile.deleted", profile: { id: "tiktok:moto.mia" } }, fake(false))).calls, ["removeProfile tiktok:moto.mia"]);
  check("f/SY1: profile.deleted with no handle, no id → 400", (await run({ event: "profile.deleted", profile: {} }, fake(false))).status, 400);
  const pdFail = await run({ event: "profile.deleted", profile: { handle: "x", network: "instagram" } }, fake(false, { throws: true }));
  check("f/SY1: profile.deleted whose write throws → still 200, logged", [pdFail.status, logs.some((l) => l.includes("not stored (db down)"))], [200, true]);
  check("f/SY1: account_type.updated → upsertAccountType", (await run({ event: "account_type.updated", account_type: { id: "crm:DE:ce794d1a-cad", name: "viral reels" } }, fake(false))).calls, ["upsertAccountType crm:DE:ce794d1a-cad"]);
  check("f/SY1: account_type.deleted → removeAccountType", (await run({ event: "account_type.deleted", account_type: { id: "c131c122-3267-450e-8d13-91f4542378a6" } }, fake(false))).calls, ["removeAccountType c131c122-3267-450e-8d13-91f4542378a6"]);
  check("f/SY1: account_type.* with no id → 400", [(await run({ event: "account_type.updated", account_type: {} }, fake(false))).status, (await run({ event: "account_type.deleted" }, fake(false))).status], [400, 400]);
  check("f/SY1: model_brief.updated → upsertModelBrief", (await run({ event: "model_brief.updated", model_brief: { id: "FR:valentine", country: "FR", model: "Valentine", etag: "b1" } }, fake(false))).calls, ["upsertModelBrief FR:valentine"]);
  check("f/SY1: model_brief.deleted → deleteModelBrief", (await run({ event: "model_brief.deleted", model_brief: { id: "US:ember (no face)" } }, fake(false))).calls, ["deleteModelBrief US:ember (no face)"]);
  check("f/SY1: model_brief.* with no id → 400", (await run({ event: "model_brief.updated", model_brief: { country: "FR" } }, fake(false))).status, 400);
  check("f/SY1: an unknown event is still ignored", (await run({ event: "model.renamed", model: { id: "x" } }, fake(false))).body, { ok: true, ignored: true });
}

section("(g) the writes against a fake admin; the queue");
// a tiny in-memory PostgREST: select / insert / upsert / update with eq · neq · in · is · lte · lt · gt filters
type Row = Record<string, unknown>;
function fakeAdmin(tables: Record<string, Row[]>, pk: Record<string, string[]>, opts: { refuseLazy?: boolean; maxRows?: number } = {}) {
  const ops: string[] = [];
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    const fdesc: string[] = [];
    let op: "select" | "insert" | "upsert" | "update" = "select";
    let payload: Row | Row[] | null = null;
    let ignoreDup = false;
    let returning = false;
    let counting = false;
    let window: [number, number] | null = null;
    // VL1: the JSON-path aliases a select names ("stats:raw->stats") — added to each answered row (the rest whole)
    let aliases: [string, string][] = [];
    const rows = () => (tables[table] ??= []);
    const keyOf = (r: Row) => (pk[table] ?? ["id"]).map((k) => String(r[k])).join("|");
    const b = {
      select(cols?: string, o?: { count?: string; head?: boolean }) {
        aliases = [...(cols ?? "").matchAll(/(\w+):raw->(\w+)/g)].map((m) => [m[1], m[2]]);
        returning = true;
        if (o?.count) counting = true;
        return b;
      },
      // CP1: the walk's due filter; TR2: the gallery's visible filter
      or(f: string) {
        if (f === DUE_FILTER) {
          filters.push((r) => r.copy_status === "pending" || (r.copy_status === "failed" && Number(r.copy_attempts) < 3));
          fdesc.push("due");
          return b;
        }
        if (f === VISIBLE_FILTER) {
          filters.push((r) => !isUnrecoverable({ copy_status: r.copy_status as string | null, copy_attempts: r.copy_attempts as number | null, files: r.files as unknown[] | null }));
          fdesc.push("visible");
          return b;
        }
        throw new Error(`fake admin: or(${f}) not supported`);
      },
      not(c: string, o: string, v: null) {
        if (o !== "is" || v !== null) throw new Error("fake admin: not() is `is null` only");
        filters.push((r) => r[c] != null);
        return b;
      },
      range(a: number, z: number) {
        window = [a, z];
        return b;
      },
      insert(p: Row | Row[]) {
        op = "insert";
        payload = p;
        return b;
      },
      upsert(p: Row | Row[], o?: { ignoreDuplicates?: boolean }) {
        op = "upsert";
        payload = p;
        ignoreDup = !!o?.ignoreDuplicates;
        return b;
      },
      update(p: Row) {
        op = "update";
        payload = p;
        return b;
      },
      eq(c: string, v: unknown) {
        filters.push((r) => r[c] === v);
        fdesc.push(`${c}=${v}`);
        return b;
      },
      neq(c: string, v: unknown) {
        filters.push((r) => r[c] !== v);
        return b;
      },
      in(c: string, v: unknown[]) {
        filters.push((r) => v.includes(r[c]));
        fdesc.push(`${c} in ${v.length}`);
        return b;
      },
      is(c: string, v: null) {
        filters.push((r) => (r[c] ?? null) === v);
        fdesc.push(`${c} is null`);
        return b;
      },
      lte(c: string, v: string) {
        filters.push((r) => Date.parse(String(r[c])) <= Date.parse(v));
        fdesc.push(`${c}<=${v}`);
        return b;
      },
      lt(c: string, v: string) {
        filters.push((r) => Date.parse(String(r[c])) < Date.parse(v));
        return b;
      },
      gt(c: string, v: number) {
        filters.push((r) => Number(r[c]) > v);
        return b;
      },
      order() {
        return b;
      },
      limit() {
        return b;
      },
      then(resolve: (v: { data: unknown; error: null }) => void) {
        const match = rows().filter((r) => filters.every((f) => f(r)));
        if (op === "select" && counting) return resolve({ data: null, count: match.length, error: null } as never);
        if (op === "select") {
          if (opts.maxRows) ops.push(`select ${table}${window ? ` ${window[0]}-${window[1]}` : ""}`); // only the paging pins count the reads
          const w = window ? match.slice(window[0], window[1] + 1) : match;
          const out = (r: Row): Row => (aliases.length ? { ...r, ...Object.fromEntries(aliases.map(([a, k]) => [a, (r.raw as Row | null)?.[k] ?? null])) } : { ...r });
          return resolve({ data: (opts.maxRows ? w.slice(0, opts.maxRows) : w).map(out), error: null });
        }
        const carries = (Array.isArray(payload) ? payload : [payload as Row]).some((p) => p?.copy_status === "lazy");
        if (opts.refuseLazy && table === "trending_items" && carries) {
          ops.push(`refused ${op} (lazy)`);
          return resolve({ data: null, error: { code: "23514", message: 'new row for relation "trending_items" violates check constraint "trending_items_copy_status_check"' } } as never);
        }
        if (op === "update") {
          for (const r of match) Object.assign(r, payload);
          ops.push(`update ${table} {${Object.keys(payload as Row).sort().join(",")}} where ${fdesc.join(" & ")} → ${match.length}`);
          return resolve({ data: returning ? match.map((r) => ({ id: r.id })) : null, error: null });
        }
        const list = Array.isArray(payload) ? payload : [payload as Row];
        for (const p of list) {
          const had = rows().find((r) => keyOf(r) === keyOf(p));
          if (had && (ignoreDup || op === "insert")) continue;
          if (had) Object.assign(had, p);
          else rows().push({ ...p });
        }
        ops.push(`${op} ${table} ${list.length}${ignoreDup ? " (ignore duplicates)" : ""}`);
        return resolve({ data: null, error: null });
      },
    };
    return b;
  };
  return { admin: { from } as unknown as SupabaseClient, ops, tables };
}
{
  const f = fakeAdmin({ trending_items: [] }, {});
  const c1 = await upsertItems(f.admin, [{ item: trend, raw: rawTrend }, { item: reel, raw: rawReel }, { item: empty, raw: rawEmpty }], {}, NOW);
  check("g: first walk → 3 new, 1 pending (the library reel waits — lazy, CP1; empty is skipped)", [c1.new, c1.changed, c1.unchanged, c1.pending], [3, 0, 0, [trend.id]]);
  check("g: one bulk insert, ON CONFLICT DO NOTHING", f.ops, ["upsert trending_items 3 (ignore duplicates)"]);
  check("g: the rows", f.tables.trending_items.map((r) => [r.id, r.copy_status, r.media_count]), [[trend.id, "pending", 1], [reel.id, "lazy", 1], [empty.id, "skipped", 0]]);
  f.ops.length = 0;
  f.tables.trending_items[0].copy_status = "done";
  const c2 = await upsertItems(f.admin, [{ item: trend, raw: rawTrend }], {}, "2026-10-15T05:00:00.000Z");
  check("g: the same again → seen only (one bulk seen bump)", [c2.unchanged, c2.pending, f.ops], [1, [], ["update trending_items {deleted_at,seen_at} where id in 1 → 1"]]);
  f.ops.length = 0;
  const newer = readItem({ ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", status: "done" })!;
  const c3 = await upsertItems(f.admin, [{ item: newer, raw: { ...rawTrend, status: "done" } }], {}, NOW);
  check("g: a newer version → a CONDITIONAL update (lte the new stamp), the copy stays done", [c3.changed, f.ops[0]?.includes("agency_updated_at<=2026-10-13T12:00:00.000Z"), f.tables.trending_items[0].copy_status, f.tables.trending_items[0].status], [1, true, "done", "done"]);
  f.ops.length = 0;
  const c4 = await upsertItems(f.admin, [{ item: trend, raw: rawTrend }], {}, NOW);
  check("g: the older version afterwards (a late webhook) → never written over", [c4.unchanged, f.tables.trending_items[0].status, f.tables.trending_items[0].agency_updated_at], [1, "done", "2026-10-13T12:00:00.000Z"]);
  check("g: markDeleted → deleted_at (row stays)", [await markDeleted(f.admin, trend.id, NOW), f.tables.trending_items.length, f.tables.trending_items[0].deleted_at], [true, 3, NOW]);
  check("g: markDeleted twice → nothing more", await markDeleted(f.admin, trend.id, NOW), false);
  await upsertItems(f.admin, [{ item: newer, raw: rawTrend }], {}, NOW);
  check("g: listed again → alive", f.tables.trending_items[0].deleted_at, null);

  // the highlights: a re-scrape (new files) → pending; one gone from the answer → KEPT visible (KP1)
  const fh = fakeAdmin({ trending_highlights: [] }, {});
  const hl = (id: string, url: string, at: string): TrendingHighlight => ({ id, title: "Highlights", cover_url: null, original_url: "", scraped_at: at, scraped_by: "bot", media: [{ kind: "video", url, poster_url: null, duration_seconds: 3, taken_at: null, content_type: "video/mp4" }] });
  const w1 = await upsertHighlights(fh.admin, { handle: "coral.sharon", network: "instagram" }, [hl("highlight:instagram:1", `${AG}/h/1.mp4`, "2026-10-03T05:00:00.000Z"), hl("highlight:instagram:2", `${AG}/h/2.mp4`, "2026-10-03T05:00:00.000Z")], NOW);
  check("g: highlights → 2 new, both pending", [w1.new, w1.pending], [2, ["highlight:instagram:1", "highlight:instagram:2"]]);
  fh.tables.trending_highlights.forEach((r) => (r.copy_status = "done"));
  const w2 = await upsertHighlights(fh.admin, { handle: "coral.sharon", network: "instagram" }, [hl("highlight:instagram:1", `${AG}/h/1-new.mp4`, "2026-10-04T05:00:00.000Z")], NOW);
  check("g/KP1: a re-scrape → pending; the one gone from the answer → counted, KEPT visible (no removed_at)", [w2.changed, w2.pending, w2.unlisted, fh.tables.trending_highlights.map((r) => [r.id, r.copy_status, r.removed_at])], [1, ["highlight:instagram:1"], 1, [["highlight:instagram:1", "pending", null], ["highlight:instagram:2", "done", null]]]);
  const emptyHl = { ...hl("highlight:instagram:1", `${AG}/h/1-new.mp4`, "2026-10-05T05:00:00.000Z"), media: [] };
  const w3 = await upsertHighlights(fh.admin, { handle: "coral.sharon", network: "instagram" }, [emptyHl], NOW);
  check("g/KP1: a re-scrape with NO media (stories expired) → the media we hold kept, no change, copy as it was", [w3.changed, (fh.tables.trending_highlights.find((r) => r.id === "highlight:instagram:1")?.media as { url: string }[]).map((m) => m.url)], [0, [`${AG}/h/1-new.mp4`]]);
  const ph = planHighlight({ id: "h", handle: "a", network: "instagram", media: hl("h", `${AG}/x.mp4`, NOW).media, cover_url: `${AG}/c1.jpg`, scraped_at: NOW, copy_status: "done", copy_attempts: 0, removed_at: null }, { ...hl("h", `${AG}/x.mp4`, NOW), cover_url: `${AG}/c2.jpg` }, { handle: "a", network: "instagram" }, 0, NOW);
  check("g: the same stories, a new cover → the copy stands, the cover copy is reset", [ph.copy_status, "cover_key" in ph && ph.cover_key], ["done", null]);

  // the queue
  const asked: { task: string; payload: unknown; key: string }[] = [];
  let clock = Date.parse("2026-10-14T05:10:00.000Z");
  setStoreDeps({ canTrigger: () => true, now: () => clock, trigger: async (task, payload, o) => (asked.push({ task, payload, key: String(o.idempotencyKey) }), { id: `run_${asked.length}` }) });
  const ids = Array.from({ length: 60 }, (_, i) => `-100:${i}`);
  check("g: 60 ids → 3 tasks of ≤ 25", [await enqueueCopies(null, ids), asked.map((a) => ((a.payload as { ids: string[] }).ids).length), asked.every((a) => a.task === "trending-copy")], [3, [COPY_CHUNK, COPY_CHUNK, 10], true]);
  check("g: the same chunk in the same hour → the same key (one task)", copyKey("items", ids.slice(0, 25), clock) === asked[0].key, true);
  check("g: …in any order", copyKey("items", [...ids.slice(0, 25)].reverse(), clock) === asked[0].key, true);
  clock += 3_600_000;
  check("g: the next hour → a new key", copyKey("items", ids.slice(0, 25), clock) === asked[0].key, false);
  check("g: highlights go as { highlights }", (asked.length = 0, await enqueueCopies(null, ["highlight:instagram:1"], "highlights"), asked[0].payload), { highlights: ["highlight:instagram:1"] });
  setStoreDeps({ canTrigger: () => false });
  check("g: no TRIGGER_SECRET_KEY here → nothing queued, no throw", await enqueueCopies(null, ids), 0);
  setStoreDeps({ canTrigger: () => true, trigger: async () => { throw new Error("down"); } });
  check("g: a failed trigger → logged, no throw", await enqueueCopies(null, ["a"]), 0);
  setStoreDeps(null);
}

section("(h) the copier (storeCopy.copyStored) with a fake copy + a fake admin");
{
  const { copyStored } = await import("@/lib/trending/storeCopy");
  const { extOf } = await import("@/lib/trending/copy");
  const asked: string[] = [];
  let failNext = "";
  const fakeCopy = (async (_u: string, reqs: { item: TrendingItem; which: number[] | "all" }[], o: { keyFor?: (it: TrendingItem, n: number, ext: string) => string } = {}) => {
    const { item, which } = reqs[0];
    const idx = which === "all" ? item.media.map((_, i) => i) : which;
    if (failNext === item.id) throw new Error("@x: The feed's link to file 1 was refused (HTTP 403) — it has probably expired.");
    return idx.map((n) => {
      const key = o.keyFor!(item, n, extOf(item.media[n]));
      asked.push(key);
      return { id: item.id, url: `${OURS}/${key}`, kind: item.media[n].kind, width: 0, height: 0, seconds: null, name: "x", bytes: 100 + n };
    });
  }) as unknown as typeof import("@/lib/trending/copy").copyMany;
  const deps = { copy: fakeCopy, poster: async (url: string) => `${url}.poster.jpg` };
  const rowOf = (item: TrendingItem, raw: unknown, over: Row = {}): Row => ({ ...itemColumns(item, raw), copy_status: "pending", copy_attempts: 0, files: null, deleted_at: null, ...over });
  const f = fakeAdmin({ trending_items: [rowOf(trend, rawTrend), rowOf(reel, rawReel, { copy_status: "failed", copy_attempts: 3 }), rowOf(empty, rawEmpty, { copy_status: "skipped" })] }, {});
  const s1 = await copyStored(f.admin, { ids: [trend.id, reel.id, empty.id, "gone:1"] }, () => {}, deps);
  check("h: pending → done; failed ×3 → left; skipped → left; unknown id → skipped", [s1.done, s1.failed, s1.skipped], [1, 0, 3]);
  const t = f.tables.trending_items[0];
  check("h: the shared key, the row's files", [asked, t.copy_status, (t.files as StoredFile[]).map((x) => [x.n, x.key, x.src, x.bytes, x.poster_url?.endsWith(".mp4.poster.jpg")])], [
    ["trending/telegram/-1004285810078_3095/0.mp4"], "done", [[0, "trending/telegram/-1004285810078_3095/0.mp4", `${AG}/t/3095.mp4`, 100, true]],
  ]);
  // the agency swaps the file (a newer version) → the writer flips pending → the copier puts it under index 1, the old key stays
  asked.length = 0;
  const newer = readItem({ ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", media: [{ ...rawTrend.media[0], url: `${AG}/t/3095-v2.mp4` }] })!;
  await upsertItems(f.admin, [{ item: newer, raw: { ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", media: [{ ...rawTrend.media[0], url: `${AG}/t/3095-v2.mp4` }] } }], {}, NOW);
  check("h: the media changed → pending, the old files still on the row", [t.copy_status, (t.files as StoredFile[]).length], ["pending", 1]);
  await copyStored(f.admin, { ids: [trend.id] }, () => {}, deps);
  check("h: re-copied under a NEW index (1), the old key not rewritten", [asked, (t.files as StoredFile[]).map((x) => x.n), t.copy_status], [["trending/telegram/-1004285810078_3095/1.mp4"], [1], "done"]);
  check("h: the URL choice now answers the new copy", chooseMedia(newer.media, t.files as StoredFile[])[0].url, `${OURS}/trending/telegram/-1004285810078_3095/1.mp4`);
  // a failure → failed, attempts + 1, the words; the task goes on
  f.tables.trending_items[1].copy_status = "pending";
  f.tables.trending_items[1].copy_attempts = 0;
  failNext = reel.id;
  const s2 = await copyStored(f.admin, { ids: [reel.id] }, () => {}, deps);
  const r = f.tables.trending_items[1];
  check("h: a refused link → failed, attempts 1, the words kept", [s2.failed, r.copy_status, r.copy_attempts, String(r.copy_error).includes("HTTP 403")], [1, "failed", 1, true]);
  // a row the webhook changed meanwhile: the copier's write is conditional on the version it read
  failNext = "";
  r.copy_status = "pending";
  const realThen = f.admin.from;
  let bumped = false;
  (f.admin as unknown as { from: typeof realThen }).from = ((table: string) => {
    const b = realThen(table) as unknown as { then: (res: (v: unknown) => void) => void };
    const then = b.then.bind(b);
    b.then = (res) => {
      if (!bumped && table === "trending_items") {
        bumped = true;
        return then((v) => (r.agency_updated_at = "2026-10-20T00:00:00.000Z", res(v)));
      }
      return then(res);
    };
    return b;
  }) as unknown as typeof realThen;
  const s3 = await copyStored(f.admin, { ids: [reel.id] }, () => {}, deps);
  check("h: changed meanwhile → not marked done (left pending for its own task)", [s3.changed, r.copy_status], [1, "pending"]);
}

section("(i) account types (AT1): the reader, the full-answer rule, the sync row, the refresh, the profiles' tags");
{
  const AT = await import("@/lib/trending/accountTypes");
  const { readProfile } = await import("@/lib/trending/shape");
  const { profileColumns } = await import("@/lib/trending/store");
  const ID1 = "c131c122-3267-450e-8d13-91f4542378a6";
  const ID2 = "0f6a0f1e-0000-4000-8000-000000000002";
  const ID3 = "0f6a0f1e-0000-4000-8000-000000000003";
  // the spec's example answer, verbatim, + a second US type, an FR one, and three rows the reader must refuse / repair
  const answer = {
    account_types: [
      {
        id: ID1, name: "viral seedance reels", country: "US", position: 0, models: ["Aria", "Elena", "Katzu"], notion_url: "https://www.notion.so/...",
        profiles: [{ handle: "aiko.afterparty", network: "instagram", status: "ready", in_notion: true, added_at: "2026-10-16T01:00:01.263Z", name: "aikoto min kimmy", avatar_url: "https://x.example/_avatar.jpg", reel_count: 120, post_count: 30 }],
        links_not_imported: [], created_at: "2026-10-16T01:00:01.263Z", updated_at: "2026-10-16T02:00:01.384Z",
      },
      { id: ID2.toUpperCase(), name: "Biker girl", country: "us", position: 2, models: ["Valentine", "valentine"], profiles: [{ handle: "@moto.mia", network: "TikTok", status: "not_followed", in_notion: false }, { handle: "moto.mia", network: "tiktok" }, { handle: "bad handle!" }], links_not_imported: ["https://www.instagram.com/reel/AB/", "not a url"] },
      { id: ID3, name: "fille d'à côté", country: "FR", position: 0, models: [], profiles: [] },
      { id: "not a usable id!", name: "skipped" },
      { name: "no id" },
      { id: ID1, name: "a repeat" },
    ],
    synced_at: { US: "2026-10-16T04:20:00.000Z", FR: "2026-10-16T04:20:00.000Z", bogus: "x" },
  };
  const read = AT.readAccountTypes(answer);
  check("i: the readable types, in the answer's order; an unusable id / no id / a repeat skipped with the reason (SY1: 'no usable id')", [read.entries.map((e) => e.type.id), read.skipped.map((x) => x.reason), read.full], [[ID1, ID2, ID3], ["no usable id", "no usable id", "a repeated id"], true]);
  // SY1: the agency's CRM ids (152 of its 217 types on 2026-10-31) are read, kept as sent; a uuid is still lower-cased
  const crm = AT.readAccountTypes({ account_types: [{ id: "crm:DE:ce794d1a-cad", name: "viral reels", country: "DE", position: 0 }, { id: ID1.toUpperCase(), name: "x" }] });
  check("i/SY1: a CRM id read as sent (case kept); a uuid lower-cased", crm.entries.map((e) => e.type.id), ["crm:DE:ce794d1a-cad", ID1]);
  check("i: the spec's example read field by field", read.entries[0].type, {
    id: ID1, name: "viral seedance reels", country: "US", position: 0, favorite: false, models: ["Aria", "Elena", "Katzu"], notion_url: "https://www.notion.so/...",
    profiles: [{ handle: "aiko.afterparty", network: "instagram", status: "ready", in_notion: true, added_at: "2026-10-16T01:00:01.263Z", name: "aikoto min kimmy", avatar_url: "https://x.example/_avatar.jpg", reel_count: 120, post_count: 30 }],
    links: [], created_at: "2026-10-16T01:00:01.263Z", updated_at: "2026-10-16T02:00:01.384Z",
  });
  const t2 = read.entries[1].type;
  check("i: repaired: the id lower-cased, the country upper-cased, a model repeat once, an account once (the @ off, the network lower-cased), a bad handle dropped, in_notion false kept, the defaults", [t2.id, t2.country, t2.models, t2.profiles.map((p) => [p.handle, p.network, p.status, p.in_notion, p.reel_count]), t2.links, t2.notion_url], [ID2, "US", ["Valentine"], [["moto.mia", "tiktok", "not_followed", false, 0]], ["https://www.instagram.com/reel/AB/"], null]);
  check("i: synced_at kept per country (a bad key dropped)", read.synced_at, { US: "2026-10-16T04:20:00.000Z", FR: "2026-10-16T04:20:00.000Z" });
  check("i: an answer without the list is NOT a full answer", AT.readAccountTypes({ error: "x" }).full, false);
  check("i: the section's order: US, FR, then the others; within: the favorites by position, then by name", AT.sortAccountTypes([{ country: "FR", position: 0, name: "f" }, { country: "US", position: 2, name: "b" }, { country: "DE", position: 0, name: "d" }, { country: "US", position: 3, name: "A" }, { country: "US", position: 1, name: "y", favorite: true }, { country: "US", position: 0, name: "z", favorite: true }]).map((t) => t.name), ["z", "y", "A", "b", "f", "d"]);

  // the plan: a rename keeps the row, an absent id is deleted, unchanged counted
  const rowOf = (e: (typeof read.entries)[number], over: Partial<import("@/lib/trending/accountTypes").AccountTypeRow> = {}) => ({ ...AT.accountTypeColumns(e.type, e.raw), seen_at: "2026-10-16T07:00:00.000Z", ...over });
  const GONE = "0f6a0f1e-0000-4000-8000-0000000000ff";
  const prev = [
    rowOf(read.entries[0], { agency_updated_at: "2026-10-16T02:00:01.384+00:00" }),
    rowOf(read.entries[1], { name: "Biker girls (old name)" }),
    { ...rowOf(read.entries[2]), id: GONE, name: "deleted on the agency's side" },
  ];
  const plan = AT.planAccountTypes(prev, read, NOW);
  check("i: plan — upsert every listed id; the renamed one changed (same row); the absent id removed (SY1: soft); Postgres' +00:00 stamp = the agency's Z", [plan.upserts.map((r) => [r.id, r.name]), plan.removeIds, plan.new, plan.changed, plan.unchanged], [[[ID1, "viral seedance reels"], [ID2, "Biker girl"], [ID3, "fille d'à côté"]], [GONE], 1, 1, 1]);
  check("i: plan — seen_at bumped on every row, first_seen_at on the new one only", [plan.upserts.every((r) => r.seen_at === NOW), plan.upserts.map((r) => "first_seen_at" in r)], [true, [false, false, true]]);
  check("i: plan — not a full answer → nothing removed", AT.planAccountTypes(prev, { entries: [], full: false }, NOW).removeIds, []);
  const emptyPlan = AT.planAccountTypes(prev, { entries: [], full: true }, NOW);
  check("i/SY1: plan — a full EMPTY answer removes nothing (the 50 % guard — AT1 deleted them all), the guard's words", [emptyPlan.removeIds, /under half of the 3 we hold live/.test(emptyPlan.guard ?? "")], [[], true]);
  const onePlan = AT.planAccountTypes(prev, { entries: [read.entries[0]], full: true }, NOW);
  check("i/SY1: plan — 1 listed of 3 live → the guard holds (nothing removed); 2 of 3 → the absent one removed", [onePlan.removeIds, AT.planAccountTypes(prev, { entries: read.entries.slice(0, 2), full: true }, NOW).removeIds], [[], [GONE]]);
  const back = AT.planAccountTypes([{ ...prev[0], removed_at: NOW }], { entries: [read.entries[0]], full: true }, NOW);
  check("i/SY1: plan — a removed type listed again comes back (removed_at null, counted revived + changed)", [back.revived, back.changed, back.upserts[0].removed_at], [1, 1, null]);
  const reordered = AT.planAccountTypes([{ ...prev[0], profiles: prev[0].profiles.map((x) => Object.fromEntries(Object.entries(x).reverse())) as typeof prev[0]["profiles"] }], { entries: [read.entries[0]], full: true }, NOW);
  check("i/SY1: plan — jsonb's key order is not a change (Postgres reorders an object's keys)", [reordered.changed, reordered.unchanged], [0, 1]);

  // the sync against a small fake admin: one trending_sync row, the upsert, the delete; a failure → the words, a throw
  type R = Record<string, unknown>;
  const tables: Record<string, R[]> = { trending_account_types: prev.map((r) => ({ ...r })), trending_sync: [] };
  const ops: string[] = [];
  const admin = {
    from(table: string) {
      const rows = () => (tables[table] ??= []);
      const fs: ((r: R) => boolean)[] = [];
      let op = "select";
      let payload: R | R[] | null = null;
      let single = false;
      let cols = "";
      // PostgREST's `favorite:raw->favorite` (null when the key is not there)
      const out = (r: R): R => ({ ...r, ...(/(^|,\s*)favorite:raw->favorite(,|$)/.test(cols) ? { favorite: (r.raw as R | undefined)?.favorite ?? null } : {}) });
      const b = {
        select: (c?: string) => ((cols = c ?? ""), b),
        insert: (p: R) => ((op = "insert"), (payload = p), b),
        upsert: (p: R | R[]) => ((op = "upsert"), (payload = Array.isArray(p) ? p : [p]), b),
        update: (p: R) => ((op = "update"), (payload = p), b),
        delete: () => ((op = "delete"), b),
        eq: (c: string, v: unknown) => (fs.push((r) => r[c] === v), b),
        in: (c: string, v: unknown[]) => (fs.push((r) => v.includes(r[c])), b),
        is: (c: string, v: null) => (fs.push((r) => (r[c] ?? null) === v), b),
        not: (c: string) => (fs.push((r) => r[c] != null), b),
        gte: (c: string, v: string) => (fs.push((r) => Date.parse(String(r[c])) >= Date.parse(v)), b),
        order: () => b,
        limit: () => b,
        single: () => ((single = true), b),
        then(res: (v: { data: unknown; error: null }) => void) {
          const m = rows().filter((r) => fs.every((f) => f(r)));
          if (op === "select") return res({ data: m.map(out), error: null });
          if (op === "insert") {
            const r = { id: `sync-${rows().length + 1}`, started_at: NOW, finished_at: null, ...(payload as R) };
            rows().push(r);
            ops.push(`insert ${table} ${(payload as R).kind}`);
            return res({ data: single ? { id: r.id } : null, error: null });
          }
          if (op === "update") {
            for (const r of m) Object.assign(r, payload);
            ops.push(`update ${table} ${m.length}`);
            return res({ data: m.map((r) => ({ id: r.id })), error: null });
          }
          if (op === "delete") {
            tables[table] = rows().filter((r) => !m.includes(r));
            ops.push(`delete ${table} ${m.length}`);
            return res({ data: null, error: null });
          }
          for (const p of payload as R[]) {
            const had = rows().find((r) => r.id === p.id);
            if (had) Object.assign(had, p);
            else rows().push({ ...p });
          }
          ops.push(`upsert ${table} ${(payload as R[]).length}`);
          return res({ data: null, error: null });
        },
      };
      return b;
    },
  } as unknown as SupabaseClient;
  const asked: string[] = [];
  const logs: string[] = [];
  const s1 = await AT.syncAccountTypes(admin, { get: async (path) => (asked.push(path), answer), now: () => Date.parse(NOW), log: (l) => logs.push(l) });
  check("i: sync — one GET of the full list (no since), read-only", asked, ["/api/v1/account-types"]);
  check("i: sync — the counts; the table = the answer (renamed in place; SY1: the absent one REMOVED, its row kept)", [s1.seen, s1.new, s1.changed, s1.removed, s1.skipped, tables.trending_account_types.map((r) => [r.id, r.name, r.removed_at ?? null]).sort()], [3, 1, 1, 1, 3, [[ID3, "fille d'à côté", null], [ID2, "Biker girl", null], [ID1, "viral seedance reels", null], [GONE, "deleted on the agency's side", NOW]].sort()]);
  const sync = tables.trending_sync[0];
  check("i: sync — the trending_sync row: kind account_types, the counts, the cursor, finished, no error", [sync.kind, sync.items_seen, sync.items_new, sync.items_changed, sync.copies_queued, sync.cursor, sync.finished_at, sync.error ?? null], ["account_types", 3, 1, 1, 0, { removed: [GONE], skipped: 3, synced_at: { US: "2026-10-16T04:20:00.000Z", FR: "2026-10-16T04:20:00.000Z" } }, NOW, null]);
  check("i: sync — one log line for the skipped rows, one for the counts", [logs.length, /skipped 3 of 6/.test(logs[0] ?? ""), /3 listed · 1 new · 1 changed · 1 removed/.test(logs[1] ?? "")], [2, true, true]);
  check("i: sync — new rows written apart (first_seen_at); SY1: removed_at by id, never a delete", ops.filter((o) => o.includes("trending_account_types")), ["upsert trending_account_types 1", "upsert trending_account_types 2", "update trending_account_types 1"]);
  let threw = "";
  await AT.syncAccountTypes(admin, { get: async () => ({ nope: true }), now: () => Date.parse(NOW), log: () => {} }).catch((e: Error) => (threw = e.message));
  const s2 = tables.trending_sync[1];
  check("i: sync — an answer without the list → throws, the row has the words, nothing removed", [threw, s2.error, s2.finished_at, tables.trending_account_types.filter((r) => !r.removed_at).length], ["the agency's answer carried no account_types list", "the agency's answer carried no account_types list", NOW, 3]);

  // the refresh: fresh → the table, no sync; stale → one sync, then the table; a failed sync → the table as it is
  for (const r of tables.trending_account_types) r.seen_at = NOW;
  tables.trending_sync.length = 0;
  let syncs = 0;
  const fake = async () => (syncs++, { syncId: "x", seen: 0, new: 0, changed: 0, removed: 0, skipped: 0, ms: 0, error: null });
  const fresh = await AT.accountTypesFresh(admin, { now: () => Date.parse(NOW) + 9 * 60_000, sync: fake, canSync: () => true });
  check("i: refresh — 9 min old → the table, no sync, in the section's order", [syncs, fresh.synced, fresh.types.map((t) => t.name), fresh.as_of], [0, false, ["Biker girl", "viral seedance reels", "fille d'à côté"], NOW]);
  const stale = await AT.accountTypesFresh(admin, { now: () => Date.parse(NOW) + 11 * 60_000, sync: fake, canSync: () => true });
  check("i: refresh — 11 min old → one sync first", [syncs, stale.synced], [1, true]);
  const two = await Promise.all([1, 2].map(() => AT.accountTypesFresh(admin, { now: () => Date.parse(NOW) + 11 * 60_000, sync: async () => (await new Promise((r) => setTimeout(r, 20)), fake()), canSync: () => true })));
  check("i: refresh — two at once on one server → ONE sync", [syncs, two.every((x) => x.synced)], [2, true]);
  tables.trending_sync.push({ id: "other", kind: "account_types", started_at: new Date(Date.parse(NOW) + 11 * 60_000 - 5_000).toISOString(), finished_at: null });
  const busy = await AT.accountTypesFresh(admin, { now: () => Date.parse(NOW) + 11 * 60_000, sync: fake, canSync: () => true });
  check("i: refresh — another server's sync started 5 s ago → none here, the table", [syncs, busy.synced, busy.types.length], [2, false, 3]);
  tables.trending_sync.length = 0;
  const down = await AT.accountTypesFresh(admin, { now: () => Date.parse(NOW) + 11 * 60_000, sync: async () => { throw new Error("The agency feed didn't answer within 15 s."); }, canSync: () => true });
  check("i: refresh — a failed sync → the table as it is", [down.synced, down.types.length], [false, 3]);
  const mock = await AT.accountTypesFresh(admin, { now: () => Date.parse(NOW) + 11 * 60_000, sync: fake, canSync: () => false });
  check("i: refresh — no agency configured → never a sync", [syncs, mock.synced], [2, false]);

  // the profiles: /profiles' account_types read + stored; the tags joined from the table
  const rawP = { handle: "moto.mia", network: "tiktok", name: "Mia", reel_count: 3, account_types: [{ id: ID2, name: "Biker girl" }, { id: ID2, name: "repeat" }, { id: "bad id!", name: "x" }, { name: "no id" }] };
  const p = readProfile(rawP)!;
  check("i: readProfile — account_types [{id, name}], a repeat once, a bad id dropped; absent when not sent", [p.account_types, "account_types" in readProfile({ handle: "x" })!], [[{ id: ID2, name: "Biker girl" }], false]);
  check("i: profileColumns — account_types stored; null when not carried", [profileColumns(p, rawP).account_types, profileColumns(readProfile({ handle: "x" })!, {}).account_types], [[{ id: ID2, name: "Biker girl" }], null]);
  const listed = (await AT.storedAccountTypes(admin)).types;
  check("i: tags — the table's name (a rename shows), a membership the profile did not name added, a deleted type dropped", AT.profileTypesOf({ handle: "moto.mia", network: "tiktok", account_types: [{ id: ID2, name: "Biker girls (old name)" }, { id: GONE, name: "deleted" }] }, listed), [{ id: ID2, name: "Biker girl" }]);
  check("i: tags — by membership alone (handle case aside, the network must match)", [AT.profileTypesOf({ handle: "AIKO.afterparty", network: "instagram" }, listed), AT.profileTypesOf({ handle: "aiko.afterparty", network: "tiktok" }, listed)], [[{ id: ID1, name: "viral seedance reels" }], undefined]);
  check("i: tags — an empty table → /profiles' own", AT.profileTypesOf({ handle: "x", network: "instagram", account_types: [{ id: GONE, name: "kept" }] }, []), [{ id: GONE, name: "kept" }]);

  // 2026-12-21: the owners' favorites — `favorite` on each type, no column: read back from `raw`
  {
    const favOf = (v: unknown) => AT.readAccountType({ id: ID1, name: "x", ...(v === undefined ? {} : { favorite: v }) })?.favorite;
    check("i/fav: only true is a favorite; absent (the CRM before it), null, a string → false", [favOf(true), favOf(false), favOf(undefined), favOf(null), favOf("true")], [true, false, false, false, false]);
    const fav = AT.readAccountTypes({ account_types: [{ ...answer.account_types[0], favorite: true }] });
    const cols = AT.accountTypeColumns(fav.entries[0].type, fav.entries[0].raw);
    check("i/fav: no column is written for it — the row as received holds it", ["favorite" in cols, cols.raw.favorite], [false, true]);
    const stored = (v?: unknown) => [{ ...prev[0], ...(v === undefined ? {} : { favorite: v }) }];
    const n = (p: ReturnType<typeof stored>, e: typeof fav) => [AT.planAccountTypes(p, { entries: e.entries, full: false }, NOW)].map((x) => [x.changed, x.unchanged])[0];
    const plainOne = { ...fav, entries: [read.entries[0]] };
    check("i/fav: plan — starred, unstarred = a change; the same, or absent on both sides = none", [n(stored(null), fav), n(stored(true), plainOne), n(stored(true), fav), n(stored(null), plainOne), n(stored(), plainOne)], [[1, 0], [1, 0], [0, 1], [0, 1], [0, 1]]);

    // the webhook: account_type.updated writes it; the table then answers it, first in its country
    await AT.upsertAccountType(admin, { ...answer.account_types[0], position: 4, favorite: true, etag: "fav-1" }, NOW);
    const now1 = (await AT.storedAccountTypes(admin)).types;
    check("i/fav: account_type.updated → stored in raw, answered, first in its country", now1.map((t) => [t.name, t.favorite]), [["viral seedance reels", true], ["Biker girl", false], ["fille d'à côté", false]]);
    check("i/fav: a profile's tag carries it with its position; another type's tag is as before", [AT.profileTypesOf({ handle: "aiko.afterparty", network: "instagram" }, now1), AT.profileTypesOf({ handle: "moto.mia", network: "tiktok" }, now1)], [[{ id: ID1, name: "viral seedance reels", favorite: true, position: 4 }], [{ id: ID2, name: "Biker girl" }]]);
    const again = AT.readAccountTypes({ account_types: [{ ...answer.account_types[0], position: 4, favorite: true, etag: "fav-1" }] });
    check("i/fav: the same answer after it → unchanged (what the table answers = what was stored)", [AT.planAccountTypes(await AT.readAccountTypeRows(admin), { entries: again.entries, full: false }, NOW)].map((x) => [x.changed, x.unchanged])[0], [0, 1]);
    await AT.upsertAccountType(admin, { ...answer.account_types[0], favorite: false, etag: "fav-2" }, NOW);
    check("i/fav: unstarred by the webhook → no more a favorite", (await AT.storedAccountTypes(admin)).types.map((t) => t.favorite), [false, false, false]);

    // the live agency source: /profiles' refs say nothing of it → joined from /account-types, asked beside it and held
    const { agencySource } = await import("@/lib/trending/agency");
    const envs = ["TRENDING_API_URL", "TRENDING_API_KEY"] as const;
    const had = { fetch: globalThis.fetch, warn: console.warn, env: envs.map((k) => process.env[k]) };
    const G = globalThis as { __rsTrendingTypes?: { held: unknown; flight: unknown } };
    const calls: string[] = [];
    let types: { status: number; body: unknown; ms?: number } = { status: 500, body: {} };
    try {
      process.env.TRENDING_API_URL = "https://agency.test";
      process.env.TRENDING_API_KEY = "test-key";
      console.warn = () => {};
      globalThis.fetch = (async (u: string | URL) => {
        const path = new URL(String(u)).pathname;
        calls.push(path);
        const a = path === "/api/v1/account-types" ? types : { status: 200, body: { profiles: [{ handle: "aiko", network: "instagram", account_types: [{ id: ID2, name: "Biker girl" }, { id: ID1, name: "viral", via: "ai" }] }] } };
        if ("ms" in a && a.ms) await new Promise((r) => setTimeout(r, a.ms));
        return new Response(JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });
      }) as typeof fetch;
      const refsNow = async () => (await agencySource().profiles())[0].account_types;
      const plainRefs = [{ id: ID2, name: "Biker girl" }, { id: ID1, name: "viral", via: "ai" }];
      check("i/fav: agency source — the types' read fails → the profiles all the same, their refs as sent", await refsNow(), plainRefs);
      types = { status: 200, body: { account_types: [{ id: ID1, name: "viral", position: 0, favorite: true }, { id: ID2, name: "Biker girl", position: 1 }] }, ms: 1_500 };
      const t0 = Date.now();
      check("i/fav: agency source — a slow types' read is waited for one second at most", [await refsNow(), Date.now() - t0 < 1_400], [plainRefs, true]);
      await new Promise((r) => setTimeout(r, 700));
      calls.length = 0;
      check("i/fav: agency source — once read it is held: no second call, the favorite marked", [await refsNow(), calls], [[plainRefs[0], { ...plainRefs[1], favorite: true, position: 0 }], ["/api/v1/profiles"]]);
    } finally {
      globalThis.fetch = had.fetch;
      console.warn = had.warn;
      envs.forEach((k, i) => (had.env[i] === undefined ? delete process.env[k] : (process.env[k] = had.env[i])));
      if (G.__rsTrendingTypes) Object.assign(G.__rsTrendingTypes, { held: null, flight: null });
    }
  }
}

section("(j) copies on demand (CP1)");
{
  const S = await import("@/lib/trending/store");
  const { storedSource, demandOf } = await import("@/lib/trending/stored");
  const { copyStored, copyStoredNow } = await import("@/lib/trending/storeCopy");
  const { extOf } = await import("@/lib/trending/copy");

  // the pure rules
  check("j: dueStatus — a trend's copy now, a library item's when asked", [S.dueStatus("telegram"), S.dueStatus("profile"), S.dueStatus("anything-new")], ["pending", "lazy", "pending"]);
  const bf = (source: string, copy_status: import("@/lib/trending/store").CopyStatus) => S.backfillStatus({ source, copy_status });
  check("j: the backfill rule (phase-bf) — only a pending LIBRARY row → lazy", [bf("profile", "pending"), bf("profile", "failed"), bf("profile", "done"), bf("profile", "skipped"), bf("telegram", "pending"), bf("telegram", "failed")], ["lazy", "failed", "done", "skipped", "pending", "failed"]);
  const dm = (source: string, copy_status: string, copy_attempts = 0) => S.copyDemand({ source, copy_status, copy_attempts });
  check("j: the demand rule — lazy; a library row pending (before phase-bf = lazy) / failed with attempts left; never a trend's, never done / skipped / failed ×3", [
    dm("profile", "lazy"), dm("profile", "pending"), dm("profile", "failed", 2), dm("profile", "failed", 3), dm("profile", "done"), dm("profile", "skipped"), dm("telegram", "pending"), dm("telegram", "failed", 1), dm("telegram", "lazy"),
  ], [true, true, true, false, false, false, false, false, true]);

  // the writer: a library item is written lazy, a trend pending
  const insL = planItem(null, reel, rawReel, { source: "profile", handle: "ameliaaaa18xo" }, NOW);
  check("j: planItem — a new library item → lazy", insL.kind === "insert" && insL.row.copy_status, "lazy");
  check("j: planItem — a new trend → pending (eager)", (({ kind, row }: { kind: string; row?: { copy_status: string } }) => kind === "insert" && row?.copy_status)(planItem(null, trend, rawTrend, {}, NOW) as never), "pending");
  const libPrev = stateOf(reel, rawReel, { copy_status: "done" });
  const libMedia = readItem({ ...rawReel, updated_at: "2026-10-03T08:00:00.000Z", media: [{ ...rawReel.media[0], url: `${AG}/p/Dd-v2.mp4` }] })!;
  const pm = planItem(libPrev, libMedia, rawReel, { source: "profile", handle: "ameliaaaa18xo" }, NOW);
  check("j: planItem — a library item's media changed → lazy (asked again when displayed), attempts 0", [pm.kind === "update" && pm.row.copy_status, pm.kind === "update" && pm.row.copy_attempts], ["lazy", 0]);
  const libNewer = readItem({ ...rawReel, updated_at: "2026-10-03T08:00:00.000Z", caption: "new words" })!;
  const pa = planItem({ ...libPrev, copy_status: "pending" }, libNewer, rawReel, { source: "profile", handle: "ameliaaaa18xo" }, NOW);
  check("j: planItem — an ASKED library item (pending), same files → stays pending (the ask is not lost)", pa.kind === "update" && pa.row.copy_status, "pending");
  const ps = planItem({ ...libPrev, copy_status: "skipped" }, libNewer, rawReel, { source: "profile", handle: "ameliaaaa18xo" }, NOW);
  check("j: planItem — a skipped library item whose files are back → lazy", ps.kind === "update" && ps.row.copy_status, "lazy");
  const flipped = readItem({ ...rawReel, source: "telegram", profile: null, updated_at: "2026-10-03T09:00:00.000Z" })!;
  const pf = planItem({ ...libPrev, copy_status: "lazy" }, flipped, rawReel, { source: "telegram" }, NOW);
  check("j: planItem — a lazy library item re-posted as a trend → pending (eager now)", [pf.kind === "update" && pf.row.source, pf.kind === "update" && pf.row.copy_status], ["telegram", "pending"]);
  const fl = fakeAdmin({ trending_items: [] }, {});
  const cl = await upsertItems(fl.admin, [{ item: reel, raw: rawReel }], { source: "profile", handle: "ameliaaaa18xo" }, NOW);
  check("j: upsertItems — a library page → lazy rows, nothing in `pending` (nothing to queue)", [cl.new, cl.pending, fl.tables.trending_items[0].copy_status], [1, [], "lazy"]);

  // the webhook: only a trend is queued
  const calls: string[] = [];
  const w = (pending: boolean): WebhookWriter => ({
    upsertItem: async (item) => (calls.push(`upsertItem ${item.id}`), { action: "new", pending }),
    markDeleted: async () => true,
    upsertProfile: async () => null,
    enqueueCopies: async (ids) => (calls.push(`enqueueCopies ${ids.join(",")}`), 1),
    ring: async () => {}, // RT1 — pinned in (f)
    log: () => {},
    // SY1 — pinned in (f)
    storedEtag: async () => null,
    removeProfile: async () => ({ profiles: 0, items: 0, highlights: 0 }),
    upsertAccountType: async () => null,
    removeAccountType: async () => false,
    upsertModelBrief: async () => null,
    deleteModelBrief: async () => false,
  });
  calls.length = 0;
  await handleWebhook({ event: "item.created", item: rawReel }, w(true));
  check("j: webhook — a library item (source profile) is stored, NEVER queued (even if its copy were pending)", calls, [`upsertItem ${rawReel.id}`]);
  calls.length = 0;
  await handleWebhook({ event: "item.created", item: rawTrend }, w(true));
  check("j: webhook — a trend is queued", calls, [`upsertItem ${rawTrend.id}`, `enqueueCopies ${rawTrend.id}`]);
  calls.length = 0;
  await handleWebhook({ event: "item.updated", item: { ...rawTrend, source: undefined } }, w(true));
  check("j: webhook — no source at all = a trend (the source rule) → queued", calls.length, 2);

  // the walk's step 6: trends + highlights + avatars queued, the library rows only counted
  const row = (id: string, source: string, copy_status: string, over: Row = {}): Row => ({ id, source, copy_status, copy_attempts: 0, deleted_at: null, media_count: 1, ...over });
  const fw = fakeAdmin({
    trending_items: [
      row("t:pending", "telegram", "pending"),
      row("t:failed1", "telegram", "failed", { copy_attempts: 1 }),
      row("t:failed3", "telegram", "failed", { copy_attempts: 3 }),
      row("t:done", "telegram", "done"),
      row("t:deleted", "telegram", "pending", { deleted_at: NOW }),
      row("p:lazy", "profile", "lazy"),
      row("p:lazy2", "profile", "lazy"),
      row("p:pending", "profile", "pending"),
      row("p:failed1", "profile", "failed", { copy_attempts: 1 }),
      row("p:done", "profile", "done"),
    ],
    trending_highlights: [{ id: "h:1", copy_status: "pending", copy_attempts: 0, removed_at: null }, { id: "h:2", copy_status: "done", copy_attempts: 0, removed_at: null }],
    trending_profiles: [{ handle: "a", network: "instagram", avatar_url: `${AG}/a.jpg`, avatar_key: null, removed_at: null }, { handle: "b", network: "instagram", avatar_url: `${AG}/b.jpg`, avatar_key: "k", removed_at: null }],
  }, { trending_profiles: ["handle", "network"] });
  const queued: { kind: string; ids: string[] }[] = [];
  const walkLog: string[] = [];
  const q6 = await queueCopies(fw.admin, { enqueue: async (_a, ids, kind) => (queued.push({ kind, ids }), Math.ceil(ids.length / 25)), log: (l) => walkLog.push(l) });
  check("j: walk step 6 — the trends due (pending + failed < 3, not deleted), the highlights due, the avatars; NEVER a library row", queued, [
    { kind: "items", ids: ["t:pending", "t:failed1"] }, { kind: "highlights", ids: ["h:1"] }, { kind: "avatars", ids: ["instagram:a"] },
  ]);
  check("j: walk step 6 — the counts: queued per kind, tasks, the library rows skipped (2 lazy + pending/failed library 2)", q6, { trends: 2, highlights: 1, avatars: 1, tasks: 3, skipped: { lazy: 2, library: 2 } });
  check("j: walk step 6 — one log line with the skipped counts", [walkLog.length, /skipped 2 lazy \+ 2 pending\/failed library rows/.test(walkLog[0] ?? "")], [1, true]);

  // the queue: ⌈n / 25⌉ runs, under the daily cap
  const asked: { payload: unknown }[] = [];
  const logs: string[] = [];
  let clock = Date.parse("2026-10-17T10:00:00.000Z");
  S.resetLocalReservations();
  S.setStoreDeps({ canTrigger: () => true, now: () => clock, log: (l) => logs.push(l), trigger: async (_t, payload) => (asked.push({ payload }), { id: "run" }), reserve: async (_a, want, cap) => S.reserveLocal(want, cap, clock) });
  const idsN = (n: number) => Array.from({ length: n }, (_, i) => `x:${n}:${i}`);
  const runs: number[] = [];
  for (const n of [0, 1, 25, 26, 50, 51, 999]) runs.push(await S.enqueueCopies(null, idsN(n)));
  check("j: ⌈n / 25⌉ runs for n = 0, 1, 25, 26, 50, 51, 999", runs, [0, 1, 1, 2, 2, 3, 40]);
  check("j: the cap is 2 000 runs per UTC day", S.COPY_DAILY_CAP, 2000);
  check("j: grantOf — fits, partly, nothing left", [S.grantOf(0, 3, 10), S.grantOf(8, 3, 10), S.grantOf(10, 3, 10), S.grantOf(12, 3, 10)], [3, 2, 0, 0]);
  S.resetLocalReservations();
  S.reserveLocal(S.COPY_DAILY_CAP - 2, S.COPY_DAILY_CAP, clock);
  asked.length = 0;
  logs.length = 0;
  const atCap = await S.enqueueCopies(null, idsN(100));
  check("j: the cap — 4 runs wanted, 2 left today → 2 queued, the rest refused in words (+ the copy_cap mark once)", [atCap, asked.length, logs.length, /daily copy cap is reached \(2000 trending-copy runs per UTC day, 2000 asked today\) — 2 of 4 items tasks not queued, 50 copies wait/.test(logs[0] ?? ""), /copy_cap/.test(logs[0] ?? "")], [2, 2, 1, true, true]);
  logs.length = 0;
  check("j: the cap — past it the same day: nothing queued, logged, the copy_cap mark not repeated", [await S.enqueueCopies(null, idsN(3)), asked.length, /0 asked|2000 asked/.test(logs[0] ?? ""), /copy_cap/.test(logs[0] ?? "")], [0, 2, true, false]);
  clock = Date.parse("2026-10-18T00:00:05.000Z");
  check("j: the cap — the next UTC day starts at 0", await S.enqueueCopies(null, idsN(3)), 1);
  let reserveArgs: unknown[] = [];
  S.setStoreDeps({ canTrigger: () => true, now: () => clock, log: () => {}, trigger: async () => ({ id: "r" }), reserve: async (a, want, cap) => ((reserveArgs = [a === null ? "null" : "admin", want, cap]), { granted: want, used: want, cap_hit_now: false }) });
  await S.enqueueCopies(fw.admin, idsN(60), "items");
  check("j: the reservation asks the database (the caller's client) for ⌈n / 25⌉ runs of the cap", reserveArgs, ["admin", 3, 2000]);
  S.setStoreDeps({ canTrigger: () => false, reserve: async () => { throw new Error("must not reserve without a trigger key"); } });
  check("j: no trigger key → nothing reserved, nothing queued", await S.enqueueCopies(fw.admin, idsN(3)), 0);

  // the ask: lazy → pending + queued; a library pending / failed row queued; a trend / done / failed ×3 not; the memo
  const fa = fakeAdmin({
    trending_items: [
      row("p:lazy", "profile", "lazy"),
      row("p:pending", "profile", "pending"),
      row("p:failed3", "profile", "failed", { copy_attempts: 3 }),
      row("p:done", "profile", "done"),
      row("t:pending", "telegram", "pending"),
      row("p:empty", "profile", "lazy", { media_count: 0 }),
    ],
  }, {});
  const qd: string[][] = [];
  clock = Date.parse("2026-10-17T12:00:00.000Z");
  S.resetLocalReservations();
  S.resetAskMemo();
  S.setStoreDeps({ canTrigger: () => true, now: () => clock, log: () => {}, trigger: async (_t, payload) => (qd.push((payload as { ids: string[] }).ids), { id: "r" }), reserve: async (_a, want, cap) => S.reserveLocal(want, cap, clock) });
  const all = fa.tables.trending_items.map((r) => String(r.id));
  check("j: askCopies — the library rows in demand queued (one task)", [await S.askCopies(fa.admin, all), qd], [2, [["p:lazy", "p:pending"]]]);
  check("j: askCopies — lazy flipped to pending (conditional on lazy); the others untouched", fa.tables.trending_items.map((r) => r.copy_status), ["pending", "pending", "failed", "done", "pending", "lazy"]);
  check("j: askCopies — the flip is conditional on `lazy`", fa.ops.filter((o) => o.startsWith("update")), ["update trending_items {copy_status} where id in 1 & copy_status=lazy → 1"]);
  qd.length = 0;
  check("j: askCopies — the same ids again within the hour → nothing read, nothing queued (the memo)", [await S.askCopies(fa.admin, all), qd.length], [0, 0]);
  clock += S.ASK_MEMO_MS;
  check("j: askCopies — an hour later, still not copied → asked again", [await S.askCopies(fa.admin, ["p:lazy"]), qd], [1, [["p:lazy"]]]);
  fa.tables.trending_items[1].copy_status = "done";
  clock += S.ASK_MEMO_MS;
  qd.length = 0;
  check("j: askCopies — a row copied meanwhile (the Copy sheet's inline copy) → not queued", [await S.askCopies(fa.admin, ["p:pending"]), qd.length], [0, 0]);

  // the library read asks for the DISPLAYED page (not the look-ahead row); a read by id asks for its row
  const rawOf = (id: string) => ({ ...rawReel, id, media: [{ ...rawReel.media[0], url: `${AG}/p/${id}.mp4` }] });
  const lib = (id: string, copy_status: string, files: StoredFile[] | null = null): Row => ({
    ...itemColumns(readItem(rawOf(id))!, rawOf(id), { source: "profile", handle: "ameliaaaa18xo" }), copy_status, copy_attempts: 0, files, deleted_at: null,
  });
  const ownFile = (id: string): StoredFile[] => [{ n: 0, key: `trending/instagram/${id}/0.mp4`, url: `${OURS}/trending/instagram/${id}/0.mp4`, poster_url: null, bytes: 1, content_type: "video/mp4", src: `${AG}/p/${id}.mp4` }];
  const fs = fakeAdmin({
    trending_profiles: [{ handle: "ameliaaaa18xo", network: "instagram", country: "FR", raw: { handle: "ameliaaaa18xo", network: "instagram" }, avatar_url: null, avatar_key: null, models: ["Belle"], stored_reels: 3, stored_posts: 0, removed_at: null, position: 0 }],
    trending_items: [lib("profile:instagram:L1", "lazy"), lib("profile:instagram:D2", "done", ownFile("profile:instagram:D2")), lib("profile:instagram:L3", "lazy")],
  }, { trending_profiles: ["handle", "network"] });
  const askedIds: string[][] = [];
  const src = storedSource(fs.admin, { ask: (ids) => askedIds.push(ids) });
  const page = await src.profileReels("ameliaaaa18xo", { limit: 2 });
  check("j: library read — the page's lazy item asked for, the done one not, the look-ahead row not", askedIds, [["profile:instagram:L1"]]);
  // TO1 REPIN: the store orders the whole library itself (agency_created_at, then id — the three share one date: D2, L1)
  check("j: library read — a lazy item displays through the agency's URL, a copied one through ours", page?.items.map((i) => i.media[0].url), [`${OURS}/trending/instagram/profile:instagram:D2/0.mp4`, `${AG}/p/profile:instagram:L1.mp4`]);
  askedIds.length = 0;
  await src.get("profile:instagram:L3");
  await src.get("profile:instagram:D2");
  check("j: get(id) — a selected / sent / used item in demand is asked for; a copied one is not", askedIds, [["profile:instagram:L3"]]);
  askedIds.length = 0;
  await src.getMany(["profile:instagram:L1", "profile:instagram:D2", "profile:instagram:L3"]);
  check("j: getMany — the ones in demand, in one ask", askedIds, [["profile:instagram:L1", "profile:instagram:L3"]]);
  check("j: demandOf — no copy_status read (an old select) → never asked", demandOf([{ id: "x", source: "profile" } as never]), []);

  // the copier: the task leaves a lazy row; the Copy sheet's in-place copy makes it
  const copied: string[] = [];
  const fakeCopy = (async (_u: string, reqs: { item: TrendingItem; which: number[] | "all" }[], o: { keyFor?: (it: TrendingItem, n: number, ext: string) => string } = {}) =>
    reqs[0].item.media.map((m, n) => {
      const key = o.keyFor!(reqs[0].item, n, extOf(m));
      copied.push(key);
      return { id: reqs[0].item.id, url: `${OURS}/${key}`, kind: m.kind, width: 0, height: 0, seconds: null, name: "x", bytes: 9 };
    })) as unknown as typeof import("@/lib/trending/copy").copyMany;
  const cdeps = { copy: fakeCopy, poster: async (u: string) => `${u}.poster.jpg` };
  const fc = fakeAdmin({ trending_items: [{ ...lib("profile:instagram:L9", "lazy"), raw: rawOf("profile:instagram:L9") }] }, {});
  const t1 = await copyStored(fc.admin, { ids: ["profile:instagram:L9"] }, () => {}, cdeps);
  check("j: the task never copies a lazy row (a run queued before phase-bf finds it lazy → skipped)", [t1.skipped, copied.length, fc.tables.trending_items[0].copy_status], [1, 0, "lazy"]);
  const t2 = await copyStoredNow(fc.admin, ["profile:instagram:L9"], () => {}, cdeps);
  check("j: copyStoredNow (an item USED) — the lazy row copied to the shared key, done", [t2?.done, copied, fc.tables.trending_items[0].copy_status], [1, ["trending/instagram/profile_instagram_L9/0.mp4"], "done"]);
  check("j: copyStoredNow — nothing to copy → null, never a throw", await copyStoredNow(fc.admin, [], () => {}, cdeps), null);

  // before phase-bf: the database refuses `lazy` → the same rows written pending (and every later write of the process)
  const fr = fakeAdmin({ trending_items: [] }, {}, { refuseLazy: true });
  const cr = await upsertItems(fr.admin, [{ item: reel, raw: rawReel }, { item: trend, raw: rawTrend }], { source: "profile", handle: "ameliaaaa18xo" }, NOW);
  check("j: before phase-bf — refused once, retried as pending; the library row still not in `pending` (the planned status), the trend is", [cr.new, cr.pending, fr.ops, fr.tables.trending_items.map((r) => r.copy_status)], [2, [trend.id], ["refused upsert (lazy)", "upsert trending_items 2 (ignore duplicates)"], ["pending", "pending"]]);
  fr.ops.length = 0;
  const reel2 = readItem({ ...rawReel, id: "profile:instagram:second" })!;
  await upsertItems(fr.admin, [{ item: reel2, raw: { ...rawReel, id: "profile:instagram:second" } }], { source: "profile", handle: "ameliaaaa18xo" }, NOW);
  check("j: before phase-bf — the process writes pending straight away afterwards (no second refusal)", fr.ops, ["upsert trending_items 1 (ignore duplicates)"]);
  S.setStoreDeps(null);
}

section("(k) one storage (OS1, 2026-11-01): the agency's keys 1:1 under trends/ on our host");
{
  const { copyStored, posterForStored } = await import("@/lib/trending/storeCopy");
  const { copyMany, extOf } = await import("@/lib/trending/copy");
  const { AGENCY_MEDIA_HOSTS, isAgencyMediaUrl, isDisplayableSourceUrl } = await import("@/lib/trending/mediaHosts");
  const { isOwnStorageUrl } = await import("@/lib/media");
  // production's storage base for this section only (brand.ts storageBase reads it on every call); restored below. No
  // network: fetch counts and throws (the copier's pass-through never reaches it), the copies of other hosts are faked.
  const hadBase = "CLOUDFLARE_R2_PUBLIC_URL" in process.env;
  const base0 = process.env.CLOUDFLARE_R2_PUBLIC_URL;
  const realFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = (async () => {
    fetches++;
    throw new Error("golden: no network");
  }) as typeof fetch;
  process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.ascensuslab.com";
  try {
    const ONE = "https://storage.ascensuslab.com";
    const WK = `${AG}/o`; // the Worker's URL rule before the flip: <host>/o/<agency key>
    const MP4 = `${ONE}/trends/media/3095.mp4`;
    const JPG = `${ONE}/trends/media/3095.jpg`;

    // the pure rule
    const v = (url: string, poster_url: string | null, kind: "video" | "image" = "video") => ({ kind, url, poster_url });
    check("k/a: posterForStored — a pass-through video, its poster on our host → the agency's poster, nothing made", posterForStored(v(MP4, JPG), MP4), { use: JPG });
    check("k/b: posterForStored — a pass-through video, a Worker-host poster → made next to the file (as today)", posterForStored(v(MP4, `${WK}/trends/media/3095.jpg`), MP4), { make: MP4 });
    check("k/b: posterForStored — a pass-through video, no poster → made (as today)", posterForStored(v(MP4, null), MP4), { make: MP4 });
    check("k/c: posterForStored — a Worker-host video copied to our key → made next to the copy, even with a poster on our host", posterForStored(v(`${WK}/trends/media/3095.mp4`, JPG), `${ONE}/trending/telegram/x/0.mp4`), { make: `${ONE}/trending/telegram/x/0.mp4` });
    check("k: posterForStored — the file is not the media's URL → made (only a true pass-through takes the agency's poster)", posterForStored(v(MP4, JPG), `${ONE}/trends/media/other.mp4`), { make: `${ONE}/trends/media/other.mp4` });
    check("k: posterForStored — a poster on our host that is not a clean own-storage URL (..) → made", posterForStored(v(MP4, `${ONE}/trends/../x.jpg`), MP4), { make: MP4 });
    check("k: posterForStored — a picture → no poster, nothing made", posterForStored(v(`${ONE}/trends/media/1.jpg`, null, "image"), `${ONE}/trends/media/1.jpg`), { use: null });

    // the real copier: an own-host agency file is nothing to copy (the store's keyFor, and the per-user default)
    const rawFlip = { ...rawTrend, updated_at: "2026-11-01T12:00:00.000Z", media: [{ ...rawTrend.media[0], url: MP4, poster_url: JPG, bytes: 4321 }] };
    const flipped = readItem(rawFlip)!;
    const viaStore = await copyMany("store", [{ item: flipped, which: "all" }], { keyFor: (it, n, ext) => sharedItemKey(it.network, it.id, n, ext) });
    const viaUser = await copyMany("user-1", [{ item: flipped, which: "all" }]);
    check("k/a: the real copier passes an own-host agency file through — its URL, the feed's bytes, nothing fetched (store + per-user)", [viaStore.map((f) => [f.url, f.bytes]), viaUser.map((f) => [f.url, f.bytes]), fetches], [[[MP4, 4321]], [[MP4, 4321]], 0]);

    // the task's copier over a fake admin: copy.ts's own pass-through for a file on our host, a fake copy for any other host
    const copied: string[] = [];
    const made: string[] = [];
    const copy: typeof copyMany = async (u, reqs, o = {}) => {
      const { item, which } = reqs[0];
      const out: Awaited<ReturnType<typeof copyMany>> = [];
      for (const n of which === "all" ? item.media.map((_, i) => i) : which) {
        const m = item.media[n];
        if (isOwnStorageUrl(m.url)) out.push(...(await copyMany(u, [{ item, which: [n] }], o)));
        else {
          const key = o.keyFor!(item, n, extOf(m));
          copied.push(key);
          out.push({ id: item.id, url: `${ONE}/${key}`, kind: m.kind, width: 0, height: 0, seconds: null, name: "x", bytes: 100 + n });
        }
      }
      return out;
    };
    const deps = { copy, poster: async (url: string) => (made.push(url), `${url}.poster.jpg`) };
    const rowOf = (raw: Record<string, unknown>, over: Row = {}): Row => ({ ...itemColumns(readItem(raw)!, raw), copy_status: "pending", copy_attempts: 0, files: null, deleted_at: null, ...over });
    const LIB = `${ONE}/trends/profiles/instagram_ameliaaaa18xo`;
    const rawWkPoster = { ...rawReel, id: "profile:instagram:OS1b1", media: [{ ...rawReel.media[0], url: `${LIB}/OS1b1.mp4`, poster_url: `${WK}/trends/profiles/instagram_ameliaaaa18xo/OS1b1.jpg` }] };
    const rawNoPoster = { ...rawReel, id: "profile:instagram:OS1b2", media: [{ ...rawReel.media[0], url: `${LIB}/OS1b2.mp4`, poster_url: null }] };
    const rawWorker = { ...rawTrend, id: "-1004285810078:9001", media: [{ ...rawTrend.media[0], url: `${WK}/trends/media/9001.mp4`, poster_url: `${WK}/trends/media/9001.jpg` }] };
    const rawMixed = { ...rawTrend, id: "-1004285810078:9002", type: "carousel", media: [{ ...rawTrend.media[0], url: `${ONE}/trends/media/9002-1.mp4`, poster_url: `${ONE}/trends/media/9002-1.jpg` }, { kind: "image", url: `${WK}/trends/media/9002-2.jpg`, content_type: "image/jpeg" }] };
    const fk = fakeAdmin({ trending_items: [rowOf(rawFlip), rowOf(rawWkPoster), rowOf(rawNoPoster), rowOf(rawWorker), rowOf(rawMixed)] }, {});
    const sk = await copyStored(fk.admin, { ids: [String(rawFlip.id)] }, () => {}, deps);
    const fileOf = (id: string) => ((fk.tables.trending_items.find((r) => r.id === id)!.files ?? []) as StoredFile[]).map((x) => [x.n, x.key, x.url, x.poster_url, x.bytes, x.src]);
    check("k/a: a pass-through video with its own-host poster → done, the agency's key + poster recorded, nothing copied, the poster maker NOT called", [sk.done, fileOf(String(rawFlip.id)), copied, made, fetches], [
      1, [[0, "trends/media/3095.mp4", MP4, JPG, 4321, MP4]], [], [], 0,
    ]);
    await copyStored(fk.admin, { ids: [rawWkPoster.id, rawNoPoster.id] }, () => {}, deps);
    check("k/b: a pass-through video with a Worker-host / no poster → the poster maker called on the file (as today), nothing copied", [fileOf(rawWkPoster.id).map((f) => f[3]), fileOf(rawNoPoster.id).map((f) => f[3]), made, copied], [
      [`${LIB}/OS1b1.mp4.poster.jpg`], [`${LIB}/OS1b2.mp4.poster.jpg`], [`${LIB}/OS1b1.mp4`, `${LIB}/OS1b2.mp4`], [],
    ]);
    made.length = 0;
    await copyStored(fk.admin, { ids: [rawWorker.id] }, () => {}, deps);
    check("k/c: a Worker-host video (not flipped yet) → still copied to the shared key + its poster made", [copied, made, fileOf(rawWorker.id).map((f) => [f[1], f[3], f[5]])], [
      ["trending/telegram/-1004285810078_9001/0.mp4"], [`${ONE}/trending/telegram/-1004285810078_9001/0.mp4`], [["trending/telegram/-1004285810078_9001/0.mp4", `${ONE}/trending/telegram/-1004285810078_9001/0.mp4.poster.jpg`, `${WK}/trends/media/9001.mp4`]],
    ]);
    copied.length = 0;
    made.length = 0;
    await copyStored(fk.admin, { ids: [rawMixed.id] }, () => {}, deps);
    check("k: a carousel half flipped → the own-host video passed through with the agency's poster, the Worker-host picture copied, nothing made", [fileOf(rawMixed.id).map((f) => [f[1], f[3]]), copied, made], [
      [["trends/media/9002-1.mp4", `${ONE}/trends/media/9002-1.jpg`], ["trending/telegram/-1004285810078_9002/1.jpg", null]], ["trending/telegram/-1004285810078_9002/1.jpg"], [],
    ]);

    // the flip on an item copied before under trending/…: the URL changed → pending → re-pointed to the agency's key, nothing copied
    copied.length = 0;
    made.length = 0;
    const oldKey = "trending/telegram/-1004285810078_3095/0.mp4";
    const fo = fakeAdmin({ trending_items: [rowOf(rawTrend, { copy_status: "done", files: [{ n: 0, key: oldKey, url: `${ONE}/${oldKey}`, poster_url: `${ONE}/${oldKey}.poster.jpg`, bytes: 100, content_type: "video/mp4", src: `${AG}/t/3095.mp4` }] })] }, {});
    const t = fo.tables.trending_items[0];
    await upsertItems(fo.admin, [{ item: flipped, raw: rawFlip }], {}, NOW);
    check("k: the flip (a new media URL on our host) → pending, the old trending/… file still on the row", [t.copy_status, (t.files as StoredFile[]).map((x) => x.key)], ["pending", [oldKey]]);
    check("k/e: …and displayed from our host at once (the old copy is of an older URL)", (({ url, poster_url }) => ({ url, poster_url }))(chooseMedia(flipped.media, t.files as StoredFile[])[0]), { url: MP4, poster_url: JPG });
    await copyStored(fo.admin, { ids: [flipped.id] }, () => {}, deps);
    check("k: the next copy run re-points the files to the agency's key (a new index; the old key is not rewritten), nothing copied, nothing made", [(t.files as StoredFile[]).map((x) => [x.n, x.key, x.poster_url, x.src]), t.copy_status, copied, made, fetches], [
      [[1, "trends/media/3095.mp4", JPG, MP4]], "done", [], [], 0,
    ]);

    // (d) the display hosts — the Worker host stays through the transition
    check("k/d: isDisplayableSourceUrl — the agency's key on our host and the Worker host yes; another host, plain http no", [
      isDisplayableSourceUrl(`${ONE}/trends/x.mp4`), isDisplayableSourceUrl(`${WK}/trends/x.mp4`), isDisplayableSourceUrl("https://cdn.example.com/trends/x.mp4"), isDisplayableSourceUrl("http://storage.ascensuslab.com/trends/x.mp4"),
    ], [true, true, false, false]);
    check("k/d: our host is own storage by the host rule (any prefix), never an agency media host; the Worker host still listed", [isOwnStorageUrl(`${LIB}/highlights/1/x.jpg`), isAgencyMediaUrl(`${ONE}/trends/x.mp4`), AGENCY_MEDIA_HOSTS], [true, false, ["ascensus-storage.adam-mgmt-pro.workers.dev"]]);

    // (e) the URL choice: no recorded file → the agency's own-host url + poster as read (a lazy library item after the flip)
    const shown = chooseMedia(flipped.media, null)[0];
    check("k/e: chooseMedia with no recorded file → the agency's own-host url + poster", [shown.url, shown.poster_url], [MP4, JPG]);
    const libRow: StoredItemRow = { id: rawNoPoster.id, raw: { ...rawReel, media: [{ ...rawReel.media[0], url: `${LIB}/R.mp4`, poster_url: `${LIB}/R.jpg` }] }, media: [], files: null, status: "todo", models_done: [], source: "profile", profile_handle: "ameliaaaa18xo", profile_models: null, agency_created_at: reel.created_at, copy_status: "lazy", copy_attempts: 0 };
    const libOut = itemOut(libRow, { library: { handle: "ameliaaaa18xo" } })!;
    check("k/e: itemOut — a lazy library item after the flip shows our host's url + poster", [libOut.media[0].url, libOut.media[0].poster_url], [`${LIB}/R.mp4`, `${LIB}/R.jpg`]);
  } finally {
    globalThis.fetch = realFetch;
    if (hadBase) process.env.CLOUDFLARE_R2_PUBLIC_URL = base0;
    else delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
  }
}

section("(l) engagement (EN1, 2026-12-05): the CRM's `stats` read, kept in raw, compared by the writer");
{
  const { readStats, sameStats } = await import("@/lib/trending/shape");
  const ST = { views: 120_500, likes: 9_800, comments: 310, shares: 42, saves: 1_200, followers: 48_000, posted_at: "2026-12-01T18:00:00Z", engagement_rate: 0.0941, measured_at: "2026-12-05T09:00:00Z" };
  check("l: readStats — the numbers as sent", readStats(ST), ST);
  check("l: readStats — a bad number / a negative / a bad date → null each; nothing measured → null; not an object → null", [
    readStats({ views: "12", likes: -1, comments: 3.6, posted_at: "nope", engagement_rate: Number.NaN }),
    readStats({ views: null, likes: null }),
    readStats(null),
    readStats([1, 2]),
  ], [{ views: null, likes: null, comments: 4, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null }, null, null, null]);
  const withStats = readItem({ ...rawTrend, stats: ST })!;
  check("l: readItem carries stats when sent, none when absent", [withStats.stats, "stats" in trend], [ST, false]);
  const row: StoredItemRow = { id: trend.id, raw: { ...rawTrend, stats: ST }, media: trend.media, files: null, status: "todo", models_done: [], source: "telegram", profile_handle: null, profile_models: null, agency_created_at: trend.created_at };
  check("l: the stored raw → itemOut carries stats (no column, no migration)", itemOut(row)!.stats, ST);
  check("l: sameStats ignores key order (jsonb) and reads both sides", [sameStats({ likes: 1, views: 2 }, { views: 2, likes: 1 }), sameStats(undefined, null), sameStats({ views: 2 }, { views: 3 })], [true, true, false]);
  const prev = stateOf(trend, rawTrend, { stats: { ...ST } });
  const sameItem = readItem({ ...rawTrend, stats: ST })!;
  check("l: planItem — the same numbers → seen", planItem(prev, sameItem, { ...rawTrend, stats: ST }, {}, NOW).kind, "seen");
  const fresher = readItem({ ...rawTrend, stats: { ...ST, views: 130_000, measured_at: "2026-12-05T10:00:00Z" } })!;
  const up = planItem(prev, fresher, { ...rawTrend, stats: fresher.stats }, {}, NOW);
  check("l: planItem — new numbers on the same stamp → update, raw carries them", [up.kind, up.kind === "update" && (up.row.raw as { stats?: { views?: number } }).stats?.views], ["update", 130_000]);
  check("l: planItem — first stats on a row that had none → update", planItem(stateOf(trend, rawTrend), sameItem, { ...rawTrend, stats: ST }, {}, NOW).kind, "update");
  check("l: the state read asks raw->stats", ITEM_STATE_COLS.includes("stats:raw->stats"), true);
  // OFM tile preview (2026-12-05): the CRM's multiplier, its base and the sound — kept only when sent with a value
  check("l: readStats — viral_multiplier / author_median_views / sound kept when sent, absent otherwise (a bad value → absent)", [
    readStats({ ...ST, viral_multiplier: 661.4, author_median_views: 1966.6, sound: "  Original audio " }),
    readStats({ ...ST, viral_multiplier: -2, author_median_views: "x", sound: "" }),
  ], [{ ...ST, viral_multiplier: 661.4, author_median_views: 1967, sound: "Original audio" }, ST]);

  // KP1 (Adam, 2026-12-05): a newer version's null / missing numbers never erase the last known ones
  check("l/KP1: mergeStats — a null / missing stat keeps the held one; a real new one wins; no stats at all keeps everything", [
    mergeStats(ST, { ...ST, views: null, likes: 10_000, saves: undefined }),
    mergeStats(ST, undefined),
    mergeStats(ST, null),
    mergeStats(null, { views: 1 }),
  ], [{ ...ST, likes: 10_000 }, ST, ST, { views: 1 }]);
  // TO1b: hidden likes — a measured version (views sent) with likes null clears the held likes (the CRM's fake « 3 »)
  check("l/TO1b: mergeStats — a count sent (views; a carousel's comments) + likes null → likes null (and a null engagement_rate); no count at all → KP1 keeps them", [
    mergeStats({ ...ST, likes: 3, engagement_rate: 0.0002 }, { ...ST, views: 16_405, likes: null, engagement_rate: null }),
    mergeStats({ ...ST, likes: 3 }, { views: null, likes: null, comments: null, shares: null, saves: null }),
    mergeStats({ ...ST, likes: 3 }, { views: 16_405 }),
    mergeStats({ likes: 3, views: null, comments: 13 }, { views: null, likes: null, comments: 13 }),
  ], [{ ...ST, views: 16_405, likes: null, engagement_rate: null }, { ...ST, likes: 3 }, { ...ST, likes: 3, views: 16_405 }, { likes: null, views: null, comments: 13 }]);
  const hidden = { ...ST, views: 16_405, likes: null, engagement_rate: null };
  const hiddenItem = readItem({ ...rawTrend, stats: hidden })!;
  const hp = planItem(stateOf(trend, { ...rawTrend, stats: { ...ST, likes: 3 } }), hiddenItem, { ...rawTrend, stats: hidden }, {}, NOW);
  check("l/TO1b: planItem — same stamp, likes 3 → null (hidden) → update, raw carries likes null", [hp.kind, hp.kind === "update" && (hp.row.raw as { stats?: { likes?: unknown } }).stats?.likes], ["update", null]);
  const blanked = readItem({ ...rawTrend, stats: { views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null } })!;
  check("l/KP1: planItem — every stat null on the same stamp → seen (nothing erased)", planItem(prev, blanked, { ...rawTrend, stats: blanked.stats }, {}, NOW).kind, "seen");
  const newer = readItem({ ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", status: "done" })!;
  const noStats = planItem(prev, newer, { ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", status: "done" }, {}, NOW);
  check("l/KP1: planItem — a newer version WITHOUT stats → update, raw keeps the held stats", [noStats.kind, noStats.kind === "update" && (noStats.row.raw as { stats?: unknown }).stats], ["update", ST]);
  const partial = planItem(prev, newer, { ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", status: "done", stats: { ...ST, views: null, measured_at: "2026-12-05T11:00:00Z" } }, {}, NOW);
  check("l/KP1: planItem — a newer version with views null → the held views kept, the rest taken", partial.kind === "update" && (partial.row.raw as { stats?: unknown }).stats, { ...ST, measured_at: "2026-12-05T11:00:00Z" });
}

// ── (m) TR2 (2026-12-06): hide unrecoverable failed items (404 / retries exhausted, no stored files) + fast-fail 404 ──
{
  const { storedSource } = await import("@/lib/trending/stored");
  const { copyStored } = await import("@/lib/trending/storeCopy");
  check("m/TR2: isUnrecoverable — true only when copy_status=failed, copy_attempts>=3, and no files", [
    isUnrecoverable({ copy_status: "failed", copy_attempts: 3, files: null }),
    isUnrecoverable({ copy_status: "failed", copy_attempts: 3, files: [] }),
    isUnrecoverable({ copy_status: "failed", copy_attempts: 2, files: null }),
    isUnrecoverable({ copy_status: "failed", copy_attempts: 3, files: [{ url: "https://own/a.jpg" }] }),
    isUnrecoverable({ copy_status: "done", copy_attempts: 0, files: [{ url: "https://own/a.jpg" }] }),
    isUnrecoverable({ copy_status: "lazy", copy_attempts: 0, files: null }),
    isUnrecoverable({ copy_status: "pending", copy_attempts: 0, files: null }),
  ], [true, true, false, false, false, false, false]);

  const rawOf = (id: string, type: "reel" | "carousel" = "carousel", source: "profile" | "telegram" = "profile") => ({
    id, type, network: "instagram", country: "us", source, status: "todo",
    profile: source === "profile" ? { handle: "nat" } : null,
    author_handle: "nat", original_url: `https://instagram.com/p/${id.split(":").pop()}/`,
    created_at: "2026-10-29T05:00:00.000Z", updated_at: "2026-10-29T05:00:00.000Z",
    media: [{ url: `https://cdn.agency.example/${id}.jpg`, kind: "image", content_type: "image/jpeg" }],
  });
  const mkRow = (id: string, extra: Record<string, unknown>, source: "profile" | "telegram" = "profile") => {
    const raw = rawOf(id, "carousel", source);
    return {
      id, type: "carousel", network: "instagram", country: "us", source, status: "todo",
      profile_handle: source === "profile" ? "nat" : null, profile_models: null,
      author_handle: "nat", original_url: raw.original_url, tags: [], models: [], models_done: [], added_by: "",
      agency_created_at: raw.created_at, agency_updated_at: raw.updated_at,
      media: raw.media, media_count: 1, files: null, copy_status: "done", copy_attempts: 0, copy_error: null,
      deleted_at: null, raw, ...extra,
    };
  };
  const dead = mkRow("profile:instagram:DEAD", { copy_status: "failed", copy_attempts: 3, files: null, copy_error: "Fetching file 1 failed (HTTP 404)." });
  const retrying = mkRow("profile:instagram:RETRY", { copy_status: "failed", copy_attempts: 1, files: null });
  const hasCopy = mkRow("profile:instagram:HASCOPY", { copy_status: "failed", copy_attempts: 3, files: [{ n: 0, key: "k", url: "https://own/k.jpg", poster_url: null, bytes: 10, content_type: "image/jpeg", src: "https://cdn.agency.example/profile:instagram:HASCOPY.jpg" }] });
  const ok = mkRow("profile:instagram:OK", { copy_status: "done" });
  const deadTrend = mkRow("t:DEAD", { copy_status: "failed", copy_attempts: 3, files: null }, "telegram");
  const okTrend = mkRow("t:OK", { copy_status: "done" }, "telegram");
  const fm = fakeAdmin({
    trending_profiles: [{ handle: "nat", network: "instagram", country: "us", position: 0, removed_at: null, raw: { handle: "nat", network: "instagram" }, avatar_url: null, avatar_key: null, models: [], stored_reels: 0, stored_posts: 4 }],
    trending_items: [dead, retrying, hasCopy, ok, deadTrend, okTrend],
  }, { trending_profiles: ["handle", "network"] });
  const src = storedSource(fm.admin, { ask: () => {} });
  const posts = await src.profilePosts("nat", { network: "instagram" });
  const trends = await src.list({ status: "all" });
  const direct = await src.get("profile:instagram:DEAD");
  check("m/TR2: profilePosts hides permanently-failed no-file item while keeping retrying, has-files, and done items", posts?.items.map((x) => x.id).sort(), ["profile:instagram:HASCOPY", "profile:instagram:OK", "profile:instagram:RETRY"]);
  check("m/TR2: Trending list hides permanently-failed no-file trend; direct get(id) still resolves", [trends.items.map((x) => x.id), direct?.id ?? null], [["t:OK"], "profile:instagram:DEAD"]);

  // Fast-fail HTTP 404 straight to MAX_COPY_ATTEMPTS (3) while transient HTTP 500 increments by 1
  const row404 = mkRow("profile:instagram:GONE404", { copy_status: "pending", copy_attempts: 0 });
  const row500 = mkRow("profile:instagram:TMP500", { copy_status: "pending", copy_attempts: 0 });
  const fc404 = fakeAdmin({ trending_items: [row404, row500] }, {});
  await copyStored(fc404.admin, { ids: ["profile:instagram:GONE404", "profile:instagram:TMP500"] }, () => {}, {
    copy: (async (_u: string, reqs: { item: TrendingItem }[]) => {
      throw new Error(reqs[0].item.id.includes("404") ? "@nat: Fetching file 1 from the feed failed (HTTP 404)." : "@nat: Fetching file 1 from the feed failed (HTTP 500).");
    }) as unknown as typeof import("@/lib/trending/copy").copyMany,
    poster: async () => null,
  });
  // TR-10 (12-07): All content applies the same rule — a dead row is left out of the CRM's page; a retrying one, one with
  // its own copy, and an id the store does not hold yet stay
  const crmOf = (id: string) => ({ ...readItem(rawOf(id))!, profile_handle: "nat", profile_network: "instagram" });
  const unknownId = "profile:instagram:NOTYET";
  const fo = feedItemsOut([crmOf(dead.id), crmOf(retrying.id), crmOf(hasCopy.id), crmOf(ok.id), crmOf(unknownId)], new Map([dead, retrying, hasCopy, ok].map((r) => [r.id, r as unknown as StoredItemRow])), () => ["Aria"]);
  check("o/TR-10: All content leaves out a permanently-failed row with no file; keeps retrying, has-files, done and not-yet-stored", fo.map((x) => x.id), [retrying.id, hasCopy.id, ok.id, unknownId]);
  check("o/TR-10: a kept stored row answers as its library (the profile's models), the CRM's own item stays as read", [fo[2].profile_models, fo[3] === undefined ? null : fo[3].id], [["Aria"], unknownId]);

  check("m/TR2: storeCopy fast-fails HTTP 404 to copy_attempts=3; transient HTTP 500 increments to 1", [
    fc404.tables.trending_items.find((r) => r.id === "profile:instagram:GONE404")?.copy_attempts,
    fc404.tables.trending_items.find((r) => r.id === "profile:instagram:TMP500")?.copy_attempts,
  ], [3, 1]);
}

section("(n) TR-7: the incremental walks stamp seen_at only when it is old; forced writes in batches");
{
  const DAY = 24 * 3600_000;
  const ago = (ms: number) => new Date(Date.parse(NOW) - ms).toISOString();
  check("n: seenWrites — always mode writes", seenWrites({ deleted_at: null, seen_at: NOW }, NOW, "always"), true);
  check("n: seenWrites — stale mode, stamped an hour ago → no write", seenWrites({ deleted_at: null, seen_at: ago(3600_000) }, NOW, "stale"), false);
  check("n: seenWrites — stale mode, 6 days → no write; 7 days → write", [seenWrites({ deleted_at: null, seen_at: ago(6 * DAY) }, NOW, "stale"), seenWrites({ deleted_at: null, seen_at: ago(SEEN_RESTAMP_MS) }, NOW, "stale")], [false, true]);
  check("n: seenWrites — stale mode, a hidden row (deleted_at) → write (a read clears it)", seenWrites({ deleted_at: ago(DAY), seen_at: ago(3600_000) }, NOW, "stale"), true);
  check("n: seenWrites — stale mode, a new profile_handle → write; no stamp read (old database) → write", [seenWrites({ deleted_at: null, seen_at: NOW }, NOW, "stale", "amelia"), seenWrites({ deleted_at: null }, NOW, "stale")], [true, true]);
  check("n: ITEM_STATE_COLS reads seen_at", ITEM_STATE_COLS.split(",").map((c) => c.trim()).includes("seen_at"), true);

  const ctx = { source: "profile" as const, handle: "ameliaaaa18xo" };
  const f = fakeAdmin({ trending_items: [] }, {});
  await upsertItems(f.admin, [{ item: reel, raw: rawReel }], ctx, ago(2 * DAY));
  f.ops.length = 0;
  const c1 = await upsertItems(f.admin, [{ item: reel, raw: rawReel }], ctx, NOW, { seen: "stale" });
  check("n: the daily walk's re-read of an unchanged row stamped 2 days ago → counted unchanged, NO write", [c1.unchanged, f.ops.filter((o) => !o.startsWith("select")), f.tables.trending_items[0].seen_at], [1, [], ago(2 * DAY)]);
  const c2 = await upsertItems(f.admin, [{ item: reel, raw: rawReel }], ctx, NOW);
  check("n: a read to the end (always, the default) stamps it as before", [c2.unchanged, f.ops.filter((o) => o.startsWith("update")).length, f.tables.trending_items[0].seen_at], [1, 1, NOW]);
  f.tables.trending_items[0].seen_at = ago(SEEN_RESTAMP_MS + SEEN_SPREAD_MS); // OP6 12-08 repin: was 8 days (now due after 7 + the id's share of 7)
  f.ops.length = 0;
  await upsertItems(f.admin, [{ item: reel, raw: rawReel }], ctx, NOW, { seen: "stale" });
  check("n: stale mode, a stamp 14 days old → re-stamped", f.tables.trending_items[0].seen_at, NOW);
  f.tables.trending_items[0].deleted_at = ago(DAY);
  await upsertItems(f.admin, [{ item: reel, raw: rawReel }], ctx, NOW, { seen: "stale" });
  check("n: stale mode, a hidden row listed again → deleted_at cleared", f.tables.trending_items[0].deleted_at, null);

  // forced writes: one call per UPDATE_BATCH rows of the same columns, the rows as a per-row update leaves them
  const n = UPDATE_BATCH + 5;
  const raws = Array.from({ length: n }, (_, i) => ({ ...rawReel, id: `profile:instagram:batch${i}`, etag: `e1-${i}` }));
  const fb = fakeAdmin({ trending_items: [] }, {});
  await upsertItems(fb.admin, raws.map((r) => ({ item: readItem(r)!, raw: r })), ctx, ago(DAY));
  fb.ops.length = 0;
  const raws2 = raws.map((r, i) => ({ ...r, etag: `e2-${i}`, caption: `new ${i}`, stats: { views: 1000 + i } }));
  const cb = await upsertItems(fb.admin, raws2.map((r) => ({ item: readItem(r)!, raw: r })), ctx, NOW);
  check("n: a library read's new versions (forced) → 2 calls for 105 rows, not 105", [cb.changed, fb.ops.filter((o) => !o.startsWith("select"))], [n, [`upsert trending_items ${UPDATE_BATCH}`, "upsert trending_items 5"]]);
  const got = fb.tables.trending_items.find((r) => r.id === "profile:instagram:batch7")!;
  check("n: a batched row holds the new version (caption, etag, views, seen_at), first_seen_at kept", [got.caption, got.etag, (got.raw as { stats?: { views?: number } }).stats?.views, got.seen_at, got.first_seen_at], ["new 7", "e2-7", 1007, NOW, ago(DAY)]);
  // the same writes one row at a time (main's path) leave the same table
  const fs = fakeAdmin({ trending_items: [] }, {});
  await upsertItems(fs.admin, raws.map((r) => ({ item: readItem(r)!, raw: r })), ctx, ago(DAY));
  for (const r of raws2) await upsertItems(fs.admin, [{ item: readItem(r)!, raw: r }], ctx, NOW);
  check("n: batched = one at a time, row for row", fb.tables.trending_items, fs.tables.trending_items);
  // a webhook's (unforced) newer version stays one conditional update
  const fw = fakeAdmin({ trending_items: [] }, {});
  await upsertItems(fw.admin, [{ item: trend, raw: rawTrend }], {}, ago(DAY));
  fw.ops.length = 0;
  const newerT = { ...rawTrend, updated_at: "2026-10-13T12:00:00.000Z", caption: "changed" };
  await upsertItems(fw.admin, [{ item: readItem(newerT)!, raw: newerT }], {}, NOW);
  check("n: an unforced update stays conditional, one row", fw.ops.filter((o) => !o.startsWith("select")).map((o) => o.replace(/\{.*\}/, "{…}")), [`update trending_items {…} where id=${trend.id} & agency_updated_at<=2026-10-13T12:00:00.000Z → 1`]);
}

section("(p) OP6 12-08: the mirror's library refresh stamps only when stale, counts by the ids it read; restamps spread");
{
  const DAY = 24 * 3600_000;
  const ago = (ms: number) => new Date(Date.parse(NOW) - ms).toISOString();
  // the spread: a fixed share of 7 more days from the id, whole minutes
  const ids = Array.from({ length: 7000 }, (_, i) => `profile:instagram:spread${i}`);
  const sp = ids.map(seenSpreadOf);
  check("p: seenSpreadOf — the same id, the same share; within [0, 7 days); whole minutes", [seenSpreadOf(reel.id) === seenSpreadOf(reel.id), sp.every((x) => x >= 0 && x < SEEN_SPREAD_MS), sp.every((x) => x % 60_000 === 0)], [true, true, true]);
  const perDay = Array.from({ length: 7 }, (_, d) => sp.filter((x) => Math.floor(x / DAY) === d).length);
  check("p: seenSpreadOf — 7,000 ids: every one of the 7 days gets 800 to 1,200 (one day's stamps come due over a week)", perDay.every((n) => n >= 800 && n <= 1200), true);
  const due = SEEN_RESTAMP_MS + seenSpreadOf(reel.id);
  const st = (age: number) => seenWrites({ id: reel.id, deleted_at: null, seen_at: ago(age) }, NOW, "stale");
  check("p: seenWrites — stale with an id: a minute before 7 days + its share → no write; at it → write; 14 days → always", [st(due - 60_000), st(due), st(SEEN_RESTAMP_MS + SEEN_SPREAD_MS)], [false, true, true]);
  check("p: seenWrites — 'always' still writes whatever the id", seenWrites({ id: reel.id, deleted_at: null, seen_at: NOW }, NOW, "always"), true);

  // walkLibrary: the full walk keeps "always" by default; the mirror's "stale" writes nothing for an unchanged row
  const P = { handle: "ameliaaaa18xo", network: "instagram" as const };
  const raws = Array.from({ length: 3 }, (_, i) => ({ ...rawReel, id: `profile:instagram:walk${i}`, etag: `w${i}` }));
  const pages: Record<string, unknown> = { "": { items: raws.slice(0, 2), next_cursor: "c2" }, c2: { items: raws.slice(2), next_cursor: null } };
  const get = async (path: string) => pages[new URL(path, "https://x").searchParams.get("cursor") ?? ""] ?? null;
  const fw = fakeAdmin({ trending_items: [] }, {});
  await upsertItems(fw.admin, raws.map((r) => ({ item: readItem(r)!, raw: r })), { source: "profile", handle: P.handle }, ago(DAY));
  fw.ops.length = 0;
  const readIds = new Set<string>();
  const w1 = await walkLibrary(fw.admin, P, "reels", get, { full: true, seen: "stale", read: readIds, nowIso: () => NOW });
  check("p: the mirror's walk (full, stale) — read to the end, every id collected, NO write for 3 unchanged rows", [w1.complete, [...readIds].sort(), fw.ops.filter((o) => !o.startsWith("select")), fw.tables.trending_items.map((r) => r.seen_at)], [true, raws.map((r) => r.id).sort(), [], [ago(DAY), ago(DAY), ago(DAY)]]);
  const w2 = await walkLibrary(fw.admin, P, "reels", get, { full: true, nowIso: () => NOW });
  check("p: the full walk (reconcile, no `seen`) — unchanged: every row stamped, as before", [w2.complete, fw.tables.trending_items.map((r) => r.seen_at)], [true, [NOW, NOW, NOW]]);
  fw.tables.trending_items.forEach((r) => (r.seen_at = ago(DAY)));
  await walkLibrary(fw.admin, P, "reels", get, { full: false, nowIso: () => NOW });
  check("p: an incremental walk stays 'stale' (TR-7)", fw.tables.trending_items.map((r) => r.seen_at), [ago(DAY), ago(DAY), ago(DAY)]);

  // countUnreadLibrary: past PostgREST's 1,000-row cap, the same scope as countUnseenLibrary, the same answer
  const START = ago(3600_000);
  const row = (i: number, over: Row = {}): Row => ({ id: `profile:instagram:big${String(i).padStart(5, "0")}`, source: "profile", profile_handle: P.handle, network: "instagram", type: "reel", deleted_at: null, seen_at: NOW, ...over });
  const N = 1203;
  const unread = new Set([3, 640, 1000, 1001, 1202]); // two past the first page
  const big: Row[] = Array.from({ length: N }, (_, i) => row(i, unread.has(i) ? { seen_at: ago(DAY) } : {}));
  big.push(row(5001, { deleted_at: ago(DAY), seen_at: ago(DAY) }), row(5002, { profile_handle: "someone", seen_at: ago(DAY) }), row(5003, { type: "carousel", seen_at: ago(DAY) }), row(5004, { source: "telegram", seen_at: ago(DAY) }), row(5005, { network: "tiktok", seen_at: ago(DAY) }));
  const read = new Set(big.filter((r, i) => i < N && !unread.has(i)).map((r) => String(r.id)));
  const fc = fakeAdmin({ trending_items: big }, {}, { maxRows: UNREAD_PAGE });
  const nNew = await countUnreadLibrary(fc.admin, P, "reels", read);
  const nOld = await countUnseenLibrary(fc.admin, P, "reels", START);
  check(`p: countUnreadLibrary — ${N} rows (over ${UNREAD_PAGE}): the 5 unread counted, two pages read; deleted / another handle / carousel / telegram / another network out`, [nNew, fc.ops.filter((o) => o.startsWith("select")).length], [5, 2]);
  check("p: the id count = the stamp count on the same library", nNew, nOld);
  check("p: a library of exactly 1,000 → 2 requests (the second empty), the count right", await (async () => {
    const f = fakeAdmin({ trending_items: Array.from({ length: 1000 }, (_, i) => row(i)) }, {}, { maxRows: UNREAD_PAGE });
    return [await countUnreadLibrary(f.admin, P, "reels", new Set(["profile:instagram:big00000"])), f.ops.length];
  })(), [999, 2]);
  // the one case they differ: another writer (the webhook) stamped an unread row during the refresh
  big[3].seen_at = NOW;
  check("p: an unread row another writer stamped during the refresh → the id count counts it, the stamp count did not", [await countUnreadLibrary(fc.admin, P, "reels", read), await countUnseenLibrary(fc.admin, P, "reels", START)], [5, 4]);
}

section("(q) VL1 2026-12-20: a profile's library takes the CRM's live order and stats; a new item from the CRM's card");
{
  const { storedSource } = await import("@/lib/trending/stored");
  const L = await import("@/lib/trending/libraryLive");
  const day = (d: number) => `2026-12-${String(d).padStart(2, "0")}T05:00:00.000Z`;
  const stats = (views: number, d: number) => ({ views, likes: Math.round(views / 10), comments: 0, shares: 0, saves: 0, followers: null, posted_at: day(d), engagement_rate: null, measured_at: day(19) });
  const rawOf = (id: string, d: number, views: number) => ({
    id, type: "reel", network: "instagram", country: "us", source: "profile", status: "todo", profile: { handle: "nat" },
    author_handle: "nat", original_url: `https://instagram.com/reel/${id.split(":").pop()}/`, created_at: day(d), updated_at: day(d),
    media: [{ url: `https://cdn.agency.example/${id}.mp4`, kind: "video", content_type: "video/mp4" }], stats: stats(views, d), etag: `e-${id}-${views}`,
  });
  const mk = (id: string, d: number, views: number, extra: Record<string, unknown> = {}) => {
    const raw = rawOf(id, d, views);
    return {
      id, type: "reel", network: "instagram", country: "us", source: "profile", status: "todo", profile_handle: "nat", profile_models: null,
      author_handle: "nat", original_url: raw.original_url, tags: [], models: [], models_done: [], added_by: "",
      agency_created_at: raw.created_at, agency_updated_at: raw.updated_at, media: raw.media, media_count: 1, files: null,
      copy_status: "done", copy_attempts: 0, copy_error: null, deleted_at: null, raw, ...extra,
    };
  };
  const P = "profile:instagram:";
  const tables = () => ({
    trending_profiles: [{ handle: "nat", network: "instagram", country: "us", position: 0, removed_at: null, raw: { id: "instagram:nat", handle: "nat", network: "instagram" }, avatar_url: null, avatar_key: null, models: ["Aria"], stored_reels: 4, stored_posts: 0 }],
    trending_items: [mk(`${P}R1`, 1, 10), mk(`${P}R2`, 2, 100), mk(`${P}R3`, 3, 50), mk(`${P}HID`, 4, 9, { deleted_at: day(5) })],
  });
  // the CRM: R1 re-read (10 → 500 views), R2 unchanged, HID listed (the store hides it), NEW not stored yet; R3 no longer listed
  const answer = { profile: { id: "instagram:nat" }, reels: [rawOf(`${P}NEW`, 6, 1000), rawOf(`${P}HID`, 4, 9), rawOf(`${P}R2`, 2, 100), rawOf(`${P}R1`, 1, 500)], posts: [], highlights: [] };
  const live = L.readLiveLibrary(answer);
  check("q: readLiveLibrary — every listed id's stats; the tiles a library can show", [live && [...live.reel.stats.keys()].length, live && [...live.reel.items.keys()], live?.carousel.items.size], [4, [`${P}NEW`, `${P}HID`, `${P}R2`, `${P}R1`], 0]);
  check("q: readLiveLibrary — no reels / posts list → null (the store alone)", [L.readLiveLibrary({ reels: [] }), L.readLiveLibrary(null)], [null, null]);
  check("q: crmProfileId — the /profiles row's id, else network:handle", [L.crmProfileId({ handle: "nat", network: "instagram", raw: { id: "instagram:nat" } }), L.crmProfileId({ handle: "Nat", network: "tiktok", raw: {} })], ["instagram:nat", "tiktok:Nat"]);
  check("q: withLiveStats — the CRM's stats into raw; an id it does not list unchanged", [
    (L.withLiveStats({ id: `${P}R1`, raw: rawOf(`${P}R1`, 1, 10) }, live!.reel).raw as { stats: { views: number } }).stats.views,
    L.withLiveStats({ id: `${P}R3`, raw: { x: 1 } }, live!.reel).raw,
  ], [500, { x: 1 }]);
  const views = (items: TrendingItem[] | undefined) => (items ?? []).map((i) => [i.id.slice(P.length), i.stats?.views ?? null]);

  const fa = fakeAdmin(tables(), { trending_profiles: ["handle", "network"] });
  const src = storedSource(fa.admin, { ask: () => {}, live: async () => live });
  const byViews = await src.profileReels("nat", { network: "instagram", sort: "views" });
  check("q: profileReels by views — the CRM's live views order the page; NEW from the CRM; HID stays hidden; R3 keeps its stored views (KP1)", views(byViews?.items), [["NEW", 1000], ["R1", 500], ["R2", 100], ["R3", 50]]);
  const nu = byViews?.items[0];
  check("q: an item only the CRM holds — as a library answers it (source profile, the profile, its current models, the agency's URL)", [nu?.source, nu?.profile, nu?.profile_models, nu?.media[0].url, byViews?.total], ["profile", { handle: "nat" }, ["Aria"], `https://cdn.agency.example/${P}NEW.mp4`, 4]);
  const newest = await src.profileReels("nat", { network: "instagram" });
  check("q: Newest — NEW (posted last) first, by the post dates", views(newest?.items).map((x) => x[0]), ["NEW", "R3", "R2", "R1"]);
  const ix = await src.libraryIndex({ handle: "nat", network: "instagram", library: "reels", sort: "views" });
  check("q: libraryIndex (the page's view) — the same live order and views", views(ix?.items), [["NEW", 1000], ["R1", 500], ["R2", 100], ["R3", 50]]);
  const got = await src.libraryItems({ handle: "nat", network: "instagram", library: "reels", sort: "views" }, [`${P}R1`, `${P}NEW`, `${P}HID`]);
  check("q: libraryItems — the asked ids with the live stats, NEW from the CRM's card, a hidden one left out", views(got ?? undefined), [["R1", 500], ["NEW", 1000]]);

  const fb = fakeAdmin(tables(), { trending_profiles: ["handle", "network"] });
  const off = await storedSource(fb.admin, { ask: () => {}, live: async () => null }).profileReels("nat", { network: "instagram", sort: "views" });
  check("q: the CRM unreachable (null) → the store alone, as before VL1", views(off?.items), [["R2", 100], ["R3", 50], ["R1", 10]]);
  const fc = fakeAdmin(tables(), { trending_profiles: ["handle", "network"] });
  const threw = await storedSource(fc.admin, { ask: () => {}, live: async () => { throw new Error("down"); } }).profileReels("nat", { network: "instagram", sort: "views" });
  check("q: the live read throwing never fails the page → the store alone", views(threw?.items), [["R2", 100], ["R3", 50], ["R1", 10]]);
  check("q: liveWithin — a read slower than the wait → null; a fast one → its answer", [await L.liveWithin(new Promise<number>((r) => setTimeout(() => r(1), 50)), 5), await L.liveWithin(Promise.resolve(2), 50)], [null, 2]);
}

console.log(fail ? `${pass}/${pass + fail} OK — ${fail} FAILED` : `${pass}/${pass} OK`);
process.exit(fail ? 1 : 0);
