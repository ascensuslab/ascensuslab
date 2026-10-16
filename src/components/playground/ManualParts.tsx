"use client";

// "Do manually" — the Playground's parts (slice M1, 2026-10-16; the brief §2). ModelPage.tsx owns the state; these draw:
//   ManualHeadView   the hand-off's block above the prompt: "Do manually" · her avatar + name · the clip ("@handle · 0:11";
//                    "Preparing the clip…" while our copy is made), the Outfit row — the Copy sheet's control: Auto (the
//                    Haiku pick on open; her ★ default wins) · Pick… (the Library window) · Own clothes · None —, the note
//                    to the agent (→ the workflow's `extra`, as the Copy sheet's note)
//   PrepareButton    "Prepare with… ▾" beside Reset (desktop footer): Wan 3.0 · Seedance 2.5 — only the workflow whose
//                    model is the page's model enabled, the other greyed "switch the model first"
//   PrepareLineView  under it: "Preparing with Wan 3.0…" · "Prepared with Wan 3.0 · run 5e35 · $0.0049  Open the run" + the
//                    notes ("The clip was trimmed to 14 s.") · a failure's words. Counts only, no spinner.
// Phone: the same block in the one column; the picker menus as bottom sheets; Prepare in the bottom bar's menu
// (ModelPage's PhonePrepareMenu).

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { PopoverMenu } from "@/components/shell/Sheet";
import { CS_COPY, OUTFIT_MODES, clock, outfitWords, type OutfitMode, type PickState } from "@/components/trending/copy/copyModel";
import { MANUAL_COPY, runHref, type PrepareItem } from "@/components/playground/manualView";

export type OutfitRowItem = { id: string; url: string; name: string };
export type PrepState =
  | { state: "idle" }
  | { state: "running"; label: string }
  | { state: "done"; line: string; runId: string; notes: string[]; cancelled?: boolean }
  | { state: "failed"; error: string; runId?: string | null };

function Caret({ up = false }: { up?: boolean }) {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={up ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
    </svg>
  );
}

/** a fixed menu under / over a button (the panel scrolls; a menu inside it would be clipped) — closes on Esc, a click
 *  outside, a scroll. The button's ref is the caller's. */
