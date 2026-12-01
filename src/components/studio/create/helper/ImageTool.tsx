"use client";

// The helper's one-picture tools (Create · Studio slice 3 — handoff 4c Cut-out, 4d Depth; board CB-H2): the model chip
// (its menu lists the tool's models), the picture in (196×348, numbered 1; a drop replaces it) and what came out beside
// it (green Ready; the checkerboard under a cut-out). + on the result adds it to the composer as the next picture, a
// drag puts it anywhere a picture goes. The button runs it again ("Remove the background again") with its price.

import { useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "@/components/blueprints/bits";
import { useMediaDrop } from "@/components/ui/useMediaDrop";
import { money } from "@/components/studio/play/shared";
import { dragPicProps } from "@/lib/mediaDrop";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { StudioPic } from "@/lib/studio/play";
import { markOf } from "./LlmMenu";
import { ToolIcon } from "./toolIcons";
import type { ImageToolApi } from "./useImageTool";

export const IMAGE_TOOL_COPY = {
  add: "Add a picture",
  addLine: "Drop one here, or pick it from your results.",
  ready: "Ready",
  working: "Working…",
  failed: "Not made",
  toBox: "Add to the box",
  via: "via Atlas",
} as const;

function ModelChip({ t }: { t: ImageToolApi }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const many = t.spec.models.length > 1;
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="hb-chip"
        aria-haspopup={many ? "menu" : undefined}
        aria-expanded={many ? open : undefined}
        onClick={() => many && setOpen((o) => !o)}
        title={`${t.name} · ${t.draft.model} · on your Atlas key`}
      >
        <span className="hb-mk">{markOf(t.name)}</span>
        <span className="v">{t.name}</span>
        <span className="k">
          {IMAGE_TOOL_COPY.via}
          {t.estimate !== null ? ` · ${money(t.estimate)}` : ""}
        </span>
        {many ? Icon.chevron(11) : null}
      </button>
      {many ? (
        <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} className="hb-pop hb-llms" role="menu" label="Model">
          <div className="hb-list">
            {t.spec.models.map((m) => (
              <button
                key={m.id}
                type="button"
                role="menuitemradio"
                aria-checked={m.id === t.draft.model}
                className={`hb-row${m.id === t.draft.model ? " on" : ""}`}
                title={m.id}
                onClick={() => {
                  t.setModel(m.id);
                  setOpen(false);
                }}
              >
                <span className="ck">{m.id === t.draft.model ? Icon.check(12) : null}</span>
                <span className="hb-mk">{markOf(m.name)}</span>
                <span className="nm">{m.name}</span>
                <span className="tk">{IMAGE_TOOL_COPY.via}</span>
              </button>
            ))}
          </div>
        </AnchoredPop>
      ) : null}
    </>
  );
}

