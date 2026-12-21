"use client";

// Followed profiles › All content (TH-AC1, 2026-12-06): the pieces the Hub (TrendingPage) puts on the tab —
//   · the switch top left of the filter row: "👤 Profiles · N" ∣ "🎞 All content" (N = the profiles shown);
//   · All content's filter row (the tab's Network + Region, then Reels ∣ Posts, Account type, Character, Sort — the
//     kind's list, Oldest included) and the phone sheet's groups (2026-12-20: no Status, no Posted — DONE-GONE; the
//     Account type = the CRM feed's `type`, also how an opened account type shows its All content);
//   · a card's profile chip (avatar · network glyph · @handle) — a click opens that profile's library.
// The list itself is a library grid (TrendingReels `library`) fed by useAllContent (GET /api/trending/profiles/feed).

import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { PlatformGlyph } from "@/components/trending/TrendingReels";
import {
  CharacterChips,
  CharacterDrop,
  Chips,
  Count,
  Drop,
  MenuRow,
  Seg,
  SheetGroup,
  TypeDrop,
  networkOpts,
  regionOpts,
  type SegOpt,
} from "@/components/trending/TrendingFilter";
import {
  CONTENT_SORTS,
  CONTENT_SORT_WORD,
  NETWORK_ORDER,
  SORT_TIP,
  TR_COPY,
  contentDefaultSort,
  contentSortOf,
  shortName,
  type ContentChip,
  type ContentFilters,
  type ContentKind,
  type ContentSort,
  type FollowedMode,
  type OurCharacter,
  type Platform,
} from "@/components/trending/trendingModel";
import { typeChoiceOf, typeKeyOf, type TypeChoice } from "@/lib/trending/typeChoices";

/** the switch: Profiles (the cards) ∣ All content (one grid) — a pushed view each, kept per browser */
export function FollowedSwitch({ mode, n, onPick, phone = false }: { mode: FollowedMode; n: number | null; onPick: (m: FollowedMode) => void; phone?: boolean }) {
  const opts: { key: FollowedMode; em: string; label: string; tip: string; n: number | null }[] = [
    { key: "profiles", em: "👤", label: TR_COPY.profiles, tip: TR_COPY.profilesModeTip, n },
    { key: "content", em: "🎞", label: TR_COPY.allContent, tip: TR_COPY.allContentTip, n: null },
  ];
  return (
    <div className={`tr-sg tr-fsw${phone ? " ph" : ""}`} role="group" aria-label={TR_COPY.followedSwitch} data-seg="followed" style={phone ? { gridTemplateColumns: "repeat(2, minmax(0,1fr))" } : undefined}>
      {opts.map((o) => {
        const on = o.key === mode;
        return (
          <button key={o.key} type="button" className={on ? "on" : undefined} aria-pressed={on} title={o.tip} data-key={o.key} onClick={() => !on && onPick(o.key)}>
            <span className="em" aria-hidden="true">
              {o.em}
            </span>
            {o.label}
            {o.n !== null && <span className="n">· {o.n.toLocaleString("en-US")}</span>}
          </button>
        );
      })}
    </div>
  );
}

const kindOpts = (kind: ContentKind, total: number | null): SegOpt[] => [
  { key: "reels", label: TR_COPY.reels, count: kind === "reels" ? total : null },
  { key: "posts", label: TR_COPY.posts, count: kind === "posts" ? total : null },
];
/** a Sort's tip (SORT_TIP); Newest and Oldest none (here they read the posting date — the route's, not the Hub's) */
const sortTipOf = (k: ContentSort): string | undefined => (k === "oldest" || k === "newest" ? undefined : SORT_TIP[k]);

/** All content's Sort: the kind's list (Reels: Trending now · Trending (all time) · Newest · Most views · Most likes ·
 *  Oldest — TH-AC2; Posts: Newest · Most likes · Oldest); on = anything but the kind's default */
function ContentSortDrop({ kind, value, onPick }: { kind: ContentKind; value: ContentSort; onPick: (s: ContentSort) => void }) {
  return (
    <Drop label={CONTENT_SORT_WORD[value]} chosen={value !== contentDefaultSort(kind)} title={sortTipOf(value) ?? TR_COPY.sortTip} control="sort">
      {(close) => (
        <>
          {CONTENT_SORTS[kind].map((k) => (
            <MenuRow
              key={k}
              on={k === value}
              label={CONTENT_SORT_WORD[k]}
              data={k}
              title={sortTipOf(k)}
              onPick={() => {
                onPick(k);
                close();
              }}
            />
          ))}
        </>
      )}
    </Drop>
  );
}

