// The agency feed's shapes. CLIENT-SAFE: types and the value lists only. The agency's read API:
//   GET   {BASE}/api/v1/trending?type&status&country&network&tag&model&added_by&since&cursor&limit
//         → TrendingPage (default: all types, status=todo, newest first, 50)
//   GET   {BASE}/api/v1/trending/meta → TrendingMeta
//   PATCH {BASE}/api/v1/trending/{id} { status } (may 404/501)
// Our own routes (/api/trending/*) answer the same shapes; the list adds `source` (who answered).
// The live feed differs from the spec in places — shape.ts reads both: ids like "-1004285810078:3095", network
// "telegram" (and whatever comes next), `added_by` a plain string, `models: [...]` instead of `model`, tags as strings or
// {slug,name}, width / height / bytes null, and `media: []` + `unavailable_reason` for an item with no file (skipped).
// What reaches the page is the shape below: width / height 0 = unknown (never shown), bytes null = unknown.
// /trending holds team-submitted trends only; `source` decides the tab, never the id prefix (TrendingItem.source).
// Highlights: TrendingHighlight* below — a profile's third tab, not items (no marks).

export type TrendingType = "reel" | "carousel";
export type TrendingStatus = "todo" | "done";
/** the list's status filter: one state, or both */
export type TrendingStatusFilter = TrendingStatus | "all";
/** a lowercase slug (≤ 24): the known ones get a glyph, anything else shows as the word */
export type TrendingNetwork = "instagram" | "tiktok" | "telegram" | (string & {});

export const TRENDING_TYPES: readonly TrendingType[] = ["reel", "carousel"];
export const TRENDING_STATUSES: readonly TrendingStatus[] = ["todo", "done"];
/** the networks the page draws a glyph for (the feed may send others) */
export const KNOWN_NETWORKS: readonly string[] = ["instagram", "tiktok", "telegram"];

export type TrendingRef = { id: string; name: string };
/** who filed a profile in an account type (contract §8, 2026-12-20 — the CRM's `via` / `pending`, present only when
 *  sent): `via` "ai" = the CRM's AI sort, "human" = a person; `pending` = an AI suggestion not confirmed yet (the CRM's
 *  violet ✨ AI chip). Absent = human / confirmed. Stored as received (jsonb: trending_profiles.account_types,
 *  trending_account_types.profiles) — no column. */
export type TypeFiling = { via?: "ai" | "human"; pending?: boolean };
/** the owners' FAVORITE account types (2026-12-21 — starred and ordered in the agency's CRM, mirrored here read-only): on
 *  a profile's ref only when it is one, with its `position` (the favorites' order, the same in every market) */
export type TypeFavorite = { favorite?: true; position?: number };
/** a profile's account type (/profiles `account_types[]`; the favorite joined from the types — accountTypes.ts) */
export type AccountTypeRef = TrendingRef & TypeFiling & TypeFavorite;

/** An item's engagement as the agency's CRM measured it (`stats` on every exported item — the API, /sync and the
 *  item.* webhooks; refreshed hourly for an item's first 10 days). Each number is ≥ 0 or null = not measured;
 *  `engagement_rate` = (likes + comments + shares + saves) / views (a fraction, 4 decimals); `followers` = the author's
 *  at measure time; `posted_at` = when the post went up on its network. Stored as received in `trending_items.raw`
 *  (no column): shape.ts readStats reads it back. */
export type TrendingStats = {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  followers: number | null;
  posted_at: string | null;
  engagement_rate: number | null;
  measured_at: string | null;
  /** OFM tile preview (2026-12-05): views ÷ the author's median views (the CRM computes it) — present only when sent */
  viral_multiplier?: number | null;
  /** the author's median views per reel (the multiplier's base) — present only when sent */
  author_median_views?: number | null;
  /** the reel's sound as the network names it ("Original audio", a song) — present only when sent */
  sound?: string | null;
};

/** One file of an item — a reel has exactly 1 video; a carousel 1 per slide, in order. `url` is the
 *  DIRECT file in original quality (signed is fine, valid ≥ 1 h); "" only in the mock's empty state. */
export type TrendingMedia = {
  kind: "video" | "image";
  url: string;
  poster_url: string | null;
  /** 0 = unknown (the live feed sends null) */
  width: number;
  height: number;
  duration_seconds: number | null;
  bytes: number | null;
  content_type: string;
};

