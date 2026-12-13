"use client";

// CS3 (2026-12-13, the owner: "it's important that you see the progress like when the depth map is generated … when the
// full prompt is generated … once the final generation is done, we also have the option to see all the intermediate
// steps. But not edit them … you can see them, you can copy them"; 12:25Z: "we see all the steps, we see what was used,
// how, the kind of timeline of the event … and it should be in real time"): an engine try's steps as they happen, ONE
// list for every engine (Character swap first; Motion control and Seedance creative map their runs to the same shape).
// Each step: a mark (✓ done, pulsing amber running, grey ring waiting, failed), its name, one line (the model, its price,
// how long it ran or is running, or why it failed), what it used or made (pictures and videos that open in the shared
// Lightbox; a video shows its still with a play mark) and what it wrote (read in place in a small scrolling box, Copy).
// Nothing here changes or runs a step. A PURE view, free of any engine: the engine maps its run to `LiveStep`s.
// LS3 (12-13 12:47Z, the owner: "it's not very useful that you show prompts in a very small box … there should be a prompt
// and then show prompt, and it should be expanded into a big version … the most important thing is the last generation,
// the model that is actually used … a clear view of what's been inputted to that model … click a button from there and
// it will take us to that model, standalone model with those inputs"): a text reads as two lines with Show and Copy —
// Show opens it big (BigText); the model step (`main`) stands out and carries "Open in <model>" (`open` → `onOpen`).
// LS3b (13:29Z, the owner: "The show prompt, I think, should also show the references used there"): the big view shows
// the step's pictures and videos above its words, numbered per kind as the prompt names them (img1 …, vid1 …);
// a tap opens it in the Lightbox. LS3d (13:40Z: "is it possible we also have like image tags in this?"): in the big view's
// words each reference ("Image 1", "@Image1", "[img1]" — lib/studio/tags.ts) reads as the composer's tag chip: its still
// and img1 / vid1; a tap opens that picture in the Lightbox. A place with no reference of that number stays as written.

import { Icon } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { Elapsed, Media } from "../shared";
import { ToolIcon } from "../toolIcons";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { liveUsd, tookOf, type LiveMedia, type LiveStep, type LiveStepState } from "@/lib/studio/liveSteps";
import { tagsIn } from "@/lib/studio/tags";
import "./liveSteps.css";

export type { LiveMedia, LiveRow, LiveStep, LiveStepState } from "@/lib/studio/liveSteps";
export { liveUsd, tookOf } from "@/lib/studio/liveSteps";

const MARK_WORDS: Record<LiveStepState, string> = { done: "Done", reused: "Done", running: "Running", waiting: "Waiting", failed: "Didn't work" };

/** copy a step's text whole (a toast says so) */
async function copyText(text: string, name: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast({ kind: "ok", title: `${name} copied` });
  } catch {
    toast({ kind: "err", title: "Not copied", detail: "The browser did not allow it." });
  }
}
const wordsIn = (t: string): number => (t.trim() ? t.trim().split(/\s+/).length : 0);
/** "Full prompt" → "full prompt" (the first letter only: "Neon" stays) */
const lowerFirst = (t: string): string => (t ? t[0].toLowerCase() + t.slice(1) : t);

/** "img1", "vid2": each picture or video numbered within its kind, in the order sent — the composer's one tag form (LS3d:
 *  the same words as the chips in the text) */
const refNamesOf = (media: readonly LiveMedia[]): string[] => {
  const seen = { image: 0, video: 0 };
  return media.map((m) => `${m.kind === "video" ? "vid" : "img"}${++seen[m.kind]}`);
};

/** the words with every reference written as a tag chip (its still, "img1"), matched per kind to `refs` in order; a
 *  place no reference answers stays as written */
