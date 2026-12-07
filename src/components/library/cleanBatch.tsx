"use client";

// RD2b (2026-12-07, Adam) — Clean outfits, the small parts: the server calls, the select bars' button, a tile's badge
// ("Cleaning…" · "Failed · Retry"), the progress line. The panel and the shared hook (useCleanBatches): CleanPanel.tsx.
// OC1 (2026-12-07, Adam): the badge follows the run's trace from /active ("Cleaning · Front + back · Seedream", "Retry ·
// GPT Image", "Failed · Retry" with the reason on hover, "Not checked" when a saved outfit's check could not answer).
// OC2: "To check" (the same blue badge) when a saved outfit passed no check — the better of two tries was kept; why on
// hover. "Failed · Retry" now means no picture came out (or the save failed).
// The rules (pure): cleanBatchModel.ts. Nothing here spends: the panel's launch does, on the person's click.

import type { MouseEvent, ReactNode } from "react";
import { tipAttrs } from "@/components/ui/HoverTips";
import {
  CLEAN_WORDS,
  cleanBadgeOf,
  cleanErrorOf,
  isCleaning,
  type CleanActive,
  type CleanDestination,
  type CleanItem,
  type CleanLaunch,
  type CleanQuote,
  type CleanSettings,
} from "./cleanBatchModel";

const CLEAN_URL = "/api/wardrobe/clean-batch";

export type CleanAsk = {
  item_ids: string[];
  model?: string;
  template_id?: string;
  destination?: CleanDestination;
  /** RD2c: the engine's settings for every photo (the resolution) */
  settings?: CleanSettings;
  dry_run?: boolean;
  /** OP5b: the batch's run id, made once per press in the browser (the same press arriving twice → 409, not two batches) */
  batch_id?: string;
};
/** OP5b (LIB-7): Retry by reference — the failed run; the server reuses its photo and destination */
export type CleanRetryAsk = { retry_of: string; batch_id: string };
export type CleanAnswer<T> = { ok: true; body: T } | { ok: false; status: number; title: string; detail: string | null };

/** POST /api/wardrobe/clean-batch — a dry run (the price) or the launch; a refusal → the panel's words */
export async function postClean<T extends CleanQuote | CleanLaunch>(ask: CleanAsk | CleanRetryAsk): Promise<CleanAnswer<T>> {
  let res: Response;
  try {
    res = await fetch(CLEAN_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ask), cache: "no-store" });
  } catch (e) {
    return { ok: false, status: 0, title: CLEAN_WORDS.errOther, detail: e instanceof Error ? e.message : String(e) };
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string; code?: string; skipped?: CleanLaunch["skipped"] }) | null;
  // OP5b: this very press arrived twice (a network retry) — the first one started the batch: it is the launch's answer
  if (res.status === 409 && body?.code === "clean_started" && "batch_id" in ask && ask.batch_id) {
    return { ok: true, body: { batch_id: ask.batch_id, count: 0, skipped: [] } as unknown as T };
  }
  if (!res.ok) return { ok: false, status: res.status, ...cleanErrorOf(res.status, body?.error ?? null) };
  if (!body) return { ok: false, status: res.status, title: CLEAN_WORDS.errAnswer, detail: null };
  return { ok: true, body };
}

/** GET /api/wardrobe/clean-batch/active — null when it does not answer (the page shows nothing then) */
export async function fetchCleanActive(): Promise<CleanActive | null> {
  try {
    const res = await fetch(`${CLEAN_URL}/active`, { cache: "no-store" });
    if (!res.ok) return null;
    const b = (await res.json().catch(() => null)) as Partial<CleanActive> | null;
    if (!b || !Array.isArray(b.items)) return null;
    return { items: b.items, batches: Array.isArray(b.batches) ? b.batches : [] };
  } catch {
    return null;
  }
}

/** the Clean glyph — a sparkle (24 units, stroke 1.8, round caps: the set bar's icon set) */
export function CleanGlyph({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z M18 15v5 M15.5 17.5h5" />
    </svg>
  );
}

/** the small turning ring ("Cleaning…") */
export const CleanSpin = () => <span className="libp-cbspin" aria-hidden="true" />;

