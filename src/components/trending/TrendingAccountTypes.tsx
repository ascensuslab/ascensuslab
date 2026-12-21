"use client";

// Trending · Account types: the agency's categories of accounts, read-only (docs/agency/ACCOUNT_TYPES_SPEC_2026-10-16.md).
// One collapsible block per type (closed by default, by `position` — one order for every market since 2026-12-20;
// countries as sections when Country = All). The header: chevron, name, "{n} accounts · {reels} reels", the model chips (our character when the
// agency's name maps to one, else a plain chip), "Notion ↗". The body: the accounts as Profiles cards + a status chip
// (downloading / not followed — not clickable / removed; ✨ AI = an AI suggestion not confirmed yet). A click opens the
// library (?profile=<handle>). An opened block's View: Accounts ∣ 🎞 All content — the type's All content
// (view=content&account_type=<id>, the CRM feed's `type`).
// Data: useAccountTypes (GET /api/trending/account-types — the server syncs first when older than 10 minutes), again on
// window focus.

import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useEffect, useState } from "react";
import { useFocusRefresh } from "@/components/trending/useFocusRefresh";
import type { AccountType, AccountTypesAnswer, TrendingSourceKind } from "@/lib/trending/types";
import { PlatformGlyph } from "@/components/trending/TrendingReels";
import FavStar from "@/components/trending/FavStar";
import { AiChip } from "@/components/trending/TrendingProfiles";
import { regionFlag, TR_COPY, type AccountCard, type ModelChip, type TypeBlock, type TypeSection } from "@/components/trending/trendingModel";

