// Trending page model. Pure and client-safe: the page, the walks and scripts/trending-ui-golden.mts read it.
//
// Our character on a reel (the For chip):
//   1. a reel's names = its own `models` when not empty; else its `profile_models`; else the stored profile's `models`;
//   2. each name → the character that carries it (case-insensitive); 3. unknown names are dropped;
//   4. the FIRST name that resolves wins; none → nothing. A profile card's For applies 2–4 to the profile's `models`.
//   The agency's name is NEVER shown.
// The Character filter is different: it picks whose Queued mark and made ✦ badge the tiles speak of.
// DONE-GONE (2026-12-20 — the CRM Trend Hub, contract §8): no Done anywhere. No All · To do · Done tabs (the URL's
// `status` is ignored — TrFilters.status stays, always "all"), no Done tile mark, no Retire, no Done words; the agency's
// `status` / `models_done` and our old source_marks are still read into the rows (isDoneFor, statusOfRow — the server's
// view keeps its code) but nothing shows or filters on them. The "Posted" window is gone too (the URL's `window` is
// ignored — `win` is never set). Queued = a copy for the character still `queued` (absent → never).

import { runShortId } from "@/lib/displayIds";
import { savedOnDate, TEAM_COPY } from "@/lib/team";
import { keysOfItem } from "@/lib/trending/marks";
import type { AccountType, AccountTypeProfile, AccountTypeRef, TrendingCopy, TrendingItem, TrendingProfile, TrendingStats } from "@/lib/trending/types";
import type { LbItem, LbRow } from "@/components/lightbox/lightboxModel";
import type { SavedNote } from "@/lib/saved/note";
import { SAVED_COPY, entryMedia, pictureRef, type SavedEntryFile } from "@/lib/saved/model";
import { trendingMediaId } from "@/lib/mediaIds";
import { HUB_NO_CONNECTION, isHubNoConnection } from "@/lib/trending/hubCalls";
import { trendingNowScore, trendingScore } from "@/lib/trending/libraryViral";
import { isMadeFor, type MadeById } from "@/lib/trending/made";
import { compareTypes, typeChoicesOf, typeIdsOf, type TypeChoice } from "@/lib/trending/typeChoices";

// ── copy ──
export const TR_COPY = {
  // the page's name — the header's first segment
  trending: "Trending Hub",
  profiles: "Profiles",
  views: "Trending or profiles",
  // the row's controls
  type: "Type",
  reels: "Reels",
  carousels: "Carousels",
  region: "Region",
  allRegions: "All regions",
  all: "All",
  network: "Network",
  allNetworks: "All networks",
  tags: "Tags",
  allTags: "All tags",
  tagsTip: "Tags (multi)",
  character: "Character",
  allCharacters: "All characters",
  characterTip: "Character · whose Queued mark and made ✦ badge the tiles show",
  addedBy: "Added by",
  addedToTrending: "Added to the Trending Hub by",
  addedByTip: "Who submitted the trend",
  anyone: "Anyone",
  followedProfiles: "Followed profiles",
  followedProfile: (handle: string) => `Followed profile @${handle.replace(/^@/, "")}`,
  /** a Tags dropdown with several picked ("#grwm +2") */
  tagsMore: (first: string, more: number) => (more > 0 ? `${first} +${more}` : first),
  // Select (the toggle)
  select: "Select",
  selectDone: "Done",
  /** Done's tooltip (the set bar — leaves Select mode) */
  leaveSelectTip: "Leave Select mode (esc)",
  // Select mode and the set bar
  selected: (n: number, hidden = 0) => `${n.toLocaleString("en-US")} selected${hidden > 0 ? ` · ${hidden.toLocaleString("en-US")} hidden` : ""}`,
  selectNone: "Click reels to select them",
  selectNonePhone: "Tap reels to select them",
  selectAll: (n: number) => `Select all ${n.toLocaleString("en-US")}`,
  clear: "Clear",
  /** the set's ids, one a line; "Copied" for 1.4 s — the lightbox's Copy id words (lightboxModel LB_COPY) */
  copyIds: "Copy ids",
  copyIdsTip: "Copy the selected reels' ids, one per line — paste them to Claude (get_trending_item takes them)",
  copied: "Copied",
  copySet: (n: number) => (n > 0 ? `Copy ${n.toLocaleString("en-US")} ${n === 1 ? "reel" : "reels"}…` : "Copy…"),
  selectTile: (handle: string) => `Select ${handle}`,
  unselectTile: (handle: string) => `Unselect ${handle}`,
  count: (n: number, type: TrType = "reel") => `${n.toLocaleString("en-US")} ${type === "carousel" ? (n === 1 ? "carousel" : "carousels") : n === 1 ? "reel" : "reels"}`,
  profilesCount: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "profile" : "profiles"}`,
  // header row 1
  /** DONE-GONE: no "· n recreated" (it counted Done marks) */
  meta: (tracked: number) => `${tracked.toLocaleString("en-US")} reels tracked this week`,
  profilesMeta: (n: number) => `${n.toLocaleString("en-US")} profiles the agency follows`,
  // the tile
  queued: "Queued",
  queuedTip: (run: string, name: string | null) => (name ? `Queued in run ${run}, for ${name}` : `Queued in run ${run}`),
  openOriginal: "Open original",
  openSlide: (n: number, total: number) => `Open slide ${n} of ${total}`,
  downloadOriginal: "Download original",
  openTile: (handle: string) => `Open ${handle}`,
  forTip: (name: string) => `For ${name}`,
  /** the tile's bookmark — the reel sits in one (or more) of the user's Saved folders */
  savedTip: (n: number) => (n > 1 ? `Saved in ${n} folders` : "Saved"),
  // the profile card
  forLine: (name: string) => `For ${name}`,
  noCharacter: "No character yet",
  openLibrary: "Open library",
  profileStats: (reels: number, posts: number, check: string | null) =>
    `${reels.toLocaleString("en-US")} ${reels === 1 ? "reel" : "reels"} · ${posts.toLocaleString("en-US")} ${posts === 1 ? "post" : "posts"}${check ? ` · last check ${check}` : ""}`,
  fresh: (n: number) => `+${n} new`,
  // a profile's library
  breadcrumb: "Breadcrumb",
  crumbBack: "Profiles",
  backToProfiles: "Back to Profiles",
  crumbStats: (reels: number, posts: number) => `· ${reels.toLocaleString("en-US")} reels · ${posts.toLocaleString("en-US")} posts`,
  libStats: (reels: number, posts: number) => `${reels.toLocaleString("en-US")} reels · ${posts.toLocaleString("en-US")} posts`,
  library: "Library",
  posts: "Posts",
  highlights: "Highlights",
  highlightsHint: "Highlights hold videos only.",
  instagramOnly: "Instagram only",
  // the phone
  filter: "Filter",
  closeFilter: "Close the filter",
  /** "For Elena/Valentine · 20 reels" · "For all characters · 20 reels" (DONE-GONE: no Status word) */
  summary: (character: string | null, n: number, type: TrType = "reel") => `For ${character ?? "all characters"} · ${TR_COPY.count(n, type)}`,
  /** the library's: "Elena/Valentine · 6" */
  libSummary: (character: string | null, n: number) => `${character ?? "All characters"} · ${n.toLocaleString("en-US")}`,
  // the engagement (the agency CRM's numbers — TrendingStats) and the Sort
  sort: "Sort",
  sortTip: "Sort · reels without the number go last",
  /** a library's and All content's `newest` (the Trending tab names it « Recently added ») */
  sortNewest: "Newest",
  /** 2026-12-07 (Adam — the CRM's Trend Hub words): the Trending tab's `newest` and its new `latest` */
  sortAdded: "Recently added",
  sortLatest: "Latest",
  sortViews: "Most viewed",
  sortLikes: "Most liked",
  sortTrending: "Trending",
  /** the Trending sort's hint (TB3 — Adam: short, one line); the same while it falls back to views per hour */
  sortTrendingTip: "Hottest reels of all time",
  /** TH-AC2 (2026-12-06 — the CRM's words): « Trending now » first, then Trending named « Trending (all time) » —
   *  a library's, All content's and (2026-12-07) the Trending tab's Sort */
  sortTrendingNow: "Trending now",
  sortTrendingAll: "Trending (all time)",
  sortTrendingNowTip: "Hottest reels right now",
  sortLatestTip: "Newest posted on the network first",
  sortAddedTip: "Last added to the Trending Hub first",
  sortViewsTip: "Most views first",
  sortLikesTip: "Most likes first",
  /** All content's extra sort (TH-AC1) — the oldest posted first */
  sortOldest: "Oldest",
  // Followed profiles › Profiles ∣ All content (TH-AC1)
  followedSwitch: "Profiles or all content",
  allContent: "All content",
  profilesModeTip: "The followed profiles, one card each",
  allContentTip: "Every Reels or post of the followed profiles shown, in one grid",
  /** the card's profile chip (avatar · network · @handle) → that profile's library */
  openProfileLibrary: (handle: string) => `Open @${handle.replace(/^@/, "")}'s library`,
  /** the route answered 503: this server has no stored feed (local dev on the agency source) */
  contentUnavailable: "All content isn't available on this server.",
  contentNothing: (kind: "reels" | "posts") => (kind === "posts" ? "No posts from these profiles yet" : "No Reels from these profiles yet"),
  /** All content, its filters showing less than a page: how far the list has been read — on its way, then stopped at
   *  what it reads by itself, with the way on */
  searching: (read: number, total: number) => `Looking through ${total.toLocaleString("en-US")} · ${read.toLocaleString("en-US")} so far…`,
  searchedSoFar: (read: number, total: number) => `Looked through ${read.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`,
  searchFurther: "Search further",
  // the OFM tile preview (?tile=ofm)
  postedTip: (day: string) => `Posted ${day}`,
  addedTip: (day: string) => `Added ${day}`,
  sound: "Sound",
  mute: "Mute",
  unmute: "Unmute",
  statViews: "Views",
  statLikes: "Likes",
  statComments: "Comments",
  statShares: "Shares",
  statSaves: "Saves",
  statEngagement: "Engagement",
  statFollowers: "Followers",
  statPerFollower: "Views ÷ followers",
  statPosted: "Posted",
  /** the tile's line's tooltip: "12,345 views · 1,234 likes · 56 comments" (the known ones) */
  statsTip: (s: { views: number | null; likes: number | null; comments: number | null }) =>
    [
      s.views !== null ? `${s.views.toLocaleString("en-US")} views` : "",
      s.likes !== null ? `${s.likes.toLocaleString("en-US")} likes` : "",
      s.comments !== null ? `${s.comments.toLocaleString("en-US")} comments` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  // not drawn (the Feed's empty words)
  nothing: "Nothing here",
  reload: "Reload",
  // Account types
  accountTypes: "Account types",
  viewsAll: "Trending Hub, profiles or account types",
  /** the meta line: "21 account types · 96 accounts" */
  typesMeta: (types: number, accounts: number) =>
    `${types.toLocaleString("en-US")} account ${types === 1 ? "type" : "types"} · ${accounts.toLocaleString("en-US")} ${accounts === 1 ? "account" : "accounts"}`,
  typesCount: (n: number) => `${n.toLocaleString("en-US")} account ${n === 1 ? "type" : "types"}`,
  /** a block's header: "{n} accounts · {reels} reels" (the spec: "number of accounts, total reels") */
  typeStats: (accounts: number, reels: number) =>
    `${accounts.toLocaleString("en-US")} ${accounts === 1 ? "account" : "accounts"} · ${reels.toLocaleString("en-US")} ${reels === 1 ? "reel" : "reels"}`,
  country: "Country",
  allCountries: "All countries",
  model: "Model",
  allModels: "All models",
  modelTip: "Model · the account types its model uses",
  search: "Search",
  searchPlaceholder: "Name or @handle",
  accountType: "Account type",
  allAccountTypes: "All account types",
  accountTypeTip: "Account type · the agency's category of accounts",
  removed: "removed",
  removedTip: "Removed from the agency's page — kept in this account type",
  downloading: "downloading",
  notFollowed: "not followed",
  notFollowedTip: "Not followed yet — no reel or post history to open",
  notion: "Notion ↗",
  openType: (name: string) => `Open ${name}`,
  closeType: (name: string) => `Close ${name}`,
  openAccount: (handle: string) => `Open @${handle.replace(/^@/, "")}'s library`,
  typeTag: (name: string) => `Account type ${name}`,
  /** the owners' favorite account types (starred in the agency's CRM, first in every list) */
  favorites: "Favorites",
  favoriteTip: "Favorite account type · chosen in the agency's CRM, listed first",
  favoriteRow: (name: string) => `${name} · favorite account type, chosen in the agency's CRM`,
  typeTagFav: (tip: string) => `${tip} (favorite)`,
  /** an AI suggestion not confirmed yet (contract §8 `pending` — the CRM's violet ✨ AI chip, its words) */
  aiChip: "AI",
  aiChipTip: "Sorted by AI, not confirmed yet",
  typeTagAi: (name: string) => `Account type ${name} — sorted by AI, not confirmed yet`,
  /** an opened account type's view: its accounts ∣ its All content (the CRM's « View » segment) */
  typeView: "View",
  typeAccounts: "Accounts",
  typeContentTip: (name: string) => `Every Reels or post of the accounts in ${name}, in one grid`,
  /** a followed profile ready and active with 0 Reels and 0 posts (the CRM's words, trends-profiles) */
  nothingPublic: (network: string) =>
    network === "tiktok" ? "No public videos or photo posts on this TikTok account — check the handle" : "No public Reels or posts on this Instagram account — check the handle",
  nothingPublicTip:
    "The provider answered and the account page reads fine, but it has nothing public to download (its videos may be hidden or deleted). Checked again at each run: new content is picked up automatically.",  noTypes: "No account types yet",
  nothingMatches: "Nothing matches",
  // an edit sent to Trend Hub without a live connection — the route's 428 { code: "no_hub_connection" }. The toast says
  // the words; its action "Settings" opens the box.
  hubConnect: HUB_NO_CONNECTION.error,
  hubConnectAction: "Settings",
  hubConnectHref: HUB_NO_CONNECTION.href,
} as const;