export type ContentBarProps = {
  f: ContentFilters;
  /** the Region choices (the followed profiles' countries) */
  regions: readonly string[];
  chars: readonly OurCharacter[];
  /** the Account type choices (the followed profiles' types — profileTypeChoices) */
  types: readonly TypeChoice[];
  /** the whole list's size (the route's total) — null until it answered */
  total: number | null;
  count: string;
  onChange: (patch: Partial<ContentFilters>) => void;
};

/** the desktop's filter row (after the switch) */
export function ContentBar({ f, regions, chars, types, total, count, onChange }: ContentBarProps) {
  return (
    <>
      <Seg label={TR_COPY.network} opts={networkOpts(NETWORK_ORDER)} value={f.network ?? "all"} onPick={(k) => onChange({ network: k === "all" ? null : (k as Platform) })} />
      {regions.length > 0 && <Seg label={TR_COPY.region} opts={regionOpts(regions)} value={f.country ?? "all"} onPick={(k) => onChange({ country: k === "all" ? null : k })} />}
      <Seg label={TR_COPY.type} opts={kindOpts(f.kind, total)} value={f.kind} onPick={(k) => onChange({ kind: k as ContentKind })} />
      {(types.length > 0 || f.accountType) && <TypeDrop types={types} value={f.accountType ?? null} onPick={(id) => onChange({ accountType: id })} />}
      <CharacterDrop chars={chars} value={f.character} onPick={(id) => onChange({ character: id })} />
      <ContentSortDrop kind={f.kind} value={contentSortOf(f.kind, f.sort)} onPick={(s) => onChange({ sort: s })} />
      <span className="sp" />
      <Count text={count} />
    </>
  );
}

/** the phone's filter sheet */
export function ContentSheet({ f, regions, chars, types, total, onChange }: Omit<ContentBarProps, "count">) {
  return (
    <>
      <SheetGroup label={TR_COPY.network}>
        <Seg phone label={TR_COPY.network} opts={networkOpts(NETWORK_ORDER)} value={f.network ?? "all"} onPick={(k) => onChange({ network: k === "all" ? null : (k as Platform) })} />
      </SheetGroup>
      {regions.length > 0 && (
        <SheetGroup label={TR_COPY.region}>
          <Seg phone label={TR_COPY.region} opts={regionOpts(regions)} value={f.country ?? "all"} onPick={(k) => onChange({ country: k === "all" ? null : k })} />
        </SheetGroup>
      )}
      <SheetGroup label={TR_COPY.type}>
        <Seg phone label={TR_COPY.type} opts={kindOpts(f.kind, total)} value={f.kind} onPick={(k) => onChange({ kind: k as ContentKind })} />
      </SheetGroup>
      {(types.length > 0 || f.accountType) && (
        <SheetGroup label={TR_COPY.accountType}>
          <Chips
            filled
            data="account_type"
            opts={[{ key: "", label: TR_COPY.all }, ...types.map((t) => ({ key: t.id, label: t.name })), ...(f.accountType && !typeChoiceOf(types, f.accountType) ? [{ key: f.accountType, label: TR_COPY.accountType }] : [])]}
            on={(k) => typeKeyOf(types, f.accountType) === k}
            onPick={(k) => onChange({ accountType: k || null })}
          />
        </SheetGroup>
      )}
      <SheetGroup label={TR_COPY.character}>
        <CharacterChips chars={chars} value={f.character} onPick={(id) => onChange({ character: id })} short={shortName} />
      </SheetGroup>
      <SheetGroup label={TR_COPY.sort}>
        <Chips filled data="sort" opts={CONTENT_SORTS[f.kind].map((k) => ({ key: k, label: CONTENT_SORT_WORD[k] }))} on={(k) => k === contentSortOf(f.kind, f.sort)} onPick={(k) => onChange({ sort: k as ContentSort })} />
      </SheetGroup>
    </>
  );
}

/** a card's profile chip: avatar · the network's glyph · @handle → that profile's library */
export function ProfileChip({ chip, onOpen }: { chip: ContentChip; onOpen: (chip: ContentChip) => void }) {
  const tip = TR_COPY.openProfileLibrary(chip.handle);
  return (
    <button type="button" className="tr-by" title={tip} aria-label={tip} data-profile={`${chip.network}:${chip.handle}`} onClick={() => onOpen(chip)}>
      {chip.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="av" src={thumbUrl(chip.avatar, 64)} onError={thumbFallback} alt="" loading="lazy" />
      ) : (
        <i className="av" />
      )}
      {chip.platform && <PlatformGlyph platform={chip.platform} size={12} sw={2} />}
      <span className="h">@{chip.handle}</span>
    </button>
  );
}
