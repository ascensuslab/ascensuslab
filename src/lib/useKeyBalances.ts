"use client";

// The provider keys' balances, shared (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md; the Atlas-only useAtlasBalances of
// 2026-09-26, per provider). One module-level snapshot PER PROVIDER read from GET /api/account/key-balances?provider=,
// so every place shows the SAME fetch: Settings › Keys loads it on mount and on its ↻; the account popover only loads the
// Atlas one when nothing (or nothing recent) is there. A concurrent second load joins the one in flight. Nothing is
// stored beyond the page's life. Atlas: what each key can still spend; OpenRouter: what each key spent, its cap and
// what is left under it ("$x left" / "$y used"); RunPod: no balance read (the snapshot stays empty).

import { useSyncExternalStore } from "react";
import { readProviderBalances, type BalanceOf } from "@/lib/providerKeys";
import type { ProviderId } from "@/lib/providers";
import { fmtUsd } from "@/lib/pricing";

export type BalancesSnap<B = BalanceOf["atlas"]> = {
  /** id → that key's balance row (kept across a refresh until the new answer lands) */
  byId: Readonly<Record<string, B>>;
  loading: boolean;
  /** the whole read failed (not signed in, 5xx, offline) — each row then reads "unavailable" */
  error: string | null;
  /** Date.now() of the last answer, 0 = never */
  at: number;
};

const IDLE: BalancesSnap<never> = Object.freeze({ byId: {}, loading: false, error: null, at: 0 });
const snaps: { [P in ProviderId]: BalancesSnap<BalanceOf[P]> } = { atlas: IDLE, openrouter: IDLE, runpod: IDLE };
const subs = new Set<() => void>();
const inflight: Partial<Record<ProviderId, Promise<void>>> = {};

function publish<P extends ProviderId>(p: P, next: BalancesSnap<BalanceOf[P]>) {
  snaps[p] = next as (typeof snaps)[P];
  subs.forEach((f) => f());
}

/** Read every key's balance of one provider again (free — the providers' balance reads cost nothing). */
export function loadKeyBalances(p: ProviderId): Promise<void> {
  const running = inflight[p];
  if (running) return running;
  publish(p, { ...snaps[p], loading: true });
  const run = fetch(`/api/account/key-balances?provider=${p}`, { cache: "no-store" })
    .then(async (r) => {
      const body: unknown = await r.json().catch(() => ({}));
      if (!r.ok) {
        const e = (body as { error?: unknown }).error;
        throw new Error(typeof e === "string" && e ? e : `HTTP ${r.status}`);
      }
      const byId: Record<string, BalanceOf[typeof p]> = {};
      for (const b of readProviderBalances(p, body)) byId[b.id] = b;
      publish(p, { byId, loading: false, error: null, at: Date.now() });
    })
    .catch((e: unknown) => {
      publish(p, { ...snaps[p], loading: false, error: e instanceof Error ? e.message : String(e), at: Date.now() });
    })
    .finally(() => {
      delete inflight[p];
    });
  inflight[p] = run;
  return run;
}

/** Load unless an answer younger than `maxAgeMs` is there (the popover's "if stale" read). */
export function loadKeyBalancesIfStale(p: ProviderId, maxAgeMs = 60_000): void {
  const s = snaps[p];
  if (!s.loading && Date.now() - s.at > maxAgeMs) void loadKeyBalances(p);
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** One provider's shared balances snapshot (re-renders when a load starts or lands). */
export function useKeyBalances<P extends ProviderId>(p: P): BalancesSnap<BalanceOf[P]> {
  return useSyncExternalStore(subscribe, () => snaps[p], () => IDLE as BalancesSnap<BalanceOf[P]>);
}

// ── how a balance reads (Settings › Keys rows, the popover) ──

type OkAtlas = Extract<BalanceOf["atlas"], { ok: true }>;
type OkOpenrouter = Extract<BalanceOf["openrouter"], { ok: true }>;

/** Money in the balance's currency: USD (Atlas today) like the rest of Costs (fmtUsd), else
 *  "12.34 EUR" — never a "$" on a currency that is not dollars. */
export function fmtBalanceMoney(n: number, currency?: string): string {
  if (!currency || currency === "usd") return fmtUsd(n);
  return `${n.toFixed(2)} ${currency.toUpperCase()}`;
}

/** An Atlas row's figure: the available balance. */
export function balanceText(b: OkAtlas): string {
  return fmtBalanceMoney(b.balance, b.currency);
}

/** An Atlas row's tooltip: available · cash · bonus / frozen when there are any · when it was read. */
export function balanceTitle(b: OkAtlas, at: number): string {
  const m = (n: number) => fmtBalanceMoney(n, b.currency);
  const parts = [`available ${m(b.balance)}`];
  if (b.cash !== undefined) parts.push(`cash ${m(b.cash)}`);
  if (b.bonus) parts.push(`bonus ${m(b.bonus)}`);
  if (b.frozen) parts.push(`frozen ${m(b.frozen)} (running jobs)`);
  return `${parts.join(" · ")}${readAt(at)}`;
}

/** An OpenRouter row's figure: "$16.16 left" under a cap, "$3.84 used" on a key with none. */
export function usageText(b: OkOpenrouter): string {
  return b.limit !== null && b.remaining !== null ? `${fmtUsd(b.remaining)} left` : `${fmtUsd(b.usage)} used`;
}

/** An OpenRouter row's tooltip: spent · the cap · when it was read. */
export function usageTitle(b: OkOpenrouter, at: number): string {
  const cap = b.limit !== null ? ` of a ${fmtUsd(b.limit)} cap` : " · no cap on this key";
  return `spent ${fmtUsd(b.usage)}${cap}${readAt(at)}`;
}

const readAt = (at: number) => (at ? ` — read ${new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "");
