"use client";

// Trending · Profiles as cards (round 9, slice H1, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §6,
// Trending-Profiles.dc.html; §8 "Profiles" for the phone). The agency's followed profiles, mirrored; the round 7 table
// (and its For column, its Latest thumbs) is gone. Read-only toward the agency: no Follow form, Scrap Stories,
// Auto-follow or Remove (they are the agency's job).
// Desktop: 3 columns, flush; each cell padding 16, gap 12, hairlines inset -1px 0 0 / inset 0 -1px 0 --m-edge. A cell:
// the 52 px avatar (radius 6, 50% 20%), the network glyph 14 + @handle 14/600 + the region code 11/600 --m-mute; the
// name 12.5 --m-mute; "{n} reels · {n} posts · last check {age}" 12.5 --m-mute tabular (+ " · +{n} new" 600 --m-ink
// when the agency's numbers say so — they do not today, so it is left out, never invented); our character (a round
// 20 px avatar + "For Elena/Valentine" 12.5/500) or "No character yet" (--m-faint); "Open library" (30 high, outline).
// Phone: the same parts 1-up (padding 14px 12px; avatar 48, handle 15/600, name 13, stats 13, For 22 / 13.5,
// "Open library" 44 high).
// Data: useProfiles (GET /api/trending/profiles, again on window focus).
// AT1 (2026-10-16): under the stats, the profile's account types as small tags (TypeTags) — a click opens the Account types
// scope filtered by that id (?view=types&type=<id>).

import { useEffect, useState } from "react";
import type { TrendingProfile, TrendingProfilesAnswer, TrendingSourceKind } from "@/lib/trending/types";
import { PlatformGlyph } from "@/components/trending/TrendingReels";
import { TR_COPY, type ProfileCard } from "@/components/trending/trendingModel";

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

/** a profile's account types as small tags (AT1, 2026-10-16): a click = the Account types scope filtered by that id */
export function TypeTags({ types, onType }: { types: readonly { id: string; name: string }[]; onType?: (id: string) => void }) {
  if (!types.length) return null;
  return (
    <span className="tr-ttags">
      {types.map((t) => (
        <button key={t.id} type="button" className="tr-ttag" data-type-tag={t.id} aria-label={TR_COPY.typeTag(t.name)} title={TR_COPY.typeTag(t.name)} onClick={() => onType?.(t.id)}>
          {t.name}
        </button>
      ))}
    </span>
  );
}

/** the cards (desktop 3-up, the phone 1-up — the CSS decides) */
export function ProfileCards({ cards, onOpen, onType }: { cards: readonly { card: ProfileCard; profile: TrendingProfile }[]; onOpen: (p: TrendingProfile) => void; onType?: (id: string) => void }) {
  return (
    <div className="tr-pcards">
      {cards.map(({ card: c, profile: p }) => (
        <div key={c.key} className="tr-pcard" data-handle={c.handle}>
          <div className="who">
            <Av src={c.avatar} cls="av" />
            <div className="tx">
              <div className="l1">
                {c.platform && (
                  <span className="pf" role="img" aria-label={c.platformName}>
                    <PlatformGlyph platform={c.platform} size={14} sw={1.9} />
                  </span>
                )}
                <span className="h">{c.at}</span>
                {c.region && <span className="rg">{c.region}</span>}
              </div>
              {c.name && <span className="n">{c.name}</span>}
            </div>
          </div>
          <span className="st">
            {c.stats}
            {c.fresh && <span className="fr"> · {c.fresh}</span>}
          </span>
          <TypeTags types={c.types} onType={onType} />
          <div className="for">
            {c.character ? (
              <>
                <Av src={c.character.avatar} cls="ca" />
                <span className="cn">{TR_COPY.forLine(c.character.name)}</span>
              </>
            ) : (
              <span className="no">{TR_COPY.noCharacter}</span>
            )}
            <span className="sp" />
            <button type="button" className="open" onClick={() => onOpen(p)}>
              {TR_COPY.openLibrary}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
