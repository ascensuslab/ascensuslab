// Settings › Costs (SR4, 2026-12-15 — docs/SETTINGS.md "Costs"): the overview's SERVER half — SERVER ONLY. GET
// /api/account/costs-overview answers costsOverviewFor(<the account>).
//   month     the plans' monthly fees (services.ts subscriptionsOf) — the spend of the month is the Costs page's own number,
//             read in the browser from the same ledger (components/costs/costLedger.ts), never a second money rule here
//   services  services.ts's facts + the "Now" column: the free reads the server can make with the keys it already has —
//             Atlas Cloud and OpenRouter on the account's ACTIVE key (decrypted here, as Settings › API keys' balance read;
//             the key never leaves this file), ElevenLabs on ELEVENLABS_API_KEY (lib/dubbing/subscription.ts), WaveSpeed on
//             WAVESPEED_API_KEY (GET https://api.wavespeed.ai/api/v3/balance — a free read); the rest "—"
//   keys      appKeys.ts's inventory with `set` = present in this deployment (presence only — no value, no last four)
// Every live read runs in parallel, each in 3 s (overview.withTimeout); a slow or failed one is "Could not read" and the
// rest still answer. The readings are kept per account on this server instance for 5 minutes (1 when one failed); the key
// rows are worked out on every call. Never a paid call: only balance / usage GETs.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { getActiveProviderKey } from "@/lib/providerKeyStore";
import { getAtlasBalance } from "@/lib/atlas";
import { getOpenrouterKeyInfo } from "@/lib/openrouter";
import { readElCredits } from "@/lib/dubbing/subscription";
import { SERVICES, COSTS_AS_OF, priceText, subscriptionsOf, type LiveRead, type ServiceFact } from "@/lib/costs/services";
import { keysPresence } from "@/lib/costs/appKeys";
import {
  atlasNow,
  elevenlabsNow,
  noRead,
  openrouterNow,
  ttlOf,
  wavespeedNow,
  withTimeout,
  LIVE_READ_TIMEOUT_MS,
  type CostsOverview,
  type Now,
  type ServiceRow,
} from "@/lib/costs/overview";

type Env = Readonly<Record<string, string | undefined>>;

export const WAVESPEED_BALANCE_URL = "https://api.wavespeed.ai/api/v3/balance";

/** The live reads — injectable (the golden hands in fakes; null = the real ones below). */
export type LiveReads = { [K in LiveRead]: (accountId: string) => Promise<Now> };

const present = (env: Env, name: string) => Boolean(env[name]?.trim());

/** the real reads: each answers a Now (a refusal / an odd answer is "failed" in words; withTimeout bounds it) */
export function realReads(o: { env?: Env; db?: () => SupabaseClient; fetch?: typeof fetch } = {}): LiveReads {
  const env = o.env ?? process.env;
  const db = o.db ?? createAdminClient;
  const doFetch = o.fetch ?? fetch;
  return {
    atlas: async (accountId) => {
      const key = await getActiveProviderKey(db(), accountId, "atlas");
      if (!key) return atlasNow(null, null);
      return atlasNow(key, await getAtlasBalance(key.key));
    },
    openrouter: async (accountId) => {
      const key = await getActiveProviderKey(db(), accountId, "openrouter");
      if (!key) return openrouterNow(null, null);
      return openrouterNow(key, await getOpenrouterKeyInfo(key.key));
    },
    elevenlabs: async () => {
      if (!present(env, "ELEVENLABS_API_KEY")) return elevenlabsNow(false, null);
      return elevenlabsNow(true, await readElCredits({ env: env as Record<string, string | undefined>, fetch: doFetch }));
    },
    wavespeed: async () => {
      if (!present(env, "WAVESPEED_API_KEY")) return wavespeedNow(false, null);
      let res: Response;
      try {
        res = await doFetch(WAVESPEED_BALANCE_URL, {
          headers: { Authorization: `Bearer ${env.WAVESPEED_API_KEY!.trim()}`, Accept: "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(LIVE_READ_TIMEOUT_MS),
        });
      } catch {
        return wavespeedNow(true, null);
      }
      return wavespeedNow(true, { status: res.status, body: await res.json().catch(() => null) });
    },
  };
}

/** a missing ATLAS_KEY_SECRET (the saved keys cannot be read) says so; any other throw is "the read failed" */
const guarded = (read: () => Promise<Now>): (() => Promise<Now>) => async () => {
  try {
    return await read();
  } catch (e) {
    const msg = e instanceof Error && e.name === "ProviderKeyConfigError" ? "the saved keys cannot be read on this server (ATLAS_KEY_SECRET)" : "the read failed";
    return { state: "failed", error: msg };
  }
};

/** the services with their readings, every live read at once */
export async function readServices(accountId: string, reads: LiveReads, o: { timeoutMs?: number; facts?: readonly ServiceFact[] } = {}): Promise<ServiceRow[]> {
  const facts = o.facts ?? SERVICES;
  const nows = await Promise.all(
    facts.map((f) => (f.live ? withTimeout(guarded(() => reads[f.live!](accountId)), o.timeoutMs) : Promise.resolve(noRead(f.id === "runpod" ? "RunPod's key reads no balance" : "No free read")))),
  );
  return facts.map((f, i) => ({
    id: f.id,
    name: f.name,
    plan: f.plan,
    price: priceText(f.price),
    monthlyUsd: f.price.kind === "monthly" ? f.price.usd : null,
    purpose: f.purpose,
    note: f.note,
    billingUrl: f.billingUrl,
    asOf: f.asOf,
    now: nows[i],
  }));
}

// ── the cache: per account, per server instance ──
const kept = new Map<string, { at: number; ttl: number; services: ServiceRow[]; readAt: string }>();
const reading = new Map<string, Promise<{ services: ServiceRow[]; readAt: string }>>();

/** The golden: forget every kept reading. */
export function forgetCostsOverview(): void {
  kept.clear();
  reading.clear();
}

/** The whole answer for an account (an OWNER's — the route checks the seat). */
export async function costsOverviewFor(accountId: string, o: { reads?: LiveReads; env?: Env; now?: () => number; timeoutMs?: number } = {}): Promise<CostsOverview> {
  const now = (o.now ?? Date.now)();
  const env = o.env ?? process.env;
  let hit = kept.get(accountId);
  if (hit && now - hit.at >= hit.ttl) {
    kept.delete(accountId);
    hit = undefined;
  }
  let got: { services: ServiceRow[]; readAt: string };
  if (hit) got = hit;
  else {
    // a second request while the first reads joins it (one set of reads)
    let p = reading.get(accountId);
    if (!p) {
      p = readServices(accountId, o.reads ?? realReads({ env }), { timeoutMs: o.timeoutMs }).then((services) => ({ services, readAt: new Date(now).toISOString() }));
      reading.set(accountId, p);
    }
    try {
      got = await p;
    } finally {
      if (reading.get(accountId) === p) reading.delete(accountId);
    }
    if (kept.size > 500) kept.clear();
    kept.set(accountId, { at: now, ttl: ttlOf(got), ...got });
  }
  const subs = subscriptionsOf();
  return {
    month: { subscriptionsUsd: subs.usd, subscriptionCount: subs.count, approx: subs.approx, asOf: COSTS_AS_OF },
    services: got.services,
    keys: keysPresence(env),
    at: got.readAt,
  };
}
