"use client";

// MotionBoard (Phase Z7) — the React shell around the framework-free board
// module. This component renders the DOM skeleton ONCE and never re-renders
// (no state); initMotionBoard owns the DOM from there. StrictMode double-
// mount is handled by the module's init/destroy lifecycle.

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { initMotionBoard, type BoardDeps } from "@/components/board/motionboard";
import * as api from "@/components/board/boardApi";
import { uploadFile } from "@/lib/uploadClient";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { useDevMode } from "@/lib/useDevMode";
import "@/components/board/motionboard.css";

export default function BoardPage() {
  const ref = useRef<HTMLDivElement | null>(null);
  const router = useRouter();
  const params = useSearchParams();
  const initialBoardId = params.get("b");
  // Bulk's frames / images modes are dev-mode only: without it the board gets
  // no image deps and offers only the Wan clips send. Read once at init (the
  // layout renders pages after the flag loaded; a toggle applies on reload).
  const { images } = useDevMode();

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
      <header id="mbTopbar">
        <span className="logo">
          <b>Board</b>
        </span>
        <button id="mbBoardBtn" type="button" title="boards">
          Board ▾
        </button>
        <input id="mbBoardName" maxLength={60} spellCheck={false} autoComplete="off" hidden />
        <span id="mbCounts" className="mono" />
        <span className="hint">
          drop media · click video plays · ⌘-click / ⌘-drag select · B bundle · T trim · corners
          resize · ⌘scroll zoom · selected clips → Bulk · Wan 3.0
        </span>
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
      </header>
      <div id="mbViewport">
        <div id="mbWorld">
          <div id="mbChips" />
        </div>
        <div id="mbEmpty">
          <div className="t">Drop driving videos and reference images anywhere</div>
          <div className="d">⌘-click to select a set · B to bundle it</div>
        </div>
      </div>
      <div id="mbZoomctl">
        <button id="mbZoomOut" type="button">
          −
        </button>
        <button id="mbZoomPct" type="button" title="reset to 100%">
          100%
        </button>
        <button id="mbZoomIn" type="button">
          +
        </button>
        <button id="mbZoomFit" type="button" title="⌘1">
          Fit
        </button>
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
      <div id="mbSelbar" hidden />
      <div id="mbMarquee" hidden />
      <div id="mbBoardPop" hidden />
      <div id="mbPopover" hidden />
      <div id="mbToast" hidden />
    </div>
  );
}
