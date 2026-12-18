"use client";

// A Character swap try on the Output card (CSW1, 2026-12-01 — the handoff's section 4 "The try", "Changing a step", and
// section 9): the header (Try n · Character swap · her · when; Download and Original, or Cancel while it runs), the stage
// showing the picked step, the side column (Use again · "4 steps" and the total · the step rows · what went into the
// picked step) and the Next row. A change is a draft on this try: the moment something differs the Next row says what
// changed and what runs again, with Put it back and the black Swap again (a new try; this one stays as it was). Write
// again pays Neon alone and puts its words in the draft. Running: no spinner — the picture at half opacity with a bar
// filled by the share of steps done, the running step's amber dot. Failed: the step's red dot and its reason, and the
// Next row's "Try it again" runs only what did not finish.
// TM1 (2026-12-03): no Template menus on the try (CSW3's are gone): the engine's words are its own, edited by hand.
// CSW6: a Body match try has a fifth step, Room only (SAM 3's mask and the room-only depth map, shown on the stage and
// what it was made from beside it); Neon's row names the match and, when she has no look of her own, says none was
// used; "Sent to Neon" shows the pictures it saw and the template's words; Write again sends Neon's call as it was.
// CB2 (2026-12-01, the owner: "after the swap, you put that picture in the carousel"): a finished try's Next row has Use
// in Carousel (the Carousel engine with this result as her picture). CB1's set section is gone.
// MP1 (2026-12-02): the Meta prompt step is a flow on the stage (MetaPromptStep: Looks at · Meta prompt · Result, all
// large and editable; Write with this after the meta prompt changed); the Swap step's prompt is on the stage behind
// Picture | Prompt. "Sent to Neon", "It was asked", "Its instructions", the prompt's side box and the bare Write again
// are gone: the side column holds the step rows.
// CS3 (2026-12-13, the owner: "how motion tool works, you just have all your inputs in one place, you click generate and
// it works … it important that you see the progress like when the depth map is generated … when the full prompt is
// generated … once the final generation is done, we also have the option to see all the intermediate steps. But not
// edit them … you can see them, you can copy them … the way it's done in the character swap, it's a bit too much"): a
// Character swap try is SwapRunTry — the picture on the stage (running: the picture given at half opacity, the bar of
// the steps done), and beside it the steps as they happen (Depth map · Room only · Description · Full prompt · Seedream:
// each done, running or waiting), a picture opens big, a text reads in place with Copy. Nothing on it is edited or run
// again by step (no Write with this, no Again, no Swap again from a change, no Stop before the swap); a failed try
// still has Try again (only what did not finish runs). DS1 (12-13, the owner: "yes same view"): a Describe & generate try
// too — Meta prompt · Description · its generation model, with Open in that model. Both show the meta prompt the reader
// was given and what it saw. Krea 2 keeps the steps below as they were.

import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DownloadButton, Icon } from "@/components/blueprints/bits";
import { SaveButton } from "../session/SaveTries";
import { readStudioStamp } from "@/lib/studio/play";
import {
  CHARACTER_SWAP, SWAP_NAME, SWAP_PRICES, cancelledLine, controlNameOf, mapLabelOf, markedRuns, swapChange, swapRetry, swapReuse, swapSettingRows, swapTryOf, usd, writeAgainDefinition,
  type SwapEdit, type SwapOpenFrom, type SwapReuse, type SwapStep, type SwapStepKey,
} from "@/lib/studio/characterSwap";
import { DESCRIBE_ENGINE, DESCRIBE_METAS, DESCRIBE_NAME, isDescribeEngine } from "@/lib/studio/describeEngine";
import { KREA2_ENGINE, KREA2_NAME, isKrea2Engine } from "@/lib/studio/krea2Engine";
import { QWEN21_DEFAULT_STEPS, QWEN21_NAME } from "@/lib/qwen21/constants";
import { isQwen21Engine } from "@/lib/studio/qwen21Engine";
import { estSwapUsd } from "@/lib/pricing";
import { useSwapProgress } from "@/lib/useSwapProgress";
import { estKrea2Usd } from "@/lib/krea2/constants";
import type { RunView } from "@/lib/workflows/types";
import { Media, useSentZoom, zoomProps } from "../shared";
import { ToolIcon } from "../toolIcons";
import { useMediaSize } from "../useMediaSize";
import { LUT_WORDS } from "@/lib/studio/outputLightbox";
import LiveSteps, { type LiveMedia, type LiveStep } from "../steps/LiveSteps";
import { LOOK_LABELS, MATCH_LINES, MetaPromptStep, StageSwitch, SwapPromptView, sentLabels, useMetaPrompt } from "./MetaPromptStep";