export type TrendingItem = {
  id: string;
  type: TrendingType;
  network: TrendingNetwork;
  /** ISO 3166 alpha-2, upper case ("US", "FR", …) */
  country: string;
  status: TrendingStatus;
  /** "@…" (the live feed sends it without the @ — shape.ts adds it) */
  author_handle: string;
  original_url: string;
  /** the full caption */
  caption: string | null;
  /** tag slugs (TrendingMeta.tags names them) */
  tags: string[];
  /** `model`, else the first of the live feed's `models` */
  model: TrendingRef | null;
  /** the models this trend is ASSIGNED to (the agency assigns; names = /meta models' ids) */
  models: string[];
  /** the models it has been done for — "done by". Not `status`: an item done for some models stays todo
  *  (status "done" = retired, done for every model — the agency decides it) */
  models_done: string[];
  /** a string in the live feed → { id: s, name: s } */
  added_by: TrendingRef;
  created_at: string;
  updated_at: string;
  media: TrendingMedia[];
  /** where the agency found it: "telegram" (a team pick — the Trending tab), "profile" (a followed profile's
  *  reel / post — its library), whatever comes next — optional. THE discriminator: sort by `source`, never by the id
  *  prefix — a "profile:instagram:CODE" id submitted on Telegram is a trend (source "telegram", profile null, added_by
  *  = the submitter, caption = their note). shape.ts inTrendingTab / inLibrary. */
  source?: string;
  /** a profile's reel: whose (optional; null / absent on a trend, even one with a "profile:" id) */
  profile?: { handle: string } | null;
  /** a profile reel's copy of its profile's `models` (GET /api/v1/profiles/{handle}/reels only); absent when the answer
  *  does not carry it. Trending's "our character" reads it after the reel's own `models` */
  profile_models?: string[];
  /** our copies of it (filled from trending_copies): per character, the run that copies it and where it is. The tile
  *  draws Queued from it; absent = none. */
  copies?: TrendingCopy[];
  /** how many of the user's Saved folders hold it (the tile's bookmark mark — the answers fill it from saved_items,
  *  src/lib/saved/store.ts withSaved); absent = none */
  saved?: number;
  /** the agency's engagement numbers (TrendingStats); absent = the item carries none */
  stats?: TrendingStats;
};

/** One reel queued from Trending for one character (trending_copies): `run_id` = the child run that makes it,
*  `batch_id` = its batch (the History row; the short id Details' Status names). queued → done | failed on settle. */
export type TrendingCopy = { character_id: string; run_id: string; batch_id?: string | null; status: "queued" | "done" | "failed" };

/** A profile the agency follows (GET /api/v1/profiles) — its reels are a library of their own. */
export type TrendingProfile = {
  /** without the @ */
  handle: string;
  /** may hold emoji */
  name: string;
  avatar_url: string | null;
  network: TrendingNetwork;
  country: string;
  reel_count: number;
  /** its feed posts — photos and carousels (/profiles/{handle}/posts); 0 when the agency doesn't say */
  post_count: number;
  last_check_at: string | null;
  /** "ready" | "downloading" (its history is still being fetched) — or whatever comes next */
  status: string;
  /** the history's expected size while downloading, when the agency says it (not in its answer today) */
  expected_count: number | null;
  /** the agency models the profile is assigned to (`[]` = unassigned) — absent when the answer does not carry it (an
  *  older answer, the mock). Trending maps them to our character */
  models?: string[];
  /** the store's own counts (the stored source only; counted by the daily walk): what we hold of its reels / posts.
  *  Not displayed */
  stored_reels?: number;
  stored_posts?: number;
  /** the agency's account types it belongs to (/profiles sends `account_types: [{ id, name }]`) — absent when the answer
  *  does not carry it (an older answer, the mock) */
  account_types?: AccountTypeRef[];
  /** who picked `models` by hand (the CRM's Staff id, else an e-mail; null = an automatic change or before 2026-12-19) —
   *  present only when sent (2026-12-20). Not displayed: no "assigned by" spot in the Lab */
  models_by?: string | null;
  /** the CRM's account state ("active" …) — present only when sent; the profile card's "Nothing public" line reads it */
  state?: string;
};

