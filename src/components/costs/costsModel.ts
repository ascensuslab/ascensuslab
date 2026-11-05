// Costs' PURE model (slice U2, 2026-10-12 — Hairline README §9 "Costs", Costs.dc.html; D13: no Top up). No React, no
// browser: scripts/history-ui-golden.mts pins it. The page reads one ledger of the completed generations in the range
// (CostsNext.tsx — the old Summary's query, the same money rules as useSpend: a row's Atlas line = params.atlasUsd (an
// upscale's estimate when unstamped); PK1 (2026-10-30 — docs/PROVIDER_KEYS.md: every cost is on the user's own keys) its
// OpenRouter line = the LLM money the row carries (a Wan row's Gemini analysis, a carousel's reading, the swap writer's),
// its RunPod line = the swap's GPU seconds — `byProvider`) and this module turns it into the words:
//   - the title row: "Costs" + "2 – 8 October" (Week) / "October so far" (Month)
//   - three stats: This week $98.83 / "$94.99 Atlas Cloud · $3.84 OpenRouter · $1.20 RunPod"; Left on your Atlas Cloud key $16.34 /
//     "····f…" / "About 21 more Wan videos at this week’s rate"; One Wan video $0.76 / "12.5 s on average at $0.0612 / s ·
//     Gemini adds about $0.007" — the words follow the real numbers; a stat with no data is hidden, never "$0.00"
//   - By day: one square bar per day (max 170 px; today --m-ink, the others --m-faint), the value above, the day below,
//     and "Wednesday’s peak is run fde5: 28 clips, $19.84"
//   - By workflow / By character: rows with a thumb, the name, a 2 px bar, the value, the share
// The keys are named by their provider (PV1, 2026-10-30: "on your Atlas Cloud key" — Daniel named it "Atlas key" on
// 2026-10-07; with three providers the name says which).

import { PROVIDER_IDS, PROVIDERS, type ProviderId } from "@/lib/providers";

export type Range = "week" | "month";
export type CostRow = {
  id: string;
  at: string;
  /** on the user's Atlas key (the media models) */
  keyUsd: number;
  /** on the user's other keys (PK1: the LLM calls on OpenRouter, the GPU on RunPod — billed by the app before) */
  appUsd: number;
  /** PK1: the row's money per provider (CostsNext.tsx); absent (an older caller) → byProviderOf's reading of keyUsd / appUsd */
  byProvider?: Partial<Record<ProviderId, number>>;
  workflow: string;
  workflowRef: string | null;
  characterId: string | null;
  character: string | null;
  avatar: string | null;
  /** a still for the row's thumb */
  thumb: string | null;
  /** what the peak caption counts it under: the run (a batch parent / a single run), the old batch, else the row */
  group: string;
  video: boolean;
  /** a Wan video: its seconds (when known) and Gemini's part */
  wan: { seconds: number | null; analysisUsd: number } | null;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WD3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "$98.83" · "$0.007" · null at 0 (a zero price is never shown) */
export function usd(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 0.001) return `$${n.toFixed(Math.min(8, -Math.floor(Math.log10(n))))}`;
  return n < 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`;
}
const day0 = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d;
};
const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** the range's days (oldest first), its start and its words: Week = the last 7 days, today included ("2 – 8 October");
 *  Month = this month so far ("October so far") */
export function rangeOf(range: Range, now: number): { since: number; days: string[]; label: string } {
  const today = day0(now);
  const start = range === "week" ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6) : new Date(today.getFullYear(), today.getMonth(), 1);
  const days: string[] = [];
  for (const d = new Date(start); d.getTime() <= today.getTime(); d.setDate(d.getDate() + 1)) days.push(keyOf(d));
  const label =
    range === "month"
      ? `${MONTHS[today.getMonth()]} so far`
      : start.getMonth() === today.getMonth()
        ? `${start.getDate()} – ${today.getDate()} ${MONTHS[today.getMonth()]}`
        : `${start.getDate()} ${MONTHS[start.getMonth()]} – ${today.getDate()} ${MONTHS[today.getMonth()]}`;
  return { since: start.getTime(), days, label };
}
/** the earliest moment either range needs (one read serves both) */
export const ledgerSince = (now: number): number => Math.min(rangeOf("week", now).since, rangeOf("month", now).since);

export const COSTS_COPY = {
  title: "Costs",
  week: "Week",
  month: "Month",
  csv: "Download CSV",
  byDay: "By day",
  byWorkflow: "By workflow",
  byCharacter: "By character",
  keys: "Keys",
  empty: "Nothing spent in this range.",
  loading: "Loading…",
  /** the phone's range control (phone CHANGES §4 "Costs" › Copy) */
  range: "Range",
} as const;

/** ST1 (2026-11-05): the anchors of the boxes that moved from Costs to Settings — an old `/credits#<anchor>` link (a bookmark, a
 *  doc, a Trend Hub sign-in sealed before the deploy coming back to `/credits?hub=…#hub`) is sent on to `/settings`, the query and
 *  the anchor kept; any other Costs URL stays (null). */
