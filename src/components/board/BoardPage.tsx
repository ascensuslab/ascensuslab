"use client";

// MotionBoard (Phase Z7) — the React shell around the framework-free board
// module. This component renders the DOM skeleton ONCE and never re-renders
// (no state); initMotionBoard owns the DOM from there. StrictMode double-
// mount is handled by the module's init/destroy lifecycle.
// Stone redesign 2026-09 ("Screen: Board", chrome only): the header is the app's 64 px
// .st-head (title, sub, board picker, counts, volume, export, spend chip) laid over the canvas
// (the module's coordinates are root-local, so the viewport keeps filling the root); the zoom
// cluster and the selection bar live in ONE floating pill toolbar at the bottom ("+ Add media",
// Fit, zoom %, then the module's selection buttons). "+ Add media" hands the picked files to the
// module's own drop handler (a synthetic drop at the canvas centre) — motionboard.ts unchanged.

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { initMotionBoard, type BoardDeps } from "@/components/board/motionboard";
import * as api from "@/components/board/boardApi";
import { uploadFile } from "@/lib/uploadClient";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { useDevMode } from "@/lib/useDevMode";
import SpendChip from "@/components/costs/SpendChip";
import "@/components/board/motionboard.css";

/** the module's key/gesture list, kept as the hint's tooltip */
const HINT_LONG =
  "drop media · click video plays · ⌘-click / ⌘-drag select · B bundle · T trim · corners resize · ⌘ scroll zoom · selected clips → Bulk · Wan 3.0";

export default function BoardPage() {
  const ref = useRef<HTMLDivElement | null>(null);
  const router = useRouter();
  const params = useSearchParams();
  const initialBoardId = params.get("b");
  // Bulk's frames / images modes are dev-mode only: without it the board gets
  // no image deps and offers only the Wan clips send. Read once at init (the
  // layout renders pages after the flag loaded; a toggle applies on reload).
  const { images } = useDevMode();
  const fileRef = useRef<HTMLInputElement | null>(null);

  // "+ Add media": the same path as a drop — a synthetic drop event at the canvas centre, so
  // the module's upload/ghost/placement logic runs untouched.
  const addFiles = (files: FileList | null) => {
    const vp = ref.current?.querySelector<HTMLElement>("#mbViewport");
    if (!vp || !files || files.length === 0) return;
    const dt = new DataTransfer();
    for (const f of Array.from(files)) dt.items.add(f);
    const r = vp.getBoundingClientRect();
    vp.dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
      }),
    );
  };

  useEffect(() => {
    if (!ref.current) return;
    const deps: BoardDeps = {
      initialBoardId,
      listBoards: api.listBoards,
      loadBoard: api.loadBoard,
      saveBoard: api.saveBoard,
      saveBeacon: api.saveBeacon,
      createBoard: api.createBoard,
      deleteBoard: api.deleteBoard,
      upload: async (file) => {
        const url = await uploadFile(file);
        return {
          url,
          kind: file.type.startsWith("video/") ? "video" : "image",
          name: file.name,
        };
      },
      trim: (card, start, end) => api.trimVideo(card.file, start, end),
      ...(images
        ? {
            sendVideosToBulk: (v: { url: string; name: string }[]) => {
              sendBulkSeed({ sources: [], videoSources: v });
              router.push("/bulk");
            },
            sendImagesToBulk: (s: { url: string; width?: number; height?: number }[]) => {
              sendBulkSeed({ sources: s });
              router.push("/bulk");
            },
          }
        : {}),
      // Bulk · Wan 3.0 clips mode (docs/CHARACTERS_BULK_WAN.md §8.5)
      sendClipsToBulk: (clips) => {
        sendBulkSeed({ sources: [], wan: { clips } });
        router.push("/bulk");
      },
      zipFiles: api.zipFiles,
    };
    const inst = initMotionBoard(ref.current, deps);
    return () => inst.destroy();
    // mount-only: the module owns everything after init
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mb" ref={ref}>
      <div id="mbViewport">
        <div id="mbWorld">
          <div id="mbChips" />
        </div>
        <div id="mbEmpty">
          <div className="t">Drop driving videos and reference images anywhere</div>
          <div className="d">⌘-click to select a set · B to bundle it</div>
        </div>
      </div>
      <header id="mbTopbar" className="st-head">
        <span className="st-title">Board</span>
        <span className="st-sub">pair clips with characters, send bundles to Bulk</span>
        <button id="mbBoardBtn" type="button" title="boards">
          Board ▾
        </button>
        <input id="mbBoardName" maxLength={60} spellCheck={false} autoComplete="off" hidden />
        <span className="st-spacer" />
        <span id="mbCounts" className="mono" />
        <span id="mbVolwrap" title="video volume">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none" />
            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path d="M18.5 5.5a9 9 0 0 1 0 13" />
          </svg>
          <input id="mbVol" type="range" min="0" max="100" defaultValue="100" />
        </span>
        <button id="mbExportBtn" type="button">
          Export zip
        </button>
        <SpendChip />
      </header>
      <span className="mb-hint" title={HINT_LONG}>
        drag to pan · ⌘ scroll to zoom
      </span>
      <div className="mb-toolbar">
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button type="button" className="add" onClick={() => fileRef.current?.click()}>
          + Add media
        </button>
        <div id="mbZoomctl">
          <button id="mbZoomOut" type="button" title="zoom out">
            −
          </button>
          <button id="mbZoomFit" type="button" title="⌘1">
            Fit
          </button>
          <button id="mbZoomPct" type="button" title="reset to 100%">
            100%
          </button>
          <button id="mbZoomIn" type="button" title="zoom in">
            +
          </button>
        </div>
        <div id="mbSelbar" hidden />
      </div>
      <div id="mbTrim" hidden>
        <div className="tpanel">
          <div className="tstage">
            <video id="mbTvid" playsInline />
          </div>
          <div className="trow">
            <button id="mbTplay" type="button" title="play / pause · space" />
            <div id="mbTline">
              <div id="mbTstrip" />
              <div className="tshade l" />
              <div className="tshade r" />
              <div id="mbTsel" />
              <div className="grip l" />
              <div className="grip r" />
              <div id="mbTphead" />
            </div>
          </div>
          <div className="tacts">
            <button id="mbTcancel" type="button">
              Cancel
            </button>
            <span id="mbTrange" className="mono" />
            <button id="mbTnew" type="button">
              New Clip
            </button>
            <button id="mbTreplace" type="button">
              Replace
            </button>
          </div>
        </div>
      </div>
      <div id="mbMarquee" hidden />
      <div id="mbBoardPop" hidden />
      <div id="mbPopover" hidden />
      <div id="mbToast" hidden />
    </div>
  );
}
