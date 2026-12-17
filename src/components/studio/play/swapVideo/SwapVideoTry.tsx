"use client";

// A Character swap video try on the Output card (CSW4, 2026-12-01 — the handoff's section 5, screens 05 and 09, and
// section 9): the header (Try n · Character swap · her · when; Download, or Cancel while it runs), the stage showing the
// picked step, the side column (Use again · "5 steps" and the total · Keyframe · Swap › · Cut-out · Motion prompt ·
// Video · what belongs to the picked step) and the Next row.
// - Stopped at the swap: the cut-out on the checkerboard, its row's blue dot; "Cut out with" (Bria RMBG 2.0 · Midjourney
//   V8.2); Next: "Check the swap and its cut-out" · Again · Open in Cut-out · the black Make the video (its run continued).
// - Swap ›: its four steps in the same column under a back row "All steps"; the Image Studio's step behaviour there.
// - Done: the video plays (▶ "0:03 / 0:08", a 2 px line); "Sent with it"; no Next row (12-01, the owner: its two
//   buttons were "useless" and "redundant" — a changed step makes it again).
// - A change is a draft on this try: the Next row says what runs again and what it costs (videoNext); the black button
//   makes a new try that reuses what was paid. Running: the frame at half opacity with the share of steps done, the
//   running step's amber dot, Cancel. Did not work (KP2: calm, no red): a grey dot and its reason; "Try again" reuses every finished step.
// - KP1 (2026-12-02): Neon's keyframe pick refused (or its read failed) = no failure look: the Keyframe row's blue dot and
//   one plain line, the later rows not started, the reel on the stage and "Pick the keyframe" (the picker; the try goes
//   on from that frame as a new try, Neon's read reused). A try with a keyframe: "Pick another frame" (Swap again).
// - MP1 (2026-12-02): Swap's Meta prompt is the picture try's flow on the stage (swap/MetaPromptStep: Looks at · Meta
//   prompt · Result, large and editable; Write with this after the meta prompt changed); Swap's prompt is on the stage
//   behind Picture | Prompt. The side column holds the step rows.

import { NEON_VIDEO_OFF } from "@/lib/reels/definition";
import { TileMarks } from "../session/TileMarks";
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DownloadButton, Icon, Seg } from "@/components/blueprints/bits";
import { SaveButton } from "../session/SaveTries";
import { SWAP_PRICES, usd, writeAgainAskedDefinition, writeAgainDefinition, type SwapStepKey } from "@/lib/studio/characterSwap";
import { MATCH_WORDS, type SwapMatch } from "@/lib/characterSwap/templates";
import {
  CHARACTER_SWAP_VIDEO, SWAP_VIDEO_NAME, VIDEO_PRICES, VIDEO_QUALITIES, clock, motionAgainDefinition, priceText, videoNext, videoTryOf,
  type VideoEdit, type VideoNext, type VideoQuality, type VideoStep, type VideoStepKey, type VideoTryView,
} from "@/lib/characterSwap/video";
import { DEFAULT_CUTOUT, SWAP_VIDEO_CUTOUTS, type CutoutKey } from "@/lib/characterSwap/videoDefinition";
import { SAM_PROMPT_MAX } from "@/lib/characterSwap/templates";
import type { RunView } from "@/lib/workflows/types";
import { Media, useSentZoom, zoomProps, type SentPic } from "../shared";
import { ToolIcon } from "../toolIcons";
import { DragTile } from "../source/SourcePane";
import { useMediaDrag } from "../source/dragMedia";
import { posterUrlOf } from "@/lib/poster";
import { StagePic, StepRow } from "../swap/SwapTry";
import { LOOK_LABELS, MATCH_LINES, MetaPromptStep, StageSwitch, SwapPromptView, WanPromptView, sentLabels, useMetaPrompt } from "../swap/MetaPromptStep";

export type SwapVideoTryProps = {
  no: number;
  view: RunView | undefined;
  characterName: string | null;
  when: ReactNode;
  onCancel: () => void;
  /** the black button: the run continued, or a new try with what it reuses */
  onNext: (next: VideoNext) => Promise<void>;
  /** a tool opened with this picture in ("cutout"); null = that tool is not on this page yet */
  onOpenTool: (tool: "cutout" | "keyframe", url: string) => void;
  /** KP1: the keyframe picker on this try's reel (waiting: Use this frame; else Pick another frame) */
  onPick: () => void;
  /** UA2: the try's reel, her and settings back in the bar (nothing runs) */
  onUseAgain: () => void;
  /** LB1: the stage's media clicked → THE lightbox over this try's pictures and video, at that one */
  onZoom?: (url: string) => void;
};

