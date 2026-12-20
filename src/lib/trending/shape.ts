// Trending — reading the feed's shapes defensively, and the list query both ways.
// CLIENT-SAFE (no server imports): the page reads its filters from the URL with readQuery and asks
// /api/trending with querySearch; the routes read the same whitelist (anything else is dropped, an
// invalid value is dropped — never a 400, so a stale bookmark still opens); agency.ts runs every
// answer through readItem / readMeta, so a malformed item is skipped, never rendered half-read.
// The live feed — see types.ts: ids may start with "-" and hold ":"; any lowercase network slug; `added_by` / models /
// tags as plain strings or refs; `models[0]` when `model` is absent; `media: []` (+ `unavailable_reason`) = no file →
// skipped quietly (agency.ts logs one summary per list).
// The source rule: `source` alone says where an item belongs — inTrendingTab / inLibrary below, applied by both sources
// (server) and useTrending (client); the id prefix ("profile:…") is never read for it.
// Highlights: readHighlights (the agency's { profile, highlights, total }, a highlight with no media skipped) and
// highlightAsItem (a highlight as an item for copy.ts — its id carries scraped_at, so a re-scrape never reuses the old
// copies).
// The mirror: readEtag (the agency's per-object etag), readProfileExtras (the /profiles fields the store keeps but the
// app does not answer), readModelBrief; readTypeRefs takes the CRM ids (`crm:DE:<hex>`) too.

import {
  MAX_MODEL_NAME,
  MAX_MODELS_DONE,
  TRENDING_MAX_LIMIT,
  TRENDING_TYPES,
  type TrendingItem,
  type TrendingMedia,
  type TrendingMeta,
  type ModelBrief,
  type TrendingHighlight,
  type TrendingHighlightMedia,
  type TrendingProfile,
  type TrendingProfileHighlights,
  type TrendingQuery,
  type TrendingRef,
  type AccountTypeRef,
  type TypeFiling,
  type TrendingStats,
  type TrendingStatusFilter,
  type TrendingType,
} from "@/lib/trending/types";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** a filter value (a tag slug, a model / "added by" id — the live feed's ids are names like "Adam - VA
 *  WORK", "mr. bombastic"): letters, digits, spaces and . _ : @ -, trimmed, 1–80 */
const VALUE_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._:@-]{0,79}$/u;
/** a network: a lowercase slug, ≤ 24 ("instagram", "tiktok", "telegram", whatever comes next) */
export const NETWORK_RE = /^[a-z][a-z0-9_-]{0,23}$/;
/** an item id (the live feed: "-1004285810078:3095"): letters, digits and . _ : -, 1–200, at least one
 *  letter or digit (so never "." / ".." — a dot segment in the agency's PATCH URL) — the PATCH and copy
 *  routes check the same */
export const ITEM_ID_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200}$/;
/** a followed profile's handle (no @): letters, digits and . _ -, 1–64 */
export const HANDLE_RE = /^[A-Za-z0-9._-]{1,64}$/;
/** an opaque cursor: printable ASCII, no spaces */
const CURSOR_RE = /^[\x21-\x7e]{1,512}$/;

const isType = (v: string): v is TrendingType => (TRENDING_TYPES as readonly string[]).includes(v);

/** The whitelisted list query out of URL params (the page's URL, or the route's request). */
export function readQuery(sp: URLSearchParams): TrendingQuery {
  const q: TrendingQuery = {};
  const type = sp.get("type") ?? "";
  if (isType(type)) q.type = type;
  const status = sp.get("status") ?? "";
  if (status === "todo" || status === "done" || status === "all") q.status = status as TrendingStatusFilter;
  const country = (sp.get("country") ?? "").toUpperCase();
  if (/^[A-Z]{2}$/.test(country)) q.country = country;
  const network = (sp.get("network") ?? "").toLowerCase();
  if (NETWORK_RE.test(network)) q.network = network;
  for (const k of ["tag", "model", "added_by", "not_done_by"] as const) {
    const v = (sp.get(k) ?? "").trim();
    if (VALUE_RE.test(v)) q[k] = v;
  }
  const sort = sp.get("sort") ?? "";
  if (sort === "newest" || sort === "latest" || sort === "trending" || sort === "trending_now" || sort === "views" || sort === "likes") q.sort = sort;
  const since = sp.get("since") ?? "";
  if (since && Number.isFinite(Date.parse(since))) q.since = new Date(since).toISOString();
  const cursor = sp.get("cursor") ?? "";
  if (CURSOR_RE.test(cursor)) q.cursor = cursor;
  const limit = Number(sp.get("limit"));
  if (Number.isInteger(limit) && limit >= 1 && limit <= TRENDING_MAX_LIMIT) q.limit = limit;
  return q;
}

