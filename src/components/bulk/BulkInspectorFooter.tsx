"use client";

// Footer: whole-batch cost pre-flight + Run (⌘⏎). Once a batch is live it
// becomes the mini aggregate + monitor link + cancel; when it settles,
// "Start new batch" resets the grid.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useBulk } from "@/components/bulk/useBulkStaging";
import BillingCostBox from "@/components/costs/BillingCostBox";
import { BILLING_MODE } from "@/lib/pricing";
import Button, { BlockWhy } from "@/components/ui/Button";
import { BulkCarouselFooter } from "@/components/bulk/BulkCarouselTab";
import { Banner, toast } from "@/components/ui/feedback";
import { Hint } from "@/components/ui/fields";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

export default function BulkInspectorFooter({ engine }: { engine: BatchEngine | null }) {
  const s = useBulk();
  const router = useRouter();
  const live = engine != null && s.activeBatchId != null;

  // ⌘⏎ / ctrl⏎ queues from anywhere on the screen (matches the studio) — but
  // never from the Carousel tab, where it would silently queue a BATCH
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        if (s.inspTab === "carousel" && s.srcMode !== "pairs") return;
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
        <Button block onClick={() => router.push(`/bulk/${s.activeBatchId}`)}>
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

  // pairs mode has no carousel surface — its inspector is the video panel
  if (s.inspTab === "carousel" && s.srcMode !== "pairs") return <BulkCarouselFooter />;

  const pairsMode = s.srcMode === "pairs";
  const n = pairsMode ? s.sourceCount : s.sourceCount * s.repeats;
  const what = pairsMode
    ? `${n} video${n === 1 ? "" : "s"} · per-pair output · sky`
    : s.aspect === "source"
      ? `${n} image${n === 1 ? "" : "s"} · source ~${s.mp.toFixed(1)}MP · raw`
      : `${n} image${n === 1 ? "" : "s"} · ${s.fixedDims.width}×${s.fixedDims.height} · raw`;
  const label =
    s.phase === "uploading"
      ? pairsMode
        ? `Staging ${s.uploadedCount}…`
        : `Staging ${s.uploadedCount}/${s.sourceCount}…`
      : s.phase === "creating"
        ? "Creating batch…"
        : s.sourceCount === 0
          ? pairsMode
            ? "Add video + image pairs first"
            : s.srcMode === "frames"
              ? "Add videos first"
              : "Add images first"
          : !pairsMode && s.undecodable
            ? "Remove undecodable videos"
            : pairsMode
              ? `Queue ${n} video${n === 1 ? "" : "s"}`
              : `Queue ${n} source${n === 1 ? "" : "s"}`;
  // the CTA keeps its verb — the blocker is a reason line, not a label (§1a)
  const blockWhy =
    s.phase !== "idle" || s.sourceCount === 0 || (!pairsMode && s.undecodable)
      ? null
      : pairsMode && s.incompletePairs > 0
        ? `${s.incompletePairs} pair${s.incompletePairs === 1 ? "" : "s"} incomplete — each needs a video and an image`
        : !pairsMode && !s.selectedTemplateId
          ? "pick a template first (top bar)"
          : s.insufficient
            ? BILLING_MODE === "usd"
              ? "internal balance low — top up first"
              : `needs ${s.totalCost.toLocaleString()} cr — balance ${s.credits?.toLocaleString?.() ?? "…"}`
            : null;

  return (
    <div className="rs-foot">
      {s.grokReady === false && !pairsMode && (
        <div style={{ marginBottom: 9 }}>
          <Banner>GROK_API isn&apos;t configured on the server — captioning can&apos;t run.</Banner>
        </div>
      )}
      <BillingCostBox
        what={what}
        count={n}
        video={pairsMode}
        totalCredits={s.totalCost}
        credits={s.credits}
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
      {blockWhy && <BlockWhy>{blockWhy}</BlockWhy>}
    </div>
  );
}
