"use client";

// A tool's try on the Output card (CSW3, 2026-12-01 — the Character swap handoff, section 6, screens 06 and 07): the
// header ("Try n · Keyframe · just now"; Download and Original, or Cancel while it runs), the stage (the frame, the
// cut-out on the checkerboard, the depth map; Neon's answer with its word count and Copy), the side column (Use again ·
// Made with · From / Sent with it · Template) and the Next row that sends it on with one press:
//   Keyframe   Use in Character swap · Use as a picture · Depth map
//   Cut-out    Use as a picture · Make a video with Wan 3.0 Prime
//   Depth map  Use as a picture (first, as img1)
//   Neon       Use as the prompt
//   Draw       Use in Character swap · Use as a picture · Cut-out · Depth map · Make a video · Draw on it again (DT1)
//   Edit       a picture: Use in Character swap · Use as a picture · Cut-out · Depth map · Make a video · Edit it again;
//              a video: Edit it again (ED1)
// Running: no spinner — the picture given at half opacity with its 2 px bar; Neon's words come in when written.
// Also the tile of Your tries for a tool try (a frame, a cut-out on the checkerboard, a depth map, a tile of small text).

import { MODELS, PICTURE_READER_BEFORE, PICTURE_READER_NAME, readerNameOf } from "@/lib/llm-models";
import { useState, type CSSProperties, type ReactNode } from "react";
import { DownloadButton, Icon } from "@/components/blueprints/bits";
import { SaveButton } from "../session/SaveTries";
import { cancelRun } from "@/lib/workflows/client";
import { toast } from "@/components/ui/feedback";
import { IMAGE_TOOL_SPEC, TOOL_NAME, TOOL_PRICE, framePic, hundredthClock, isBrowserTool, lengthClock, wordCount, type FrameTry, type ToolKey } from "@/lib/studio/tools";
import { drawPic, marksWord, type DrawTry } from "@/lib/studio/draw";
import { editPic, editSourcePic, type EditTry } from "@/lib/studio/edit";
import type { StudioPic } from "@/lib/studio/play";
import { Media, useSentZoom, zoomProps } from "../shared";
import { ToolIcon } from "../toolIcons";
import { useMediaSize } from "../useMediaSize";
import { toolIcon } from "./ToolBar";
import { usdShort, type ToolsApi } from "./useTools";
import type { ToolView } from "./useToolViews";

export type ToolTryProps = {
  no: number;
  id: string;
  tool: ToolKey;
  t: ToolsApi;
  when: (done: boolean, failed: boolean) => ReactNode;
  inPictures: (url: string) => boolean;
  onMakeVideo: (url: string) => void;
  /** a run's state changed here (Cancel) */
  onChanged: () => void;
  /** LB1: its result clicked → THE lightbox */
  onZoom?: (url: string) => void;
};

/** a picture on the stage at its own shape (the checkerboard under a cut-out); running, at half opacity with a 2 px bar */
function StagePic({ url, kind = "image", checker, wait, onZoom }: { url: string; kind?: "image" | "video"; checker?: boolean; wait?: boolean; onZoom?: (url: string) => void }) {
  const size = useMediaSize([{ url, kind }]).get(url);
  return (
    <div className="st-fit">
      <span className={`bp-media st-true cs-pic${kind === "video" ? " vid" : ""}${checker ? " tl-checker" : ""}${wait ? " wait" : ""}`} style={{ "--ar": String(size ? size.w / size.h : 9 / 16) } as CSSProperties} {...(onZoom ? zoomProps(() => onZoom(url), "The result") : {})}>
        <Media url={url} kind={kind} big controls={kind === "video" ? false : undefined} />
        {wait ? (
          <span className="cs-bar" role="progressbar" aria-label="Running" aria-valuenow={0} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: "0%" }} />
          </span>
        ) : null}
      </span>
    </div>
  );
}

function Sec({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="st-infosec">
      <span className="k">{k}</span>
      {children}
    </div>
  );
}
function FromPic({ url, kind = "image", title, line }: { url: string; kind?: "image" | "video"; title: string; line: string }) {
  return (
    <span className="tl-from">
      <span className="th">
        <Media url={url} kind={kind} />
      </span>
      <span className="w">
        <b>{title}</b>
        <span>{line}</span>
      </span>
    </span>
  );
}
/** where a picture came from, in words ("A reel from Trending", "Uploaded", "Try 4") */
const fromWords = (p: { label: string; from: string }, what: "reel" | "picture") => {
  const f = p.from.trim();
  if (/^Try \d+$/.test(f) || /^Try \d+$/.test(p.label)) return /^Try \d+$/.test(f) ? f : p.label;
  if (/trending/i.test(f) || /^@/.test(f)) return `A ${what} from Trending`;
  if (/saved/i.test(f)) return `A ${what} from Saved`;
  if (/upload/i.test(f)) return "Uploaded";
  return p.label || f || `A ${what}`;
};

