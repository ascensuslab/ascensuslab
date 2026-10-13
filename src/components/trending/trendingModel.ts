// Trending, display only (slice U6, 2026-10-12) — the page's model. PURE and client-safe: the page, the walk and
// scripts/trending-ui-golden.mts all read it. Spec: Hairline README §7 "Trending — display only" + §2 "Trending
// variant"; round 7 CHANGES §9 "Our character in Trending" + "Data mapping" (the resolution rule); the phone package's
// CHANGES §6 "Trending"; docs/HAIRLINE_PLAN.md D9 (display only) and D14 (agency names: case-insensitive, a reel's own
// names win over its profile's, two characters → the first match, a Character filter, small, not drawn).
//
// Our character (CHANGES §9 "How Trending resolves a name to our character"):
//   1. a reel's names = its own `models` when not empty; else its `profile_models` (a profile reel's copy); else the
//      stored profile's `models` (the profiles list, by handle + network);
//   2. each name → the character that carries it (case-insensitive — D14);
//   3. names no character carries are dropped;
//   4. the FIRST name that resolves wins (D14: two characters → the first match); none → nothing at all.
//   The Profiles "For" column applies 2–4 to the profile's `models`. The agency's name is NEVER shown.
// A character's agency names = `agency_names` once the characters read carries it (slice U5's phase-aq); while it does
// not, its own name stands in — the same fallback as the MCP's done marks (src/lib/trending/marks.ts agencyNamesOf),
// so the tile, the For column and done_for agree.
// Recreated = one of OUR done marks on the reel (source_marks, by any of its keys — marks.ts keysOfItem) or one of our
// characters' agency names in its `models_done` (the agency mirror E2 writes) — exactly done_for on the MCP. The
// Done badge's tooltip names our run ("Recreated in run fde5") when a mark carries one, else "Recreated".

import { runShortId } from "@/lib/displayIds";
import { keysOfItem } from "@/lib/trending/marks";
import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";
import type { LbItem, LbRow } from "@/components/lightbox/lightboxModel";

// ── copy (verbatim from the spec; the few words the spec does not draw are marked) ──────────────────────────────────
export const TR_COPY = {
  trending: "Trending",
  profiles: "Profiles",
  views: "Trending or Profiles",
  done: "Done",
  dash: "—",
  remove: "Remove",
  removeLabel: (label: string) => `Remove ${label}`,
  filter: "Filter",
  closeFilter: "Close the filter",
  platform: "Platform",
  region: "Region",
  tags: "Tags",
  recreated: "Recreated",
  sort: "Sort",
  /** the Type switch (Daniel, 2026-10-13): Reels | Carousels */
  type: "Type",
  carousels: "Carousels",
  /** D14's group (small, not drawn): "any · each character · unassigned" */
  character: "Character",
  any: "Any",
  unassigned: "Unassigned",
  all: "All",
  yes: "Yes",
  notYet: "Not yet",
  mostViewed: "Most viewed",
  newest: "Newest",
  /** the table (H-Trending-Profiles) — no Follow column (Daniel, 2026-10-12) */
  cols: ["Profile", "For", "", "Region", "Followers", "Tracked", "Recreated", "Latest"] as const,
  followers: "Followers",
  tracked: "Tracked",
  // the profile chip's menu (the highlights stay reachable from it — u6/BRIEF "Build" 4; not drawn: the old seg's words)
  reels: "Reels",
  highlights: "Highlights",
  instagramOnly: "Instagram only",
  // not drawn (the Feed's empty words, 2026-10-07)
  nothing: "Nothing here",
  reload: "Reload",
  meta: (tracked: number, recreated: number, shown: number | null) =>
    `${tracked.toLocaleString("en-US")} reels tracked this week · ${recreated.toLocaleString("en-US")} recreated${shown !== null ? ` · ${shown.toLocaleString("en-US")} shown` : ""}`,
  /** Fable, 2026-10-12: was "profiles you follow or watch" — nothing is followed in the app */
  profilesMeta: (n: number) => `${n.toLocaleString("en-US")} profiles the agency tracks`,
  doneTip: (run: string | null) => (run ? `Recreated in run ${run}` : "Recreated"),
  forTip: (name: string) => `For ${name}`,
  showOnly: (tag: string) => `Show only ${tag}`,
  showReelsOf: (handle: string) => `Show the reels of @${handle}`,
} as const;

