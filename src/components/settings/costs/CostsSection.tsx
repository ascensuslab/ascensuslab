"use client";

// Settings › Costs (#costs — SR4, 2026-12-15; docs/SETTINGS.md "Costs"), for OWNERS (the frame's owner rule: the account's
// own owner or an owner seat; a manager's #costs opens Account). Bartolic: "for owners i want the settings to currently
// display current cost in settings too like all the subscriptions that are being used too and like all the api keys that
// are used in the app". The head "Costs" + a quiet "Open full costs" → /credits (the Costs page, unchanged). Then:
//   This month     four tiles (tabular figures): Spent in the app this month — the Costs page's OWN month number
//                  (costLedger.useCostLedger + costsModel.costsView(…, "month", …).total: one read, one money rule) ·
//                  Subscriptions a month (the plans' fees, "as of 14 Dec") · Atlas balance (the active key, live) ·
//                  OpenRouter (the active key: "$x left" / "$y used", live)
//   Subscriptions and services   one row per service (lib/costs/services.ts): Service · Plan · Price (+ a short fact) ·
//                  What it's for · Now (a live reading, "—", or the amber "Could not read") · a quiet Billing link
//   Keys the app uses   one row per server secret (lib/costs/appKeys.ts): the name (mono) · the service (+ where it is
//                  set) · what it does · Set (green) / Missing (amber) in this deployment — presence only; and one line
//                  pointing to the account's own provider keys in API keys (#keys)
// The overview is GET /api/account/costs-overview, read once on open. useCostsSection() holds the reads; CostsSectionView is
// pure on them (scripts/costs-overview-golden.mts renders it). Styles: costs-section.css (loaded by the route's page).

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { GroupLabel, SectionBody, SectionHead } from "@/components/settings/SectionHead";
import { useCostLedger } from "@/components/costs/costLedger";
import { costsView, usd, type CostRow } from "@/components/costs/costsModel";
import { asOfText, COSTS_SECTION_COPY as C, readOverview, type CostsOverview, type Now } from "@/lib/costs/overview";
import { fmtUsd } from "@/lib/pricing";

/** The month's spend as the Costs page's Month shows it: its ledger, its rule (costsView's total), its words ("December so
 *  far"); "$0" when nothing was spent (the Costs page hides its stat then) */
export function monthSpendOf(ledger: readonly CostRow[], now: number): { usd: number; text: string; label: string } {
  const v = costsView(ledger, "month", now, null);
  return { usd: v.total, text: usd(v.total) ?? "$0", label: v.label };
}

type SectionState = {
  overview: CostsOverview | null;
  /** the overview's read failed (its words) */
  error: string | null;
  /** null while the ledger is read */
  spend: { usd: number; text: string; label: string } | null;
};

function useCostsSection(): SectionState {
  const [overview, setOverview] = useState<CostsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/api/account/costs-overview", { cache: "no-store" })
      .then(async (res) => {
        const body: unknown = await res.json().catch(() => null);
        if (!on) return;
        const o = res.ok ? readOverview(body) : null;
        if (o) setOverview(o);
        else setError(String((body as { error?: unknown } | null)?.error ?? `The costs could not be read (${res.status}).`));
      })
      .catch(() => on && setError("The costs could not be read — try again."));
    return () => {
      on = false;
    };
  }, []);
  const ledger = useCostLedger();
  const [now] = useState(() => Date.now());
  const spend = useMemo(() => (ledger ? monthSpendOf(ledger, now) : null), [ledger, now]);
  return { overview, error, spend };
}

export function CostsSection() {
  return <CostsSectionView {...useCostsSection()} />;
}

const svg = (d: ReactNode, size = 14) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const OUT = svg(<path d="M14 5h5v5M19 5l-8 8M18 14v5H5V6h5" />, 13);

/** a reading's figure (the tiles' value, the table's Now cell): ok → its text; none → "—" (its why in the tooltip); failed →
 *  the amber tag + its words */
function NowCell({ now, tile = false }: { now: Now; tile?: boolean }) {
  if (now.state === "ok") {
    return (
      <span className="cx-now" data-costs-now="ok">
        <span className={tile ? "cx-val se-num" : "se-num"}>{now.text}</span>
        {!tile && now.sub ? <span className="se-sub">{now.sub}</span> : null}
      </span>
    );
  }
  if (now.state === "failed") {
    return (
      <span className="cx-now se-fail" data-costs-now="failed" title={now.error}>
        {tile ? <span className="cx-val se-mute">—</span> : null}
        <span className="se-tag amber">{C.couldNotRead}</span>
        {!tile ? <span className="se-mute">{now.error}</span> : null}
      </span>
    );
  }
  return (
    <span className={tile ? "cx-val se-mute" : "se-mute"} data-costs-now="none" title={now.why || undefined}>
      —
    </span>
  );
}

function Tile({ id, label, value, sub }: { id: string; label: string; value: ReactNode; sub: ReactNode }) {
  return (
    <div className="sx-panel cx-tile" data-costs-tile={id}>
      <span className="cx-tlabel">{label}</span>
      {value}
      <span className="cx-tsub">{sub}</span>
    </div>
  );
}

/** a live tile's sub-line: the reading's sub (the key) + "live"; a failed or empty reading: its words / why */
function liveSub(now: Now | undefined): ReactNode {
  if (!now) return C.loading;
  if (now.state === "ok") return now.sub ? `${now.sub} · ${C.live}` : C.live;
  if (now.state === "failed") return now.error;
  return now.why || "—";
}