export function ImageToolPanel({ t, primary, onPick, onOpenPicture, toComposer, inComposer }: {
  t: ImageToolApi;
  primary: boolean;
  onPick: () => void;
  onOpenPicture: (url: string) => void;
  toComposer: (p: StudioPic) => void;
  inComposer: (url: string) => string | null;
}) {
  const drop = useMediaDrop({ accept: "image", onPics: (ps) => ps[0] && t.setInput(ps[0]) });
  const { spec, draft, result: r, resultPic } = t;
  const tag = resultPic ? inComposer(resultPic.url) : null;
  const working = r.status === "working";
  const done = r.status === "done";
  const blocked = !draft.input || !t.built?.ok || working;

  return (
    <div className="hb-itool">
      <div className="hb-chips">
        <ModelChip t={t} />
      </div>
      <div className="hb-pair">
        {draft.input ? (
          <div className={`cs-cell hb-big${drop.over ? " over" : ""}`} {...drop.bind} {...dragPicProps(draft.input)}>
            <button type="button" className="m" onClick={() => onOpenPicture(draft.input!.url)} aria-label={draft.input.label || "The picture"}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(draft.input.url, 400)} alt="" draggable={false} onError={thumbFallback} />
            </button>
            <span className="at">1</span>
            <button type="button" className="rx" onClick={() => t.setInput(null)} aria-label="Remove" title="Remove">
              {Icon.x(10)}
            </button>
          </div>
        ) : (
          <button type="button" className={`cs-cell add hb-big hb-drop${drop.over ? " over" : ""}`} onClick={onPick} {...drop.bind}>
            <span className="ic">{Icon.plus(18)}</span>
            <span className="t">{IMAGE_TOOL_COPY.add}</span>
            <span className="s">{IMAGE_TOOL_COPY.addLine}</span>
          </button>
        )}
        {done && resultPic ? (
          <div className={`cs-cell hb-big${spec.transparent ? " checker" : ""}`} {...dragPicProps(resultPic)}>
            <button type="button" className="m" onClick={() => onOpenPicture(resultPic.url)} aria-label={spec.result}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(resultPic.url, 400)} alt="" draggable={false} onError={thumbFallback} />
            </button>
            <span className="okb">
              {Icon.check(10)}
              {IMAGE_TOOL_COPY.ready}
            </span>
            {tag ? (
              <span className="at">{tag}</span>
            ) : (
              <button type="button" className="put" onClick={() => toComposer(resultPic)} aria-label={IMAGE_TOOL_COPY.toBox} title={IMAGE_TOOL_COPY.toBox}>
                {Icon.plus(12)}
              </button>
            )}
          </div>
        ) : (
          <div className={`cs-cell hb-big hb-out ${r.status}`} aria-live="polite">
            {working ? (
              <span className="hb-st">
                <span className="spin" aria-hidden />
                {IMAGE_TOOL_COPY.working}
              </span>
            ) : r.status === "failed" ? (
              <>
                <span className="hb-st bad">{IMAGE_TOOL_COPY.failed}</span>
                <span className="er">{r.error}</span>
              </>
            ) : (
              <span className="t">{spec.result}</span>
            )}
          </div>
        )}
      </div>
      {t.infoErr ? <div className="cs-err">{t.infoErr}</div> : null}
      {t.built && !t.built.ok ? <div className="cs-err">{t.built.error}</div> : null}
      <button
        type="button"
        className={`hb-btn wide${primary && !done ? " on" : ""}`}
        onClick={() => void t.run()}
        aria-disabled={blocked}
        title={draft.input ? "On your Atlas key" : IMAGE_TOOL_COPY.add}
      >
        {working ? <span className="spin" aria-hidden /> : ToolIcon[spec.key](14)}
        {working ? IMAGE_TOOL_COPY.working : done || r.status === "failed" ? spec.again : spec.verb}
        {t.estimate !== null ? <span className="pr">{money(t.estimate)}</span> : null}
      </button>
    </div>
  );
}

/** folded: the model; then Ready with + (or its tag in the composer), Working…, Not made, or what it does */
export function imageToolFolded({ t, primary, toComposer, inComposer }: { t: ImageToolApi; primary: boolean; toComposer: (p: StudioPic) => void; inComposer: (url: string) => string | null }) {
  const r = t.result;
  const pic = t.resultPic;
  const tag = pic ? inComposer(pic.url) : null;
  return {
    head: (
      <>
        <span className="hb-mk">{ToolIcon[t.spec.key](11)}</span>
        <span className="hb-fname">{t.name}</span>
      </>
    ),
    state:
      r.status === "done" && pic ? (
        <>
          <span className="hb-st ok">
            <span className="tick">{Icon.check(10)}</span>
            {tag ?? IMAGE_TOOL_COPY.ready}
          </span>
          <span className="sp" />
          {!tag ? (
            <button type="button" className={`hb-btn${primary ? " on" : ""}`} onClick={() => toComposer(pic)}>
              {Icon.plus(12)} Add
            </button>
          ) : null}
        </>
      ) : r.status === "working" ? (
        <span className="hb-st">
          <span className="spin" aria-hidden />
          {IMAGE_TOOL_COPY.working}
        </span>
      ) : r.status === "failed" ? (
        <span className="hb-st bad">{IMAGE_TOOL_COPY.failed}</span>
      ) : (
        <span className="hb-st mute">{t.draft.input ? t.spec.verb : IMAGE_TOOL_COPY.add}</span>
      ),
  };
}
