"use client";

// Trending — display only (slice U6, 2026-10-12; Hairline README §7, round 7 CHANGES §9 "Our character in Trending" +
// "Data mapping", the phone package's CHANGES §6 "Trending"; docs/HAIRLINE_PLAN.md D9, D14). Nothing is selected or run
// here: it shows the agency's reels, our character on them, and what we already recreated. The Selbar, the
// multi-select, Send to Bulk and Use as Studio canvas are gone (D9 — the Run popover's Change inputs picks from
// Trending, slice U3); the data layer (useTrending, the routes, the copy route, the Done-by writes) is kept as it was.
//   - The header row (56 px): Trending | Profiles, the meta "1,284 reels tracked this week · 212 recreated" (+ " · N
//     shown" while a filter is on — Trending.dc.html's rule) and the active filter chips (26 px, radius 4, ×).
//   - The strip's view tools: shape · − · + · the ONE Filter (U1's FeedTools; shape + size kept per screen in
//     localStorage rs.trending.shape / rs.trending.size).
//   - The reels: the Trending tab's reels (type=reel, status all — Recreated is OURS, not the agency's todo / done),
//     loaded in pages of 50 up to 1,000 by themselves so the filters, the sort and the counts see the whole tab; a
//     profile's reels (a Profiles row click): its library, 200 by themselves, more as the grid nears its end.
//   - Profiles: the table (no Follow column — Daniel, 2026-10-12); a row click shows that profile's reels with an
//     "@handle · {character}" chip; the chip's label opens its menu (Reels · Highlights — the highlights stay reachable).
//   - A tile opens the Hairline lightbox's Trending variant (U1's Lightbox, variant "trending"). Its Download original
//     never fetches the agency's storage from the browser: POST /api/trending/copy (the reel onto our storage — the
//     original, byte for byte; reused when already there), then the copy is downloaded (Fable, 2026-10-12).
// URL: ?view=profiles · ?profile=<handle>[&network=…][&kind=highlights] (the old ?scope=profiles still opens Profiles) · ?tag=<slug>;
// the filters are local state. Phone (≤ 700 px): the shell's Feed | Trending switch, the 44 px sub-bar, the count line
// and the sideways chips at the top of the scrolling content, 3 across, the filter as a sheet, the profiles as rows.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Lightbox, { type LbItem } from "@/components/lightbox/Lightbox";
import { toast } from "@/components/ui/feedback";
import { downloadUrl } from "@/lib/download";
import type { TrendingCopiedFile } from "@/lib/trending/types";
import { FeedTools } from "@/components/feed/FeedFilter";
import { useStripTools } from "@/components/shell/Strip";
import { useAmbient } from "@/components/shell/Ambient";
import Segmented from "@/components/shell/Segmented";
import { useIsPhone } from "@/lib/useIsPhone";
import { HANDLE_RE, NETWORK_RE } from "@/lib/trending/shape";
import type { TrendingProfile } from "@/lib/trending/types";
import { useTrending, useTrendingMeta, type FeedSource } from "@/components/trending/useTrending";
import { ProfilesList, ProfilesTable, useProfiles } from "@/components/trending/TrendingProfiles";
import { TrendingHighlights, useHighlights } from "@/components/trending/TrendingHighlights";
import TrendingReels, { PlatformGlyph } from "@/components/trending/TrendingReels";
import { FilterPopoverView, FilterSheet } from "@/components/trending/TrendingFilter";
import { useDoneMarks, useOurCharacters } from "@/components/trending/useTrendingContext";
import { useNow } from "@/components/trending/useNow";
import {
  NO_FILTERS,
  TR_COPY,
  UNASSIGNED,
  agencyIndex,
  anyFilter,
  characterOfProfile,
  chipsOf,
  countsOf,
  filterReels,
  lbItemOf,
  profileRowOf,
  reelRowsOf,
  regionsOf,
  topTags,
  toggle,
  withoutChip,
  type TrFilters,
  type TrType,
} from "@/components/trending/trendingModel";
import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/trending/trending.css";

type View = "reels" | "profiles";
const SHAPE_KEY = "rs.trending.shape";
const SIZE_KEY = "rs.trending.size";
/** the Trending tab is read whole up to this many reels; a profile's library this many, then on scroll */
const TRENDING_CAP = 1000;
const PROFILE_CAP = 200;

