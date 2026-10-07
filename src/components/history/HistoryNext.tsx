"use client";

// History (Stone redesign 2026-09 "Screen: History"): header "History · every video you made"
// + the spend chip; pills Videos · Batches + a search pill; day-grouped bodies and the
// floating side panel. The Videos scope is the old "generations" scope: it opens on video rows,
// and the All · Images · Video · Failed filter pills reach the rest — old image rows stay
// readable (lightbox, side panel, download) since the image pipeline was removed (2026-09-26),
// with no Reuse. (Dev mode used to hide those pills and a Carousels scope; both are gone.)
// Every scope stays mounted (display:none) so Realtime subscriptions survive scope flips.
// ?scope=generations still works. The Describes scope went with the Describe page (Daniel's
// decision, 2026-10-06); its old ?scope= link opens Videos like any unknown scope.
// Sent (2026-10-06, round 4 "History (small)" — Daniel: "a 'what got sent' tag so we can track good generations
// always"): the pills read All · Images · Video · Sent · Failed; the side panel marks a done row (a carousel: its done
// slides) sent through POST /api/history/sent, the tiles' chips following at once (useGenHistory's setSent).

import SidePanel from "@/components/ui/SidePanel";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import { useCredits } from "@/lib/useCredits";
import { useGenHistory, type GenRow } from "@/components/history/useHistoryData";
import {
  GenGrid,
  GenRail,
  type GenFilter,
} from "@/components/history/GenerationsScope";
import { BatchList, useBatchHistory, useRunHistory } from "@/components/history/BatchesScope";
import { carouselKeyOf } from "@/components/carousel/carouselJobs";
import { useIsPhone } from "@/lib/useIsPhone";

type Scope = "generations" | "batches";

// "Batches" reads "Runs" since the workflows round (2026-10-07, design/handoff-workflows-2026-10-07 CHANGES.md "History ›
// Batches → Runs"): the scope lists the workflow runs and the old batches in one list (?scope=batches still opens it)
const SCOPE_LABEL: Record<Scope, string> = {
  generations: "Videos",
  batches: "Runs",
};

const SEARCH_PLACEHOLDER: Record<Scope, string> = {
  generations: "Search by character, clip or seed",
  batches: "Search runs",
};

/** the filter seg, in the designer's order (exported for scripts/history-ui-golden.mts) */
export const FILTERS: { value: GenFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "images", label: "Images" },
  { value: "video", label: "Video" },
  { value: "sent", label: "Sent" },
  { value: "failed", label: "Failed" },
];

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export default function HistoryNext() {
  const params = useSearchParams();
  const initial = params.get("scope");
  // ?scope=carousels (the removed Carousels scope) opens Videos like any unknown scope
  const [scope, setScope] = useState<Scope>(initial === "batches" ? initial : "generations");
  const scopes: Scope[] = ["generations", "batches"];
  const { cost: unit } = useCredits();

  const [search, setSearch] = useState<Record<Scope, string>>({
    generations: "",
    batches: "",
  });
  // Opens on video rows (the product is video-first, as it looked without dev mode); the pills
  // reach the old image rows.
  const [genFilter, setGenFilter] = useState<GenFilter>("video");

  // The filter/search drive the QUERY (see useGenHistory) — filtering only the loaded page made
  // "Video" look empty behind a big image batch.
  const gens = useGenHistory(genFilter, search.generations);
  const batches = useBatchHistory(scope === "batches");
  const runHistory = useRunHistory(scope === "batches");

  const [selGenState, setSelGen] = useState<GenRow | null>(null);
  const [lbId, setLbId] = useState<string | null>(null);
  // the panel shows the live row (Realtime updates a generating row in place)
  const selGen = selGenState ? ((gens.rows ?? []).find((r) => r.id === selGenState.id) ?? selGenState) : null;
  // a carousel's panel marks the whole carousel sent: its slide rows (one entry in the grid)
  const selKey = selGen ? carouselKeyOf(selGen) : null;
  const selGroup = selKey ? (gens.rows ?? []).filter((r) => carouselKeyOf(r) === selKey) : undefined;

  // phone (2026-09-27, design M6): the side panel is a bottom sheet while something is selected;
  // "Images" leaves the filter seg (the image pipeline is gone — desktop keeps it until Daniel says)
  const phone = useIsPhone();
  const filters = phone ? FILTERS.filter((f) => f.value !== "images") : FILTERS;

  const hidden = (s: Scope): React.CSSProperties | undefined =>
    scope === s ? undefined : { display: "none" };

  return (
    <>
      <div className="st-head">
        <span className="st-title">History</span>
        <span className="st-sub">every video you made</span>
        <span className="st-spacer" />
        <SpendChip />
      </div>
      <div className="st-hbar">
        {scopes.map((s) => (
          <button
            key={s}
            type="button"
            className={`st-pill ${scope === s ? "on" : ""}`}
            aria-pressed={scope === s}
            onClick={() => setScope(s)}
          >
            {SCOPE_LABEL[s]}
          </button>
        ))}
        {scope === "generations" && (
          <span className="st-seg st-hfilter" role="group" aria-label="Filter">
            {filters.map((f) => (
              <button
                key={f.value}
                type="button"
                className={genFilter === f.value ? "on" : ""}
                aria-pressed={genFilter === f.value}
                onClick={() => setGenFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </span>
        )}
        <span className="st-spacer" />
        <label className="st-hsearch">
          <SearchIcon />
          <input
            type="search"
            placeholder={SEARCH_PLACEHOLDER[scope]}
            value={search[scope]}
            onChange={(e) => setSearch((p) => ({ ...p, [scope]: e.target.value }))}
          />
        </label>
      </div>
      <div className="st-hbody" style={hidden("generations")}>
        <GenGrid
          onClearSearch={() => setSearch((p) => ({ ...p, generations: "" }))}
          rows={gens.rows}
          hasMore={gens.hasMore}
          loadingMore={gens.loadingMore}
          onLoadMore={gens.loadMore}
          filter={genFilter}
          search={search.generations}
          unit={unit}
          selId={selGen?.id ?? null}
          onSelect={setSelGen}
          lbId={lbId}
          setLbId={setLbId}
        />
      </div>
      <div className="st-hbody" style={hidden("batches")}>
        <BatchList rows={batches} runs={runHistory.runs} thumbs={runHistory.thumbs} unit={unit} search={search.batches} />
      </div>
      {scope === "generations" && (
        <SidePanel className="st-hside" phone={{ open: !!selGen && !lbId, onClose: () => setSelGen(null) }}>
          <GenRail row={selGen} group={selGroup} onOpen={setLbId} onSent={gens.setSent} />
        </SidePanel>
      )}
      {scope === "batches" && (
        <SidePanel className="st-hside" phone="hide">
          <div className="st-hsel-none">
            <b>Runs</b>
            <span>
              Click a run to open it. Reuse opens its inputs in the Run sheet. An old batch opens its
              monitor; Reuse loads its clips and inputs into Bulk.
            </span>
          </div>
        </SidePanel>
      )}
    </>
  );
}