/** a failed edit's error → the toast it shows when it is the 428 "no connection" (null = another refusal: the
*  caller's own words) */
export function hubRefusalToast(e: unknown): { title: string; action: { label: string; href: string } } | null {
  return isHubNoConnection(e) ? { title: TR_COPY.hubConnect, action: { label: TR_COPY.hubConnectAction, href: TR_COPY.hubConnectHref } } : null;
}

/** the platforms drawn as logos (never the word on a tile) */
export type Platform = "instagram" | "tiktok";
export const PLATFORMS: readonly Platform[] = ["instagram", "tiktok"];
export const PLATFORM_NAME: Record<Platform, string> = { instagram: "Instagram", tiktok: "TikTok" };
/** the platform glyphs (24 px viewBox, stroke) */
export const PLATFORM_PATH: Record<Platform, string> = {
  instagram: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z M17.2 6.8v.01",
  tiktok: "M14 3v11.3a3.3 3.3 0 1 1-3.3-3.3 M14 3c.5 2.6 2.4 4.4 5 4.6",
};
export const platformOf = (network: string): Platform | null => (network === "instagram" || network === "tiktok" ? network : null);
/** the Network control's order as drawn: All · TikTok · Instagram */
export const NETWORK_ORDER: readonly Platform[] = ["tiktok", "instagram"];
/** off = the speaker with an ×, on = with two waves */
export const SPEAKER_PATH = {
  on: "M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a7.5 7.5 0 0 1 0 11",
  off: "M4 9.5h4l5-4v13l-5-4H4z M17 9.5l5 5 M22 9.5l-5 5",
} as const;

/** the region names, else the browser's English name for the code, else the code */
const RG: Record<string, string> = { US: "United States", FR: "France", UK: "United Kingdom", GB: "United Kingdom", DE: "Germany", BR: "Brazil" };
export function regionName(code: string): string {
  const c = code.trim().toUpperCase();
  if (!c) return "";
  if (RG[c]) return RG[c];
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(c) ?? c;
  } catch {
    return c;
  }
}

/** a region code's flag emoji ("US" → 🇺🇸; "UK" is GB's flag); "" when the code is not two letters */
export function regionFlag(code: string): string {
  let c = code.trim().toUpperCase();
  if (c === "UK") c = "GB";
  if (!/^[A-Z]{2}$/.test(c)) return "";
  return String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}
/** "US 🇺🇸" — the code with its flag after it, as the filters and tiles show it */
export function regionTag(code: string): string {
  const f = regionFlag(code);
  return f ? `${code} ${f}` : code;
}

/** "4.1M" · "986K" · "512" */
export function countShort(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(Math.round(n));
}

/** m:ss ("0:15") */
export const clock = (sec: number): string => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** the original's host, as the tile shows it ("instagram.com"); "" when the URL does not parse */
export function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** "1 h" · "7 h" · "1 d" · "12 min" · "now" — the card's `last check {age}` */
export function ageShort(iso: string | null | undefined, now: number): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  const d = Math.max(0, now - t);
  if (d < 60_000) return "now";
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} min`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)} h`;
  return `${Math.floor(d / 86_400_000)} d`;
}

/** the library tile's date, "2026-10-13" (the UTC day the agency gives) */
export const dateOf = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : "");

// ── our characters and the resolution rule ──────────────────────────────────────────────────────────────────────────
export type OurCharacter = { id: string; name: string; avatar: string | null; agencyNames: string[] };

/** The characters read (fetchCharacters' shape, or anything with id / name / avatar / agency_names) → ours, in order.
 *  agency_names absent (the column / the read not there yet) → the name stands in (marks.ts agencyNamesOf). */
export function ourCharactersOf(list: readonly { id: string; name: string; avatar?: string | null; agency_names?: unknown }[]): OurCharacter[] {
  return list.map((c) => {
    const names = Array.isArray(c.agency_names) ? c.agency_names.filter((n): n is string => typeof n === "string") : [c.name];
    return { id: c.id, name: c.name, avatar: c.avatar ?? null, agencyNames: names.map((n) => n.trim()).filter(Boolean) };
  });
}

/** the phone's short name ("Elena" for "Elena/Valentine") */
export const shortName = (name: string): string => name.split("/")[0].trim() || name;

/** lower-cased agency name → the character carrying it (the first in the list order, should two ever claim one) */
export function agencyIndex(chars: readonly OurCharacter[]): Map<string, OurCharacter> {
  const m = new Map<string, OurCharacter>();
  for (const c of chars) for (const n of c.agencyNames) if (!m.has(n.toLowerCase())) m.set(n.toLowerCase(), c);
  return m;
}

/** Steps 2–4: the first name that maps to a character, or null. */
export function resolveNames(names: readonly string[] | undefined, index: Map<string, OurCharacter>): OurCharacter | null {
  for (const n of names ?? []) {
    const hit = index.get(n.trim().toLowerCase());
    if (hit) return hit;
  }
  return null;
}

/** the stored profiles by `network:handle` (lower case) and by the handle alone (first one wins) */
export type ProfileIndex = Map<string, TrendingProfile>;
export function profileIndex(profiles: readonly TrendingProfile[] | null | undefined): ProfileIndex {
  const m: ProfileIndex = new Map();
  for (const p of profiles ?? []) {
    const h = p.handle.toLowerCase();
    if (!m.has(`${p.network}:${h}`)) m.set(`${p.network}:${h}`, p);
    if (!m.has(h)) m.set(h, p);
  }
  return m;
}
const handleOf = (it: Pick<TrendingItem, "author_handle" | "profile">): string => (it.profile?.handle ?? it.author_handle).replace(/^@/, "").toLowerCase();
export function profileOfItem(it: Pick<TrendingItem, "author_handle" | "profile" | "network">, profiles: ProfileIndex): TrendingProfile | null {
  const h = handleOf(it);
  return profiles.get(`${it.network}:${h}`) ?? profiles.get(h) ?? null;
}

/** Step 1: a reel's names — its own, else its profile's (the reel's copy, else the stored profile's). */
export function namesOfReel(it: Pick<TrendingItem, "models" | "profile_models" | "author_handle" | "profile" | "network">, profiles: ProfileIndex): string[] {
  if (it.models.length) return it.models;
  if (it.profile_models?.length) return it.profile_models;
  return profileOfItem(it, profiles)?.models ?? [];
}

export const characterOfReel = (it: TrendingItem, index: Map<string, OurCharacter>, profiles: ProfileIndex): OurCharacter | null =>
  resolveNames(namesOfReel(it, profiles), index);
export const characterOfProfile = (p: Pick<TrendingProfile, "models">, index: Map<string, OurCharacter>): OurCharacter | null =>
  resolveNames(p.models, index);

// ── recreated (our done marks) ──────────────────────────────────────────────────────────────────────────────────────
/** a source_marks row as the page reads it (select-own RLS) */
export type MarkLite = { source_key: string; character_id: string; run_id: string | null; marked_at: string; handle?: string | null; network?: string | null };

export function marksIndex(rows: readonly MarkLite[]): Map<string, MarkLite[]> {
  const m = new Map<string, MarkLite[]>();
  for (const r of rows) {
    const l = m.get(r.source_key) ?? [];
    l.push(r);
    m.set(r.source_key, l);
  }
  return m;
}

export type Recreated = { done: boolean; run: string | null };
/** done_for's rule (marks.ts doneForItems): a mark on any key of the reel, or our agency name in its models_done; the
 *  run = the newest mark that names one (its short id). Nothing shows it since DONE-GONE (2026-12-20). */
export function recreatedOf(it: Pick<TrendingItem, "id" | "original_url" | "models_done">, marks: Map<string, MarkLite[]>, index: Map<string, OurCharacter>): Recreated {
  const mine = keysOfItem(it).flatMap((k) => marks.get(k) ?? []);
  const run = [...mine].filter((m) => m.run_id).sort((a, b) => b.marked_at.localeCompare(a.marked_at))[0]?.run_id ?? null;
  const done = mine.length > 0 || it.models_done.some((n) => index.has(n.trim().toLowerCase()));
  return { done, run: run ? runShortId(run) : null };
}

// ── one reel as the page shows it ───────────────────────────────────────────────────────────────────────────────────
export type ReelRow = {
  item: TrendingItem;
  /** our character the reel is scouted for (the For chip) */
  character: OurCharacter | null;
  recreated: Recreated;
  /** our marks on it (any of its keys) */
  mine: MarkLite[];
  /** views: the CRM's `stats.views`, else a legacy `views` on the item; null = not known (the lightbox leaves the row out) */
  views: number | null;
  /** the agency CRM's engagement numbers (TrendingStats, `views` folded in as above); null = none known */
  stats?: TrendingStats | null;
  /** one slide of a carousel as its own row (slideRowsOf): the post's id, the slide's 0-based index, the post's count */
  slideOf?: { post: string; index: number; of: number };
  /** HD1: made from (its ✦ badge shows) — the characters it was made for ("" = none named); absent = not made */
  made?: readonly string[];
};

/** Trending's Carousels: every slide its own tile — a carousel becomes one row per slide, the row's item id the
 *  picture's address `<id>#<n>` (1-based, Saved's pictureRef: Select, Save to, Copy ids take it as it is), its media
 *  that one slide, `slideOf` where it came from. A reel (or a one-slide post) passes through. */
export function slideRowsOf(rows: readonly ReelRow[]): ReelRow[] {
  return rows.flatMap((r) =>
    r.item.type === "carousel" && r.item.media.length > 1
      ? r.item.media.map((m, i) => ({ ...r, item: { ...r.item, id: pictureRef(r.item.id, i), media: [m] }, slideOf: { post: r.item.id, index: i, of: r.item.media.length } }))
      : [r],
  );
}
/** a slide row's lightbox key — the walk's `<id>` / `<id>#<index>` (0-based, lbItemOf); any other row its own id */
export const lbKeyOfRow = (r: ReelRow): string => (r.slideOf ? (r.slideOf.index ? `${r.slideOf.post}#${r.slideOf.index}` : r.slideOf.post) : r.item.id);

const NO_STATS: TrendingStats = { views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null };
/** an item's engagement: its `stats` (the CRM's), the legacy top-level `views` filling a missing views; null = nothing
 *  known. The engagement rate is the CRM's, else (likes + comments + shares + saves) / views when all are known. */
