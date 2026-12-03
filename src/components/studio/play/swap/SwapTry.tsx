"use client";

// A Character swap try on the Output card (CSW1, 2026-12-01 — the handoff's section 4 "The try", "Changing a step", and
// section 9): the header (Try n · Character swap · her · when; Download and Original, or Cancel while it runs), the stage
// showing the picked step, the side column (Use again · "4 steps" and the total · the step rows · what went into the
// picked step) and the Next row. A change is a draft on this try: the moment something differs the Next row says what
// changed and what runs again, with Put it back and the black Swap again (a new try; this one stays as it was). Write
// again pays Neon alone and puts its words in the draft. Running: no spinner — the picture at half opacity with a bar
// filled by the share of steps done, the running step's amber dot. Failed: the step's red dot and its reason, and the
// Next row's "Try it again" runs only what did not finish.
// CSW3: the Template menu on Neon's paragraph (the helper templates: what Write again asks) and on the prompt (the
// Studio's prompt templates: the prompt's draft), tools/TemplateMenu.tsx.
// CSW6: a Body match try has a fifth step, Room only (SAM 3's mask and the room-only depth map, shown on the stage and
// what it was made from beside it); Neon's row names the match and, when she has no look of her own, says none was
// used; "Sent to Neon" shows the pictures it saw and the template's words; Write again sends Neon's call as it was — a Template
// picked (CSW3's menu) replaces only what Neon is asked; the match's instructions and pictures stay.
// CB2 (2026-12-01, the owner: "after the swap, you put that picture in the carousel"): a finished try's Next row has Use
// in Carousel (the Carousel engine with this result as her picture). CB1's set section is gone.
// MP1 (2026-12-02): the Meta prompt step is a flow on the stage (MetaPromptStep: Looks at · Meta prompt · Result, all
// large and editable; Write with this after the meta prompt changed); the Swap step's prompt is on the stage behind
// Picture | Prompt. "Sent to Neon", "It was asked", "Its instructions", the prompt's side box and the bare Write again
// are gone: the side column holds the step rows.

import { useMemo, useRef, useState, type CSSProperties } from "react";
import { DownloadButton, Icon } from "@/components/blueprints/bits";
import { SaveButton } from "../session/SaveTries";
import { readStudioStamp } from "@/lib/studio/play";
import {
  CHARACTER_SWAP, SWAP_PRICES, cancelledLine, markedRuns, swapChange, swapRetry, swapReuse, swapTryOf, usd, writeAgainDefinition,
  type SwapEdit, type SwapReuse, type SwapStep, type SwapStepKey,
} from "@/lib/studio/characterSwap";
import { MATCH_WORDS } from "@/lib/characterSwap/templates";
import { swapTemplateName } from "@/lib/studio/helper";
import { DESCRIBE_ENGINE, DESCRIBE_NAME, isDescribeEngine } from "@/lib/studio/describeEngine";
import type { RunView } from "@/lib/workflows/types";
import { Media, zoomProps } from "../shared";
import { ToolIcon } from "../toolIcons";
import { useMediaSize } from "../useMediaSize";
import { LOOK_LABELS, MATCH_LINES, MetaPromptStep, StageSwitch, SwapPromptView, sentLabels, useMetaPrompt } from "./MetaPromptStep";

