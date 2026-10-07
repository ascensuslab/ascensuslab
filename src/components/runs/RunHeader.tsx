"use client";

// The run view's header (slice U3, 2026-10-07 — CHANGES.md "Run view › Header"): the workflow's name · "Elena · 12
// clips" (the character + the item count) · "run 7af6 · running · started 21:13" · "Runs ▾" (the latest runs; was
// BatchesPopover) · while the run is live, one line in --text-3 "runs on the server · you can leave" · SpendChip.
// TabNote is gone: the server runs everything. Phone (2d): "‹ Runs", the name 22/700, then "Elena · 12 clips · run
// 7af6 · running" in one line.

import Link from "next/link";
import SpendChip from "@/components/costs/SpendChip";
import { RunsPopover } from "@/components/runs/RunsList";
import { stateParts, type RunModel } from "@/components/runs/runModel";

export default function RunHeader({ m, who, live, phone }: { m: RunModel; who: string; live: boolean; phone: boolean }) {
  const p = stateParts(m);
  if (phone) {
    return (
      <div className="st-rv-phead">
        <Link href="/runs" className="back">
          ‹ Runs
        </Link>
        <span className="ttl">{m.name}</span>
        <span className="sub">
          {who} · run <span className="num">{p.id}</span> · {p.state}
        </span>
      </div>
    );
  }
  return (
    <div className="st-head st-rv-head">
      <span className="st-title">{m.name}</span>
      <span className="who">{who}</span>
      <span className="st-sub">
        run <span className="num">{p.id}</span> · {p.state} · started <span className="num">{p.at}</span>
      </span>
      <RunsPopover currentId={m.id} />
      <span className="st-spacer" />
      {live && <span className="leave">runs on the server · you can leave</span>}
      <SpendChip />
    </div>
  );
}
