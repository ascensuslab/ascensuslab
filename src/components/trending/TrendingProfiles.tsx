"use client";

// Trending · Profiles (2026-09-30, Daniel: mirror the agency's two tabs) — the profiles the agency follows,
// as cards like Adam's: the avatar (56 px round), @handle + the network glyph + the country code, the name
// under it (emoji and all), then "315 reels · checked 45 min ago" — or, while its history is still coming,
// "Downloading its history… 179 / ~540" (the "~540" only when the agency says it) in the app's working look
// (the pulsing dot, --text; Stone has no accent). A card opens that profile's library (TrendingPage:
// ?scope=profiles&profile=handle). Data: useProfiles (GET /api/trending/profiles, again on window focus).
// Profile posts (2026-10-02): "257 reels · 225 posts · checked 45 min ago" — the posts left out at 0.
// Phone: the same cards, one per row.

import { useEffect, useState } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { relTime } from "@/lib/trending/format";
import type { TrendingProfile, TrendingProfilesAnswer, TrendingSourceKind } from "@/lib/trending/types";
import { NetworkGlyph, hasNetworkGlyph } from "@/components/trending/icons";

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

function Card({ p, now, onOpen }: { p: TrendingProfile; now: number; onOpen: () => void }) {
  const downloading = p.status === "downloading";
  return (
    <button type="button" className="st-tr-profile" data-handle={p.handle} data-status={p.status} onClick={onOpen} title={`@${p.handle} — open its ${p.post_count ? "reels and posts" : "reels"}`}>
      <span className="av">
        {p.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(p.avatar_url, 200)} onError={thumbFallback} alt="" loading="lazy" />
        ) : (
          <i>{(p.name || p.handle).slice(0, 1).toUpperCase()}</i>
        )}
      </span>
      <span className="tx">
        <span className="hd">
          <b>@{p.handle}</b>
          {hasNetworkGlyph(p.network) ? (
            <span className="net" aria-label={p.network}>
              <NetworkGlyph network={p.network} size={13} />
            </span>
          ) : (
            <span className="net word">{p.network}</span>
          )}
          {p.country && <span className="cc">{p.country}</span>}
        </span>
        {p.name && <span className="nm">{p.name}</span>}
        {downloading ? (
          <span className="mt dl">
            <i />
            Downloading its history… {p.reel_count.toLocaleString()}
            {p.expected_count ? ` / ~${p.expected_count.toLocaleString()}` : " so far"}
          </span>
        ) : (
          <span className="mt">
            {p.reel_count.toLocaleString()} reel{p.reel_count === 1 ? "" : "s"}
            {p.post_count > 0 && ` · ${p.post_count.toLocaleString()} post${p.post_count === 1 ? "" : "s"}`} ·{" "}
            {p.last_check_at ? `checked ${relTime(p.last_check_at, now)}` : "not checked yet"}
          </span>
        )}
      </span>
    </button>
  );
}

export function ProfileCards({
  profiles,
  error,
  now,
  onOpen,
  onRetry,
}: {
  profiles: TrendingProfile[] | null;
  error: string | null;
  now: number;
  onOpen: (p: TrendingProfile) => void;
  onRetry: () => void;
}) {
  const errLine = error && (
    <div className="st-tr-err" role="alert">
      <span>{error}</span>
      <button type="button" className="st-link" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
  if (profiles === null) {
    return (
      <>
        {errLine}
        {!error && (
          <div className="st-hempty">
            <b>Loading…</b>
          </div>
        )}
      </>
    );
  }
  if (profiles.length === 0) {
    return (
      <>
        {errLine}
        <div className="st-hempty">
          <b>No followed profiles yet.</b>
          <span>the agency adds them on its side — their reels land here</span>
        </div>
      </>
    );
  }
  return (
    <>
      {errLine}
      <div className="st-tr-profiles">
        {profiles.map((p) => (
          <Card key={`${p.network}:${p.handle}`} p={p} now={now} onOpen={() => onOpen(p)} />
        ))}
      </div>
    </>
  );
}
