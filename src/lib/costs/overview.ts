// Settings › Costs (SR4, 2026-12-15 — docs/SETTINGS.md "Costs"): the overview's SHAPE and its words — PURE (no fetch, no env,
// no React): the server builds the answer with it (overviewServer.ts → GET /api/account/costs-overview), the section draws it
// (components/settings/costs/CostsSection.tsx), scripts/costs-overview-golden.mts pins it.
//   GET → { month: { subscriptionsUsd, subscriptionCount, approx, asOf }, services: ServiceRow[], keys: KeyPresence[], at }
// A live reading ("Now") is one of three: ok (a figure + a sub-line), none ("—": no free read for it, or nothing to read it
// with) or failed (the amber "Could not read" + short words). Never a key, never a value of the env.
import { fmtUsd } from "@/lib/pricing";
import { dubCreditsText } from "@/lib/dubbing/price";
import { elCreditsLeft, type ElCredits } from "@/lib/dubbing/credits";
import type { KeyPresence } from "@/lib/costs/appKeys";

export type Now =
  | { state: "ok"; text: string; sub: string | null; usd: number | null }
  | { state: "none"; why: string }
  | { state: "failed"; error: string };

export type ServiceRow = {
  id: string;
  name: string;
  /** null → "—" */
  plan: string | null;
  /** the Price column's words ("$25 a month", "Prepaid", "—") */
  price: string;
  /** a plan's monthly fee (counted in "Subscriptions a month"), else null */
  monthlyUsd: number | null;
  purpose: string;
  note: string | null;
  billingUrl: string;
  asOf: string;
  now: Now;
};

export type CostsOverview = {
  month: { subscriptionsUsd: number; subscriptionCount: number; approx: boolean; asOf: string };
  services: ServiceRow[];
  keys: KeyPresence[];
  /** when the live readings were taken (ISO) */
  at: string;
};

/** every live read's budget */
export const LIVE_READ_TIMEOUT_MS = 3_000;
/** how long one server instance keeps an account's readings (a reading that failed: a minute) */
export const OVERVIEW_TTL_MS = 5 * 60_000;
export const OVERVIEW_FAILED_TTL_MS = 60_000;

export const COSTS_SECTION_COPY = {
  title: "Costs",
  openFull: "Open full costs",
  thisMonth: "This month",
  spent: "Spent in the app this month",
  subscriptions: "Subscriptions a month",
  atlas: "Atlas balance",
  openrouter: "OpenRouter",
  services: "Subscriptions and services",
  keys: "Keys the app uses",
  keysElsewhere: "Atlas Cloud, OpenRouter and RunPod keys live in",
  keysLink: "API keys",
  set: "Set",
  missing: "Missing",
  couldNotRead: "Could not read",
  billing: "Billing",
  live: "live",
  loading: "Loading…",
  ownerOnly: "Only owners see the costs.",
  cols: { service: "Service", plan: "Plan", price: "Price", for: "What it's for", now: "Now", name: "Name", what: "What it does", status: "In this deployment" },
} as const;

/** "as of 14 Dec" for a fact's date (YYYY-MM-DD, read as a calendar day) */
export function asOfText(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return "";
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `as of ${Number(m[3])} ${MON[Number(m[2]) - 1] ?? ""}`.trim();
}

/** a read that does not settle within `ms` → { failed: "did not answer in 3 s" }; a read that throws → its own words when it
 *  says them in a known shape, else "the read failed" (an unknown error's text is never passed on) */