/** The account types — fetched while `on` (the Account types scope, or a tag's filter), again on a return to the tab (useFocusRefresh). */
export function useAccountTypes(on: boolean) {
  const [state, setState] = useState<{ types: AccountType[]; source: TrendingSourceKind; asOf: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetch("/api/trending/account-types", { cache: "no-store" })
      .then(async (res) => {
        const d = (await res.json().catch(() => null)) as (AccountTypesAnswer & { error?: unknown }) | null;
        if (!res.ok || !d || !Array.isArray(d.account_types)) throw new Error(typeof d?.error === "string" ? d.error : `The account types didn't load (HTTP ${res.status}).`);
        if (live) {
          setState({ types: d.account_types, source: d.source, asOf: d.as_of });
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
  useFocusRefresh(() => setTick((t) => t + 1), on);
  return { types: state?.types ?? null, source: state?.source ?? null, asOf: state?.asOf ?? null, error, reload: () => setTick((t) => t + 1) };
}

function Av({ src, cls }: { src: string | null; cls: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className={cls} src={thumbUrl(src, 64)} onError={thumbFallback} alt="" loading="lazy" /> : <i className={cls} />;
}

/** a model chip: our character's (avatar + name) or the agency's name, plain */
export function ModelChipView({ chip }: { chip: ModelChip }) {
  return (
    <span className={`tr-mchip${chip.character ? " ch" : ""}`} data-model={chip.key}>
      {chip.character && <Av src={chip.avatar} cls="av" />}
      <span className="l">{chip.label}</span>
    </span>
  );
}

/** one account (the Profiles card's parts + the status chip); a button when its library can open */
export function AccountCardView({ c, onOpen }: { c: AccountCard; onOpen: (c: AccountCard) => void }) {
  const inner = (
    <>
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
          </div>
          {c.name && <span className="n">{c.name}</span>}
        </div>
      </div>
      <span className="st">{c.stats}</span>
      {(c.badge || c.removed || c.ai) && (
        <span className="bd">
          {c.ai && <AiChip />}
          {c.badge && (
            <span className="tr-badge" data-status={c.status} title={c.status === "not_followed" ? TR_COPY.notFollowedTip : undefined}>
              {c.badge}
            </span>
          )}
          {c.removed && (
            <span className="tr-badge rm" data-removed="true" title={TR_COPY.removedTip}>
              {TR_COPY.removed}
            </span>
          )}
        </span>
      )}
    </>
  );
  return c.open ? (
    <button type="button" className="tr-pcard tr-acard" data-handle={c.handle} data-status={c.status} aria-label={TR_COPY.openAccount(c.handle)} onClick={() => onOpen(c)}>
      {inner}
    </button>
  ) : (
    <div className="tr-pcard tr-acard off" data-handle={c.handle} data-status={c.status}>
      {inner}
    </div>
  );
}

const CHEVRON = "M9 6l6 6-6 6";

/** one account type: its header (the disclosure) and, open, its accounts */
export function TypeBlockView({ b, open, onToggle, onOpen, onContent }: { b: TypeBlock; open: boolean; onToggle: (id: string) => void; onOpen: (c: AccountCard) => void; onContent?: (b: TypeBlock) => void }) {
  return (
    <section className={`tr-type${open ? " open" : ""}`} data-type={b.id}>
      <div className="tr-tyh">
        <button type="button" className="tg" aria-expanded={open} aria-label={open ? TR_COPY.closeType(b.name) : TR_COPY.openType(b.name)} onClick={() => onToggle(b.id)}>
          <span className="cv" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d={CHEVRON} />
            </svg>
          </span>
          <span className="nm">{b.name}</span>
          {b.favorite && <FavStar tip={TR_COPY.favoriteTip} size={13} />}
          <span className="ct">{b.stats}</span>
          {b.chips.length > 0 && (
            <span className="chips">
              {b.chips.map((c) => (
                <ModelChipView key={c.key} chip={c} />
              ))}
            </span>
          )}
        </button>
        {b.notion && (
          <a className="nt" href={b.notion} target="_blank" rel="noopener noreferrer">
            {TR_COPY.notion}
          </a>
        )}
      </div>
      {open && onContent && (
        <div className="tr-tyv">
          <div className="tr-sg tr-fsw" role="group" aria-label={TR_COPY.typeView} data-seg="type-view">
            <button type="button" className="on" aria-pressed={true} data-key="accounts">
              {TR_COPY.typeAccounts}
              <span className="n">· {b.cards.length.toLocaleString("en-US")}</span>
            </button>
            <button type="button" aria-pressed={false} title={TR_COPY.typeContentTip(b.name)} data-key="content" onClick={() => onContent(b)}>
              <span className="em" aria-hidden="true">
                🎞
              </span>
              {TR_COPY.allContent}
            </button>
          </div>
        </div>
      )}
      {open && (
        <div className="tr-pcards tr-acards">
          {b.cards.map((c) => (
            <AccountCardView key={c.key} c={c} onOpen={onOpen} />
          ))}
        </div>
      )}
    </section>
  );
}

/** the list: the sections (a country's heading when Country = All), the blocks */
export function AccountTypeList({ sections, sectioned, open, onToggle, onOpen, onContent }: {
  sections: readonly TypeSection[];
  /** Country = All → the countries' headings */
  sectioned: boolean;
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpen: (c: AccountCard) => void;
  /** an opened block's « All content » (the type's All content) */
  onContent?: (b: TypeBlock) => void;
}) {
  return (
    <div className="tr-types">
      {sections.map((s) => (
        <div key={s.country || "-"} className="tr-tysec" data-country={s.country}>
          {sectioned && s.label && (
            <h2 className="tr-tysh">
              {s.label}
              {regionFlag(s.country) && <span className="fl" aria-hidden="true">{regionFlag(s.country)}</span>}
              <span className="n">{s.blocks.length.toLocaleString("en-US")}</span>
            </h2>
          )}
          {s.blocks.map((b) => (
            <TypeBlockView key={b.id} b={b} open={open.has(b.id)} onToggle={onToggle} onOpen={onOpen} onContent={onContent} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** the search box (desktop 28 high in the row; the phone's sheet 44 high, 16 px — no zoom on focus) — Account types'
 *  and, since US1, Profiles' (`onEnter`: Enter opens the first match) */
export function TypeSearch({ value, onChange, onEnter, phone = false }: { value: string; onChange: (q: string) => void; onEnter?: () => void; phone?: boolean }) {
  return (
    <label className={`tr-search${phone ? " ph" : ""}`} data-control="search">
      <svg width={phone ? 16 : 13} height={phone ? 16 : 13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <path d="M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14z M20 20l-4-4" />
      </svg>
      <input
        type="search"
        value={value}
        placeholder={TR_COPY.searchPlaceholder}
        aria-label={TR_COPY.search}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={
          onEnter
            ? (e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) onEnter();
              }
            : undefined
        }
      />
    </label>
  );
}
