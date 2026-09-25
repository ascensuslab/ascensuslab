"use client";

// Costs (Addendum 07 + Daniel's 2026-08-03 pivot): in usd mode this is a
// $-transparency page — real spend at RunPod list price ($0.00044/GPU-s,
// generation time not waiting), a rates panel, and a day-aggregated spend
// ledger that reconciles with History. In credits mode it's the designed
// packs/balance page wired to the REAL credit_packs rows + the NOWPayments
// checkout path. One page, one env flip.

import { Fragment, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import SpendChip from "@/components/costs/SpendChip";
import ContentCosts from "@/components/costs/ContentCosts";
import { Group } from "@/components/studio/Inspector";
import { Hint, Seg } from "@/components/ui/fields";
import { ToastHost } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { useCredits } from "@/lib/useCredits";
import { useComputePool } from "@/lib/useComputePool";
import { isWanRow, rowUsd, useSpend, wanAtlasUsd, type SpendRow } from "@/lib/useSpend";
import {
  BILLING_MODE,
  EST_DESCRIBE_USD,
  USD_PER_GPU_SECOND,
  WAN_USD_PER_SECOND,
  estImageUsd,
  estVideoUsd,
  fmtUsd,
  fmtUsdFlat,
} from "@/lib/pricing";
import {
  dayKey,
  dayLabel,
} from "@/components/history/useHistoryData";

const WINDOW_DAYS = 30;

// ── usd-mode ledger: day-aggregated spend derived from own rows ──

type LedgerEntry = {
  label: string;
  n: number | null; // item count (images / describes)
  usd: number;
  href: string;
  linkLabel: string;
};

type LedgerDay = { key: string; entries: LedgerEntry[] };

type GenLedgerRow = SpendRow & {
  id: string;
  status: string;
  batch_id?: string | null;
  created_at: string;
};

function useSpendLedger() {
  const [days, setDays] = useState<LedgerDay[] | null>(null);

  useEffect(() => {
    let on = true;
    (async () => {
      const supabase = createClient();
      const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();
      const cols = "id, status, mode, prompt, params, image_urls, created_at";
      // paged past the PostgREST 1,000-row clamp (30 busy days exceed it);
      // batch_id fallback, same pattern as history — probe once, then page
      const probe = await supabase.from("generations").select(`${cols}, batch_id`).limit(1);
      const sel = probe.error ? cols : `${cols}, batch_id`;
      const gens = await pageAll<GenLedgerRow>((from, to) =>
        supabase
          .from("generations")
          .select(sel)
          .eq("status", "completed")
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .range(from, to)
          .returns<GenLedgerRow[]>(),
      );
      const descs = await pageAll<{ created_at: string }>((from, to) =>
        supabase
          .from("describes")
          .select("created_at")
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .range(from, to),
      );

      // batch names for the involved batches
      const batchIds = [...new Set(gens.map((g) => g.batch_id).filter(Boolean))] as string[];
      const names = new Map<string, string | null>();
      if (batchIds.length > 0) {
        const { data: batches } = await supabase
          .from("bulk_batches")
          .select("id, name")
          .in("id", batchIds);
        for (const b of (batches ?? []) as { id: string; name: string | null }[]) {
          names.set(b.id, b.name);
        }
      }

      // group per day → per source (batch / studio / Wan 3.0 / describes).
      // A row with a batch_id belongs to its batch — a Wan clips batch's rows
      // too (checked first): the batch line's cost is their app spend (Gemini)
      // and its Atlas bill rides the label, like the Studio Wan line.
      const byDay = new Map<
        string,
        {
          batches: Map<string, { n: number; usd: number; atlasUsd: number }>;
          studioN: number;
          studioUsd: number;
          wanN: number;
          wanUsd: number; // app spend: the Gemini analyses
          wanAtlasUsd: number; // the user's own Atlas key — shown, never summed
          descN: number;
        }
      >();
      const dayOf = (iso: string) => {
        const k = dayKey(iso);
        let d = byDay.get(k);
        if (!d) {
          d = { batches: new Map(), studioN: 0, studioUsd: 0, wanN: 0, wanUsd: 0, wanAtlasUsd: 0, descN: 0 };
          byDay.set(k, d);
        }
        return d;
      };
      for (const g of gens) {
        const d = dayOf(g.created_at);
        const usd = rowUsd(g);
        if (g.batch_id) {
          const b = d.batches.get(g.batch_id) ?? { n: 0, usd: 0, atlasUsd: 0 };
          b.n++;
          b.usd += usd; // a Wan row's rowUsd = its Gemini analysis (app spend)
          if (isWanRow(g)) b.atlasUsd += wanAtlasUsd(g);
          d.batches.set(g.batch_id, b);
        } else if (isWanRow(g)) {
          d.wanN++;
          d.wanUsd += usd;
          d.wanAtlasUsd += wanAtlasUsd(g);
        } else {
          d.studioN++;
          d.studioUsd += usd;
        }
      }
      for (const r of descs) {
        dayOf(r.created_at).descN++;
      }

      const out: LedgerDay[] = [...byDay.entries()]
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))
        .map(([key, d]) => {
          const entries: LedgerEntry[] = [];
          for (const [batchId, b] of d.batches) {
            entries.push({
              label:
                `Bulk · ${names.get(batchId) || `batch ${batchId.slice(0, 4)}`}` +
                (b.atlasUsd > 0 ? ` · ≈ ${fmtUsdFlat(b.atlasUsd)} on your Atlas key` : ""),
              n: b.n,
              usd: b.usd,
              href: `/bulk/${batchId}`,
              linkLabel: "batch",
            });
          }
          if (d.studioN > 0) {
            entries.push({
              label: `Studio · ${d.studioN} generation${d.studioN === 1 ? "" : "s"}`,
              n: d.studioN,
              usd: d.studioUsd,
              href: "/history",
              linkLabel: "history",
            });
          }
          if (d.wanN > 0) {
            // cost column = app spend (Gemini); the Atlas bill is in the label
            entries.push({
              label: `Wan 3.0 videos · ${fmtUsdFlat(d.wanAtlasUsd)} on your Atlas key`,
              n: d.wanN,
              usd: d.wanUsd,
              href: "/history",
              linkLabel: "history",
            });
          }
          if (d.descN > 0) {
            entries.push({
              label: `Describe · ${d.descN}`,
              n: null,
              usd: d.descN * EST_DESCRIBE_USD,
              href: "/history?scope=describes",
              linkLabel: "history",
            });
          }
          return { key, entries };
        })
        .filter((d) => d.entries.length > 0);
      if (on) setDays(out);
    })();
    return () => {
      on = false;
    };
  }, []);

  return days;
}

