"use client";

// The model picker (2026-10-07, docs/MODELS.md §5 "As built — F"; CHANGES.md "Models › Picker", the look Models.dc.html):
// the search ("Search 413 models" — it searches every model), the kinds seg All · Video · Image · Audio · Tools, the
// rows grouped by kind (a tools model under Tools) — name · "Vendor · task" · the lowest price ("$0.0952 / s",
// "$0.028 / image", "$0.10 / 1K chars") · a HOT tag (HOT only — Fable, 2026-10-07); the curated set by default with "+ N more · search
// to find them", the "Show all 413" switch at the foot; "Nothing matches “q”". Desktop: the 300 px column (its list
// scrolls on its own). Phone (1c): the same inside a bottom sheet (`sheet` — 52 px rows, no tags, no switch: the
// prototype's sheet). Presentational: the lists come in (`all` null = not read yet), picks go out.

import { useEffect, useRef, type Ref } from "react";
import type { CatalogEntry } from "@/lib/models/types";
import {
  KINDS,
  moreLine,
  noMatchLine,
  pickerGroups,
  searchPlaceholder,
  type PickerKind,
} from "@/components/models/modelsView";

function SearchIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}

export default function ModelPicker({
  curated,
  all,
  picked,
  kind,
  onKind,
  q,
  onQ,
  showAll,
  onShowAll,
  onPick,
  sheet,
  searchRef,
}: {
  curated: readonly CatalogEntry[];
  all: readonly CatalogEntry[] | null;
  picked: string | null;
  kind: PickerKind;
  onKind: (k: PickerKind) => void;
  q: string;
  onQ: (q: string) => void;
  showAll: boolean;
  onShowAll: (on: boolean) => void;
  onPick: (id: string) => void;
  /** the phone's bottom sheet */
  sheet?: boolean;
  searchRef?: Ref<HTMLInputElement>;
}) {
  const view = pickerGroups({ curated, all, kind, q, showAll });
  // the picked row in view (a remembered pick far down the list, a Reuse) — once per pick, when its row is there
  const listRef = useRef<HTMLDivElement>(null);
  const shownFor = useRef<string | null>(null);
  const hasRows = curated.length > 0;
  useEffect(() => {
    if (!picked || shownFor.current === picked || !hasRows) return;
    const on = listRef.current?.querySelector<HTMLElement>(".md-row.on");
    if (!on) return;
    shownFor.current = picked;
    on.scrollIntoView({ block: "nearest" });
  }, [picked, hasRows]);
  return (
    <div className={`md-pick${sheet ? " sheet" : ""}`}>
      <label className="md-search">
        <SearchIcon size={sheet ? 14 : 13} />
        <input ref={searchRef} type="search" value={q} onChange={(e) => onQ(e.target.value)} placeholder={searchPlaceholder(view.total)} aria-label="Search models" />
      </label>
      <div className="md-kinds" role="group" aria-label="Kind">
        {KINDS.map((k) => (
          <button key={k.k} type="button" className={kind === k.k ? "on" : undefined} aria-pressed={kind === k.k} onClick={() => onKind(k.k)}>
            {k.label}
          </button>
        ))}
      </div>
      <div className="md-list" ref={listRef}>
        {view.groups.map((g) => (
          <div key={g.key} className="md-grp">
            <div className="md-grp-h">
              <b>{g.label}</b>
              <span className="num">{g.rows.length}</span>
            </div>
            {g.rows.map((r) => (
              <button key={r.id} type="button" className={`md-row${r.id === picked ? " on" : ""}`} aria-current={r.id === picked || undefined} onClick={() => onPick(r.id)}>
                <span className="t">
                  <span className="nm">{r.name}</span>
                  {r.sub && <span className="sub">{r.sub}</span>}
                </span>
                <span className="p">
                  <span className="pr num">{r.price}</span>
                  {!sheet && r.tag && <span className="tag">{r.tag}</span>}
                </span>
              </button>
            ))}
          </div>
        ))}
        {view.more > 0 && <span className="md-more">{moreLine(view.more)}</span>}
        {view.noMatch && <span className="md-none">{noMatchLine(q)}</span>}
      </div>
      {!sheet && (
        <button type="button" className="md-all" role="switch" aria-checked={showAll} onClick={() => onShowAll(!showAll)}>
          <span className={`st-toggle${showAll ? " on" : ""}`} aria-hidden />
          <span>
            Show all{view.total ? <span className="num"> {view.total.toLocaleString("en-US")}</span> : null}
          </span>
        </button>
      )}
    </div>
  );
}
