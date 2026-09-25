"use client";

// History (Addendum 07 + carousels): one screen, four scopes — Generations |
// Batches | Describes | Carousels. All stay mounted (display:none) so Realtime
// subscriptions survive scope flips, like the legacy HistoryTabs. Day-grouped
// everywhere; costs follow the billing mode ($ real/estimated, or credits) —
// carousel $ is what Atlas billed the user's own key (BYOK), never app spend.

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import { Chip } from "@/components/ui/chips";
import { Seg } from "@/components/ui/fields";
import { ToastHost } from "@/components/ui/feedback";
import { Group } from "@/components/studio/Inspector";
import { useCredits } from "@/lib/useCredits";
import { useDevMode } from "@/lib/useDevMode";
import { sendPromptToStudio } from "@/lib/handoff";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { rowUsd } from "@/lib/useSpend";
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
import { doneSlides, type CarouselRow } from "@/lib/carousels";

type Scope = "generations" | "batches" | "describes" | "carousels";

const SEARCH_PLACEHOLDER: Record<Scope, string> = {
  generations: "Search prompt, seed or trigger",
  batches: "Search batches",
  describes: "Search description text",
  carousels: "Search carousel names",
};

export default function HistoryNext() {
  const router = useRouter();
  const params = useSearchParams();
  const initial = params.get("scope");
  // Dev mode (2026-09-25c): Carousels are an image feature — without dev mode
  // there is no Carousels scope (?scope=carousels opens Generations).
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
  const [genFilter, setGenFilter] = useState<GenFilter>("all");

  // The filter/search chips drive the QUERY (see useGenHistory) — filtering
  // only the loaded page made "Video" look empty behind a big image batch.
  const gens = useGenHistory(genFilter, search.generations);
  const descs = useDescHistory(search.describes);
  const batches = useBatchHistory(scope === "batches");
  const cars = useCarouselHistory(scope === "carousels");

  const [selGen, setSelGen] = useState<GenRow | null>(null);
  const [selDesc, setSelDesc] = useState<DescRow | null>(null);
  const [selCar, setSelCar] = useState<CarouselRow | null>(null);

  function lifetime(): string {
    if (scope === "generations") {
      if (gens.total == null) return "…";
      const loaded = (gens.rows ?? []).filter((r) => r.status === "completed");
      const base = `${gens.total.toLocaleString()} generations`;
      if (BILLING_MODE !== "usd" || loaded.length === 0) return base;
      const avg = loaded.reduce((s, r) => s + rowUsd(r), 0) / loaded.length;
      return `${base} · ~${fmtUsd(avg * gens.total)}`;
    }
    if (scope === "batches") {
      if (batches == null) return "…";
      return `${batches.length}${batches.length >= 100 ? "+" : ""} batches`;
    }
    if (scope === "carousels") {
      if (cars == null) return "…";
      const slides = cars.reduce((n, c) => n + doneSlides(c.slides).length, 0);
      return `${cars.length} carousel${cars.length === 1 ? "" : "s"} · ${slides} slides`;
    }
    if (descs.total == null) return "…";
    return `${descs.total.toLocaleString()} describes · free`;
  }

  function useAsPrompt(text: string) {
    sendPromptToStudio(text);
    router.push("/");
  }

  const hidden = (s: Scope): React.CSSProperties | undefined =>
    scope === s ? undefined : { display: "none" };

  return (
    <>
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">History</span>
          <span className="rs-spacer" />
          <SpendChip />
        </div>
        <div className="rs-scope">
          <Seg
            options={scopes.map((v) => ({
              value: v,
              label: v[0].toUpperCase() + v.slice(1),
            }))}
            value={scope}
            onChange={setScope}
          />
          <input
            className="rs-input"
            placeholder={SEARCH_PLACEHOLDER[scope]}
            value={search[scope]}
            onChange={(e) => setSearch((p) => ({ ...p, [scope]: e.target.value }))}
          />
          {scope === "generations" && (
            <Seg
              options={(["all", "images", "video", "failed"] as GenFilter[]).map((f) => ({
                value: f,
                label: f[0].toUpperCase() + f.slice(1),
              }))}
              value={genFilter}
              onChange={setGenFilter}
            />
          )}
          <span className="rs-spacer" />
          <span className="life">{lifetime()}</span>
        </div>
        <div className="rs-hlist" style={hidden("generations")}>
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
          />
        </div>
        <div className="rs-hlist" style={hidden("batches")}>
          <BatchList rows={batches} unit={unit} search={search.batches} />
        </div>
        {images && (
          <div className="rs-hlist" style={hidden("carousels")}>
            <CarList
              rows={cars}
              search={search.carousels}
              selId={selCar?.id ?? null}
              onSelect={setSelCar}
              onClearSearch={() => setSearch((p) => ({ ...p, carousels: "" }))}
            />
          </div>
        )}
        <div className="rs-hlist" style={hidden("describes")}>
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
      </main>
      <aside className="rs-inspector">
        <div className="rs-captitle"><span className="rs-cap">Selected</span></div>
        {scope === "generations" && <GenRail row={selGen} unit={unit} />}
        {scope === "batches" && (
          <div className="rs-insp-body">
            <Group title="Batches">
              <div className="rs-hint">
                Click a row to open its monitor. Reuse loads that batch&apos;s
                inputs and sources into Bulk staging.
              </div>
            </Group>
          </div>
        )}
        {scope === "describes" && <DescRail row={selDesc} />}
        {images && scope === "carousels" && <CarRail row={selCar} />}
      </aside>
      <ToastHost />
    </>
  );
}
