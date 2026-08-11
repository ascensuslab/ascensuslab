"use client";

// History · Carousels: the permanent record of every set — day-grouped rows
// in the same anatomy as the Carousels page (strip · name/ratio · $ · when)
// + a Selected rail. Fetches the same /api/carousels feed the Carousels page
// uses on every scope activation, and runs the settle sweep while anything is
// still generating — so bulk-fired sets finish here too, unopened.
// $ figures are what Atlas billed the USER'S key (BYOK) — never app spend.

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Group } from "@/components/studio/Inspector";
import { relTime } from "@/components/bulk/bulkDerive";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { BILLING_MODE, estCarouselUsd, fmtUsdFlat } from "@/lib/pricing";
import { doneSlides, RATIOS, type CarouselRow } from "@/lib/carousels";
import { dayLabel, groupByDay } from "@/components/history/useHistoryData";
import { useSettleSweep } from "@/components/carousel/useSettleSweep";

export function useCarouselHistory(active: boolean): CarouselRow[] | null {
  const [rows, setRows] = useState<CarouselRow[] | null>(null);
  const load = useCallback(() => {
    void fetch("/api/carousels", { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => setRows((b.carousels ?? []) as CarouselRow[]))
      .catch(() => setRows((r) => r ?? []));
  }, []);
  useEffect(() => {
    if (active) queueMicrotask(load);
  }, [active, load]);
  const anyInFlight = (rows ?? []).some((c) => c.slides.some((s) => s.status === "generating"));
  useSettleSweep(active && anyInFlight, load);
  return rows;
}

function costLabel(c: CarouselRow): string {
  const done = doneSlides(c.slides);
  if (BILLING_MODE === "credits") {
    const cr = c.slides.reduce((n, s) => n + (s.status === "done" ? s.credit_cost : 0), 0);
    return `${cr} cr`;
  }
  return fmtUsdFlat(estCarouselUsd(done.length));
}

export function CarList({
  rows,
  search,
  selId,
  onSelect,
  onClearSearch,
}: {
  rows: CarouselRow[] | null;
  search: string;
  selId: string | null;
  onSelect: (c: CarouselRow) => void;
  onClearSearch: () => void;
}) {
  const router = useRouter();
  if (rows === null) {
    return (
      <div className="rs-hempty">
        <div className="t">Loading…</div>
      </div>
    );
  }
  const visible = search
    ? rows.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))
    : rows;
  if (visible.length === 0) {
    return (
      <div className="rs-hempty">
        <div className="t">
          {rows.length === 0
            ? "No carousels yet — one photo in, four slides out, made on the Carousels screen."
            : `No matches for “${search}”.`}
        </div>
        <div className="d">every set lands here</div>
        {search && (
          <button type="button" className="rs-btn ghost sm" onClick={onClearSearch}>
            clear search
          </button>
        )}
      </div>
    );
  }
  const groups = groupByDay(visible, (c) => c.created_at);
  return (
    <>
      {groups.map((g) => (
        <div key={g.key}>
          <div className="rs-dayh">
            <h4>{dayLabel(g.key)}</h4>
            <span className="n">
              {g.rows.length} carousel{g.rows.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="rs-clist">
            {g.rows.map((c) => {
              const done = doneSlides(c.slides);
              return (
                <div
                  key={c.id}
                  className={`rs-crow ${selId === c.id ? "on" : ""}`}
                  onClick={() => onSelect(c)}
                  onDoubleClick={() => router.push(`/carousels/${c.id}`)}
                >
                  <span className="cvs">
                    {[0, 1, 2, 3].map((i) => done[i]
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <span key={i}><img src={thumbUrl(done[i].image_url as string, 64)} alt="" onError={thumbFallback} loading="lazy" /></span>
                      : <span key={i} className="gap" />)}
                  </span>
                  <span className="m">
                    <span className="nm">{c.name}</span>
                    <span className="sub rs-mono">
                      <span className="rt">{c.ratio}</span>
                      <span>{done.length === 4 ? "4 slides" : `${done.length} of 4 slides`}</span>
                    </span>
                  </span>
                  <span className="cost rs-mono">{costLabel(c)}</span>
                  <span className="when rs-mono">{relTime(c.created_at)}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

export function CarRail({ row }: { row: CarouselRow | null }) {
  const router = useRouter();
  if (!row) {
    return (
      <div className="rs-insp-body">
        <Group title="Selected">
          <div className="rs-hint">
            Click a carousel to see its facts. Double-click opens the set.
          </div>
        </Group>
      </div>
    );
  }
  const done = doneSlides(row.slides);
  return (
    <>
      <div className="rs-insp-body">
        <Group title="The set">
          <div className={`rs-slides mini ${RATIOS[row.ratio].cls}`}>
            {[0, 1, 2, 3].map((i) => (
              <div className="rs-slot" key={i}>
                <div className="rs-sl mini">
                  <span className="rs-ord mini rs-mono">{i + 1}</span>
                  {done[i]?.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbUrl(done[i].image_url as string, 200)} alt="" onError={thumbFallback} />
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="rs-stats3" style={{ marginTop: 11 }}>
            <div><div className="k">Slides</div><div className="v rs-mono">{done.length}</div></div>
            <div><div className="k">Shape</div><div className="v rs-mono">{row.ratio}</div></div>
            <div><div className="k">Cost</div><div className="v rs-mono">{costLabel(row)}</div></div>
          </div>
        </Group>
        <Group title="Source">
          <div className="rs-srcrow">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span className="rs-cover c22"><img src={thumbUrl(row.source_url, 64)} alt="" onError={thumbFallback} /></span>
            <span className="nm">{row.name}</span>
          </div>
          <div className="rs-hint">
            Open the set to retry, re-roll, reorder or export its slides.
          </div>
        </Group>
      </div>
      <div className="rs-insp-foot">
        <Button block onClick={() => router.push(`/carousels/${row.id}`)}>
          Open carousel
        </Button>
      </div>
    </>
  );
}
