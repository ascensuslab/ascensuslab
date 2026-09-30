"use client";

// Done by (2026-09-30, Adam's UI): the Model chip is the page's primary control — "All models" unset (its
// list's first row too), the model's name when set; with a model the list is that model's (TrendingPage).
// Trending · the filter chips (2026-09-30, PLAN.md §1): Country · Network · Tag · Model · Added by, each
// a Popover list from /api/trending/meta ("Any …" first). Unset = the chip's name; set = the value as
// the chip's text, filled like an on pill, with a ✕ that clears it. The lists come once per visit;
// when they fail the popover says so with Retry (the URL's filters keep working meanwhile). The trigger
// stops its mousedown — the Popover closes on an outside mousedown, and the trigger is outside it
// (StudioHeader's character filter does the same).

import { useState } from "react";
import { Popover, PopoverItem } from "@/components/ui/Popover";
import { networkLabel } from "@/lib/trending/format";
import type { TrendingMeta } from "@/lib/trending/types";
import type { TrendingFilters } from "@/components/trending/useTrending";

type Key = "country" | "network" | "tag" | "model" | "added_by";
type Option = { value: string; name: string };

const LABEL: Record<Key, string> = { country: "Country", network: "Network", tag: "Tag", model: "All models", added_by: "Added by" };
const ANY: Record<Key, string> = {
  country: "Any country",
  network: "Any network",
  tag: "Any tag",
  model: "All models",
  added_by: "Anyone",
};

function optionsOf(meta: TrendingMeta, k: Key): Option[] {
  switch (k) {
    case "country":
      return meta.countries.map((c) => ({ value: c, name: c }));
    case "network":
      return meta.networks.map((n) => ({ value: n, name: networkLabel(n) }));
    case "tag":
      return meta.tags.map((t) => ({ value: t.slug, name: `#${t.name}` }));
    case "model":
      return meta.models.map((m) => ({ value: m.id, name: m.name }));
    case "added_by":
      return meta.added_by.map((a) => ({ value: a.id, name: a.name }));
  }
}

function Chip({
  k,
  value,
  meta,
  metaError,
  onRetry,
  onPick,
}: {
  k: Key;
  value: string | undefined;
  meta: TrendingMeta | null;
  metaError: string | null;
  onRetry: () => void;
  onPick: (v: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const options = meta ? optionsOf(meta, k) : [];
  // the value's name (a slug / id the lists name), else the value itself
  const display = value ? (options.find((o) => o.value === value)?.name ?? (k === "tag" ? `#${value}` : value)) : null;
  const pick = (v: string | undefined) => {
    setOpen(false);
    onPick(v);
  };
  return (
    <span className="st-tr-fwrap" data-filter={k}>
      <span className={`st-tr-fchip${value ? " on" : ""}`}>
        <button
          type="button"
          className="lbl"
          aria-haspopup="listbox"
          aria-expanded={open}
          title={value ? `${k === "model" ? "Model" : LABEL[k]}: ${display} · change` : k === "model" ? "Pick a model: its assignments, split by what it has done" : `Filter by ${LABEL[k].toLowerCase()}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => {
            if (!open && metaError) onRetry();
            setOpen((o) => !o);
          }}
        >
          {display ?? LABEL[k]}
        </button>
        {value && (
          <button type="button" className="x" aria-label={`Clear ${LABEL[k].toLowerCase()}`} title="clear" onClick={() => pick(undefined)}>
            ✕
          </button>
        )}
      </span>
      <Popover open={open} onClose={() => setOpen(false)} style={{ minWidth: 190, maxHeight: 320, overflowY: "auto" }}>
        <PopoverItem on={!value} name={ANY[k]} onClick={() => pick(undefined)} />
        {options.map((o) => (
          <PopoverItem key={o.value} on={o.value === value} name={o.name} onClick={() => pick(o.value)} />
        ))}
        {!meta && (
          <div className="st-tr-popnote">
            {metaError ? (
              <>
                The lists didn’t load ({metaError}).{" "}
                <button type="button" className="st-link" onClick={onRetry}>
                  Retry
                </button>
              </>
            ) : (
              "Loading…"
            )}
          </div>
        )}
      </Popover>
    </span>
  );
}

export function TrendingFilterChips({
  filters,
  meta,
  metaError,
  onRetryMeta,
  onChange,
}: {
  filters: TrendingFilters;
  meta: TrendingMeta | null;
  metaError: string | null;
  onRetryMeta: () => void;
  onChange: (patch: Partial<TrendingFilters>) => void;
}) {
  const keys: Key[] = ["country", "network", "tag", "model", "added_by"];
  return (
    <span className="st-tr-chips" role="group" aria-label="Filters">
      {keys.map((k) => (
        <Chip
          key={k}
          k={k}
          value={filters[k]}
          meta={meta}
          metaError={metaError}
          onRetry={onRetryMeta}
          onPick={(v) => onChange({ [k]: v } as Partial<TrendingFilters>)}
        />
      ))}
    </span>
  );
}
