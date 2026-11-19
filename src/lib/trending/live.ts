// Trending — the live doorbell, server side (docs/TRENDING.md "Live"). SERVER-ONLY (the service-role client), but free
// of next/* and "server-only" so the Trigger.dev worker's bundle can import it too.
// ringTrendingLive(admin, event) sends ONE Broadcast on the public topic `trending:live` over HTTP (realtime-js httpSend →
// POST /realtime/v1/api/broadcast) — never a socket. 3 s timeout; never throws (a failure = one log line and `false`). The
// open pages re-read through their own routes; a page that missed the ring catches up on its 3-minute / focus poll, so a
// lost ring costs a delay, never data.

import type { SupabaseClient } from "@supabase/supabase-js";
import { TRENDING_LIVE_EVENT, TRENDING_LIVE_TOPIC, type TrendingLiveEvent, type TrendingLivePayload } from "@/lib/trending/liveTopic";

/** the most a ring may take (measured ≈ 300 ms) */
export const RING_TIMEOUT_MS = 3_000;

const why = (e: unknown): string => {
  if (e instanceof Error && e.name === "AbortError") return `no answer within ${RING_TIMEOUT_MS / 1000} s`;
  return (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 200);
};

/** One ring on `trending:live` → whether Realtime took it (202). Never throws. */
export async function ringTrendingLive(
  admin: SupabaseClient,
  event: TrendingLiveEvent,
  log: (line: string) => void = (line) => console.warn(line),
): Promise<boolean> {
  let channel: ReturnType<SupabaseClient["channel"]> | null = null;
  try {
    channel = admin.channel(TRENDING_LIVE_TOPIC);
    const payload: TrendingLivePayload = { event, at: new Date().toISOString() };
    const r = await channel.httpSend(TRENDING_LIVE_EVENT, payload, { timeout: RING_TIMEOUT_MS });
    if (r.success) return true;
    log(`trending live: ring failed (HTTP ${r.status}: ${why(r.error)})`);
    return false;
  } catch (e) {
    log(`trending live: ring failed (${why(e)})`);
    return false;
  } finally {
    // a channel made only to send over REST is removed once sent (realtime-js' own advice); it never joined, so this is local
    if (channel) void admin.removeChannel(channel).catch(() => {});
  }
}
