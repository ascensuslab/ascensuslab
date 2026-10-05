"use client";

// Bulk. Composition only — state lives in useBulkStaging (BulkCtx).
// Clips · Wan 3.0 (redesign 2026-09 §5 R2): the Stone screen — header, the 8-up clip grid, the
// floating Bulk bar (with its Clips | Photos tabs), a clip's own sheet. Queue creates the batch and
// navigates to its monitor (/bulk/{id}), where the engine runs it. (The Misc references' label
// dialog lives in PropsGrid since 2026-09-30 — the bar hands it wan.addPropUrl.)
// (Dev mode's Images / video-frames modes — the old top bar, sources, drawer, ingest tray and
// inspector — went with the image pipeline on 2026-09-26.)
// Photos · Qwen 2.1 (2026-09-29, docs/BULK_SWAP.md): the second tab above the bar (BulkTabs, the
// store's `mode`) — PhotosScreen: header, the 8-up photo grid, the photos bar (BulkPhotoBar).
// Queue creates the swap batch and navigates to its monitor the same way. Per photo (bulk-l): the
// grid selects like the clips grid (click = that photo, ⌘/ctrl toggles, shift = a range, ⌘A = all,
// esc or a click on the empty grid = none) and the bar edits the selection's clothing / notes.
// Upscale · BytePlus (2026-09-30, opus5-changes/2026-09-30-bulk-upscale/): the third mode of the drop-up
// above the bar — UpscaleScreen: header, Bulk › Clips' OWN grid (ClipGrid, as it is: the same tiles, the
// same per-clip upload flags while Queue runs, the same selection — its clips are the clips mode's
// StagedVideo with `whole`, so no tile says "trimming"; a clip over 60 s / 200 MB is the red tile with the
// reason), the upscale bar (BulkUpscaleBar). Queue uploads the local clips (the clips mode's path),
// creates the upscale batch and opens its monitor. A link from our storage dropped on the grid is a clip.
// Carousels · Nano Banana (2026-10-04, docs/BULK_CAROUSELS.md — Daniel: "make sure to make the bulk too"): the
// fourth mode — CarouselsScreen = PhotosScreen's grid and behaviours (PhotoGrid, drop / pick / paste, a link from
// our storage, ⌘A / click / shift-range selection) WITHOUT the per-photo overrides (a selection only lets ✕ and
// Clear all act on it), the carousels bar (BulkCarouselBar: the stack + the face peek, the slide plan, the run
// column). Queue creates the carousels batch and opens its monitor.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useBulkStagingStore, BulkCtx, useBulk, WAN_OVERRIDE0, MAX_WAN_CLIPS, MAX_SWAP_PHOTOS, MAX_UPSCALE_CLIPS, MAX_CAROUSEL_PHOTOS } from "@/components/bulk/useBulkStaging";
import { ToastHost, toast } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import SpendChip from "@/components/costs/SpendChip";
import ClipGrid, { clipId, type ClickMods } from "@/components/bulk/ClipGrid";
import ClipSheet, { sheetPos } from "@/components/bulk/ClipSheet";
import BulkBar from "@/components/bulk/BulkBar";
import BulkPhotoBar from "@/components/bulk/BulkPhotoBar";
import BulkUpscaleBar from "@/components/bulk/BulkUpscaleBar";
import BulkCarouselBar from "@/components/bulk/BulkCarouselBar";
import { BULK_MODE_MODEL } from "@/components/bulk/BulkTabs";
import PhotoGrid, { photoId } from "@/components/bulk/PhotoGrid";
import TabNote from "@/components/bulk/TabNote";
import Peek, { type PeekProps } from "@/components/bar/Peek";
import { useRangeSelect } from "@/lib/useRangeSelect";

// ── Clips · Wan 3.0 ─────────────────────────────────────────────────────────

