"use client";

// EP2 (2026-12-13, docs/changes/2026-12-13-engine-prompt-ep1.md — the owner: "before generate it should also show what
// is going in the actual happywan model, the control the prompt the references everything on one popup screen just like
// we have the popup on the depth map and this kinda design should be also on regular models too"): the Inputs button
// beside Generate and its popup — on the popup glass of the Control list (the reel's preview at its top): what drives
// it, every reference with its tag in the order the model gets them (one made during the run says so; a click opens
// the Lightbox), the prompt word for word as the model reads its tags, the settings. Nothing is sent from here. One
// component for a plain model and an engine (lib/studio/sentView.ts builds what it shows).

import { useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { promptParts, wordsOf, type SentView } from "@/lib/studio/sentView";
import { Media, type SentPic } from "../shared";

/** an eye (12 px stroke) */
const eye = (n = 13) => (
  <svg width={n} height={n} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
    <circle cx="8" cy="8" r="2" />
  </svg>
);

export default function SentPop({ view, price, onOpen }: { view: SentView | null; price: string | null; onOpen: (list: readonly SentPic[], url: string) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const v = view;
  // a click opens THE Lightbox over the popup's pictures and videos, ← → through them (LB2's sent list)
  const big = (url: string) =>
    v && onOpen(v.refs.flatMap((r) => (r.kind === "audio" ? [] : [{ url: r.url, kind: r.kind, label: r.made ?? r.label ?? r.tag, from: r.tag }])), url);
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="bp-hbtn sp-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={!v}
        onClick={() => setOpen((o) => !o)}
        title={v ? `Everything ${v.model} gets from this Generate: the prompt as sent, every reference, the settings` : "Reading the model"}
      >
        {eye()}
        Inputs
      </button>
      <AnchoredPop anchor={btn} open={open && !!v} onClose={() => setOpen(false)} align="right" className="sp-pop" role="dialog" label="What goes to the model">
        {v ? (
          <>
            <div className="sp-hd">
              <b>{v.model}</b>
              {price ? <span className="pr">{price}</span> : null}
            </div>
            {v.control ? (
              <div className="sp-ctl">
                {/* CS3: an engine's Control shows a clip (Motion control) or a still picture (Character swap) */}
                {v.control.preview && "image" in v.control.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={v.control.preview.image} src={v.control.preview.image} alt="" aria-hidden />
                ) : v.control.preview ? (
                  <video key={v.control.preview.src} src={v.control.preview.src} poster={v.control.preview.poster} autoPlay muted loop playsInline preload="auto" aria-hidden />
                ) : null}
                <div className="w">
                  <span className="l">Control</span>
                  <b>{v.control.label}</b>
                  <span className="s">{v.control.says}</span>
                </div>
              </div>
            ) : null}
            <section className="sp-sec" aria-label="References">
              <div className="sp-l">
                References <span className="n">{v.refs.length}</span>
              </div>
              {v.refs.length ? (
                <div className="sp-grid">
                  {v.refs.map((r, i) => (
                    <div key={`${r.tag}:${r.url}:${i}`} className={`sp-ref${r.made ? " made" : ""}`} title={r.made ?? r.label ?? r.tag}>
                      {r.kind === "audio" ? (
                        <span className="snd" aria-hidden>
                          ♪
                        </span>
                      ) : (
                        <button type="button" className="m" onClick={() => big(r.url)} aria-label={`See ${r.tag || "it"} bigger`}>
                          <Media url={r.url} kind={r.kind} />
                        </button>
                      )}
                      {r.tag ? <span className="at">{r.tag}</span> : null}
                      {/* a file made during the run: a short mark on the tile, the whole sentence on hover (the Control above names it) */}
                      {r.made ? <span className="mk">Made in the run</span> : r.label ? <span className="mk">{r.label}</span> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="sp-none">None</div>
              )}
            </section>
            <section className="sp-sec" aria-label="Prompt">
              <div className="sp-l">
                Prompt {v.prompt.trim() ? <span className="n">{wordsOf(v.prompt)} words</span> : null}
              </div>
              {v.prompt.trim() ? (
                <div className="sp-prompt">
                  {promptParts(v.prompt, v.later).map((p, i) => (p.later ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
                </div>
              ) : !v.later.length ? (
                <div className="sp-none">No prompt</div>
              ) : null}
              {/* ET2: a word written in during the run ({scene}), or the whole prompt (Seedance creative: Neon's, no token) */}
              {v.later.map((l) => (
                <div key={l.token || l.says} className="sp-n">
                  {l.token ? <mark>{l.token}</mark> : null} {l.says}
                </div>
              ))}
            </section>
            {v.settings.length ? (
              <section className="sp-sec" aria-label="Settings">
                <div className="sp-l">Settings</div>
                <dl className="sp-sets">
                  {v.settings.map((r) => (
                    <div key={r.label} className="r">
                      <dt>{r.label}</dt>
                      <dd>{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
            {v.notes.map((n) => (
              <div key={n} className="sp-n">
                {n}
              </div>
            ))}
          </>
        ) : null}
      </AnchoredPop>
    </>
  );
}