/** GET /api/v1/profiles/{handle}/reels → one profile's page */
export type TrendingProfileReels = TrendingPage & { profile: { handle: string; network: string; country: string } };
/** GET /api/v1/profiles/{handle}/posts → the same page, carousels only (a single photo = a carousel of 1) */
export type TrendingProfilePosts = TrendingProfileReels;
/** a followed profile's two libraries — never mixed */
export type TrendingProfileLibrary = "reels" | "posts";

/** Highlights (GET /api/v1/profiles/{handle}/highlights?network=instagram) — one story file: a 720×1280 MP4 with sound,
*  or a full-size JPEG, on the agency's storage (no CORS — downloads go through our copy). */
export type TrendingHighlightMedia = {
  kind: "video" | "image";
  url: string;
  /** a video's still (the grid's thumbnail); null on images */
  poster_url: string | null;
  duration_seconds: number | null;
  /** when the story was posted — null when the agency doesn't say */
  taken_at: string | null;
  content_type: string;
};

/** One highlight of a followed Instagram profile. A re-scrape keeps the id, swaps the media and moves scraped_at. */
export type TrendingHighlight = {
  /** "highlight:instagram:<n>" */
  id: string;
  title: string;
  cover_url: string | null;
  /** the highlight on Instagram ("" when the agency sends none) */
  original_url: string;
  scraped_at: string;
  scraped_by: string;
  /** story order, oldest first — never empty (a highlight without media is skipped) */
  media: TrendingHighlightMedia[];
};

/** GET /api/v1/profiles/{handle}/highlights → { profile, highlights, total } (no cursor: all of them at once;
 *  no scraped highlights → highlights []; 404 = not followed; TikTok profiles have none) */
export type TrendingProfileHighlights = {
  profile: { handle: string; network: string; country: string };
  highlights: TrendingHighlight[];
  total: number;
};
/** GET /api/trending/profiles/[handle]/highlights */
export type TrendingProfileHighlightsAnswer = TrendingProfileHighlights & { source: TrendingSourceKind };
/** a profile view's tabs: its two item libraries, and its highlights (Instagram only) */
export type TrendingProfileTab = TrendingProfileLibrary | "highlights";

/** GET /api/trending/profiles */
export type TrendingProfilesAnswer = { profiles: TrendingProfile[]; source: TrendingSourceKind };
/** GET /api/trending/profiles/[handle]/reels — and /posts (the same shape) */
export type TrendingProfileReelsAnswer = TrendingProfileReels & { source: TrendingSourceKind };

export type TrendingPage = {
  items: TrendingItem[];
  next_cursor: string | null;
  total: number;
  /** TO1: the order the pages come in when the source ordered the whole list (a `sort` asked of the stored source) —
   *  the page then keeps it and never re-sorts; absent = the page sorts what it loaded itself */
  sorted?: TrendingListSort;
};

export type TrendingMeta = {
  countries: string[];
  networks: string[];
  tags: { slug: string; name: string }[];
  models: TrendingRef[];
  added_by: TrendingRef[];
};

/** The list query — every field optional (absent = the API's default). */
export type TrendingQuery = {
  type?: TrendingType;
  status?: TrendingStatusFilter;
  country?: string;
  network?: TrendingNetwork;
  tag?: string;
  model?: string;
  added_by?: string;
  /** the items a model hasn't done yet — the agency doesn't filter by it yet (NOT_DONE_BY_FILTER) */
  not_done_by?: string;
  since?: string;
  /** TO1: the order of the whole list (the stored source orders it, then pages it); absent = newest first */
  sort?: TrendingListSort;
  cursor?: string;
  limit?: number;
};

/** TO1: a list's server-side order (lib/trending/order.ts); `trending_now` (TH-AC2) = « Trending now »; `latest`
 *  (2026-12-07, the CRM's Trend Hub Sort) = newest posted on the network first — both on the Trending tab too */
export type TrendingListSort = "newest" | "latest" | "trending" | "trending_now" | "views" | "likes";

/** Who answered a list: the agency's API, or the stand-in built from the user's own storage. */
export type TrendingSourceKind = "agency" | "mock";

/** GET /api/trending */
export type TrendingListAnswer = TrendingPage & { source: TrendingSourceKind };

