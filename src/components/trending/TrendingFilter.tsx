"use client";

// Trending's ONE filter (slice U6, 2026-10-12 — Hairline README §7 "Filter popover", Trending.dc.html's popover; the
// phone package's CHANGES §6 "Filter sheet"; D14 adds the Character group, small, not drawn).
// Desktop: a popover at top 54 / right 12, 300 px, padding 14, radius 6, the popup glass (--m-panel + blur 40
// saturate 1.8, the edge + the .5 shadow — the Feed filter's recipe), gap 16; a click outside closes it (the wrapper).
//   Type      a 30 px segmented Reels / Carousels (Daniel, 2026-10-13 — not drawn; the old app's switch)
//   Platform  two 44 × 32 logo toggles (radius 5, outlined; on = --m-btn)
//   Region    28 px chips, radius 4, 12.5 px — the regions in the data
//   Tags      26 px chips, 12 px — the top 10 (left out while the feed carries no tags)
//   Recreated a 30 px segmented All / Yes / Not yet
//   Sort      a 30 px segmented Most viewed / Newest
//   Character rows like the Feed filter's (32 px, the round 20 px avatar, the name, ✓): Any · each character · Unassigned
// Phone: the shell's Sheet ("Filter" + Done, the scrim "Close the filter"), labels 13/600, the platform buttons 44 × 44
// (20 px logos), 36 px region / tag chips, 36 px segmented controls, the character rows 48 px. Controls apply at once.

import Sheet from "@/components/shell/Sheet";
import Segmented from "@/components/shell/Segmented";
import { PlatformGlyph } from "@/components/trending/TrendingReels";
import {
  PLATFORMS,
  PLATFORM_NAME,
  TR_COPY,
  UNASSIGNED,
  regionName,
  toggle,
  type OurCharacter,
  type RecreatedFilter,
  type SortKey,
  type TrFilters,
  type TrType,
} from "@/components/trending/trendingModel";

/** the Type switch (Daniel, 2026-10-13 — the old app's Reels | Carousels, back; the agency is asked for one kind) */
const TYPES: { key: TrType; label: string }[] = [
  { key: "reel", label: TR_COPY.reels },
  { key: "carousel", label: TR_COPY.carousels },
];

const RECREATED: { key: RecreatedFilter; label: string }[] = [
  { key: "all", label: TR_COPY.all },
  { key: "yes", label: TR_COPY.yes },
  { key: "no", label: TR_COPY.notYet },
];
const SORTS: { key: SortKey; label: string }[] = [
  { key: "views", label: TR_COPY.mostViewed },
  { key: "newest", label: TR_COPY.newest },
];

export type FilterProps = {
  filters: TrFilters;
  onChange: (f: TrFilters) => void;
  regions: readonly string[];
  tags: readonly string[];
  tagName: (slug: string) => string;
  chars: readonly OurCharacter[];
  /** reels per character id (and UNASSIGNED) in the current list */
  counts: ReadonlyMap<string, number>;
  onClose: () => void;
};

