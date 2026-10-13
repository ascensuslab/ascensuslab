// Search · ⌘K — the result views, pure markup (Hairline A2, 2026-10-13 — round 7 CHANGES §2 "Parts", Search.dc.html; the
// phone package's CHANGES §2 "Search", P-Search.dc.html). No hooks: the palette (shell/Palette.tsx) and the phone screen
// (shell/PhoneSearch.tsx) own the state; the shell golden renders these to a string.
//   Desktop: group labels (26 px, 11/600 --m-faint), 40 px rows (lead 28 × 32: an 18 × 32 still — the 9:16 crop the brief
//   keeps on desktop — a 24 px avatar, a 17 px icon), the label 13/600 (mono for ids), the sub-line 12.5 --m-mute (red when
//   failed), the time on the right; one selected row (--m-sel; hover moves it); "Show more" past 8; the no-match line;
//   the Ask row (sparkle, the words, the chip, "Opens the Agent tab", ⌘↵).
//   Phone: sections (label 18/16/6, 13/600 --m-mute, a hairline on top), two-line rows ≥ 60 px (lead 34 × 44: stills at
//   their real shapes — 25 × 44 a clip, 33 × 44 a picture — a 32 px avatar, a 20 px icon), the sub-line clamped to two
//   lines, no selection; the Ask row is the last row of the list (the chip = the typed text, mono for an id).
// A row is a link (its href is the thing): the click handler opens it in place; ⌘ / middle click opens a new tab.

import type { MouseEvent, ReactNode } from "react";
import { SEARCH_COPY, rightOf, subOf, type Lead, type SearchGroup, type SearchRow } from "@/lib/search/model";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

export const ICON = {
  workflow: "M4 4h7v6H4z M13 14h7v6h-7z M7.5 10v4.5a2 2 0 0 0 2 2H13",
  model: "M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9",
  tag: "M5 9h14 M4 15h14 M10 4L8 20 M16 4l-2 16",
  sparkle: "M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z",
  chevron: "M9 6l6 6-6 6",
} as const;

function Stroke({ d, size, sw = 1.7 }: { d: string; size: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
export function Sparkle({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={ICON.sparkle} />
    </svg>
  );
}

/** a plain click opens in place (the handler); ⌘ / ctrl / shift / middle click keep the browser's own new tab */
const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

function LeadSlot({ lead, phone }: { lead: Lead; phone: boolean }) {
  if (lead.type === "icon") return <Stroke d={ICON[lead.icon]} size={phone ? 20 : 17} />;
  // previews through the small thumb variant (the originals are never touched — CLAUDE.md "originals are sacred")
  // eslint-disable-next-line @next/next/no-img-element
  if (lead.type === "avatar") return lead.src ? <img className="av" src={thumbUrl(lead.src, 200)} alt="" onError={thumbFallback} /> : <span className="av" />;
  // the phone draws the real shape (a clip 25 × 44, a picture 33 × 44); the desktop the 18 × 32 crop
  const style = phone ? { width: `${Math.round(Math.min(34, Math.max(18, lead.ar * 44)))}px` } : undefined;
  const cls = `st${lead.failed ? " fail" : ""}`;
  // eslint-disable-next-line @next/next/no-img-element
  return lead.src ? <img className={cls} src={thumbUrl(lead.src, 200)} alt="" style={style} loading="lazy" onError={thumbFallback} /> : <span className={`${cls} none`} style={style} />;
}

/** the sub-line: a note / prompt match with its words marked */
function Sub({ row, now }: { row: SearchRow; now: number }): ReactNode {
  if (row.parts?.length) return row.parts.map((p, i) => (p.hit ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>));
  return subOf(row, now);
}

// ── desktop ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export type PaletteResultsProps = {
  q: string;
  groups: readonly SearchGroup[];
  /** the selected stop (model.stopsOf order: the rows and "Show more"s, then the Ask row) */
  sel: number;
  now: number;
  /** no answer yet for this query (the previous one stays drawn; nothing spins) */
  settled: boolean;
  onHover?: (i: number) => void;
  onOpen?: (i: number) => void;
};
export function PaletteResults({ q, groups, sel, now, settled, onHover, onOpen }: PaletteResultsProps) {
  let i = 0;
  const none = settled && !!q.trim() && groups.length === 0;
  return (
    <>
      {groups.map((g) => (
        <div className="grp" key={`${g.key}:${g.label}`} role="group" aria-label={g.label}>
          <span className="gl">{g.label}</span>
          {g.rows.map((r) => {
            const at = i++;
            return (
              <a
                key={r.key}
                href={r.href}
                className={`row${at === sel ? " sel" : ""}${r.failed ? " failed" : ""}`}
                data-kind={r.kind}
                onMouseEnter={() => onHover?.(at)}
                onClick={(e) => {
                  if (!plainClick(e)) return;
                  e.preventDefault();
                  onOpen?.(at);
                }}
              >
                <span className="lead">
                  <LeadSlot lead={r.lead} phone={false} />
                </span>
                <span className={`lb${r.mono ? " mono" : ""}`}>{r.label}</span>
                <span className="sb">
                  <Sub row={r} now={now} />
                </span>
                <span className="rt">{rightOf(r, now)}</span>
              </a>
            );
          })}
          {g.more &&
            (() => {
              const at = i++;
              return (
                <button type="button" className={`row more${at === sel ? " sel" : ""}`} onMouseEnter={() => onHover?.(at)} onClick={() => onOpen?.(at)}>
                  <span className="lead" />
                  <span className="sb">{SEARCH_COPY.showMore}</span>
                </button>
              );
            })()}
        </div>
      ))}
      {none && <div className="hint">{SEARCH_COPY.noMatch(q.trim())}</div>}
    </>
  );
}

export function AskRow({ chip, selected, href, onHover, onAsk }: { chip: { text: string; mono: boolean } | null; selected: boolean; href: string; onHover?: () => void; onAsk?: () => void }) {
  return (
    <a
      href={href}
      className={`ask${selected ? " sel" : ""}`}
      data-ask
      onMouseEnter={onHover}
      onClick={(e) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        onAsk?.();
      }}
    >
      <span className="ic">
        <Sparkle size={16} />
      </span>
      <span className="w">{SEARCH_COPY.ask}</span>
      {chip && <span className={`chip${chip.mono ? " mono" : ""}`}>{chip.text}</span>}
      <span className="sp" />
      <span className="o">{SEARCH_COPY.askSub}</span>
      <span className="mono k">{SEARCH_COPY.askKey}</span>
    </a>
  );
}

