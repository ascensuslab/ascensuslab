"use client";

// Trending · Profiles as cards: the agency's followed profiles, mirrored. Read-only toward the agency (follow / remove are
// the agency's job). A card: avatar, network glyph + @handle + region, name, "{n} reels · {n} posts · last check {age}"
// (a "+{n} new" only if the agency's numbers say so — never invented), the profile's account types as tags (a click opens
// the Account types scope, ?view=types&type=<id>), our character or "No character yet", "Open library". Desktop 3
// columns; phone 1-up. Data: useProfiles (GET /api/trending/profiles, again on window focus).

import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useEffect, useRef, useState } from "react";
import { useFocusRefresh } from "@/components/trending/useFocusRefresh";
import { compareTypes } from "@/lib/trending/typeChoices";
import type { AccountTypeRef, TrendingProfile, TrendingProfilesAnswer, TrendingSourceKind } from "@/lib/trending/types";
import FavStar from "@/components/trending/FavStar";
import { PlatformGlyph } from "@/components/trending/TrendingReels";
import { regionTag, TR_COPY, type ProfileCard } from "@/components/trending/trendingModel";
import { useKeeper } from "@/components/studio/play/keep/useKept";
import { keepProfilesCopy, profilesCopyEpoch, profilesCopyOf } from "@/components/trending/profilesCopy";
import { PROFILES_URL, profilesEarlyOr, takeProfilesEarly } from "@/lib/early/profilesEarly";

/** The followed profiles — fetched while `on`; again on a return to the tab only while `refreshOnFocus` (OP3 / TR-8: the
 *  views that list them — the other views use them for names and characters, which a minute-old copy serves).
 *  HK1b: a mount starts from this keeper's minute-old copy (profilesCopy.ts — memory only, another keeper's is never
 *  shown); the fresh read is still made, replaces the list whole and becomes the copy; a failed one leaves what is shown. */
export function useProfiles(on: boolean, refreshOnFocus = on) {
  const who = useKeeper();
  const [state, setState] = useState<{ profiles: TrendingProfile[]; at: number; source: TrendingSourceKind; who: string; copy: boolean } | null>(() => {
    const c = on ? profilesCopyOf(who) : null;
    return c ? { ...c, who, copy: true } : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  // P1b (lib/early/profilesEarly.ts): the document's early read, for the FIRST read only — taken once, held until that
  // read has answered (an effect that runs again before it, a keeper change or dev's double effect, waits on the same
  // answer: no second GET), then never again (a focus refresh, a reload, a tick read themselves). A mount that started
  // from HK1b's copy takes nothing and leaves the slot as it is: the copy stays the only paint on a return.
  const fromCopy = useRef(state?.copy === true);
  const early = useRef<{ p: Promise<unknown> | null; done: boolean } | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const since = profilesCopyEpoch();
    early.current ??= { p: fromCopy.current ? null : takeProfilesEarly(PROFILES_URL), done: false };
    const first = early.current.done ? null : early.current;
    const readOwn = () =>
      fetch(PROFILES_URL, { cache: "no-store" }).then(async (res) => {
        const d = (await res.json().catch(() => null)) as (TrendingProfilesAnswer & { error?: unknown }) | null;
        if (!res.ok || !d || !Array.isArray(d.profiles)) throw new Error(typeof d?.error === "string" ? d.error : `The profiles didn't load (HTTP ${res.status}).`);
        return d;
      });
    profilesEarlyOr<TrendingProfilesAnswer>(first?.p ?? null, readOwn)
      .finally(() => {
        if (first) first.done = true;
      })
      .then((d) => {
        keepProfilesCopy(who, d, { since }); // HK1b: the next view within the minute starts from it
        if (live) {
          setState((was) => {
            const same = !!was && was.who === who && was.source === d.source && JSON.stringify(was.profiles) === JSON.stringify(d.profiles);
            // (an unchanged answer keeps the list — the grid's rows key on it); a copy is always replaced by the fresh answer
            if (was && same && !was.copy) return was;
            return { profiles: was && same ? was.profiles : d.profiles, at: Date.now(), source: d.source, who, copy: false };
          });
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      live = false;
    };
  }, [on, tick, who]);
  useFocusRefresh(() => setTick((t) => t + 1), on && refreshOnFocus);
  const shown = state && state.who === who ? state : null; // another keeper's list is never shown
  return { profiles: shown?.profiles ?? null, at: shown?.at ?? null, source: shown?.source ?? null, error, reload: () => setTick((t) => t + 1) };
}

function Av({ src, cls }: { src: string | null; cls: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className={cls} src={thumbUrl(src, 200)} onError={thumbFallback} alt="" loading="lazy" /> : <i className={cls} />;
}

/** a profile's account types as small tags: a click = the Account types scope filtered by that id */
/** the account-type tags, the favorites first (★; the tag's tip says it), then by name (compareTypes); a pending AI suggestion (contract §8) wears the ✨ AI chip — a suggestion, never confirmed */
export function TypeTags({ types, onType }: { types: readonly Pick<AccountTypeRef, "id" | "name" | "pending" | "favorite" | "position">[]; onType?: (id: string) => void }) {
  if (!types.length) return null;
  return (
    <span className="tr-ttags">
      {[...types].sort(compareTypes).map((t) => {
        const ai = t.pending === true;
        const what = ai ? TR_COPY.typeTagAi(t.name) : TR_COPY.typeTag(t.name);
        const tip = t.favorite ? TR_COPY.typeTagFav(what) : what;
        return (
          <button key={t.id} type="button" className={ai ? "tr-ttag ai" : "tr-ttag"} data-type-tag={t.id} data-ai={ai || undefined} aria-label={tip} title={tip} onClick={() => onType?.(t.id)}>
            {ai && <AiChip />}
            {t.favorite && <FavStar size={10} />}
            {t.name}
          </button>
        );
      })}
    </span>
  );
}

/** the CRM's violet ✨ AI chip (Sorted by AI, not confirmed yet) */
export function AiChip() {
  return (
    <span className="tr-ai" title={TR_COPY.aiChipTip} data-ai-chip>
      <span aria-hidden="true">✨</span>
      {TR_COPY.aiChip}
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
                {c.region && <span className="rg">{regionTag(c.region)}</span>}
              </div>
              {c.name && <span className="n">{c.name}</span>}
            </div>
          </div>
          <span className="st">
            {c.stats}
            {c.fresh && <span className="fr"> · {c.fresh}</span>}
          </span>
          {c.nothingPublic && (
            <span className="np" title={TR_COPY.nothingPublicTip} data-nothing-public>
              {c.nothingPublic}
            </span>
          )}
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
