"use client";

// Footer: whole-batch cost pre-flight + Run (⌘⏎). Once a batch is live it
// becomes the mini aggregate + monitor link + cancel; when it settles,
// "Start new batch" resets the grid.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useBulk } from "@/components/bulk/useBulkStaging";
import CostBox from "@/components/ui/CostBox";
import Button from "@/components/ui/Button";
import { Banner, toast } from "@/components/ui/feedback";
import { Hint } from "@/components/ui/fields";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

export default function BulkInspectorFooter({ engine }: { engine: BatchEngine | null }) {
  const s = useBulk();
  const router = useRouter();
  const live = engine != null && s.activeBatchId != null;

  // ⌘⏎ / ctrl⏎ queues from anywhere on the screen (matches the studio)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        if (s.ready) s.run();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (live) {
    const { counts, batch } = engine;
    const settled = engine.settled || batch?.status === "cancelled" || batch?.status === "done";
    return (
      <div className="rs-foot">
        <div
          className="rs-mono"
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "var(--rs-t-meta)",
            color: "var(--rs-text-dim)",
            marginBottom: 9,
          }}
        >
          <span>
            <b style={{ color: "var(--rs-text)" }}>{counts.done}</b> of {counts.total} done
            {counts.failed > 0 ? ` · ${counts.failed} failed` : ""}
          </span>
          <span>{batch?.status}</span>
        </div>
        {engine.notice && <div style={{ marginBottom: 9 }}><Banner>{engine.notice}</Banner></div>}
        <Button block onClick={() => router.push(`/next/bulk/${s.activeBatchId}`)}>
          Open batch monitor →
        </Button>
        <div style={{ display: "flex", gap: 7, marginTop: 7 }}>
          {!settled && (
            <Button variant="ghost" size="sm" block onClick={engine.cancel}>
              Cancel batch
            </Button>
          )}
          {settled && (
            <Button variant="ghost" size="sm" block onClick={s.startNewBatch}>
              Start new batch
            </Button>
          )}
        </div>
      </div>
    );
  }

  const n = s.sourceCount * s.repeats;
  const what =
    s.aspect === "source"
      ? `${n} image${n === 1 ? "" : "s"} · source ~${s.mp.toFixed(1)}MP · raw`
      : `${n} image${n === 1 ? "" : "s"} · ${s.fixedDims.width}×${s.fixedDims.height} · raw`;
  const label =
    s.phase === "uploading"
      ? `Staging ${s.uploadedCount}/${s.sourceCount}…`
      : s.phase === "creating"
        ? "Creating batch…"
        : s.sourceCount === 0
          ? s.srcMode === "videos"
            ? "Add videos first"
            : "Add images first"
          : s.undecodable
            ? "Remove undecodable videos"
            : !s.selectedTemplateId
              ? "Pick a template"
              : s.insufficient
                ? `Needs ${s.totalCost.toLocaleString()} cr`
                : `Run batch · ${n}`;

  return (
    <div className="rs-foot">
      {s.grokReady === false && (
        <div style={{ marginBottom: 9 }}>
          <Banner>GROK_API isn&apos;t configured on the server — captioning can&apos;t run.</Banner>
        </div>
      )}
      <CostBox
        what={what}
        cost={
          s.insufficient
            ? `short ${(s.totalCost - s.balance).toLocaleString()} cr`
            : `${s.totalCost.toLocaleString()} cr`
        }
        balanceLeft={`balance ${s.credits?.toLocaleString() ?? "—"}`}
        balanceRight={
          s.credits != null && !s.insufficient
            ? `→ ${(s.balance - s.totalCost).toLocaleString()}`
            : ""
        }
        short={s.insufficient}
      />
      {s.error && <Hint bad>{s.error}</Hint>}
      <Button
        block
        hint="⌘⏎"
        disabled={!s.ready}
        onClick={() => {
          if (s.ready) s.run();
          else if (s.error) toast({ title: "Can't run", detail: s.error });
        }}
      >
        {label}
      </Button>
    </div>
  );
}
