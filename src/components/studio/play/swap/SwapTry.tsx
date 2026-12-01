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
// what it was made from beside it); Neon's row names the match and, when she has no look of her own, says Aria's was
// used; "Sent to Neon" shows the pictures it saw and the template's words; Write again sends Neon's call as it was — a Template
// picked (CSW3's menu) replaces only what Neon is asked; the match's instructions and pictures stay.
// CB2 (2026-12-01, the owner: "after the swap, you put that picture in the carousel"): a finished try's Next row has Use
// in Carousel (the Carousel engine with this result as her picture). CB1's set section is gone.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { DownloadButton, Icon } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { readStudioStamp } from "@/lib/studio/play";
import {
  CHARACTER_SWAP, SWAP_PRICES, markedRuns, swapChange, swapRetry, swapReuse, swapTryOf, usd, writeAgainDefinition,
  type SwapEdit, type SwapReuse, type SwapStep, type SwapStepKey,
} from "@/lib/studio/characterSwap";
import type { RunView } from "@/lib/workflows/types";
import { Media } from "../shared";
import { ToolIcon } from "../toolIcons";
import { pollCall, startCall } from "../calls";
import { useMediaSize } from "../useMediaSize";
import { DEFAULT_LOOK, fillTemplate } from "@/lib/studio/helper";
import { readJson } from "../tools/store";
import { NeonTemplateMenu, PromptTemplateMenu } from "../tools/TemplateMenu";

/** her look as Neon writes her in: the words kept for her (Prompt's look editor), else the recipe's */
const lookOf = (characterId: unknown): string => {
  const looks = readJson("studio-helper:looks:v1") as Record<string, string> | null;
  return (typeof characterId === "string" && looks?.[characterId]) || DEFAULT_LOOK;
};

export type SwapTryProps = {
  no: number;
  take: number;
  view: RunView | undefined;
  characterName: string | null;
  when: string;
  inPictures: (url: string) => boolean;
  onUseAsPicture: (url: string) => void;
  onMakeVideo: (url: string) => void;
  /** a new try with what it reuses; the words for its toast */
  onSwapAgain: (reuse: SwapReuse) => Promise<void>;
  onCancel: () => void;
  /** CB2: the result as her picture in the Carousel engine */
  onUseInCarousel?: (url: string) => void;
};

/** a text on the stage, editable, the words that differ from the try's marked (--m-mark): a highlighted copy under a
 *  transparent textarea (same font, same box) */
export function Words({ base, value, onChange, label }: { base: string; value: string; onChange: (v: string) => void; label: string }) {
  const back = useRef<HTMLDivElement>(null);
  const runs = value === base ? [{ text: value, changed: false }] : markedRuns(base, value);
  return (
    <div className="cs-words">
      <div ref={back} className="cs-wback" aria-hidden>
        {runs.map((r, i) => (r.changed ? <mark key={i}>{r.text}</mark> : <span key={i}>{r.text}</span>))}
        {"\n"}
      </div>
      <textarea
        className="cs-wtext"
        value={value}
        spellCheck={false}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => back.current && (back.current.scrollTop = e.currentTarget.scrollTop)}
      />
    </div>
  );
}

/** a picture on the stage at its own shape; running, at half opacity with a 2 px bar of the steps done (no spinner) */
export function StagePic({ url, alt, progress }: { url: string | null; alt: string; progress: number | null }) {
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
      <span className={`bp-media st-true cs-pic${progress !== null ? " wait" : ""}`} style={{ "--ar": String(size ? size.w / size.h : 9 / 16) } as CSSProperties} role="img" aria-label={alt}>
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
      {dot ? <span className={`cs-dot ${dot}`} title={dot === "run" ? "Running" : "Failed"} /> : null}
    </button>
  );
}