function readUrl(sp: URLSearchParams) {
  const handle = (sp.get("profile") ?? "").trim().replace(/^@/, "");
  const network = (sp.get("network") ?? "").toLowerCase();
  const profile = HANDLE_RE.test(handle) ? { handle, ...(NETWORK_RE.test(network) ? { network } : {}) } : null;
  const view: View = !profile && (sp.get("view") === "profiles" || sp.get("scope") === "profiles") ? "profiles" : "reels";
  // ?tag=<slug> (the ⌘K palette's tag rows, A2; Fable's glue 2026-10-13): the tag joins the filters on arrival
  const tag = (sp.get("tag") ?? "").trim().replace(/^#/, "").slice(0, 80) || null;
  // ?type=carousel (Daniel, 2026-10-13): the Type switch lives in the URL; reels are the default and stay out of it
  const type: TrType = sp.get("type") === "carousel" ? "carousel" : "reel";
  return { view, profile, highlights: !!profile && sp.get("kind") === "highlights", tag, type };
}

export default function TrendingPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const qs = params.toString();
  const url = useMemo(() => readUrl(new URLSearchParams(qs)), [qs]);
  const { view, profile, highlights } = url;
  const phone = useIsPhone();
  const now = useNow(60_000);

  // the view tools (persisted per screen — README "Interactions": the current choice should persist)
  const [shape, setShape] = useState<"rows" | "square">("rows");
  const [size, setSize] = useState(2);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        if (localStorage.getItem(SHAPE_KEY) === "square") setShape("square");
        const raw = localStorage.getItem(SIZE_KEY);
        const z = raw === null ? NaN : Number(raw);
        if (Number.isInteger(z) && z >= 0 && z <= 4) setSize(z);
      } catch {
        // private window: the defaults
      }
    });
  }, []);
  const keep = (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      // not kept
    }
  };
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<TrFilters>(() => ({ ...NO_FILTERS, type: url.type, ...(url.tag ? { tags: [url.tag] } : {}) }));
  // the URL's type follows history (Back, a ⌘K jump) — state adjusted while rendering
  const [lastType, setLastType] = useState(url.type);
  if (lastType !== url.type) {
    setLastType(url.type);
    const ty = url.type;
    setFilters((f) => (f.type === ty ? f : { ...f, type: ty }));
  }
  // a later ?tag= (the palette while on Trending) joins the filters too — state adjusted while rendering, not in an effect
  const [lastTag, setLastTag] = useState(url.tag);
  if (lastTag !== url.tag) {
    setLastTag(url.tag);
    const t = url.tag;
    if (t) setFilters((f) => (f.tags.includes(t) ? f : { ...f, tags: [...f.tags, t] }));
  }
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);

  // the data
  const src: FeedSource = profile
    ? { kind: "profile", handle: profile.handle, ...(profile.network ? { network: profile.network } : {}), library: "reels", status: "all" }
    : { kind: "trending", filters: { type: filters.type, status: "all" } };
  const feed = useTrending(src);
  const { meta } = useTrendingMeta();
  const prof = useProfiles(true);
  const chars = useOurCharacters();
  const marks = useDoneMarks();
  const shownProfile: TrendingProfile | null = profile
    ? ((prof.profiles ?? []).find((p) => p.handle === profile.handle && (!profile.network || p.network === profile.network)) ?? null)
    : null;
  const net = profile?.network ?? shownProfile?.network;
  const tiktok = net === "tiktok";
  const hl = useHighlights(highlights && profile && !tiktok ? { handle: profile.handle, ...(net ? { network: net } : {}) } : null);

  // read on by itself (the counts and filters see the whole tab), more on scroll past the cap
  const cap = profile ? PROFILE_CAP : TRENDING_CAP;
  const loaded = feed.items?.length ?? 0;
  const { loadMore } = feed;
  const canMore = !!feed.items && feed.hasMore && !feed.loadingMore && !feed.reloading && !feed.error;
  useEffect(() => {
    if (canMore && loaded < cap) queueMicrotask(loadMore);
  }, [canMore, loaded, cap, loadMore]);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (canMore && view === "reels" && el.scrollTop + el.clientHeight > el.scrollHeight - 800) loadMore();
  };

  const tagName = useCallback((slug: string) => meta?.tags.find((t) => t.slug === slug)?.name ?? slug, [meta]);
  const rows = useMemo(() => reelRowsOf(feed.items ?? [], chars, prof.profiles, marks), [feed.items, chars, prof.profiles, marks]);
  const shown = useMemo(() => filterReels(rows, filters), [rows, filters]);
  const index = useMemo(() => agencyIndex(chars), [chars]);
  const profileChar = shownProfile ? characterOfProfile(shownProfile, index) : null;
  const chips = chipsOf(filters, chars, profile ? { handle: profile.handle, character: profileChar } : null, tagName);
  const filtered = anyFilter(filters, !!profile);
  const counts = countsOf(rows, now);
  const regions = useMemo(() => regionsOf(rows, meta?.countries ?? []), [rows, meta]);
  const tags = useMemo(() => topTags(rows), [rows]);
  const charCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.character?.id ?? UNASSIGNED, (m.get(r.character?.id ?? UNASSIGNED) ?? 0) + 1);
    return m;
  }, [rows]);
  // a carousel opens as its slides, one lightbox item each (the tile opens the first)
  const lbItems = useMemo(
    () => shown.filter((r) => r.item.media[0]?.url).flatMap((r) => (r.item.type === "carousel" && r.item.media.length > 1 ? r.item.media.map((_, i) => lbItemOf(r, tagName, i)) : [lbItemOf(r, tagName)])),
    [shown, tagName],
  );
  const profileRows = useMemo(() => (prof.profiles ?? []).map((p) => ({ profile: p, row: profileRowOf(p, index, marks) })), [prof.profiles, index, marks]);

  useAmbient(rows[0]?.item.media[0]?.poster_url ?? null);

  /** Download original: our copy of the reel (see the header); a refusal is said in a toast, nothing opens */
  const onDownload = useCallback(async (it: LbItem) => {
    try {
      const res = await fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: it.key, media: [0] }) });
      const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedFile[]; error?: unknown } | null;
      const f = d?.files?.[0];
      if (!res.ok || !f?.url) throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
      await downloadUrl(f.url);
    } catch (e) {
      toast({ title: "Not downloaded", detail: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  const go = (q: string, push = true) => {
    setOpenKey(null);
    setMenu(false);
    const to = `${pathname}${q ? `?${q}` : ""}`;
    if (push) router.push(to, { scroll: false });
    else router.replace(to, { scroll: false });
  };
  const profileQs = (p: { handle: string; network?: string }, kind?: "highlights") =>
    `profile=${encodeURIComponent(p.handle)}${p.network ? `&network=${encodeURIComponent(p.network)}` : ""}${kind ? `&kind=${kind}` : ""}`;
  const pickProfile = (p: TrendingProfile) => {
    const twice = (prof.profiles ?? []).filter((x) => x.handle === p.handle).length > 1;
    go(profileQs({ handle: p.handle, ...(twice ? { network: p.network } : {}) }));
  };
  const setView = (v: string) => {
    if (v === "profiles") go("view=profiles");
    else if (view !== "reels") go(profile ? profileQs(profile) : "");
  };
  /** a filter change; the Type switch also rewrites the URL (?type=carousel, nothing for reels) */
  const changeFilters = (f: TrFilters) => {
    setFilters(f);
    if (f.type !== filters.type) {
      const sp = new URLSearchParams(qs);
      if (f.type === "reel") sp.delete("type");
      else sp.set("type", f.type);
      go(sp.toString(), false);
    }
  };
  const removeChip = (key: string) => (key === "profile" ? go("") : key === "type" ? changeFilters(withoutChip(filters, key)) : setFilters((f) => withoutChip(f, key)));

  // Esc closes the filter (the lightbox and the sheet own their keys)
  useEffect(() => {
    if (!filterOpen && !menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFilterOpen(false);
        setMenu(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filterOpen, menu]);

  useStripTools(
    <FeedTools
      shape={shape}
      phone={phone}
      filterOpen={filterOpen}
      onShape={() => {
        const s = shape === "square" ? "rows" : "square";
        setShape(s);
        keep(SHAPE_KEY, s);
      }}
      onSmaller={() => {
        const z = Math.max(0, size - 1);
        setSize(z);
        keep(SIZE_KEY, String(z));
      }}
      onBigger={() => {
        const z = Math.min(4, size + 1);
        setSize(z);
        keep(SIZE_KEY, String(z));
      }}
      onFilter={() => setFilterOpen((o) => !o)}
    />,
  );

  // the open tile scrolls into view as the lightbox steps
  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!openKey) return;
    scroller.current?.querySelector(`.tr-tile[data-id="${CSS.escape(openKey)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [openKey]);

  const metaLine = view === "profiles" ? TR_COPY.profilesMeta(prof.profiles?.length ?? 0) : feed.items ? TR_COPY.meta(counts.tracked, counts.recreated, filtered ? shown.length : null) : "";
  const viewSeg = [
    { key: "reels", label: TR_COPY.trending },
    { key: "profiles", label: TR_COPY.profiles },
  ];

  const chipRow = view === "reels" && chips.length > 0 && (
    <div className="tr-chips">
      {chips.map((c) =>
        c.key === "profile" ? (
          <span key={c.key} className="tr-chip pchip">
            <button type="button" className="lbl" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((o) => !o)}>
              {c.label}
            </button>
            <button type="button" className="x" title={TR_COPY.remove} aria-label={TR_COPY.removeLabel(c.label)} onClick={() => removeChip(c.key)}>
              <X />
            </button>
            {menu && profile && (
              <span className="tr-pmenu hl-pop" role="menu">
                <button type="button" role="menuitem" className={highlights ? undefined : "on"} onClick={() => go(profileQs(profile), false)}>
                  {TR_COPY.reels}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={highlights ? "on" : undefined}
                  disabled={tiktok}
                  title={tiktok ? TR_COPY.instagramOnly : undefined}
                  onClick={() => go(profileQs(profile, "highlights"), false)}
                >
                  {TR_COPY.highlights}
                </button>
              </span>
            )}
          </span>
        ) : (
          <button key={c.key} type="button" className="tr-chip" title={phone ? undefined : TR_COPY.remove} aria-label={TR_COPY.removeLabel(c.label)} onClick={() => removeChip(c.key)}>
            {phone && c.platform ? <PlatformGlyph platform={c.platform} size={16} sw={1.9} /> : c.label}
            <X />
          </button>
        ),
      )}
    </div>
  );

  const body =
    view === "profiles" ? (
      prof.error && !prof.profiles ? (
        <Empty text={prof.error} onReload={prof.reload} />
      ) : phone ? (
        <ProfilesList rows={profileRows} onPick={pickProfile} />
      ) : (
        <ProfilesTable rows={profileRows} onPick={pickProfile} />
      )
    ) : highlights && profile ? (
      <div className="tr-hl">
        <TrendingHighlights handle={profile.handle} {...(net ? { network: net } : {})} tiktok={tiktok} state={hl} now={now} />
      </div>
    ) : feed.error && !feed.items ? (
      <Empty text={feed.error} onReload={feed.reload} />
    ) : feed.items && shown.length === 0 && !canMore ? (
      <Empty text={TR_COPY.nothing} />
    ) : (
      <TrendingReels
        rows={shown}
        shape={shape}
        size={size}
        phone={phone}
        openKey={openKey}
        tagName={tagName}
        onOpen={setOpenKey}
        onTag={(slug) => setFilters((f) => ({ ...f, tags: f.tags.includes(slug) ? f.tags : toggle(f.tags, slug) }))}
      />
    );

  const filterProps = {
    filters,
    onChange: changeFilters,
    regions,
    tags,
    tagName,
    chars,
    counts: charCounts,
    onClose: () => setFilterOpen(false),
  };

  return (
    <div className="tr-root" data-view={view}>
      {phone && (
        <div className="tr-sub">
          <Segmented items={viewSeg} value={view} onChange={setView} label={TR_COPY.views} size={32} />
        </div>
      )}
      <div className="tr-scroll" data-flush="1" ref={scroller} onScroll={onScroll}>
        {phone ? (
          <>
            {metaLine && <div className="tr-count">{metaLine}</div>}
            {chipRow}
          </>
        ) : (
          <div className="tr-head">
            <div className="tr-seg" role="group" aria-label={TR_COPY.views}>
              {viewSeg.map((s) => (
                <button key={s.key} type="button" className={view === s.key ? "on" : undefined} aria-pressed={view === s.key} onClick={() => setView(s.key)}>
                  {s.label}
                </button>
              ))}
            </div>
            <span className="tr-meta">{metaLine}</span>
            {chipRow}
          </div>
        )}
        {body}
      </div>
      {filterOpen && (phone ? <FilterSheet {...filterProps} /> : <FilterPopoverView {...filterProps} />)}
      <Lightbox items={lbItems} openKey={openKey} onOpen={setOpenKey} variant="trending" onDownload={onDownload} />
    </div>
  );
}

function X() {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12 M18 6L6 18" />
    </svg>
  );
}

function Empty({ text, onReload }: { text: string; onReload?: () => void }) {
  return (
    <div className="tr-empty">
      <span>{text}</span>
      {onReload && (
        <button type="button" onClick={onReload}>
          {TR_COPY.reload}
        </button>
      )}
    </div>
  );
}