/** The query as a search string in a fixed order ("" when empty) — no leading "?". */
export function querySearch(q: TrendingQuery): string {
  const sp = new URLSearchParams();
  const order: (keyof TrendingQuery)[] = ["type", "status", "country", "network", "tag", "model", "added_by", "not_done_by", "since", "sort", "cursor", "limit"];
  for (const k of order) {
    const v = q[k];
    if (v !== undefined && v !== "") sp.set(k, String(v));
  }
  return sp.toString();
}

/** a ref: { id, name }, or the live feed's plain string / number (→ id = name) */
function readRef(v: unknown): TrendingRef | null {
  if (typeof v === "string") return v.trim() ? { id: v.trim(), name: v.trim() } : null;
  if (typeof v === "number" && Number.isFinite(v)) return { id: String(v), name: String(v) };
  const o = obj(v);
  const id = str(o.id).trim() || (typeof o.id === "number" ? String(o.id) : "");
  if (!id) return null;
  return { id, name: str(o.name).trim() || id };
}

/** model names (Done by): strings — or refs, their id — trimmed, 1–MAX_MODEL_NAME, deduped, ≤ MAX_MODELS_DONE */
export function readNames(v: unknown): string[] {
  const out: string[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    if (typeof x !== "string" && (!x || typeof x !== "object")) continue; // a name, or a ref — not a number
    const r = readRef(x);
    const n = r?.id.trim() ?? "";
    if (n && n.length <= MAX_MODEL_NAME && !out.includes(n)) out.push(n);
    if (out.length >= MAX_MODELS_DONE) break;
  }
  return out;
}

/** a tag: a slug string, or { slug, name } → { slug, name } */
function readTag(v: unknown): { slug: string; name: string } | null {
  if (typeof v === "string") return v.trim() ? { slug: v.trim(), name: v.trim() } : null;
  const o = obj(v);
  const slug = str(o.slug).trim() || str(o.id).trim();
  return slug ? { slug, name: str(o.name).trim() || slug } : null;
}

const isHttp = (u: string): boolean => /^https?:\/\//i.test(u);

function readMedia(v: unknown): TrendingMedia | null {
  const o = obj(v);
  const kind = o.kind === "video" || o.kind === "image" ? o.kind : null;
  const url = str(o.url);
  // "" is the mock's empty-storage tile (a skeleton); anything else must be http(s)
  if (!kind || (url !== "" && !isHttp(url))) return null;
  const poster = str(o.poster_url);
  const dim = (x: unknown) => Math.max(0, Math.round(num(x) ?? 0));
  const dur = num(o.duration_seconds);
  const bytes = num(o.bytes);
  return {
    kind,
    url,
    poster_url: poster && isHttp(poster) ? poster : null,
    width: dim(o.width),
    height: dim(o.height),
    duration_seconds: dur != null && dur > 0 ? dur : null,
    bytes: bytes != null && bytes > 0 ? Math.round(bytes) : null,
    content_type: str(o.content_type) || (kind === "video" ? "video/mp4" : "image/jpeg"),
  };
}

/** Why readItem left an item out: "no media" (the live feed's `media: []` + `unavailable_reason`, or no
 *  readable file), else what was unreadable. `id` for a log line; agency.ts only counts them. */
export type SkipReason = { id: string; reason: string };