function ClipsScreen() {
  const s = useBulk();
  const w = s.wan;
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  // R8: the selected clips (click = that one, ⌘/ctrl toggles, shift = a range, ⌘A = all, esc =
  // none). The Bulk bar's Outfit / Background edit the selection; ONE selected clip also gets its
  // sheet (notes / extra / length) beside the tile last clicked.
  const ids = useMemo(() => s.videos.map((v) => v.id), [s.videos]);
  const sel = useRangeSelect(ids);
  const [sheetAt, setSheetAt] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const [peek, setPeek] = useState<PeekProps | null>(null);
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
      // a pinned references panel takes Esc first (BulkBar unpins it); the selection stays; so does
      // the mode drop-up's open menu (it preventDefaults its Esc)
      if (e.key === "Escape" && (e.defaultPrevented || document.querySelector(".st-bwrefs .hd .st-x"))) return;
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
          Clips · {BULK_MODE_MODEL.clips} · <span className="num">{n}</span> of <span className="num">{MAX_WAN_CLIPS}</span>
        </span>
        <span className="st-spacer" />
        {/* the Queue run (uploading → creating the batch) needs this tab — where Clear all sits,
            which is hidden meanwhile (2026-09-26); bare — the Queue pill already counts the uploads */}
        {busy && <TabNote state="keep" />}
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
          uploads={s.uploadState}
          uploadErrors={s.uploadErrors}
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
      {/* the bar brings its .st-bar-wrap with the Clips | Photos tabs (as BulkPhotoBar does) */}
      <BulkBar
        selection={
          selClips.length > 0
            ? { ids: selClips.map((v) => v.id), label: selClips.length === 1 ? clipId(selIdx[0]) : `${selClips.length} selected clips` }
            : null
        }
        onPeek={setPeek}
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

// ── Photos · Qwen 2.1 ───────────────────────────────────────────────────────

function PhotosScreen() {
  const s = useBulk();
  const ph = s.photos;
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const busy = ph.phase !== "idle";
  const n = ph.photos.length;
  const ready = ph.ready;
  const runPhotos = s.runPhotos;
  const addFiles = ph.addFiles;
  // bulk-l: the selected photos — the bar edits their clothing / notes
  const ids = useMemo(() => ph.photos.map((p) => p.id), [ph.photos]);
  const { none: selectNone, all: selectAll, pick: selectPick, picked } = useRangeSelect(ids);
  const selIdx = ph.photos.map((p, i) => (picked.has(p.id) ? i : -1)).filter((i) => i >= 0);
  const onTile = (id: string, mods: ClickMods) => {
    if (mods.range) selectPick(id, true);
    else if (mods.toggle) selectPick(id, false);
    else if (picked.size === 1 && picked.has(id)) selectNone();
    else {
      selectNone();
      selectPick(id, false);
    }
  };
  // ⌘A selects every photo (not while typing, not under a dialog / the finder); esc is the bar's
  // last layer (after its picker and pinned references)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".rs-modal-ov, .st-wf-ov, .st-wf")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "a" || !ids.length) return;
      e.preventDefault();
      selectAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, selectAll]);

  const queue = useCallback(async () => {
    if (!ready) return;
    const id = await runPhotos();
    if (id) router.push(`/bulk/${id}`);
  }, [ready, runPhotos, router]);

  // a pasted picture joins the photos (not under a dialog / the finder; text pastes as usual)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy || document.querySelector(".rs-modal-ov, .st-wf-ov, .st-wf")) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length === 0) return;
      e.preventDefault();
      addFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [busy, addFiles]);

  return (
    <>
      <div className="st-head">
        <span className="st-title">Bulk</span>
        <span className="st-sub">
          Photos · {BULK_MODE_MODEL.photos} · <span className="num">{n}</span> of <span className="num">{MAX_SWAP_PHOTOS}</span>{" "}
          {n === 1 ? "photo" : "photos"}
        </span>
        <span className="st-spacer" />
        {n > 0 && !busy && (
          <button
            type="button"
            className="st-pill"
            onClick={async () => {
              const ok = await confirm({
                title: `Remove all ${n} photos?`,
                body: "The character, the references, the notes and the settings stay.",
                confirmLabel: `Remove ${n} photo${n === 1 ? "" : "s"}`,
                cancelLabel: "Keep them",
              });
              if (ok) {
                selectNone();
                ph.clearPhotos();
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
          const t = e.dataTransfer.types;
          if (busy || !(t.includes("Files") || t.includes("text/uri-list"))) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files?.length) return void ph.addFiles(e.dataTransfer.files);
          // a picture dragged in by link (our storage — its original)
          const url = (e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain")).trim().split(/\s+/)[0];
          if (url) ph.addUrls([{ url: url.replace(/\/cdn-cgi\/image\/[^/]+/, "") }]);
        }}
      >
        <PhotoGrid
          photos={ph.photos}
          looks={ph.looks}
          selected={picked}
          locked={busy}
          onOpen={onTile}
          onRemove={(id) => {
            if (picked.has(id)) selectPick(id, false); // leaves the selection
            ph.removePhoto(id);
          }}
          onRetry={ph.retryPhoto}
          onAdd={() => fileRef.current?.click()}
        />
      </div>
      <BulkPhotoBar
        selection={
          selIdx.length > 0
            ? { ids: selIdx.map((i) => ph.photos[i].id), label: selIdx.length === 1 ? photoId(selIdx[0]) : `${selIdx.length} selected photos` }
            : null
        }
        onClearSelection={selectNone}
        onPickPhotos={() => fileRef.current?.click()}
        onQueue={() => void queue()}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="bulk-photos-input"
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) ph.addFiles([...files]);
          e.target.value = "";
        }}
      />
      <ToastHost />
    </>
  );
}

// ── Upscale · BytePlus ──────────────────────────────────────────────────────