/** a try's own state: picked as it stands (stopped → the cut-out, done → the video, failed → the step that failed) */
const defaultPick = (t: VideoTryView): VideoStepKey =>
  t.status === "done" || t.beforeVideo ? "video" : t.status === "stopped" ? "cutout" : (t.failed?.step.key ?? t.steps.find((x) => x.state === "running")?.key ?? "keyframe");

function VideoRow({ s, on, onPick, more }: { s: VideoStep; on: boolean; onPick: () => void; more?: boolean }) {
  const dot = s.state === "running" ? "run" : s.state === "failed" ? "bad" : s.state === "check" || s.state === "pick" ? "chk" : null;
  const kind = s.key === "video" ? "video" : "image";
  return (
    <button type="button" className={`cs-stp csv-stp${on ? " on" : ""}${s.state === "waiting" ? " wait" : ""}`} onClick={onPick} aria-pressed={on}>
      <span className={`th${s.key === "cutout" && s.url ? " csv-checker" : ""}`}>
        {s.url ? <Media url={s.url} kind={kind} /> : <span className="tx">{s.key === "video" ? Icon.film(14) : ToolIcon.text(14)}</span>}
      </span>
      <span className="w">
        <b>{s.name}</b>
        <span className={s.state === "failed" ? "bad" : undefined}>{s.line}</span>
      </span>
      {dot ? <span className={`cs-dot ${dot}`} title={dot === "run" ? "Running" : dot === "bad" ? "Didn't work" : s.state === "pick" ? "To pick" : "To check"} /> : more ? <span className="csv-more">{Icon.chevron(13)}</span> : null}
    </button>
  );
}

/** the video on the stage (12-02, the owner: "in the final step i wanna see the video side by side with original"): the
 *  original reel on the left, the new video on the right, the same height, playing together — the new video leads, the
 *  original follows its time (and starts over with it); ▶ with the time played and the length plays / pauses both, a 2 px
 *  line under each; a click on either opens THE lightbox (LB1) on the new video, the two side by side there too (SB1: the
 *  owner, 12-03: "when i click on lightbox we dont have side by side anymore"). On a phone the two stay side by side, each
 *  half the width. No original (an old try): the new video alone, as before. */
function VideoStage({ url, original, seconds, onZoom }: { url: string; original: string | null; seconds: number | null; onZoom?: (url: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const orig = useRef<HTMLVideoElement>(null);
  // DM1: both drag into the bar; the original as the reel the try was sent (the same Trending original)
  const dragOrig = useMediaDrag(original, "video").props;
  const dragNew = useMediaDrag(url, "video").props;
  const [at, setAt] = useState(0);
  const [len, setLen] = useState<number | null>(seconds);
  const [playing, setPlaying] = useState(true);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };
  // the original follows the new video: its time (a drift over 0.15 s is corrected), play and pause
  const follow = (lead: HTMLVideoElement) => {
    const o = orig.current;
    if (!o) return;
    if (Math.abs(o.currentTime - lead.currentTime) > 0.15) o.currentTime = lead.currentTime;
    if (lead.paused !== o.paused) void (lead.paused ? o.pause() : o.play().catch(() => {}));
  };
  const total = len ?? seconds ?? 0;
  const line = (
    <span className="csv-line" aria-hidden>
      <span style={{ width: `${total ? Math.min(100, (at / total) * 100) : 0}%` }} />
    </span>
  );
  return (
    <div className={`st-fit${original ? " csv-pair" : ""}`}>
      {original ? (
        <span className="bp-media st-true vid csv-play" style={{ "--ar": String(9 / 16) } as CSSProperties}>
          <video ref={orig} src={original} muted playsInline preload="auto" {...dragOrig} {...(onZoom ? zoomProps(() => onZoom(url), "The original and the video, side by side") : { onClick: toggle })} />
          <span className="cs-tag csv-side">Original</span>
          {line}
        </span>
      ) : null}
      <span className="bp-media st-true vid csv-play" style={{ "--ar": String(9 / 16) } as CSSProperties}>
        <video
          ref={ref}
          src={url}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          onTimeUpdate={(e) => (setAt(e.currentTarget.currentTime), follow(e.currentTarget))}
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setLen(e.currentTarget.duration)}
          onPlay={(e) => (setPlaying(true), follow(e.currentTarget))}
          onPause={(e) => (setPlaying(false), follow(e.currentTarget))}
          onSeeked={(e) => follow(e.currentTarget)}
          {...dragNew}
          {...(onZoom ? zoomProps(() => onZoom(url), "The video") : { onClick: toggle })}
        />
        {original ? <span className="cs-tag csv-side">New</span> : null}
        <button type="button" className="cs-tag csv-time" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          <span className="pl" aria-hidden>{playing ? "❚❚" : "▶"}</span>
          {clock(at)} / {clock(total)}
        </button>
        {line}
      </span>
    </div>
  );
}