export type SwapTryProps = {
  no: number;
  take: number;
  view: RunView | undefined;
  characterName: string | null;
  when: ReactNode;
  /** a new try with what it reuses; the words for its toast */
  onSwapAgain: (reuse: SwapReuse) => Promise<void>;
  /** UA1: the try's inputs back in the bar (nothing runs) */
  onUseAgain: () => void;
  /** CS4: the try's Seedream call opened as the plain model, with its prompt, pictures and settings (nothing runs) */
  onOpenModel?: (t: SwapOpenFrom) => void;
  /** SS1: a try stopped before the swap, nothing changed: its run goes on (the swap runs) */
  onContinue: () => Promise<void>;
  onCancel: () => void;
  /** LB1: the stage's picture clicked → THE lightbox over this try's step pictures, at that one */
  onZoom?: (url: string) => void;
};

/** a text on the stage, editable, the words that differ from the try's marked (--m-mark): a highlighted copy under a
 *  transparent textarea (same font, same box). MP1: `grow` = as tall as its words (the highlighted copy sets the height),
 *  `readOnly` while the step is still running */
export function Words({ base, value, onChange, label, grow, readOnly }: { base: string; value: string; onChange: (v: string) => void; label: string; grow?: boolean; readOnly?: boolean }) {
  const back = useRef<HTMLDivElement>(null);
  const runs = value === base ? [{ text: value, changed: false }] : markedRuns(base, value);
  return (
    <div className={`cs-words${grow ? " grow" : ""}`}>
      <div ref={back} className="cs-wback" aria-hidden>
        {runs.map((r, i) => (r.changed ? <mark key={i}>{r.text}</mark> : <span key={i}>{r.text}</span>))}
        {"\n"}
      </div>
      <textarea
        className="cs-wtext"
        value={value}
        spellCheck={false}
        readOnly={readOnly}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => back.current && (back.current.scrollTop = e.currentTarget.scrollTop)}
      />
    </div>
  );
}