/** One item, or null (with the reason to `skip`) when it can't be shown: no usable id, an unknown type,
*  a network that isn't a slug, or no readable file. `opts.keepEmpty` (the store): an item with no readable file is
*  still read — `media: []` — so the store keeps its row (copy_status 'skipped', never listed); every other reason
*  still answers null. */
export function readItem(v: unknown, skip?: (s: SkipReason) => void, opts?: { keepEmpty?: boolean }): TrendingItem | null {
  const o = obj(v);
  const id = str(o.id) || (typeof o.id === "number" ? String(o.id) : "");
  const no = (reason: string) => {
    skip?.({ id: id || "(no id)", reason });
    return null;
  };
  if (!ITEM_ID_RE.test(id)) return no("no usable id");
  const type = str(o.type);
  if (!isType(type)) return no("unknown type");
  const network = str(o.network).trim().toLowerCase();
  if (!NETWORK_RE.test(network)) return no("no network");
  const media = (Array.isArray(o.media) ? o.media : []).map(readMedia).filter((m): m is TrendingMedia => m !== null);
  if (media.length === 0 && !opts?.keepEmpty) return no("no media");
  const created = str(o.created_at);
  if (!Number.isFinite(Date.parse(created))) return no("no created_at");
  const updated = str(o.updated_at);
  const handle = str(o.author_handle).trim();
  const orig = str(o.original_url);
  const stats = readStats(o.stats);
  return {
    id,
    type,
    network,
    country: str(o.country).toUpperCase(),
    status: o.status === "done" ? "done" : "todo",
    author_handle: handle ? (handle.startsWith("@") ? handle : `@${handle}`) : "@unknown",
    original_url: isHttp(orig) ? orig : "",
    caption: typeof o.caption === "string" && o.caption.trim() ? o.caption : null,
    tags: [...new Set((Array.isArray(o.tags) ? o.tags : []).map(readTag).filter((t): t is { slug: string; name: string } => t !== null).map((t) => t.slug))],
    model: readRef(o.model) ?? (Array.isArray(o.models) ? (o.models.map(readRef).find((r): r is TrendingRef => r !== null) ?? null) : null),
    // Done by: `models` = assigned (an old single `model` counts as the one), `models_done` = done for
    models: (() => {
      const names = readNames(o.models);
      const one = readRef(o.model);
      return names.length === 0 && one ? [one.id] : names;
    })(),
    models_done: readNames(o.models_done),
    added_by: readRef(o.added_by) ?? { id: "", name: "—" },
    created_at: created,
    updated_at: Number.isFinite(Date.parse(updated)) ? updated : created,
    // a reel is exactly one video; extra files the feed might send are ignored
    media: type === "reel" ? media.slice(0, 1) : media,
    ...(NETWORK_RE.test(str(o.source).toLowerCase()) ? { source: str(o.source).toLowerCase() } : {}),
    ...(HANDLE_RE.test(str(obj(o.profile).handle).replace(/^@/, "")) ? { profile: { handle: str(obj(o.profile).handle).replace(/^@/, "") } } : {}),
    // a profile reel's copy of its profile's models: passed through as the names are read, only when sent
    ...(Array.isArray(o.profile_models) ? { profile_models: readNames(o.profile_models) } : {}),
    // the CRM's engagement numbers: only when sent with at least one value
    ...(stats ? { stats } : {}),
  };
}

/** `stats` as the agency sends it → TrendingStats, or null (absent, not an object, or nothing measured). A count is
*  kept when it is a finite number ≥ 0 (rounded), the rate when finite and ≥ 0, a date when it parses. */
export function readStats(v: unknown): TrendingStats | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = obj(v);
  const count = (x: unknown): number | null => {
    const n = num(x);
    return n !== null && n >= 0 ? Math.round(n) : null;
  };
  const date = (x: unknown): string | null => (Number.isFinite(Date.parse(str(x))) ? str(x) : null);
  const rate = num(o.engagement_rate);
  const st: TrendingStats = {
    views: count(o.views),
    likes: count(o.likes),
    comments: count(o.comments),
    shares: count(o.shares),
    saves: count(o.saves),
    followers: count(o.followers),
    posted_at: date(o.posted_at),
    engagement_rate: rate !== null && rate >= 0 ? rate : null,
    measured_at: date(o.measured_at),
  };
  // the OFM tile's fields (2026-12-05): kept only when sent with a value, so a stats without them reads as before
  const mult = num(o.viral_multiplier);
  if (mult !== null && mult >= 0) st.viral_multiplier = mult;
  const median = count(o.author_median_views);
  if (median !== null) st.author_median_views = median;
  const sound = str(o.sound).trim().slice(0, 200);
  if (sound) st.sound = sound;
  return Object.values(st).some((x) => x !== null) ? st : null;
}
/** two stats the same (the store's "unchanged" test — jsonb reorders keys, so the read values are compared) */
export const sameStats = (a: unknown, b: unknown): boolean => JSON.stringify(readStats(a)) === JSON.stringify(readStats(b));

