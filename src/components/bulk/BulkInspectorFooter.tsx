"use client";

// Footer: whole-batch cost pre-flight + Run (⌘⏎). Once a batch is live it
// becomes the mini aggregate + monitor link + cancel; when it settles,
// "Start new batch" resets the grid. Clips mode (Wan 3.0): "Queue n clips"
// with the Atlas estimate (BYOK) + the Gemini line, and the blockers in the
// contract's order — first reason shown, hover lists them all.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useBulk } from "@/components/bulk/useBulkStaging";
import BillingCostBox from "@/components/costs/BillingCostBox";
import { BILLING_MODE, WAN_USD_PER_SECOND, fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import Button, { BlockWhy } from "@/components/ui/Button";
import { BulkCarouselFooter } from "@/components/bulk/BulkCarouselTab";
import { Banner, toast } from "@/components/ui/feedback";
import { Hint } from "@/components/ui/fields";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

/** Clips mode's footer: cost (Atlas on the user's key + Gemini on the app) and Queue. */
function ClipsFooter() {
  const s = useBulk();
  const w = s.wan;
  const n = s.videos.length;
  const res = w.form.settings.resolution;
  const label =
    s.phase === "uploading"
      ? `Uploading ${s.uploadedCount}/${s.videos.filter((v) => v.file).length}…`
      : s.phase === "creating"
        ? "Creating batch…"
        : `Queue ${n} clip${n === 1 ? "" : "s"}`;
  const first = w.blockers[0];
  return (
    <div className="rs-foot">
      {w.form.analyze && s.captionReady === false && (
        <div style={{ marginBottom: 9 }}>
          <Banner>OPENROUTER_API_KEY isn&apos;t configured on the server — Gemini can&apos;t analyze the clips.</Banner>
        </div>
      )}
      <BillingCostBox
        what={`${n} clip${n === 1 ? "" : "s"} · ${res} · wan3`}
        count={n}
        video
        totalCredits={0}
        credits={s.credits}
        // the box already says "on your Atlas key" on the left; the right says the rate
        byok={{ usd: w.cost.atlasUsd, note: `${fmtUsd(WAN_USD_PER_SECOND[res])} per second · app adds $0` }}
      />
      {w.form.analyze && (
        <div className="rs-bwgem rs-mono">
          + ≈ {fmtUsdFlat(w.cost.analysisUsd)} Gemini analysis (app)
        </div>
      )}
      {s.error && <Hint bad>{s.error}</Hint>}
      <Button
        block
        disabled={!s.ready}
        onClick={() => {
          if (s.ready) void s.runClips();
        }}
      >
        {label}
      </Button>
      {first && (
        <BlockWhy>
          {w.blockers.length > 1 ? (
            // the first reason, plus how many more — hover lists them all, in order
            <span title={w.blockers.join("\n")}>
              {first} · +{w.blockers.length - 1} more
            </span>
          ) : (
            first
          )}
        </BlockWhy>
      )}
    </div>
  );
}

export default function BulkInspectorFooter({ engine }: { engine: BatchEngine | null }) {
  const s = useBulk();
  const router = useRouter();
  const live = engine != null && s.activeBatchId != null;

  // ⌘⏎ / ctrl⏎ queues from anywhere on the screen (matches the studio) — but
  // never from the Carousel tab, where it would silently queue a BATCH, and
  // never in clips mode: a Wan batch bills the user's Atlas key per clip, so
  // it only starts from its button
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        if (s.inspTab === "carousel" || s.srcMode === "clips") return;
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

  if (s.srcMode === "clips") return <ClipsFooter />;
  if (s.inspTab === "carousel") return <BulkCarouselFooter />;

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
          ? s.srcMode === "frames"
            ? "Add videos first"
            : "Add images first"
          : s.undecodable
            ? "Remove undecodable videos"
            : `Queue ${n} source${n === 1 ? "" : "s"}`;
  // the CTA keeps its verb — the blocker is a reason line, not a label (§1a)
  const blockWhy =
    s.phase !== "idle" || s.sourceCount === 0 || s.undecodable
      ? null
      : !s.selectedTemplateId
          ? "pick a template first (top bar)"
          : s.insufficient
            ? BILLING_MODE === "usd"
              ? "internal balance low — top up first"
              : `needs ${s.totalCost.toLocaleString()} cr — balance ${s.credits?.toLocaleString?.() ?? "…"}`
            : null;

  return (
    <div className="rs-foot">
      {s.captionReady === false && (
        <div style={{ marginBottom: 9 }}>
          <Banner>OPENROUTER_API_KEY isn&apos;t configured on the server — captioning can&apos;t run.</Banner>
        </div>
      )}
      <BillingCostBox
        what={what}
        count={n}
        video={false}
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
