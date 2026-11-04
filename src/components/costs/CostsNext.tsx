"use client";

// Costs `/credits` (slice U2, 2026-10-12 — Hairline README §9 "Costs", Costs.dc.html; opened from the account menu; D13:
// no Top up). The title row "Costs" + the range ("2 – 8 October" / "October so far"), Week ∣ Month, Download CSV; three
// stats split by hairlines (what the range cost — per provider, all on the user's keys (PK1); what is left on the Atlas key
// + "About N more Wan videos at this week’s rate"; one Wan video — the words follow the real numbers, a stat with no data
// is hidden, never "$0.00"); Keys (the old KeysBox — switch, rename, delete, add — its logic unchanged, on the Hairline
// tokens); the Claude connector under it (R2, 2026-10-17: the Agent tab's Connect panel moved here — ConnectPanel.tsx;
// /credits#connect scrolls to it); Trend Hub under it (TH2, 2026-11-01 — HubConnectBox.tsx: connect the CRM account so
// Trending's edits reach Trend Hub as the person; /credits#hub scrolls to it); Members under it for the account's OWNER
// (TM1, 2026-11-04 — MembersBox.tsx: add a person, set a daily cap, remove; /credits#members); By day (square bars, today in ink) with the
// peak's run; By workflow / By character (rows link to Workflows / the character). Every figure comes from ONE read of
// the completed generations since the earliest day either range needs (useCostLedger — the old Summary's query and money
// rules: the key line = params.atlasUsd, an upscale's estimate when unstamped; the app line = rowUsd), the words from
// costsModel.ts. The credits billing mode keeps its packs page
// (dev-mode-only, unchanged below). The page scrolls inside the shell's panel.

import SidePanel from "@/components/ui/SidePanel";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import KeysBox from "@/components/costs/KeysBox";
import { ConnectBox } from "@/components/costs/ConnectPanel";
import { HubConnectBox, useHubBox, type HubBox } from "@/components/costs/HubConnectBox";
import { MembersBox } from "@/components/costs/MembersBox";
import { useTeam } from "@/lib/useTeam";
import SpendChip from "@/components/costs/SpendChip";
import { Group } from "@/components/ui/Group";
import { Hint } from "@/components/ui/fields";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { useCredits } from "@/lib/useCredits";
import { useKeyMeta } from "@/components/shell/KeyMeta";
import { useAmbient } from "@/components/shell/Ambient";
import Segmented from "@/components/shell/Segmented";
import { useIsPhone } from "@/lib/useIsPhone";
import { isWanRow, rowUsd, wanAnalysisUsd, wanAtlasUsd, type SpendRow } from "@/lib/useSpend";
import { upscaleOf, upscaleUsdOf } from "@/lib/upscaleView";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { loadAtlasBalancesIfStale, useAtlasBalances } from "@/lib/useAtlasBalances";
import type { KeyState } from "@/lib/atlasKeys";
import { BILLING_MODE } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { barWorkflowOf, stillOf } from "@/components/history/historyModel";
import { COSTS_COPY, costsCsv, costsView, ledgerSince, type CostRow, type CostsView, type Range } from "@/components/costs/costsModel";

