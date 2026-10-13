"use client";

// Trending · Profiles (2026-09-30 data; the Hairline table since slice U6, 2026-10-12 — Hairline README §7 "Profiles
// view", H-Trending-Profiles.dc.html, round 7 CHANGES §9 "Profiles table" (the For column); the phone package's CHANGES
// §6 "Profile row"). Display only: a row click filters the reels to that profile.
// Desktop: a 34 px header + 64 px rows on PROFILE_GRID — Profile (38 px avatar + @handle 13/600 + the name 12 px),
// For (the 22 px ROUND avatar + our name, or "—"), the platform logo, Region, Followers, Tracked, Recreated, Latest
// (four 28 × 50 thumbs). NO Follow / Following column (Daniel, 2026-10-12: the agency adds and removes profiles on its
// side), so Latest takes its width.
// Phone: rows (40 px avatar; @handle 15/600 + the logo; "{name} · {region}"; line 2 = the For chip (18 px avatar,
// radius 3, outlined) or "—" + Followers · Tracked · Recreated). No Follow button there either (the same decision).
// Data: useProfiles (GET /api/trending/profiles, again on window focus).

import { useEffect, useRef, useState } from "react";
import VideoStill from "@/components/ui/VideoStill";
import type { TrendingItem, TrendingProfile, TrendingProfilesAnswer, TrendingSourceKind } from "@/lib/trending/types";
import { PlatformGlyph } from "@/components/trending/TrendingReels";
import { PROFILE_GRID, TR_COPY, type ProfileRow } from "@/components/trending/trendingModel";
import { useLatestOf } from "@/components/trending/useTrendingContext";

/** The followed profiles — fetched while `on` (the Profiles scope), again when the window regains focus. */
export function useProfiles(on: boolean) {
  const [state, setState] = useState<{ profiles: TrendingProfile[]; at: number; source: TrendingSourceKind } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetch("/api/trending/profiles", { cache: "no-store" })
      .then(async (res) => {
        const d = (await res.json().catch(() => null)) as (TrendingProfilesAnswer & { error?: unknown }) | null;
        if (!res.ok || !d || !Array.isArray(d.profiles)) throw new Error(typeof d?.error === "string" ? d.error : `The profiles didn't load (HTTP ${res.status}).`);
        if (live) {
          setState({ profiles: d.profiles, at: Date.now(), source: d.source });
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      live = false;
    };
  }, [on, tick]);
  useEffect(() => {
    if (!on) return;
    const onFocus = () => setTick((t) => t + 1);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [on]);
  return { profiles: state?.profiles ?? null, at: state?.at ?? null, source: state?.source ?? null, error, reload: () => setTick((t) => t + 1) };
}

function Av({ src, cls }: { src: string | null; cls: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className={cls} src={src} alt="" loading="lazy" /> : <i className={cls} />;
}

/** the desktop table */
/** the Latest cell: four 28 × 50 stills, asked from the agency once the row is on screen */
function Latest({ p, withNetwork, items }: { p: TrendingProfile; withNetwork: boolean; items?: TrendingItem[] }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const got = useLatestOf(p, withNetwork, ref);
  return (
    <div className="lt" ref={ref}>
      {(items ?? got).map((it) =>
        it.media[0]?.url ? <VideoStill key={it.id} src={it.media[0].url} poster={it.media[0].poster_url} thumbWidth={64} hoverPlay={false} className="th" /> : null,
      )}
    </div>
  );
}

export function ProfilesTable({ rows, latest, onPick }: {
  rows: readonly { row: ProfileRow; profile: TrendingProfile }[];
  /** the golden's fixed thumbs (the page lets each cell ask for its own) */
  latest?: (p: TrendingProfile) => TrendingItem[];
  onPick: (p: TrendingProfile) => void;
}) {
  return (
    <div className="tr-ptable" role="table">
      <div className="tr-phead" role="row" style={{ gridTemplateColumns: PROFILE_GRID }}>
        {TR_COPY.cols.map((c, i) => (
          <span key={i} role="columnheader" className={i >= 4 && i <= 6 ? "r" : undefined}>
            {c}
          </span>
        ))}
      </div>
      {rows.map(({ row: r, profile: p }) => (
        <div key={r.key} className="tr-prow" role="row" data-handle={r.handle} style={{ gridTemplateColumns: PROFILE_GRID }} onClick={() => onPick(p)}>
          <div className="who">
            <Av src={r.avatar} cls="av" />
            <div className="tx">
              <span className="h">{r.at}</span>
              {r.name && <span className="n">{r.name}</span>}
            </div>
          </div>
          <div className="for">
            {r.character ? (
              <>
                <Av src={r.character.avatar} cls="ca" />
                <span className="cn">{r.character.name}</span>
              </>
            ) : (
              <span className="no">{TR_COPY.dash}</span>
            )}
          </div>
          <span className="pf" title={r.platformName}>
            {r.platform && <PlatformGlyph platform={r.platform} size={16} sw={1.9} />}
          </span>
          <span className="rg">{r.regionName}</span>
          <span className={`r tn fol${r.followers === TR_COPY.dash ? " no" : ""}`}>{r.followers}</span>
          <span className="r tn">{r.tracked}</span>
          <span className="r tn">{r.recreated}</span>
          <Latest p={p} withNetwork={rows.filter((x) => x.profile.handle === p.handle).length > 1} items={latest?.(p)} />
        </div>
      ))}
    </div>
  );
}

/** the phone's rows */
export function ProfilesList({ rows, onPick }: { rows: readonly { row: ProfileRow; profile: TrendingProfile }[]; onPick: (p: TrendingProfile) => void }) {
  return (
    <div className="tr-plist">
      {rows.map(({ row: r, profile: p }) => (
        <div key={r.key} className="tr-prow-p" data-handle={r.handle}>
          <button type="button" className="hit" aria-label={r.aria} onClick={() => onPick(p)} />
          <Av src={r.avatar} cls="av" />
          <div className="l1">
            <span className="h">
              <b>{r.at}</b>
              {r.platform && (
                <span className="pf" role="img" aria-label={r.platformName}>
                  <PlatformGlyph platform={r.platform} size={14} sw={1.9} />
                </span>
              )}
            </span>
            {r.sub && <span className="sub">{r.sub}</span>}
          </div>
          <div className="l2">
            {r.character ? (
              <span className="forc" title={TR_COPY.forTip(r.character.name)}>
                <Av src={r.character.avatar} cls="ca" />
                <span className="cn">{r.character.name}</span>
              </span>
            ) : (
              <span className="no">{TR_COPY.dash}</span>
            )}
            <span className="sp" />
            {[
              [r.followers, TR_COPY.followers],
              [r.tracked, TR_COPY.tracked],
              [r.recreated, TR_COPY.recreated],
            ].map(([v, l]) => (
              <span key={l} className="st">
                <b className="tn">{v}</b>
                <span>{l}</span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
