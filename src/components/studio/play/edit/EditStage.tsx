"use client";

// The Edit tool's stage on the Output side (ED1, 2026-12-21): the Lightbox's editing surface for the file in the bar, as
// big as the Output side is — the header carries what the Lightbox's top strip does (Undo · Redo · Before — hold — ·
// Download; Save as new is the bar's button). The engines' own stage fills the box (its zoom, pan, handles and compare are
// theirs); until it is up, the file itself. ES1 (2026-12-22): Show / Hide sessions — the strip of tries under it is away to
// start, so the picture has its room too (StudioPlay `edAlone`).

import { Icon } from "@/components/blueprints/bits";
import { BeforeButton } from "@/components/lightbox/LightboxEditors";
import { RT_COPY } from "@/components/lightbox/retouch/retouchModel";
import { displayStillOf } from "@/lib/poster";
import { Media } from "../shared";
import type { EditApi } from "./useEdit";

const I_BEFORE = (
  <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M12 4v16" />
  </svg>
);

export function EditStage({ e, sessions }: { e: EditApi; sessions: { on: boolean; set: (on: boolean) => void } | null }) {
  const input = e.input;
  const s = e.session;
  if (!input) return null;
  const busy = s?.busy ?? (s ? null : RT_COPY.preparing);
  // a video before its stage is up: its poster (the engines draw their own once ready)
  const poster = input.kind === "video" ? (input.poster ?? displayStillOf(input.url)) : null;
  const ready = !!s?.ready && !s.busy;
  return (
    <>
      <div className="hd ed-hd">
        <b>Edit</b>
        <span className="st">
          {input.kind === "video" ? "Video" : "Picture"} · {busy ?? (s?.dirty ? "changed" : "as it is")}
        </span>
        <span className="sp" />
        {sessions ? (
          <button type="button" className="bp-hbtn" onClick={() => sessions.set(!sessions.on)} title={sessions.on ? `More room for the ${input.kind === "video" ? "video" : "picture"}` : "Your tries, under the editor"} data-ed-sessions>
            {Icon.grid(12)} {sessions.on ? "Hide sessions" : "Show sessions"}
          </button>
        ) : null}
        <button type="button" className="bp-hbtn" title={RT_COPY.undo} disabled={!s?.undo} onClick={() => s?.undo?.()} data-rt-undo>
          {Icon.undo(12)} <span className="w">Undo</span>
        </button>
        <button type="button" className="bp-hbtn ed-redo" title={RT_COPY.redo} disabled={!s?.redo} onClick={() => s?.redo?.()} data-rt-redo>
          {Icon.undo(12)} <span className="w">Redo</span>
        </button>
        <BeforeButton c={s?.compare ?? null} className="bp-hbtn ed-before">
          {I_BEFORE} <span className="w">Before</span>
        </BeforeButton>
        <button type="button" className="bp-hbtn" title={RT_COPY.download} disabled={!ready} onClick={() => void s?.download()} data-rt-download>
          {Icon.download(12)} <span className="w">Download</span>
        </button>
      </div>
      <div className="st-view">
        <div className="stage ed-stage" data-ed-stage>
          <div className="ed-box">
            {s ? (
              s.stage
            ) : input.kind === "image" ? (
              <Media url={input.url} kind="image" big />
            ) : poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt="" className="ed-poster" draggable={false} />
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
