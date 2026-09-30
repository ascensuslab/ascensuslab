// Trending (2026-09-30) — the page's small words and numbers. CLIENT-SAFE.

import type { TrendingItem } from "@/lib/trending/types";

const NETWORK_LABEL: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", telegram: "Telegram" };

/** "Instagram" · "TikTok" · "Telegram"; a network the page doesn't know: the feed's word, capitalised */
export const networkLabel = (n: string): string => NETWORK_LABEL[n] ?? (n ? n[0].toUpperCase() + n.slice(1) : "");

/** "now" · "4 min ago" · "3 h ago" · "yesterday" · "5 days ago" · the date */
export function relTime(iso: string, now = Date.now()): string {
  const d = now - new Date(iso).getTime();
  if (!Number.isFinite(d)) return "";
  if (d < 60_000) return "now";
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} min ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)} h ago`;
  if (d < 172_800_000) return "yesterday";
  if (d < 7 * 86_400_000) return `${Math.floor(d / 86_400_000)} days ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

/** m:ss ("0:14") */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "840 KB" · "12 MB" · "1.2 GB" */
export function fmtBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) {
    const mb = n / 1024 / 1024;
    return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  }
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

/** "Open on Instagram ↗" */
export const openOnLabel = (it: TrendingItem): string => `Open on ${networkLabel(it.network)} ↗`;

/** client-side search over handle / caption / tags (the loaded pages only) */
export function matchesSearch(it: TrendingItem, q: string): boolean {
  const n = q.trim().toLowerCase().replace(/^#/, "");
  if (!n) return true;
  return (
    it.author_handle.toLowerCase().includes(n) ||
    (it.caption ?? "").toLowerCase().includes(n) ||
    it.tags.some((t) => t.toLowerCase().includes(n))
  );
}

/** Done by (2026-09-30): is the item done for model `x` — done by it, or retired (done for every model) */
export const doneFor = (it: TrendingItem, x: string): boolean => it.status === "done" || it.models_done.includes(x);

/** "Elena · Aria" — at most `max` names, then "+n" */
export function doneByText(names: string[], max = 3): string {
  return names.length > max ? `${names.slice(0, max).join(" · ")} +${names.length - max}` : names.join(" · ");
}