export function CostsSectionView({ overview, error, spend }: SectionState) {
  const atlas = overview?.services.find((s) => s.id === "atlas")?.now;
  const openrouter = overview?.services.find((s) => s.id === "openrouter")?.now;
  const missing = overview ? overview.keys.filter((k) => !k.set).length : 0;
  const asOf = overview ? asOfText(overview.month.asOf) : "";
  return (
    <section className="se-sec cx" aria-label={C.title} data-settings-costs>
      <SectionHead title={C.title}>
        <Link href="/credits" className="se-btn" data-costs-open-full>
          {C.openFull}
        </Link>
      </SectionHead>
      <SectionBody>
        {/* 1 · this month */}
        <section className="se-group" data-costs-month>
          <GroupLabel title={C.thisMonth} />
          <div className="cx-tiles">
            <Tile
              id="spent"
              label={C.spent}
              value={<span className={`cx-val se-num${spend ? "" : " se-mute"}`}>{spend ? spend.text : "—"}</span>}
              sub={spend ? spend.label : C.loading}
            />
            <Tile
              id="subscriptions"
              label={C.subscriptions}
              value={
                <span className={`cx-val se-num${overview ? "" : " se-mute"}`}>
                  {overview ? `${overview.month.approx ? "≈ " : ""}${fmtUsd(overview.month.subscriptionsUsd)}` : "—"}
                </span>
              }
              sub={overview ? `${overview.month.subscriptionCount} plans · ${asOf}` : C.loading}
            />
            <Tile id="atlas" label={C.atlas} value={atlas ? <NowCell now={atlas} tile /> : <span className="cx-val se-mute">—</span>} sub={liveSub(atlas)} />
            <Tile id="openrouter" label={C.openrouter} value={openrouter ? <NowCell now={openrouter} tile /> : <span className="cx-val se-mute">—</span>} sub={liveSub(openrouter)} />
          </div>
        </section>

        {error && (
          <p className="se-bad" role="alert" data-costs-error>
            {error}
          </p>
        )}
        {!overview && !error && <p className="sx-note">{C.loading}</p>}

        {overview && (
          <>
            {/* 2 · the services */}
            <section className="se-group" data-costs-services>
              <GroupLabel title={C.services} count={overview.services.length}>
                <span className="cx-meta">{`Plans and prices ${asOf} · Now is ${C.live}`}</span>
              </GroupLabel>
              <div className="sx-panel cx-table" role="table" aria-label={C.services}>
                <div className="cx-tr cx-svc cx-th" role="row">
                  <span role="columnheader">{C.cols.service}</span>
                  <span role="columnheader">{C.cols.plan}</span>
                  <span role="columnheader">{C.cols.price}</span>
                  <span role="columnheader">{C.cols.for}</span>
                  <span role="columnheader">{C.cols.now}</span>
                  <span />
                </div>
                {overview.services.map((s) => (
                  <div key={s.id} className="cx-tr cx-svc" role="row" data-costs-service={s.id}>
                    <span className="c-sname" role="cell">
                      <b>{s.name}</b>
                    </span>
                    <span className="c-plan" role="cell">
                      {s.plan ?? <span className="se-mute">—</span>}
                    </span>
                    <span className="c-price" role="cell">
                      <span className={s.price === "—" ? "se-mute" : "se-num"}>{s.price}</span>
                      {s.note ? <span className="se-sub">{s.note}</span> : null}
                    </span>
                    <span className="c-for se-mute" role="cell">
                      {s.purpose}
                    </span>
                    {/* the phone leaves an empty reading out (no "—" line under every name) */}
                    <span className={`c-now${s.now.state === "none" ? " is-none" : ""}`} role="cell">
                      <NowCell now={s.now} />
                    </span>
                    <span className="c-bill" role="cell">
                      {s.billingUrl ? (
                        <a className="se-btn sm" href={s.billingUrl} target="_blank" rel="noopener noreferrer" aria-label={`${s.name} billing (opens a new tab)`} data-costs-billing={s.id}>
                          <span>{C.billing}</span>
                          {OUT}
                        </a>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* 3 · the keys */}
            <section className="se-group" data-costs-keys>
              <GroupLabel title={C.keys} count={overview.keys.length}>
                {missing > 0 ? <span className="cx-meta">{`${missing} missing`}</span> : null}
              </GroupLabel>
              <p className="sx-note" data-costs-keys-elsewhere>
                {C.keysElsewhere}{" "}
                <Link href="/settings#keys" scroll={false} prefetch={false} className="cx-link" data-costs-keys-link>
                  {C.keysLink}
                </Link>
                .
              </p>
              <div className="sx-panel cx-table" role="table" aria-label={C.keys}>
                <div className="cx-tr cx-key cx-th" role="row">
                  <span role="columnheader">{C.cols.name}</span>
                  <span role="columnheader">{C.cols.service}</span>
                  <span role="columnheader">{C.cols.what}</span>
                  <span role="columnheader">{C.cols.status}</span>
                </div>
                {overview.keys.map((k) => (
                  <div key={k.name} className="cx-tr cx-key" role="row" data-costs-key={k.name} data-costs-key-set={k.set ? "true" : "false"}>
                    <span className="c-kname se-mono" role="cell" title={k.name}>
                      {k.name}
                    </span>
                    <span className="c-ksvc" role="cell">
                      <span>{k.service}</span>
                      <span className="se-sub">{k.where}</span>
                    </span>
                    <span className="c-kwhat se-mute" role="cell">
                      {k.purpose}
                    </span>
                    <span className="c-kset" role="cell">
                      <span className={`se-tag ${k.set ? "green" : "amber"}`}>{k.set ? C.set : C.missing}</span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </SectionBody>
    </section>
  );
}
