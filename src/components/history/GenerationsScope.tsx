"use client";

// History · Generations: 8-across 3:4 day-grouped grid + the Selected rail.
// Every generation is its own tile (batches get their own scope); Reuse jumps
// to the studio with exact inputs (?reuse=).

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import GridTile from "@/components/ui/GridTile";
import MediaLightbox from "@/components/ui/MediaLightbox";
import { Selbar } from "@/components/ui/unified";
import { Group } from "@/components/studio/Inspector";
import ModelPicker, { type PickerPayload } from "@/components/models/ModelPicker";
import { BILLING_MODE, fmtUsd, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { isVideoRow, rowUsd } from "@/lib/useSpend";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { anchorStyle } from "@/lib/anchor";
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
  onClearSearch,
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
  onClearSearch?: () => void;
}) {
  const router = useRouter();
  // add-to-model (drop 9): hover + on a tile opens THE picker, same as Library
  const [mpick, setMpick] = useState<{ payload: PickerPayload; style: React.CSSProperties } | null>(
    null,
  );
  // drop 12 §7: click/Enter opens THE lightbox; the rail stays the inspector
  const [lbId, setLbId] = useState<string | null>(null);
  // selection is a property of grids (drop 12 §6): THE range hook + THE bar
  const visible = (rows ?? []).filter(
    (r) => matchesGenFilter(r, filter) && matchesGenSearch(r, search),
  );
  const eligible = visible.filter((r) => r.status === "completed" && !!r.image_urls?.[0]);
  const { picked, pick, none: clearPicked } = useRangeSelect(eligible.map((r) => r.id));
  const pickMode = picked.size > 0;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === "Escape") clearPicked();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearPicked]);
  if (rows === null) {
    return (
      <div className="rs-hempty">
        <div className="t">Loading…</div>
      </div>
    );
  }
  if (visible.length === 0) {
    // §5: a failed search is NOT first-run — say what didn't match, offer the exit
    return (
      <div className="rs-empty page">
        <div className="t">
          {rows.length === 0
            ? "No generations yet — head to the Studio and make one."
            : search
              ? `No matches for “${search}”.`
              : "Nothing matches the current filter."}
        </div>
        <div className="d">every generation lands here, live</div>
        {search && onClearSearch && (
          <button type="button" className="rs-btn ghost sm" onClick={onClearSearch}>
            clear search
          </button>
        )}
      </div>
    );
  }
  const groups = groupByDay(visible, (r) => r.created_at);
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
                <GridTile
                  key={r.id}
                  url={url ?? undefined}
                  current={selId === r.id}
                  selected={picked.has(r.id)}
                  skel={!url && r.status !== "failed"}
                  fail={r.status === "failed"
                    ? { word: "failed", reason: r.error ?? undefined, money: "REFUNDED" }
                    : null}
                  meta={`${r.id.slice(0, 4)} · ${tileTime(r.created_at)}`}
                  thumbWidth={200}
                  renderMedia={url && video ? () => <LazyVideo src={url} /> : undefined}
                  onOpen={() => {
                    if (pickMode && pickable) {
                      pick(r.id, false);
                    } else {
                      onSelect(r);
                      if (pickable) setLbId(r.id);
                    }
                  }}
                  onPick={pickable ? (shift) => pick(r.id, shift) : undefined}
                  pickVisible={pickMode}
                  onAdd={pickMode ? undefined : (rect) => {
                    setMpick({
                      payload: {
                        header: "Add this generation to",
                        generations: [{ generationId: r.id, mediaIdx: 0 }],
                        foot: "The generation keeps its History row, prompt and seed. Adding only bundles it.",
                      },
                      style: anchorStyle(rect, { width: 320, height: 440 }),
                    });
                  }}
                  title={r.prompt ?? undefined}
                />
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
      <MediaLightbox
        items={eligible.map((r) => ({
          id: r.id,
          url: r.image_urls?.[0],
          video: isVideoRow(r),
        }))}
        openId={lbId}
        onOpen={setLbId}
        topLeft={(it) => it.id.slice(0, 4)}
        topContext="history"
        onReuse={(it) => router.push(`/?reuse=${it.id}`)}
        onAddToModel={(it) => {
          setMpick({
            payload: {
              header: "Add this generation to",
              generations: [{ generationId: it.id, mediaIdx: 0 }],
              foot: "The generation keeps its History row, prompt and seed. Adding only bundles it.",
            },
            style: { position: "fixed", right: 12, bottom: 170, width: 296, zIndex: 60 },
          });
        }}
      />
      {hasMore && (
        <Button variant="ghost" className="rs-loadmore" disabled={loadingMore} onClick={onLoadMore}>
          {loadingMore ? "loading…" : "load 100 more"}
        </Button>
      )}
      {pickMode && (
        <Selbar
          count={picked.size}
          breakdown="generations"
          why="adding is a reference — History keeps every row"
          onDone={clearPicked}
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setMpick({
                payload: {
                  header: `Add ${picked.size === 1 ? "1 generation" : `${picked.size} generations`} to`,
                  generations: [...picked].map((id) => ({ generationId: id, mediaIdx: 0 })),
                  foot: "The generations keep their History rows, prompts and seeds. Adding only bundles them.",
                },
                style: anchorStyle(rect, { width: 320, height: 440, align: "right" }),
              });
            }}
          >
            Add to model ▸
          </Button>
        </Selbar>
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
              <img src={thumbUrl(url, 200)} onError={thumbFallback} alt="" />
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
      <div className="rs-foot">
        <Button
          block
          style={{ marginBottom: 8 }}
          onClick={() => router.push(`/?reuse=${row.id}`)}
          title="load this generation's exact inputs into the studio"
        >
          Reuse exact inputs
        </Button>
        <Button
          block
          variant="ghost"
          disabled={!url}
          title="download the full-quality original"
          onClick={() => url && downloadUrl(url)}
        >
          Download
        </Button>
      </div>
    </>
  );
}