export function statsOfItem(item: Pick<TrendingItem, "stats">): TrendingStats | null {
  const v = (item as { views?: unknown }).views;
  const legacy = typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  const s = item.stats ?? null;
  if (!s && legacy === null) return null;
  const base: TrendingStats = s ?? NO_STATS;
  const views = base.views ?? legacy;
  const parts = [base.likes, base.comments, base.shares, base.saves];
  const rate =
    base.engagement_rate ??
    (views !== null && views > 0 && parts.every((x) => x !== null) ? Math.round((parts.reduce<number>((a, x) => a + (x ?? 0), 0) / views) * 10_000) / 10_000 : null);
  return { ...base, views, engagement_rate: rate };
}
/** "4.2%" (a fraction → a percent, one decimal; two under 1 %) */
export const percentOf = (rate: number): string => `${(rate * 100).toFixed(rate < 0.01 ? 2 : 1)}%`;
/** views ÷ followers: "2.4×" (one decimal under 10, none past it); null when either is unknown or 0 */
export function perFollowerOf(s: Pick<TrendingStats, "views" | "followers"> | null): string | null {
  if (!s || s.views === null || !s.followers) return null;
  const r = s.views / s.followers;
  return `${r < 10 ? r.toFixed(1) : Math.round(r).toLocaleString("en-US")}×`;
}
// one formatter for the page (RG1): toLocaleDateString builds one per call
const DAY_UTC = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "3 Dec 2026" (UTC); "" when the date does not parse */
export function dayOf(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  return DAY_UTC.format(t);
}
/** the lightbox's engagement rows, in order — a number not known is left out */
export function statRowsOf(s: TrendingStats | null): LbRow[] {
  if (!s) return [];
  const rows: LbRow[] = [];
  const count = (label: string, n: number | null) => {
    if (n !== null) rows.push({ label, value: countShort(n) });
  };
  count(TR_COPY.statViews, s.views);
  count(TR_COPY.statLikes, s.likes);
  count(TR_COPY.statComments, s.comments);
  count(TR_COPY.statShares, s.shares);
  count(TR_COPY.statSaves, s.saves);
  if (s.engagement_rate !== null) rows.push({ label: TR_COPY.statEngagement, value: percentOf(s.engagement_rate) });
  count(TR_COPY.statFollowers, s.followers);
  const pf = perFollowerOf(s);
  if (pf) rows.push({ label: TR_COPY.statPerFollower, value: pf });
  const posted = dayOf(s.posted_at);
  if (posted) rows.push({ label: TR_COPY.statPosted, value: posted });
  return rows;
}
/** a row's engagement as known: its stats, else its bare views */
const rowStats = (r: Pick<ReelRow, "views" | "stats">): TrendingStats | null => r.stats ?? (r.views !== null ? { ...NO_STATS, views: r.views } : null);

export function reelRowsOf(
  items: readonly TrendingItem[],
  chars: readonly OurCharacter[],
  profiles: readonly TrendingProfile[] | null,
  marks: readonly MarkLite[],
  made?: MadeById,
): ReelRow[] {
  const index = agencyIndex(chars);
  const pi = profileIndex(profiles);
  const mi = marksIndex(marks);
  return items.map((item) => {
    const st = statsOfItem(item);
    return {
      item,
      character: characterOfReel(item, index, pi),
      recreated: recreatedOf(item, mi, index),
      mine: keysOfItem(item).flatMap((k) => mi.get(k) ?? []),
      views: st?.views ?? null,
      stats: st,
      ...(made?.[item.id]?.length ? { made: made[item.id] } : {}),
    };
  });
}

const lower = (s: string) => s.trim().toLowerCase();

/** Done for `c` (see the header); `c` null = done for any of ours (marks, the mirror — never a settled copy). */
export function isDoneFor(r: ReelRow, c: OurCharacter | null): boolean {
  // Done is set by hand only — a settled copy never counts
  if (!c) return r.recreated.done;
  if (r.item.status === "done") return true;
  if (r.mine.some((m) => m.character_id === c.id)) return true;
  const names = new Set(c.agencyNames.map(lower));
  return r.item.models_done.some((n) => names.has(lower(n)));
}

/** the copy still queued for `c` (any of ours under All characters), newest first in the list's order */
export function queuedFor(r: ReelRow, c: OurCharacter | null): TrendingCopy | null {
  return (r.item.copies ?? []).find((x) => x.status === "queued" && (!c || x.character_id === c.id)) ?? null;
}


/** Status per character (trending-filters.json; HD1): To do = not yet made for the chosen one; Done = marked Done or
 *  retired (by hand) or made (its ✦ badge — `made`). Under All characters: retired, any of our Done marks, or made for
 *  anyone. */
export const statusOfRow = (r: ReelRow, c: OurCharacter | null): "todo" | "done" =>
  (c ? isDoneFor(r, c) : r.item.status === "done" || r.recreated.done) || isMadeFor(r.made, c?.id ?? null) ? "done" : "todo";

export type TileMark = { kind: "queued"; tip: string } | null;
/** The mark bottom-right: Queued while a copy for the character is queued — "Queued in run a41c, for Elena/Valentine".
 *  DONE-GONE (2026-12-20): no Done mark any more. */
export function markOf(r: ReelRow, c: OurCharacter | null, chars: readonly OurCharacter[]): TileMark {
  const q = queuedFor(r, c);
  // the run named is the batch's (the History row's batch_id), else the copy's own run
  if (q) return { kind: "queued", tip: TR_COPY.queuedTip(runShortId(q.batch_id || q.run_id), (c ?? chars.find((x) => x.id === q.character_id))?.name ?? null) };
  return null;
}

/** The phone caption's second line: "For Elena/Valentine" — "" without a character. DONE-GONE (2026-12-20): no
 *  "recreated" words (they read the Done marks); the making Status (our copies) is the lightbox's Details row. */
export function statusOf(r: Pick<ReelRow, "character">): string {
  return r.character ? TR_COPY.forLine(r.character.name) : "";
}

/** The lightbox's Trending variant item: Info = Platform, Region, Views, Status, Tags — each its own field; a field
*  the feed does not carry is left out. A post's slide carries `post` ({ id, index 0-based, of }) — the picture
*  Save to… / Do manually act on (the key: the bare id for the first, "#<index>" past it). */
export function lbItemOf(r: ReelRow, tagName: (slug: string) => string = (s) => s, slide = 0): LbItem {
  // a carousel is one lightbox item per slide (key "<id>#<n>" past the first, n = the 0-based index — the tile opens the
  // first; the key is the walk's, never an address: the address of a picture is pictureRef's 1-based "<id>#<n>")
  const m = r.item.media[slide] ?? r.item.media[0];
  const slides = r.item.type === "carousel" ? r.item.media.length : 1;
  const at = r.item.media[slide] ? slide : 0;
  const pf = platformOf(r.item.network);
  const info: LbRow[] = [
    { label: "Platform", value: pf ? PLATFORM_NAME[pf] : r.item.network, ...(pf ? { glyph: PLATFORM_PATH[pf] } : {}) },
    ...(r.item.country ? [{ label: TR_COPY.region, value: `${regionName(r.item.country)} ${regionFlag(r.item.country)}`.trim() }] : []),
    ...statRowsOf(rowStats(r)),
    ...(r.item.tags.length ? [{ label: TR_COPY.tags, value: r.item.tags.map((t) => `#${tagName(t).replace(/^#/, "")}`).join(" ") }] : []),
  ];
  const ar = m && m.width > 0 && m.height > 0 ? m.width / m.height : 9 / 16;
  return {
    key: slide ? `${r.item.id}#${slide}` : r.item.id,
    url: m?.url ?? "",
    video: (m?.kind ?? "video") === "video",
    ar,
    ratio: "9:16",
    id: r.item.id,
    // MI1: the stored id — the post, or "<id>#<n>" for one picture of a carousel (a slide row's id already is one)
    dbId: trendingMediaId(r.item.id, at, slides),
    name: r.item.author_handle,
    sub: slides > 1 ? `On Trending Hub · ${slide + 1}/${slides}` : "On Trending Hub",
    seconds: m?.duration_seconds ?? 0,
    sources: [],
    info,
    file: { type: m?.kind === "image" ? "JPG" : "MP4", bytes: m?.bytes ?? null },
    link: r.item.original_url ? { href: r.item.original_url, external: true } : null,
    thumb: m?.url ?? null,
    // the reel's own still (the agency's poster): the stage and the strips never probe the mp4
    ...(m?.poster_url ? { poster: m.poster_url } : {}),
    caption: {
      glyph: pf ? PLATFORM_PATH[pf] : null,
      platform: pf ? PLATFORM_NAME[pf] : r.item.network,
      handle: r.item.author_handle,
      views: r.views !== null ? countShort(r.views) : null,
      avatar: r.character?.avatar ?? null,
      status: statusOf(r),
    },
    ...(r.item.type === "carousel" && r.item.media.length ? { post: { id: r.item.id, index: at, of: r.item.media.length } } : {}),
  };
}

// ── a picture saved by itself (the Saved tab's entry) ──
/** a picture entry's lightbox key: "pic:" + its address — never a whole post's slide key ("<id>" / "<id>#<index>"), so the
*  post and its picture, both in one folder, open apart */
export const PIC_KEY = "pic:";
export const pictureLbKey = (postId: string, index: number): string => `${PIC_KEY}${pictureRef(postId, index)}`;
/** a lightbox key → the Saved entry it belongs to: a picture's address ("<id>#<n>"), else the post / reel id (a whole
 *  post's slides all belong to it) */
export const entryOfLbKey = (key: string): string => (key.startsWith(PIC_KEY) ? key.slice(PIC_KEY.length) : key.split("#")[0]);
/** a Saved entry's tile id → the key its lightbox opens on (a picture: its own item; a post / reel: its first) */
export const lbKeyOfEntry = (entryId: string): string => (entryId.includes("#") ? `${PIC_KEY}${entryId}` : entryId);

/** the lightbox items of a Saved entry: a whole post walks its slides (as Trending does), a reel is one; a PICTURE
 *  (`slide` 0-based) is that ONE slide — keyed pictureLbKey, its id the address ("<id>#<n>" — Copy id hands it to the
 *  MCP), its Info rows led by "Picture 2 of 7 in the post". SV2b: `file` = the picture's own stored file (the list's
 *  entry.file — saved/model entryMedia): the stage, the thumb and Download show IT, whatever media[slide] holds now (a
 *  post re-sent reordered or shortened); `post.index` stays the picture saved. Without a file: as before. */
export function lbItemsOfEntry(r: ReelRow, slide: number | null, tagName: (slug: string) => string = (s) => s, file: SavedEntryFile | null = null): LbItem[] {
  if (slide === null) return r.item.type === "carousel" && r.item.media.length > 1 ? r.item.media.map((_, i) => lbItemOf(r, tagName, i)) : [lbItemOf(r, tagName)];
  const x = lbItemOf(r, tagName, slide);
  const of = r.item.media.length;
  const one = { ...x, key: pictureLbKey(r.item.id, slide), id: pictureRef(r.item.id, slide), info: [{ label: SAVED_COPY.pictureRow, value: SAVED_COPY.pictureOf(slide + 1, of) }, ...x.info] };
  const f = file ? entryMedia({ item: { media: [] }, slide: 0, file }) : null;
  if (!f) return [one];
  // the pinned file: the post's media[slide] may be another picture now (or none) — only its size facts when it is there
  const m = r.item.media[slide];
  const pinned: LbItem = {
    ...one,
    url: f.url,
    video: f.kind === "video",
    thumb: f.url,
    seconds: f.kind === "video" ? (m?.duration_seconds ?? 0) : 0,
    file: { type: f.kind === "image" ? "JPG" : "MP4", bytes: m && m.kind === f.kind ? (m.bytes ?? null) : null },
    ...(one.post ? { post: { ...one.post, index: slide } } : {}),
  };
  // the agency's poster is of media[slide], not of the file: the file's own still, else derived
  if (f.kind === "video" && f.poster_url) pinned.poster = f.poster_url;
  else delete pinned.poster;
  return [pinned];
}

// ── the tile ──
export type ReelTile = {
  platform: Platform | null;
  platformName: string;
  /** the region code top-left */
  region: string;
  /** top-right: "0:15", a carousel's "1/4"; null when the feed gives no length */
  corner: string | null;
  carousel: boolean;
  /** our character's chip (Trending only — the library is one profile, one character) */
  chip: { name: string; avatar: string | null; tip: string } | null;
  /** who added the trend and when, the small tag right of the region code ("Adam" · "@handle", "27 Nov"; the tip is the
   *  full label) — Trending and Saved, not a profile's library; `trending` = the Trending mark before the name (Saved:
   *  the person who brought the reel into the Trending Hub, beside the bookmark tag of who saved it; Bartolic 2026-12-03) */
  by: { name: string; date: string; tip: string; trending?: boolean } | null;
  /** Saved only: who saved it into the folder and when (team mode), a bookmark tag bottom-left beside the network glyph —
   *  a different fact from `by` (who brought the trend into the app) */
  savedBy?: { name: string; date: string; tip: string } | null;
  /** SN1, Saved only: what is asked for from this content (the note on its save) */
  note?: SavedNote | null;
  mark: TileMark;
  handle: string;
  href: string | null;
  host: string;
  caption: string;
  date: string;
  /** the media button's label (`Open @handle`) */
  aria: string;
  /** how many of the user's Saved folders hold it (0 = none — no bookmark) */
  saved: number;
  /** the engagement line under the tile (play · heart · bubble glyphs, compact numbers — a number not known is left
   *  out); null = none known */
  stats: { views: string | null; likes: string | null; comments: string | null; tip: string } | null;
  /** the OFM tile preview's facts (`?tile=ofm` — the page draws them only then) */
  ofm: OfmTile;
};
/** The OFM tile preview (2026-12-05, Adam: "like OFM Pro's"): what it overlays on the media besides `stats`.
 *  `posted` = postedAtOf (ISO — the view says "1 day ago" against its clock), `postedReal` = the network's date (else
 *  the day it was added); `multiplier` = "661x" from the CRM's `stats.viral_multiplier` (null = not sent — no ↗ pill);
 *  `engagement` = "9.4%" (the rate, not drawn on the tile since TB3); `sound` = the CRM's `stats.sound`;
 *  `duration` = "0:05" (a reel's length). `down` (TU1): the multiplier is below 1 — the badge reads ↘ in red (absent
 *  otherwise). */