/** The two fields of an agency item the page never shows but the store keeps: `notes[]` (as sent — strings or objects,
*  ≤ 50) and `unavailable_reason` (the live feed's word for `media: []`). */
export function readItemExtras(v: unknown): { notes: unknown[]; unavailable_reason: string | null } {
  const o = obj(v);
  const reason = str(o.unavailable_reason).trim();
  return { notes: Array.isArray(o.notes) ? o.notes.slice(0, 50) : [], unavailable_reason: reason ? reason.slice(0, 500) : null };
}

/** The source rule: the Trending tab shows everything but a followed profile's own items (`source: "profile"`) — a
*  "profile:instagram:CODE" id submitted on Telegram (source "telegram") IS a trend. No source = a trend (an older
*  answer, the mock's feed). */
export const inTrendingTab = (it: Pick<TrendingItem, "source">): boolean => it.source !== "profile";
/** …and a profile's library shows its own items: `source: "profile"`, or none said (the mirror rule — an item the
 *  agency calls a trend belongs in the Trending tab). Today's /reels and /posts answer "profile" for every item. */
export const inLibrary = (it: Pick<TrendingItem, "source">): boolean => !it.source || it.source === "profile";

/** One followed profile, or null (no usable handle). `post_count`: 0 when absent. */
export function readProfile(v: unknown): TrendingProfile | null {
  const o = obj(v);
  const handle = str(o.handle).trim().replace(/^@/, "");
  if (!HANDLE_RE.test(handle)) return null;
  const network = str(o.network).trim().toLowerCase();
  const count = num(o.reel_count);
  const posts = num(o.post_count);
  const checked = str(o.last_check_at);
  const expected = num(o.expected_count) ?? num(o.expected_reels) ?? num(o.total_reels);
  const avatar = str(o.avatar_url);
  return {
    handle,
    name: str(o.name).trim(),
    avatar_url: isHttp(avatar) ? avatar : null,
    network: NETWORK_RE.test(network) ? network : "instagram",
    country: str(o.country).toUpperCase(),
    reel_count: count != null && count > 0 ? Math.round(count) : 0,
    post_count: posts != null && posts > 0 ? Math.round(posts) : 0,
    last_check_at: Number.isFinite(Date.parse(checked)) ? checked : null,
    status: str(o.status).trim().toLowerCase() || "ready",
    expected_count: expected != null && expected > 0 ? Math.round(expected) : null,
    // the agency models it is assigned to: passed through as the names are read, only when sent
    ...(Array.isArray(o.models) ? { models: readNames(o.models) } : {}),
    // its account types (/profiles sends [{ id, name, via?, pending? }]): passed through, only when sent
    ...(Array.isArray(o.account_types) ? { account_types: readTypeRefs(o.account_types) } : {}),
    // 2026-12-20 (contract §8): who picked the models by hand, and the CRM's account state — only when sent
    ...("models_by" in o ? { models_by: typeof o.models_by === "string" && o.models_by.trim() ? o.models_by.trim().slice(0, 200) : null } : {}),
    ...(typeof o.state === "string" && o.state.trim() ? { state: o.state.trim().toLowerCase().slice(0, 40) } : {}),
  };
}

/** who filed a profile in an account type (`via` / `pending`, contract §8) — only the fields sent, so an older answer
 *  reads as before (absent = human / confirmed) */
