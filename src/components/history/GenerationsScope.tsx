"use client";

// History · Generations: 8-across 3:4 day-grouped grid + the Selected rail.
// Every generation is its own tile (batches get their own scope); Reuse jumps
// to the studio with exact inputs (?reuse=).

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Group } from "@/components/studio/Inspector";
import ModelPicker, { type PickerPayload } from "@/components/models/ModelPicker";
import { BILLING_MODE, fmtUsd, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { isVideoRow, rowUsd } from "@/lib/useSpend";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import LazyVideo from "@/components/ui/LazyVideo";
import {
  dayLabel,
  groupByDay,
  type GenFilter,
  type GenRow,
} from "@/components/history/useHistoryData";

// Defined alongside the query that uses it; re-exported here because this is
// where consumers have always imported it from.
export type { GenFilter };

export function matchesGenFilter(r: GenRow, f: GenFilter): boolean {
  if (f === "failed") return r.status === "failed";
  if (f === "video") return isVideoRow(r);
  if (f === "images") return !isVideoRow(r) && r.status !== "failed";
  return true;
}

export function matchesGenSearch(r: GenRow, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  if (r.prompt?.toLowerCase().includes(needle)) return true;
  if (r.params?.seed != null && String(r.params.seed).includes(needle)) return true;
  return false;
}

function dayCost(rows: GenRow[], unit: number): string {
  const done = rows.filter((r) => r.status === "completed");
  if (BILLING_MODE === "usd") return fmtUsd(done.reduce((s, r) => s + rowUsd(r), 0));
  return `${(done.length * unit).toLocaleString()} cr`;
}

function tileTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function GenGrid({
  rows,
  hasMore,
  loadingMore,
  onLoadMore,
  filter,
  search,
  unit,
  selId,
  onSelect,
}: {
  rows: GenRow[] | null;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  filter: GenFilter;
  search: string;
  unit: number;
  selId: string | null;
  onSelect: (r: GenRow) => void;
}) {
  // add-to-model (drop 9): hover + on a tile opens THE picker, same as Library
  const [mpick, setMpick] = useState<{ payload: PickerPayload; style: React.CSSProperties } | null>(
    null,
  );
  // shift-click multi-select (Daniel's ask): pick several generations, then
  // bundle them into a model from the sticky selection bar. Pure-updater +
  // range-outside-the-updater, the drop-8 pattern.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const lastPickRef = useRef<string | null>(null);
  const pickMode = picked.size > 0;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === "Escape") {
        setPicked(new Set());
        lastPickRef.current = null;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (rows === null) {
    return (
      <div className="rs-hempty">
        <div className="t">Loading…</div>
      </div>
    );
  }
  const visible = rows.filter(
    (r) => matchesGenFilter(r, filter) && matchesGenSearch(r, search),
  );
  if (visible.length === 0) {
    return (
      <div className="rs-hempty">
        <div className="t">
          {rows.length === 0
            ? "No generations yet — head to the studio and make one."
            : "Nothing matches the current filter."}
        </div>
        <div className="d">every generation lands here, live</div>
      </div>
    );
  }
  const groups = groupByDay(visible, (r) => r.created_at);
  const eligible = visible.filter((r) => r.status === "completed" && r.image_urls?.[0]);
  const pickTile = (r: GenRow, shift: boolean) => {
    const last = lastPickRef.current;
    lastPickRef.current = r.id;
    if (shift && last) {
      const a = eligible.findIndex((x) => x.id === last);
      const b = eligible.findIndex((x) => x.id === r.id);
      if (a !== -1 && b !== -1) {
        const range = eligible.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id);
        setPicked((prev) => {
          const next = new Set(prev);
          for (const id of range) next.add(id);
          return next;
        });
        return;
      }
    }
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(r.id)) next.delete(r.id);
      else next.add(r.id);
      return next;
    });
  };
  const clearPicked = () => {
    setPicked(new Set());
    lastPickRef.current = null;
  };
  return (
    <>
      {groups.map((g) => (
        <div key={g.key}>
          <div className="rs-dayh">
            <h4>{dayLabel(g.key)}</h4>
            <span className="n">
              {g.rows.length} generation{g.rows.length === 1 ? "" : "s"} ·{" "}
              {dayCost(g.rows, unit)}
            </span>
          </div>
          <div className="rs-hgrid rs-pickable">
            {g.rows.map((r) => {
              const url = r.image_urls?.[0];
              const video = isVideoRow(r);
              const pickable = r.status === "completed" && !!url;
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`rs-hc ${selId === r.id ? "sel" : ""} ${picked.has(r.id) ? "on" : ""}`}
                  onClick={(e) => {
                    if (pickMode || e.shiftKey || e.metaKey || e.ctrlKey) {
                      if (pickable) pickTile(r, e.shiftKey);
                    } else onSelect(r);
                  }}
                >
                  {url ? (
                    video ? (
                      <LazyVideo src={url} />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" loading="lazy" />
                    )
                  ) : r.status === "failed" ? (
                    <span className="badstate">failed</span>
                  ) : (
                    <span
                      className="rs-mono"
                      style={{
                        position: "absolute",
                        inset: 0,
                        display: "grid",
                        placeItems: "center",
                        fontSize: 10,
                        color: "var(--rs-text-faint)",
                      }}
                    >
                      …
                    </span>
                  )}
                  <span className="ov">
                    <span className="d">
                      {r.id.slice(0, 4)} · {tileTime(r.created_at)}
                    </span>
                  </span>
                  {pickable && (
                    <span
                      className="pick"
                      onClick={(e) => {
                        e.stopPropagation();
                        pickTile(r, e.shiftKey);
                      }}
                    >
                      {picked.has(r.id) && (
                        <svg viewBox="0 0 12 12" width={9} height={9} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M2.3 6.2l2.4 2.4 5-5.2" />
                        </svg>
                      )}
                    </span>
                  )}
                  {r.status === "completed" && url && !pickMode && (
                    <span
                      className="rs-addb"
                      title="Add to model — M in the lightbox"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        setMpick({
                          payload: {
                            header: "Add this generation to",
                            generations: [{ generationId: r.id, mediaIdx: 0 }],
                            foot: "The generation keeps its History row, prompt and seed. Adding only bundles it.",
                          },
                          style: {
                            position: "fixed",
                            left: Math.min(rect.left, window.innerWidth - 320),
                            top: Math.min(rect.bottom + 6, window.innerHeight - 440),
                            zIndex: 40,
                          },
                        });
                      }}
                    >
                      +
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {mpick && (
        <ModelPicker
          payload={mpick.payload}
          style={mpick.style}
          onClose={() => setMpick(null)}
          onAdded={() => clearPicked()}
        />
      )}
      {hasMore && (
        <button
          type="button"
          className="rs-btn rs-loadmore"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? "Loading…" : "Load 100 more"}
        </button>
      )}
      {pickMode && (
        <div className="rs-lib-selbar" style={{ position: "sticky", bottom: 0, zIndex: 5 }}>
          <span className="c">{picked.size} selected</span>
          <span className="k">generations</span>
          <span className="sp" />
          <span className="rs-tip">adding is a reference — History keeps every row</span>
          <Button
            variant="ghost"
            style={{ whiteSpace: "nowrap", borderColor: "var(--rs-text-faint)", background: "var(--rs-surface-sunk)" }}
            onClick={(e) => {
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setMpick({
                payload: {
                  header: `Add ${picked.size === 1 ? "1 generation" : `${picked.size} generations`} to`,
                  generations: [...picked].map((id) => ({ generationId: id, mediaIdx: 0 })),
                  foot: "The generations keep their History rows, prompts and seeds. Adding only bundles them.",
                },
                style: {
                  position: "fixed",
                  right: Math.max(12, window.innerWidth - rect.right),
                  bottom: window.innerHeight - rect.top + 8,
                  zIndex: 40,
                },
              });
            }}
          >
            Add to model ▸
          </Button>
          <Button variant="ghost" hint="esc" onClick={clearPicked}>
            Done
          </Button>
        </div>
      )}
    </>
  );
}

export function GenRail({ row, unit }: { row: GenRow | null; unit: number }) {
  const router = useRouter();
  if (!row) {
    return (
      <div className="rs-insp-body">
        <Group title="Selected">
          <div className="rs-hint">
            Click a generation to see its exact inputs — and reuse them (same
            seed → same image).
          </div>
        </Group>
      </div>
    );
  }
  const url = row.image_urls?.[0];
  const video = url ? isVideoRow(row) : false;
  const p = row.params;
  const sec = rowGpuSeconds(p);
  const timeCost =
    BILLING_MODE === "usd"
      ? sec != null
        ? `${sec.toFixed(1)}s · ${fmtUsd(gpuUsd(sec))}`
        : `~${fmtUsd(rowUsd(row))}`
      : `${unit} cr`;
  const kv: [string, string][] = [];
  if (p?.width && p?.height) kv.push(["size", `${p.width} × ${p.height}`]);
  if (row.model) kv.push(["model", row.model]);
  if (row.mode) kv.push(["mode", row.mode]);
  if (p?.sampler || row.sampler_backend)
    kv.push([
      "sampler",
      [p?.sampler, p?.scheduler].filter(Boolean).join(" · ") || row.sampler_backend || "—",
    ]);
  if (p?.steps != null || p?.cfg != null)
    kv.push(["steps / cfg", `${p?.steps ?? "—"} · ${p?.cfg ?? "—"}`]);
  if (p?.denoise != null) kv.push(["denoise", String(p.denoise)]);
  if (p?.seed != null) kv.push(["seed", String(p.seed)]);
  kv.push(["time / cost", row.status === "completed" ? timeCost : row.status]);
  kv.push(["when", new Date(row.created_at).toLocaleString()]);

  return (
    <>
      <div className="rs-insp-body">
        <div className="rs-selstage">
          {url &&
            (video ? (
              <video src={url} autoPlay muted loop playsInline controls preload="metadata" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(url, 800)} onError={thumbFallback} alt="" />
            ))}
        </div>
        <Group title="Prompt">
          <div style={{ fontSize: "12.5px", lineHeight: 1.45 }}>
            {row.prompt || <em>(no prompt)</em>}
          </div>
        </Group>
        <Group title="Inputs" tag="exact">
          <table className="rs-kv">
            <tbody>
              {kv.map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {row.status === "failed" && row.error && (
            <div className="rs-hint bad">{row.error}</div>
          )}
        </Group>
      </div>
      <div className="rs-insp-foot">
        <button
          type="button"
          className="rs-btn rs-btn-block"
          style={{
            background: "var(--rs-solid)",
            color: "var(--rs-on-solid)",
            border: "none",
            fontWeight: 600,
            marginBottom: 8,
          }}
          onClick={() => router.push(`/?reuse=${row.id}`)}
          title="load this generation's exact inputs into the studio"
        >
          Reuse exact inputs
        </button>
        <button
          type="button"
          className="rs-btn rs-btn-block"
          disabled={!url}
          title="download the full-quality original"
          onClick={() => url && downloadUrl(url)}
        >
          Download
        </button>
      </div>
    </>
  );
}
