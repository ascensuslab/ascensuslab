"use client";

// History (Stone redesign 2026-09 "Screen: History"): header "History · every video you made"
// + the spend chip; pills Videos · Batches · Describes (· Carousels with dev mode) + a search
// pill; day-grouped bodies and the floating side panel. The Videos scope is the old
// "generations" scope: without dev mode it lists video rows only; with dev mode it lists every
// row and the All · Images · Video · Failed filter comes back as pills. Every scope stays mounted
// (display:none) so Realtime subscriptions survive scope flips. ?scope=generations still works.

import SidePanel from "@/components/ui/SidePanel";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import { ToastHost } from "@/components/ui/feedback";
import { useCredits } from "@/lib/useCredits";
import { useDevMode } from "@/lib/useDevMode";
import { sendPromptToStudio } from "@/lib/handoff";
import {
  useDescHistory,
  useGenHistory,
  type DescRow,
  type GenRow,
} from "@/components/history/useHistoryData";
import {
  GenGrid,
  GenRail,
  type GenFilter,
} from "@/components/history/GenerationsScope";
import { BatchList, useBatchHistory } from "@/components/history/BatchesScope";
import { DescList, DescRail } from "@/components/history/DescribesScope";
import { CarList, CarRail, useCarouselHistory } from "@/components/history/CarouselsScope";
import type { CarouselRow } from "@/lib/carousels";

type Scope = "generations" | "batches" | "describes" | "carousels";

const SCOPE_LABEL: Record<Scope, string> = {
  generations: "Videos",
  batches: "Batches",
  describes: "Describes",
  carousels: "Carousels",
};

const SEARCH_PLACEHOLDER: Record<Scope, string> = {
  generations: "Search by character, clip or seed",
  batches: "Search batches",
  describes: "Search description text",
  carousels: "Search carousel names",
};

const FILTERS: { value: GenFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "images", label: "Images" },
  { value: "video", label: "Video" },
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
  const router = useRouter();
  const params = useSearchParams();
  const initial = params.get("scope");
  // Dev mode: Carousels are an image feature — without dev mode there is no Carousels scope
  // (?scope=carousels opens Videos), and the Videos scope lists video rows only.
  const { images } = useDevMode();
  const [scopeState, setScope] = useState<Scope>(
    initial === "batches" || initial === "describes" || (initial === "carousels" && images)
      ? initial
      : "generations",
  );
  const scope: Scope = !images && scopeState === "carousels" ? "generations" : scopeState;
  const scopes: Scope[] = images
    ? ["generations", "batches", "describes", "carousels"]
    : ["generations", "batches", "describes"];
  const { cost: unit } = useCredits();

  const [search, setSearch] = useState<Record<Scope, string>>({
    generations: "",
    batches: "",
    describes: "",
    carousels: "",
  });
  const [filterState, setGenFilter] = useState<GenFilter>("all");
  const genFilter: GenFilter = images ? filterState : "video";

  // The filter/search drive the QUERY (see useGenHistory) — filtering only the loaded page made
  // "Video" look empty behind a big image batch.
  const gens = useGenHistory(genFilter, search.generations);
  const descs = useDescHistory(search.describes);
  const batches = useBatchHistory(scope === "batches");
  const cars = useCarouselHistory(scope === "carousels");

  const [selGenState, setSelGen] = useState<GenRow | null>(null);
  const [selDesc, setSelDesc] = useState<DescRow | null>(null);
  const [selCar, setSelCar] = useState<CarouselRow | null>(null);
  const [lbId, setLbId] = useState<string | null>(null);
  // the panel shows the live row (Realtime updates a generating row in place)
  const selGen = selGenState ? ((gens.rows ?? []).find((r) => r.id === selGenState.id) ?? selGenState) : null;

  function useAsPrompt(text: string) {
    sendPromptToStudio(text);
    router.push("/");
  }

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
        {images && scope === "generations" && (
          <span className="st-seg st-hfilter" role="group" aria-label="Filter">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                className={filterState === f.value ? "on" : ""}
                aria-pressed={filterState === f.value}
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
        <BatchList rows={batches} unit={unit} search={search.batches} />
      </div>
      {images && (
        <div className="st-hbody" style={hidden("carousels")}>
          <CarList
            rows={cars}
            search={search.carousels}
            selId={selCar?.id ?? null}
            onSelect={setSelCar}
            onClearSearch={() => setSearch((p) => ({ ...p, carousels: "" }))}
          />
        </div>
      )}
      <div className="st-hbody" style={hidden("describes")}>
        <DescList
          rows={descs.rows}
          hasMore={descs.hasMore}
          loadingMore={descs.loadingMore}
          onLoadMore={descs.loadMore}
          search={search.describes}
          selId={selDesc?.id ?? null}
          onSelect={setSelDesc}
          onUseAsPrompt={images ? useAsPrompt : undefined}
        />
      </div>
      {scope === "generations" && (
        <SidePanel className="st-hside">
          <GenRail row={selGen} onOpen={setLbId} />
        </SidePanel>
      )}
      {scope === "batches" && (
        <SidePanel className="st-hside">
          <div className="st-hsel-none">
            <b>Batches</b>
            <span>
              Click a batch to open its monitor. Reuse loads the batch’s clips and inputs into
              Bulk.
            </span>
          </div>
        </SidePanel>
      )}
      {scope === "describes" && (
        <SidePanel className="st-hside">
          <DescRail row={selDesc} />
        </SidePanel>
      )}
      {images && scope === "carousels" && (
        <SidePanel bare>
          <div className="rs-captitle"><span className="rs-cap">Selected</span></div>
          <CarRail row={selCar} />
        </SidePanel>
      )}
      <ToastHost />
    </>
  );
}