/** the platforms drawn as logos (README §7: "Instagram or TikTok glyph"; never the word on a tile) */
export type Platform = "instagram" | "tiktok";
export const PLATFORMS: readonly Platform[] = ["instagram", "tiktok"];
export const PLATFORM_NAME: Record<Platform, string> = { instagram: "Instagram", tiktok: "TikTok" };
/** Trending.dc.html's glyphs, verbatim (24 px viewBox, stroke) */
export const PLATFORM_PATH: Record<Platform, string> = {
  instagram: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z M17.2 6.8v.01",
  tiktok: "M14 3v11.3a3.3 3.3 0 1 1-3.3-3.3 M14 3c.5 2.6 2.4 4.4 5 4.6",
};
export const platformOf = (network: string): Platform | null => (network === "instagram" || network === "tiktok" ? network : null);

/** the region names (Trending.dc.html's RG), else the browser's English name for the code, else the code */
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

/** "4.1M" · "986K" · "512" (Trending.dc.html's `views`) */
export function countShort(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(Math.round(n));
}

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
 *  run = the newest mark that names one (its short id). */
export function recreatedOf(it: Pick<TrendingItem, "id" | "original_url" | "models_done">, marks: Map<string, MarkLite[]>, index: Map<string, OurCharacter>): Recreated {
  const mine = keysOfItem(it).flatMap((k) => marks.get(k) ?? []);
  const run = [...mine].filter((m) => m.run_id).sort((a, b) => b.marked_at.localeCompare(a.marked_at))[0]?.run_id ?? null;
  const done = mine.length > 0 || it.models_done.some((n) => index.has(n.trim().toLowerCase()));
  return { done, run: run ? runShortId(run) : null };
}

/** a profile's "Recreated": the distinct sources we marked for it (by handle, and network when the mark names one) */
export function recreatedOfProfile(p: Pick<TrendingProfile, "handle" | "network">, rows: readonly MarkLite[]): number {
  const h = p.handle.toLowerCase();
  return new Set(rows.filter((r) => (r.handle ?? "").replace(/^@/, "").toLowerCase() === h && (!r.network || r.network === p.network)).map((r) => r.source_key)).size;
}

// ── one reel as the page shows it ───────────────────────────────────────────────────────────────────────────────────
export type ReelRow = {
  item: TrendingItem;
  character: OurCharacter | null;
  recreated: Recreated;
  /** views when the feed carries them (it does not today — the tile then leaves the line out) */
  views: number | null;
};

export function reelRowsOf(items: readonly TrendingItem[], chars: readonly OurCharacter[], profiles: readonly TrendingProfile[] | null, marks: readonly MarkLite[]): ReelRow[] {
  const index = agencyIndex(chars);
  const pi = profileIndex(profiles);
  const mi = marksIndex(marks);
  return items.map((item) => {
    const v = (item as { views?: unknown }).views;
    return {
      item,
      character: characterOfReel(item, index, pi),
      recreated: recreatedOf(item, mi, index),
      views: typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null,
    };
  });
}

/** the tile's words and parts (Trending.dc.html; phone CHANGES §6 "Reel tile") */
export type ReelTile = {
  platform: Platform | null;
  platformName: string;
  done: boolean;
  doneTip: string;
  chip: { name: string; avatar: string | null; tip: string } | null;
  /** the first two, "#grwm" */
  tags: string[];
  views: string | null;
  region: string;
  /** the phone tile's aria-label: "{ref}, @{handle}, {platform}, {views} views[, Done][, for {character}]" */
  aria: string;
};
export function tileOf(r: ReelRow, tagName: (slug: string) => string = (s) => s): ReelTile {
  const pf = platformOf(r.item.network);
  const views = r.views !== null ? countShort(r.views) : null;
  const name = pf ? PLATFORM_NAME[pf] : r.item.network;
  return {
    platform: pf,
    platformName: name,
    done: r.recreated.done,
    doneTip: TR_COPY.doneTip(r.recreated.run),
    chip: r.character ? { name: r.character.name, avatar: r.character.avatar, tip: TR_COPY.forTip(r.character.name) } : null,
    tags: r.item.tags.slice(0, 2).map((t) => `#${tagName(t).replace(/^#/, "")}`),
    views,
    region: r.item.country,
    aria: [r.item.id, r.item.author_handle, name, ...(views ? [`${views} views`] : []), ...(r.recreated.done ? [TR_COPY.done] : []), ...(r.character ? [`for ${r.character.name}`] : [])].join(", "),
  };
}

/** The lightbox Status (CHANGES §9 Copy): "recreated in run fde5, for Elena/Valentine" · "not recreated yet, for
 *  Isabelle" · without a character the same words alone. Recreated with no run named: "recreated". */