/** a picture on the stage at its own shape; running, at half opacity with a 2 px bar of the steps done (no spinner) */
export function StagePic({ url, alt, progress, onZoom }: { url: string | null; alt: string; progress: number | null; onZoom?: (url: string) => void }) {
  const media = useMemo(() => (url ? [{ url, kind: "image" as const }] : []), [url]);
  const size = useMediaSize(media).get(url ?? "");
  if (!url) {
    return (
      <div className="bp-media wait">
        <span className="rs-skel" />
      </div>
    );
  }
  const pct = Math.round((progress ?? 0) * 100);
  return (
    <div className="st-fit">
      <span className={`bp-media st-true cs-pic${progress !== null ? " wait" : ""}`} style={{ "--ar": String(size ? size.w / size.h : 9 / 16) } as CSSProperties} {...(onZoom ? zoomProps(() => onZoom(url), alt) : { role: "img", "aria-label": alt })}>
        <Media url={url} kind="image" big />
        {progress !== null ? (
          <span className="cs-bar" role="progressbar" aria-label="Steps done" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${pct}%` }} />
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** LT2 (2026-12-18 — the owner: "we need to be able to see both pics"): a Qwen 2.1 try's two pictures side by side at
 *  the same height — with the LUT (the graded output), then the same one before it (the raw decode); each opens the
 *  Lightbox at itself */
function LutPair({ graded, raw, alt, onZoom }: { graded: string; raw: string; alt: string; onZoom?: (url: string) => void }) {
  const media = useMemo(() => [{ url: graded, kind: "image" as const }, { url: raw, kind: "image" as const }], [graded, raw]);
  const sizes = useMediaSize(media);
  const pic = (url: string, tag: string) => {
    const size = sizes.get(url);
    const label = `${alt}, ${tag}`;
    return (
      <span key={url} className="bp-media st-true cs-pic" style={{ "--ar": String(size ? size.w / size.h : 3 / 4) } as CSSProperties} {...(onZoom ? zoomProps(() => onZoom(url), label) : { role: "img", "aria-label": label })}>
        <Media url={url} kind="image" big />
        <span className="cs-tag cs-lutside">{tag}</span>
      </span>
    );
  };
  return (
    <div className="st-fit cs-lutpair">
      {pic(graded, LUT_WORDS.with)}
      {pic(raw, LUT_WORDS.without)}
    </div>
  );
}

export function StepRow({ s, on, onPick }: { s: SwapStep; on: boolean; onPick: () => void }) {
  const dot = s.state === "running" ? "run" : s.state === "failed" ? "bad" : null;
  return (
    <button type="button" className={`cs-stp${on ? " on" : ""}${s.state === "waiting" ? " wait" : ""}`} onClick={onPick} aria-pressed={on}>
      <span className="th">{s.url ? <Media url={s.url} kind="image" /> : <span className="tx">{ToolIcon.text(14)}</span>}</span>
      <span className="w">
        <b>{s.name}</b>
        <span className={s.state === "failed" ? "bad" : undefined}>{s.line}</span>
        {s.note ? <span className="note">{s.note}</span> : null}
      </span>
      {dot ? <span className={`cs-dot ${dot}`} title={dot === "run" ? "Running" : "Didn't work"} /> : null}
    </button>
  );
}

/** CS3: a try's step as the shared list shows it (its line already names the model and its price) */
const liveOf = (s: SwapStep, name: string, media: LiveMedia[]): LiveStep => ({ key: s.key, name, line: s.line, state: s.state, media });

/** CS3: a Character swap try, Motion control's way — the picture, its steps as they happen, view and copy only */
function SwapRunTry({ p, t, gpuLine = null }: { p: SwapTryProps; t: NonNullable<ReturnType<typeof swapTryOf>>; gpuLine?: string | null }) {
  const [sending, setSending] = useState(false);
  const running = t.status === "running";
  const stopped = t.status === "stopped";
  const place = t.steps[0].url;
  const step = (k: SwapStepKey) => t.steps.find((x) => x.key === k) ?? null;
  const depth = step("depth");
  const room = step("room");
  const para = step("paragraph");
  const swapStep = step("swap");
  // Q21: a Qwen 2.1 job's live progress on the RunPod worker (sampling 31/80 · 38%) on its running step
  const swap = swapStep && gpuLine && swapStep.state === "running" ? { ...swapStep, line: gpuLine } : swapStep;
  const promptState: SwapStep["state"] = t.prompt ? "done" : para?.state === "done" || para?.state === "reused" ? (running ? "running" : "waiting") : "waiting";
  const zoom = p.onZoom;
  const desc = t.kind === "describe";
  // Q21: Qwen 2.1 reads like Describe & generate (an original, no depth map, Generate) but keeps its full prompt (the
  // realism lines and the swap opening around the description)
  const qwen = t.kind === "qwen21";
  const descLike = desc || qwen;
  const sentMedia: LiveMedia[] = t.sent.flatMap((url, i) => (url ? [{ url, kind: "image" as const, label: t.sentNames[i] || `Picture ${i + 1}` }] : []));
  // DS1: what the reader saw — the picture first, then her pictures by their names where Seedream got them
  const sawMedia: LiveMedia[] = t.neonSaw.map((url, i) => {
    const k = t.sent.indexOf(url);
    return { url, kind: "image" as const, label: i === 0 ? (descLike ? "The original" : "The picture to reproduce") : (k >= 0 && t.sentNames[k]) || "Her picture" };
  });
  const paraDone = para?.state === "done" || para?.state === "reused";
  const madeAlt = `${p.characterName ?? "Her"}, remade from the picture`;
  const stage = t.result && t.noLut ? (
    <LutPair graded={t.result} raw={t.noLut} alt={madeAlt} onZoom={zoom} />
  ) : t.result ? (
    <StagePic url={t.result} alt={madeAlt} progress={null} onZoom={zoom} />
  ) : (
    <StagePic url={place} alt="The picture to reproduce" progress={running ? t.progress : null} onZoom={zoom} />
  );
  const again = async (go: () => Promise<void>) => {
    setSending(true);
    try {
      await go();
    } finally {
      setSending(false);
    }
  };
  const retry = t.status === "failed" || t.status === "cancelled" ? swapRetry(t) : null;
  return (
    <>
      <div className="hd">
        <b>Try {p.no}</b>
        <span className="st">
          <b className="cs-matchtag">{qwen ? QWEN21_NAME : desc ? DESCRIBE_NAME : controlNameOf(t.match)}</b> · {p.when}
        </span>
        <span className="sp" />
        {running || stopped ? (
          <button type="button" className="bp-hbtn" onClick={p.onCancel}>
            {Icon.x(9)} Cancel
          </button>
        ) : t.result ? (
          <>
            <SaveButton urls={[t.result]} />
            <DownloadButton url={t.result} />
            <a className="bp-hbtn" href={t.result} target="_blank" rel="noreferrer">
              {Icon.open(12)} Original
            </a>
          </>
        ) : null}
      </div>
      <div className="st-view with-info">
        <div className="stage">{stage}</div>
        <aside className="st-info cs-side cs-run" aria-label={`Try ${p.no}: its steps`}>
          {!running && !stopped ? (
            <button type="button" className="bp-hbtn st-again" disabled={!place} onClick={p.onUseAgain} title="Put this try's picture, her, references and settings back in the bar. Nothing is spent until you press Generate.">
              {Icon.undo(12)} Use again
            </button>
          ) : null}
          <LiveSteps
            total={t.total ? `≈ ${usd(t.total)}${running ? " so far" : ""}` : null}
            steps={[
              // PC1: the Control's map — the depth map, Skeleton's or Previs's (Previs shows its prompt too)
              ...(depth ? [{ ...liveOf(depth, depth.name, depth.url ? [{ url: depth.url, kind: "image" as const, label: mapLabelOf(t.match === "body" ? "pose" : t.match) }] : []), ...(depth.text ? { text: depth.text, textLabel: "Prompt" } : {}) }] : []),
              // PC7: Blurred depth map (Room only's map) — SAM 3's mask, then her place filled from the room
              ...(room ? [liveOf(room, controlNameOf("body"), room.url ? [{ url: room.url, kind: "image" as const, label: mapLabelOf("body") }] : [])] : []),
              // DS1: the meta prompt the reader was given (its template's words), then what it saw and wrote
              ...(para && t.system ? [{ key: "meta", name: "Meta prompt", line: DESCRIBE_METAS.find((m) => m.value === t.metaName)?.label ?? t.metaName, state: para.state === "reused" ? ("reused" as const) : ("done" as const), text: t.system }] : []),
              ...(para ? [{ ...liveOf(para, "Description", para.state === "waiting" ? [] : sawMedia), text: paraDone ? t.paragraph || null : null }] : []),
              // Describe & generate: the description IS the prompt (shown on the model's step); Character swap puts it in the template
              ...(desc ? [] : [{ key: "prompt", name: "Full prompt", line: qwen ? (t.prompt ? "The realism lines and the swap opening, then the description" : "The realism lines, the swap opening and the description") : t.prompt ? "The template with the description in it" : "The template and the description", state: promptState, text: t.prompt || null }]),
              // CS4: the model that made the picture, with everything it got — its four pictures, the prompt, its settings
              ...(swap ? [{
                ...liveOf(swap, t.maker, swap.state === "waiting" ? [] : sentMedia),
                main: true,
                text: swap.state === "waiting" ? null : t.prompt || null,
                textLabel: "Prompt",
                rows: swap.state === "waiting" ? undefined : swapSettingRows(t.makerSettings),
                open: p.onOpenModel && !qwen && t.prompt && sentMedia.length ? { label: `Open in ${t.maker}`, title: `${t.maker} on its own, with this prompt, these pictures and settings in the bar. Nothing is spent until you press Generate.` } : undefined,
              }] : []),
            ]}
            onOpen={(key) => (key === "swap" && !qwen ? p.onOpenModel?.(t) : undefined)}
            onZoom={zoom ? (url) => zoom(url) : undefined}
          />
          {stopped ? (
            <div className="st-infosec">
              <span className="cs-how">{qwen ? `This try stopped before ${QWEN21_NAME} for a look at its prompt. Generate goes on with it as it is.` : desc ? `This try stopped before ${t.maker} (a setting the bar no longer has). Generate goes on with it as it is.` : "This try stopped before the swap (a setting the bar no longer has). Swap goes on with it as it is."}</span>
              <button type="button" className="bp-gen cs-go" disabled={sending} onClick={() => void again(p.onContinue)}>
                {ToolIcon.swap(14)} {sending ? "Sending…" : descLike ? "Generate" : "Swap"} <span className="pr">{qwen ? usd(estSwapUsd(typeof t.makerSettings.steps === "number" ? t.makerSettings.steps : QWEN21_DEFAULT_STEPS, 1)) : desc ? "" : usd(SWAP_PRICES.swap)}</span>
              </button>
            </div>
          ) : retry ? (
            <div className="st-infosec">
              <span className="cs-how">{t.status === "cancelled" ? cancelledLine(t) : t.failed ? `${t.failed.step.name} didn't work: ${t.failed.reason}` : "This try didn't work."}</span>
              <button type="button" className="bp-gen cs-go" disabled={sending || !place} onClick={() => void again(() => p.onSwapAgain(retry.reuse))}>
                {ToolIcon.again(13)} {sending ? "Sending…" : t.status === "cancelled" ? "Carry on" : "Try again"} <span className="pr">{retry.reuse.paragraph ? "" : "≈ "}{usd(retry.usd)}</span>
              </button>
            </div>
          ) : null}
        </aside>
      </div>
    </>
  );
}