function NextBtn({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" className="bp-hbtn" onClick={onClick}>
      {icon} {label}
    </button>
  );
}

export default function ToolTry(p: ToolTryProps) {
  const { t, tool, no } = p;
  const [copied, setCopied] = useState(false);
  const sentZoom = useSentZoom();
  const frame: FrameTry | undefined = tool === "keyframe" ? t.frameById.get(p.id) : undefined;
  // DT1: a drawn picture, kept in the browser like a frame
  const drawn: DrawTry | undefined = tool === "draw" ? t.draw.byId.get(p.id) : undefined;
  // ED1: a saved edit (a new output of the account), kept in the browser like a drawing
  const edited: EditTry | undefined = tool === "edit" ? t.edit.byId.get(p.id) : undefined;
  const view: ToolView | undefined = isBrowserTool(tool) ? undefined : t.viewOf(p.id);
  const done = tool === "keyframe" ? !!frame : tool === "draw" ? !!drawn : tool === "edit" ? !!edited : view?.status === "done";
  const failed = view?.status === "failed";
  const running = !isBrowserTool(tool) && !done && !failed;
  const result = frame?.url ?? drawn?.url ?? edited?.url ?? (tool !== "neon" ? (view?.url ?? null) : null);
  const words = tool === "neon" ? (view?.text ?? null) : null;
  const helperStamp = view?.helper ?? null;
  const name = TOOL_NAME[tool];
  const pic = (url: string): StudioPic => ({ url, kind: "image", label: `Try ${no}`, from: name });

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  const cancel = () =>
    void cancelRun(p.id)
      .catch((e: unknown) => toast({ kind: "err", title: "Not cancelled", detail: e instanceof Error ? e.message : String(e) }))
      .finally(p.onChanged);

  // ── Use again: what it was made from, back in the tool's bar ──
  const useAgain = () => {
    if (frame) {
      t.openTool("keyframe", { url: frame.reel.url, kind: "video", label: frame.reel.label, from: frame.reel.from });
      t.setAt(frame.time);
    } else if (drawn) {
      // its marks are not kept: the picture it was drawn on, to draw again
      t.openTool("draw", { url: drawn.from.url, kind: "image", label: drawn.from.label, from: drawn.from.from });
      return toast({ kind: "ok", title: `Try ${no}'s picture is back in Draw`, detail: "The picture it was drawn on, without the marks." });
    } else if (edited) {
      // its changes are not kept: the file it was edited from, to edit again
      t.openTool("edit", editSourcePic(edited));
      return toast({ kind: "ok", title: `Try ${no}'s file is back in Edit`, detail: "The file it was edited from, without the changes." });
    } else if (!t.againOf({ input: (tool === "cutout" || tool === "depth") && view?.input ? view.input : null, helper: tool === "neon" ? helperStamp : null }, `Try ${no}`))
      return toast({ kind: "err", title: "Its inputs were not read", detail: "That try does not hold what was sent." });
    toast({ kind: "ok", title: `Try ${no} is back in the bar`, detail: `${name}, as it was. Nothing is spent until you press the button.` });
  };

  // ── the stage ──
  let stage: ReactNode;
  if (failed) {
    stage = (
      <div className="bp-media wait bad">
        <span className="fail">
          <b>This try didn’t work</b>
          <span>{view?.error ?? "The run failed."}</span>
        </span>
      </div>
    );
  } else if (tool === "neon") {
    stage = (
      <div className="cs-wstage tl-answer">
        <div className="cs-whd">
          <b>The answer</b>
          <span className="m">{words ? `${wordCount(words)} words` : "Writing…"}</span>
          <span className="sp" />
          {words ? (
            <button type="button" className="bp-hbtn" onClick={() => copy(words)}>
              {copied ? Icon.check(11) : ToolIcon.copy(12)} {copied ? "Copied" : "Copy"}
            </button>
          ) : null}
        </div>
        {words ? (
          <div className="tl-words" tabIndex={0}>
            {words}
          </div>
        ) : (
          <div className="tl-words wait" aria-label="Writing">
            <span className="rs-skel" />
            <span className="rs-skel" />
            <span className="rs-skel" />
          </div>
        )}
      </div>
    );
  } else if (result) {
    stage = <StagePic url={result} kind={edited?.kind ?? "image"} checker={tool === "cutout"} onZoom={p.onZoom} />;
  } else if (view?.input) {
    stage = <StagePic url={view.input.input.url} wait />;
  } else {
    stage = (
      <div className="bp-media wait">
        <span className="rs-skel" />
      </div>
    );
  }

  // ── the side column ──
  const modelName = (k: "cutout" | "depth") => IMAGE_TOOL_SPEC[k].models.find((m) => m.id === view?.input?.model)?.name ?? IMAGE_TOOL_SPEC[k].models[0].name;
  const madeWith =
    isBrowserTool(tool) ? `${name} · free`
    : tool === "neon" ? `${name} · ${t.helper.llms?.find((m) => m.modelId === helperStamp?.model)?.name ?? (!helperStamp ? PICTURE_READER_NAME : helperStamp.model === PICTURE_READER_BEFORE || helperStamp.model === MODELS.pictureReader ? readerNameOf(helperStamp.model) : helperStamp.model)} · ≈ ${usdShort(TOOL_PRICE.neon)}`
    : `${name} · ${modelName(tool)} · ${usdShort(TOOL_PRICE[tool])}`;
  const lookName = t.helper.character?.name ?? "Her";
  const side = (
    <aside className="st-info cs-side tl-side" aria-label={`Try ${no}: what it was made from`}>
      <button type="button" className="bp-hbtn st-again" onClick={useAgain} title="Put what it was made from back in the bar">
        {Icon.undo(12)} Use again
      </button>
      <Sec k="Made with">
        <span className="v">{madeWith}</span>
      </Sec>
      {frame ? (
        <Sec k="From">
          <FromPic url={frame.reel.url} kind="video" title={fromWords(frame.reel, "reel")} line={`At ${hundredthClock(frame.time)} of ${lengthClock(frame.length)}`} />
        </Sec>
      ) : null}
      {drawn ? (
        <Sec k="From">
          <FromPic url={drawn.from.url} title={fromWords(drawn.from, "picture")} line={`${marksWord(drawn.marks)} drawn on it`} />
        </Sec>
      ) : null}
      {edited ? (
        <Sec k="From">
          <FromPic url={edited.from.url} kind={edited.from.kind} title={fromWords(edited.from, edited.from.kind === "video" ? "reel" : "picture")} line={edited.folder ? `A new output, in ${edited.folder.path}` : "A new output, in All generations"} />
        </Sec>
      ) : null}
      {view?.input ? (
        <Sec k="From">
          <FromPic url={view.input.input.url} title="The picture" line={tool === "cutout" ? "Its background taken off" : "Its depth, brighter = closer"} />
        </Sec>
      ) : null}
      {helperStamp ? (
        <>
          <Sec k="Sent with it">
            <span className="st-infopics tl-sent">
              {helperStamp.pictures
                .filter((x) => !x.off)
                .map((x, i, all) => (
                  <span key={x.url} className="th" {...sentZoom(all, x.url, `Open ${x.label || `input ${i + 1}`} big`)} title={x.label || x.from}>
                    <Media url={x.url} kind={x.kind} />
                    <span className="n">{i + 1}</span>
                  </span>
                ))}
              {/\{\{look\}\}/.test(helperStamp.text) ? <span className="cs-look">{lookName}&apos;s look</span> : null}
            </span>
          </Sec>
          <Sec k="Template">
            <span className="v">{helperStamp.templateName ?? "None"}</span>
          </Sec>
        </>
      ) : null}
    </aside>
  );

  // ── the Next row ──
  let next: ReactNode = null;
  if (done && tool === "keyframe" && frame) {
    const fp = framePic(frame, no);
    next = (
      <>
        <NextBtn icon={<span className="tl-own">{ToolIcon.swap(11)}</span>} label="Use in Character swap" onClick={() => t.useInSwap(fp)} />
        <NextBtn icon={p.inPictures(fp.url) ? Icon.check(12) : Icon.plus(12)} label={p.inPictures(fp.url) ? "In the pictures" : "Use as a picture"} onClick={() => t.useAsPicture(fp, false)} />
        <NextBtn icon={ToolIcon.depth(13)} label="Depth map" onClick={() => t.openTool("depth", fp)} />
      </>
    );
  } else if (done && tool === "draw" && drawn) {
    const dp = drawPic(drawn, no);
    next = (
      <>
        <NextBtn icon={<span className="tl-own">{ToolIcon.swap(11)}</span>} label="Use in Character swap" onClick={() => t.useInSwap(dp)} />
        <NextBtn icon={p.inPictures(dp.url) ? Icon.check(12) : Icon.plus(12)} label={p.inPictures(dp.url) ? "In the pictures" : "Use as a picture"} onClick={() => t.useAsPicture(dp, false)} />
        <NextBtn icon={ToolIcon.cutout(13)} label="Cut-out" onClick={() => t.openTool("cutout", dp)} />
        <NextBtn icon={ToolIcon.depth(13)} label="Depth map" onClick={() => t.openTool("depth", dp)} />
        <NextBtn icon={Icon.film(13)} label="Make a video" onClick={() => p.onMakeVideo(dp.url)} />
        <NextBtn icon={ToolIcon.draw(13)} label="Draw on it again" onClick={() => t.openTool("draw", dp)} />
      </>
    );
  } else if (done && tool === "edit" && edited) {
    const ep = editPic(edited, no);
    next =
      edited.kind === "image" ? (
        <>
          <NextBtn icon={<span className="tl-own">{ToolIcon.swap(11)}</span>} label="Use in Character swap" onClick={() => t.useInSwap(ep)} />
          <NextBtn icon={p.inPictures(ep.url) ? Icon.check(12) : Icon.plus(12)} label={p.inPictures(ep.url) ? "In the pictures" : "Use as a picture"} onClick={() => t.useAsPicture(ep, false)} />
          <NextBtn icon={ToolIcon.cutout(13)} label="Cut-out" onClick={() => t.openTool("cutout", ep)} />
          <NextBtn icon={ToolIcon.depth(13)} label="Depth map" onClick={() => t.openTool("depth", ep)} />
          <NextBtn icon={Icon.film(13)} label="Make a video" onClick={() => p.onMakeVideo(ep.url)} />
          <NextBtn icon={ToolIcon.edit(13)} label="Edit it again" onClick={() => t.openTool("edit", ep)} />
        </>
      ) : (
        <NextBtn icon={ToolIcon.edit(13)} label="Edit it again" onClick={() => t.openTool("edit", ep)} />
      );
  } else if (done && result && tool === "cutout") {
    next = (
      <>
        <NextBtn icon={p.inPictures(result) ? Icon.check(12) : Icon.plus(12)} label={p.inPictures(result) ? "In the pictures" : "Use as a picture"} onClick={() => t.useAsPicture(pic(result), false)} />
        <NextBtn icon={Icon.film(13)} label="Make a video with Wan 3.0 Prime" onClick={() => p.onMakeVideo(result)} />
      </>
    );
  } else if (done && result && tool === "depth") {
    next = <NextBtn icon={p.inPictures(result) ? Icon.check(12) : Icon.plus(12)} label={p.inPictures(result) ? "In the pictures" : "Use as a picture"} onClick={() => t.useAsPicture({ ...pic(result), label: "Depth map" }, true)} />;
  } else if (done && words && tool === "neon") {
    next = <NextBtn icon={Icon.plus(12)} label="Use as the prompt" onClick={() => t.useAsPrompt(words)} />;
  }

  const ended = done || failed;
  return (
    <>
      <div className="hd">
        <b>Try {no}</b>
        <span className="st">
          {name}
          {tool === "neon" && t.helper.character ? ` · ${t.helper.character.name}` : ""} · {p.when(done, failed)}
        </span>
        <span className="sp" />
        {running ? (
          <button type="button" className="bp-hbtn" onClick={cancel}>
            {Icon.x(9)} Cancel
          </button>
        ) : result ? (
          <>
            {isBrowserTool(tool) && tool !== "edit" ? null : <SaveButton urls={[result]} />}
            <DownloadButton url={result} />
            <a className="bp-hbtn" href={result} target="_blank" rel="noreferrer">
              {Icon.open(12)} Original
            </a>
          </>
        ) : null}
      </div>
      <div className="st-view with-info">
        <div className="stage">{stage}</div>
        {side}
      </div>
      {next && ended ? (
        <div className="ft st-next">
          <span className="m">Next</span>
          {next}
        </div>
      ) : null}
    </>
  );
}