/** « Clean outfits (N) » — `look`: the desktop set bar's quiet button · the phone's icon button (44 × 48, the Library's
 *  bottom bar) · the phone's dark text button (All outfits' bottom bar). Off = aria-disabled (the hover tip still shows). */
export function CleanButton({ n, off, tip, look, onClick }: { n: number; off: boolean; tip: string; look: "bar" | "icon" | "phone"; onClick: () => void }) {
  const label = CLEAN_WORDS.button(n);
  const click = off ? undefined : (e: MouseEvent) => {
    e.stopPropagation();
    onClick();
  };
  if (look === "icon")
    return (
      <button type="button" className="sec libp-cbsec" aria-label={label} title={label} aria-disabled={off} onClick={click} data-clean-open={n} {...tipAttrs({ name: label, say: tip })}>
        <CleanGlyph size={18} />
      </button>
    );
  return (
    <button
      type="button"
      className={look === "phone" ? "libp-aobtn libp-cbbtn" : "lib-btn libp-cbbtn"}
      aria-disabled={off}
      data-clean-open={n}
      {...tipAttrs({ name: label, say: tip })}
      onClick={click}
    >
      <CleanGlyph size={look === "phone" ? 16 : 14} />
      {look === "phone" ? `${CLEAN_WORDS.buttonShort} (${n})` : label}
    </button>
  );
}

/** a tile's badge: while queued / running / saving the run's trace ("Cleaning · Front + back · Seedream", "Retry · GPT
 *  Image"; "Cleaning…" before the reader answers); "Failed · Retry" (red; the reason on hover); done and kept for review
 *  (OC2: no try passed the check) → "To check" (blue; why on hover); done with a check that could not answer → "Not
 *  checked" (blue, to review); nothing else */
export function CleanBadge({ st, onRetry }: { st: CleanItem | null | undefined; onRetry: () => void }) {
  if (!st) return null;
  if (isCleaning(st.state)) {
    const b = cleanBadgeOf(st);
    return (
      <span
        className="libp-cbbadge"
        data-clean-state={st.state}
        data-clean-trace={[st.view ?? "", st.engine ?? "", st.attempt ?? ""].join(":")}
        {...tipAttrs({ name: b.text, say: b.tip })}
      >
        <CleanSpin />
        {b.text}
      </span>
    );
  }
  if (st.state === "done") {
    if (st.review === true) {
      const tip = CLEAN_WORDS.toCheckTip(st.review_reason);
      return (
        <span className="libp-cbbadge unchecked" data-clean-state="done" data-clean-review="true" {...tipAttrs({ name: CLEAN_WORDS.toCheck, say: tip })}>
          {CLEAN_WORDS.toCheck}
        </span>
      );
    }
    if (st.checked !== false) return null;
    return (
      <span className="libp-cbbadge unchecked" data-clean-state="done" data-clean-checked="false" {...tipAttrs({ name: CLEAN_WORDS.notChecked, say: CLEAN_WORDS.notCheckedTip })}>
        {CLEAN_WORDS.notChecked}
      </span>
    );
  }
  if (st.state !== "failed") return null;
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <button
      type="button"
      className="libp-cbbadge bad"
      data-clean-state="failed"
      data-clean-retry={st.item_id}
      title={CLEAN_WORDS.retryTip(st.error)}
      {...tipAttrs({ name: CLEAN_WORDS.retry, say: CLEAN_WORDS.retryTip(st.error) })}
      onPointerDown={stop}
      onKeyDown={stop}
      onClick={(e) => {
        e.stopPropagation();
        onRetry();
      }}
    >
      {CLEAN_WORDS.failed}
    </button>
  );
}

/** the header's line while a batch runs: "Cleaning · 5/12 done · 1 failed" */
export function CleanProgress({ text, className }: { text: string | null; className?: string }): ReactNode {
  if (!text) return null;
  return (
    <span className={`libp-cbprog${className ? ` ${className}` : ""}`} role="status" data-clean-progress="" {...tipAttrs({ name: CLEAN_WORDS.cleaning, say: CLEAN_WORDS.progressTip })}>
      <CleanSpin />
      <span className="t tnum">{text}</span>
    </span>
  );
}