export function statusOf(r: Pick<ReelRow, "recreated" | "character">): string {
  const base = r.recreated.done ? (r.recreated.run ? `recreated in run ${r.recreated.run}` : "recreated") : "not recreated yet";
  return r.character ? `${base}, for ${r.character.name}` : base;
}

/** The lightbox's Trending variant item (README §2): Info = Platform, Region, Views, Status, Tags — each its own field
 *  (CHANGES §9 Open: never a " · " joined string); a field the feed does not carry is left out. */
export function lbItemOf(r: ReelRow, tagName: (slug: string) => string = (s) => s, slide = 0): LbItem {
  // a carousel is one lightbox item per slide (key "<id>#<n>" past the first — the tile opens the first)
  const m = r.item.media[slide] ?? r.item.media[0];
  const slides = r.item.type === "carousel" ? r.item.media.length : 1;
  const pf = platformOf(r.item.network);
  const info: LbRow[] = [
    { label: TR_COPY.platform, value: pf ? PLATFORM_NAME[pf] : r.item.network, ...(pf ? { glyph: PLATFORM_PATH[pf] } : {}) },
    ...(r.item.country ? [{ label: TR_COPY.region, value: regionName(r.item.country) }] : []),
    ...(r.views !== null ? [{ label: "Views", value: countShort(r.views) }] : []),
    { label: "Status", value: statusOf(r) },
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
    name: r.item.author_handle,
    sub: slides > 1 ? `On Trending · ${slide + 1}/${slides}` : "On Trending",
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
  };
}

// ── the filters ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type RecreatedFilter = "all" | "yes" | "no";
export type SortKey = "views" | "newest";
/** `character`: null = any, "none" = unassigned, else a character id */
/** Reels or Carousels (Daniel, 2026-10-13 — the old app's Type switch, back): the agency is asked for one kind at a
 *  time, reels by default; `?type=carousel` holds the other in the URL. */
export type TrType = "reel" | "carousel";
export type TrFilters = { type: TrType; platforms: Platform[]; regions: string[]; tags: string[]; recreated: RecreatedFilter; sort: SortKey; character: string | null };
export const NO_FILTERS: TrFilters = { type: "reel", platforms: [], regions: [], tags: [], recreated: "all", sort: "views", character: null };
export const UNASSIGNED = "none";

export function filterReels(rows: readonly ReelRow[], f: TrFilters): ReelRow[] {
  const out = rows.filter(
    (r) =>
      r.item.type === f.type &&
      (!f.platforms.length || f.platforms.includes(platformOf(r.item.network) as Platform)) &&
      (!f.regions.length || f.regions.includes(r.item.country)) &&
      (!f.tags.length || r.item.tags.some((t) => f.tags.includes(t))) &&
      (f.recreated === "all" || (f.recreated === "yes") === r.recreated.done) &&
      (f.character === null || (f.character === UNASSIGNED ? !r.character : r.character?.id === f.character)),
  );
  const newest = (a: ReelRow, b: ReelRow) => Date.parse(b.item.created_at) - Date.parse(a.item.created_at) || a.item.id.localeCompare(b.item.id);
  // Most viewed: the views first (a reel with none after every reel with some), then the newest
  return out.sort(f.sort === "views" ? (a, b) => (b.views ?? -1) - (a.views ?? -1) || newest(a, b) : newest);
}

/** any filter on (the "· N shown" part of the meta, the chips) — the sort is not a filter */
export const anyFilter = (f: TrFilters, profile: boolean): boolean =>
  profile || f.type !== "reel" || f.platforms.length > 0 || f.regions.length > 0 || f.tags.length > 0 || f.recreated !== "all" || f.character !== null;

export type FilterChip = { key: string; label: string; platform?: Platform };
/** The active filter chips (Trending.dc.html's order: the profile, platforms, regions, tags, recreated; then the
 *  character). The profile chip: "@handle · {character}" when the profile resolves, else "@handle". */