export async function withTimeout(read: () => Promise<Now>, ms: number = LIVE_READ_TIMEOUT_MS): Promise<Now> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Now>((resolve) => {
    timer = setTimeout(() => resolve({ state: "failed", error: `did not answer in ${Math.round(ms / 100) / 10} s` }), ms);
  });
  try {
    return await Promise.race([
      Promise.resolve()
        .then(read)
        .catch((): Now => ({ state: "failed", error: "the read failed" })),
      late,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// ── the readings, from each vendor's answer (the server's reads hand them in) ──

/** Atlas Cloud's active key: "$2,626 left" · "<name> ····last4" — the read of lib/atlas.getAtlasBalance */
export function atlasNow(key: { name: string; last4: string } | null, b: { ok: true; balance: number; currency?: string } | { ok: false; error: string } | null): Now {
  if (!key) return { state: "none", why: "No Atlas Cloud key on this account" };
  if (!b || !b.ok) return { state: "failed", error: b?.error ?? "no answer" };
  const money = !b.currency || b.currency === "usd" ? fmtUsd(b.balance) : `${b.balance.toFixed(2)} ${b.currency.toUpperCase()}`;
  return { state: "ok", text: `${money} left`, sub: `${key.name} ····${key.last4}`, usd: b.balance };
}

/** OpenRouter's active key: "$16.16 left" under a cap, "$3.84 used" without one (Settings › API keys' words) — the read of
 *  lib/openrouter.getOpenrouterKeyInfo */
export function openrouterNow(
  key: { name: string; last4: string } | null,
  i: { ok: true; usage: number; limit: number | null; limitRemaining: number | null } | { ok: false; error: string; status?: number } | null,
): Now {
  if (!key) return { state: "none", why: "No OpenRouter key on this account" };
  if (!i || !i.ok) return { state: "failed", error: i ? (i.status === 0 ? "no answer" : i.error) : "no answer" };
  const capped = i.limit !== null && i.limitRemaining !== null;
  return {
    state: "ok",
    text: capped ? `${fmtUsd(i.limitRemaining!)} left` : `${fmtUsd(i.usage)} used`,
    sub: `${key.name} ····${key.last4}`,
    usd: capped ? i.limitRemaining : null,
  };
}

/** ElevenLabs: "130,423 of 307,080 used" · "176,657 left · resets 2 Jan" — lib/dubbing/subscription.readElCredits (null = no
 *  answer we could read) */
export function elevenlabsNow(keySet: boolean, c: ElCredits | null): Now {
  if (!keySet) return { state: "none", why: "ELEVENLABS_API_KEY is not set" };
  if (!c) return { state: "failed", error: "no answer we could read" };
  const left = `${dubCreditsText(elCreditsLeft(c))} left`;
  const reset = c.resetUnix ? new Date(c.resetUnix * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : null;
  return { state: "ok", text: `${dubCreditsText(c.used)} of ${dubCreditsText(c.limit)} used`, sub: reset ? `${left} · resets ${reset}` : left, usd: null };
}

/** WaveSpeed's answer to GET /api/v3/balance — { code: 200, message, data: { balance: 50.25 } } (USD) → "$50.25 left";
 *  another shape → failed */
export function wavespeedNow(keySet: boolean, answer: { status: number; body: unknown } | null): Now {
  if (!keySet) return { state: "none", why: "WAVESPEED_API_KEY is not set" };
  if (!answer) return { state: "failed", error: "no answer" };
  if (answer.status === 401 || answer.status === 403) return { state: "failed", error: "the key was refused" };
  if (answer.status < 200 || answer.status >= 300) return { state: "failed", error: `WaveSpeed answered ${answer.status}` };
  const data = answer.body && typeof answer.body === "object" ? (answer.body as { data?: unknown }).data : null;
  const raw = data && typeof data === "object" ? (data as { balance?: unknown }).balance : undefined;
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return { state: "failed", error: "no balance in the answer" };
  return { state: "ok", text: `${fmtUsd(n)} left`, sub: null, usd: n };
}

/** a reading of a service with no free read → "—" */
export const noRead = (why: string): Now => ({ state: "none", why });

/** an overview with a failed reading in it is kept for a minute, else five */
export const ttlOf = (o: Pick<CostsOverview, "services">): number => (o.services.some((s) => s.now.state === "failed") ? OVERVIEW_FAILED_TTL_MS : OVERVIEW_TTL_MS);

// ── the browser's reading of the route's answer ──
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strOr = (v: unknown, d: string | null = ""): string | null => (typeof v === "string" ? v : d);
const numOr = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function nowOf(v: unknown): Now {
  if (!isObj(v)) return { state: "none", why: "" };
  if (v.state === "ok" && typeof v.text === "string") return { state: "ok", text: v.text, sub: strOr(v.sub, null), usd: numOr(v.usd) };
  if (v.state === "failed") return { state: "failed", error: strOr(v.error) ?? "" };
  return { state: "none", why: strOr(v.why) ?? "" };
}

/** GET /api/account/costs-overview's answer → the overview (null: not that shape) */
export function readOverview(j: unknown): CostsOverview | null {
  if (!isObj(j) || !isObj(j.month) || !Array.isArray(j.services) || !Array.isArray(j.keys)) return null;
  const m = j.month;
  return {
    month: { subscriptionsUsd: numOr(m.subscriptionsUsd) ?? 0, subscriptionCount: numOr(m.subscriptionCount) ?? 0, approx: m.approx === true, asOf: strOr(m.asOf) ?? "" },
    services: j.services.filter(isObj).map((s) => ({
      id: strOr(s.id) ?? "",
      name: strOr(s.name) ?? "",
      plan: strOr(s.plan, null),
      price: strOr(s.price) ?? "—",
      monthlyUsd: numOr(s.monthlyUsd),
      purpose: strOr(s.purpose) ?? "",
      note: strOr(s.note, null),
      billingUrl: typeof s.billingUrl === "string" && s.billingUrl.startsWith("https://") ? s.billingUrl : "",
      asOf: strOr(s.asOf) ?? "",
      now: nowOf(s.now),
    })),
    keys: j.keys.filter(isObj).map((k) => ({ name: strOr(k.name) ?? "", service: strOr(k.service) ?? "", purpose: strOr(k.purpose) ?? "", where: strOr(k.where) ?? "", set: k.set === true })),
    at: strOr(j.at) ?? "",
  };
}