export default function SwapTry(p: SwapTryProps) {
  const t = useMemo(() => (p.view ? swapTryOf(p.view, p.take, readStudioStamp(p.view.studio)?.pictures[0] ?? null) : null), [p.view, p.take]);
  const [pick, setPick] = useState<SwapStepKey>("swap");
  const [edit, setEdit] = useState<SwapEdit>({});
  const [promptOnStage, setPromptOnStage] = useState(false);
  const [writing, setWriting] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  // CSW3: the template picked on Neon's paragraph (what Write again asks) and on the prompt
  const [asked, setAsked] = useState<{ name: string; text: string } | null>(null);
  const [promptTpl, setPromptTpl] = useState<string | null>(null);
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

  const place = t.steps[0].url;
  const room = t.steps.find((x) => x.key === "room") ?? null;
  const thumb = (url: string, n: number, title: string) => (
    <span key={`${url}-${n}`} className="th" title={title}>
      <Media url={url} kind="image" />
      <span className="n">{n}</span>
    </span>
  );
  const running = t.status === "running";
  const change = swapChange(edit, t);
  const paragraph = edit.paragraph ?? t.paragraph;
  const prompt = edit.prompt ?? t.prompt;

  const again = async (reuse: SwapReuse) => {
    setSending(true);
    try {
      await p.onSwapAgain(reuse);
      setEdit({});
      setPromptOnStage(false);
    } finally {
      setSending(false);
    }
  };
  const writeAgain = async () => {
    if (!place || writing) return;
    const id = crypto.randomUUID();
    setWriting(id);
    const why = await startCall({ id, definition: writeAgainDefinition(t.neon, asked?.text ?? null), inputs: {}, note: "Studio · Character swap · Neon's paragraph again", studio: { v: 1, page: "swap-step", model: CHARACTER_SWAP } }, "openrouter");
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
  const pictureStage = (url: string | null, alt: string, wait = false) => <StagePic url={url} alt={alt} progress={wait ? t.progress : null} />;
  const wordsStage = (kind: "paragraph" | "prompt") => (
    <div className="cs-wstage">
      <div className="cs-whd">
        <b>{kind === "paragraph" ? "Neon's paragraph" : "Prompt"}</b>
        <span className="m">{kind === "paragraph" ? "Gemini 4 Neon" : "Seedream 5.5 Edit"}</span>
        <span className="sp" />
        <button type="button" className="bp-hbtn" onClick={() => copy(kind, kind === "paragraph" ? paragraph : prompt)}>
          {copied === kind ? Icon.check(11) : ToolIcon.copy(12)} {copied === kind ? "Copied" : "Copy"}
        </button>
      </div>
      {kind === "paragraph" ? (
        <Words base={t.paragraph} value={paragraph} label="Neon's paragraph" onChange={(v) => setEdit((e) => ({ ...e, paragraph: v }))} />
      ) : (
        <Words base={t.prompt} value={prompt} label="The swap prompt" onChange={(v) => setEdit((e) => ({ ...e, prompt: v }))} />
      )}
      <div className="cs-wft">
        {kind === "paragraph" ? (
          <>
            <span className="m">{paragraph.trim().split(/\s+/).filter(Boolean).length} words</span>
            <span className="sp" />
            <NeonTemplateMenu value={asked?.name ?? null} onPick={(x) => setAsked({ name: x.name, text: fillTemplate(x.text, { look: lookOf(p.view?.inputs.characterId), note: "" }) })} />
            <button type="button" className="bp-hbtn" onClick={() => void writeAgain()} disabled={!!writing || running} title="Neon writes it again from the picture; you read it, then Swap again">
              {ToolIcon.again(12)} {writing ? "Writing…" : "Write again"} <span className="pr">≈ {usd(SWAP_PRICES.neon)}</span>
            </button>
          </>
        ) : (
          <>
            <span className="m">Sent to Seedream as written</span>
            <span className="sp" />
            <PromptTemplateMenu
              value={promptTpl}
              onPick={(x) => {
                setPromptTpl(x.name);
                setEdit((e) => ({ ...e, prompt: x.prompt }));
              }}
            />
            <button type="button" className="bp-hbtn" onClick={() => setPromptOnStage(false)}>
              Done
            </button>
          </>
        )}
      </div>
    </div>
  );
  let stage;
  if (pick === "paragraph" && (t.paragraph || paragraph)) stage = wordsStage("paragraph");
  else if (pick === "swap" && promptOnStage) stage = wordsStage("prompt");
  else if (pick === "source") stage = pictureStage(place, "The picture to reproduce");
  else if (pick === "depth") stage = pictureStage(t.steps[1].url, "The depth map");
  else if (pick === "room") stage = pictureStage(room?.url ?? null, "The room-only depth map", running && room?.state !== "done");
  else if (pick === "paragraph") stage = pictureStage(place, "The picture to reproduce", running);
  else stage = t.result ? pictureStage(t.result, `${p.characterName ?? "Her"}, remade from the picture`) : pictureStage(place, "The picture to reproduce", running);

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
  } else if (pick === "paragraph") {
    const saw = t.neonSaw.length ? t.neonSaw : place ? [place] : [];
    below = (
      <>
        <div className="st-infosec">
          <span className="k">Sent to Neon</span>
          <span className="cs-sentn">
            {saw.map((u, i) => thumb(u, i + 1, ["The picture", "Her bust, grey", "Her body, grey"][i] ?? ""))}
            <span className="cs-look">{t.match === "body" ? "Body match" : "Pose match"}</span>
          </span>
        </div>
        <div className="st-infosec st-infoprsec">
          <span className="k">{asked ? `Write again asks · ${asked.name}` : "It was asked"}</span>
          <p className="st-infoprompt" tabIndex={0}>
            {asked?.text ?? t.asked}
          </p>
        </div>
        <div className="st-infosec st-infoprsec">
          <span className="k">Its instructions</span>
          <p className="st-infoprompt cs-system" tabIndex={0}>
            {t.system}
          </p>
        </div>
      </>
    );
  } else if (pick === "swap") {
    below = (
      <>
        {t.sent.some(Boolean) ? (
          <div className="st-infosec">
            <span className="k">Sent with it</span>
            <span className="st-infopics cs-sent">
              {t.sent.map((u, i) => (u ? thumb(u, i + 1, [t.match === "body" ? "The room-only depth map" : "The depth map", "Her face", "Her bust, grey", "Her body, grey"][i] ?? "") : null))}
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

  // ── the Next row ──
  let next = null;
  if (change) {
    next = (
      <div className="ft st-next cs-next">
        <span className="cs-what">{change.line}</span>
        <span className="sp" />
        <button type="button" className="bp-hbtn" onClick={() => (setEdit({}), setPromptOnStage(false), setPromptTpl(null))}>
          Put it back
        </button>
        <button type="button" className="bp-gen cs-go" disabled={sending} onClick={() => void again(swapReuse(edit, t))}>
          {ToolIcon.swap(14)} {sending ? "Sending…" : change.button} <span className="pr">{usd(change.usd)}</span>
        </button>
      </div>
    );
  } else if (t.status === "failed" || t.status === "cancelled") {
    const { reuse: kept, usd: cost } = swapRetry(t);
    next = (
      <div className="ft st-next cs-next">
        <span className="cs-what bad">{t.failed ? `${t.failed.step.name} failed: ${t.failed.reason}` : "Cancelled."}</span>
        <span className="sp" />
        <button type="button" className="bp-gen cs-go" disabled={sending || !place} onClick={() => void again(kept)}>
          {ToolIcon.again(13)} {sending ? "Sending…" : "Try it again"} <span className="pr">{kept.paragraph ? "" : "≈ "}{usd(cost)}</span>
        </button>
      </div>
    );
  } else if (t.result) {
    next = (
      <div className="ft st-next">
        <span className="m">Next</span>
        <button type="button" className="bp-hbtn" onClick={() => p.onUseAsPicture(t.result!)}>
          {p.inPictures(t.result) ? (
            <>
              {Icon.check(12)} In the pictures
            </>
          ) : (
            <>
              {Icon.plus(12)} Use as a picture
            </>
          )}
        </button>
        {p.onUseInCarousel ? (
          <button type="button" className="bp-hbtn" onClick={() => p.onUseInCarousel?.(t.result!)} title="This result as her picture in the Carousel: her positions from it">
            {Icon.image(13)} Use in Carousel
          </button>
        ) : null}
        <button type="button" className="bp-hbtn" onClick={() => p.onMakeVideo(t.result!)}>
          {Icon.film(13)} Make a video with Wan 3.0 Prime
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="hd">
        <b>Try {p.no}</b>
        <span className="st">
          Character swap{p.characterName ? ` · ${p.characterName}` : ""} · {p.when}
        </span>
        <span className="sp" />
        {running ? (
          <button type="button" className="bp-hbtn" onClick={p.onCancel}>
            {Icon.x(9)} Cancel
          </button>
        ) : t.result ? (
          <>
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