export function chipsOf(f: TrFilters, chars: readonly OurCharacter[], profile: { handle: string; character: OurCharacter | null } | null, tagName: (slug: string) => string = (s) => s): FilterChip[] {
  return [
    ...(profile ? [{ key: "profile", label: profile.character ? `@${profile.handle} · ${profile.character.name}` : `@${profile.handle}` }] : []),
    ...(f.type === "carousel" ? [{ key: "type", label: TR_COPY.carousels }] : []),
    ...f.platforms.map((p) => ({ key: `platform:${p}`, label: PLATFORM_NAME[p], platform: p })),
    ...f.regions.map((c) => ({ key: `region:${c}`, label: regionName(c) })),
    ...f.tags.map((t) => ({ key: `tag:${t}`, label: `#${tagName(t).replace(/^#/, "")}` })),
    ...(f.recreated !== "all" ? [{ key: "recreated", label: f.recreated === "yes" ? TR_COPY.recreated : TR_COPY.notYet }] : []),
    ...(f.character !== null
      ? [{ key: "character", label: f.character === UNASSIGNED ? TR_COPY.unassigned : (chars.find((c) => c.id === f.character)?.name ?? TR_COPY.unassigned) }]
      : []),
  ];
}

/** a chip's ×: the filters without it */
export function withoutChip(f: TrFilters, key: string): TrFilters {
  const [k, v] = [key.slice(0, key.indexOf(":") < 0 ? key.length : key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  if (k === "type") return { ...f, type: "reel" };
  if (k === "platform") return { ...f, platforms: f.platforms.filter((p) => p !== v) };
  if (k === "region") return { ...f, regions: f.regions.filter((r) => r !== v) };
  if (k === "tag") return { ...f, tags: f.tags.filter((t) => t !== v) };
  if (k === "recreated") return { ...f, recreated: "all" };
  if (k === "character") return { ...f, character: null };
  return f;
}

export const toggle = <T>(list: readonly T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** the Region choices: the codes in the data (the meta's countries + the reels'), in the spec's order first */
export function regionsOf(rows: readonly ReelRow[], metaCountries: readonly string[] = []): string[] {
  const order = ["US", "FR", "UK", "GB", "DE", "BR"];
  const all = [...new Set([...metaCountries, ...rows.map((r) => r.item.country)].map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))];
  return all.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
}

/** the Tags choices: the top 10 by how many reels carry them */
export function topTags(rows: readonly ReelRow[], n = 10): string[] {
  const c = new Map<string, number>();
  for (const r of rows) for (const t of r.item.tags) c.set(t, (c.get(t) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([t]) => t);
}

/** the meta's counts: reels created in the last 7 days, and the recreated ones among all loaded */
export function countsOf(rows: readonly ReelRow[], now: number): { tracked: number; recreated: number } {
  const since = now - 7 * 86_400_000;
  return { tracked: rows.filter((r) => Date.parse(r.item.created_at) >= since).length, recreated: rows.filter((r) => r.recreated.done).length };
}

// ── the Profiles table ──────────────────────────────────────────────────────────────────────────────────────────────
/** H-Trending-Profiles' grid without the Follow column (Daniel, 2026-10-12): Latest takes its 96 px + the 14 px gap */
export const PROFILE_GRID = "minmax(0,1.4fr) 170px 32px 130px 90px 80px 90px 246px";

export type ProfileRow = {
  key: string;
  handle: string;
  /** "@lena.moves" */
  at: string;
  name: string;
  avatar: string | null;
  character: OurCharacter | null;
  platform: Platform | null;
  platformName: string;
  regionName: string;
  /** the followers when the agency says them — it does not today ("—") */
  followers: string;
  tracked: string;
  recreated: string;
  /** phone line 1's sub-line "Lena Moreau · France" */
  sub: string;
  aria: string;
};
export function profileRowOf(p: TrendingProfile, index: Map<string, OurCharacter>, marks: readonly MarkLite[]): ProfileRow {
  const pf = platformOf(p.network);
  const f = (p as { followers?: unknown }).followers;
  const rg = regionName(p.country);
  return {
    key: `${p.network}:${p.handle}`,
    handle: p.handle,
    at: `@${p.handle}`,
    name: p.name,
    avatar: p.avatar_url,
    character: characterOfProfile(p, index),
    platform: pf,
    platformName: pf ? PLATFORM_NAME[pf] : p.network,
    regionName: rg,
    followers: typeof f === "number" && Number.isFinite(f) ? countShort(f) : TR_COPY.dash,
    tracked: p.reel_count.toLocaleString("en-US"),
    recreated: recreatedOfProfile(p, marks).toLocaleString("en-US"),
    sub: [p.name, rg].filter(Boolean).join(" · "),
    aria: TR_COPY.showReelsOf(p.handle),
  };
}

/** the size levels (README §7: rows [130, 170, 220, 280, 350], squares [16, 13, 10, 8, 6]) */
export const TR_ROW_H = [130, 170, 220, 280, 350] as const;
export const TR_SQUARE_N = [16, 13, 10, 8, 6] as const;
