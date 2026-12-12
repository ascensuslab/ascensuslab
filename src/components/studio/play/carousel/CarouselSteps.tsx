"use client";

// CB5a (2026-12-02 — the owner after trying the Carousel live: "I can't see the process, can't know what the reference
// was even used, if it was used correctly"): a Carousel try's steps, MP1's look (Character swap's Meta prompt step: each
// block a head with one plain line, then its content, the words large). Read from the run as stored
// (lib/studio/carouselSteps.ts):
//   StepsColumn  the side column: "n steps" and the total, one row per step (name; model · count · price, or why), a dot
//                while running / when it failed; on a phone folded to one "Steps · n" row under the grid
//   AskStage     a Gemini step (Meta prompt, Grid meta prompt): 1 Sent (the pictures, named) · 2 Meta prompt (the whole
//                text it was asked) · 3 Answer (in plain words; the raw answer folded)
//   PromptsStage each slide: its tile, the pictures it was sent and its whole prompt, editable in place; changed →
//                Put it back · Make this slide again ≈ $0.028 (one call); a grid's prompt likewise (≈ $0.056)
//   GridStage    a grid: 1 Sent · 2 Prompt (editable, Make this grid again) · 3 The 4K grid, the original
//   CutStage     each grid's four cut slides
//   TakesMark    "↻ n" on a place made again: a tap → its takes, the one picked is in the carousel
// Every picture: a tap → THE lightbox (LB1), over the pictures of that block.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/blueprints/bits";
import { thumbFallback, thumbUrl, type ThumbWidth } from "@/lib/thumb";
import { markedRuns, usd } from "@/lib/studio/characterSwap";
import { CAROUSEL_READ_MODEL } from "@/lib/studio/carouselEngine";
import { priceWords, type CbAsk, type CbCall, type CbPic, type CbStep, type CbStepKey, type PlainReading, type Take } from "@/lib/studio/carouselSteps";
import { ToolIcon } from "../toolIcons";
import { useMediaDrag } from "../source/dragMedia";

/** a picture: a preview at `w` (the original stays for the lightbox) */
export function Pic({ url, w = 400 }: { url: string; w?: ThumbWidth }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(url, w)} onError={thumbFallback} alt="" loading="lazy" draggable={false} {...useMediaDrag(url, "image").props} />;
}

