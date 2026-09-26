"use client";

// Costs (Stone redesign 2026-09 "Screen: Costs"): real dollars, this week and 30 days.
// Summary = four cards (this week · app, 30 days · app, this week · Atlas key, Gemini this
// week), a By-day ledger (bar ∝ the busiest day's app $, app $ and Atlas $ columns) and the
// Rates card. Content = the per-item ledger (ContentCosts). Every figure comes from ONE read of
// the last 30 days of completed generations + describes (useSpendLedger), with the same rules
// as useSpend/SpendChip: rowUsd = app spend (GPU time, or a Wan row's Gemini analysis) + a flat
// describe estimate; a Wan video is billed to the user's own Atlas key (wanAtlasUsd) and is
// never part of the app total. Credits billing mode keeps the packs page (dev-mode-only screen,
// not redesigned beyond the header).
// 2026-09-26 (several Atlas keys per account, docs/ATLAS_KEYS.md): the right column adds "This
// week" — app · each Atlas key (name ····last4, "(deleted)") · total, the header chip's combined
// figure broken down — and Keys (KeysBox: switch, rename, delete, add) under Rates.

import SidePanel from "@/components/ui/SidePanel";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import SpendChip from "@/components/costs/SpendChip";
import ContentCosts from "@/components/costs/ContentCosts";
import KeysBox from "@/components/costs/KeysBox";
import { Group } from "@/components/ui/Group";
import { Hint } from "@/components/ui/fields";
import { ToastHost } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { useCredits } from "@/lib/useCredits";
import { useKeyMeta } from "@/components/rail/AccountPopover";
import { isWanRow, rowUsd, wanAnalysisUsd, wanAtlasUsd, type SpendRow } from "@/lib/useSpend";
import { keyRefText, rowAtlasKey, type KeyState } from "@/lib/atlasKeys";
import {
  BILLING_MODE,
  EST_DESCRIBE_USD,
  WAN_USD_PER_SECOND,
  fmtUsdFlat,
} from "@/lib/pricing";
import { dayKey } from "@/components/history/useHistoryData";

const WINDOW_DAYS = 30;
const WEEK_DAYS = 7;

// ── the 30-day ledger: one read, every Summary figure derives from it ──

type LedgerRow = SpendRow & { id: string; created_at: string; atlas_key_id?: string | null };

type LedgerDay = {
  key: string;
  /** app spend: rowUsd of the day's completed rows + the day's describes × the flat estimate */
  app: number;
  /** the user's own Atlas key: Σ wanAtlasUsd of the day's Wan videos (never in `app`) */
  atlas: number;
};

type Ledger = {
  days: LedgerDay[];
  /** the four cards */
  weekApp: number;
  monthApp: number;
  weekAtlas: number;
  weekWanVideos: number;
  weekGemini: number;
  weekAnalyses: number;
  /** this week's Wan videos (what the per-key breakdown attributes; 2026-09-26) */
  weekWan: { params: SpendRow["params"]; atlas_key_id?: string | null; usd: number }[];
};

