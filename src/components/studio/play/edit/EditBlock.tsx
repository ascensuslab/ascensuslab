"use client";

// The Edit tool's bar (ED1, 2026-12-21): with no file, the tool's dashed place (a drop, + on a tile, a try dragged in,
// Upload; a click shows the right side's last source); with one, the file's small card (Remove) over the editor's PANEL
// — the Lightbox's own (Body · Mesh · Skin · Steps for a picture, Body · Face · Skin · Steps for a video), as the engines
// hand it up (./useEdit.tsx). Its stage is on the Output side (./EditStage.tsx). Save as new is the foot's one button.

import type { ReactNode } from "react";
import { Icon } from "@/components/blueprints/bits";
import { RT_COPY } from "@/components/lightbox/retouch/retouchModel";
import { Media } from "../shared";
import { DropHere, useBringing } from "../source/useBar";
import type { EditApi } from "./useEdit";

export function EditBlock({ e, ready, empty }: { e: EditApi; ready: boolean; empty: ReactNode }) {
  const input = e.input;
  const bringing = useBringing()(e.place.id);
  const s = e.session;
  if (!input) {
    return (
      <section className="bp-sec st-step tl-one src-place" aria-label="The picture or video to edit">
        <DropHere on={ready} bringing={bringing} />
        <div className="tl-oneplace">{empty}</div>
      </section>
    );
  }
  return (
    <section className="bp-sec st-step ed-block src-place" aria-label="Edit">
      <DropHere on={ready} bringing={bringing} />
      {/* the engines' host draws nothing; it lives here while the file is in the bar */}
      {e.host}
      <div className="ed-file">
        <span className="th">
          <Media url={input.url} kind={input.kind} />
        </span>
        <span className="w">
          <b>{input.kind === "video" ? "Video" : "Picture"}</b>
          <span>{input.label || input.from || "From the app's storage"}</span>
        </span>
        <button type="button" className="bp-hbtn ed-rm" onClick={() => void e.setInput(null)} title="Take it out of the editor (the original stays as it is)" aria-label="Remove the file">
          {Icon.x(9)}
        </button>
      </div>
      {e.stageUp ? null : (
        <button type="button" className="bp-hbtn ed-show" onClick={e.showStage}>
          Show the editor
        </button>
      )}
      {s?.error ? (
        <div className="bp-err" role="alert">
          {s.error}
        </div>
      ) : null}
      <div className="ed-panel" data-ed-panel>
        {s ? s.panel : <p className="ed-wait">{RT_COPY.preparing}…</p>}
      </div>
    </section>
  );
}