// ── the side column ──────────────────────────────────────────────────────────────────────────────────────────────────
export function StepsColumn({ steps, pick, onPick, total, estimated, running, label }: {
  steps: readonly CbStep[];
  pick: CbStepKey;
  onPick: (k: CbStepKey) => void;
  total: number;
  estimated: boolean;
  running: boolean;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const totalWords = total > 0 ? `${priceWords(total, estimated)}${running ? " so far" : ""}` : "";
  return (
    <aside className={`st-info cs-side cb-side${open ? " open" : ""}`} aria-label={label}>
      <button type="button" className="cb-stfold" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <b>Steps · {steps.length}</b>
        <span className="v">{totalWords}</span>
        <span className="ch">{Icon.chevron(12)}</span>
      </button>
      <div className="cs-steps cb-steps">
        <div className="cs-shd">
          <span className="k">{steps.length} steps</span>
          {totalWords ? <span className="v">{totalWords}</span> : null}
        </div>
        {steps.map((s) => {
          const dot = s.state === "running" ? "run" : s.state === "failed" ? "bad" : null;
          return (
            <button key={s.key} type="button" className={`cs-stp${s.key === pick ? " on" : ""}${s.state === "waiting" || s.state === "skipped" ? " wait" : ""}`} onClick={() => onPick(s.key)} aria-pressed={s.key === pick} data-step={s.key} title={s.line}>
              <span className="th">{s.url ? <Pic url={s.url} w={200} /> : <span className="tx">{ToolIcon.text(14)}</span>}</span>
              <span className="w">
                <b>{s.name}</b>
                <span className={s.state === "failed" ? "bad" : undefined}>{s.line}</span>
              </span>
              {dot ? <span className={`cs-dot ${dot}`} title={dot === "run" ? "Running" : "Didn't work"} /> : null}
            </button>
          );
        })}
      </div>
    </aside>
  );
}

// ── the blocks ───────────────────────────────────────────────────────────────────────────────────────────────────────
function Head({ no, title, line, children }: { no?: number; title: string; line: string; children?: ReactNode }) {
  return (
    <div className="cb-bhd">
      {no ? <span className="cb-bno">{no}</span> : null}
      <b>{title}</b>
      <span className="m">{line}</span>
      {children ? <span className="ctl">{children}</span> : null}
    </div>
  );
}
/** the pictures a call was sent, in the order sent, each named; a tap → the lightbox over them */
export function SentPics({ pics, onZoom, small = false }: { pics: readonly CbPic[]; onZoom: (url: string, pics: readonly CbPic[]) => void; small?: boolean }) {
  if (!pics.length) return <p className="cb-bnote">No pictures recorded for this call yet.</p>;
  return (
    <div className={`cb-looks${small ? " sm" : ""}`} data-sent>
      {pics.map((p, i) => (
        <figure key={`${p.url}-${i}`} className="cb-lk">
          <button type="button" className="pic" data-zoom="" onClick={() => onZoom(p.url, pics)} title={`${p.label} — open it big`} aria-label={`${p.label}, picture ${i + 1} sent`}>
            <Pic url={p.url} w={small ? 200 : 400} />
            <span className="n">{i + 1}</span>
          </button>
          <figcaption>{p.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="bp-hbtn"
      onClick={() => {
        void navigator.clipboard?.writeText(text).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
    >
      {copied ? Icon.check(11) : ToolIcon.copy(12)} {copied ? "Copied" : "Copy"}
    </button>
  );
}
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** a prompt, editable in place: a highlighted copy under a transparent textarea, as tall as its words; the words that
 *  differ from what was sent marked */
export function EditText({ base, value, onChange, label, readOnly = false }: { base: string; value: string; onChange: (v: string) => void; label: string; readOnly?: boolean }) {
  const runs = value === base ? [{ text: value, changed: false }] : markedRuns(base, value);
  return (
    <div className="cb-words">
      <div className="cb-wback" aria-hidden>
        {runs.map((r, i) => (r.changed ? <mark key={i}>{r.text}</mark> : <span key={i}>{r.text}</span>))}
        {"\n"}
      </div>
      <textarea className="cb-wtext" value={value} readOnly={readOnly} spellCheck={false} aria-label={label} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Gemini's answer in plain words */
function Answer({ r }: { r: PlainReading }) {
  return (
    <div className="cb-answer">
      {r.facts.length ? (
        <dl className="cb-facts">
          {r.facts.map((f) => (
            <div key={f.k}>
              <dt>{f.k}</dt>
              <dd>{f.v}</dd>
            </div>
          ))}
          {r.keep.length ? (
            <div>
              <dt>Must stay</dt>
              <dd>
                <ul className="cb-keep">
                  {r.keep.map((k, i) => (
                    <li key={i}>{k}</li>
                  ))}
                </ul>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {r.lines.length ? (
        <div className="cb-lines">
          <div className="cb-ltitle">{r.title}</div>
          <ol>
            {r.lines.map((l, i) => (
              <li key={i}>
                <b>{l.tag}</b>
                <span>{l.text}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

/** a Gemini step: 1 Sent · 2 Meta prompt · 3 Answer */
export function AskStage({ ask, reading, grid, onZoom, model = CAROUSEL_READ_MODEL }: {
  ask: CbAsk; reading: PlainReading | null; grid: boolean; onZoom: (url: string, pics: readonly CbPic[]) => void;
  /** CM1: the reader the run called (its words) */
  model?: string;
}) {
  const busy = ask.state === "running" || ask.state === "waiting";
  return (
    <div className="cb-flow" data-stage={grid ? "gridRead" : "read"}>
      <div className="cb-flowin">
        <section className="cb-blk" aria-label="Sent">
          <Head no={1} title="Sent" line={`The picture ${model} was sent (1536 px on its long side)`} />
          <SentPics pics={ask.pics} onZoom={onZoom} />
        </section>
        <section className="cb-blk" aria-label="Meta prompt">
          <Head no={2} title="Meta prompt" line={`What ${model} was asked, as sent`}>
            {ask.asked ? (
              <>
                <span className="m">{words(ask.asked)} words</span>
                <CopyButton text={ask.asked} />
              </>
            ) : null}
          </Head>
          {ask.asked ? (
            <div className="cb-text" tabIndex={0} data-asked>
              {ask.asked}
            </div>
          ) : (
            <p className="cb-bnote">Written once her picture is in.</p>
          )}
        </section>
        <section className="cb-blk" aria-label="Answer">
          <Head no={3} title="Answer" line={grid ? "What it saw, and the four shots it wrote for the grid" : "What it saw, and the position it wrote for each slide"} />
          {busy ? (
            <div className="cb-wskel">
              <span className="rs-skel" />
              <span className="t">Being read</span>
            </div>
          ) : reading ? (
            <Answer r={reading} />
          ) : (
            <p className={`cb-bnote${ask.state === "failed" ? " bad" : ""}`}>{ask.error ?? (ask.state === "skipped" ? "Not read: the run stopped before it." : "No answer recorded.")}</p>
          )}
          {ask.raw ? (
            <details className="cb-raw">
              <summary>Show the raw answer</summary>
              <pre>{ask.raw}</pre>
            </details>
          ) : null}
        </section>
      </div>
    </div>
  );
}

/** "↻ n" on a place made again: its takes, the one in the carousel ringed; a tap on one puts it in */
export function TakesMark({ takes, on, onPick }: { takes: readonly Take[]; on: string; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (takes.length < 2) return null;
  return (
    <span className="cb-takes" ref={ref}>
      <button type="button" className="cb-tmark" aria-expanded={open} onClick={() => setOpen((o) => !o)} title={`${takes.length} takes — pick the one in the carousel`} data-takes={takes.length}>
        ↻ {takes.length}
      </button>
      {open ? (
        <span className="cb-tmenu" role="menu">
          {takes.map((t) => {
            const pic = t.cut.find(Boolean) ?? t.url;
            return (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={t.id === on}
                className={t.id === on ? "on" : undefined}
                disabled={t.state !== "made"}
                onClick={() => {
                  onPick(t.id);
                  setOpen(false);
                }}
              >
                <span className="th">{pic && t.state === "made" ? <Pic url={pic} w={200} /> : null}</span>
                <span className="w">
                  <b>Take {t.n}</b>
                  <span>{t.id === "original" ? "The first" : t.state === "made" ? "Made again" : t.state === "making" ? "Being made" : "Not made"}</span>
                </span>
                {t.id === on ? Icon.check(12) : null}
              </button>
            );
          })}
        </span>
      ) : null}
    </span>
  );
}

/** one call's row in the Prompts list (a slide, or a grid): its tile, the pictures sent, its prompt editable; changed →
 *  Put it back · Make again */
export function PromptRow({ call, grid, base, value, onChange, onZoom, tile, mark, sending, canMake, onMake, sentence, model, again }: {
  call: CbCall;
  grid: boolean;
  base: string;
  value: string;
  onChange: (v: string) => void;
  onZoom: (url: string, pics: readonly CbPic[]) => void;
  tile: ReactNode;
  mark: ReactNode;
  sending: boolean;
  canMake: boolean;
  onMake: () => void;
  sentence?: string | null;
  /** CM1: the model the call was sent to, as the run says ("Nano Banana 2 · 1K") */
  model: string;
  /** CM1: the remake's model now (the bar's), its price, why it can't go */
  again: { name: string; usd: number; why: string | null };
}) {
  const changed = value.trim() !== base.trim() && !!value.trim();
  return (
    <section className={`cb-prow${grid ? " grid" : ""}`} aria-label={call.tag} data-prompt-row={grid ? `g${call.i}` : `s${call.i}`}>
      <div className="cb-ptile">
        {tile}
        {mark}
      </div>
      <div className="cb-pbody">
        <div className="cb-phd">
          <b>{call.tag}</b>
          <span className="m">{`${model} · 3:4`}</span>
          {sentence ? <span className="s" title={sentence}>{sentence}</span> : null}
        </div>
        <div className="cb-psent">
          <span className="k">Sent</span>
          <SentPics pics={call.pics} onZoom={onZoom} small />
        </div>
        {base || value ? (
          <EditText base={base} value={value} onChange={onChange} label={`${call.tag}: its prompt`} />
        ) : (
          <p className={`cb-bnote${call.state === "failed" ? " bad" : ""}`}>{call.error ?? "Written after the reading."}</p>
        )}
        {changed ? (
          <div className="cb-pft">
            <span className="m">{again.why ?? `${words(value)} words · ${again.name} · nothing is spent until you press`}</span>
            <span className="sp" />
            <button type="button" className="bp-hbtn" onClick={() => onChange(base)}>
              Put it back
            </button>
            <button type="button" className="bp-gen cb-make" disabled={!canMake || sending || !!again.why} onClick={onMake} title={again.why ?? (grid ? `One call to ${again.name} with the same pictures, cut into its four slides; the newest made take goes in the carousel` : `One edit by ${again.name} with the same pictures, 3:4; the newest made take goes in the carousel`)} data-make>
              {ToolIcon.again(13)} {sending ? "Sending…" : grid ? "Make this grid again" : "Make this slide again"} <span className="pr">≈ {usd(again.usd)}</span>
            </button>
          </div>
        ) : (
          <div className="cb-pft quiet">
            <span className="m">{base ? `${words(base)} words · ${grid ? "the grid's prompt as sent" : "as sent"}` : ""}</span>
            <span className="sp" />
            {base ? <CopyButton text={value} /> : null}
          </div>
        )}
      </div>
    </section>
  );
}