export type OfmTile = {
  posted: string | null;
  postedReal: boolean;
  multiplier: string | null;
  multiplierTip: string;
  down?: true;
  /** TB2: the badge's colour tier, from the raw multiplier (absent when there is no multiplier) */
  tier?: ViralTier;
  engagement: string | null;
  sound: string | null;
  duration: string | null;
};
/** TB2 (2026-12-05 — Adam): the ↗ / ↘ badge's colour, six tiers read on the RAW multiplier (never the rounded text):
 *  ≥ 10 viral · ≥ 3 trending · ≥ 1.5 good · ≥ 0.7 normal · ≥ 0.3 weak · below poor (green rising, dark glass, red rising) */
export type ViralTier = "viral" | "trending" | "good" | "normal" | "weak" | "poor";
export const VIRAL_TIER_NAME: Record<ViralTier, string> = { viral: "Viral", trending: "Trending", good: "Good", normal: "Normal", weak: "Weak", poor: "Poor" };
/** TB3 (Adam: the badge's hover too long): the badge's whole tooltip — the tier and a few words, no formula */
export const VIRAL_TIER_TIP: Record<ViralTier, string> = {
  viral: "Viral · top performer",
  trending: "Trending · well above usual",
  good: "Good · above usual",
  normal: "Normal · usual level",
  weak: "Weak · below usual",
  poor: "Poor · far below usual",
};
export function viralTier(m: number): ViralTier {
  if (Number.isNaN(m)) return "normal";
  if (m >= 10) return "viral";
  if (m >= 3) return "trending";
  if (m >= 1.5) return "good";
  if (m >= 0.7) return "normal";
  if (m >= 0.3) return "weak";
  return "poor";
}
/** "661x" · "2.4x" · "12x" · "1.2Kx" · "0.4x" · "0.04x" (two decimals below 0.1 — TU1) */
export function multiplierText(m: number): string {
  if (!Number.isFinite(m) || m < 0) return "";
  if (m >= 1_000) return `${countShort(m)}x`;
  if (m < 0.1) return `${(m > 0 ? Math.max(0.01, Math.round(m * 100) / 100) : 0).toString()}x`;
  // below 1 never reads "1x" (0.96 → 0.9x): the ↘ badge must not contradict its number
  if (m < 1) return `${Math.min(0.9, Math.round(m * 10) / 10).toString()}x`;
  return m < 10 ? `${(Math.round(m * 10) / 10).toString()}x` : `${Math.round(m)}x`;
}
/** "just now" · "5 min ago" · "1 hour ago" · "3 hours ago" · "1 day ago" · "2 weeks ago" · "4 months ago" · "1 year ago"; "" when the date does not parse */
export function agoOf(iso: string | null | undefined, now: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const d = Math.max(0, now - t);
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"} ago`;
  if (d < 60_000) return "just now";
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} min ago`;
  if (d < 86_400_000) return n(Math.floor(d / 3_600_000), "hour");
  if (d < 14 * 86_400_000) return n(Math.floor(d / 86_400_000), "day");
  if (d < 60 * 86_400_000) return n(Math.floor(d / (7 * 86_400_000)), "week");
  if (d < 365 * 86_400_000) return n(Math.floor(d / (30 * 86_400_000)), "month");
  return n(Math.floor(d / (365 * 86_400_000)), "year");
}
export function ofmTileOf(r: Pick<ReelRow, "item" | "stats" | "views" | "slideOf">): OfmTile {
  const st = rowStats(r);
  const mult = multiplierOfRow(r);
  const m = r.item.media[0];
  const sec = m?.duration_seconds;
  const posted = postedAtOf(r);
  const mx = mult !== null ? multiplierText(mult) : null;
  const down = !!mx && mult !== null && mult < 1;
  return {
    posted: Number.isFinite(Date.parse(posted)) ? posted : null,
    postedReal: !!r.stats?.posted_at,
    multiplier: mx || null,
    multiplierTip: mx && mult !== null ? VIRAL_TIER_TIP[viralTier(mult)] : "",
    ...(down ? { down: true as const } : {}),
    ...(mx && mult !== null ? { tier: viralTier(mult) } : {}),
    engagement: st?.engagement_rate != null ? percentOf(st.engagement_rate) : null,
    sound: r.stats?.sound ?? null,
    duration: r.item.type !== "carousel" && !r.slideOf && typeof sec === "number" && sec > 0 ? clock(sec) : null,
  };
}
/** `slide` = a picture saved by itself (the Saved tab — 0-based): its corner reads its place, `{slide + 1}/{N}` (the
*  page draws media[slide] on the tile) */
export function tileOf(r: ReelRow, c: OurCharacter | null, chars: readonly OurCharacter[], opts: { phone?: boolean; library?: boolean; slide?: number | null } = {}): ReelTile {
  const pf = platformOf(r.item.network);
  const m = r.item.media[0];
  const carousel = r.item.type === "carousel";
  const sec = m?.duration_seconds;
  const handle = r.item.author_handle.startsWith("@") ? r.item.author_handle : `@${r.item.author_handle}`;
  const at = typeof opts.slide === "number" && opts.slide >= 0 ? opts.slide : 0;
  return {
    platform: pf,
    platformName: pf ? PLATFORM_NAME[pf] : r.item.network,
    region: r.item.country,
    corner: r.slideOf ? `${r.slideOf.index + 1}/${r.slideOf.of}` : carousel ? `${at + 1}/${Math.max(1, r.item.media.length)}` : typeof sec === "number" && sec > 0 ? clock(sec) : null,
    carousel,
    chip: !opts.library && r.character ? { name: opts.phone ? shortName(r.character.name) : r.character.name, avatar: r.character.avatar, tip: TR_COPY.forTip(r.character.name) } : null,
    by: opts.library ? null : addedTagOf(r.item),
    mark: markOf(r, c, chars),
    handle,
    href: r.item.original_url || null,
    host: hostOf(r.item.original_url),
    caption: (r.item.caption ?? "").replace(/\s+/g, " ").trim(),
    date: dateOf(r.item.created_at),
    aria: TR_COPY.openTile(handle),
    saved: Math.max(0, Math.floor(r.item.saved ?? 0)),
    stats: tileStatsOf(rowStats(r)),
    ofm: ofmTileOf(r),
  };
}

/** the tile's engagement line: views, likes, comments (compact); null when none of the three is known */
export function tileStatsOf(s: TrendingStats | null): ReelTile["stats"] {
  if (!s || (s.views === null && s.likes === null && s.comments === null)) return null;
  const c = (n: number | null) => (n === null ? null : countShort(n));
  return { views: c(s.views), likes: c(s.likes), comments: c(s.comments), tip: TR_COPY.statsTip(s) };
}

/** the grid's columns (6 by default; − / + step through 9 · 8 · 7 · 6 · 5 · 4) */
export const TR_COLS = [9, 8, 7, 6, 5, 4] as const;
export const TR_COLS_DEFAULT = 3;

// ── the filters, all in the URL (reference-data/trending-filters.json) ──
/** Reels or Carousels: the agency is asked for one kind at a time, reels by default */
export type TrType = "reel" | "carousel";
export type TrStatus = "todo" | "done" | "all";

/** the Sort. Trending (TB3) = trendingScore — the CRM's `stats.viral_multiplier` nudged by the reel's engagement against
 *  the list's median — high to low; while no loaded reel carries a multiplier, views per hour since posting (sortRows'
 *  `velocity`). « Trending now » (TH-AC2) = that score worn by the reel's age. `latest` = posted on the network (postedAtOf)
 *  newest first; `newest` = added to the Hub (created_at) newest first. TB3 removed Underperforming (TU1) and Best
 *  engagement: an old `sort=underperforming|engagement` reads as Trending. */
export type TrSort = "newest" | "latest" | "trending" | "trending_now" | "views" | "likes";
/** the Trending tab's Sort (2026-12-07 — Adam: the CRM's Trend Hub, same sorts, words and order): Trending now ·
 *  Trending (all time) · Latest · Recently added (the tab's default since 2026-12-12 — TR_DEFAULT_SORT, never in the
 *  URL) · Most viewed · Most liked (`sort=trending_now|trending|latest|views|likes`) */
export const SORT_ORDER: readonly TrSort[] = ["trending_now", "trending", "latest", "newest", "views", "likes"];
export const SORT_WORD: Record<TrSort, string> = {
  trending_now: TR_COPY.sortTrendingNow,
  trending: TR_COPY.sortTrendingAll,
  latest: TR_COPY.sortLatest,
  newest: TR_COPY.sortAdded,
  views: TR_COPY.sortViews,
  likes: TR_COPY.sortLikes,
};
/** each Sort's own tooltip (one short line — TB3) */
export const SORT_TIP: Record<TrSort, string> = {
  trending_now: TR_COPY.sortTrendingNowTip,
  trending: TR_COPY.sortTrendingTip,
  latest: TR_COPY.sortLatestTip,
  newest: TR_COPY.sortAddedTip,
  views: TR_COPY.sortViewsTip,
  likes: TR_COPY.sortLikesTip,
};
/** TH-AC2 (2026-12-06 — Adam, the CRM's 1a9361b): a library's Sort — « Trending now » (the Trending score worn by the
 *  reel's age, `sort=trending_now`) first, then « Trending (all time) » (the value `trending`, still the default), then
 *  Newest · Most viewed · Most liked */
export const LIB_SORT_ORDER: readonly TrSort[] = ["trending_now", "trending", "newest", "views", "likes"];
export const LIB_SORT_WORD: Record<TrSort, string> = { ...SORT_WORD, newest: TR_COPY.sortNewest };
/** TB4 (2026-12-05 — Adam): Trending is a library's (and All content's Reels') default Sort — never in its URL; Newest
 *  is `sort=newest`. An absent `sort` in a library's filters = this default. The Trending tab has its own:
 *  TR_DEFAULT_SORT. */
export const DEFAULT_SORT: TrSort = "trending";
/** RA1 (2026-12-12 — Bartolic: "the recently added should probably be the default view"): the Trending tab (and the
 *  Studio's Trending source, the same Hub) opens on « Recently added » (`newest` = added to the Hub, newest first) —
 *  never in the URL; Trending (all time) is `sort=trending`. An absent `sort` in TrFilters = this default. */
export const TR_DEFAULT_SORT: TrSort = "newest";
/** the Sort the Trending tab's filters ask (absent = TR_DEFAULT_SORT) */
export const trSortOf = (f: Pick<TrFilters, "sort">): TrSort => f.sort ?? TR_DEFAULT_SORT;
/** the URL's `sort`: the removed sorts (TB3) fall back to Trending; anything else unknown → none (the default, Trending) */
export const sortParam = (v: string | null): TrSort | null =>
  v === "newest" || v === "latest" || v === "trending" || v === "trending_now" || v === "views" || v === "likes" ? v : v === "underperforming" || v === "engagement" ? "trending" : null;

/** the posted-date window (internal only since 2026-12-20: the "Posted" filter is gone and the URL's `window` is ignored —
 *  `win` is never set, so inWindow always passes) */
export type TrWindow = "day" | "week" | "month" | "all";
const WINDOW_MS: Record<Exclude<TrWindow, "all">, number> = { day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000 };
/** when the reel went up: the network's posting date (stats.posted_at), else the day it was added (created_at) */
export const postedAtOf = (r: Pick<ReelRow, "item" | "stats">): string => r.stats?.posted_at ?? r.item.created_at;
/** the reel was posted within the window (All = always; a date that does not parse stays in) */
export function inWindow(r: Pick<ReelRow, "item" | "stats">, w: TrWindow | undefined, now: number = Date.now()): boolean {
  if (!w || w === "all") return true;
  const t = Date.parse(postedAtOf(r));
  return !Number.isFinite(t) || now - t <= WINDOW_MS[w];
}

export type TrFilters = {
  type: TrType;
  /** a region code; null = All */
  country: string | null;
  status: TrStatus;
  network: Platform | null;
  /** tag slugs, any of them */
  tags: string[];
  /** whose Status / Done; null = All characters */
  character: string | null;
  /** an added_by id, `profile:@x`, or ADDED_PROFILES (any followed profile — the phone's chip); null = anyone */
  addedBy: string | null;
  /** the order; absent = TR_DEFAULT_SORT (Recently added — RA1) */
  sort?: TrSort;
  /** the posted-date window; absent = All time */
  win?: TrWindow;
};
export const TR_DEFAULTS: TrFilters = { type: "reel", country: null, status: "all", network: null, tags: [], character: null, addedBy: null };
/** the phone's "Followed profiles" chip: any trend a followed profile added (not drawn as a URL value — `added_by=profile`) */
export const ADDED_PROFILES = "profile";

export type LibKind = "reels" | "posts" | "highlights";
/** `sort`: absent = Newest */
export type LibFilters = { kind: LibKind; status: TrStatus; character: string | null; sort?: TrSort; win?: TrWindow };
/** `accountType`: a profile in that account type (its stored `account_types`) — `account_type=<id>`. `q` (US1): the
 *  search, a profile's @handle or name (a leading @ ignored), client-side — `q=`, present only when typed */
export type ProfFilters = { network: Platform | null; country: string | null; character: string | null; accountType?: string | null; q?: string };
/** Account types: `country` (US | FR …), `model` (an agency model name — the URL keeps the agency's spelling), `q` (the
*  search: a type's name or an account's @handle, client-side), `type` (one account type by id — a profile's tag) */
export type TypeFilters = { country: string | null; model: string | null; q: string; type: string | null };

/** Followed profiles › All content (TH-AC1): every Reels (or post) of the followed profiles of the tab's network + Region,
 *  one grid (GET /api/trending/profiles/feed). `network` / `country` are the tab's own (shared with Profiles); the rest
 *  is a library's bar. `sort`: absent = the kind's default (Reels: Trending, as a library — TB4; Posts: Newest) */
export type ContentKind = "reels" | "posts";
/** the route's sorts (lib/trending/feed.ts FeedSort): a library's five (TH-AC2: Trending now first) + Oldest */
export type ContentSort = TrSort | "oldest";
/** `accountType` (2026-12-20): one account type's All content — the CRM feed's `type=<id>` (`account_type=` in the URL) */
export type ContentFilters = { network: Platform | null; country: string | null; kind: ContentKind; status: TrStatus; character: string | null; sort?: ContentSort; win?: TrWindow; accountType?: string | null };

/** `view=content` is All content; a library opened from it comes back with "← All content" */
export type TrView = "reels" | "profiles" | "content" | "types" | "library";
export type TrUrl = {
  view: TrView;
  profile: { handle: string; network?: string } | null;
  tr: TrFilters;
  lib: LibFilters;
  prof: ProfFilters;
  content: ContentFilters;
  types: TypeFilters;
  /** the URL named the character (an id or "all"); else the page's default (the last used) */
  characterGiven: boolean;
  /** `tile=ofm`: the OFM-style tile preview (the numbers overlaid on the media) — only in the URL, present only when on */
  ofm?: true;
  /** `tile=mix`: EN1's tile with OF1's numbers and ↗ on the media (MX1) — only in the URL, present only when on */
  mix?: true;
};

const HANDLE = /^[A-Za-z0-9._-]{1,64}$/;
const NETWORK = /^[a-z0-9_-]{1,24}$/;
const COUNTRY = /^[A-Za-z]{2}$/;
const ID = /^[A-Za-z0-9-]{1,64}$/;
/** an account type's id in the URL: the agency's uuid (lower-cased) or a CRM id `crm:DE:<hex>` (kept as sent — the
 *  shape's ACCOUNT_TYPE_ID_RE); "carousels" never (Trending's own `type`) */
const TYPE_ID = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,99}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const typeIdParam = (v: string): string | null => (TYPE_ID.test(v) && !/^carousels?$/.test(v) ? (UUID.test(v) ? v.toLowerCase() : v) : null);
const platformParam = (v: string | null): Platform | null => (v === "instagram" || v === "tiktok" ? v : null);
const countryParam = (v: string | null): string | null => (v && COUNTRY.test(v) ? v.toUpperCase() : null);

/** The page's URL → its state. `lastCharacter` = the default when the URL names none (localStorage, read after mount). */
export function readTrUrl(sp: URLSearchParams, lastCharacter: string | null = null): TrUrl {
  const handle = (sp.get("profile") ?? "").trim().replace(/^@/, "");
  const pnet = (sp.get("network") ?? "").toLowerCase();
  const profile = HANDLE.test(handle) ? { handle, ...(NETWORK.test(pnet) ? { network: pnet } : {}) } : null;
  const v = sp.get("view") ?? sp.get("scope");
  const view: TrView = profile ? "library" : v === "profiles" ? "profiles" : v === "content" ? "content" : v === "types" ? "types" : "reels";
  const ch = (sp.get("character") ?? "").trim();
  const characterGiven = ch === "all" || ID.test(ch);
  const character = ch === "all" ? null : ID.test(ch) ? ch : lastCharacter;
  const tags = [...new Set(sp.getAll("tag").map((t) => t.trim().replace(/^#/, "").slice(0, 80)).filter(Boolean))];
  const added = (sp.get("added_by") ?? "").trim().slice(0, 120);
  const sort = sortParam(sp.get("sort"));
  // DONE-GONE (2026-12-20): `status` and `window` are ignored (an old link opens on All)
  const tr: TrFilters = {
    // ?type=carousel and ?type=carousels both read as Carousels
    type: /^carousels?$/.test(sp.get("type") ?? "") ? "carousel" : "reel",
    country: countryParam(sp.get("country")),
    status: "all",
    network: view === "reels" ? platformParam(sp.get("network")) : null,
    tags,
    character,
    addedBy: added && added !== "all" ? added : null,
    ...(sort ? { sort } : {}),
  };
  const kind = sp.get("kind");
  const lib: LibFilters = {
    kind: kind === "posts" || kind === "highlights" ? kind : "reels",
    status: "all",
    character,
    // a library offers no « Latest » (LIB_SORT_ORDER) — read as the default
    ...(sort && LIB_SORT_ORDER.includes(sort) ? { sort } : {}),
  };
  const at = (sp.get("account_type") ?? "").trim();
  const ckind: ContentKind = kind === "posts" ? "posts" : "reels";
  const csort = contentSortParam(sp.get("sort"), ckind);
  const content: ContentFilters = {
    network: view === "content" ? platformParam(sp.get("network")) : null,
    country: countryParam(sp.get("country")),
    kind: ckind,
    status: "all",
    character,
    ...(csort ? { sort: csort } : {}),
    // an account type's All content (the CRM feed's `type`) — only when named
    ...(typeIdParam(at) ? { accountType: typeIdParam(at) } : {}),
  };
  const pq = (sp.get("q") ?? "").slice(0, 80);
  const prof: ProfFilters = {
    network: view === "profiles" ? platformParam(sp.get("network")) : null,
    country: countryParam(sp.get("country")),
    character: ch === "all" || !ID.test(ch) ? null : ch,
    // only when named
    ...(typeIdParam(at) ? { accountType: typeIdParam(at) } : {}),
    ...(view === "profiles" && pq ? { q: pq } : {}),
  };
  const model = (sp.get("model") ?? "").trim().slice(0, 80);
  const type = (sp.get("type") ?? "").trim();
  const types: TypeFilters = {
    country: countryParam(sp.get("country")),
    model: model || null,
    q: (sp.get("q") ?? "").slice(0, 80),
    // `type` is Trending's Reels / Carousels too — only an id here (a uuid never reads as "carousels")
    type: view === "types" ? typeIdParam(type) : null,
  };
  const flag = tileFlagOf(sp);
  return { view, profile, tr, lib, prof, content, types, characterGiven, ...(flag === "ofm" ? { ofm: true as const } : flag === "mix" ? { mix: true as const } : {}) };
}

/** Trending's filters → the query string (defaults left out; the character always named once chosen — "all" or the id) */
export function trSearch(f: TrFilters): string {
  const sp = new URLSearchParams();
  if (f.type === "carousel") sp.set("type", "carousels");
  if (f.country) sp.set("country", f.country);
  if (f.status !== "all") sp.set("status", f.status);
  if (f.network) sp.set("network", f.network);
  for (const t of f.tags) sp.append("tag", t);
  sp.set("character", f.character ?? "all");
  if (f.addedBy) sp.set("added_by", f.addedBy);
  if (f.sort && f.sort !== TR_DEFAULT_SORT) sp.set("sort", f.sort);
  if (f.win && f.win !== "all") sp.set("window", f.win);
  return sp.toString();
}
/** Profiles' filters → "view=profiles&…" */
export function profSearch(f: ProfFilters): string {
  const sp = new URLSearchParams({ view: "profiles" });
  if (f.network) sp.set("network", f.network);
  if (f.country) sp.set("country", f.country);
  if (f.character) sp.set("character", f.character);
  if (f.accountType) sp.set("account_type", f.accountType);
  if (f.q) sp.set("q", f.q);
  return sp.toString();
}
/** Account types' filters → "view=types&…" (the search kept as typed) */
export function typesSearch(f: TypeFilters): string {
  const sp = new URLSearchParams({ view: "types" });
  if (f.country) sp.set("country", f.country);
  if (f.model) sp.set("model", f.model);
  if (f.q) sp.set("q", f.q);
  if (f.type) sp.set("type", f.type);
  return sp.toString();
}
/** a library → "profile=…[&network=…][&kind=…][&status=…]&character=…" (status All by default, like the agency) */
export function libSearch(p: { handle: string; network?: string }, f: LibFilters): string {
  const sp = new URLSearchParams({ profile: p.handle });
  if (p.network) sp.set("network", p.network);
  if (f.kind !== "reels") sp.set("kind", f.kind);
  if (f.status !== "all") sp.set("status", f.status);
  sp.set("character", f.character ?? "all");
  if (f.sort && f.sort !== DEFAULT_SORT) sp.set("sort", f.sort);
  if (f.win && f.win !== "all") sp.set("window", f.win);
  return sp.toString();
}

/** OP6 PR 3: a library's VIEW query (GET /api/trending/view): libSearch, except when the URL names no character —
 *  then none is sent and `last` carries the last used, so the server takes the profile's own For character first (the
 *  page's rule — it reads the profile's models) */
export function libViewSearch(p: { handle: string; network?: string }, f: LibFilters, characterGiven: boolean): string {
  const sp = new URLSearchParams(libSearch(p, f));
  if (!characterGiven) {
    sp.delete("character");
    if (f.character) sp.set("last", f.character);
  }
  return sp.toString();
}

// ── Followed profiles › All content (TH-AC1) ──
/** the sorts each kind offers, in a library's order (TH-AC2: Trending now first) + Oldest (posts carry no views or
 *  multiplier — the route's FEED_SORTS) */
export const CONTENT_SORTS: Readonly<Record<ContentKind, readonly ContentSort[]>> = {
  reels: ["trending_now", "trending", "newest", "views", "likes", "oldest"],
  posts: ["newest", "likes", "oldest"],
};
export const CONTENT_SORT_WORD: Record<ContentSort, string> = { ...LIB_SORT_WORD, oldest: TR_COPY.sortOldest };
/** a kind's default Sort: Reels = Trending (a library's, TB4), Posts = Newest (no Trending there) */
export const contentDefaultSort = (k: ContentKind): ContentSort => (k === "posts" ? "newest" : DEFAULT_SORT);
/** the Sort that applies: the one asked when the kind offers it, else the kind's default */
export const contentSortOf = (k: ContentKind, s: ContentSort | undefined): ContentSort => (s && CONTENT_SORTS[k].includes(s) ? s : contentDefaultSort(k));
/** the tiles' Sort (the mix tile's lead number): Oldest reads as Newest (the same date line) */
export const tileSortOf = (s: ContentSort): TrSort => (s === "oldest" ? "newest" : s);
/** the URL's `sort` for All content (the removed sorts read as Trending, as everywhere); not offered for the kind → none */
function contentSortParam(v: string | null, k: ContentKind): ContentSort | null {
  const s: ContentSort | null = v === "oldest" ? "oldest" : sortParam(v);
  return s && CONTENT_SORTS[k].includes(s) ? s : null;
}
/** All content's filters → "view=content&…" (defaults left out; the character always named — "all" or the id, as a
 *  library's) */
export function contentSearch(f: ContentFilters): string {
  const sp = new URLSearchParams({ view: "content" });
  if (f.network) sp.set("network", f.network);
  if (f.country) sp.set("country", f.country);
  if (f.kind !== "reels") sp.set("kind", f.kind);
  if (f.status !== "all") sp.set("status", f.status);
  sp.set("character", f.character ?? "all");
  const s = contentSortOf(f.kind, f.sort);
  if (s !== contentDefaultSort(f.kind)) sp.set("sort", s);
  if (f.win && f.win !== "all") sp.set("window", f.win);
  if (f.accountType) sp.set("account_type", f.accountType);
  return sp.toString();
}
/** the route's query for these filters (GET /api/trending/profiles/feed — the names are the route's own: newest = the
 *  Lab's Newest, oldest = Oldest …); the list's identity (status / character filter here, never refetch). TH-AC1b: the
 *  window asks the CRM's posted period that holds it — every window but All time = `period=30` (the CRM's narrowest:
 *  30 / 90 / 365 days), so the pages aren't sparse; Past day / Past week are still cut here (contentRows' inWindow),
 *  Past month there is a no-op (the CRM's 30 days). */
export function contentFeedSearch(f: Pick<ContentFilters, "network" | "country" | "kind" | "sort" | "win" | "accountType">): string {
  const sp = new URLSearchParams({ country: f.country ?? "all", network: f.network ?? "all", kind: f.kind, sort: contentSortOf(f.kind, f.sort) });
  if (f.win && f.win !== "all") sp.set("period", "30");
  // one account type (the CRM feed's `type`, applied there exactly as its All content — within the type's market)
  if (f.accountType) sp.set("type", f.accountType);
  return sp.toString();
}

/** the switch's two sides, kept per browser (localStorage) AND in the URL (`view=profiles` ∣ `view=content`) */
export type FollowedMode = "profiles" | "content";
export const FOLLOWED_MODE_KEY = "rs.trending.followed";
export const followedModeOf = (v: string | null | undefined): FollowedMode => (v === "content" ? "content" : "profiles");
/** Profiles → All content: the last All content query, with the tab's network + Region of now */
export const toContentSearch = (last: ContentFilters, prof: Pick<ProfFilters, "network" | "country" | "accountType">): string =>
  contentSearch({ ...last, network: prof.network, country: prof.country, accountType: prof.accountType ?? null });
/** All content → Profiles: the last Profiles query, with the tab's network + Region + account type of now */
export const toProfilesSearch = (last: ProfFilters, content: Pick<ContentFilters, "network" | "country" | "accountType">): string => {
  const { accountType: _a, ...rest } = last;
  void _a;
  return profSearch({ ...rest, network: content.network, country: content.country, ...(content.accountType ? { accountType: content.accountType } : {}) });
};

/** an All content item: the library item + whose library it is listed under */
export type ContentItemKeyed = Pick<TrendingItem, "id"> & { profile_handle: string; profile_network: string };
/** an item's identity in the list: `<network>:<handle>:<id>` */
export const contentKeyOf = (it: ContentItemKeyed): string => `${it.profile_network}:${it.profile_handle}:${it.id}`;
/** a reel / post once in All content: `<network>:<id>` — TH-AC1c: the CRM feed lists a collab reel under each followed
 *  profile that shares it (same id, two handles); the first in the server's order wins, like the Lab's libraries */
const contentPostKeyOf = (it: ContentItemKeyed): string => `${it.profile_network}:${it.id}`;
/** a next page after the loaded ones (the server's order — never re-sorted), each reel / post once (across pages too) */
export function mergeContentPage<T extends ContentItemKeyed>(have: readonly T[], add: readonly T[]): T[] {
  const seen = new Set(have.map(contentPostKeyOf));
  const out = [...have];
  for (const it of add) {
    const k = contentPostKeyOf(it);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}
/** what All content leaves: Status (whose — the character) and the window; in the server's order when it ordered the
 *  list (`presorted`), else sorted here (Oldest = Newest reversed) */
export function contentRows(rows: readonly ReelRow[], f: ContentFilters, c: OurCharacter | null, presorted = false): ReelRow[] {
  const s = contentSortOf(f.kind, f.sort);
  const lf: LibFilters = { kind: f.kind, status: f.status, character: f.character, sort: s === "oldest" ? "newest" : s, ...(f.win ? { win: f.win } : {}) };
  const out = libRows(rows, lf, c, presorted);
  return s === "oldest" && !presorted ? out.reverse() : out;
}
/** a card's profile chip: the page's profile when the route sent it, else the item's own handle + network */
export type ContentChip = { handle: string; network: string; name: string | null; avatar: string | null; platform: Platform | null };
export function contentChipOf(it: ContentItemKeyed, profiles: Readonly<Record<string, Pick<TrendingProfile, "handle" | "network" | "name" | "avatar_url">>>): ContentChip {
  const p = profiles[`${it.profile_network}:${it.profile_handle}`];
  const network: string = p?.network ?? it.profile_network;
  return {
    handle: p?.handle ?? it.profile_handle,
    network,
    name: p?.name || null,
    avatar: p?.avatar_url ?? null,
    platform: network === "instagram" || network === "tiktok" ? network : null,
  };
}
/** the chip → that profile's library: its network named, All content's kind / status / character / window carried (its
 *  Sort too, unless Oldest — a library has none) */
export function libraryFromContent(chip: Pick<ContentChip, "handle" | "network">, f: ContentFilters): string {
  const s = contentSortOf(f.kind, f.sort);
  return libSearch(
    { handle: chip.handle, network: chip.network },
    { kind: f.kind, status: f.status, character: f.character, ...(s !== "oldest" ? { sort: s } : {}), ...(f.win ? { win: f.win } : {}) },
  );
}

/** the tile previews' URL flag — `tile=ofm` (OF1: everything on the media) or `tile=mix` (MX1: EN1's tile with OF1's
 *  numbers on the media) — kept only in the URL */
export const OFM_TILE_PARAM = "tile";
export type TileFlag = "ofm" | "mix";
export function tileFlagOf(sp: URLSearchParams): TileFlag | null {
  const v = sp.get(OFM_TILE_PARAM);
  return v === "ofm" || v === "mix" ? v : null;
}
export const isOfmTile = (sp: URLSearchParams): boolean => tileFlagOf(sp) === "ofm";
/** a query string with the preview's flag kept (the pages' own writers drop what they do not know); `true` = ofm */
export function withOfmTile(qs: string, on: boolean | TileFlag | null): string {
  if (!on) return qs;
  const sp = new URLSearchParams(qs);
  sp.set(OFM_TILE_PARAM, on === true ? "ofm" : on);
  return sp.toString();
}

/** an item's "Added by": its key (the URL value) and label ("Adam" · "Followed profile @x") */
export function addedByOf(it: Pick<TrendingItem, "added_by">): { key: string; label: string } | null {
  const id = (it.added_by?.id || it.added_by?.name || "").trim();
  if (!id || id === "—") return null;
  const prof = id.match(/^profile:@?(.+)$/i);
  return { key: id, label: prof ? TR_COPY.followedProfile(prof[1]) : it.added_by.name || id };
}
/** the tile's "who added" tag: a member's first name, a followed profile's @handle, and the day it reached the feed
 *  ("27 Nov"); null = nobody known */
export function addedTagOf(it: Pick<TrendingItem, "added_by" | "created_at">): { name: string; date: string; tip: string } | null {
  const a = addedByOf(it);
  if (!a) return null;
  const prof = a.key.match(/^profile:@?(.+)$/i);
  const name = prof ? `@${prof[1]}` : a.label.split(/\s+/)[0];
  const date = savedOnDate(it.created_at);
  return { name, date, tip: `${TR_COPY.addedBy}: ${date ? `${a.label} · ${date}` : a.label}` };
}

/** Saved's top tag: only a PERSON who brought the trend into the app, name only — a followed profile's pull ("Followed ·
 *  27 Oct") says nothing there, and the one date on a Saved tile is the save's (savedTagOf; Bartolic 2026-11-28) */
export function savedAddedTagOf(it: Pick<TrendingItem, "added_by" | "created_at">): NonNullable<ReelTile["by"]> | null {
  const a = addedByOf(it);
  if (!a || /^profile:/i.test(a.key) || /^followed\b/i.test(a.label)) return null;
  return { name: a.label.split(/\s+/)[0], date: "", tip: `${TR_COPY.addedToTrending}: ${a.label}`, trending: true };
}
/** Saved's "who saved it" tag: the saver's name and the day of the save; null = no saver known (team mode off, or a save
 *  made before saves were signed) */
export function savedTagOf(name: string | null, savedAt: string | null | undefined): { name: string; date: string; tip: string } | null {
  if (!name) return null;
  const date = savedOnDate(savedAt);
  return { name, date, tip: TEAM_COPY.savedBy(date ? `${name} · ${date}` : name) };
}
const addedMatches = (it: TrendingItem, want: string): boolean => {
  const a = addedByOf(it);
  if (!a) return false;
  return want === ADDED_PROFILES ? /^profile:/i.test(a.key) : a.key === want;
};

/** One filter test, every control but `skip` (the Status count asks for "all but Status"). `now` = the posted-date
 *  window's clock (the server's view passes one clock to every test — lib/trending/view.ts). */
export function passes(r: ReelRow, f: TrFilters, c: OurCharacter | null, skip?: "status", now: number = Date.now()): boolean {
  const it = r.item;
  return (
    it.type === f.type &&
    (!f.country || it.country.toUpperCase() === f.country) &&
    (!f.network || platformOf(it.network) === f.network) &&
    (!f.tags.length || it.tags.some((t) => f.tags.includes(t))) &&
    (!f.addedBy || addedMatches(it, f.addedBy)) &&
    inWindow(r, f.win, now) &&
    (skip === "status" || f.status === "all" || statusOfRow(r, c) === f.status)
  );
}

const newest = (a: ReelRow, b: ReelRow) => Date.parse(b.item.created_at) - Date.parse(a.item.created_at) || a.item.id.localeCompare(b.item.id);

/** the CRM's trend multiplier (views ÷ the author's median views); null = not sent */
export const multiplierOfRow = (r: Pick<ReelRow, "stats">): number | null => {
  const m = r.stats?.viral_multiplier;
  return typeof m === "number" && Number.isFinite(m) ? m : null;
};
/** whether the Trending sort must fall back to views per hour: no row carries the CRM's multiplier yet */
export const trendingFallback = (rows: readonly Pick<ReelRow, "stats">[]): boolean => !rows.some((r) => multiplierOfRow(r) !== null);
/** views per hour since posting (postedAtOf; at least one hour); null without views or a date */
export function velocityOf(r: Pick<ReelRow, "item" | "stats" | "views">, now: number = Date.now()): number | null {
  const v = rowStats(r)?.views ?? null;
  const t = Date.parse(postedAtOf(r));
  if (v === null || !Number.isFinite(t)) return null;
  return v / Math.max(1, (now - t) / 3_600_000);
}
/** a row's engagement ratio ((likes + comments + shares + saves) ÷ views — statsOfItem's); null = not known */
export const engagementOfRow = (r: Pick<ReelRow, "stats" | "views">): number | null => {
  const e = rowStats(r)?.engagement_rate;
  return typeof e === "number" && Number.isFinite(e) ? e : null;
};
/** the median engagement ratio of the rows that have one; null when none does */
export function medianEngagement(rows: readonly Pick<ReelRow, "stats" | "views">[]): number | null {
  const xs = rows.map(engagementOfRow).filter((e): e is number => e !== null).sort((a, b) => a - b);
  if (!xs.length) return null;
  const h = xs.length >> 1;
  return xs.length % 2 ? xs[h] : (xs[h - 1] + xs[h]) / 2;
}
/** the Trending sort's score (TB3) — one rule with the server's order (lib/trending/libraryViral.ts) */
export { trendingNowScore, trendingScore };
/** the number a Sort ranks by (null = not known — such rows go last, newest first among them) */
const sortValue = (r: ReelRow, s: TrSort, o: SortOpts): number | null => {
  const st = rowStats(r);
  if (s === "trending" || s === "trending_now") {
    if (o.velocity) return velocityOf(r, o.now);
    const m = multiplierOfRow(r);
    if (m === null) return null;
    const score = trendingScore(m, engagementOfRow(r), o.median);
    // TH-AC2: « Trending now » = that score worn by the reel's age (posted, else added — postedAtOf; the server's rule)
    return s === "trending_now" ? trendingNowScore(score, Date.parse(postedAtOf(r)), o.now ?? Date.now()) : score;
  }
  if (s === "latest") {
    const t = Date.parse(postedAtOf(r));
    return Number.isFinite(t) ? t : null;
  }
  return s === "views" ? (st?.views ?? null) : s === "likes" ? (st?.likes ?? null) : null;
};
/** `velocity`: Trending ranks by views per hour (no multiplier sent yet — trendingFallback); `median`: the list's
 *  median engagement (medianEngagement — Trending's nudge; absent = no nudge); `now` for the goldens */
export type SortOpts = { velocity?: boolean; median?: number | null; now?: number };
/** a Sort's comparator (none = DEFAULT_SORT): Newest (added), else the number (Latest: the posted time) high to low,
 *  unknown last, newest breaking ties */
export function sortRows(sort: TrSort | undefined, o: SortOpts = {}): (a: ReelRow, b: ReelRow) => number {
  const s = sort ?? DEFAULT_SORT;
  if (s === "newest") return newest;
  const now = o.now ?? Date.now();
  return (a, b) => {
    const x = sortValue(a, s, { ...o, now });
    const y = sortValue(b, s, { ...o, now });
    if (x === null || y === null) return x === y ? newest(a, b) : x === null ? 1 : -1;
    return y - x || newest(a, b);
  };
}
/** sort `list` by `s`; `all` = the loaded rows (whether Trending falls back to views per hour) */
const sortedBy = (list: ReelRow[], sort: TrSort | undefined, all: readonly ReelRow[], presorted = false): ReelRow[] => {
  // TO1: the server ordered the whole list (lib/trending/order.ts) — its order stands
  if (presorted) return list;
  const s = sort ?? DEFAULT_SORT;
  return list.sort(sortRows(s, s === "trending" || s === "trending_now" ? { velocity: trendingFallback(all), median: medianEngagement(list) } : {}));
};

/** what the filters leave, in the Sort's order (Recently added by default — RA1) */
export const filterRows = (rows: readonly ReelRow[], f: TrFilters, c: OurCharacter | null, presorted = false, now: number = Date.now()): ReelRow[] =>
  sortedBy(rows.filter((r) => passes(r, f, c, undefined, now)), trSortOf(f), rows, presorted);

/** `To do · {n}`: the rows every other filter leaves that are to do */
export const todoCount = (rows: readonly ReelRow[], f: TrFilters, c: OurCharacter | null, now: number = Date.now()): number =>
  rows.filter((r) => passes(r, f, c, "status", now) && statusOfRow(r, c) === "todo").length;

/** a library's split (To do ∣ Done ∣ All, the same rule as Trending) */
export const libRows = (rows: readonly ReelRow[], f: LibFilters, c: OurCharacter | null, presorted = false, now: number = Date.now()): ReelRow[] =>
  sortedBy(
    rows.filter((r) => inWindow(r, f.win, now) && (f.status === "all" || statusOfRow(r, c) === f.status)),
    f.sort,
    rows,
    presorted,
  );

/** the filters that differ from the defaults (the phone's Filter badge — a chosen character counts) */
export function filterBadge(view: TrView, u: Pick<TrUrl, "tr" | "lib" | "prof"> & { types?: TypeFilters; content?: ContentFilters }): number {
  if (view === "profiles") return +!!u.prof.network + +!!u.prof.country + +!!u.prof.character + +!!u.prof.accountType + +!!u.prof.q?.trim();
  if (view === "content") {
    const c = u.content;
    return c ? +!!c.network + +!!c.country + +(c.kind !== "reels") + +(c.status !== "all") + +!!c.character + +(contentSortOf(c.kind, c.sort) !== contentDefaultSort(c.kind)) + +(!!c.win && c.win !== "all") + +!!c.accountType : 0;
  }
  if (view === "types") return u.types ? +!!u.types.country + +!!u.types.model + +!!u.types.q.trim() + +!!u.types.type : 0;
  if (view === "library") return +(u.lib.status !== "all") + +!!u.lib.character + +(!!u.lib.sort && u.lib.sort !== DEFAULT_SORT) + +(!!u.lib.win && u.lib.win !== "all");
  const f = u.tr;
  return +(!!f.win && f.win !== "all") + +(trSortOf(f) !== TR_DEFAULT_SORT) + +(f.type !== "reel") + +!!f.country + +(f.status !== "all") + +!!f.network + +(f.tags.length > 0) + +!!f.character + +!!f.addedBy;
}

/** the Region choices: the codes in the data (the meta's countries + the reels'), US and FR first */
export function regionsOf(codes: readonly string[]): string[] {
  const order = ["US", "FR", "UK", "GB", "DE", "BR"];
  const all = [...new Set(codes.map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))];
  return all.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
}

/** the Tags choices: by how many reels carry them */
export function topTags(rows: readonly ReelRow[], n = 40): string[] {
  const c = new Map<string, number>();
  for (const r of rows) for (const t of r.item.tags) c.set(t, (c.get(t) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([t]) => t);
}

/** the Added by choices: the members first (by count), then the followed profiles */
export function addedChoices(rows: readonly ReelRow[]): { key: string; label: string }[] {
  const c = new Map<string, { key: string; label: string; n: number }>();
  for (const r of rows) {
    const a = addedByOf(r.item);
    if (!a) continue;
    const e = c.get(a.key) ?? { ...a, n: 0 };
    e.n++;
    c.set(a.key, e);
  }
  const prof = (k: string) => (/^profile:/i.test(k) ? 1 : 0);
  return [...c.values()].sort((a, b) => prof(a.key) - prof(b.key) || b.n - a.n || a.label.localeCompare(b.label)).map(({ key, label }) => ({ key, label }));
}

/** the meta's counts: reels created in the last 7 days, and the recreated ones among all loaded */
export function countsOf(rows: readonly ReelRow[], now: number): { tracked: number; recreated: number } {
  const since = now - 7 * 86_400_000;
  return { tracked: rows.filter((r) => Date.parse(r.item.created_at) >= since).length, recreated: rows.filter((r) => isDoneFor(r, null)).length };
}

// ── Profiles as cards ──
export type ProfileCard = {
  key: string;
  handle: string;
  /** "@lena.moves" */
  at: string;
  name: string;
  avatar: string | null;
  platform: Platform | null;
  platformName: string;
  region: string;
  /** "48 reels · 12 posts · last check 1 h" */
  stats: string;
  /** "+1 new" — only when the agency's numbers say it (its answer carries none today: null, the part left out) */
  fresh: string | null;
  character: OurCharacter | null;
  /** its account types as tags — [] when none / not said; `pending` = an AI suggestion (the ✨ AI chip) */
  types: AccountTypeRef[];
  /** ready, active, 0 Reels and 0 posts → the muted "No public Reels or posts…" line (the CRM's); else null */
  nothingPublic: string | null;
};
export function profileCardOf(p: TrendingProfile, index: Map<string, OurCharacter>, now: number, fresh: number | null = null): ProfileCard {
  const pf = platformOf(p.network);
  return {
    key: `${p.network}:${p.handle}`,
    handle: p.handle,
    at: `@${p.handle}`,
    name: p.name,
    avatar: p.avatar_url,
    platform: pf,
    platformName: pf ? PLATFORM_NAME[pf] : p.network,
    region: p.country.toUpperCase(),
    stats: TR_COPY.profileStats(p.reel_count, p.post_count, ageShort(p.last_check_at, now)),
    fresh: fresh !== null && fresh > 0 ? TR_COPY.fresh(fresh) : null,
    character: characterOfProfile(p, index),
    types: p.account_types ?? [],
    nothingPublic: nothingPublicOf(p),
  };
}
/** the CRM's "nothing public" rule: followed, ready (fully read), state active (no error, not gone), 0 Reels, 0 posts —
 *  an answer without `state` never shows it */
export const nothingPublicOf = (p: Pick<TrendingProfile, "status" | "state" | "reel_count" | "post_count" | "network">): string | null =>
  p.status === "ready" && p.state === "active" && p.reel_count === 0 && p.post_count === 0 ? TR_COPY.nothingPublic(p.network) : null;
/** US1: the Profiles search — the @handle (a leading @ ignored) or the name, case aside (the strip's Search palette's
 *  Trending Hub rule, lib/search/server.ts matchTrending) */
export function profileMatchesSearch(card: Pick<ProfileCard, "handle" | "name">, q: string | undefined): boolean {
  const s = (q ?? "").trim().toLowerCase();
  const h = s.replace(/^@/, "");
  // nothing typed yet past the @: every profile still
  if (!h) return true;
  return card.handle.toLowerCase().includes(h) || (!!card.name && card.name.toLowerCase().includes(s));
}
/** every filter. `typeIds` = the ids `f.accountType` stands for (typeIdsOf: the same type in every market); not given =
 *  that id alone */
export const profilePasses = (card: ProfileCard, f: ProfFilters, typeIds: readonly string[] = f.accountType ? [f.accountType] : []): boolean =>
  (!f.network || card.platform === f.network) &&
  (!f.country || card.region === f.country) &&
  (!f.character || card.character?.id === f.character) &&
  (!f.accountType || card.types.some((t) => typeIds.includes(t.id))) &&
  profileMatchesSearch(card, f.q);

/** the Profiles row's "Account type ▾" choices: every account type a loaded profile carries, ONE per name (the CRM keeps
 *  one record per market — lib/trending/typeChoices.ts), the favorites first, then by name */
export const profileTypeChoices = (profiles: readonly Pick<TrendingProfile, "account_types">[] | null | undefined): TypeChoice[] =>
  typeChoicesOf((profiles ?? []).flatMap((p) => p.account_types ?? []));
/** the market of one account type: its own when the types are loaded, else that of a followed profile filed in it —
 *  null when neither says (a profile's tag then opens the type in every market) */
export const typeCountryOf = (
  id: string,
  types: readonly Pick<AccountType, "id" | "country">[] | null | undefined,
  profiles: readonly Pick<TrendingProfile, "country" | "account_types">[] | null | undefined,
): string | null => (types?.find((t) => t.id === id)?.country || profiles?.find((p) => p.account_types?.some((t) => t.id === id))?.country || "").toUpperCase() || null;

// ── Account types ──
// One collapsible block per account type (closed by default): the favorites first (★) by `position` (ONE order shared by
// every market — the CRM's; a market's numbers may skip), then the others by name (compareTypes). One block per NAME: with
// Country = All it holds the accounts of every market, a country leaves that market's. A block's header: the name, "{n} accounts · {reels} reels", the model chips (our character
// when one carries the agency's name — the agency's name otherwise), Notion ↗. Its body: one card per account, the Profiles
// card's parts + a status badge. An account the agency follows (in /profiles) takes ITS counts, avatar (our copy), name and
// status; an account not in /profiles answers as the type lists it (not_followed, most likely).

/** a model chip: our character's (its avatar + name) when one carries the agency's name, else the agency's name */
export type ModelChip = { key: string; label: string; avatar: string | null; character: OurCharacter | null };
export const modelChipOf = (name: string, index: Map<string, OurCharacter>): ModelChip => {
  const c = index.get(name.trim().toLowerCase()) ?? null;
  return { key: name, label: c ? c.name : name, avatar: c?.avatar ?? null, character: c };
};
/** a type's chips — one per character (two agency names of one character draw one chip), in the agency's order */
export function modelChipsOf(models: readonly string[], index: Map<string, OurCharacter>): ModelChip[] {
  const out: ModelChip[] = [];
  for (const n of models) {
    const c = modelChipOf(n, index);
    if (!out.some((x) => (c.character ? x.character?.id === c.character.id : !x.character && x.key.toLowerCase() === c.key.toLowerCase()))) out.push(c);
  }
  return out;
}

/** the Model ▾ choices: the values of `models` across the list, one per character (its agency names together) or per
 *  unmapped name; `key` = the first agency spelling seen (the URL value), `names` = every spelling it stands for */
export type ModelChoice = ModelChip & { names: string[] };
export function modelChoicesOf(types: readonly Pick<AccountType, "models">[], index: Map<string, OurCharacter>): ModelChoice[] {
  const out: ModelChoice[] = [];
  for (const t of types)
    for (const n of t.models) {
      const c = modelChipOf(n, index);
      const hit = out.find((x) => (c.character ? x.character?.id === c.character.id : !x.character && x.key.toLowerCase() === n.toLowerCase()));
      if (hit) {
        if (!hit.names.some((x) => x.toLowerCase() === n.toLowerCase())) hit.names.push(n);
      } else out.push({ ...c, names: [n] });
    }
  return out.sort((a, b) => +!a.character - +!b.character || a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
}
/** the choice a `model=` value names (any of its spellings, case aside), else null */
export const modelChoiceOf = (choices: readonly ModelChoice[], model: string | null): ModelChoice | null =>
  model ? (choices.find((c) => c.names.some((n) => n.toLowerCase() === model.toLowerCase())) ?? null) : null;

/** one account in a block */
export type AccountCard = {
  key: string;
  handle: string;
  network: string;
  at: string;
  name: string;
  avatar: string | null;
  platform: Platform | null;
  platformName: string;
  /** "48 reels · 12 posts" */
  stats: string;
  reels: number;
  /** "ready" | "downloading" | "not_followed" | … */
  status: string;
  /** the muted chip — none for ready */
  badge: string | null;
  /** the markets it is filed in: a flag each (two only when it is listed in two) */
  countries: string[];
  /** in_notion false → the muted "removed" tag */
  removed: boolean;
  /** a click opens its library — never when not_followed */
  open: boolean;
  /** filed here by the CRM's AI and not confirmed yet (`pending`) — the ✨ AI chip, never shown as confirmed */
  ai: boolean;
};
/** the followed profiles by `network:handle` (lower case) */
const followedKey = (network: string, handle: string) => `${network}:${handle.toLowerCase()}`;
export function accountCardOf(a: AccountTypeProfile, followed: TrendingProfile | null, countries: readonly string[] = []): AccountCard {
  const status = (followed?.status || a.status || "ready").toLowerCase();
  const reels = followed ? followed.reel_count : a.reel_count;
  const posts = followed ? followed.post_count : a.post_count;
  const pf = platformOf(a.network);
  return {
    key: followedKey(a.network, a.handle),
    handle: a.handle,
    network: a.network,
    at: `@${a.handle}`,
    name: followed?.name || a.name,
    avatar: followed?.avatar_url ?? a.avatar_url,
    platform: pf,
    platformName: pf ? PLATFORM_NAME[pf] : a.network,
    stats: TR_COPY.profileStats(reels, posts, null),
    reels,
    status,
    badge: status === "ready" ? null : status === "not_followed" ? TR_COPY.notFollowed : status === "downloading" ? TR_COPY.downloading : status.replace(/_/g, " "),
    countries: countries.filter(Boolean),
    removed: !a.in_notion,
    open: status !== "not_followed",
    ai: a.pending === true,
  };
}

export type TypeBlock = {
  id: string;
  name: string;
  /** the market it is shown in — "" = every market (Country = All) */
  country: string;
  /** an owners' favorite (the ★) */
  favorite: boolean;
  /** "{n} accounts · {reels} reels" */
  stats: string;
  chips: ModelChip[];
  notion: string | null;
  cards: AccountCard[];
};

/** a type as the view reads it: once merged, each account says the markets it is filed in */
export type MergedType = Omit<AccountType, "profiles"> & { profiles: (AccountTypeProfile & { countries?: string[] })[] };

export function typeBlockOf(t: MergedType, index: Map<string, OurCharacter>, followed: ReadonlyMap<string, TrendingProfile>): TypeBlock {
  const cards = t.profiles.map((a) => accountCardOf(a, followed.get(followedKey(a.network, a.handle)) ?? null, a.countries ?? [t.country]));
  return {
    id: t.id,
    name: t.name,
    country: t.country,
    favorite: t.favorite === true,
    stats: TR_COPY.typeStats(cards.length, cards.reduce((n, c) => n + c.reels, 0)),
    chips: modelChipsOf(t.models, index),
    notion: t.notion_url,
    cards,
  };
}

/** the search: a type's name, or one of its accounts' @handle (a leading @ ignored), case aside */
export function typeMatchesSearch(t: Pick<AccountType, "name" | "profiles">, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  const h = s.replace(/^@/, "");
  return t.name.toLowerCase().includes(s) || (!!h && t.profiles.some((p) => p.handle.toLowerCase().includes(h)));
}
/** every filter: the type (`typeIds` = the ids `f.type` stands for: the same type in every market; not given = that id alone),
 *  the country, the model (any spelling of the chosen character / name), the search */
export function typePasses(t: AccountType, f: TypeFilters, choice: ModelChoice | null, typeIds: readonly string[] = f.type ? [f.type] : []): boolean {
  const names = choice ? choice.names : f.model ? [f.model] : null;
  return (
    (!f.type || typeIds.includes(t.id)) &&
    (!f.country || t.country === f.country) &&
    (!names || t.models.some((m) => names.some((n) => n.toLowerCase() === m.toLowerCase()))) &&
    typeMatchesSearch(t, f.q)
  );
}

/** one type per name (typeChoicesOf's merge), its records in the regions' order: every record's accounts (one listed in two
 *  markets = one card, both flags; filed for good, or still on the source page, in one of them = so), every record's models.
 *  `id` = the choice's; `notion_url` = the records' own when they name one page */
export function mergeTypes(types: readonly AccountType[]): MergedType[] {
  const byId = new Map(types.map((t) => [t.id, t]));
  const order = [...regionsOf(types.map((t) => t.country)), ""];
  const at = (t: AccountType) => (order.indexOf(t.country) + 1 || order.length + 1);
  return typeChoicesOf(types).map((c) => {
    const records = c.ids.flatMap((id) => byId.get(id) ?? []).sort((a, b) => at(a) - at(b));
    if (records.length === 1) return records[0];
    const accounts = new Map<string, MergedType["profiles"][number]>();
    for (const p of records.flatMap((t) => t.profiles.map((a) => ({ ...a, countries: [t.country] })))) {
      const key = followedKey(p.network, p.handle);
      const had = accounts.get(key);
      accounts.set(key, had ? { ...had, in_notion: had.in_notion || p.in_notion, pending: had.pending === true && p.pending === true, countries: [...new Set([...(had.countries ?? []), ...p.countries])] } : p);
    }
    const pages = new Set(records.flatMap((t) => t.notion_url ?? []));
    return {
      ...records[0],
      id: c.id,
      name: c.name,
      country: "",
      favorite: c.favorite,
      position: c.position ?? records[0].position,
      models: [...new Set(records.flatMap((t) => t.models))],
      notion_url: pages.size === 1 ? [...pages][0] : null,
      profiles: [...accounts.values()],
    };
  });
}

/** what the section shows: one block per type NAME — Country = All: its accounts in every market; a country: that
 *  market's alone (the country is taken first, then the merge, then the other filters) — the favorites by `position`, then
 *  the others by name (compareTypes) */
export function typeBlocksOf(types: readonly AccountType[], f: TypeFilters, index: Map<string, OurCharacter>, profiles: readonly TrendingProfile[] | null | undefined): TypeBlock[] {
  const followed = new Map<string, TrendingProfile>();
  for (const p of profiles ?? []) if (!followed.has(followedKey(p.network, p.handle))) followed.set(followedKey(p.network, p.handle), p);
  const choice = modelChoiceOf(modelChoicesOf(types, index), f.model);
  const typeIds = f.type ? typeIdsOf(typeChoicesOf(types), f.type) : [];
  const rest = { ...f, country: null };
  return mergeTypes(f.country ? types.filter((t) => t.country === f.country) : types)
    .filter((t) => typePasses(t, rest, choice, typeIds))
    .sort(compareTypes)
    .map((t) => ({ ...typeBlockOf(t, index, followed), country: f.country ?? "" }));
}

/** the meta's counts: the types (one per name), and the distinct accounts across them (network + handle) */
export function typesMetaOf(types: readonly Pick<AccountType, "id" | "name" | "profiles">[]): { types: number; accounts: number } {
  const seen = new Set<string>();
  for (const t of types) for (const p of t.profiles) seen.add(followedKey(p.network, p.handle));
  return { types: typeChoicesOf(types).length, accounts: seen.size };
}

/** the Country choices: US and FR always, then any other code the list carries */
export const typeCountriesOf = (types: readonly Pick<AccountType, "country">[]): string[] => regionsOf(["US", "FR", ...types.map((t) => t.country)]);

// ── Select mode and the set bar ──
// A mode, not always-on checkboxes. Only reels are selectable. The selection is a set of item ids; the page resolves it
// against every loaded row of the view, so a reel a filter hides STAYS selected and the bar reads `3 selected · 1 hidden`.
// `Select all {n}` adds every selectable reel the filters leave (the hidden picks stay); `Clear` empties the whole
// selection (the hidden ones too).

/** a reel the set can take: a reel (not a carousel) with its video */
export const selectable = (r: ReelRow): boolean => r.item.type === "reel" && r.item.media[0]?.kind === "video" && !!r.item.media[0]?.url;

export type SetBar = {
  /** the selected rows, in grid order (newest first — the order the set is copied in) */
  rows: ReelRow[];
  /** how many of them the filters hide */
  hidden: number;
  /** `Select all {n}`: the selectable reels the filters leave */
  allN: number;
};
/** `pick` = what the set may take (default: reels with a video; a profile's library also takes its posts:
*  recreateModel.libraryPick) */
export function setBarOf(selected: ReadonlySet<string>, rows: readonly ReelRow[], shown: readonly ReelRow[], pick: (r: ReelRow) => boolean = selectable): SetBar {
  const shownIds = new Set(shown.map((r) => r.item.id));
  const picked = rows.filter((r) => selected.has(r.item.id) && pick(r)).sort(newest);
  return { rows: picked, hidden: picked.filter((r) => !shownIds.has(r.item.id)).length, allN: shown.filter(pick).length };
}
/** Copy ids: the set's ids as the app shows them (the agency's: "-1004285810078:3492",
*  "profile:instagram:DeaTVSPP0SO"), one a line, in the set's order (newest first) */
export const setIdsText = (rows: readonly ReelRow[]): string => rows.map((r) => r.item.id).join("\n");

/** Select all: every selectable reel the filters leave, added to what is selected (`pick` as setBarOf's) */
export const selectAllOf = (selected: ReadonlySet<string>, shown: readonly ReelRow[], pick: (r: ReelRow) => boolean = selectable): Set<string> =>
  new Set([...selected, ...shown.filter(pick).map((r) => r.item.id)]);
/** a click on a tile in Select mode */
export const toggleOf = (selected: ReadonlySet<string>, id: string): Set<string> => {
  const n = new Set(selected);
  if (n.has(id)) n.delete(id);
  else n.add(id);
  return n;
};
/** a paint over a tile — set in (true, with its row) or out (false), never toggled; the same picks back when nothing
*  changes. The empty set leaves the mode (useHold selectModeOn). */
export function setPickOf<V>(picks: ReadonlyMap<string, V>, id: string, row: V, value: boolean): ReadonlyMap<string, V> {
  if (picks.has(id) === value) return picks;
  const m = new Map(picks);
  if (value) m.set(id, row);
  else m.delete(id);
  return m;
}

/** The bar's estimate before the dry run answers: per reel = seconds × $0.0612 + $0.01, the seconds capped at the
*  clip's 14 s. The dry run's price replaces it as soon as it lands (TrendingSelect). */
export const SET_PRICE_FALLBACK = { perSecond: 0.0612, enhance: 0.01, cap: 14 } as const;
export function setEstimateFallback(seconds: readonly number[]): number {
  const f = SET_PRICE_FALLBACK;
  return seconds.reduce((sum, s) => sum + Math.round(Math.min(Number.isFinite(s) && s > 0 ? s : 0, f.cap)) * f.perSecond + f.enhance, 0);
}

/** the character the set's price is asked for — the sheet's own default: the reels' For character when they all share
*  one, else the Character filter, else the last used, else the first */
export function setCharacterOf(rows: readonly ReelRow[], hint: string | null, last: string | null, ids: readonly string[]): string | null {
  const f = rows[0]?.character?.id ?? null;
  const shared = f && rows.every((r) => r.character?.id === f) ? f : null;
  return [shared, hint, last].find((id): id is string => !!id && ids.includes(id)) ?? ids[0] ?? null;
}

/** After Queue: the answered runs patched onto the loaded items (Queued at once — the next read brings the stored rows;
 *  a run already in the item's own `copies` is not doubled). */
export function withCopies(items: readonly TrendingItem[], local: Readonly<Record<string, readonly TrendingCopy[]>>): TrendingItem[] {
  if (!Object.keys(local).length) return items as TrendingItem[];
  return items.map((it) => {
    const add = local[it.id];
    if (!add?.length) return it;
    const own = it.copies ?? [];
    const runs = new Set(own.map((c) => c.run_id));
    return { ...it, copies: [...add.filter((c) => !runs.has(c.run_id)), ...own] };
  });
}

/** What a grid's list reads by itself — the page's ONE reading decision (so one request a page). Pure.
 *  `auto`: ask for the next page now — the first read up to the view's `cap`; a `thin` grid (All content, its filters
 *  showing less than a page) also up to `fillTo` rows, and no further: never the whole feed by itself.
 *  `atEnd`: the scroll / the end coming into sight may ask for the next page — not on a thin grid, whose end is always
 *  in sight (it would read the whole feed, a request after a request).
 *  `note`: a thin grid says where its reading stands — "reading" on its way, "stopped" at what it reads by itself (the
 *  "Search further" row); null when it has nothing to say (not thin, not read yet, nothing more, or the read failed). */
export function feedReadOf(o: { canMore: boolean; hasMore: boolean; ready: boolean; failed: boolean; loaded: number; cap: number; thin: boolean; fillTo: number }): {
  auto: boolean;
  atEnd: boolean;
  note: "reading" | "stopped" | null;
} {
  const within = o.loaded < o.cap || (o.thin && o.loaded < o.fillTo);
  return {
    auto: o.canMore && within,
    atEnd: o.canMore && !o.thin,
    note: !o.thin || !o.ready || !o.hasMore || o.failed ? null : o.canMore && !within ? "stopped" : "reading",
  };
}
