"use client";

// One row of the Workflows library (slice U1, 2026-10-07; CHANGES.md "Workflows library › Row", the look Workflows
// Library.dc.html 2e / 2f) — History's BatchList row (r16, `--surface-2`), one for a system workflow, a workflow of yours,
// a preset and a model:
//   desktop — a preset's thumbs (30 round) · the name 14/700 + the agent's plug "agent · mac" + the sub ("system",
//     "v3 · saved 09:14", "Video · Wan 3.0 · 10 of 14 saved") over the step chips (ChipRow: "Gemini 3.8 Flash × 2 → Wan
//     3.0" — a free step never shows, FR; a workflow of free steps only: no chips) · the price in mono ("$0.0612 / s ·
//     your key"; nothing for a workflow nothing in it is paid) over "last run 2 h ago · 41 runs" · Run · "…" (none on a
//     model row: the cell keeps its room);
//   phone (2f) — the name, the chips as one line, the last run; Run (40) and "…";
//   a HIDDEN system workflow (S4b, RAW 2026-10-07 — "Show system workflows" lists them) — the same row dimmed, the sub
//     "hidden", no price / Run / "…": one Restore link (`onRestore`); it does not select.
// The row selects (click, Enter, Space); Run and "…" never select. Presentational: the words come in (libraryView).

import type { KeyboardEvent, MouseEvent } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { ChipRow } from "@/components/workflows/StepChips";
import { WORDS, chipLine, type LibRow } from "@/components/workflows/libraryView";

export function PlugIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 3v5 M15 3v5 M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0z M12 17v4" />
    </svg>
  );
}

export default function WorkflowRow({
  row,
  selected,
  phone,
  onSelect,
  onRun,
  onMore,
  onRestore,
}: {
  row: LibRow;
  selected: boolean;
  phone?: boolean;
  onSelect: () => void;
  onRun: () => void;
  /** null = no "…" (a model row) */
  onMore: ((e: MouseEvent<HTMLButtonElement>) => void) | null;
  /** a hidden system workflow: the row is dimmed and offers Restore instead of Run / "…" */
  onRestore?: () => void;
}) {
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect();
    }
  };
  const run = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onRun();
  };
  const more = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onMore?.(e);
  };
  if (onRestore) {
    return (
      <div className={`wf-row${phone ? " ph" : ""}`} style={{ cursor: "default" }} data-hidden="">
        <span className="wf-main" style={{ opacity: 0.5 }}>
          {phone ? (
            <>
              <b className="nm">{row.name}</b>
              {row.chips.length > 0 && <span className="cl">{chipLine(row.chips)}</span>}
            </>
          ) : (
            <>
              <span className="wf-nl">
                <b title={row.name}>{row.name}</b>
                <span className="sub">{WORDS.hiddenSub}</span>
              </span>
              <ChipRow chips={row.chips} />
            </>
          )}
        </span>
        <button type="button" className="st-link" onClick={onRestore}>
          {WORDS.restore}
        </button>
      </div>
    );
  }
  const agent = row.agent ? (
    <span className="wf-agent">
      <PlugIcon />
      {row.agentToken ? `${WORDS.agent} · ${row.agentToken}` : WORDS.agent}
    </span>
  ) : null;

  if (phone) {
    return (
      <div className={`wf-row ph${selected ? " on" : ""}`} role="button" tabIndex={0} aria-pressed={selected} onClick={onSelect} onKeyDown={key}>
        <span className="wf-main">
          <b className="nm">{row.name}</b>
          {row.chips.length > 0 && <span className="cl">{chipLine(row.chips)}</span>}
          {row.last && <span className="ls">{row.last}</span>}
        </span>
        <button type="button" className="wf-run" onClick={run}>
          {WORDS.run}
        </button>
        {onMore ? (
          <button type="button" className="wf-dots" aria-label="More" aria-haspopup="menu" onClick={more}>
            …
          </button>
        ) : (
          <span className="wf-dots blank" aria-hidden />
        )}
      </div>
    );
  }

  return (
    <div className={`wf-row${selected ? " on" : ""}`} role="button" tabIndex={0} aria-pressed={selected} onClick={onSelect} onKeyDown={key}>
      {row.thumbs.length > 0 && (
        <span className="wf-thumbs" aria-hidden>
          {row.thumbs.map((t) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={t} src={thumbUrl(t, 64)} alt="" loading="lazy" onError={thumbFallback} />
          ))}
        </span>
      )}
      <span className="wf-main">
        <span className="wf-nl">
          <b title={row.name}>{row.name}</b>
          {agent}
          {row.sub && <span className="sub">{row.sub}</span>}
        </span>
        <ChipRow chips={row.chips} />
      </span>
      <span className="wf-price">
        {row.price && <span className="num">{row.price}</span>}
        {row.last && <span>{row.last}</span>}
      </span>
      <button type="button" className="wf-run" onClick={run}>
        {WORDS.run}
      </button>
      {onMore ? (
        <button type="button" className="wf-dots" aria-label="More" aria-haspopup="menu" onClick={more}>
          …
        </button>
      ) : (
        <span className="wf-dots blank" aria-hidden />
      )}
    </div>
  );
}