function TaggedWords({ text, refs, onRef }: { text: string; refs: readonly LiveMedia[]; onRef?: (url: string) => void }) {
  const images = refs.filter((m) => m.kind === "image");
  const videos = refs.filter((m) => m.kind === "video");
  const out: ReactNode[] = [];
  let last = 0;
  for (const t of tagsIn(text)) {
    const n = Number(t.tag.slice(3));
    const m = t.tag.startsWith("img") ? images[n - 1] : t.tag.startsWith("vid") ? videos[n - 1] : undefined;
    if (!m) continue;
    if (t.at > last) out.push(text.slice(last, t.at));
    if (t.before) out.push(t.before);
    out.push(
      <button key={t.at} type="button" className="ls-chip" onClick={onRef ? () => onRef(m.url) : undefined} disabled={!onRef} title={m.label ? `${t.tag} · ${m.label}` : t.tag} aria-label={`${t.tag}${m.label ? `, ${m.label.toLowerCase()}` : ""}: see it bigger`}>
        <span className="st">
          <Media url={m.url} kind={m.kind} controls={false} />
        </span>
        {t.tag}
      </button>,
    );
    if (t.after) out.push(t.after);
    last = t.end;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** a step's text big enough to read: its name, its words, Copy, ×; Esc and the scrim close it. Read only. LS3b: `media` =
 *  the references that step used, above the words (a tap closes this and opens it in the Lightbox via `onZoom`) */
export function BigText({ title, text, onClose, media, onZoom }: { title: string; text: string; onClose: () => void; media?: readonly LiveMedia[]; onZoom?: (url: string) => void }) {
  const refs = media ?? [];
  const names = refNamesOf(refs);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="rs-modal-ov" onClick={onClose}>
      <div className="rs-dialog ls-big" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="hd">
          <b>{title}</b>
          <span className="n">{wordsIn(text)} words</span>
          <span className="sp" />
          <button type="button" className="bp-hbtn ls-copy" onClick={() => void copyText(text, title)}>
            {ToolIcon.copy(12)} Copy
          </button>
          <button type="button" className="bp-hbtn ls-x" onClick={onClose} aria-label="Close">
            {Icon.x(11)}
          </button>
        </div>
        {refs.length ? (
          <div className="ls-bigrefs" aria-label="References">
            {refs.map((m, i) => (
              <button
                key={`${m.url}-${i}`}
                type="button"
                className="rf"
                onClick={onZoom ? () => { onClose(); onZoom(m.url); } : undefined}
                disabled={!onZoom}
                title={m.label ? `${names[i]} · ${m.label}` : names[i]}
                aria-label={`${names[i]}${m.label ? `, ${m.label.toLowerCase()}` : ""}: see it bigger`}
              >
                <span className="th">
                  <Media url={m.url} kind={m.kind} controls={false} />
                  {m.kind === "video" ? <span className="pl">{Icon.play(10)}</span> : null}
                </span>
                <span className="nm">{names[i]}</span>
              </button>
            ))}
          </div>
        ) : null}
        <p className="ls-bigtext" tabIndex={0}>
          <TaggedWords text={text} refs={refs} onRef={onZoom ? (url) => { onClose(); onZoom(url); } : undefined} />
        </p>
      </div>
    </div>,
    document.body,
  );
}

/** one step: its mark, name and line, what it used or made, its settings, its text (two lines, Show · Copy), and on the
 *  model step "Open in <model>" */
export function LiveStepRow({ s, onZoom, onOpen, all }: { s: LiveStep; onZoom?: (url: string, all: readonly LiveMedia[]) => void; onOpen?: (key: string) => void; all: readonly LiveMedia[] }) {
  const [big, setBig] = useState(false);
  const done = s.state === "done" || s.state === "reused";
  const media = s.media ?? [];
  const textName = s.textLabel ?? s.name;
  const started = s.startedAt ? Date.parse(s.startedAt) : NaN;
  const took = done ? tookOf(s.startedAt, s.finishedAt) : null;
  const bits = [s.state === "failed" && s.error ? s.error : s.line, s.usd ? liveUsd(s.usd) : null, took].filter(Boolean) as string[];
  const thumb = (m: LiveMedia, i: number) => (
    <button key={`${m.url}-${i}`} type="button" className="th" onClick={() => onZoom?.(m.url, all)} aria-label={`See ${(m.label ?? s.name).toLowerCase()} bigger`} title={m.label ?? s.name}>
      <Media url={m.url} kind={m.kind} controls={false} />
      {m.kind === "video" ? <span className="pl">{Icon.play(10)}</span> : null}
    </button>
  );
  return (
    <div className={`ls-step${s.main ? " main" : ""}${s.state === "waiting" ? " wait" : ""}${s.state === "failed" ? " bad" : ""}`}>
      <div className="r">
        <span className={`mk${done ? " ok" : s.state === "running" ? " run" : s.state === "failed" ? " bad" : ""}`} role="img" aria-label={MARK_WORDS[s.state]}>
          {done ? Icon.check(11) : s.state === "failed" ? "!" : null}
        </span>
        <span className="w">
          <b>{s.name}</b>
          <span>
            {bits.join(" · ") || MARK_WORDS[s.state]}
            {s.state === "running" && Number.isFinite(started) ? (
              <>
                {bits.length ? " · " : " "}
                <Elapsed since={started} />
              </>
            ) : null}
          </span>
        </span>
        {media.length === 1 ? thumb(media[0], 0) : null}
      </div>
      {media.length > 1 ? <div className="ls-media">{media.map(thumb)}</div> : null}
      {s.text ? (
        <div className="ls-tx">
          {/* two lines of it; a click (or Show) opens it whole */}
          <button type="button" className="pv" onClick={() => setBig(true)} title={`Show ${lowerFirst(textName)}`}>
            {s.text}
          </button>
          <div className="act">
            <button type="button" className="bp-hbtn" onClick={() => setBig(true)}>
              Show {lowerFirst(textName)}
            </button>
            <button type="button" className="bp-hbtn ls-copy" onClick={() => void copyText(s.text!, textName)} title={`Copy ${lowerFirst(textName)}`}>
              {ToolIcon.copy(12)} Copy
            </button>
          </div>
          {big ? <BigText title={s.textLabel && !s.name.toLowerCase().includes(s.textLabel.toLowerCase()) ? `${s.name} · ${s.textLabel}` : s.name} text={s.text} media={s.refs ?? media} onZoom={onZoom ? (url) => onZoom(url, all) : undefined} onClose={() => setBig(false)} /> : null}
        </div>
      ) : null}
      {s.rows?.length ? (
        <dl className="ls-rows">
          {s.rows.map((r) => (
            <div key={r.label} className="rw">
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {s.open && onOpen ? (
        <button type="button" className="bp-hbtn ls-open" onClick={() => onOpen(s.key)} title={s.open.title ?? s.open.label}>
          {Icon.open(12)} {s.open.label}
        </button>
      ) : null}
    </div>
  );
}

/** the list: "Steps" and the cost so far, then every step in the order it runs. `onZoom` gets the media clicked and
 *  every step's media in order (the shared Lightbox walks through them) */
export default function LiveSteps({ steps, total, onZoom, onOpen }: { steps: readonly LiveStep[]; total?: string | null; onZoom?: (url: string, all: readonly LiveMedia[]) => void; onOpen?: (key: string) => void }) {
  const all = steps.flatMap((s) => s.media ?? []);
  return (
    <div className="ls-steps" aria-label="Steps">
      <div className="ls-hd">
        <span className="k">Steps</span>
        {total ? <span className="v">{total}</span> : null}
      </div>
      {steps.map((s) => (
        <LiveStepRow key={s.key} s={s} onZoom={onZoom} onOpen={onOpen} all={all} />
      ))}
    </div>
  );
}