export default function SwapTry(p: SwapTryProps) {
  // DG1: a Describe & generate try is read and changed the same way; K2: Krea 2 too (plus live RunPod GPU progress)
  const stampedModel = readStudioStamp(p.view?.studio)?.model;
  const krea2On = isKrea2Engine(stampedModel);
  const qwen21On = isQwen21Engine(stampedModel);
  const described = isDescribeEngine(stampedModel) || krea2On;
  const t = useMemo(() => (p.view ? swapTryOf(p.view, p.take, readStudioStamp(p.view.studio)?.pictures[0] ?? null, { describe: isDescribeEngine(stampedModel), krea2: krea2On, qwen21: qwen21On }) : null), [p.view, p.take, stampedModel, krea2On, qwen21On]);
  const gpuIds = useMemo(() => ((krea2On || qwen21On) && t?.status === "running" && t.gpuGenId ? [t.gpuGenId] : []), [krea2On, qwen21On, t]);
  const gpuProgressMap = useSwapProgress(gpuIds);
  const gpuProg = t?.gpuGenId ? (gpuProgressMap[t.gpuGenId.toLowerCase()] ?? null) : null;
  const gpuLiveLabel = gpuProg
    ? gpuProg.phase === "sampling" && gpuProg.step !== null && gpuProg.stage_steps
      ? `sampling ${gpuProg.step}/${gpuProg.stage_steps} · ${gpuProg.pct}%`
      : `${gpuProg.phase}${gpuProg.pct > 0 ? ` · ${gpuProg.pct}%` : ""}`
    : null;
  const [pick, setPick] = useState<SwapStepKey>("swap");
  const sentZoom = useSentZoom();
  const [edit, setEdit] = useState<SwapEdit>({});
  // the Swap step's stage: Prompt (true) or Picture
  const [promptOnStage, setPromptOnStage] = useState(false);
  const [sending, setSending] = useState(false);
  // MP1: the Meta prompt's draft (its Instructions and Ask as edited, the Template picked) and Write with this
  const mp = useMetaPrompt(krea2On ? KREA2_ENGINE : described ? DESCRIBE_ENGINE : CHARACTER_SWAP);
  // SS1: a try that stops before the swap opens on the Swap step's prompt (once; then it is the person's pick)
  const [openedStop, setOpenedStop] = useState(false);
  if (t?.status === "stopped" && !openedStop) {
    setOpenedStop(true);
    setPick("swap");
    setPromptOnStage(true);
  }
  // SS1: the labels of the pictures brought into the Swap step's inputs (by url)
  const [labels, setLabels] = useState<ReadonlyMap<string, string>>(() => new Map());

  if (!t) {
    return (
      <>
        <div className="hd">
          <b>Try {p.no}</b>
          <span className="st">{krea2On ? KREA2_NAME : qwen21On ? QWEN21_NAME : described ? DESCRIBE_NAME : SWAP_NAME} · {p.when}</span>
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

  // CS3: a Character swap try is Motion control's way (view and copy only); DS1: Describe & generate too; Krea 2 as below
  if (!krea2On) return <SwapRunTry p={p} t={t} gpuLine={qwen21On ? gpuLiveLabel : null} />;

  const place = t.steps[0].url;
  const refNames = (Array.isArray(p.view?.inputs.refLabels) ? p.view.inputs.refLabels : []).map((l) => (typeof l === "string" ? l : ""));
  // DG3/DG4: a picture Neon saw, named by where Seedream got it ("Image 2 · Bodies sheet", "Image 3 · Outfit …")
  const sentRefs = (Array.isArray(p.view?.inputs.refs) ? p.view.inputs.refs : []).map((u) => (typeof u === "string" ? u : ""));
  const sentName = (url: string) => {
    const k = sentRefs.indexOf(url);
    return k >= 0 ? `Image ${k + 1} · ${refNames[k] || "Reference"}` : "Reference";
  };
  const room = t.steps.find((x) => x.key === "room") ?? null;
  const thumb = (url: string, n: number, title: string, all: readonly string[] = [url]) => (
    <span key={`${url}-${n}`} className="th" {...sentZoom(all.map((u) => ({ url: u, kind: "image" as const })), url, `Open ${title.toLowerCase()} big`)} title={title}>
      <Media url={url} kind="image" />
      <span className="n">{n}</span>
    </span>
  );
  const running = t.status === "running";
  const stopped = t.status === "stopped";
  const change = swapChange(edit, t);
  const paragraph = edit.paragraph ?? t.paragraph;
  const prompt = edit.prompt ?? t.prompt;
  const reset = () => (setEdit({}), mp.setMeta({}));

  const again = async (reuse: SwapReuse) => {
    setSending(true);
    try {
      await p.onSwapAgain(reuse);
      reset();
      setPromptOnStage(false);
    } finally {
      setSending(false);
    }
  };
  const go = async () => {
    setSending(true);
    try {
      await p.onContinue();
    } finally {
      setSending(false);
    }
  };
  // Write with this: Neon alone with the meta prompt as edited (its instructions and ask), the same pictures and
  // settings; its words land in the Result as the draft
  const base = { system: t.system, ask: t.asked };
  const writeWith = (m: { system: string; ask: string }) => {
    if (!place) return;
    const definition = writeAgainDefinition(t.neon, m.ask.trim() !== t.asked.trim() ? m.ask : null, m.system.trim() !== t.system.trim() ? m.system : null);
    void mp.write(m, definition, (text) => setEdit((e) => ({ ...e, paragraph: text })));
  };
  const paraStep = t.steps.find((x) => x.key === "paragraph")!;

  // ── the stage ──
  const liveProgress = gpuProg ? Math.max(0.05, Math.min(1, gpuProg.pct / 100)) : t.progress;
  const pictureStage = (url: string | null, alt: string, wait = false) => <StagePic url={url} alt={alt} progress={wait ? liveProgress : null} onZoom={p.onZoom} />;
  let stage;
  if (pick === "paragraph") {
    const saw = t.neonSaw.length ? t.neonSaw : place ? [place] : [];
    stage = (
      <MetaPromptStep
          onZoom={p.onZoom}
        looks={saw.map((url, i) => ({ url, label: described ? (i === 0 ? "The original" : sentName(url)) : (LOOK_LABELS[i] ?? "") }))}
        matchLine={described ? null : MATCH_LINES[t.match]}
        lines={described ? { looks: saw.length > 1 ? `The original and the pictures sent with it, as ${t.reader} saw them` : `The original ${t.reader} describes`, result: `The prompt ${t.maker} gets, as it is` } : undefined}
        base={base}
        meta={mp.meta}
        onMeta={mp.setMeta}
        writing={mp.writing}
        onWrite={writeWith}
        state={paraStep.state}
        live={running}
        line={paraStep.line}
        result={{ base: t.paragraph, value: paragraph, onChange: (v) => setEdit((e) => ({ ...e, paragraph: v })) }}
      />
    );
  } else if (pick === "swap" && promptOnStage && t.prompt) {
    const names = described ? refNames : sentLabels(t.match);
    const own = new Map(t.sent.flatMap((url, i) => (url ? [[url, names[i] ?? ""] as const] : [])));
    const sentItems = (edit.refs ?? t.sent.filter(Boolean)).map((url) => ({ url, label: own.get(url) ?? labels.get(url) ?? "Added", kind: "image" as const }));
    stage = (
      <SwapPromptView
          onZoom={p.onZoom}
        sent={sentItems}
        inputs={{ id: `swap:${p.view?.id ?? p.no}:${p.take}`, readOnly: running, onChange: (items) => {
          setLabels((m) => new Map([...m, ...items.map((x) => [x.url, x.label] as const)]));
          setEdit((e) => ({ ...e, refs: items.map((x) => x.url) }));
        } }}
        note={stopped ? (krea2On ? "Stopped before Krea 2. Check or edit the prompt, then click Generate." : described ? "Stopped before Seedream. Check her references and the prompt, change them if you like, then Generate." : "Stopped before the swap. Check the pictures and the prompt, change them if you like, then Swap.") : null}
        base={t.prompt}
        value={prompt}
        onChange={(v) => setEdit((e) => ({ ...e, prompt: v }))}
      />
    );
  } else if (pick === "source") stage = pictureStage(place, described ? "The original" : "The picture to reproduce");
  else if (pick === "depth") stage = pictureStage(t.steps[1].url, "The depth map");
  else if (pick === "room") stage = pictureStage(room?.url ?? null, mapLabelOf("body"), running && room?.state !== "done");
  else stage = t.result ? pictureStage(t.result, `${p.characterName ?? "Her"}, remade from the picture`) : pictureStage(place, "The picture to reproduce", running);
  // the Swap step, its prompt written: Picture | Prompt on the stage
  if (pick === "swap" && t.prompt) stage = <StageSwitch prompt={promptOnStage} onPick={setPromptOnStage}>{stage}</StageSwitch>;

  // ── what belongs to the picked step ──
  let below = null;
  if (pick === "depth") {
    below = (
      <div className="st-infosec">
        <button type="button" className={`bp-hbtn st-again${edit.depthAgain ? " on" : ""}`} disabled={running || !t.steps[1].url} onClick={() => setEdit((e) => ({ ...e, depthAgain: e.depthAgain ? undefined : true }))}>
          {ToolIcon.again(12)} Again <span className="pr">{usd(SWAP_PRICES.depth)}</span>
        </button>
      </div>
    );
  } else if (pick === "swap" && (t.result || t.status === "done") && !running && !stopped) {
    // UA1 (12-03, the owner: "just replace the button 'generate again' with 'use again'"): SA1's one-click new take is
    // gone; Use again puts this try's inputs back in the bar, nothing runs
    below = (
      <div className="st-infosec">
        <button type="button" className="bp-hbtn st-again" disabled={!place} onClick={p.onUseAgain} title="Put this try's picture, her, references and settings back in the bar. Nothing is spent until you press Generate.">
          {Icon.undo(12)} Use again
        </button>
      </div>
    );
  } else if (pick === "room" && room) {
    below = (
      <div className="st-infosec">
        <span className="k">Made from</span>
        <span className="cs-sentn">
          {[t.steps[1].url, t.mask].map((u, i) => (u ? thumb(u, i + 1, ["The depth map", "SAM 3: the woman"][i], [t.steps[1].url, t.mask].filter((x): x is string => !!x)) : null))}
        </span>
        <span className="cs-how">SAM 3 finds the woman; her area, a little wider, is filled from the room around it. Seedream gets this map, so her own body fills the room.</span>
      </div>
    );
  }

  // ── the Next row ──
  let next = null;
  if (change) {
    next = (
      <div className="ft st-next cs-next">
        <span className="cs-what">{change.line}</span>
        <span className="sp" />
        <button type="button" className="bp-hbtn" onClick={reset}>
          Put it back
        </button>
        <button type="button" className="bp-gen cs-go" disabled={sending} onClick={() => void again(swapReuse(edit, t))}>
          {ToolIcon.swap(14)} {sending ? "Sending…" : change.button} <span className="pr">{usd(change.usd)}</span>
        </button>
      </div>
    );
  } else if (stopped) {
    next = (
      <div className="ft st-next cs-next">
        <span className="cs-what">{krea2On ? "Stopped before Krea 2. Change the prompt or generate as it is on RTX 5090." : described ? "Stopped before Seedream. Change her references or the prompt, or generate as it is." : "Stopped before the swap. Change the pictures or the prompt, or swap as it is."}</span>
        <span className="sp" />
        <button type="button" className="bp-gen cs-go" disabled={sending} onClick={() => void go()}>
          {ToolIcon.swap(14)} {sending ? "Sending…" : described ? "Generate" : "Swap"} <span className="pr">{usd(krea2On ? estKrea2Usd(typeof p.view?.inputs.steps === "number" ? p.view.inputs.steps : 20) : SWAP_PRICES.swap)}</span>
        </button>
      </div>
    );
  } else if (t.status === "failed" || t.status === "cancelled") {
    const { reuse: kept, usd: cost } = swapRetry(t);
    next = (
      <div className="ft st-next cs-next">
        {t.status === "cancelled" ? <span className="cs-what">{cancelledLine(t)}</span> : <span className="cs-what bad">{t.failed ? `${t.failed.step.name} didn't work: ${t.failed.reason}` : "This try didn't work."}</span>}
        <span className="sp" />
        <button type="button" className="bp-gen cs-go" disabled={sending || !place} onClick={() => void again(kept)}>
          {ToolIcon.again(13)} {sending ? "Sending…" : t.status === "cancelled" ? "Carry on" : "Try again"} <span className="pr">{kept.paragraph ? "" : "≈ "}{usd(cost)}</span>
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="hd">
        <b>Try {p.no}</b>
        <span className="st">
          <b className="cs-matchtag">{krea2On ? KREA2_NAME : described ? DESCRIBE_NAME : controlNameOf(t.match)}</b>
          {gpuLiveLabel ? <span style={{ marginLeft: 8, color: "var(--m-ink-2)" }}>{gpuLiveLabel}</span> : null}
        </span>
        <span className="sp" />
        {running || stopped ? (
          <button type="button" className="bp-hbtn" onClick={p.onCancel}>
            {Icon.x(9)} Cancel
          </button>
        ) : t.result ? (
          <>
            <SaveButton urls={[t.result]} />
            <DownloadButton url={t.result} />
            <a className="bp-hbtn" href={t.result} target="_blank" rel="noreferrer">
              {Icon.open(12)} Original
            </a>
          </>
        ) : null}
      </div>
      <div className="st-view with-info">
        <div className="stage">{stage}</div>
        <aside className="st-info cs-side" aria-label={`Try ${p.no}: its steps`}>
          <div className="cs-steps">
            <div className="cs-shd">
              <span className="k">{t.steps.length} steps</span>
              {t.total ? <span className="v">{`≈ ${usd(t.total)}${running ? " so far" : ""}`}</span> : null}
            </div>
            {t.steps.map((s) => {
              const stepView = krea2On && s.key === "swap" && s.state === "running" && gpuLiveLabel ? { ...s, line: gpuLiveLabel } : s;
              return <StepRow key={s.key} s={stepView} on={s.key === pick} onPick={() => (setPick(s.key), setPromptOnStage(false))} />;
            })}
          </div>
          {below}
        </aside>
      </div>
      {next}
    </>
  );
}
