"use client";

// History (Addendum 07): one screen, three scopes — Generations | Batches |
// Describes. All three stay mounted (display:none) so Realtime subscriptions
// survive scope flips, like the legacy HistoryTabs. Day-grouped everywhere;
// costs follow the billing mode ($ real/estimated, or credits).

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import RailShell from "@/components/rail/RailShell";
import SpendChip from "@/components/costs/SpendChip";
import Tabs from "@/components/ui/Tabs";
import { Chip } from "@/components/ui/chips";
import { ToastHost } from "@/components/ui/feedback";
import { Group } from "@/components/studio/Inspector";
import { useCredits } from "@/lib/useCredits";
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

type Scope = "generations" | "batches" | "describes";

const SEARCH_PLACEHOLDER: Record<Scope, string> = {
  generations: "Search prompt, seed or trigger",
  batches: "Search batches",
  describes: "Search description text",
};

export default function HistoryNext() {
  const router = useRouter();
  const params = useSearchParams();
  const initial = params.get("scope");
  const [scope, setScope] = useState<Scope>(
    initial === "batches" || initial === "describes" ? initial : "generations",
  );
  const { cost: unit } = useCredits();

  const [search, setSearch] = useState<Record<Scope, string>>({
    generations: "",
    batches: "",
    describes: "",
  });
  const [genFilter, setGenFilter] = useState<GenFilter>("all");

  // The filter/search chips drive the QUERY (see useGenHistory) — filtering
  // only the loaded page made "Video" look empty behind a big image batch.
  const gens = useGenHistory(genFilter, search.generations);
  const descs = useDescHistory(search.describes);
  const batches = useBatchHistory(scope === "batches");

  const [selGen, setSelGen] = useState<GenRow | null>(null);
  const [selDesc, setSelDesc] = useState<DescRow | null>(null);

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
    <div className="rs-app">
      <RailShell active="history" />
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">History</span>
          <span className="rs-spacer" />
          <SpendChip />
        </div>
        <div className="rs-scope">
          <span className="sw">
            {(["generations", "batches", "describes"] as Scope[]).map((s) => (
              <em
                key={s}
                className={scope === s ? "on" : ""}
                onClick={() => setScope(s)}
              >
                {s[0].toUpperCase() + s.slice(1)}
              </em>
            ))}
          </span>
          <input
            className="rs-input"
            placeholder={SEARCH_PLACEHOLDER[scope]}
            value={search[scope]}
            onChange={(e) => setSearch((p) => ({ ...p, [scope]: e.target.value }))}
          />
          {scope === "generations" &&
            (["images", "video", "failed"] as GenFilter[]).map((f) => (
              <Chip
                key={f}
                outline
                on={genFilter === f}
                onClick={() => setGenFilter((cur) => (cur === f ? "all" : f))}
              >
                {f[0].toUpperCase() + f.slice(1)}
              </Chip>
            ))}
          <span className="rs-spacer" />
          <span className="life">{lifetime()}</span>
        </div>
        <div className="rs-hlist" style={hidden("generations")}>
          <GenGrid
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
        <div className="rs-hlist" style={hidden("describes")}>
          <DescList
            rows={descs.rows}
            hasMore={descs.hasMore}
            loadingMore={descs.loadingMore}
            onLoadMore={descs.loadMore}
            search={search.describes}
            selId={selDesc?.id ?? null}
            onSelect={setSelDesc}
            onUseAsPrompt={useAsPrompt}
          />
        </div>
      </main>
      <aside className="rs-inspector">
        <Tabs
          tabs={[{ id: "selected", label: "Selected" }] as const}
          active="selected"
          onSelect={() => {}}
        />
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
      </aside>
      <ToastHost />
    </div>
  );
}