export function readFiling(o: Record<string, unknown>): TypeFiling {
  return {
    ...(o.via === "ai" || o.via === "human" ? { via: o.via } : {}),
    ...(typeof o.pending === "boolean" ? { pending: o.pending } : {}),
  };
}

/** an account type's id: the agency's uuid, or its CRM id `crm:DE:ce794d1a-cad` — letters, digits and : _ . -, 1–100,
*  starting with a letter or digit */
export const ACCOUNT_TYPE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,99}$/;

/** a profile's account types: [{ id, name, via?, pending? }] with a usable id (ACCOUNT_TYPE_ID_RE), deduped by id, ≤ 50 */
export function readTypeRefs(v: unknown): AccountTypeRef[] {
  const out: AccountTypeRef[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const o = obj(x);
    const id = str(o.id).trim();
    if (!ACCOUNT_TYPE_ID_RE.test(id) || out.some((r) => r.id === id)) continue;
    out.push({ id, name: str(o.name).trim().slice(0, 120) || id, ...readFiling(o) });
    if (out.length >= 50) break;
  }
  return out;
}

/** an etag as the agency sends it (a short hex string per object — the same value in /api/v1/sync and in the object's
*  own answer): trimmed, 1–200; null when absent or not a string */
export const readEtag = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= 200 ? s : null;
};

/** The /api/v1/profiles fields the store keeps beside readProfile's: the agency's id ("instagram:handle"), added_at /
*  added_by, auto_follow, state (active | error | banned | private), error, note ({ text, by, at } | null, as sent),
*  etag — and library_etag ONLY when the row carries the key (its presence is what switches the library dirty rule —
*  store.ts libraryDirty). */
export function readProfileExtras(v: unknown): {
  agency_id: string | null;
  added_at: string | null;
  added_by: string | null;
  auto_follow: boolean | null;
  state: string | null;
  error: string | null;
  note: Obj | null;
  etag: string | null;
  library_etag?: string | null;
} {
  const o = obj(v);
  const added = str(o.added_at);
  const note = o.note && typeof o.note === "object" && !Array.isArray(o.note) ? (o.note as Obj) : null;
  return {
    agency_id: str(o.id).trim().slice(0, 200) || null,
    added_at: Number.isFinite(Date.parse(added)) ? added : null,
    added_by: readRef(o.added_by)?.name.slice(0, 200) ?? null,
    auto_follow: typeof o.auto_follow === "boolean" ? o.auto_follow : null,
    state: str(o.state).trim().toLowerCase().slice(0, 40) || null,
    error: str(o.error).trim().slice(0, 2000) || null,
    note,
    etag: readEtag(o.etag),
    ...("library_etag" in o ? { library_etag: readEtag(o.library_etag) } : {}),
  };
}

/** One model brief (GET /api/v1/model-briefs: { id: "FR:valentine", country, model, brief, notes, account_types,
*  other_good_accounts, synced_at, etag }), or null (no usable id: a string of 1–200). The rest of the row is kept as
*  received (`raw`) — nothing reads it yet. */
export function readModelBrief(v: unknown): ModelBrief | null {
  const o = obj(v);
  const id = str(o.id).trim();
  if (!id || id.length > 200) return null;
  const synced = str(o.synced_at);
  return {
    id,
    country: str(o.country).trim().toUpperCase().slice(0, 8),
    model: str(o.model).trim().slice(0, 200),
    etag: readEtag(o.etag),
    synced_at: Number.isFinite(Date.parse(synced)) ? synced : null,
  };
}

function readHighlightMedia(v: unknown): TrendingHighlightMedia | null {
  const o = obj(v);
  const kind = o.kind === "video" || o.kind === "image" ? o.kind : null;
  const url = str(o.url);
  if (!kind || !isHttp(url)) return null;
  const poster = str(o.poster_url);
  const dur = num(o.duration_seconds);
  const taken = str(o.taken_at);
  return {
    kind,
    url,
    poster_url: poster && isHttp(poster) ? poster : null,
    duration_seconds: dur != null && dur > 0 ? dur : null,
    taken_at: Number.isFinite(Date.parse(taken)) ? taken : null,
    content_type: str(o.content_type) || (kind === "video" ? "video/mp4" : "image/jpeg"),
  };
}

