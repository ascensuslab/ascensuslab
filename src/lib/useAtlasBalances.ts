"use client";

// The Atlas keys' balances, shared (2026-09-26 — Costs › Keys shows each key's balance, the
// Account popover the active key's; docs/ATLAS_KEYS.md). One module-level snapshot read from
// GET /api/account/atlas-balance, so both places show the SAME fetch: Costs › Keys loads it on
// mount and on its ↻; the popover only loads it when nothing (or nothing recent) is there. A
// concurrent second load joins the one in flight. Nothing is stored beyond the page's life.

import { useSyncExternalStore } from "react";
import { readKeyBalances, type KeyBalance } from "@/lib/atlasKeys";
import { fmtUsd } from "@/lib/pricing";

export type BalancesSnap = {
  /** id → that key's balance row (kept across a refresh until the new answer lands) */
  byId: Readonly<Record<string, KeyBalance>>;
  loading: boolean;
  /** the whole read failed (not signed in, 5xx, offline) — each row then reads "unavailable" */
  error: string | null;
  /** Date.now() of the last answer, 0 = never */
  at: number;
};

const IDLE: BalancesSnap = { byId: {}, loading: false, error: null, at: 0 };
let snap: BalancesSnap = IDLE;
const subs = new Set<() => void>();
let inflight: Promise<void> | null = null;

function publish(next: BalancesSnap) {
  snap = next;
  subs.forEach((f) => f());
}

/** Read every key's balance again (free — Atlas's balance read costs nothing). */
export function loadAtlasBalances(): Promise<void> {
  if (inflight) return inflight;
  publish({ ...snap, loading: true });
  inflight = fetch("/api/account/atlas-balance", { cache: "no-store" })
    .then(async (r) => {
      const body: unknown = await r.json().catch(() => ({}));
      if (!r.ok) {
        const e = (body as { error?: unknown }).error;
        throw new Error(typeof e === "string" && e ? e : `HTTP ${r.status}`);
      }
      const byId: Record<string, KeyBalance> = {};
      for (const b of readKeyBalances(body)) byId[b.id] = b;
      publish({ byId, loading: false, error: null, at: Date.now() });
    })
    .catch((e: unknown) => {
      publish({ ...snap, loading: false, error: e instanceof Error ? e.message : String(e), at: Date.now() });
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Load unless an answer younger than `maxAgeMs` is there (the popover's "if stale" read). */
export function loadAtlasBalancesIfStale(maxAgeMs = 60_000): void {
  if (!snap.loading && Date.now() - snap.at > maxAgeMs) void loadAtlasBalances();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** The shared balances snapshot (re-renders when a load starts or lands). */
export function useAtlasBalances(): BalancesSnap {
  return useSyncExternalStore(subscribe, () => snap, () => IDLE);
}

// ── how a balance reads (Costs › Keys row, the popover) ──

type OkBalance = Extract<KeyBalance, { ok: true }>;

/** Money in the balance's currency: USD (Atlas today) like the rest of Costs (fmtUsd), else
 *  "12.34 EUR" — never a "$" on a currency that is not dollars. */
export function fmtBalanceMoney(n: number, currency?: string): string {
  if (!currency || currency === "usd") return fmtUsd(n);
  return `${n.toFixed(2)} ${currency.toUpperCase()}`;
}

/** The row's figure: the available balance. */
export function balanceText(b: OkBalance): string {
  return fmtBalanceMoney(b.balance, b.currency);
}

/** The tooltip: available · cash · bonus / frozen when there are any · when it was read. */
export function balanceTitle(b: OkBalance, at: number): string {
  const m = (n: number) => fmtBalanceMoney(n, b.currency);
  const parts = [`available ${m(b.balance)}`];
  if (b.cash !== undefined) parts.push(`cash ${m(b.cash)}`);
  if (b.bonus) parts.push(`bonus ${m(b.bonus)}`);
  if (b.frozen) parts.push(`frozen ${m(b.frozen)} (running jobs)`);
  const when = at ? ` — Atlas, ${new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "";
  return `${parts.join(" · ")}${when}`;
}