// ── the ledger: one read, every figure derives from it ──

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
type LedgerGen = SpendRow & { id: string; created_at: string; batch_id?: string | null };
type RunRef = { id: string; parent_run_id: string | null; name: string | null; workflow_id: string | null; workflow_slug: string | null; characterId: string | null };
const VIDEO_RE = /\.(mp4|webm|mov)(\?|#|$)/i;

/** a Wan video's seconds: the bar's settings.duration, a model run's duration input (or what it sent) */
function wanSeconds(p: Obj): number | null {
  const set = isObj(p.settings) ? p.settings : {};
  const run = isObj(p.run) ? p.run : {};
  const ins = isObj(run.inputs) ? run.inputs : {};
  const sent = isObj(run.sent) ? run.sent : {};
  for (const v of [set.duration, ins.duration, sent.duration]) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}
/** a positive finite number, else 0 */
const posNum = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const isWanVideo = (p: Obj): boolean => {
  if (p.wan) return true;
  const run = isObj(p.run) ? p.run : null;
  return !!run && run.kind === "video" && /^wan\b/i.test(str(run.name));
};

function useCostLedger(): CostRow[] | null {
  const [rows, setRows] = useState<CostRow[] | null>(null);
  useEffect(() => {
    let on = true;
    const load = async () => {
      const sb = createClient();
      const since = new Date(ledgerSince(Date.now())).toISOString();
      // paged past the PostgREST 1,000-row clamp; archived rows are not counted (phase-ag, 2026-09-26)
      const gens = await pageAll<LedgerGen>((from, to) =>
        sb
          .from("generations")
          .select("id, mode, prompt, params, image_urls, created_at, batch_id")
          .eq("status", "completed")
          .is("archived_at", null)
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .range(from, to)
          .returns<LedgerGen[]>(),
      );
      // the workflow runs the rows came from (a batch child names its parent): the workflow's name, the character
      const runIds = [...new Set(gens.map((g) => (isObj(g.params) && isObj(g.params.workflow) ? str(g.params.workflow.runId) : "")).filter(Boolean))];
      const runs = new Map<string, RunRef>();
      for (let i = 0; i < runIds.length; i += 150) {
        const { data } = await sb
          .from("workflow_runs")
          .select("id, parent_run_id, name:definition->>name, workflow_id, workflow_slug, characterId:inputs->>characterId")
          .in("id", runIds.slice(i, i + 150));
        for (const r of (data ?? []) as unknown as RunRef[]) runs.set(r.id, r);
      }
      const chars = await fetchCharacters().catch(() => []);
      const byId = new Map(chars.map((c) => [c.id, { name: c.name, avatar: characterAvatar(c) }]));
      const byName = new Map(chars.map((c) => [c.name.toLowerCase(), { id: c.id, name: c.name, avatar: characterAvatar(c) }]));
      const out: CostRow[] = gens.map((g) => {
        const p = isObj(g.params) ? g.params : {};
        const row = { mode: g.mode, prompt: g.prompt, params: g.params, image_urls: g.image_urls };
        const keyUsd = upscaleOf(row) ? (upscaleUsdOf(row) ?? 0) : isWanRow(row) ? wanAtlasUsd(row) : 0;
        // PK1 (2026-10-30): the rest is on the user's other keys — the LLM money a row carries (a Wan row's analysis, a
        // carousel's reading, the swap writer's) on OpenRouter, a swap's GPU seconds on RunPod
        const llmUsd = isWanRow(row) ? wanAnalysisUsd(row) : posNum(p.analysisUsd) + (isObj(p.promptMeta) ? posNum(p.promptMeta.usd) : 0);
        const gpuUsd = isObj(p.swap) ? rowUsd(row) : 0;
        const appUsd = llmUsd + gpuUsd;
        const rid = isObj(p.workflow) ? str(p.workflow.runId) : "";
        const run = rid ? runs.get(rid) : undefined;
        const bar = barWorkflowOf({ mode: g.mode, model: null, params: p });
        const job = isObj(p.job) ? p.job : {};
        const ch0 = Array.isArray(job.characters) && isObj(job.characters[0]) ? (job.characters[0] as Obj) : {};
        const runP = isObj(p.run) ? p.run : {};
        const cid = str(p.characterId) || str(runP.characterId) || run?.characterId || null;
        const cname = str(ch0.name) || str(runP.characterName) || null;
        const hitId = cid ? byId.get(cid) : undefined;
        const hitName = !hitId && cname ? byName.get(cname.toLowerCase()) : undefined;
        const c = hitId ?? hitName;
        const url = g.image_urls?.[0] ?? null;
        return {
          id: g.id,
          at: g.created_at,
          keyUsd,
          appUsd,
          byProvider: { atlas: keyUsd, openrouter: llmUsd, runpod: gpuUsd },
          workflow: run?.name || bar.name,
          workflowRef: run ? (run.workflow_id ?? run.workflow_slug) : bar.ref,
          characterId: hitName ? hitName.id : cid,
          character: c?.name ?? cname,
          avatar: c?.avatar ?? null,
          thumb: stillOf(url),
          group: run ? (run.parent_run_id ?? run.id) : (g.batch_id ?? g.id),
          video: !!url && VIDEO_RE.test(url),
          wan: isWanVideo(p) ? { seconds: wanSeconds(p), analysisUsd: wanAnalysisUsd(row) } : null,
        };
      });
      if (on) setRows(out);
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
  return rows;
}

/** the active key's balance (the Keys box's read; null = no key, or not read yet) */
function activeBalance(meta: KeyState | null, byId: Readonly<Record<string, { ok: boolean; balance?: number }>>): { usd: number; last4: string } | null {
  const k = meta?.active;
  if (!k) return null;
  const b = byId[k.id];
  return b && b.ok && typeof b.balance === "number" ? { usd: b.balance, last4: k.last4 } : null;
}

function Thumb({ url }: { url: string | null }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="co-th" src={thumbUrl(url, 64)} onError={thumbFallback} alt="" loading="lazy" />
  ) : (
    <span className="co-th" aria-hidden />
  );
}

function UsdCosts() {
  const ledger = useCostLedger();
  const { meta } = useKeyMeta();
  const bal = useAtlasBalances();
  useEffect(() => loadAtlasBalancesIfStale(), []);
  const [range, setRange] = useState<Range>("week");
  const [now] = useState(() => Date.now());
  const balance = activeBalance(meta, bal.byId as Readonly<Record<string, { ok: boolean; balance?: number }>>);
  const phone = useIsPhone();
  // TH2: the Trend Hub box's state + the sign-in's notice, held here so the desktop / phone switch keeps them
  const hub = useHubBox();
  // TM1: the Members box — an OWNER only (a member never sees it; the route refuses them too). TM1c: the role is the seat's
  // (its members row) — an owner seat sees the box like the account itself. TM1e: only IN A TEAM (team mode — in a personal
  // account the person is the owner of themself and the box would show empty)
  const team = useTeam();
  const owner = team.mode && team.role === "owner" ? team.actor.id : null;
  const v = useMemo(() => (ledger ? costsView(ledger, range, now, balance, { barMax: phone ? 130 : 170 }) : null), [ledger, range, now, balance, phone]);
  const amb = useMemo(() => (ledger ?? []).find((r) => r.thumb)?.thumb ?? null, [ledger]);
  const [ambFixed, setAmbFixed] = useState<string | null>(null);
  if (amb && !ambFixed) setAmbFixed(thumbUrl(amb, 400));
  useAmbient(ambFixed);

  const csv = () => {
    if (!ledger) return;
    const { name, text } = costsCsv(ledger, range, now);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  };

  if (phone) return <PhoneCosts v={v} range={range} setRange={setRange} csv={csv} ready={!!ledger} hub={hub} owner={owner} />;
  return (
    <div className="co-page" data-costs>
      <div className="co-title">
        <span className="t">{COSTS_COPY.title}</span>
        {v && <span className="m">{v.label}</span>}
        <span className="sp" />
        <div className="co-seg" role="group" aria-label={COSTS_COPY.title}>
          {(["week", "month"] as const).map((r) => (
            <button key={r} type="button" className={range === r ? "on" : ""} aria-pressed={range === r} onClick={() => setRange(r)} data-range={r}>
              {r === "week" ? COSTS_COPY.week : COSTS_COPY.month}
            </button>
          ))}
        </div>
        <button type="button" className="co-btn" onClick={csv} disabled={!ledger} data-csv>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
          </svg>
          {COSTS_COPY.csv}
        </button>
      </div>
      {!v ? (
        <div className="co-empty">{COSTS_COPY.loading}</div>
      ) : (
        <>
          {v.stats.length > 0 && (
            <div className="co-stats">
              {v.stats.map((s) => (
                <div key={s.id} className="co-stat" data-stat={s.id}>
                  <div className="h">
                    <span className="l">{s.label}</span>
                    {s.mask && <span className="mask">{s.mask}</span>}
                  </div>
                  <span className="v">{s.value}</span>
                  {s.sub && <span className="s">{s.sub}</span>}
                </div>
              ))}
            </div>
          )}
          <div className="co-keys">
            <KeysBox />
          </div>
          <ConnectBox />
          <HubConnectBox hub={hub} />
          {owner !== null && <MembersBox meId={owner} />}
          <div className="co-days">
            <div className="hd">
              <span className="t">{COSTS_COPY.byDay}</span>
              {v.peak && <span className="m">{v.peak}</span>}
            </div>
            {v.total > 0 ? (
              <>
                <div className="bars" style={{ gridTemplateColumns: `repeat(${v.days.length}, minmax(0,1fr))`, gap: v.days.length > 7 ? 6 : 28 }}>
                  {v.days.map((d) => (
                    <div key={d.key} className="bar" data-day={d.key}>
                      <span className="v">{d.value ?? ""}</span>
                      <div className={`b${d.today ? " today" : ""}`} style={{ height: d.h }} />
                    </div>
                  ))}
                </div>
                <div className="lbls" style={{ gridTemplateColumns: `repeat(${v.days.length}, minmax(0,1fr))`, gap: v.days.length > 7 ? 6 : 28 }}>
                  {v.days.map((d) => (
                    <span key={d.key} className={d.today ? "today" : ""}>
                      {d.label}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <span className="co-empty in">{COSTS_COPY.empty}</span>
            )}
          </div>
          {(v.byWorkflow.length > 0 || v.byCharacter.length > 0) && (
            <div className="co-split">
              {(
                [
                  ["wf", COSTS_COPY.byWorkflow, v.byWorkflow],
                  ["ch", COSTS_COPY.byCharacter, v.byCharacter],
                ] as const
              ).map(([id, title, list]) => (
                <div key={id} className={`co-share ${id}`} data-share={id}>
                  <span className="t">{title}</span>
                  {list.map((r) => {
                    const body: ReactNode = (
                      <>
                        <Thumb url={r.thumb} />
                        <span className="n">{r.name}</span>
                        <div className="bar">
                          <i style={{ width: r.pct }} />
                        </div>
                        <span className="v">{r.value}</span>
                        <span className="p">{r.share}</span>
                      </>
                    );
                    return r.href ? (
                      <Link key={r.key} href={r.href} className="co-row">
                        {body}
                      </Link>
                    ) : (
                      <div key={r.key} className="co-row">
                        {body}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── the phone (design/handoff-phone-2026-10-12 CHANGES §4 "Costs", P-Costs.dc.html): a pushed screen (the shell's
//    default for /credits: back · "Costs"; no tab lit); the range row (the label + a 36 px Range control), the figures
//    stacked, Keys, By day (176 px, bars ≤ 130, gap 8), By workflow, By character (56 px rows, the bar under the name),
//    Download CSV full width at the end. No Top up (D13). ──
function PhoneCosts({ v, range, setRange, csv, ready, hub, owner }: { v: CostsView | null; range: Range; setRange: (r: Range) => void; csv: () => void; ready: boolean; hub: HubBox; owner: string | null }) {
  return (
    <div className="cp-page" data-costs data-phone>
      <div className="cp-range">
        <span className="l">{v?.label ?? ""}</span>
        <Segmented
          label={COSTS_COPY.range}
          size={36}
          value={range}
          onChange={(k) => setRange(k as Range)}
          items={[
            { key: "week", label: COSTS_COPY.week },
            { key: "month", label: COSTS_COPY.month },
          ]}
        />
      </div>
      {!v ? (
        <div className="co-empty">{COSTS_COPY.loading}</div>
      ) : (
        <>
          {v.stats.map((s) => (
            <div key={s.id} className="cp-fig" data-stat={s.id}>
              <div className="h">
                <span className="l">{s.label}</span>
                {s.mask && <span className="mask">{s.mask}</span>}
              </div>
              <span className="v">{s.value}</span>
              {s.sub && <span className="s">{s.sub}</span>}
            </div>
          ))}
          <div className="co-keys cp-keys">
            <KeysBox />
          </div>
          <ConnectBox className="co-keys cp-keys co-connect" />
          <HubConnectBox hub={hub} className="co-keys cp-keys co-hub" />
          {owner !== null && <MembersBox meId={owner} className="co-keys cp-keys co-members" />}
          <div className="cp-days">
            <div className="hd">
              <span className="t">{COSTS_COPY.byDay}</span>
              {v.peak && <span className="m">{v.peak}</span>}
            </div>
            {v.total > 0 ? (
              <>
                <div className="bars" style={{ gridTemplateColumns: `repeat(${v.days.length}, minmax(0,1fr))`, gap: v.days.length > 7 ? 3 : 8 }}>
                  {v.days.map((d) => (
                    <div key={d.key} className="bar" data-day={d.key}>
                      <span className="v">{v.days.length > 7 ? "" : (d.value ?? "")}</span>
                      <div className={`b${d.today ? " today" : ""}`} style={{ height: d.h }} />
                    </div>
                  ))}
                </div>
                <div className="lbls" style={{ gridTemplateColumns: `repeat(${v.days.length}, minmax(0,1fr))`, gap: v.days.length > 7 ? 3 : 8 }}>
                  {v.days.map((d) => (
                    <span key={d.key} className={d.today ? "today" : ""}>
                      {v.days.length > 7 && !d.today ? (Number(d.label) % 5 === 0 || d.label === "1" ? d.label : "") : d.label}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <span className="co-empty in">{COSTS_COPY.empty}</span>
            )}
          </div>
          {(
            [
              ["wf", COSTS_COPY.byWorkflow, v.byWorkflow],
              ["ch", COSTS_COPY.byCharacter, v.byCharacter],
            ] as const
          ).map(([id, title, list]) =>
            list.length ? (
              <div key={id} className={`cp-share ${id}`} data-share={id}>
                <span className="t">{title}</span>
                {list.map((r) => {
                  const body: ReactNode = (
                    <>
                      <Thumb url={r.thumb} />
                      <span className="nm">
                        <span className="n">{r.name}</span>
                        <span className="bar">
                          <i style={{ width: r.pct }} />
                        </span>
                      </span>
                      <span className="v">{r.value}</span>
                      <span className="p">{r.share}</span>
                    </>
                  );
                  return r.href ? (
                    <Link key={r.key} href={r.href} className="cp-row">
                      {body}
                    </Link>
                  ) : (
                    <div key={r.key} className="cp-row">
                      {body}
                    </div>
                  );
                })}
              </div>
            ) : null,
          )}
        </>
      )}
      <div className="cp-csv">
        <button type="button" className="cp-csvb" onClick={csv} disabled={!ready} data-csv>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
          </svg>
          {COSTS_COPY.csv}
        </button>
      </div>
    </div>
  );
}

// ── the credits billing mode (dev-mode-only): its old header, unchanged ──

const ATLAS_KEY_TITLE = "your active API key — new Wan videos are billed to it";
const atlasKeyValue = (m: KeyState) => (m.active ? `${m.active.name} ····${m.active.last4}` : "not saved");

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
                    <td>active key</td>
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
  return BILLING_MODE === "usd" ? <UsdCosts /> : <CreditsCosts pills={null} />;
}