export const MOVED_TO_SETTINGS = ["keys", "connect", "hub", "members"] as const;
export function settingsRedirectOf(search: string, hash: string): string | null {
  const a = hash.replace(/^#/, "");
  return (MOVED_TO_SETTINGS as readonly string[]).includes(a) ? `/settings${search}#${a}` : null;
}

export type Stat = { id: "total" | "key" | "wan"; label: string; value: string; sub: string | null; mask?: string | null };
export type DayBar = { key: string; label: string; value: string | null; h: number; today: boolean };
export type ShareRow = { key: string; name: string; href: string | null; thumb: string | null; value: string; pct: string; share: string };
export type CostsView = {
  label: string;
  stats: Stat[];
  days: DayBar[];
  peak: string | null;
  byWorkflow: ShareRow[];
  byCharacter: ShareRow[];
  total: number;
};

const sum = (rows: readonly CostRow[]) => rows.reduce((s, r) => s + r.keyUsd + r.appUsd, 0);

/** A row's money per provider: its own `byProvider`, else keyUsd on Atlas and appUsd on OpenRouter for a Wan video (its
 *  Gemini analysis) or RunPod otherwise (the GPU). */
export function byProviderOf(r: CostRow): Record<ProviderId, number> {
  if (r.byProvider) return { atlas: r.byProvider.atlas ?? 0, openrouter: r.byProvider.openrouter ?? 0, runpod: r.byProvider.runpod ?? 0 };
  return { atlas: r.keyUsd, openrouter: r.wan ? r.appUsd : 0, runpod: r.wan ? 0 : r.appUsd };
}

/** "$94.99 Atlas Cloud · $3.84 OpenRouter · $1.20 RunPod" — the providers with money, in registry order; null when none. */
export function providerSplit(rows: readonly CostRow[]): string | null {
  const per: Record<ProviderId, number> = { atlas: 0, openrouter: 0, runpod: 0 };
  for (const r of rows) {
    const b = byProviderOf(r);
    for (const p of PROVIDER_IDS) per[p] += b[p];
  }
  const parts = PROVIDER_IDS.flatMap((p) => (usd(per[p]) ? [`${usd(per[p])} ${PROVIDERS[p].name}`] : []));
  return parts.length ? parts.join(" · ") : null;
}

/** the whole page's words for a range; `balance` = the active key's balance (null = unknown / no key: that stat hides) */
export function costsView(all: readonly CostRow[], range: Range, now: number, balance: { usd: number; last4: string } | null, opts: { barMax?: number } = {}): CostsView {
  // the tallest bar: 170 px on the desktop, 130 on the phone (phone CHANGES §4 "Costs" › "Bars")
  const barMax = opts.barMax ?? 170;
  const { since, days, label } = rangeOf(range, now);
  const rows = all.filter((r) => Date.parse(r.at) >= since && Date.parse(r.at) <= now + 60_000);
  const key = rows.reduce((s, r) => s + r.keyUsd, 0);
  const app = rows.reduce((s, r) => s + r.appUsd, 0);
  const total = key + app;
  const word = range === "week" ? "week" : "month";
  const stats: Stat[] = [];
  // 1 · what the range cost (hidden at 0)
  const t = usd(total);
  if (t) {
    // PK1: every cost is on the user's own keys — the split names each provider
    stats.push({ id: "total", label: range === "week" ? "This week" : "This month", value: t, sub: providerSplit(rows) });
  }
  // the Wan videos of the range (the per-video stat, the "N more" line)
  const wan = rows.filter((r) => r.wan && r.keyUsd > 0);
  const wanKey = wan.reduce((s, r) => s + r.keyUsd, 0);
  const per = wan.length ? wanKey / wan.length : 0;
  // 2 · what is left on the key (only with a balance; NO Top up — D13)
  if (balance && Number.isFinite(balance.usd)) {
    const v = balance.usd > 0 ? `$${balance.usd.toFixed(2)}` : "$0";
    const more = per > 0 ? Math.floor(balance.usd / per) : null;
    stats.push({
      id: "key",
      label: "Left on your Atlas Cloud key",
      value: v,
      mask: balance.last4 ? `····${balance.last4}` : null,
      sub: more !== null ? `About ${more} more Wan video${more === 1 ? "" : "s"} at this ${word}’s rate` : null,
    });
  }
  // 3 · one Wan video (only when the range has one)
  if (wan.length && per > 0) {
    const timed = wan.filter((r) => (r.wan?.seconds ?? 0) > 0);
    const secs = timed.reduce((s, r) => s + (r.wan!.seconds ?? 0), 0);
    const rate = secs > 0 ? timed.reduce((s, r) => s + r.keyUsd, 0) / secs : 0;
    const gem = wan.filter((r) => (r.wan?.analysisUsd ?? 0) > 0);
    const gemAvg = gem.length ? gem.reduce((s, r) => s + r.wan!.analysisUsd, 0) / gem.length : 0;
    const parts = [
      secs > 0 && rate > 0 ? `${Number((secs / timed.length).toFixed(1))} s on average at $${rate.toFixed(4)} / s` : null,
      usd(gemAvg) ? `Gemini adds about ${usd(gemAvg)}` : null,
    ].filter(Boolean);
    stats.push({ id: "wan", label: "One Wan video", value: usd(per)!, sub: parts.join(" · ") || null });
  }

  // By day
  const byDay = new Map<string, number>();
  for (const r of rows) {
    const k = keyOf(new Date(r.at));
    byDay.set(k, (byDay.get(k) ?? 0) + r.keyUsd + r.appUsd);
  }
  const max = Math.max(0, ...days.map((k) => byDay.get(k) ?? 0));
  const todayKey = keyOf(day0(now));
  const bars: DayBar[] = days.map((k) => {
    const v = byDay.get(k) ?? 0;
    const d = new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)));
    const today = k === todayKey;
    return {
      key: k,
      label: today ? "Today" : range === "week" ? `${WD3[d.getDay()]} ${d.getDate()}` : String(d.getDate()),
      value: usd(v),
      h: v > 0 && max > 0 ? Math.max(4, Math.round((v / max) * barMax)) : 0,
      today,
    };
  });
  // the peak day's biggest run: "Wednesday’s peak is run fde5: 28 clips, $19.84"
  let peak: string | null = null;
  if (max > 0) {
    const pk = days.find((k) => (byDay.get(k) ?? 0) === max)!;
    const groups = new Map<string, CostRow[]>();
    for (const r of rows) if (keyOf(new Date(r.at)) === pk) (groups.get(r.group) ?? groups.set(r.group, []).get(r.group)!).push(r);
    const [gid, grs] = [...groups.entries()].sort((a, b) => sum(b[1]) - sum(a[1]))[0];
    const vids = grs.filter((r) => r.video).length;
    const noun = vids >= grs.length - vids ? "clip" : "picture";
    const d = new Date(Number(pk.slice(0, 4)), Number(pk.slice(5, 7)) - 1, Number(pk.slice(8, 10)));
    const dayWord = pk === todayKey ? "Today" : WEEKDAYS[d.getDay()];
    peak = `${dayWord}’s peak is run ${gid.replace(/-/g, "").slice(0, 4)}: ${grs.length} ${noun}${grs.length === 1 ? "" : "s"}, ${usd(sum(grs))}`;
  }

  return {
    label,
    stats,
    days: bars,
    peak,
    byWorkflow: shares(rows, total, (r) => r.workflow, (r) => ({ name: r.workflow, href: r.workflowRef ? `/workflows/${encodeURIComponent(r.workflowRef)}` : null })),
    byCharacter: shares(
      rows.filter((r) => r.characterId || r.character),
      total,
      (r) => r.characterId ?? `name:${(r.character ?? "").toLowerCase()}`,
      (r) => ({ name: r.character ?? "", href: r.characterId ? `/characters/${r.characterId}` : null, thumb: r.avatar }),
    ),
    total,
  };
}

