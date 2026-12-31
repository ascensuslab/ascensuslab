"use client";

// The Playground's runs /playground/runs (2026-11-29, Bartolic: "no easier way to see all generations" in the
// Playground): every Playground run of the user's across all models, newest first (usePlaygroundHistory — chat models
// left out). The title row: "Playground › Your runs", how many, the kind filter (All · Pictures · Videos). The grid:
// each run as a tile in its own shape (its output; the blurred first input while it works; grey + "Failed"), the model's
// name on it. A tap opens the run's model page with that run selected and its inputs in the form (/playground?run=<run
// id> → /playground/<model>?run=<run id>). "Show more" reads the next 60. Phone: a pushed strip (back to the Playground ·
// Your runs · how many); the page's own title row hides.

import Link from "next/link";
import { useMemo, useState } from "react";
import VideoStill from "@/components/ui/VideoStill";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import { useIsPhone } from "@/lib/useIsPhone";
import { useBackState } from "@/lib/ui/useBackState";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { PG_COPY } from "@/components/playground/modelPageView";
import { usePlaygroundHistory, type PlaygroundRun } from "@/components/playground/usePlaygroundHistory";

type KindFilter = "all" | "image" | "video";
const KINDS: { key: KindFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "image", label: "Pictures" },
  { key: "video", label: "Videos" },
];
const COPY = {
  title: "Your runs",
  parent: "Playground",
  count: (n: number) => `${n} ${n === 1 ? "run" : "runs"}`,
  more: "Show more",
  loading: "Loading…",
  empty: "No Playground runs yet",
  emptyKind: "None of this kind",
  openModels: "Open Models",
};

/** "2m" · "5h" · "3d" · "26 Nov" */
function ago(ms: number, now: number): string {
  const s = Math.max(0, (now - ms) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86_400) return `${Math.round(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.round(s / 86_400)}d`;
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function RunTile({ r, now }: { r: PlaygroundRun; now: number }) {
  const t = r.t;
  return (
    <Link href={`/playground?run=${encodeURIComponent(r.runId)}`} className={`pg-rtile ${t.state}`} style={{ aspectRatio: t.ar.toFixed(4) }} title={`${r.name} · ${PG_COPY.open(t.id)}`} data-run={r.runId}>
      {t.state === "done" && t.url && t.kind === "video" ? (
        <VideoStill src={t.url} hoverPlay={false} thumbWidth={400} className="pg-rm" />
      ) : t.state === "done" && t.url && t.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pg-rm" src={thumbUrl(t.url, 400)} alt="" loading="lazy" draggable={false} onError={thumbFallback} />
      ) : t.preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pg-rm" src={thumbUrl(t.preview, 400)} alt="" loading="lazy" draggable={false} onError={thumbFallback} />
      ) : null}
      {t.state === "running" && <span className="pg-rword">{PG_COPY.generating}</span>}
      {t.state === "failed" && <span className="pg-rword">{PG_COPY.failed}</span>}
      <span className="pg-rtag">
        {r.name} · {ago(t.startedAt, now)}
      </span>
    </Link>
  );
}

export default function RunsPage() {
  const phone = useIsPhone();
  const { runs, error, older, more } = usePlaygroundHistory();
  // BK1: Back from a run finds the same kind
  const [kind, setKind] = useBackState<KindFilter>("playground-runs", "all");
  const [now] = useState(() => Date.now());
  const shown = useMemo(() => (runs ?? []).filter((r) => kind === "all" || r.t.kind === kind), [runs, kind]);
  const meta = runs === null ? "" : COPY.count(shown.length) + (older === "more" ? "+" : "");
  const pushed = useMemo(() => ({ title: COPY.title, back: "/playground", meta: meta || undefined, tab: true }), [meta]);
  usePushedStrip(phone ? pushed : null);

  const filter = (
    <div className="hl-seg pg-rkinds" role="group" aria-label="Kind">
      {KINDS.map((k) => (
        <button key={k.key} type="button" className={kind === k.key ? "on" : undefined} aria-pressed={kind === k.key} onClick={() => setKind(k.key)}>
          {k.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className={`pg-runsp${phone ? " phone" : ""}`}>
      {!phone && (
        <div className="pg-title">
          <span className="t">
            <Link href="/playground" className="par">
              {COPY.parent}
            </Link>
            <span className="sep"> › </span>
            {COPY.title}
          </span>
          <span className="meta">{meta}</span>
          <span className="sp" />
          {filter}
        </div>
      )}
      {phone && <div className="pg-rbar">{filter}</div>}
      {error && <div className="pg-note">{error}</div>}
      {runs !== null && !shown.length && older !== "more" ? (
        <div className="pg-empty">
          <b>{runs.length ? COPY.emptyKind : COPY.empty}</b>
          <Link href="/playground" className="pg-qbtn">
            {COPY.openModels}
          </Link>
        </div>
      ) : (
        <div className="pg-rgrid">
          {shown.map((r) => (
            <RunTile key={r.runId} r={r} now={now} />
          ))}
        </div>
      )}
      {(older === "more" || (older === "loading" && runs !== null)) && (
        <div className="pg-rmore">
          <button type="button" className="pg-qbtn" disabled={older === "loading"} onClick={more}>
            {older === "loading" ? COPY.loading : COPY.more}
          </button>
        </div>
      )}
    </div>
  );
}
