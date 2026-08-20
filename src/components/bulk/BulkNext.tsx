"use client";

// Bulk (Addendum 04): staging + running, one uniform grid. Composition only —
// state lives in useBulkStaging (BulkCtx); once Run creates a batch, BulkLive
// mounts the engine (module core — the loop survives navigation) and the same
// regions render live states.

import { useState } from "react";
import { useBulkStagingStore, BulkCtx, useBulk } from "@/components/bulk/useBulkStaging";
import { useBatchEngine } from "@/components/bulk/useBatchEngine";
import { ToastHost } from "@/components/ui/feedback";
import BulkTopBar from "@/components/bulk/BulkTopBar";
import SourcesHeader from "@/components/bulk/SourcesHeader";
import SourcesGrid from "@/components/bulk/SourcesGrid";
import VideoSourceList from "@/components/bulk/VideoSourceList";
import PairList from "@/components/bulk/PairList";
import IngestTray from "@/components/bulk/IngestTray";
import BatchDrawer from "@/components/bulk/BatchDrawer";
import BulkInspector from "@/components/bulk/BulkInspector";
import BulkInspectorFooter from "@/components/bulk/BulkInspectorFooter";
import BulkLightbox from "@/components/bulk/BulkLightbox";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

function Regions({ engine }: { engine: BatchEngine | null }) {
  const s = useBulk();
  const [lbId, setLbId] = useState<string | null>(null);
  return (
    <>
      <main className="rs-main">
        <BulkTopBar />
        <SourcesHeader engine={engine} />
        {s.srcMode === "frames" && !s.activeBatchId ? (
          <VideoSourceList />
        ) : s.srcMode === "pairs" && !s.activeBatchId ? (
          <PairList />
        ) : (
          <SourcesGrid engine={engine} onOpenPreview={engine ? setLbId : undefined} />
        )}
        <BatchDrawer />
        <IngestTray />
      </main>
      <aside className="rs-inspector">
        <BulkInspector />
        <BulkInspectorFooter engine={engine} />
      </aside>
      {engine && (
        <BulkLightbox
          groups={engine.groups}
          openId={lbId}
          onOpen={setLbId}
          video={engine.batch?.params?.kind === "video"}
          previewByUrl={s.previewByUrl}
          batchLabel={
            engine.batch
              ? `batch ${engine.batch.name || engine.batch.params?.templateName || ""}`.trim()
              : undefined
          }
        />
      )}
      <ToastHost />
    </>
  );
}

// Hook rules: the engine hook mounts only while a batch is live, so it lives
// in its own component instead of a conditional call.
function BulkLive({ batchId }: { batchId: string }) {
  const engine = useBatchEngine(batchId);
  return <Regions engine={engine} />;
}

export default function BulkNext() {
  const store = useBulkStagingStore();
  return (
    <BulkCtx.Provider value={store}>
      {store.activeBatchId ? <BulkLive batchId={store.activeBatchId} /> : <Regions engine={null} />}
    </BulkCtx.Provider>
  );
}