type MenuAt = { left: number; top?: number; bottom?: number };
function useFixedMenu(btn: RefObject<HTMLElement | null>, cls: string): [MenuAt | null, (prefer?: "down" | "up", room?: number) => void, () => void] {
  const [at, setAt] = useState<MenuAt | null>(null);
  useEffect(() => {
    if (!at) return;
    const since = Date.now();
    const close = () => setAt(null);
    const onScroll = () => Date.now() - since > 250 && close();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest?.(`.${cls}`) && !btn.current?.contains(t)) close();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [at, cls, btn]);
  const toggle = (prefer: "down" | "up" = "down", room = 300) => {
    if (at) return setAt(null);
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const up = prefer === "up" || window.innerHeight - r.bottom < room;
    setAt({ left: Math.max(8, Math.min(r.left, window.innerWidth - 328)), ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
  };
  return [at, toggle, () => setAt(null)];
}

// ── the Outfit row (Daniel 2026-10-16: "it should be a selection, it should open the wardrobe" — the Copy sheet's control) ─
/** Auto (the Haiku pick on open — her ★ default outfit wins when she has one) · Pick… (the Library window on the
 *  wardrobe's outfits) · Own clothes · None — no list, no scrolling popover anywhere in the row */
export type OutfitRowProps = {
  mode: OutfitMode;
  /** Auto's value: her ★ default outfit (no call), else the pick's state (null = not asked yet) */
  auto: { kind: "default"; outfit: OutfitRowItem } | { kind: "pick"; pick: PickState | null };
  /** Pick…'s outfit (chosen in the Library) */
  byHand: OutfitRowItem | null;
  onMode: (m: OutfitMode) => void;
  onTryAgain: () => void;
  onLibrary: () => void;
  phone: boolean;
};
/** "Auto · <description cut at 60>" (the route names the outfit by its description already; cut again for safety) */
const cut60 = (s: string) => (s.length > 60 ? `${s.slice(0, 59).trimEnd()}…` : s);

export function OutfitRowView(p: OutfitRowProps) {
  const labels = p.phone ? CS_COPY.modesPhone : CS_COPY.modes;
  const thumb = (o: { url: string; name: string } | null) => (
    <div className={`cs-ofit${o ? " on" : ""}`}>
      {o && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(o.url, 200)} alt={o.name} onError={thumbFallback} />
      )}
    </div>
  );
  let block: ReactNode;
  if (p.mode === "auto" && p.auto.kind === "default") {
    block = (
      <div className="cs-auto" data-pick="default">
        {thumb(p.auto.outfit)}
        <div className="cs-aside">
          <span className="h">{CS_COPY.pickedHead(cut60(p.auto.outfit.name))}</span>
          <span className="r mute">
            {MANUAL_COPY.star} {MANUAL_COPY.outfitDefault}
          </span>
        </div>
      </div>
    );
  } else if (p.mode === "auto" && p.auto.kind === "pick") {
    const pick = p.auto.pick;
    const w = outfitWords("auto", pick, null);
    const reading = !pick || pick.kind === "reading";
    block = (
      <div className="cs-auto" data-pick={pick?.kind ?? "reading"}>
        {thumb(pick?.kind === "picked" ? pick.outfit : null)}
        <div className="cs-aside">
          <span className="h">{pick?.kind === "picked" ? CS_COPY.pickedHead(cut60(pick.outfit.name)) : w.head}</span>
          <span className={`r${w.muted ? " mute" : ""}`}>{w.line}</span>
          <div className="cs-again">
            <button type="button" className="cs-ol" disabled={reading} onClick={p.onTryAgain} data-try-again>
              {CS_COPY.tryAgain}
            </button>
            <span className="cost">{p.phone ? CS_COPY.pickCostPhone : CS_COPY.pickCost}</span>
          </div>
        </div>
      </div>
    );
  } else if (p.mode === "pick") {
    block = (
      <div className={p.byHand ? "cs-auto" : "cs-mtext"} data-pick={p.byHand ? "hand" : "none"}>
        {p.byHand && thumb(p.byHand)}
        <div className={p.byHand ? "cs-aside" : "l"}>
          {p.byHand ? (
            <>
              <span className="h">{CS_COPY.byHandHead(cut60(p.byHand.name))}</span>
              <span className="r mute">{CS_COPY.byHandLine}</span>
            </>
          ) : (
            CS_COPY.modeText.pick
          )}
          {p.byHand && (
            <div className="cs-again">
              <button type="button" className="cs-lib" onClick={p.onLibrary} data-open-library>
                {CS_COPY.openLibrary}
              </button>
            </div>
          )}
        </div>
        {!p.byHand && (
          <button type="button" className="cs-lib" onClick={p.onLibrary} data-open-library>
            {CS_COPY.openLibrary}
          </button>
        )}
      </div>
    );
  } else {
    block = (
      <div className="cs-mtext">
        <span className="l">{p.mode === "own" ? CS_COPY.modeText.own : CS_COPY.modeText.none}</span>
      </div>
    );
  }
  return (
    <div className="pg-outrow" data-field="outfit">
      <div className="top">
        <span className="l">{MANUAL_COPY.outfit}</span>
        <div className="cs-seg" role="radiogroup" aria-label={MANUAL_COPY.outfit}>
          {OUTFIT_MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={p.mode === m} className={p.mode === m ? "on" : undefined} onClick={() => p.onMode(m)} data-mode={m}>
              {labels[m]}
            </button>
          ))}
        </div>
      </div>
      {block}
    </div>
  );
}

// ── the head block ───────────────────────────────────────────────────────────────────────────────────────────────────
export type ManualHeadProps = {
  character: { name: string; avatar: string | null } | null;
  /** the clip: ready (handle, seconds), or being prepared (null) */
  clip: { handle: string; seconds: number } | null;
  /** the words of a failure (the clip could not be prepared; the character is gone) */
  error: string | null;
  outfit: OutfitRowProps | null;
  note: string;
  onNote: (s: string) => void;
  phone: boolean;
  /** the prepared line (the phone shows it here; the desktop above its footer) */
  line?: ReactNode;
};
export function ManualHeadView({ character, clip, error, outfit, note, onNote, phone, line }: ManualHeadProps) {
  return (
    <section className={`pg-manual${phone ? " phone" : ""}`} aria-label={MANUAL_COPY.head} data-manual>
      <div className="hd">
        <span className="t">{MANUAL_COPY.head}</span>
        {character && (
          <span className="who">
            {character.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(character.avatar, 64)} alt="" onError={thumbFallback} />
            ) : (
              <span className="av" />
            )}
            <b>{character.name}</b>
          </span>
        )}
        <span className="sp" />
        <span className={`clip${error ? " err" : ""}`} title={error ?? undefined}>
          {error ?? (clip ? `${clip.handle} · ${clock(clip.seconds)}` : MANUAL_COPY.preparingClip)}
        </span>
      </div>
      {outfit && <OutfitRowView {...outfit} />}
      <div className="note">
        <span className="l">{MANUAL_COPY.note}</span>
        <textarea rows={2} value={note} placeholder={MANUAL_COPY.notePlaceholder} aria-label={MANUAL_COPY.note} maxLength={1000} onChange={(e) => onNote(e.target.value)} />
      </div>
      {line}
    </section>
  );
}

