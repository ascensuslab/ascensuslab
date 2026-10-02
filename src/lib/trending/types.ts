// Trending (2026-09-30) — the agency feed's shapes, exactly as Daniel specified them to Adam
// (opus5-changes/2026-09-30-trending/PLAN.md "The API"; the Item shape is final). CLIENT-SAFE: types
// and the value lists only. The agency's read API:
//   GET   {BASE}/api/v1/trending?type&status&country&network&tag&model&added_by&since&cursor&limit
//         → TrendingPage (default: all types, status=todo, newest first, 50)
//   GET   {BASE}/api/v1/trending/meta → TrendingMeta
//   PATCH {BASE}/api/v1/trending/{id} { status } (v1.1 — may 404/501 for a while)
// Our own routes (/api/trending/*) answer the same shapes; the list adds `source` (who answered).
// Adam's LIVE feed (2026-09-30 11:00, 202 items) differs from the spec in places — shape.ts reads both:
// ids like "-1004285810078:3095", network "telegram" (and whatever comes next), `added_by` a plain string,
// `models: [...]` instead of `model`, tags as strings or {slug,name}, width / height / bytes null, and
// `media: []` + `unavailable_reason` for an item with no file (skipped). What reaches the page is the
// shape below: width / height 0 = unknown (never shown), bytes null = unknown.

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
  /** Done by (2026-09-30): the models this trend is ASSIGNED to (Adam assigns; names = /meta models' ids) */
  models: string[];
  /** the models it has been done for — "done by". Not `status`: an item done for some models stays todo
   *  (status "done" = retired, done for every model — Adam's side decides it) */
  models_done: string[];
  /** a string in the live feed → { id: s, name: s } */
  added_by: TrendingRef;
  created_at: string;
  updated_at: string;
  media: TrendingMedia[];
  /** where the agency found it (2026-09-30: "telegram" picks, or a followed "profile"'s reels) — optional */
  source?: string;
  /** a profile's reel: whose (optional) */
  profile?: { handle: string } | null;
};

/** A profile the agency follows (GET /api/v1/profiles, 2026-09-30) — its reels are a library of their own. */
export type TrendingProfile = {
  /** without the @ */
  handle: string;
  /** may hold emoji */
  name: string;
  avatar_url: string | null;
  network: TrendingNetwork;
  country: string;
  reel_count: number;
  /** its feed posts — photos and carousels (2026-10-02, Adam's /profiles/{handle}/posts); 0 when the agency doesn't say */
  post_count: number;
  last_check_at: string | null;
  /** "ready" | "downloading" (its history is still being fetched) — or whatever comes next */
  status: string;
  /** the history's expected size while downloading, when the agency says it (not in its answer today) */
  expected_count: number | null;
};

/** GET /api/v1/profiles/{handle}/reels → one profile's page */
export type TrendingProfileReels = TrendingPage & { profile: { handle: string; network: string; country: string } };
/** GET /api/v1/profiles/{handle}/posts (2026-10-02) → the same page, carousels only (a single photo = a carousel of 1) */
export type TrendingProfilePosts = TrendingProfileReels;
/** a followed profile's two libraries — never mixed (Adam, 2026-10-02) */
export type TrendingProfileLibrary = "reels" | "posts";

/** GET /api/trending/profiles */
export type TrendingProfilesAnswer = { profiles: TrendingProfile[]; source: TrendingSourceKind };
/** GET /api/trending/profiles/[handle]/reels — and /posts (the same shape) */
export type TrendingProfileReelsAnswer = TrendingProfileReels & { source: TrendingSourceKind };

export type TrendingPage = { items: TrendingItem[]; next_cursor: string | null; total: number };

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
  /** the items a model hasn't done yet — Adam's side doesn't filter by it yet (NOT_DONE_BY_FILTER) */
  not_done_by?: string;
  since?: string;
  cursor?: string;
  limit?: number;
};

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

/** POST /api/trending/copy { items } (multi-select, 2026-09-30): at most this many items / files per call */
export const MAX_COPY_ITEMS = 50;
export const MAX_COPY_TOTAL = 60;

/** PATCH /api/trending/[id] → "unsupported" = the agency has no status sync yet (404/405/501) */
export type TrendingStatusAnswer = { result: "ok" | "unsupported"; status: TrendingStatus };
/** PATCH /api/trending/[id] { models_done } → the list as saved */
export type TrendingModelsAnswer = { result: "ok" | "unsupported"; models_done: string[] };

/** a models_done list as the PATCH takes it: ≤ 20 names, each 1–40 characters */
export const MAX_MODELS_DONE = 20;
export const MAX_MODEL_NAME = 40;

/** Adam's list filter `not_done_by=<model>` doesn't filter yet (2026-09-30: it answers everything) — while
 *  false the page splits a model's list itself (model=X, status=all, Todo / Done from models_done); flip it
 *  once the agency filters, and a model's Todo asks `not_done_by=X` instead. */
export const NOT_DONE_BY_FILTER = false;

export const TRENDING_PAGE_SIZE = 50;
export const TRENDING_MAX_LIMIT = 100;
