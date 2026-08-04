"use client";

// History · Generations: 8-across 3:4 day-grouped grid + the Selected rail.
// Every generation is its own tile (batches get their own scope); Reuse jumps
// to the studio with exact inputs (?reuse=), Pin shares the pinboard API.

import { useRouter } from "next/navigation";
import { Group } from "@/components/studio/Inspector";
import { pinResult } from "@/components/bulk/pinResult";
import { BILLING_MODE, fmtUsd, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { isVideoRow, rowUsd } from "@/lib/useSpend";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import {
  dayLabel,
  groupByDay,
  type GenRow,
} from "@/components/history/useHistoryData";

export type GenFilter = "all" | "images" | "video" | "failed";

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
          <div className="rs-hgrid">
            {g.rows.map((r) => {
              const url = r.image_urls?.[0];
              const video = isVideoRow(r);
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`rs-hc ${selId === r.id ? "sel" : ""}`}
                  onClick={() => onSelect(r)}
                >
                  {url ? (
                    video ? (
                      <video
                        src={url}
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload="metadata"
                        onMouseEnter={(e) => {
                          e.currentTarget.muted = false;
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.muted = true;
                        }}
                      />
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
                </button>
              );
            })}
          </div>
        </div>
      ))}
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
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
          <button
            type="button"
            className="rs-btn"
            disabled={!url}
            onClick={() => url && pinResult(url, row.id)}
          >
            Pin
          </button>
          <button
            type="button"
            className="rs-btn"
            disabled={!url}
            title="download the full-quality original"
            onClick={() => url && downloadUrl(url)}
          >
            Download
          </button>
        </div>
      </div>
    </>
  );
}
