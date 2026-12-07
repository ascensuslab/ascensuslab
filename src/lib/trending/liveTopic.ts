// Trending — the live doorbell's names. CLIENT-SAFE: the webhook (live.ts) rings a public Realtime Broadcast topic and the
// Trending page (useTrendingView.ts) listens. The payload is a doorbell, never data: the page then reads through its own
// signed-in routes.

/** the public Broadcast topic (no table, no publication, no migration) */
export const TRENDING_LIVE_TOPIC = "trending:live";
/** the one Broadcast event on it */
export const TRENDING_LIVE_EVENT = "changed";

/** why it rang: a trend arrived (webhook item.created), an item was deleted (webhook item.deleted), the daily walk stored a new trend */
export type TrendingLiveEvent = "item.created" | "item.deleted" | "walk";
export type TrendingLivePayload = { event: TrendingLiveEvent; at: string };

const EVENTS: ReadonlySet<string> = new Set<TrendingLiveEvent>(["item.created", "item.deleted", "walk"]);

/** a message on the topic is ours (anyone holding the publishable key can send on a public topic — a stranger's shape is ignored) */
export function isLivePayload(v: unknown): v is TrendingLivePayload {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const o = v as { event?: unknown; at?: unknown };
  return typeof o.event === "string" && EVENTS.has(o.event) && typeof o.at === "string" && Number.isFinite(Date.parse(o.at));
}
