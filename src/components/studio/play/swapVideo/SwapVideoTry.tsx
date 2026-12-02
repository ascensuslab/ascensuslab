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

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { DownloadButton, Icon, Seg } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { SWAP_PRICES, usd, writeAgainAskedDefinition, type SwapStepKey } from "@/lib/studio/characterSwap";
import {
  CHARACTER_SWAP_VIDEO, SWAP_VIDEO_NAME, VIDEO_PRICES, VIDEO_QUALITIES, clock, priceText, videoNext, videoTryOf,
  type VideoEdit, type VideoNext, type VideoQuality, type VideoStep, type VideoStepKey, type VideoTryView,
} from "@/lib/characterSwap/video";
import { SWAP_VIDEO_CUTOUTS, type CutoutKey } from "@/lib/characterSwap/videoDefinition";
import type { RunView } from "@/lib/workflows/types";
import { Media, zoomProps } from "../shared";
import { ToolIcon } from "../toolIcons";
import { DragTile } from "../source/SourcePane";
import { posterUrlOf } from "@/lib/poster";
import { pollCall, startCall } from "../calls";
import { StagePic, StepRow, Words } from "../swap/SwapTry";

export type SwapVideoTryProps = {
  no: number;
  view: RunView | undefined;
  characterName: string | null;
  when: string;
  onCancel: () => void;
  /** the black button: the run continued, or a new try with what it reuses */
  onNext: (next: VideoNext) => Promise<void>;
  /** a tool opened with this picture in ("cutout"); null = that tool is not on this page yet */
  onOpenTool: (tool: "cutout" | "keyframe", url: string) => void;
  /** KP1: the keyframe picker on this try's reel (waiting: Use this frame; else Pick another frame) */
  onPick: () => void;
  /** LB1: the stage's media clicked → THE lightbox over this try's pictures and video, at that one */
  onZoom?: (url: string) => void;
};

/** a try's own state: picked as it stands (stopped → the cut-out, done → the video, failed → the step that failed) */
const defaultPick = (t: VideoTryView): VideoStepKey =>
  t.status === "done" ? "video" : t.status === "stopped" ? "cutout" : (t.failed?.step.key ?? t.steps.find((x) => x.state === "running")?.key ?? "keyframe");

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

/** the video on the stage: plays on its own; ▶ with the time played and the length at its bottom left, a 2 px line; a click
 *  on it opens THE lightbox (LB1; ▶ still plays / pauses) */