// Workspaces on their own RunPod account get one quiet line saying so. Accounts
// on the standard app account — every client — render nothing, which is why
// this returns null rather than printing a default name.
function PrivateApiRow({ pool }: { pool: string | null }) {
  if (!pool) return null;
  return (
    <tr>
      <td>compute</td>
      <td title={`compute pool · ${pool}`}>Private API</td>
    </tr>
  );
}

function UsdCosts({ viewSeg }: { viewSeg: ReactNode }) {
  // A19: the top-bar chip says "this week" but this page said "30 days" —
  // same number, two windows, no bridge. The seg is the bridge.
  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const spend = useSpend(windowDays);
  const ledger = useSpendLedger();
  const pool = useComputePool();

  return (
    <>
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">Costs</span>
          <span className="rs-spacer" />
          <SpendChip />
        </div>
        <div className="rs-scope">
          {viewSeg}
          <span className="rs-spacer" />
        </div>
        <div className="rs-cst">
          <div className="wrap">
            <div className="rs-cst-bal">
              <span>
                <span className="u">Spend · {windowDays === 7 ? "this week" : `last ${windowDays} days`}</span>
                <span className="big">{spend.loaded ? fmtUsd(spend.totalUsd) : "$—"}</span>
                <span style={{ display: "block", marginTop: 8 }}>
                  <Seg
                    options={[{ value: "7", label: "This week" }, { value: "30", label: "30 days" }]}
                    value={String(windowDays)}
                    onChange={(v) => setWindowDays(Number(v) as 7 | 30)}
                  />
                </span>
              </span>
              <span className="rs-cst-strip">
                <div>
                  <span className="n">{spend.imageCount.toLocaleString()}</span>
                  <span className="l">images</span>
                </div>
                <div>
                  <span className="n">{spend.videoCount.toLocaleString()}</span>
                  <span className="l">videos</span>
                </div>
                <div>
                  <span className="n">{spend.describeCount.toLocaleString()}</span>
                  <span className="l">describes</span>
                </div>
              </span>
            </div>
            {/* BYOK: its own line, never inside the spend above */}
            <div className="rs-cst-byok">
              <span className="l">Wan 3.0 videos · on your Atlas key</span>
              <span className="n">
                {spend.loaded
                  ? `${spend.wanVideoCount.toLocaleString()} · ${fmtUsdFlat(spend.wanVideoUsd)}`
                  : "—"}
              </span>
              <span className="d">billed by Atlas to your own key, not in the spend above</span>
            </div>

            <h3 className="rs-cap" style={{ margin: "24px 0 12px" }}>What things cost</h3>
            <div className="rs-rates">
              <div>
                <span className="n">$0.00044</span>
                <span className="l">per GPU-second</span>
              </div>
              <div>
                <span className="n">≈ {fmtUsd(estImageUsd(spend.avgImageGpuSec))}</span>
                <span className="l">
                  image · {spend.avgImageGpuSec != null ? "your recent avg" : "est 10 gpu-s"}
                </span>
              </div>
              <div>
                <span className="n">≈ {fmtUsd(estVideoUsd())}</span>
                <span className="l">video · est</span>
              </div>
              <div>
                <span className="n">≈ {fmtUsd(EST_DESCRIBE_USD)}</span>
                <span className="l">describe · tokens</span>
              </div>
              <div>
                {/* Atlas prices Wan per resolution: a line each (one line of three wraps in a tile) */}
                <span className="n">
                  {Object.entries(WAN_USD_PER_SECOND).map(([res, usd], i) => (
                    <Fragment key={res}>
                      {i > 0 && <br />}
                      {res} {fmtUsd(usd)}
                    </Fragment>
                  ))}
                </span>
                <span className="l">wan 3.0 · per second · your atlas key</span>
              </div>
              <div>
                <span className="n">$0</span>
                <span className="l">failed · never billed</span>
              </div>
            </div>

            <h3 className="rs-cap" style={{ margin: "24px 0 12px" }}>Spend ledger</h3>
            {ledger === null ? (
              <Hint>Loading…</Hint>
            ) : ledger.length === 0 ? (
              <div className="rs-hempty">
                <div className="t">Nothing yet — generate something and it lands here.</div>
                <div className="d">reconciles with History, day by day</div>
              </div>
            ) : (
              <table className="rs-led">
                <thead>
                  <tr>
                    <th>when</th>
                    <th>what</th>
                    <th className="r">items</th>
                    <th className="r">cost</th>
                    <th className="r">detail</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.flatMap((d) =>
                    d.entries.map((e, i) => (
                      <tr key={`${d.key}-${i}`}>
                        <td className="k">{i === 0 ? dayLabel(d.key) : ""}</td>
                        <td>{e.label}</td>
                        <td className="r">{e.n ?? "—"}</td>
                        <td className="r">{fmtUsd(e.usd)}</td>
                        <td className="r">
                          <Link className="rs-btn quiet sm" href={e.href}>{e.linkLabel}</Link>
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </main>
      <aside className="rs-inspector">
        <div className="rs-captitle"><span className="rs-cap">Account</span></div>
        <div className="rs-insp-body">
          <Group title="Mode">
            <Hint>
              Internal tool — costs shown at RunPod list price, real GPU seconds
              where captured, estimates elsewhere. No billing, no cards. The
              credit system returns when this ships to clients.
            </Hint>
          </Group>
          <Group title="Billing facts">
            <table className="rs-kv">
              <tbody>
                <tr>
                  <td>gpu rate</td>
                  <td>${USD_PER_GPU_SECOND}/s</td>
                </tr>
                <tr>
                  <td>image avg</td>
                  <td>{fmtUsd(estImageUsd(undefined))} est</td>
                </tr>
                <tr>
                  <td>video est</td>
                  <td>{fmtUsd(estVideoUsd())}</td>
                </tr>
                <tr>
                  <td>describe</td>
                  <td>~{fmtUsd(EST_DESCRIBE_USD)} / call</td>
                </tr>
                {Object.entries(WAN_USD_PER_SECOND).map(([res, usd]) => (
                  <tr key={res}>
                    <td>wan {res}</td>
                    <td>{fmtUsd(usd)}/s</td>
                  </tr>
                ))}
                <tr>
                  <td>failed</td>
                  <td>$0</td>
                </tr>
                <PrivateApiRow pool={pool} />
              </tbody>
            </table>
            <Hint>
              The caption model bills per token; a flat estimate is shown here while
              the real per-call cost is being collected.
            </Hint>
          </Group>
          <Group title="Wan 3.0 videos">
            <Hint>
              They run on your own Atlas key, like carousels: Atlas bills them directly, so they
              never count as app spend. Only Gemini&apos;s analysis before a video (about a cent,
              on the app&apos;s key) does.
            </Hint>
          </Group>
        </div>
        <div className="rs-insp-foot">
          <Hint>
            Billed GPU time is generation time only — queue and cold-start
            waiting are free.
          </Hint>
        </div>
      </aside>
    </>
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

function CreditsCosts({ viewSeg }: { viewSeg: ReactNode }) {
  const { credits, cost: unit } = useCredits();
  const pool = useComputePool();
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
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">Credits</span>
          <span className="rs-spacer" />
          <SpendChip />
        </div>
        <div className="rs-scope">
          {viewSeg}
          <span className="rs-spacer" />
        </div>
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
      </main>
      <aside className="rs-inspector">
        <div className="rs-captitle"><span className="rs-cap">Account</span></div>
        <div className="rs-insp-body">
          <Group title="Plan">
            {pool && (
              <table className="rs-kv">
                <tbody>
                  <PrivateApiRow pool={pool} />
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
      </aside>
    </>
  );
}

export default function CostsNext() {
  // Summary = the existing page (spend/rates/ledger or packs). Content = the
  // cost-oriented content history (Adam's tracking view). State lives here so
  // the choice survives billing modes and the Seg renders inside either view.
  const [view, setView] = useState<"summary" | "content">("summary");
  const viewSeg = (
    <Seg
      options={[
        { value: "summary", label: "Summary" },
        { value: "content", label: "Content" },
      ]}
      value={view}
      onChange={setView}
    />
  );
  return (
    <>
      {view === "content" ? (
        <ContentCosts viewSeg={viewSeg} />
      ) : BILLING_MODE === "usd" ? (
        <UsdCosts viewSeg={viewSeg} />
      ) : (
        <CreditsCosts viewSeg={viewSeg} />
      )}
      <ToastHost />
    </>
  );
}