export function PaletteFoot() {
  return (
    <div className="foot">
      <span>
        <span className="mono">↑↓</span> {SEARCH_COPY.foot.move}
      </span>
      <span>
        <span className="mono">↵</span> {SEARCH_COPY.foot.open}
      </span>
      <span>
        <span className="mono">⌘↵</span> {SEARCH_COPY.foot.ask}
      </span>
      <span className="sp" />
      <span className="note">{SEARCH_COPY.foot.note}</span>
    </div>
  );
}

// ── phone ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type PhoneResultsProps = {
  q: string;
  groups: readonly SearchGroup[];
  now: number;
  settled: boolean;
  chip: { text: string; mono: boolean } | null;
  askHref: string;
  onOpen?: (row: SearchRow) => void;
  onMore?: (group: SearchGroup) => void;
  onAsk?: () => void;
};
export function PhoneResults({ q, groups, now, settled, chip, askHref, onOpen, onMore, onAsk }: PhoneResultsProps) {
  const none = settled && !!q.trim() && groups.length === 0;
  return (
    <>
      {groups.map((g) => (
        <section key={`${g.key}:${g.label}`} aria-label={g.label} className="grp">
          <span className="gl">{g.label}</span>
          <div className="rows">
            {g.rows.map((r) => (
              <a
                key={r.key}
                href={r.href}
                className={`row${r.failed ? " failed" : ""}`}
                data-kind={r.kind}
                onClick={(e) => {
                  if (!plainClick(e)) return;
                  e.preventDefault();
                  onOpen?.(r);
                }}
              >
                <span className="lead">
                  <LeadSlot lead={r.lead} phone />
                </span>
                <span className="txt">
                  <span className="l1">
                    <span className={`lb${r.mono ? " mono" : ""}`}>{r.label}</span>
                    <span className="rt">{rightOf(r, now)}</span>
                  </span>
                  <span className="sb">
                    <Sub row={r} now={now} />
                  </span>
                </span>
              </a>
            ))}
            {g.more && (
              <button type="button" className="row more" onClick={() => onMore?.(g)}>
                <span className="lead" />
                <span className="txt">
                  <span className="sb">{SEARCH_COPY.showMore}</span>
                </span>
              </button>
            )}
          </div>
        </section>
      ))}
      {none && <p className="hint">{SEARCH_COPY.noMatch(q.trim())}</p>}
      <a
        href={askHref}
        className="ask"
        data-ask
        onClick={(e) => {
          if (!plainClick(e)) return;
          e.preventDefault();
          onAsk?.();
        }}
      >
        <span className="ic">
          <Sparkle size={18} />
        </span>
        <span className="txt">
          <span className="l1">
            <span className="w">{SEARCH_COPY.ask}</span>
            {chip && <span className={`chip${chip.mono ? " mono" : ""}`}>{chip.text}</span>}
          </span>
          <span className="o">{SEARCH_COPY.askSub}</span>
        </span>
        <Stroke d={ICON.chevron} size={12} sw={2.2} />
      </a>
    </>
  );
}