export type SwapTryProps = {
  no: number;
  take: number;
  view: RunView | undefined;
  characterName: string | null;
  when: string;
  /** a new try with what it reuses; the words for its toast */
  onSwapAgain: (reuse: SwapReuse) => Promise<void>;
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

export default function SwapTry(p: SwapTryProps) {
  // DG1: a Describe & generate try is read and changed the same way (its own step names, her references, Neon's prompt)
  const described = isDescribeEngine(readStudioStamp(p.view?.studio)?.model);
  const t = useMemo(() => (p.view ? swapTryOf(p.view, p.take, readStudioStamp(p.view.studio)?.pictures[0] ?? null, { describe: described }) : null), [p.view, p.take, described]);
  const [pick, setPick] = useState<SwapStepKey>("swap");
  const [edit, setEdit] = useState<SwapEdit>({});
  // the Swap step's stage: Prompt (true) or Picture
  const [promptOnStage, setPromptOnStage] = useState(false);
  const [sending, setSending] = useState(false);
  // MP1: the Meta prompt's draft (its Instructions and Ask as edited, the Template picked) and Write with this
  const mp = useMetaPrompt(described ? DESCRIBE_ENGINE : CHARACTER_SWAP);
  const [promptTpl, setPromptTpl] = useState<string | null>(null);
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
          <span className="st">{described ? DESCRIBE_NAME : "Character swap"} · {p.when}</span>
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

  const place = t.steps[0].url;
  const templateName = typeof p.view?.inputs.templateName === "string" ? p.view.inputs.templateName : "";
  const refNames = (Array.isArray(p.view?.inputs.refLabels) ? p.view.inputs.refLabels : []).map((l) => (typeof l === "string" ? l : ""));
  // DG3/DG4: a picture Neon saw, named by where Seedream got it ("Image 2 · Bodies sheet", "Image 3 · Outfit …")
  const sentRefs = (Array.isArray(p.view?.inputs.refs) ? p.view.inputs.refs : []).map((u) => (typeof u === "string" ? u : ""));
  const sentName = (url: string) => {
    const k = sentRefs.indexOf(url);
    return k >= 0 ? `Image ${k + 1} · ${refNames[k] || "Reference"}` : "Reference";
  };
  const room = t.steps.find((x) => x.key === "room") ?? null;
  const thumb = (url: string, n: number, title: string) => (
    <span key={`${url}-${n}`} className="th" title={title}>
      <Media url={url} kind="image" />
      <span className="n">{n}</span>
    </span>
  );
  const running = t.status === "running";
  const stopped = t.status === "stopped";
  const change = swapChange(edit, t);
  const paragraph = edit.paragraph ?? t.paragraph;
  const prompt = edit.prompt ?? t.prompt;
  const reset = () => (setEdit({}), mp.setMeta({}), setPromptTpl(null));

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
  const pictureStage = (url: string | null, alt: string, wait = false) => <StagePic url={url} alt={alt} progress={wait ? t.progress : null} onZoom={p.onZoom} />;
  let stage;
  if (pick === "paragraph") {
    const saw = t.neonSaw.length ? t.neonSaw : place ? [place] : [];
    stage = (
      <MetaPromptStep
          onZoom={p.onZoom}
        looks={saw.map((url, i) => ({ url, label: described ? (i === 0 ? "The original" : sentName(url)) : (LOOK_LABELS[i] ?? "") }))}
        matchLine={described ? null : MATCH_LINES[t.match]}
        lines={described ? { looks: saw.length > 1 ? "The original and the pictures sent with it, as Gemini 4 Neon saw them" : "The original Gemini 4 Neon describes", result: "The prompt Seedream 5.5 Edit gets, as it is" } : undefined}
        base={base}
        template={described ? (templateName || null) : swapTemplateName(t.match)}
        characterId={p.view?.inputs.characterId}
        runLook={p.view?.inputs.look}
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
    const names = described ? refNames : sentLabels(t.match === "body");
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
        note={stopped ? (described ? "Stopped before Seedream. Check her references and the prompt, change them if you like, then Generate." : "Stopped before the swap. Check the pictures and the prompt, change them if you like, then Swap.") : null}
        base={t.prompt}
        value={prompt}
        onChange={(v) => setEdit((e) => ({ ...e, prompt: v }))}
        template={promptTpl}
        onTemplate={(x) => {
          setPromptTpl(x?.name ?? null);
          setEdit((e) => ({ ...e, prompt: x?.prompt }));
        }}
      />
    );
  } else if (pick === "source") stage = pictureStage(place, described ? "The original" : "The picture to reproduce");
  else if (pick === "depth") stage = pictureStage(t.steps[1].url, "The depth map");
  else if (pick === "room") stage = pictureStage(room?.url ?? null, "The room-only depth map", running && room?.state !== "done");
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
    // SA1 (12-02, the owner: "how can I remake the swap?"): one click, the same pictures and prompt, a new take
    below = (
      <div className="st-infosec">
        <button type="button" className="bp-hbtn st-again" disabled={sending || !place} onClick={() => void again(swapReuse({ again: true }, t))} title={`The same pictures and prompt, a new take. ${described ? "Only Seedream" : "Only the swap"} runs again.`}>
          {ToolIcon.swap(12)} {sending ? "Sending…" : described ? "Generate again" : "Swap again"} <span className="pr">{usd(SWAP_PRICES.swap)}</span>
        </button>
      </div>
    );
  } else if (pick === "room" && room) {
    below = (
      <div className="st-infosec">
        <span className="k">Made from</span>
        <span className="cs-sentn">
          {[t.steps[1].url, t.mask].map((u, i) => (u ? thumb(u, i + 1, ["The depth map", "SAM 3: the woman"][i]) : null))}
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
        <span className="cs-what">{described ? "Stopped before Seedream. Change her references or the prompt, or generate as it is." : "Stopped before the swap. Change the pictures or the prompt, or swap as it is."}</span>
        <span className="sp" />
        <button type="button" className="bp-gen cs-go" disabled={sending} onClick={() => void go()}>
          {ToolIcon.swap(14)} {sending ? "Sending…" : described ? "Generate" : "Swap"} <span className="pr">{usd(SWAP_PRICES.swap)}</span>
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
          <b className="cs-matchtag">{described ? (templateName || DESCRIBE_NAME) : MATCH_WORDS[t.match].name}</b>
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
            {t.steps.map((s) => (
              <StepRow key={s.key} s={s} on={s.key === pick} onPick={() => (setPick(s.key), setPromptOnStage(false))} />
            ))}
          </div>
          {below}
        </aside>
      </div>
      {next}
    </>
  );
}