const NO_LOOKS = {};
const noop = () => {};

function UpscaleScreen() {
  const s = useBulk();
  const up = s.upscale;
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const busy = up.phase !== "idle";
  const n = up.clips.length;
  const ready = up.ready;
  const queueUpscale = s.queueUpscale;
  const addFiles = up.addFiles;
  // the selected clips — the bar's facts describe them (ClipsScreen's selection rules)
  const ids = useMemo(() => up.clips.map((v) => v.id), [up.clips]);
  const { none: selectNone, all: selectAll, pick: selectPick, picked } = useRangeSelect(ids);
  const selIdx = up.clips.map((v, i) => (picked.has(v.id) ? i : -1)).filter((i) => i >= 0);
  const onTile = (id: string, _el: HTMLElement, mods: ClickMods) => {
    if (mods.range) selectPick(id, true);
    else if (mods.toggle) selectPick(id, false);
    else if (picked.size === 1 && picked.has(id)) selectNone();
    else {
      selectNone();
      selectPick(id, false);
    }
  };
  // ⌘A selects every clip (not while typing, not under a dialog); Esc is the bar's
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".rs-modal-ov")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "a" || !ids.length) return;
      e.preventDefault();
      selectAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, selectAll]);

  const queue = useCallback(async () => {
    if (!ready) return;
    const id = await queueUpscale();
    if (id) router.push(`/bulk/${id}`);
  }, [ready, queueUpscale, router]);

  // a pasted video joins the clips (not under a dialog; text pastes as usual)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy || document.querySelector(".rs-modal-ov")) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("video/"));
      if (files.length === 0) return;
      e.preventDefault();
      void addFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [busy, addFiles]);

  return (
    <>
      <div className="st-head">
        <span className="st-title">Bulk</span>
        <span className="st-sub">
          Upscale · {BULK_MODE_MODEL.upscale} · <span className="num">{n}</span> of <span className="num">{MAX_UPSCALE_CLIPS}</span>{" "}
          {n === 1 ? "clip" : "clips"}
        </span>
        <span className="st-spacer" />
        {/* the Queue run (uploading → creating the batch) needs this tab — Clear all is hidden meanwhile */}
        {busy && <TabNote state="keep" />}
        {n > 0 && !busy && (
          <button
            type="button"
            className="st-pill"
            onClick={async () => {
              const ok = await confirm({
                title: `Remove all ${n} clips?`,
                body: "The resolution stays.",
                confirmLabel: `Remove ${n} clip${n === 1 ? "" : "s"}`,
                cancelLabel: "Keep them",
              });
              if (ok) {
                selectNone();
                up.clearClips();
              }
            }}
          >
            Clear all
          </button>
        )}
        <SpendChip />
      </div>
      <div
        className={`st-body bar st-bbody st-bubody${over ? " over" : ""}`}
        onMouseDown={(e) => {
          // a click on the empty body (not a tile) clears the selection
          const t = e.target as HTMLElement;
          if (t === e.currentTarget || t.classList.contains("st-clipgrid")) selectNone();
        }}
        onDragOver={(e) => {
          const t = e.dataTransfer.types;
          if (busy || !(t.includes("Files") || t.includes("text/uri-list"))) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files?.length) return void up.addFiles(e.dataTransfer.files);
          // a video dragged in by link (our storage — the file itself, never a thumbnail)
          const url = (e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain")).trim().split(/\s+/)[0];
          if (url) up.addUrls([{ url: url.replace(/\/cdn-cgi\/image\/[^/]+/, "") }]);
        }}
      >
        <ClipGrid
          addHint="mp4 · webm · mov — the whole clip, up to 60 s"
          clips={up.clips}
          overrides={NO_LOOKS}
          looks={NO_LOOKS}
          problems={up.problems}
          locked={busy}
          uploads={up.uploadState}
          uploadErrors={up.uploadErrors}
          selected={picked}
          onOpen={onTile}
          onRemove={(id) => {
            if (picked.has(id)) selectPick(id, false); // leaves the selection
            up.removeClip(id);
          }}
          onMeta={up.patchClipMeta}
          onRetryTrim={noop}
          onAdd={() => fileRef.current?.click()}
        />
      </div>
      <BulkUpscaleBar
        selection={
          selIdx.length > 0
            ? { ids: selIdx.map((i) => up.clips[i].id), label: selIdx.length === 1 ? clipId(selIdx[0]) : `${selIdx.length} selected clips` }
            : null
        }
        onClearSelection={selectNone}
        onPickClips={() => fileRef.current?.click()}
        onQueue={() => void queue()}
      />
      <input
        ref={fileRef}
        type="file"
        accept="video/*"
        multiple
        hidden
        data-testid="bulk-upscale-input"
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) void up.addFiles([...files]);
          e.target.value = "";
        }}
      />
      <ToastHost />
    </>
  );
}