export default function SwapVideoTry(p: SwapVideoTryProps) {
  const t = useMemo(() => (p.view ? videoTryOf(p.view) : null), [p.view]);
  const [picked, setPicked] = useState<VideoStepKey | null>(null);
  const sentZoom = useSentZoom();
  const [inner, setInner] = useState(false);
  const [innerPick, setInnerPick] = useState<SwapStepKey>("swap");
  const [edit, setEdit] = useState<VideoEdit>({});
  // Swap's stage: Prompt (true) or Picture
  const [promptOnStage, setPromptOnStage] = useState(false);
  // the Video step's stage: Prompt (true) or Video
  // null = as the try stands (stopped before the video: Prompt; else Video)
  const [wanPick, setWanOnStage] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  // MP1: Swap's Meta prompt draft and Write with this
  const mp = useMetaPrompt(CHARACTER_SWAP_VIDEO);
  // MO2: the Motion prompt's own meta prompt draft and Write with this
  const mo = useMetaPrompt(CHARACTER_SWAP_VIDEO);

  if (!t) {
    return (
      <>
        <div className="hd">
          <b>Try {p.no}</b>
          <span className="st">Character swap · {p.when}</span>
        </div>
        <div className="st-view">
          <div className="stage">
            <div className="bp-media wait">
              <span className="rs-skel" />
            </div>
          </div>
        </div>
      </>
    );
  }

  const pick = picked ?? defaultPick(t);
  const running = t.status === "running";
  const made = t.status === "done";
  const quality: VideoQuality = edit.quality ?? t.quality;
  // what a cut-out made again uses: SAM 3 unless another is picked (12-02); the step's line says what this try used
  const cutoutKey: CutoutKey = edit.cutout ?? DEFAULT_CUTOUT;
  const samPrompt = edit.samPrompt ?? t.samPrompt;
  const paragraph = edit.paragraph ?? t.inner.paragraph;
  const prompt = edit.prompt ?? t.inner.prompt;
  const motion = edit.motion ?? t.motion;
  const differs =
    (!!edit.keyframe && edit.keyframe.url !== t.keyframe) || !!edit.depthAgain || (!!edit.match && edit.match !== t.match) || (edit.paragraph !== undefined && edit.paragraph.trim() !== t.inner.paragraph.trim()) ||
    (edit.prompt !== undefined && edit.prompt.trim() !== t.inner.prompt.trim()) || (edit.cutout !== undefined && edit.cutout !== t.cutoutKey) ||
    (cutoutKey === "sam" && !!edit.samPrompt?.trim() && edit.samPrompt.trim() !== t.samPrompt) ||
    (made && ((edit.motion !== undefined && edit.motion.trim() !== t.motion.trim()) || quality !== t.quality)) ||
    // KP3: Wan's prompt or inputs edited (stopped before the video, or made)
    (!!t.wan && edit.wanPrompt !== undefined && edit.wanPrompt.trim() !== t.wan.prompt.trim()) ||
    (edit.wanRefs !== undefined && JSON.stringify(edit.wanRefs) !== JSON.stringify(t.sent.map((x) => ({ url: x.url, type: x.kind }))));
  const waits = t.status === "pick";
  // PR1: while the engine is off (NEON_VIDEO_OFF) an old try is there to look at; nothing on it runs again
  const nextOf = (e: VideoEdit) => (NEON_VIDEO_OFF ? null : videoNext(t, e));
  const next = running || waits ? null : nextOf(edit);
  const reset = () => (setEdit({}), mp.setMeta({}), mo.setMeta({}));

  const go = async (n: VideoNext | null) => {
    if (!n || sending) return;
    setSending(true);
    try {
      await p.onNext(n);
      reset();
      setPromptOnStage(false);
    } finally {
      setSending(false);
    }
  };
  // Write with this: Neon alone with the meta prompt as edited, on the keyframe (the reel's describe call: reasoning on,
  // instructions only when typed); its words land in Swap's Result as the draft
  // VM1: a version-2 try's is the Image Studio's call (the match's template, her bust and body in Body match)
  const writeWith = (m: { system: string; ask: string }) => {
    if (!t.keyframe) return;
    const definition = t.bothMaps
      ? writeAgainDefinition(t.inner.neon, m.ask.trim() !== t.inner.asked.trim() ? m.ask : null, m.system.trim() !== t.inner.system.trim() ? m.system : null)
      : writeAgainAskedDefinition(m.ask.trim() ? m.ask : t.inner.asked, t.keyframe, m.system);
    void mp.write(m, definition, (text) => setEdit((e) => ({ ...e, paragraph: text })));
  };

  // ── the stage ──
  const pic = (url: string | null, alt: string, wait = false, checker = false) => (
    <div className={checker ? "csv-checkstage" : "csv-stage"}>
      <StagePic url={url} alt={alt} progress={wait ? t.progress : null} onZoom={p.onZoom} />
    </div>
  );
  // MO2: the Motion prompt as the Meta prompt step (Looks at the clip · Meta prompt · Result = the motion script).
  // The step has no system prompt: its text is the Instructions, the Ask empty; Write with this sends them as the run's
  // motion step does; the script edited → the Next row's Make the video again
  const motionStep = t.steps.find((x) => x.key === "motion")!;
  const writeMotion = (m: { system: string; ask: string }) => {
    if (!t.motionClip) return;
    void mo.write(m, motionAgainDefinition(m.system, m.ask, t.motionClip), (text) => setEdit((e) => ({ ...e, motion: text })));
  };
  const motionStage = () => (
    <MetaPromptStep
      onZoom={p.onZoom}
      looks={t.motionClip ? [{ url: t.motionClip, label: "The reel's clip", kind: "video" }] : []}
      lines={{ looks: "The clip Gemini 4 Neon watches", result: "Goes to Wan as the motion, second by second" }}
      matchLine={null}
      base={{ system: t.motionAsked, ask: "" }}
      meta={mo.meta}
      onMeta={mo.setMeta}
      writing={mo.writing}
      onWrite={writeMotion}
      state={motionStep.state === "check" ? "done" : motionStep.state === "pick" ? "waiting" : motionStep.state}
      live={running}
      line={motionStep.line}
      result={{ base: t.motion, value: motion, onChange: (v) => setEdit((e) => ({ ...e, motion: v })) }}
    />
  );
  const innerPara = t.inner.steps.find((x) => x.key === "paragraph")!;
  const progressFrame = t.keyframe ? pic(t.keyframe, "The frame to reproduce", true) : (
    <div className="st-fit csv-wait">
      <span className="bp-media st-true vid cs-pic wait" style={{ "--ar": String(9 / 16) } as CSSProperties}>
        {t.reel ? <Media url={t.reel} kind="video" /> : null}
        <span className="cs-bar" role="progressbar" aria-label="Steps done" aria-valuenow={Math.round(t.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${Math.round(t.progress * 100)}%` }} />
        </span>
      </span>
    </div>
  );
  // KP1: the reel itself, still, while its keyframe waits for a hand pick
  const reelStage = (
    <div className="st-fit csv-pickst">
      <span className="bp-media st-true vid cs-pic" style={{ "--ar": String(9 / 16) } as CSSProperties}>
        {t.reel ? <Media url={t.reel} kind="video" /> : null}
      </span>
    </div>
  );
  let stage;
  if (waits && !inner) stage = reelStage;
  else if (inner) {
    if (innerPick === "paragraph") {
      stage = (
        <MetaPromptStep
          onZoom={p.onZoom}
          looks={t.bothMaps ? t.inner.neonSaw.map((url, i) => ({ url, label: i === 0 ? "The frame" : (LOOK_LABELS[i] ?? "") })) : t.keyframe ? [{ url: t.keyframe, label: "The frame" }] : []}
          matchLine={t.bothMaps ? MATCH_LINES[t.match] : null}
          base={{ system: t.inner.system, ask: t.inner.asked }}
          meta={mp.meta}
          onMeta={mp.setMeta}
          writing={mp.writing}
          onWrite={writeWith}
          state={innerPara.state}
          live={running}
          line={innerPara.line}
          result={{ base: t.inner.paragraph, value: paragraph, onChange: (v) => setEdit((e) => ({ ...e, paragraph: v })) }}
        />
      );
    } else if (innerPick === "swap" && promptOnStage && t.inner.prompt) {
      stage = (
        <SwapPromptView
          onZoom={p.onZoom}
          sent={t.inner.sent.flatMap((url, i) => (url ? [{ url, label: sentLabels(t.match)[i] ?? "" }] : []))}
          base={t.inner.prompt}
          value={prompt}
          onChange={(v) => setEdit((e) => ({ ...e, prompt: v }))}
        />
      );
    } else if (innerPick === "source") stage = pic(t.keyframe, "The frame to reproduce");
    else if (innerPick === "depth") stage = pic(t.inner.steps[1].url, "The depth map");
    else if (innerPick === "room") stage = pic(t.inner.steps.find((x) => x.key === "room")?.url ?? null, "The room-only depth map");
    else stage = t.swap ? pic(t.swap, `${p.characterName ?? "Her"}, remade from the frame`) : progressFrame;
    // Swap's swap step, its prompt written: Picture | Prompt on the stage
    if (innerPick === "swap" && t.inner.prompt) stage = <StageSwitch prompt={promptOnStage} onPick={setPromptOnStage}>{stage}</StageSwitch>;
  } else if (pick === "keyframe") stage = t.keyframe ? pic(t.keyframe, `The frame at ${t.at !== null ? clock(t.at, true) : "—"}`) : progressFrame;
  else if (pick === "swap") stage = t.swap ? pic(t.swap, `${p.characterName ?? "Her"}, remade from the frame`) : progressFrame;
  else if (pick === "cutout") stage = t.cutout ? pic(t.cutout, "The cut-out of the swap, on a checkerboard", false, true) : progressFrame;
  else if (pick === "motion") stage = motionStage();
  else {
    stage = t.video ? <VideoStage url={t.video} original={t.reel || null} seconds={t.seconds} onZoom={p.onZoom} /> : t.cutout ? pic(t.cutout, "The cut-out of the swap, on a checkerboard", running, true) : progressFrame;
    // 12-02: Video | Prompt, as the Swap step's Picture | Prompt — what Wan 3.0 Prime was sent, from the run
    if (t.wan) {
      const wan = t.wan;
      const wanOnStage = wanPick ?? t.beforeVideo;
      // KP3: editable before the video and after it (a change = Make the video (again), Wan only); read only while it runs
      const refs = edit.wanRefs ?? t.sent.map((x) => ({ url: x.url, type: x.kind }));
      const names = new Map(t.sent.map((x) => [x.url, x.name]));
      if (wanOnStage) {
        stage = (
          <WanPromptView
            id={`${p.view?.id ?? p.no}`}
            onZoom={p.onZoom}
            sent={refs.map((x, i) => ({ url: x.url, label: names.get(x.url) ?? `Input ${i + 1}`, kind: x.type }))}
            prompt={edit.wanPrompt ?? wan.prompt}
            base={wan.prompt}
            settings={wan.settings}
            {...(running ? {} : {
              onPrompt: (v: string) => setEdit((e) => ({ ...e, wanPrompt: v })),
              onInputs: (list: { url: string; kind?: "image" | "video" }[]) => setEdit((e) => ({ ...e, wanRefs: list.map((x) => ({ url: x.url, type: x.kind === "video" ? "video" : "image" })) })),
            })}
          />
        );
      }
      stage = <StageSwitch first="Video" prompt={wanOnStage} onPick={setWanOnStage}>{stage}</StageSwitch>;
    }
  }

  // a step's run button (black on the Next row, plain beside a step)
  const button = (n: VideoNext, black = true) => (
    <button type="button" className={black ? "bp-gen cs-go" : "bp-hbtn"} disabled={sending} onClick={() => void go(n)}>
      {n.button.startsWith("Swap") ? ToolIcon.swap(14) : n.button.startsWith("Make") ? Icon.film(13) : ToolIcon.again(13)} {sending ? "Sending…" : n.button}{" "}
      <span className="pr">{priceText(n.usd, n.approx)}</span>
    </button>
  );
  // ── what belongs to the picked step ──
  let below = null;
  if (inner) {
    // VM1: both maps are made; the one the swap used says so, the other can be picked (the meta prompt, the swap and the
    // cut-out run again with it)
    const mapPick = (m: SwapMatch, url: string | null | undefined) => {
      if (!t.bothMaps) return null;
      const want = edit.match ?? t.match;
      if (t.match === m && want === m) return <span className="cs-sentn">Used for this swap · {MATCH_WORDS[m].name}</span>;
      return (
        <button type="button" className={`bp-hbtn st-again${want === m ? " on" : ""}`} disabled={running || !url} onClick={() => setEdit((e) => ({ ...e, match: want === m ? undefined : m }))} title={`Swap again with this map: ${MATCH_WORDS[m].name}`}>
          {ToolIcon.again(12)} Use this map · {MATCH_WORDS[m].name}
        </button>
      );
    };
    if (innerPick === "depth") {
      below = (
        <div className="st-infosec">
          {mapPick("pose", t.inner.steps[1].url)}
          <button type="button" className={`bp-hbtn st-again${edit.depthAgain ? " on" : ""}`} disabled={running || !t.inner.steps[1].url} onClick={() => setEdit((e) => ({ ...e, depthAgain: e.depthAgain ? undefined : true }))}>
            {ToolIcon.again(12)} Again <span className="pr">{usd(SWAP_PRICES.depth)}</span>
          </button>
        </div>
      );
    } else if (innerPick === "swap" && t.inner.result && !running && !waits) {
      // SA1 (12-02, the owner: "how can I remake the swap?"): one click, the same pictures and prompt, a new take; the
      // cut-out runs after it (and the video, once one was made)
      const sa = nextOf({ swapAgain: true });
      below = sa ? <div className="st-infosec">{button(sa, false)}</div> : null;
    } else if (innerPick === "room") {
      below = <div className="st-infosec">{mapPick("body", t.inner.steps.find((x) => x.key === "room")?.url)}</div>;
    }
  } else if (pick === "cutout") {
    // SA1: a plain redo beside the step (a model or SAM 3's words changed → the Next row says what runs)
    const cutAgain = t.cutout && !running && !waits && !differs ? nextOf({ cutoutAgain: true }) : null;
    below = (
      <div className="st-infosec">
        {cutAgain ? button(cutAgain, false) : null}
        <span className="k">Cut out with</span>
        <label className="csv-sel">
          <span className="mk" aria-hidden>{cutoutKey === "sam" ? "S" : cutoutKey === "bria" ? "B" : "M"}</span>
          <select value={cutoutKey} disabled={running} onChange={(e) => setEdit((x) => ({ ...x, cutout: e.target.value as CutoutKey }))} aria-label="Cut out with">
            {(Object.keys(SWAP_VIDEO_CUTOUTS) as CutoutKey[]).map((k) => (
              <option key={k} value={k}>
                {SWAP_VIDEO_CUTOUTS[k].name} · {usd(VIDEO_PRICES.cutout[k])}
              </option>
            ))}
          </select>
          <span className="ch" aria-hidden>{Icon.chevron(12)}</span>
        </label>
        {cutoutKey === "sam" ? (
          <label className="csv-sam">
            <span className="k">What SAM 3 cuts out</span>
            <input
              type="text"
              value={samPrompt}
              maxLength={SAM_PROMPT_MAX}
              disabled={running}
              placeholder={t.samPrompt}
              onChange={(e) => setEdit((x) => ({ ...x, samPrompt: e.target.value }))}
              aria-label="What SAM 3 cuts out"
            />
          </label>
        ) : null}
      </div>
    );
  } else if (pick === "keyframe" && t.reel && !running && !waits) {
    below = (
      <div className="st-infosec">
        <button type="button" className="bp-hbtn st-again" onClick={p.onPick} title="Pick the frame on the reel yourself: the swap runs again on it">
          {ToolIcon.keyframe(12)} Pick another frame
        </button>
      </div>
    );
  } else if (pick === "video") {
    const sentList: SentPic[] = [
      ...(t.cutout ? [{ url: t.cutout, kind: "image" as const, label: "The cut-out" }] : []),
      ...t.sent.filter((x) => x.kind === "video").map((x) => ({ url: x.url, kind: "video" as const, label: "The reel" })),
    ];
    below = (
      <>
        {made ? (
          <div className="st-infosec">
            <span className="k">Sent with it</span>
            <span className="st-infopics cs-sent">
              {t.cutout ? (
                <span className="th csv-checker" {...sentZoom(sentList, t.cutout, "Open the cut-out big")} title="The cut-out">
                  <Media url={t.cutout} kind="image" />
                  <span className="n">1</span>
                </span>
              ) : null}
              {t.sent.filter((x) => x.kind === "video").map((x) => (
                <span key={x.url} className="th" {...sentZoom(sentList, x.url, "Open the reel big")} title="The reel">
                  <Media url={x.url} kind="video" />
                  <span className="n csv-pl">▶</span>
                </span>
              ))}
              <button type="button" className="th csv-wordsth" title="The motion prompt" onClick={() => setPicked("motion")}>
                {ToolIcon.text(16)}
              </button>
            </span>
          </div>
        ) : null}
        {!running ? (
          <div className="st-infosec">
            <span className="k">Quality</span>
            <Seg label="Quality" value={quality} options={VIDEO_QUALITIES.map((q) => ({ value: q, label: q }))} onPick={(q) => setEdit((e) => ({ ...e, quality: q as VideoQuality }))} />
          </div>
        ) : null}
      </>
    );
  }

  // ── the Next row ──
  // SA1: Swap again (the same pictures and prompt, a new take) on the rows a try stops at
  const againSwap = t.inner.result && (t.status === "stopped") ? nextOf({ swapAgain: true }) : null;
  let nextRow = null;
  if (waits) {
    nextRow = (
      <div className="ft st-next cs-next">
        <span className="cs-what csv-pickline">Pick the keyframe to go on.</span>
        <span className="sp" />
        <button type="button" className="bp-gen cs-go" onClick={p.onPick}>
          {ToolIcon.keyframe(14)} Pick the keyframe
        </button>
      </div>
    );
  } else if (next && differs) {
    nextRow = (
      <div className="ft st-next cs-next">
        <span className="cs-what">{next.line}</span>
        <span className="sp" />
        <button type="button" className="bp-hbtn" onClick={reset}>
          Put it back
        </button>
        {button(next)}
      </div>
    );
  } else if (next && t.status === "stopped" && t.beforeVideo) {
    // KP3: stopped right before the video — check Wan's prompt and inputs, then Make the video (the run goes on)
    nextRow = (
      <div className="ft st-next cs-next">
        <span className="cs-what csv-what">
          <span className="cs-dot" title="To check" />
          Check the prompt and what Wan is sent
        </span>
        {againSwap ? button(againSwap, false) : null}
        <span className="sp" />
        {button(next)}
      </div>
    );
  } else if (next && t.status === "stopped") {
    const againCut = nextOf({ cutoutAgain: true });
    nextRow = (
      <div className="ft st-next cs-next">
        <span className="cs-what csv-what">
          <span className="cs-dot" title="To check" />
          Check the swap and its cut-out
        </span>
        {againSwap ? button(againSwap, false) : null}
        {againCut ? button(againCut, false) : null}
        <button type="button" className="bp-hbtn" disabled={!t.cutout} onClick={() => t.cutout && p.onOpenTool("cutout", t.cutout)}>
          {ToolIcon.cutout(13)} Open in Cut-out
        </button>
        <span className="sp" />
        {button(next)}
      </div>
    );
  } else if (next) {
    nextRow = (
      <div className="ft st-next cs-next">
        <span className={`cs-what${t.status === "cancelled" ? "" : " bad"}`}>{next.line}</span>
        <span className="sp" />
        {button(next)}
      </div>
    );
  }

  const download = t.video ?? (t.status === "stopped" ? t.cutout : null);
  const totalLine = t.total ? `≈ ${usd(t.total)}${running || t.status === "stopped" ? " so far" : ""}` : "";
  return (
    <>
      <div className="hd">
        <b>Try {p.no}</b>
        <span className="sp" />
        {running ? (
          <button type="button" className="bp-hbtn" onClick={p.onCancel}>
            {Icon.x(9)} Cancel
          </button>
        ) : download ? (
          <>
            <SaveButton urls={[download]} />
            <DownloadButton url={download} />
          </>
        ) : null}
        {running ? null : (
          <button type="button" className="bp-hbtn" onClick={p.onUseAgain} title="Put this try's reel, her and settings back in the bar. Nothing is spent until you press Generate.">
            {Icon.undo(12)} Use again
          </button>
        )}
      </div>
      <div className="st-view with-info">
        <div className="stage">{stage}</div>
        <aside className="st-info cs-side" aria-label={`Try ${p.no}: its steps`}>
          <div className="cs-steps">
            {inner ? (
              <>
                <button type="button" className="cs-stp csv-back" onClick={() => (setInner(false), setPromptOnStage(false))}>
                  <span className="csv-backic">{Icon.chevron(13)}</span>
                  <span className="w">
                    <b>All steps</b>
                  </span>
                </button>
                <div className="cs-shd">
                  <span className="k">Swap · 4 steps</span>
                  {t.inner.total ? <span className="v">≈ {usd(t.inner.total)}</span> : null}
                </div>
                {t.inner.steps.map((s) => (
                  <StepRow key={s.key} s={s} on={s.key === innerPick} onPick={() => (setInnerPick(s.key), setPromptOnStage(false))} />
                ))}
              </>
            ) : (
              <>
                <div className="cs-shd">
                  <span className="k">5 steps</span>
                  {totalLine ? <span className="v">{totalLine}</span> : null}
                </div>
                {t.steps.map((s) => (
                  <VideoRow key={s.key} s={s} on={s.key === pick} more={s.key === "swap"} onPick={() => (s.key === "swap" && t.inner.steps.some((x) => x.state !== "waiting") ? (setInner(true), setInnerPick("swap")) : setPicked(s.key))} />
                ))}
              </>
            )}
          </div>
          {below}
        </aside>
      </div>
      {nextRow}
    </>
  );
}

/** a tile of Your tries: the video (▶ top left), the cut-out on the checkerboard with a blue dot while it waits, the frame
 *  at half opacity with the share done while it runs */
/** `maker` = who made it (SS1e, team mode); `k` + `picked` = its key and whether it is picked (SS1f; null = not picking) */
export function SwapVideoTile({ view, no, on, onClick, maker = null, k, picked = null, saved, onUnsave }: { view: RunView | undefined; no: number; on: boolean; onClick: () => void; maker?: string | null; k: string; picked?: boolean | null; saved?: readonly string[]; onUnsave?: () => void }) {
  const t = useMemo(() => (view ? videoTryOf(view) : null), [view]);
  const state = !t ? "working" : t.status === "done" ? "done" : t.status === "failed" ? "failed" : t.status === "cancelled" ? "cancelled" : t.status === "stopped" || t.status === "pick" ? "done" : "working";
  const still = t?.keyframe ?? null;
  // CSW2: a finished video drags into the bar as a reel
  const done = t?.status === "done" && t.video ? t.video : null;
  return (
    <DragTile k={`try:${view?.id ?? no}`} still={done ? posterUrlOf(done) : null} item={done ? { from: "pic", pic: { url: done, kind: "video", label: `Try ${no}`, from: SWAP_VIDEO_NAME } } : null}>
    <button type="button" className={`bp-try ${state}${on ? " on" : ""}`} onClick={onClick} title={`Try ${no} · Character swap`} aria-label={`Try ${no}`}>
      {t?.status === "done" && t.video ? (
        <>
          <Media url={t.video} kind="video" />
          <span className="csv-tpl" aria-hidden>▶</span>
        </>
      ) : t?.status === "stopped" && t.cutout ? (
        <span className="csv-checker csv-fill">
          <Media url={t.cutout} kind="image" />
        </span>
      ) : state === "cancelled" ? (
        <>
          {still || t?.reel ? <span className="cs-tryw">{still ? <Media url={still} kind="image" /> : <Media url={t!.reel} kind="video" />}</span> : null}
          <span className="x">Cancelled</span>
        </>
      ) : t?.status === "pick" && t.reel ? (
        <span className="cs-tryw">
          <Media url={t.reel} kind="video" />
        </span>
      ) : state === "failed" ? (
        <>
          {still || t?.reel ? <span className="cs-tryw">{still ? <Media url={still} kind="image" /> : <Media url={t!.reel} kind="video" />}</span> : null}
          <span className="x">Didn’t work</span>
        </>
      ) : still || t?.reel ? (
        <>
          <span className="cs-tryw">{still ? <Media url={still} kind="image" /> : <Media url={t!.reel} kind="video" />}</span>
          <span className="cs-bar" aria-hidden>
            <span style={{ width: `${Math.round((t?.progress ?? 0) * 100)}%` }} />
          </span>
        </>
      ) : (
        <span className="rs-skel" />
      )}
      {t?.status === "stopped" || t?.status === "pick" ? <span className="cs-dot csv-tdot" title={t.status === "pick" ? "Pick the keyframe" : "To check"} /> : null}
      <TileMarks k={k} maker={maker} picked={picked} saved={saved} onUnsave={onUnsave} />
    </button>
    </DragTile>
  );
}