/** POST /api/trending/copy → one file, now on our storage (or already there) */
export type TrendingCopiedFile = {
  url: string;
  kind: "video" | "image";
  width: number;
  height: number;
  seconds: number | null;
  name: string;
  bytes: number | null;
};

/** POST /api/trending/copy answers each file with the item it belongs to (a batch holds several items) */
export type TrendingCopiedItemFile = TrendingCopiedFile & { id: string };

/** POST /api/trending/copy { items }: at most this many items / files per call */
export const MAX_COPY_ITEMS = 50;
export const MAX_COPY_TOTAL = 60;

/** PATCH /api/trending/[id] → "unsupported" = the agency has no status sync yet (404/405/501) */
export type TrendingStatusAnswer = { result: "ok" | "unsupported"; status: TrendingStatus };
/** PATCH /api/trending/[id] { models_done } → the list as saved */
export type TrendingModelsAnswer = { result: "ok" | "unsupported"; models_done: string[] };

/** a models_done list as the PATCH takes it: ≤ 20 names, each 1–40 characters */
export const MAX_MODELS_DONE = 20;
export const MAX_MODEL_NAME = 40;

/** The agency's list filter `not_done_by=<model>` doesn't filter yet (it answers everything) — while false the page
*  splits a model's list itself (model=X, status=all, Todo / Done from models_done); flip it once the agency filters,
*  and a model's Todo asks `not_done_by=X` instead. */
export const NOT_DONE_BY_FILTER = false;

export const TRENDING_PAGE_SIZE = 50;
export const TRENDING_MAX_LIMIT = 100;

// ── Account types (the agency's spec) ──
// GET /api/v1/account-types → { account_types: [AccountType…], synced_at: { US, FR } }. A category of followed accounts
// used as inspiration; `id` is stable across a rename; `position` = the ONE order shared by every market (contract §8: Trend Hub keeps a single global order); `models` = the agency's model
// names (the same strings as items' / profiles' `models`). Stored in trending_account_types.

/** an account's status inside an account type: "ready" (history downloaded) · "downloading" · "not_followed" (no history
 *  to open) — or whatever comes next (kept as sent, lower case) */
export type AccountTypeStatus = "ready" | "downloading" | "not_followed" | (string & {});

export type AccountTypeProfile = {
  /** without the @ */
  handle: string;
  network: TrendingNetwork;
  status: AccountTypeStatus;
  /** false = removed from the agency's source page but kept in the type (shown with a muted "removed" tag) */
  in_notion: boolean;
  added_at: string | null;
  name: string;
  avatar_url: string | null;
  reel_count: number;
  post_count: number;
  /** who filed it here — present only when sent (TypeFiling) */
  via?: "ai" | "human";
  pending?: boolean;
};

export type AccountType = {
  /** the agency's id — the primary key: a uuid (US, FR), or a CRM import's `crm:<country>:<hex>` id (DE, IT, ES, NO, BR —
  *  the key is text) */
  id: string;
  name: string;
  /** "US" | "FR" | … (upper case; "" when unsaid) */
  country: string;
  /** one order for every market: the favorites first in the owners' order, then the rest */
  position: number;
  /** an owners' favorite (false when the agency does not say). No column: read back from the stored `raw` */
  favorite: boolean;
  models: string[];
  notion_url: string | null;
  profiles: AccountTypeProfile[];
  /** links_not_imported: informational URLs that are not profiles (not displayed) */
  links: string[];
  created_at: string | null;
  updated_at: string | null;
};

/** GET /api/trending/account-types — `as_of` = when the list was last read from the agency (null = never: the mock, or
 *  an empty store) */
export type AccountTypesAnswer = { account_types: AccountType[]; source: TrendingSourceKind; as_of: string | null };

// ── Model briefs (stored, no UI yet: docs/TO_IMPLEMENT.md) ──
// GET /api/v1/model-briefs → { model_briefs: [{ id ("FR:valentine"), country, model, brief, notes, account_types,
// other_good_accounts, synced_at, etag }] }: how the agency briefs a model (its look, its accounts). Stored in
// trending_model_briefs — the row as received in `raw`; deleted_at when the agency no longer lists it.
export type ModelBrief = {
  /** "<country>:<model>" as the agency names it ("US:ember (no face)" — spaces and parentheses included) */
  id: string;
  country: string;
  model: string;
  etag: string | null;
  synced_at: string | null;
};
