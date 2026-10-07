"use client";

// The library's side panel (slice U1, 2026-10-07; CHANGES.md "Workflows library › SidePanel", the look Workflows
// Library.dc.html 2e): the selected row's name 16/700 + status ("system · your first edit saves a copy" — S4b, RAW
// 2026-10-07: a system workflow opens in the editor and its first save is a copy of the user's; "Saved · 09:14 · v3",
// "preset of Video · Wan 3.0 · 10 of 14 saved"), its description, "Inputs N · what the Run sheet asks for" (label · type ·
// "required"; a preset: the inputs it leaves empty), "Gives" (the outputs), "Recent runs" (three 76×135 tiles, a video as
// its poster still) + "All runs"; the foot Open / Edit / Edit preset · Run. Phone: the same as a bottom sheet (SidePanel
// `phone`). Presentational: everything comes in.

import Link from "next/link";
import SidePanel, { type SidePanelPhone } from "@/components/ui/SidePanel";
import VideoStill from "@/components/ui/VideoStill";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { WORDS, moreInputs, type InputRow, type RunMedia } from "@/components/workflows/libraryView";

export type SideDetail = {
  name: string;
  status: string;
  description: string | null;
  /** null = the workflow is not read yet */
  inputs: { rows: InputRow[]; more: number; n: number } | null;
  gives: string | null;
  /** the latest finished runs with a picture or a video; null = not read yet; undefined = no Recent runs (a model) */
  recent?: { id: string; media: RunMedia }[] | null;
  /** the workflow has runs (failed, running or text-only ones make no tile): then no "No runs yet" line */
  hasRuns?: boolean;
  editWord: string;
};

export default function WorkflowSidePanel({
  detail,
  phone,
  onEdit,
  onRun,
  onOpenRun,
}: {
  detail: SideDetail | null;
  phone: SidePanelPhone;
  onEdit: () => void;
  onRun: () => void;
  onOpenRun: (id: string) => void;
}) {
  if (!detail) return <SidePanel className="wf-side" phone={phone} />;
  const d = detail;
  return (
    <SidePanel
      className="wf-side"
      phone={phone}
      foot={
        <>
          <button type="button" className="wf-sedit" onClick={onEdit}>
            {d.editWord}
          </button>
          <button type="button" className="wf-srun" onClick={onRun}>
            {WORDS.run}
          </button>
        </>
      }
    >
      <div className="wf-sh">
        <b>{d.name}</b>
        {d.status && <span>{d.status}</span>}
      </div>
      {d.description && <p className="wf-sdesc">{d.description}</p>}
      {d.inputs && (
        <div className="wf-sblock">
          <div className="wf-sbh">
            <b>{WORDS.inputs}</b>
            <span className="num">{d.inputs.n}</span>
            <span className="note">{WORDS.inputsNote}</span>
          </div>
          {d.inputs.rows.map((r, i) => (
            <div key={`${r.label}-${i}`} className="wf-sin">
              <span className="l">{r.label}</span>
              <span className="t">· {r.type}</span>
              <span className="sp" />
              {r.required && <span className="rq">{WORDS.required}</span>}
            </div>
          ))}
          {d.inputs.more > 0 && (
            <div className="wf-sin">
              <span className="l">{moreInputs(d.inputs.more)}</span>
            </div>
          )}
        </div>
      )}
      {d.gives && (
        <div className="wf-sblock">
          <b className="wf-sbt">{WORDS.gives}</b>
          <span className="wf-sgives">{d.gives}</span>
        </div>
      )}
      {d.recent !== undefined && (
        <div className="wf-sblock">
          <div className="wf-sbh">
            <b>{WORDS.recent}</b>
            <span className="sp" />
            <Link href="/runs" className="st-link wf-sall">
              {WORDS.allRuns}
            </Link>
          </div>
          {d.recent && d.recent.length > 0 && (
            <div className="wf-srecent">
              {d.recent.map((r) => (
                <button key={r.id} type="button" className="wf-stile" title={`run ${r.id.slice(0, 4)}`} onClick={() => onOpenRun(r.id)}>
                  {r.media.kind === "video" ? (
                    <VideoStill src={r.media.url} thumbWidth={200} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbUrl(r.media.url, 200)} alt="" loading="lazy" onError={thumbFallback} />
                  )}
                </button>
              ))}
            </div>
          )}
          {d.recent && d.recent.length === 0 && !d.hasRuns && <span className="wf-snone">{WORDS.noRuns}</span>}
        </div>
      )}
    </SidePanel>
  );
}