function VideoStage({ url, seconds, onZoom }: { url: string; seconds: number | null; onZoom?: (url: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [at, setAt] = useState(0);
  const [len, setLen] = useState<number | null>(seconds);
  const [playing, setPlaying] = useState(true);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };
  const total = len ?? seconds ?? 0;
  return (
    <div className="st-fit">
      <span className="bp-media st-true vid csv-play" style={{ "--ar": String(9 / 16) } as CSSProperties}>
        <video
          ref={ref}
          src={url}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setLen(e.currentTarget.duration)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          {...(onZoom ? zoomProps(() => onZoom(url), "The video") : { onClick: toggle })}
        />
        <button type="button" className="cs-tag csv-time" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          <span className="pl" aria-hidden>{playing ? "❚❚" : "▶"}</span>
          {clock(at)} / {clock(total)}
        </button>
        <span className="csv-line" aria-hidden>
          <span style={{ width: `${total ? Math.min(100, (at / total) * 100) : 0}%` }} />
        </span>
      </span>
    </div>
  );
}

export default function SwapVideoTry(p: SwapVideoTryProps) {
  const t = useMemo(() => (p.view ? videoTryOf(p.view) : null), [p.view]);
  const [picked, setPicked] = useState<VideoStepKey | null>(null);
  const [inner, setInner] = useState(false);
  const [innerPick, setInnerPick] = useState<SwapStepKey>("swap");
  const [edit, setEdit] = useState<VideoEdit>({});
  const [promptOnStage, setPromptOnStage] = useState(false);
  const [writing, setWriting] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const copy = (what: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(what);
    setTimeout(() => setCopied((c) => (c === what ? null : c)), 1400);
  };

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
  const cutoutKey: CutoutKey = edit.cutout ?? t.cutoutKey;
  const paragraph = edit.paragraph ?? t.inner.paragraph;
  const prompt = edit.prompt ?? t.inner.prompt;
  const motion = edit.motion ?? t.motion;
  const differs =
    (!!edit.keyframe && edit.keyframe.url !== t.keyframe) || !!edit.depthAgain || (edit.paragraph !== undefined && edit.paragraph.trim() !== t.inner.paragraph.trim()) ||
    (edit.prompt !== undefined && edit.prompt.trim() !== t.inner.prompt.trim()) || cutoutKey !== t.cutoutKey ||
    (made && ((edit.motion !== undefined && edit.motion.trim() !== t.motion.trim()) || quality !== t.quality));
  const waits = t.status === "pick";
  const next = running || waits ? null : videoNext(t, edit);
  const reset = () => (setEdit({}), setPromptOnStage(false));

  const go = async (n: VideoNext | null) => {
    if (!n || sending) return;
    setSending(true);
    try {
      await p.onNext(n);
      reset();
    } finally {
      setSending(false);
    }
  };
  const writeAgain = async () => {
    const frame = t.keyframe;
    if (!frame || writing) return;
    const id = crypto.randomUUID();
    setWriting(id);
    const why = await startCall({ id, definition: writeAgainAskedDefinition(t.inner.asked, frame), inputs: {}, note: "Studio · Character swap · Meta prompt again", studio: { v: 1, page: "swap-step", model: CHARACTER_SWAP_VIDEO } }, "openrouter");
    if (why) {
      setWriting(null);
      return toast({ kind: "err", title: "Not written", detail: why });
    }
    pollCall(id, () => live.current, (c) => {
      setWriting(null);
      const text = typeof c?.outputs?.text === "string" ? c.outputs.text.trim() : "";
      if (text) setEdit((e) => ({ ...e, paragraph: text }));
      else toast({ kind: "err", title: "Not written", detail: c?.error ?? "Neon gave no words in time." });
    });
  };

  // ── the stage ──
  const pic = (url: string | null, alt: string, wait = false, checker = false) => (
    <div className={checker ? "csv-checkstage" : "csv-stage"}>
      <StagePic url={url} alt={alt} progress={wait ? t.progress : null} onZoom={p.onZoom} />
    </div>
  );
  const words = (kind: "paragraph" | "prompt" | "motion") => {
    const title = kind === "paragraph" ? "Meta prompt" : kind === "prompt" ? "Prompt" : "Motion prompt";
    const value = kind === "paragraph" ? paragraph : kind === "prompt" ? prompt : motion;
    const base = kind === "paragraph" ? t.inner.paragraph : kind === "prompt" ? t.inner.prompt : t.motion;
    return (
      <div className="cs-wstage">
        <div className="cs-whd">
          <b>{title}</b>
          <span className="m">{kind === "prompt" ? "Seedream 5.5 Edit" : "Gemini 4 Neon"}</span>
          <span className="sp" />
          <button type="button" className="bp-hbtn" onClick={() => copy(kind, value)}>
            {copied === kind ? Icon.check(11) : ToolIcon.copy(12)} {copied === kind ? "Copied" : "Copy"}
          </button>
        </div>
        <Words base={base} value={value} label={title} onChange={(v) => setEdit((e) => ({ ...e, [kind]: v }))} />
        <div className="cs-wft">
          <span className="m">{kind === "prompt" ? "Sent to Seedream as written" : `${value.trim().split(/\s+/).filter(Boolean).length} words`}</span>
          <span className="sp" />
          {kind === "paragraph" ? (
            <button type="button" className="bp-hbtn" onClick={() => void writeAgain()} disabled={!!writing || running} title="Neon writes it again from the keyframe; you read it, then Swap again">
              {ToolIcon.again(12)} {writing ? "Writing…" : "Write again"} <span className="pr">≈ {usd(SWAP_PRICES.neon)}</span>
            </button>
          ) : kind === "prompt" ? (
            <button type="button" className="bp-hbtn" onClick={() => setPromptOnStage(false)}>
              Done
            </button>
          ) : null}
        </div>
      </div>
    );
  };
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
    if (innerPick === "paragraph" && (t.inner.paragraph || paragraph)) stage = words("paragraph");
    else if (innerPick === "swap" && promptOnStage) stage = words("prompt");
    else if (innerPick === "source") stage = pic(t.keyframe, "The frame to reproduce");
    else if (innerPick === "depth") stage = pic(t.inner.steps[1].url, "The depth map");
    else stage = t.swap ? pic(t.swap, `${p.characterName ?? "Her"}, remade from the frame`) : progressFrame;
  } else if (pick === "keyframe") stage = t.keyframe ? pic(t.keyframe, `The frame at ${t.at !== null ? clock(t.at, true) : "—"}`) : progressFrame;
  else if (pick === "swap") stage = t.swap ? pic(t.swap, `${p.characterName ?? "Her"}, remade from the frame`) : progressFrame;
  else if (pick === "cutout") stage = t.cutout ? pic(t.cutout, "The cut-out of the swap, on a checkerboard", false, true) : progressFrame;
  else if (pick === "motion") stage = t.motion ? words("motion") : progressFrame;
  else stage = t.video ? <VideoStage url={t.video} seconds={t.seconds} onZoom={p.onZoom} /> : t.cutout ? pic(t.cutout, "The cut-out of the swap, on a checkerboard", running, true) : progressFrame;

  // ── what belongs to the picked step ──
  let below = null;
  if (inner) {
    if (innerPick === "depth") {
      below = (
        <div className="st-infosec">
          <button type="button" className={`bp-hbtn st-again${edit.depthAgain ? " on" : ""}`} disabled={running || !t.inner.steps[1].url} onClick={() => setEdit((e) => ({ ...e, depthAgain: e.depthAgain ? undefined : true }))}>
            {ToolIcon.again(12)} Again <span className="pr">{usd(SWAP_PRICES.depth)}</span>
          </button>
        </div>
      );
    } else if (innerPick === "paragraph") {
      below = (
        <>
          <div className="st-infosec">
            <span className="k">Sent to Neon</span>
            <span className="cs-sentn">
              {t.keyframe ? (
                <span className="th">
                  <Media url={t.keyframe} kind="image" />
                  <span className="n">1</span>
                </span>
              ) : null}
              <span className="cs-look">{p.characterName ? `${p.characterName}'s look` : "Her look"}</span>
            </span>
          </div>
          <div className="st-infosec st-infoprsec">
            <span className="k">It was asked</span>
            <p className="st-infoprompt" tabIndex={0}>
              {t.inner.asked}
            </p>
          </div>
        </>
      );
    } else if (innerPick === "swap") {
      below = (
        <>
          {t.inner.sent.length ? (
            <div className="st-infosec">
              <span className="k">Sent with it</span>
              <span className="st-infopics cs-sent">
                {t.inner.sent.map((u, i) => (
                  <span key={`${u}-${i}`} className="th" title={["The depth map", "Her face", "Her bust, grey", "Her body, grey"][i] ?? ""}>
                    <Media url={u} kind="image" />
                    <span className="n">{i + 1}</span>
                  </span>
                ))}
              </span>
            </div>
          ) : null}
          {prompt ? (
            <div className="st-infosec st-infoprsec">
              <span className="st-infohd">
                <span className="k">Prompt</span>
                <span className="cs-btns">
                  <button type="button" className="bp-hbtn st-copy" onClick={() => setPromptOnStage((o) => !o)} disabled={running}>
                    Edit
                  </button>
                  <button type="button" className="bp-hbtn st-copy" onClick={() => copy("side", prompt)}>
                    {copied === "side" ? <>{Icon.check(11)} Copied</> : "Copy"}
                  </button>
                </span>
              </span>
              <p className="st-infoprompt" tabIndex={0}>
                {prompt}
              </p>
            </div>
          ) : null}
        </>
      );
    }
  } else if (pick === "cutout") {
    below = (
      <div className="st-infosec">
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
    below = (
      <>
        {made ? (
          <div className="st-infosec">
            <span className="k">Sent with it</span>
            <span className="st-infopics cs-sent">
              {t.cutout ? (
                <span className="th csv-checker" title="The cut-out">
                  <Media url={t.cutout} kind="image" />
                  <span className="n">1</span>
                </span>
              ) : null}
              {t.sent.filter((x) => x.kind === "video").map((x) => (
                <span key={x.url} className="th" title="The reel">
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
  const button = (n: VideoNext, black = true) => (
    <button type="button" className={black ? "bp-gen cs-go" : "bp-hbtn"} disabled={sending} onClick={() => void go(n)}>
      {n.button.startsWith("Swap") ? ToolIcon.swap(14) : n.button.startsWith("Make") ? Icon.film(13) : ToolIcon.again(13)} {sending ? "Sending…" : n.button}{" "}
      <span className="pr">{priceText(n.usd, n.approx)}</span>
    </button>
  );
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
  } else if (next && t.status === "stopped") {
    const againCut = videoNext(t, { cutoutAgain: true });
    nextRow = (
      <div className="ft st-next cs-next">
        <span className="cs-what csv-what">
          <span className="cs-dot" title="To check" />
          Check the swap and its cut-out
        </span>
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
          <DownloadButton url={download} />
        ) : null}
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
export function SwapVideoTile({ view, no, on, onClick }: { view: RunView | undefined; no: number; on: boolean; onClick: () => void }) {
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
      <span className="no">{no}</span>
    </button>
    </DragTile>
  );
}
