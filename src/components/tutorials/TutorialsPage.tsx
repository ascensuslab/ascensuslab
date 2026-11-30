"use client";

// Tutorials (TU1, 2026-11-30 — Bartolic: "showcase the full aria video pipeline with full example exact input/outputs
// prompts and references and every step and every model every parameter"). One approved run, step by step: what went
// in (the pictures in the order they were sent), the model and every setting, the prompt word for word, and what came
// out. Read-only: nothing here runs or spends. The data: src/lib/tutorials/*.ts.
// Every tutorial on ONE page, one after the other (Bartolic, 2026-11-30: "this needs to all be displayed on one page no
// switching tabs"). Desktop: the title row, then the index on the left (a group per tutorial, a jump to each step) and
// one scrolling column (per tutorial: the result and her pictures, then a panel per step). Phone (≤ 700): the strip
// names the page; the index is left out and everything stacks.

import { useRef, useState, type ReactNode } from "react";
import { TUTORIALS } from "@/lib/tutorials";
import type { TutItem, TutMedia, TutStep, TutText, Tutorial } from "@/lib/tutorials/types";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { Icon } from "@/components/blueprints/bits";

const money = (usd: number) => (usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(usd < 1 ? 3 : 2)}`);
const took = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
const sizeOf = (m: TutMedia) =>
  [m.w && m.h ? `${m.w}×${m.h}` : "", m.seconds ? `${m.seconds.toFixed(1)} s` : "", m.fps ? `${m.fps} fps` : ""].filter(Boolean).join(" · ");

export default function TutorialsPage() {
  const main = useRef<HTMLElement>(null);
  const first = TUTORIALS[0];
  const [at, setAt] = useState(first ? `${first.id}:result` : "");
  if (!first) return null;
  const go = (key: string) => {
    setAt(key);
    main.current?.querySelector(`[data-sec="${key}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const steps = TUTORIALS.reduce((n, t) => n + t.steps.length, 0);
  return (
    <div className="tu">
      <header className="tu-head">
        <h1 className="t">Tutorials</h1>
        <span className="meta">{`${TUTORIALS.map((t) => t.name).join(" · ")} · ${steps} steps`}</span>
        <span className="sp" />
      </header>
      <div className="tu-body">
        <nav className="tu-side" aria-label="Steps">
          {TUTORIALS.map((t) => (
            <div key={t.id} className="grp">
              <div className="gl">{t.name}</div>
              <button type="button" className={at === `${t.id}:result` ? "on" : ""} onClick={() => go(`${t.id}:result`)}>
                <span className="n">{Icon.reel(12)}</span>
                <span className="tx">
                  <span className="l">The result</span>
                  <span className="s">{`${t.source.kind === "video" ? "Reel" : "Picture"}, result, her pictures`}</span>
                </span>
              </button>
              {t.steps.map((s, i) => (
                <button key={s.key} type="button" className={at === `${t.id}:${s.key}` ? "on" : ""} onClick={() => go(`${t.id}:${s.key}`)}>
                  <span className="n">{i + 1}</span>
                  <span className="tx">
                    <span className="l">{s.title}</span>
                    <span className="s">{s.model ? s.model.name : s.tool}</span>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <main className="tu-main" ref={main}>
          {TUTORIALS.map((t) => (
            <div key={t.id} className="tu-one">
              <Result t={t} />
              {t.steps.map((s, i) => (
                <StepView key={s.key} tid={t.id} step={s} n={i + 1} />
              ))}
            </div>
          ))}
        </main>
      </div>
    </div>
  );
}

// ── the top: the reel, the video, her pictures, the totals ─────────────────────────────────────────────────────────
function Result({ t }: { t: Tutorial }) {
  return (
    <section className="tu-sec tu-top" data-sec={`${t.id}:result`}>
      <div className="tu-sec-h">
        <h2>{t.name}</h2>
        <span className="sp" />
        <span className="meta">{`${t.steps.length} steps · ${money(t.total.usd)} · ${t.total.minutes} min`}</span>
      </div>
      <div className="tu-pair">
        <Media m={t.source} big />
        <span className="arr" aria-hidden>{Icon.arrow(16)}</span>
        <Media m={t.result} big />
      </div>
      <div className="tu-lab">Her pictures (the character&apos;s, sent as they are)</div>
      <div className="tu-strip">
        {t.refs.map((m) => (
          <Media key={m.url} m={m} />
        ))}
      </div>
      <p className="tu-line">{`${t.example.reel} · ${t.example.handle} · ${t.example.date} · run ${t.example.run}`}</p>
    </section>
  );
}

// ── one step ───────────────────────────────────────────────────────────────────────────────────────────────────────
function StepView({ tid, step, n }: { tid: string; step: TutStep; n: number }) {
  const media = (xs: TutItem[]) => xs.filter((x): x is TutMedia => x.kind !== "text");
  const texts = (xs: TutItem[]) => xs.filter((x): x is TutText => x.kind === "text");
  const inM = media(step.inputs);
  const outM = media(step.outputs);
  return (
    <section className="tu-sec tu-step" data-sec={`${tid}:${step.key}`}>
      <div className="tu-sec-h">
        <span className="num">{n}</span>
        <h2>{step.title}</h2>
        <span className="sp" />
        {step.usd ? <span className="meta">{money(step.usd)}</span> : null}
        {step.took ? <span className="meta">{took(step.took)}</span> : null}
      </div>
      <p className="tu-why">{step.why}</p>

      <div className="tu-flow">
        <div className="col">
          <div className="tu-lab">In</div>
          {inM.length ? (
            <div className="tu-strip">
              {inM.map((m, i) => (
                <Media key={`${m.url}-${i}`} m={m} />
              ))}
            </div>
          ) : null}
          {texts(step.inputs).map((x) => (
            <TextBlock key={x.label} x={x} />
          ))}
        </div>
        <span className="arr" aria-hidden>{Icon.arrow(16)}</span>
        <div className="col">
          <div className="tu-lab">Out</div>
          {outM.length ? (
            <div className="tu-strip">
              {outM.map((m, i) => (
                <Media key={`${m.url}-${i}`} m={m} />
              ))}
            </div>
          ) : null}
          {texts(step.outputs).map((x) => (
            <TextBlock key={x.label} x={x} />
          ))}
        </div>
      </div>

      <div className="tu-do">
        <div className="tu-set">
          <div className="tu-lab">{step.model ? "Model" : "Tool"}</div>
          <dl>
            {step.model ? (
              <>
                <dt>Model</dt>
                <dd>{step.model.name}</dd>
                <dt>Id</dt>
                <dd>
                  <code>{step.model.id}</code>
                </dd>
                <dt>Through</dt>
                <dd>{step.model.provider}</dd>
              </>
            ) : (
              <>
                <dt>Tool</dt>
                <dd>{step.tool}</dd>
              </>
            )}
            {step.settings.map((s) => (
              <Row key={s.name} k={s.name} v={s.value} note={s.note} />
            ))}
          </dl>
        </div>
        {step.prompt ? <TextBlock x={{ kind: "text", label: "Prompt, word for word", text: step.prompt }} tall /> : null}
      </div>

      <div className="tu-hand">
        <span className="k">By hand</span>
        <span>{step.byHand}</span>
      </div>
      {step.check ? (
        <div className="tu-hand">
          <span className="k">Check</span>
          <span>{step.check}</span>
        </div>
      ) : null}
      {step.note ? <p className="tu-line">{step.note}</p> : null}
    </section>
  );
}

function Row({ k, v, note }: { k: string; v: string; note?: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>
        <code>{v}</code>
        {note ? <span className="note">{note}</span> : null}
      </dd>
    </>
  );
}

// ── a picture or a video (the original on a click) ─────────────────────────────────────────────────────────────────
function Media({ m, big }: { m: TutMedia; big?: boolean }) {
  let body: ReactNode;
  if (m.kind === "video") body = <video src={m.url} controls playsInline loop muted preload="metadata" />;
  else
    body = (
      <a href={m.url} target="_blank" rel="noreferrer" title="Open the original">
        <img src={thumbUrl(m.url, 400)} alt={m.label} loading="lazy" onError={thumbFallback} />
      </a>
    );
  const size = sizeOf(m);
  return (
    <figure className={`tu-media${big ? " big" : ""}${m.checker ? " checker" : ""}`}>
      <div className="box" style={m.w && m.h ? { aspectRatio: `${m.w} / ${m.h}` } : undefined}>
        {body}
      </div>
      <figcaption>
        <span className="l">{m.label}</span>
        {size ? <span className="s">{size}</span> : null}
      </figcaption>
    </figure>
  );
}

// ── a long text: the prompt or Neon's answer, with Copy ────────────────────────────────────────────────────────────
function TextBlock({ x, tall }: { x: TutText; tall?: boolean }) {
  // a short line ("from step 5", the trim's size) is a line, not a box to copy
  if (!x.json && !x.text.includes("\n") && x.text.length < 80)
    return (
      <div className="tu-ref">
        <span className="l">{x.label}</span>
        <span>{x.text}</span>
      </div>
    );
  return <LongText x={x} tall={tall} />;
}

function LongText({ x, tall }: { x: TutText; tall?: boolean }) {
  const [copied, setCopied] = useState(false);
  const pre = useRef<HTMLPreElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(x.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // the clipboard refused: select the text so a ⌘C takes it
      const r = document.createRange();
      if (pre.current) {
        r.selectNodeContents(pre.current);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(r);
      }
    }
  };
  const words = x.text.trim().split(/\s+/).length;
  return (
    <div className={`tu-text${tall ? " tall" : ""}`}>
      <div className="hd">
        <span className="l">{x.label}</span>
        <span className="s">{x.json ? "JSON" : `${words} words`}</span>
        <span className="sp" />
        <button type="button" className="tu-quiet" onClick={() => void copy()}>
          {copied ? Icon.check(12) : null}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre ref={pre}>{x.text}</pre>
    </div>
  );
}