// ── Prepare ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the menu's rows (pure render — the goldens draw it) */
export function PrepareMenuView({ items, onPick, busy }: { items: readonly PrepareItem[]; onPick: (it: PrepareItem) => void; busy: boolean }) {
  return (
    <div className="pg-prepmenu-list" role="menu" aria-label={MANUAL_COPY.prepare} data-prepare-menu>
      {items.map((it) => (
        <button key={it.key} type="button" role="menuitem" aria-disabled={!it.enabled || busy || undefined} className={it.enabled ? undefined : "off"} title={it.hint ?? undefined} onClick={() => it.enabled && !busy && onPick(it)} data-prepare={it.key}>
          <span className="n">{it.label}</span>
          {it.hint && <span className="h">{it.hint}</span>}
        </button>
      ))}
    </div>
  );
}

/** desktop: "Prepare with… ▾" beside Reset; the menu opens upward (the footer is the panel's foot) */
export function PrepareButton({ items, onPick, busy }: { items: readonly PrepareItem[]; onPick: (it: PrepareItem) => void; busy: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [at, toggle, closeMenu] = useFixedMenu(btn, "pg-prepmenu");
  return (
    <>
      <button ref={btn} type="button" className="reset prep" title={MANUAL_COPY.prepareTip} aria-haspopup="menu" aria-expanded={!!at} disabled={busy} onClick={() => toggle("up")} data-prepare-btn>
        {MANUAL_COPY.prepare}
        <Caret up />
      </button>
      {at && (
        <div className="pg-menu pg-prepmenu hl-pop" style={at}>
          <PrepareMenuView
            items={items}
            busy={busy}
            onPick={(it) => {
              closeMenu();
              onPick(it);
            }}
          />
        </div>
      )}
    </>
  );
}

/** phone: the bottom bar's menu (Prepare with Wan 3.0 · Seedance 2.5, then Use in a workflow) */
export function PhonePrepareMenu({ items, onPick, busy, onClose, more }: { items: readonly PrepareItem[]; onPick: (it: PrepareItem) => void; busy: boolean; onClose: () => void; more: ReactNode }) {
  return (
    <PopoverMenu label={MANUAL_COPY.prepare} closeLabel={MANUAL_COPY.cancel} onClose={onClose}>
      <span className="pg-prepmenu-t">{MANUAL_COPY.prepare}</span>
      <PrepareMenuView
        items={items}
        busy={busy}
        onPick={(it) => {
          onClose();
          onPick(it);
        }}
      />
      {more}
    </PopoverMenu>
  );
}

/** the line under Prepare */
export function PrepareLineView({ s }: { s: PrepState }) {
  if (s.state === "idle") return null;
  if (s.state === "running") return <div className="pg-prepline run" data-prep="running">{s.label}</div>;
  if (s.state === "failed") {
    return (
      <div className="pg-prepline err" data-prep="failed">
        <span className="w">{MANUAL_COPY.prepareFailed(s.error)}</span>
        {s.runId && <Link href={runHref(s.runId)}>{MANUAL_COPY.openRun}</Link>}
      </div>
    );
  }
  return (
    <div className="pg-prepline" data-prep="done">
      <div className="l1">
        <span className="w">{s.line}</span>
        <Link href={runHref(s.runId)}>{MANUAL_COPY.openRun}</Link>
      </div>
      {s.notes.map((n) => (
        <span key={n} className="nt">
          {n}
        </span>
      ))}
    </div>
  );
}