function useSpendLedger(): Ledger | null {
  const [ledger, setLedger] = useState<Ledger | null>(null);

  useEffect(() => {
    let on = true;
    const load = async () => {
      const supabase = createClient();
      const now = Date.now();
      const since = new Date(now - WINDOW_DAYS * 86_400_000).toISOString();
      const weekSince = now - WEEK_DAYS * 86_400_000;
      // paged past the PostgREST 1,000-row clamp (30 busy days exceed it). Archived rows are
      // not counted (phase-ag, 2026-09-26): their spend lives in
      // archive/image-pipeline/ARCHIVED_SPEND_2026-09-26.md, not on this page.
      const [gens, descs] = await Promise.all([
        pageAll<LedgerRow>((from, to) =>
          supabase
            .from("generations")
            .select("id, mode, prompt, params, image_urls, created_at, atlas_key_id")
            .eq("status", "completed")
            .is("archived_at", null)
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .range(from, to)
            .returns<LedgerRow[]>(),
        ),
        pageAll<{ created_at: string }>((from, to) =>
          supabase
            .from("describes")
            .select("created_at")
            .is("archived_at", null)
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .range(from, to),
        ),
      ]);
      const byDay = new Map<string, LedgerDay>();
      const dayOf = (iso: string) => {
        const k = dayKey(iso);
        let d = byDay.get(k);
        if (!d) {
          d = { key: k, app: 0, atlas: 0 };
          byDay.set(k, d);
        }
        return d;
      };
      let weekApp = 0;
      let monthApp = 0;
      let weekAtlas = 0;
      let weekWanVideos = 0;
      let weekGemini = 0;
      let weekAnalyses = 0;
      const weekWan: Ledger["weekWan"] = [];
      for (const g of gens) {
        const d = dayOf(g.created_at);
        const usd = rowUsd(g); // a Wan row: its Gemini analysis only
        const inWeek = new Date(g.created_at).getTime() >= weekSince;
        d.app += usd;
        monthApp += usd;
        if (inWeek) weekApp += usd;
        if (isWanRow(g)) {
          const atlas = wanAtlasUsd(g);
          d.atlas += atlas;
          if (inWeek) {
            weekAtlas += atlas;
            weekWanVideos++;
            weekWan.push({ params: g.params, atlas_key_id: g.atlas_key_id, usd: atlas });
            const gem = wanAnalysisUsd(g); // Studio and Bulk rows alike (a batch's items are rows)
            weekGemini += gem;
            if (gem > 0) weekAnalyses++;
          }
        }
      }
      for (const r of descs) {
        dayOf(r.created_at).app += EST_DESCRIBE_USD;
        monthApp += EST_DESCRIBE_USD;
        if (new Date(r.created_at).getTime() >= weekSince) weekApp += EST_DESCRIBE_USD;
      }
      const days = [...byDay.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
      if (on) setLedger({ days, weekApp, monthApp, weekAtlas, weekWanVideos, weekGemini, weekAnalyses, weekWan });
    };
    void load();
    // the chip's cadence: work that lands (submit / refund) refreshes the page too
    const onChange = () => void load();
    window.addEventListener("credits-changed", onChange);
    return () => {
      on = false;
      window.removeEventListener("credits-changed", onChange);
    };
  }, []);

  return ledger;
}

// ── shared chrome ──

function CostsHead({ title = "Costs", sub = "real dollars · this week and 30 days" }: { title?: string; sub?: string }) {
  return (
    <div className="st-head">
      <span className="st-title">{title}</span>
      <span className="st-sub">{sub}</span>
      <span className="st-spacer" />
      <SpendChip />
    </div>
  );
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Thu 25 Sep" */
function ledgerDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAYS[dt.getDay()]} ${d} ${MONTHS3[m - 1]}`;
}

/** Atlas's per-second rate as the design prints it: three decimals ($0.061 / s) */
const rate3 = (usd: number) => `$${usd.toFixed(3)} / s`;

// 2026-09-26: the old "Compute · Private API" line named a RunPod compute pool; RunPod went with
// the image pipeline, so the one account fact that matters here now is the user's own Atlas key
// (Wan is billed to it) — since the same day the ACTIVE one of several, by name. Read from the
// shell's shared state — no fetch of our own; null (outside the shell) renders nothing.
const ATLAS_KEY_TITLE = "your active Atlas Cloud key — new Wan videos are billed to it";
const atlasKeyValue = (m: KeyState) => (m.active ? `${m.active.name} ····${m.active.last4}` : "not saved");

/** This week, broken down (2026-09-26, Daniel: "'this week' should show the total combined:
 *  in-app + all atlas keys"): app · each key the week's videos ran on (attributed by
 *  params.atlasKey.id, else atlas_key_id — rowAtlasKey; unrecorded → "key not recorded") · total.
 *  The total is the header chip's figure. */
function WeekBreakdown({ ledger, keys }: { ledger: Ledger | null; keys: KeyState | null }) {
  const perKey = useMemo(() => {
    const m = new Map<string, { label: string; usd: number; n: number; active: boolean }>();
    for (const r of ledger?.weekWan ?? []) {
      const ref = rowAtlasKey(r, keys);
      const k = ref ? (ref.id ?? `${ref.name}|${ref.last4}`) : "none";
      let e = m.get(k);
      if (!e) {
        e = { label: keyRefText(ref), usd: 0, n: 0, active: !!ref?.id && ref.id === keys?.active?.id };
        m.set(k, e);
      }
      e.usd += r.usd;
      e.n++;
    }
    return [...m.entries()].sort((a, b) => b[1].usd - a[1].usd);
  }, [ledger, keys]);
  const total = ledger ? ledger.weekApp + ledger.weekAtlas : null;
  return (
    <div className="st-cbox st-rates" data-costs-week>
      <span className="st-ch">This week</span>
      <div className="rt" data-week-part="app">
        <span>App · GPU + prompt enhance</span>
        <b className="num">{ledger ? fmtUsdFlat(ledger.weekApp) : "$—"}</b>
      </div>
      {perKey.map(([k, e]) => (
        <div key={k} className="rt" data-week-part="key" data-key-id={k} data-usd={e.usd}>
          <span title={`${e.n} video${e.n === 1 ? "" : "s"}${e.active ? " · the active key" : ""}`}
            style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {e.label}
          </span>
          <b className="num">{fmtUsdFlat(e.usd)}</b>
        </div>
      ))}
      {ledger && perKey.length === 0 && (
        <div className="rt">
          <span>Atlas keys · no videos this week</span>
          <b className="num">{fmtUsdFlat(0)}</b>
        </div>
      )}
      <div className="rt" data-week-part="total" data-usd={total ?? undefined}
        style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
        <span style={{ color: "var(--text)" }}>Total</span>
        <b className="num" style={{ fontWeight: 500 }}>{total !== null ? fmtUsdFlat(total) : "$—"}</b>
      </div>
    </div>
  );
}

function UsdSummary({ pills }: { pills: ReactNode }) {
  const ledger = useSpendLedger();
  const { meta: keyMeta } = useKeyMeta();
  const max = useMemo(() => Math.max(0, ...(ledger?.days ?? []).map((d) => d.app)), [ledger]);
  // data-usd carries the unrounded figure (the Playwright walk checks the cards against the rows)
  const cards: { k: string; v: string; n: string; id: string; usd: number | null }[] = [
    {
      id: "week-app",
      usd: ledger?.weekApp ?? null,
      k: "This week · app",
      v: ledger ? fmtUsdFlat(ledger.weekApp) : "$—",
      n: "GPU + prompt enhance",
    },
    {
      id: "month-app",
      usd: ledger?.monthApp ?? null,
      k: "30 days · app",
      v: ledger ? fmtUsdFlat(ledger.monthApp) : "$—",
      n: "GPU + prompt enhance",
    },
    {
      id: "week-atlas",
      usd: ledger?.weekAtlas ?? null,
      k: "This week · Atlas keys",
      v: ledger ? fmtUsdFlat(ledger.weekAtlas) : "$—",
      n: ledger
        ? `${ledger.weekWanVideos} video${ledger.weekWanVideos === 1 ? "" : "s"} · not in app total`
        : "not in app total",
    },
    {
      id: "week-gemini",
      usd: ledger?.weekGemini ?? null,
      k: "Prompt enhance this week",
      v: ledger ? fmtUsdFlat(ledger.weekGemini) : "$—",
      n: ledger ? `${ledger.weekAnalyses} analys${ledger.weekAnalyses === 1 ? "is" : "es"}` : "analyses",
    },
  ];
  return (
    <div className="st-body st-costs">
      <div className="st-cpills">{pills}</div>
      <div className="st-ccards">
        {cards.map((c) => (
          <div key={c.id} className="st-ccard" data-card={c.id} data-usd={c.usd ?? undefined}>
            <span className="k">{c.k}</span>
            <b className="v">{c.v}</b>
            <span className="n">{c.n}</span>
          </div>
        ))}
      </div>
      <div className="st-crow2">
        <div className="st-cbox st-byday">
          <span className="st-ch">By day</span>
          {ledger === null ? (
            <span className="st-cempty">Loading…</span>
          ) : ledger.days.length === 0 ? (
            <span className="st-cempty">Nothing in the last 30 days — make a video and it lands here.</span>
          ) : (
            ledger.days.map((d) => (
              <div key={d.key} className="st-cday" data-day={d.key} data-app={d.app} data-atlas={d.atlas}>
                <span>{ledgerDay(d.key)}</span>
                <span className="bar">
                  <i style={{ width: `${max > 0 ? Math.max(1, (d.app / max) * 100) : 0}%` }} />
                </span>
                <span className="num r app">{fmtUsdFlat(d.app)}</span>
                <span className="num r atlas">{d.atlas > 0 ? fmtUsdFlat(d.atlas) : "—"}</span>
              </div>
            ))
          )}
          <div className="st-cday foot">
            <span />
            <span />
            <span className="r">app</span>
            <span className="r">Atlas keys</span>
          </div>
        </div>
        {/* the right column: the week broken down, Rates, then Keys (2026-09-26) */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <WeekBreakdown ledger={ledger} keys={keyMeta} />
          <div className="st-cbox st-rates">
            <span className="st-ch">Rates</span>
            {Object.entries(WAN_USD_PER_SECOND).map(([res, usd]) => (
              <div key={res} className="rt">
                <span>Wan 3.0 · {res}</span>
                <b className="num">{rate3(usd)}</b>
              </div>
            ))}
            <div className="rt">
              <span>Prompt enhance</span>
              <b className="num">≈ {fmtUsdFlat(EST_DESCRIBE_USD)}</b>
            </div>
            {keyMeta && (
              <div className="rt" title={ATLAS_KEY_TITLE} data-rates-key>
                <span>Active key</span>
                <b className="num">{atlasKeyValue(keyMeta)}</b>
              </div>
            )}
            <span className="note">
              Wan is billed to your own Atlas key and never counted in the app total. Failed videos cost nothing.
            </span>
          </div>
          <KeysBox />
        </div>
      </div>
    </div>
  );
}

// ── credits-mode branch: the designed packs page on the real DB rows ──

type Pack = { id: string; label: string; usd: number; credits: number };
type Txn = {
  id: string;
  pack: string;
  credits: number;
  amount_usd: number;
  status: string;
  created_at: string;
};

function CreditsCosts({ pills }: { pills: ReactNode }) {
  const { credits, cost: unit } = useCredits();
  // the Account panel's Plan table: the same Atlas key line as the $ view (2026-09-26, replacing
  // the RunPod "Private API" row)
  const { meta: keyMeta } = useKeyMeta();
  const [packs, setPacks] = useState<Pack[]>([]);
  const [txns, setTxns] = useState<Txn[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let on = true;
    (async () => {
      const supabase = createClient();
      const [{ data: p }, { data: t }] = await Promise.all([
        supabase.from("credit_packs").select("id, label, usd, credits").order("sort_order"),
        supabase
          .from("credit_transactions")
          .select("id, pack, credits, amount_usd, status, created_at")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (!on) return;
      setPacks((p ?? []) as Pack[]);
      setTxns((t ?? []) as Txn[]);
    })();
    return () => {
      on = false;
    };
  }, []);

  // same checkout path as legacy BuyPacks — NOWPayments code untouched
  async function buy(packId: string) {
    setBusy(packId);
    setError(null);
    try {
      const res = await fetch("/api/credits/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId }),
      });
      const data = await res.json();
      if (!res.ok || !data.invoiceUrl) throw new Error(data.error ?? "checkout failed");
      window.location.assign(data.invoiceUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  }

  const best = packs.length > 1 ? packs[1].id : null; // middle pack leads

  return (
    <>
      <div className="rs-main">
        <CostsHead title="Credits" sub="packs, balance and what things cost" />
        <div className="st-cpills st-cpills-pad">{pills}</div>
        <div className="rs-cst">
          <div className="wrap">
            <div className="rs-cst-bal">
              <span>
                <span className="u">Balance</span>
                <span className="big">{credits?.toLocaleString() ?? "—"}</span>
              </span>
              <span className="rs-cst-strip">
                <div>
                  <span className="n">
                    {credits != null ? Math.floor(credits / unit).toLocaleString() : "—"}
                  </span>
                  <span className="l">images left</span>
                </div>
              </span>
            </div>

            <h3 className="rs-cap" style={{ margin: "24px 0 12px" }}>Buy credits</h3>
            <div className="rs-packs">
              {packs.map((p) => (
                <div key={p.id} className={`rs-pk ${p.id === best ? "best" : ""}`}>
                  <span className="amt">{p.credits.toLocaleString()}</span>
                  <span className="u">credits</span>
                  <span className="eq">
                    {Math.floor(p.credits / unit).toLocaleString()} images · {p.label}
                  </span>
                  <span className="pr">
                    <b>${Number(p.usd)}</b>
                    <span>
                      {((Number(p.usd) / p.credits) * 100).toFixed(2)} ¢ / cr
                    </span>
                  </span>
                  <button
                    type="button"
                    className="rs-btn sm"
                    disabled={busy !== null}
                    onClick={() => buy(p.id)}
                  >
                    {busy === p.id ? "Opening checkout…" : "Buy"}
                  </button>
                </div>
              ))}
            </div>
            {error && <Hint bad>{error}</Hint>}

            <h3 className="rs-cap" style={{ margin: "24px 0 12px" }}>What things cost</h3>
            <div className="rs-rates">
              <div>
                <span className="n">{unit} cr</span>
                <span className="l">image · any size</span>
              </div>
              <div>
                <span className="n">0 cr</span>
                <span className="l">describe · free</span>
              </div>
              <div>
                <span className="n">0 cr</span>
                <span className="l">failed · auto-refund</span>
              </div>
            </div>

            {txns.length > 0 && (
              <>
                <h3 className="rs-cap" style={{ margin: "24px 0 12px" }}>Purchases</h3>
                <table className="rs-led">
                  <thead>
                    <tr>
                      <th>when</th>
                      <th>pack</th>
                      <th className="r">credits</th>
                      <th className="r">amount</th>
                      <th className="r">status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {txns.map((t) => (
                      <tr key={t.id}>
                        <td className="k">{new Date(t.created_at).toLocaleString()}</td>
                        <td>{t.pack}</td>
                        <td className="r pos">+{t.credits.toLocaleString()}</td>
                        <td className="r">${Number(t.amount_usd).toFixed(2)}</td>
                        <td className="r">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </div>
      </div>
      <SidePanel bare>
        <div className="rs-captitle"><span className="rs-cap">Account</span></div>
        <div className="rs-insp-body">
          <Group title="Plan">
            {keyMeta && (
              <table className="rs-kv">
                <tbody>
                  <tr>
                    <td>atlas key</td>
                    <td title={ATLAS_KEY_TITLE}>{atlasKeyValue(keyMeta)}</td>
                  </tr>
                </tbody>
              </table>
            )}
            <Hint>Pay as you go. No subscription, credits never expire.</Hint>
          </Group>
          <Group title="Payment">
            <Hint>
              Crypto via the hosted checkout — pick the coin there. Credits land
              automatically once the payment settles.
            </Hint>
          </Group>
        </div>
      </SidePanel>
    </>
  );
}

export default function CostsNext() {
  // Summary = the cards + by-day + rates (usd) or the packs page (credits). Content = the
  // per-item ledger. State lives here so the choice survives billing modes.
  const [view, setView] = useState<"summary" | "content">("summary");
  const pills = (
    <>
      {(["summary", "content"] as const).map((v) => (
        <button
          key={v}
          type="button"
          className={`st-pill ${view === v ? "on" : ""}`}
          aria-pressed={view === v}
          onClick={() => setView(v)}
        >
          {v === "summary" ? "Summary" : "Content"}
        </button>
      ))}
    </>
  );
  return (
    <>
      {view === "content" ? (
        <>
          <CostsHead title={BILLING_MODE === "usd" ? "Costs" : "Credits"} />
          <ContentCosts viewSeg={pills} />
        </>
      ) : BILLING_MODE === "usd" ? (
        <>
          <CostsHead />
          <UsdSummary pills={pills} />
        </>
      ) : (
        <CreditsCosts pills={pills} />
      )}
      <ToastHost />
    </>
  );
}