/** a tool try's tile in Your tries */
export function ToolTile({ id, tool, t }: { id: string; tool: ToolKey; t: ToolsApi }) {
  if (tool === "keyframe") {
    const f = t.frameById.get(id);
    return f ? <Media url={f.url} kind="image" /> : <span className="x">Gone</span>;
  }
  if (tool === "draw") {
    const d = t.draw.byId.get(id);
    return d ? <Media url={d.url} kind="image" /> : <span className="x">Gone</span>;
  }
  if (tool === "edit") {
    const ed = t.edit.byId.get(id);
    return ed ? <Media url={ed.url} kind={ed.kind} /> : <span className="x">Gone</span>;
  }
  const v = t.viewOf(id);
  if (v?.status === "failed") return <span className="x">Didn’t work</span>;
  if (tool === "neon") {
    return v?.text ? (
      <span className="tl-tilewords" aria-label="Words">
        {v.text.slice(0, 320)}
      </span>
    ) : (
      <span className="tl-tilewords wait">{toolIcon("neon", 16)}</span>
    );
  }
  if (v?.status === "done" && v.url) return <span className={`tl-tilepic${tool === "cutout" ? " tl-checker" : ""}`}><Media url={v.url} kind="image" /></span>;
  return v?.input ? (
    <>
      <span className="cs-tryw">
        <Media url={v.input.input.url} kind="image" />
      </span>
      <span className="cs-bar" aria-hidden>
        <span style={{ width: "0%" }} />
      </span>
    </>
  ) : (
    <span className="rs-skel" />
  );
}