// ── Carousels · Nano Banana ─────────────────────────────────────────────────

const NO_PHOTO_LOOKS = {};

function CarouselsScreen() {
  const s = useBulk();
  const ca = s.carousels;
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const busy = ca.phase !== "idle";
  const n = ca.photos.length;
  const ready = ca.ready;
  const runCarousels = s.runCarousels;
  const addFiles = ca.addFiles;
  // the selected photos (PhotosScreen's rules): ✕ removes one; with no overrides here, the selection is for
  // looking and for "Remove n selected"
  const ids = useMemo(() => ca.photos.map((p) => p.id), [ca.photos]);
  const { none: selectNone, all: selectAll, pick: selectPick, picked } = useRangeSelect(ids);
  const onTile = (id: string, mods: ClickMods) => {
    if (mods.range) selectPick(id, true);
    else if (mods.toggle) selectPick(id, false);
    else if (picked.size === 1 && picked.has(id)) selectNone();
    else {
      selectNone();
      selectPick(id, false);
    }
  };
  // ⌘A selects every photo (not while typing, not under a dialog)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".rs-modal-ov")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "a" || !ids.length) return;
      e.preventDefault();
      selectAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, selectAll]);

  const queue = useCallback(async () => {
    if (!ready) return;
    const id = await runCarousels();
    if (id) router.push(`/bulk/${id}`);
  }, [ready, runCarousels, router]);

  // a pasted picture joins the photos (not under a dialog; text pastes as usual)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy || document.querySelector(".rs-modal-ov")) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length === 0) return;
      e.preventDefault();
      addFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [busy, addFiles]);

  const sel = ca.photos.filter((p) => picked.has(p.id));

  return (
    <>
      <div className="st-head">
        <span className="st-title">Bulk</span>
        <span className="st-sub">
          Carousels · {BULK_MODE_MODEL.carousels} · <span className="num">{n}</span> of <span className="num">{MAX_CAROUSEL_PHOTOS}</span>{" "}
          {n === 1 ? "photo" : "photos"}
        </span>
        <span className="st-spacer" />
        {busy && <TabNote state="keep" />}
        {sel.length > 0 && !busy && (
          <button
            type="button"
            className="st-pill"
            title="Remove the selected photos from this batch"
            onClick={() => {
              for (const p of sel) ca.removePhoto(p.id);
              selectNone();
            }}
          >
            Remove {sel.length} selected
          </button>
        )}
        {n > 0 && !busy && (
          <button
            type="button"
            className="st-pill"
            onClick={async () => {
              const ok = await confirm({
                title: `Remove all ${n} photos?`,
                body: "The character, its face version and the slide plan stay.",
                confirmLabel: `Remove ${n} photo${n === 1 ? "" : "s"}`,
                cancelLabel: "Keep them",
              });
              if (ok) {
                selectNone();
                ca.clearPhotos();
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
          const t = e.target as HTMLElement;
          if (t === e.currentTarget || t.classList.contains("st-clipgrid")) selectNone();
        }}
        onDragOver={(e) => {
          const t = e.dataTransfer.types;
          if (busy || !(t.includes("Files") || t.includes("text/uri-list"))) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files?.length) return void ca.addFiles(e.dataTransfer.files);
          // a picture dragged in by link (our storage — its original)
          const url = (e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain")).trim().split(/\s+/)[0];
          if (url) ca.addUrls([{ url: url.replace(/\/cdn-cgi\/image\/[^/]+/, "") }]);
        }}
      >
        <PhotoGrid
          photos={ca.photos}
          looks={NO_PHOTO_LOOKS}
          selected={picked}
          locked={busy}
          onOpen={onTile}
          onRemove={(id) => {
            if (picked.has(id)) selectPick(id, false);
            ca.removePhoto(id);
          }}
          onRetry={ca.retryPhoto}
          onAdd={() => fileRef.current?.click()}
          tileHint="one carousel of this photo"
          addHint="jpg · png · webp — drop, click or paste; each becomes one carousel"
        />
      </div>
      <BulkCarouselBar
        hasSelection={picked.size > 0}
        onClearSelection={selectNone}
        onPickPhotos={() => fileRef.current?.click()}
        onQueue={() => void queue()}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="bulk-carousels-input"
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) ca.addFiles([...files]);
          e.target.value = "";
        }}
      />
      <ToastHost />
    </>
  );
}

export default function BulkNext() {
  const store = useBulkStagingStore();
  return (
    <BulkCtx.Provider value={store}>
      {store.mode === "photos" ? (
        <PhotosScreen />
      ) : store.mode === "upscale" ? (
        <UpscaleScreen />
      ) : store.mode === "carousels" ? (
        <CarouselsScreen />
      ) : (
        <ClipsScreen />
      )}
    </BulkCtx.Provider>
  );
}