function Avatar({ src }: { src: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" loading="lazy" /> : <i />;
}

/** the desktop popover's groups */
export function FilterPopoverView({ filters: f, onChange, regions, tags, tagName, chars, counts, onClose }: FilterProps) {
  const set = (patch: Partial<TrFilters>) => onChange({ ...f, ...patch });
  const seg = (on: boolean) => (on ? "on" : undefined);
  const charRows: { key: string | null; label: string; avatar?: string | null }[] = [
    { key: null, label: TR_COPY.any },
    ...chars.map((c) => ({ key: c.id, label: c.name, avatar: c.avatar })),
    { key: UNASSIGNED, label: TR_COPY.unassigned },
  ];
  return (
    <div className="tr-filtwrap" onClick={onClose}>
      <div className="tr-filter" role="dialog" aria-label={TR_COPY.filter} onClick={(e) => e.stopPropagation()}>
        <div className="grp">
          <span className="lab">{TR_COPY.type}</span>
          <div className="seg n2" role="group" aria-label={TR_COPY.type}>
            {TYPES.map((o) => (
              <button key={o.key} type="button" className={seg(f.type === o.key)} aria-pressed={f.type === o.key} onClick={() => set({ type: o.key })}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grp">
          <span className="lab">{TR_COPY.platform}</span>
          <div className="pfs">
            {PLATFORMS.map((p) => (
              <button key={p} type="button" className={seg(f.platforms.includes(p))} title={PLATFORM_NAME[p]} aria-label={PLATFORM_NAME[p]} aria-pressed={f.platforms.includes(p)} onClick={() => set({ platforms: toggle(f.platforms, p) })}>
                <PlatformGlyph platform={p} size={17} sw={1.9} />
              </button>
            ))}
          </div>
        </div>
        {regions.length > 0 && (
          <div className="grp">
            <span className="lab">{TR_COPY.region}</span>
            <div className="chips rg">
              {regions.map((c) => (
                <button key={c} type="button" className={seg(f.regions.includes(c))} aria-pressed={f.regions.includes(c)} onClick={() => set({ regions: toggle(f.regions, c) })}>
                  {regionName(c)}
                </button>
              ))}
            </div>
          </div>
        )}
        {tags.length > 0 && (
          <div className="grp">
            <span className="lab">{TR_COPY.tags}</span>
            <div className="chips tg">
              {tags.map((t) => (
                <button key={t} type="button" className={seg(f.tags.includes(t))} aria-pressed={f.tags.includes(t)} onClick={() => set({ tags: toggle(f.tags, t) })}>
                  #{tagName(t).replace(/^#/, "")}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="grp">
          <span className="lab">{TR_COPY.recreated}</span>
          <div className="seg n3" role="group" aria-label={TR_COPY.recreated}>
            {RECREATED.map((o) => (
              <button key={o.key} type="button" className={seg(f.recreated === o.key)} aria-pressed={f.recreated === o.key} onClick={() => set({ recreated: o.key })}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grp">
          <span className="lab">{TR_COPY.sort}</span>
          <div className="seg n2" role="group" aria-label={TR_COPY.sort}>
            {SORTS.map((o) => (
              <button key={o.key} type="button" className={seg(f.sort === o.key)} aria-pressed={f.sort === o.key} onClick={() => set({ sort: o.key })}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grp chars">
          <span className="lab">{TR_COPY.character}</span>
          {charRows.map((c) => (
            <button key={c.key ?? "any"} type="button" className="ch" data-character={c.key ?? "any"} aria-pressed={f.character === c.key} onClick={() => set({ character: c.key })}>
              {c.key !== null && c.key !== UNASSIGNED && <Avatar src={c.avatar ?? null} />}
              <span className="nm">{c.label}</span>
              {c.key !== null && <span className="n">{(counts.get(c.key) ?? 0).toLocaleString("en-US")}</span>}
              <span className="ok">{f.character === c.key ? "✓" : ""}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const CHECK = "M5 12.5l4.5 4.5L19 7.5";

/** the phone's sheet */
export function FilterSheet({ filters: f, onChange, regions, tags, tagName, chars, counts, onClose }: FilterProps) {
  const set = (patch: Partial<TrFilters>) => onChange({ ...f, ...patch });
  const charRows: { key: string | null; label: string; avatar?: string | null }[] = [
    { key: null, label: TR_COPY.any },
    ...chars.map((c) => ({ key: c.id, label: c.name, avatar: c.avatar })),
    { key: UNASSIGNED, label: TR_COPY.unassigned },
  ];
  return (
    <Sheet title={TR_COPY.filter} closeLabel={TR_COPY.closeFilter} onClose={onClose}>
      <div className="tr-sheet">
        <div className="fd-sgrp">
          <span className="lab">{TR_COPY.type}</span>
          <Segmented items={TYPES.map((o) => ({ key: o.key, label: o.label }))} value={f.type} onChange={(k) => set({ type: k as TrType })} label={TR_COPY.type} size={36} fill />
        </div>
        <div className="fd-sgrp">
          <span className="lab">{TR_COPY.platform}</span>
          <div className="tr-spfs">
            {PLATFORMS.map((p) => (
              <button key={p} type="button" className={f.platforms.includes(p) ? "on" : undefined} aria-label={PLATFORM_NAME[p]} aria-pressed={f.platforms.includes(p)} onClick={() => set({ platforms: toggle(f.platforms, p) })}>
                <PlatformGlyph platform={p} size={20} sw={1.9} />
              </button>
            ))}
          </div>
        </div>
        {regions.length > 0 && (
          <div className="fd-sgrp">
            <span className="lab">{TR_COPY.region}</span>
            <div className="fd-stoggles">
              {regions.map((c) => (
                <button key={c} type="button" className={f.regions.includes(c) ? "on" : undefined} aria-pressed={f.regions.includes(c)} onClick={() => set({ regions: toggle(f.regions, c) })}>
                  {regionName(c)}
                </button>
              ))}
            </div>
          </div>
        )}
        {tags.length > 0 && (
          <div className="fd-sgrp">
            <span className="lab">{TR_COPY.tags}</span>
            <div className="fd-stoggles tr-stags">
              {tags.map((t) => (
                <button key={t} type="button" className={f.tags.includes(t) ? "on" : undefined} aria-pressed={f.tags.includes(t)} onClick={() => set({ tags: toggle(f.tags, t) })}>
                  #{tagName(t).replace(/^#/, "")}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="fd-sgrp">
          <span className="lab">{TR_COPY.recreated}</span>
          <Segmented items={RECREATED.map((o) => ({ key: o.key, label: o.label }))} value={f.recreated} onChange={(k) => set({ recreated: k as RecreatedFilter })} label={TR_COPY.recreated} size={36} fill />
        </div>
        <div className="fd-sgrp">
          <span className="lab">{TR_COPY.sort}</span>
          <Segmented items={SORTS.map((o) => ({ key: o.key, label: o.label }))} value={f.sort} onChange={(k) => set({ sort: k as SortKey })} label={TR_COPY.sort} size={36} fill />
        </div>
        <div className="fd-sgrp chars">
          <span className="lab">{TR_COPY.character}</span>
          {charRows.map((c) => (
            <button key={c.key ?? "any"} type="button" className="fd-sch tr-sch" data-character={c.key ?? "any"} aria-pressed={f.character === c.key} onClick={() => set({ character: c.key })}>
              {c.key !== null && c.key !== UNASSIGNED && <Avatar src={c.avatar ?? null} />}
              <span className="nm">{c.label}</span>
              {c.key !== null && <span className="n">{(counts.get(c.key) ?? 0).toLocaleString("en-US")}</span>}
              <span className="ok">
                {f.character === c.key && (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={CHECK} />
                  </svg>
                )}
              </span>
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
