"use client";

// Bulk. Composition only — state lives in useBulkStaging (BulkCtx).
// Clips · Wan 3.0 (the product; redesign 2026-09 §5 R2): the Stone screen — header, the 8-up
// clip grid, the floating Bulk bar, a clip's own sheet, the props' label dialog. Queue creates
// the batch and navigates to its monitor (/bulk/{id}), where the engine runs it.
// Images / video frames (dev mode only, not redesigned): the old regions — top bar, sources,
// drawer, ingest tray — with the old inspector + footer inside <SidePanel>; once Run creates an
// image batch, BulkLive mounts the engine (module core — the loop survives navigation) and the
// same regions render live states. A live batch that is a Wan batch goes to its monitor.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SidePanel from "@/components/ui/SidePanel";
import { useBulkStagingStore, BulkCtx, useBulk, WAN_OVERRIDE0, MAX_WAN_CLIPS } from "@/components/bulk/useBulkStaging";
import { useBatchEngine } from "@/components/bulk/useBatchEngine";
import { ToastHost, toast } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import SpendChip from "@/components/costs/SpendChip";
import BulkTopBar, { ModeSeg } from "@/components/bulk/BulkTopBar";
import SourcesHeader from "@/components/bulk/SourcesHeader";
import SourcesGrid from "@/components/bulk/SourcesGrid";
import VideoSourceList from "@/components/bulk/VideoSourceList";
import IngestTray from "@/components/bulk/IngestTray";
import BatchDrawer from "@/components/bulk/BatchDrawer";
import BulkInspector from "@/components/bulk/BulkInspector";
import BulkInspectorFooter from "@/components/bulk/BulkInspectorFooter";
import BulkLightbox from "@/components/bulk/BulkLightbox";
import ClipGrid, { clipId, type ClickMods } from "@/components/bulk/ClipGrid";
import ClipSheet, { sheetPos } from "@/components/bulk/ClipSheet";
import BulkBar from "@/components/bulk/BulkBar";
import Peek, { type PeekProps } from "@/components/bar/Peek";
import { PropLabelDialog } from "@/components/bar/PropsGrid";
import { isVideoBatch, isWanBatch } from "@/lib/bulkKind";
import { useDevMode } from "@/lib/useDevMode";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { MAX_PROPS } from "@/lib/wan/compose";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

// ── Clips · Wan 3.0 ─────────────────────────────────────────────────────────