/** One highlight, or null (no usable id, or no readable file — `media: []`). Nulls tolerated everywhere else. */
export function readHighlight(v: unknown): TrendingHighlight | null {
  const o = obj(v);
  const id = str(o.id) || (typeof o.id === "number" ? String(o.id) : "");
  if (!ITEM_ID_RE.test(id)) return null;
  const media = (Array.isArray(o.media) ? o.media : []).map(readHighlightMedia).filter((m): m is TrendingHighlightMedia => m !== null);
  if (media.length === 0) return null;
  const cover = str(o.cover_url);
  const orig = str(o.original_url);
  const scraped = str(o.scraped_at);
  return {
    id,
    title: str(o.title).trim(),
    cover_url: isHttp(cover) ? cover : null,
    original_url: isHttp(orig) ? orig : "",
    scraped_at: Number.isFinite(Date.parse(scraped)) ? scraped : "",
    scraped_by: (readRef(o.scraped_by)?.name ?? "").slice(0, 80),
    media,
  };
}

/** The agency's highlights answer → ours: `skipped` = the highlights left out (no media / no id); `total` = the
 *  agency's minus those (never below what is listed). */
export function readHighlights(v: unknown, handle: string, network?: string): TrendingProfileHighlights & { skipped: number } {
  const d = obj(v);
  const raw = Array.isArray(d.highlights) ? d.highlights : [];
  const highlights = raw.map(readHighlight).filter((h): h is TrendingHighlight => h !== null);
  const skipped = raw.length - highlights.length;
  const p = obj(d.profile);
  const total = num(d.total);
  return {
    profile: {
      handle: str(p.handle).trim().replace(/^@/, "") || handle,
      network: str(p.network).toLowerCase() || network || "instagram",
      country: str(p.country).toUpperCase(),
    },
    highlights,
    total: Math.max(highlights.length, total != null ? Math.round(total) - skipped : highlights.length),
    skipped,
  };
}

/** scraped_at as digits ("20261003055323732") — what a highlight's copies are keyed by */
export const highlightStamp = (scrapedAt: string): string => scrapedAt.replace(/\D/g, "").slice(0, 17) || "0";

/** A highlight as a carousel item for copy.ts (the copy route only; never listed, never marked). The id is
 *  "<highlight id>.<scraped_at digits>": copy.ts keys our copies by item id + index, so a RE-SCRAPED highlight (same
 *  id, new media) lands under a new key instead of reusing the old file at the same index. */
export function highlightAsItem(p: { handle: string; network: string; country: string }, h: TrendingHighlight): TrendingItem {
  const at = h.scraped_at || new Date(0).toISOString();
  return {
    id: `${h.id}.${highlightStamp(h.scraped_at)}`,
    type: "carousel",
    network: NETWORK_RE.test(p.network) ? p.network : "instagram",
    country: p.country,
    status: "todo",
    author_handle: `@${p.handle}`,
    original_url: h.original_url,
    caption: h.title || null,
    tags: [],
    model: null,
    models: [],
    models_done: [],
    added_by: { id: h.scraped_by, name: h.scraped_by || "—" },
    created_at: at,
    updated_at: at,
    media: h.media.map((m) => ({ kind: m.kind, url: m.url, poster_url: m.poster_url, width: 0, height: 0, duration_seconds: m.duration_seconds, bytes: null, content_type: m.content_type })),
    source: "highlight",
    profile: { handle: p.handle },
  };
}

export function readMeta(v: unknown): TrendingMeta {
  const o = obj(v);
  const strs = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && s.length > 0) : []);
  const refs = (x: unknown) => (Array.isArray(x) ? x.map(readRef).filter((r): r is TrendingRef => r !== null) : []);
  const tags = (Array.isArray(o.tags) ? o.tags : []).map(readTag).filter((t): t is { slug: string; name: string } => t !== null);
  return {
    countries: strs(o.countries).map((c) => c.toUpperCase()),
    networks: strs(o.networks).map((n) => n.toLowerCase()).filter((n) => NETWORK_RE.test(n)),
    tags,
    models: refs(o.models),
    added_by: refs(o.added_by),
  };
}