function shares(rows: readonly CostRow[], total: number, keyFn: (r: CostRow) => string, head: (r: CostRow) => { name: string; href: string | null; thumb?: string | null }): ShareRow[] {
  const m = new Map<string, { rows: CostRow[]; v: number }>();
  for (const r of rows) {
    const k = keyFn(r);
    const e = m.get(k) ?? { rows: [], v: 0 };
    e.rows.push(r);
    e.v += r.keyUsd + r.appUsd;
    m.set(k, e);
  }
  const list = [...m.entries()].filter(([, e]) => e.v > 0).sort((a, b) => b[1].v - a[1].v);
  const max = list[0]?.[1].v ?? 0;
  return list.map(([k, e]) => {
    const h = head(e.rows[0]);
    return {
      key: k,
      name: h.name,
      href: h.href,
      thumb: h.thumb !== undefined ? h.thumb : (e.rows.find((r) => r.thumb)?.thumb ?? null),
      value: usd(e.v)!,
      pct: `${max > 0 ? ((e.v / max) * 100).toFixed(1) : "0"}%`,
      share: `${total > 0 ? Math.round((e.v / total) * 100) : 0}%`,
    };
  });
}

/** the range's rows as CSV (the header row, then newest first): date, time, id, workflow, character, the dollars per
 *  provider (PK1: atlas_usd, openrouter_usd, runpod_usd — every one on the user's own key) */
export function costsCsv(all: readonly CostRow[], range: Range, now: number): { name: string; text: string } {
  const { since, days } = rangeOf(range, now);
  const rows = all.filter((r) => Date.parse(r.at) >= since).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [`date,time,id,workflow,character,${PROVIDER_IDS.map((p) => `${p}_usd`).join(",")}`];
  for (const r of rows) {
    const d = new Date(r.at);
    const b = byProviderOf(r);
    lines.push([keyOf(d), `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`, r.id, q(r.workflow), q(r.character ?? ""), ...PROVIDER_IDS.map((p) => b[p].toFixed(4))].join(","));
  }
  return { name: `costs-${days[0]}-to-${days[days.length - 1]}.csv`, text: `${lines.join("\n")}\n` };
}