function ClipsScreen() {
  const s = useBulk();
  const w = s.wan;
  const router = useRouter();
  const { images } = useDevMode();
  const fileRef = useRef<HTMLInputElement>(null);
  // R8: the selected clips (click = that one, ⌘/ctrl toggles, shift = a range, ⌘A = all, esc =
  // none). The Bulk bar's Outfit / Background edit the selection; ONE selected clip also gets its
  // sheet (notes / extra / length) beside the tile last clicked.
  const ids = useMemo(() => s.videos.map((v) => v.id), [s.videos]);
  const sel = useRangeSelect(ids);
  const [sheetAt, setSheetAt] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const [peek, setPeek] = useState<PeekProps | null>(null);
  // files waiting for their label, each with its local preview (made here and handed on to the
  // prop row, so the dialog's thumbnail never depends on its own mount / unmount)
  const [propQueue, setPropQueue] = useState<{ file: File; preview: string }[]>([]);
  const [over, setOver] = useState(false);
  const busy = s.phase !== "idle";
  const n = s.videos.length;

  const queue = useCallback(async () => {
    if (!s.ready) return;
    const id = await s.runClips();
    if (id) router.push(`/bulk/${id}`);
  }, [s, router]);

  // ⌘⏎ / ctrl⏎ queues from anywhere on the screen (README "Keyboard") — only when nothing blocks
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (document.querySelector(".rs-modal-ov")) return; // a dialog is open
        e.preventDefault();
        void queue();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [queue]);

  const { none: selectNone, all: selectAll, pick: selectPick, picked } = sel;
  // closing the sheet (a click outside it, e.g. on the bar) only hides it — the selection stays
  // for the bar; esc / a click on the empty body clears the selection
  const closeSheet = useCallback(() => setSheetAt(null), []);
  // the selection in grid order (a removed clip leaves it)
  const selIdx = s.videos.map((v, i) => (picked.has(v.id) ? i : -1)).filter((i) => i >= 0);
  const selClips = selIdx.map((i) => s.videos[i]);
  const onTile = (id: string, el: HTMLElement, mods: ClickMods) => {
    const panel = el.closest(".st-panel");
    if (panel) setSheetAt(sheetPos(el.getBoundingClientRect(), panel.getBoundingClientRect()));
    if (mods.range) selectPick(id, true);
    else if (mods.toggle) selectPick(id, false);
    else if (picked.size === 1 && picked.has(id)) selectNone();
    else {
      selectNone();
      selectPick(id, false);
    }
  };
  // ⌘A selects every clip, esc clears (not while typing, not under a dialog / the finder)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".rs-modal-ov, .st-wf-ov, .st-wf")) return;
      if (e.key === "Escape") {
        selectNone(); // also from a field (the sheet's notes): esc always drops the selection
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "a" || !ids.length) return;
      e.preventDefault();
      selectAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, selectAll, selectNone]);

  const problems: Record<string, string | null> = {};
  for (const [id, v] of Object.entries(w.perClip)) problems[id] = v.problem;

  return (
    <>
      <div className="st-head">
        <span className="st-title">Bulk</span>
        <span className="st-sub">
          Clips · Wan 3.0 · <span className="num">{n}</span> of <span className="num">{MAX_WAN_CLIPS}</span>
        </span>
        {images && <ModeSeg />}
        <span className="st-spacer" />
        {n > 0 && !busy && (
          <button
            type="button"
            className="st-pill"
            onClick={async () => {
              const ok = await confirm({
                title: `Remove all ${n} clips?`,
                body: "The notes, the outfit, the background and the props stay.",
                confirmLabel: `Remove ${n} clip${n === 1 ? "" : "s"}`,
                cancelLabel: "Keep them",
              });
              if (ok) {
                selectNone();
                s.clearAll();
              }
            }}
          >
            Clear all
          </button>
        )}
        <SpendChip />
      </div>
      <div
        className={`st-body bar st-bbody${over ? " over" : ""}`}
        onMouseDown={(e) => {
          // a click on the empty body (not a tile) clears the selection
          const t = e.target as HTMLElement;
          if (t === e.currentTarget || t.classList.contains("st-clipgrid")) selectNone();
        }}
        onDragOver={(e) => {
          if (busy || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files?.length) void s.addFiles(e.dataTransfer.files);
        }}
      >
        <ClipGrid
          clips={s.videos}
          overrides={w.overrides}
          looks={w.clipLooks}
          problems={problems}
          locked={busy}
          selected={picked}
          onOpen={onTile}
          onRemove={(id) => {
            if (picked.has(id)) selectPick(id, false); // leaves the selection
            s.removeVideo(id);
          }}
          onMeta={s.patchVideoMeta}
          onRetryTrim={s.retryTrim}
          onAdd={() => fileRef.current?.click()}
        />
      </div>
      {peek && <Peek {...peek} />}
      <BulkBar
        selection={
          selClips.length > 0
            ? { ids: selClips.map((v) => v.id), label: selClips.length === 1 ? clipId(selIdx[0]) : `${selClips.length} selected clips` }
            : null
        }
        onPeek={setPeek}
        onAddProps={(files) => {
          const room = MAX_PROPS - w.form.props.length - propQueue.length;
          if (room <= 0) return;
          const take = files.slice(0, room).map((file) => ({ file, preview: URL.createObjectURL(file) }));
          setPropQueue((q) => [...q, ...take]);
        }}
        onPickClips={() => fileRef.current?.click()}
        onQueue={() => void queue()}
      />
      {selClips.length === 1 && sheetAt && (
        <ClipSheet
          key={selClips[0].id}
          clip={selClips[0]}
          index={selIdx[0]}
          ov={w.overrides[selClips[0].id] ?? WAN_OVERRIDE0}
          view={w.perClip[selClips[0].id]}
          batch={{ notes: w.form.notes, extra: w.form.extra }}
          pos={sheetAt}
          onChange={(p) => w.setOverride(selClips[0].id, p)}
          onReset={() => w.setOverride(selClips[0].id, { on: false, notes: "", extra: "", duration: null })}
          onClose={closeSheet}
        />
      )}
      {propQueue.length > 0 && (
        <PropLabelDialog
          key={propQueue[0].preview}
          url={propQueue[0].preview}
          index={1}
          total={propQueue.length}
          onCancel={() => {
            URL.revokeObjectURL(propQueue[0].preview);
            setPropQueue((q) => q.slice(1));
          }}
          onAdd={(label) => {
            const head = propQueue[0];
            setPropQueue((q) => q.slice(1));
            w.addProp(head.file, label, head.preview);
          }}
        />
      )}
      <input
        ref={fileRef}
        type="file"
        accept="video/*"
        multiple
        hidden
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) {
            const list = [...files];
            if (!list.some((f) => f.type.startsWith("video/"))) toast({ title: "Those aren’t clips", detail: "mp4 · webm · mov" });
            void s.addFiles(list);
          }
          e.target.value = "";
        }}
      />
      <ToastHost />
    </>
  );
}

// ── Images / video frames (dev mode) ────────────────────────────────────────

function Regions({ engine }: { engine: BatchEngine | null }) {
  const s = useBulk();
  const [lbId, setLbId] = useState<string | null>(null);
  return (
    <>
      <div className="rs-main">
        <BulkTopBar />
        <SourcesHeader engine={engine} />
        {s.srcMode === "frames" && !s.activeBatchId ? (
          <VideoSourceList />
        ) : (
          <SourcesGrid engine={engine} onOpenPreview={engine ? setLbId : undefined} />
        )}
        <BatchDrawer />
        <IngestTray />
      </div>
      <SidePanel bare>
        <BulkInspector />
        <BulkInspectorFooter engine={engine} />
      </SidePanel>
      {engine && (
        <BulkLightbox
          groups={engine.groups}
          openId={lbId}
          onOpen={setLbId}
          video={isVideoBatch(engine.batch?.params)}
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
// in its own component instead of a conditional call. A Wan batch runs on its
// monitor: /bulk with a live Wan batch goes there.
function BulkLive({ batchId }: { batchId: string }) {
  const engine = useBatchEngine(batchId);
  const router = useRouter();
  const wan = isWanBatch(engine.batch?.params);
  useEffect(() => {
    if (wan) router.replace(`/bulk/${batchId}`);
  }, [wan, batchId, router]);
  if (wan) return null;
  return <Regions engine={engine} />;
}

export default function BulkNext() {
  const store = useBulkStagingStore();
  return (
    <BulkCtx.Provider value={store}>
      {store.activeBatchId ? (
        <BulkLive batchId={store.activeBatchId} />
      ) : store.srcMode === "clips" ? (
        <ClipsScreen />
      ) : (
        <Regions engine={null} />
      )}
    </BulkCtx.Provider>
  );
}
