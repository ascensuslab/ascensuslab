"use client";

// History · Generations: 4-across 3:4 day-grouped grid + the Selected rail.
// Every generation is its own tile (batches get their own scope); Reuse jumps
// to the studio with exact inputs (?reuse=). Shift-range selection (drop 12
// §6 semantics, same hook as Studio/Library) feeds a zip download of the
// full-quality originals.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import GridTile from "@/components/ui/GridTile";
import MediaLightbox from "@/components/ui/MediaLightbox";
import { Selbar } from "@/components/ui/unified";
import { toast } from "@/components/ui/feedback";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { parallel } from "@/lib/parallel";
import { Group } from "@/components/studio/Inspector";
import { BILLING_MODE, fmtUsd, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { isVideoRow, isWanRow, rowUsd } from "@/lib/useSpend";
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
  // sum what each row actually deducted (videos cost more; retuned units stay
  // frozen) — count×unit here contradicted Costs·Content for the same day
  const cr = done.reduce((s, r) => {
    const cc = Number((r.params as { creditCost?: unknown } | null)?.creditCost);
    // a Wan 3.0 row is BYOK (Atlas bills the user's key): its creditCost 0 is
    // real, never "unknown" — as in Costs·Content
    return s + (Number.isFinite(cc) && cc > 0 ? cc : isWanRow(r) ? 0 : unit);
  }, 0);
  return `${cr.toLocaleString()} cr`;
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
  // drop 12 §7: click/Enter opens THE lightbox; the rail stays the inspector
  const [lbId, setLbId] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const visible = (rows ?? []).filter(
    (r) => matchesGenFilter(r, filter) && matchesGenSearch(r, search),
  );
  const eligible = visible.filter((r) => r.status === "completed" && !!r.image_urls?.[0]);
  // select mode is not a button — it exists while anything is selected
  const { picked, pick, none, setPicked } = useRangeSelect(eligible.map((r) => r.id));
  const selectMode = picked.size > 0;
  const picks = eligible.filter((r) => picked.has(r.id));
  const pickedVideos = picks.filter((r) => isVideoRow(r)).length;

  // ⌘A picks everything visible; esc leaves select mode (lightbox owns keys
  // while open). No-deps re-subscribe, same as ImportsNext.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (lbId) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && eligible.length) {
        e.preventDefault();
        setPicked(new Set(eligible.map((r) => r.id)));
      } else if (e.key === "Escape" && picked.size) {
        none();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Client-side zip of the picked originals — same CORS-dodging fetch as
  // Studio/Library, bounded at 4 concurrent for big selections.
  async function downloadSelected() {
    if (!picks.length || zipBusy) return;
    setZipBusy(true);
    try {
      const JSZip = (await import("jszip")).default; // zip code loads on demand
      const zip = new JSZip();
      let failures = 0;
      await parallel(picks, 4, async (r, idx) => {
        try {
          const raw = r.image_urls![0];
          // unique param forces an edge MISS so the copy carries CORS headers
          const u = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${idx}`;
          const res = await fetch(u, { cache: "reload", mode: "cors" });
          if (!res.ok) throw new Error(String(res.status));
          const ext = raw.match(/\.(png|jpe?g|webp|gif|mp4|webm|mov)(\?|$)/i)?.[1]
            ?? (isVideoRow(r) ? "mp4" : "png");
          const seed = r.params?.seed;
          zip.file(
            `${String(idx + 1).padStart(3, "0")}-${r.id.slice(0, 8)}${seed != null ? `-seed-${seed}` : ""}.${ext}`,
            await res.blob(),
          );
        } catch {
          failures++;
        }
      });
      if (Object.keys(zip.files).length === 0) throw new Error("nothing could be fetched");
      const blob = await zip.generateAsync({ type: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `history-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      const ok = picks.length - failures;
      toast({
        kind: "ok",
        title: "Zip ready",
        detail: `${ok} file${ok === 1 ? "" : "s"}${failures ? ` · ${failures} failed` : ""}`,
      });
    } catch (e) {
      toast({ title: "Download failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipBusy(false);
    }
  }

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
          <div className="rs-hgrid">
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
                  thumbWidth={400}
                  renderMedia={url && video ? () => <LazyVideo src={url} /> : undefined}
                  onOpen={() => {
                    if (selectMode) {
                      if (pickable) pick(r.id, false);
                      return;
                    }
                    onSelect(r);
                    if (pickable) setLbId(r.id);
                  }}
                  onPick={pickable ? (shift) => pick(r.id, shift) : undefined}
                  pickVisible={selectMode}
                  title={r.prompt ?? undefined}
                />
              );
            })}
          </div>
        </div>
      ))}
      {selectMode && (
        <div style={{ position: "sticky", bottom: 0, zIndex: 4 }}>
          <Selbar
            count={picks.length}
            breakdown={`${picks.length - pickedVideos} image${picks.length - pickedVideos === 1 ? "" : "s"} · ${pickedVideos} video${pickedVideos === 1 ? "" : "s"}`}
            onDone={none}
          >
            <Button variant="ghost" size="sm" disabled={!picks.length || zipBusy} onClick={downloadSelected}>
              {zipBusy ? "Zipping…" : "Download (zip)"}
            </Button>
          </Selbar>
        </div>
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
      />
      {hasMore && (
        <Button variant="ghost" className="rs-loadmore" disabled={loadingMore} onClick={onLoadMore}>
          {loadingMore ? "loading…" : "load 100 more"}
        </Button>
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
              <video src={url} muted loop playsInline controls preload="metadata" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(url, 400)} onError={thumbFallback} alt="" />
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
