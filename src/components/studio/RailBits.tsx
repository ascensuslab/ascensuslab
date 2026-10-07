"use client";

// Lightbox-rail pieces shared by Studio's and History's rails (R13, Daniel: "displays the actual
// prompt as well, and when clicking on the references it should just open them in new tab").
//   inputWhat(u)    — "Subject 1's body" / "the background" / "“the red bag”" / "the clip"
//   <InputLink>     — one exact-input thumb as a link to its ORIGINAL (full res) in a new tab
//   <ShippedPrompt> — the prompt that went to Wan (params.prompt: the hand edit when
//                     params.promptEdited, else the composed one) in a scrolling box + Copy
// Lit tokens (grid-groups 2026-09-29, the bar's mechanism — PromptText `litTokens`): Studio's rail
// passes `tags` — the prompt's input tags render as TokenChips (@Video1 / @ImageN for Wan, the BFS
// prompt's <imageN> for a swap) — and `lit`, the tag of the input thumb under the pointer
// (InputLink `onHover`), whose every occurrence is lit (.st-tok.lit); the box scrolls its first lit
// tag into view when none shows (the box only — the rail never moves under the pointer). Without
// `tags` (History, Bulk) the text is plain, as before.
//   <WhyFold>       — job notes (2026-10-06, the designer's round 4 "Job notes"; src/lib/jobNotes.ts): a fold under
//                     the shipped-prompt fold (History's side panel and lightbox rail). Closed: "Why: <author>: <note>"
//                     on one line, cut with an ellipsis; open: that line in full, the author line ("agent · mac" /
//                     "you"), then Notes · Extra instruction · Outfit (· Pose) as label / value rows. Absent when
//                     jobNotes has nothing. The fold is .st-lbwritten's (the swap rail's Written prompt).
// A model run's readers (pure; moved here from History's GenerationsScope on 2026-10-07 for RB1 — the Studio's RunRail
// reads a run too, and History re-exports them): fileKindOf / extOf (what a file is: video · image · audio · file),
// runPromptOf (its prompt input, else its text), runInputsOf (its files on our storage under their field's names — a
// Wan-shaped run's { url, type } list as @Image1 … / @Video1, the tokens its prompt names; WAN_TOKEN_RE).
//   <RailRun>       — the Feed's lightbox (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md
//                     "Lightbox rail"): a row a workflow made gets the run's block on --surface-2 r14 — the head "Run" ·
//                     "Video · Wan 3.0 · item 8 of 12" · the mono link "7af6 ↗" (/runs/<id>, a batch's for a batch child),
//                     one row per step that costs (name · mono time · mono cost; a free step has no row — FR, 2026-10-07,
//                     Daniel: "if it's free just don't display" — except a failed one), then "cost $0.86 · your key"
//                     (the row's cost fact moves here). The words are studioJobs railRunOf's, the
//                     data the run's view (GET /api/workflows/runs/<id> through the client cache — useRunView: the last
//                     value at once, a re-read every 10 s while the run is live). Its look is feed.css (.fd-railrun).

import { Fragment, useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "@/components/ui/feedback";
import TokenChip from "@/components/bar/TokenChip";
import { whyLine, type JobNotes } from "@/lib/jobNotes";
import { isOwnStorageUrl } from "@/lib/media";
import { peek, subscribe } from "@/lib/clientCache";
import { WF_KEYS, getRun } from "@/lib/workflows/client";
import { feedRunOf, railRunOf, type RailRunModel } from "@/components/studio/studioJobs";
import type { Job } from "@/lib/jobs";
import type { RunParams } from "@/lib/models/types";
import type { RunView } from "@/lib/workflows/types";
import type { WanUpload } from "@/lib/wan/types";

// ── a model run's files (pure) ──────────────────────────────────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** What a file is to the page: a video (VideoStill), a picture (thumbUrl), a sound or another file (FileGlyph). */
export type FileKind = "video" | "image" | "audio" | "file";
const KIND_BY_EXT: Record<string, FileKind> = {
  mp4: "video", webm: "video", mov: "video",
  png: "image", jpg: "image", jpeg: "image", webp: "image", gif: "image", avif: "image",
  mp3: "audio", wav: "audio", ogg: "audio", m4a: "audio",
};
/** "…/output_0.mp3?x" → "mp3"; "" when the path has none */
export const extOf = (url: string): string => url.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase() ?? "";
/** By the URL's extension (an unknown one = "file": a .glb …); none → the content type's family; else `fallback`. */
export function fileKindOf(url: string, contentType = "", fallback: FileKind = "image"): FileKind {
  const ext = extOf(url);
  if (ext) return KIND_BY_EXT[ext] ?? "file";
  const fam = contentType.split("/")[0].toLowerCase();
  return fam === "video" || fam === "image" || fam === "audio" ? fam : fallback;
}

/** A prompt that names its references Wan's way (@Image1 … / @Video1) */
export const WAN_TOKEN_RE = /@(?:Image|Video)\d+/;
/** A run's prompt input (else its text — TTS), "" when none. */
export const runPromptOf = (run: Pick<RunParams, "inputs">): string =>
  typeof run.inputs.prompt === "string" ? run.inputs.prompt : typeof run.inputs.text === "string" ? run.inputs.text : "";
/** One file a run was given, as the rails list it. */
export type RunInputFile = { url: string; token: string; video: boolean; kind: FileKind; what?: string };
/** A run's inputs that are files on our storage — strings, string arrays, { url } objects (Wan's refers) — each
 *  under its field's name ("image_urls 2" when the field holds several), in the inputs' order. RB1 (2026-10-07): a list
 *  of { url, type } items in a run whose prompt names @Image / @Video tokens (Wan's reference-to-video — a workflow's
 *  Wan video) takes Wan's tokens instead: the pictures @Image1 … in order, the clip @Video1 ("the clip"). */
export function runInputsOf(run: Pick<RunParams, "inputs">): RunInputFile[] {
  const out: RunInputFile[] = [];
  const wan = WAN_TOKEN_RE.test(runPromptOf(run));
  for (const [name, v] of Object.entries(run.inputs)) {
    const items = Array.isArray(v) ? v : [v];
    const typed = wan && Array.isArray(v) && v.length > 0 && v.every((x) => isObj(x) && typeof x.url === "string" && (x.type === "image" || x.type === "video"));
    // Wan's numbering counts every item (a file off our storage still holds its @ImageN); the field's own count only ours
    let pics = 0;
    let clips = 0;
    const files = items.flatMap((x) => {
      const url = typeof x === "string" ? x : str(obj(x).url);
      const type = typed ? str(obj(x).type) : "";
      const token = type === "video" ? `@Video${++clips}` : type === "image" ? `@Image${++pics}` : "";
      return isOwnStorageUrl(url) ? [{ url, type, token }] : [];
    });
    files.forEach(({ url, type, token }, i) => {
      const kind = fileKindOf(url, "", type === "video" ? "video" : "image");
      out.push({
        url,
        token: token || (files.length > 1 ? `${name} ${i + 1}` : name),
        video: kind === "video",
        kind,
        ...(type === "video" ? { what: "the clip" } : {}),
      });
    });
  }
  return out;
}

const ROLE: Record<WanUpload["role"], string> = {
  video: "the clip",
  face: "face",
  body: "body",
  expressions: "expression sheet",
  outfit: "outfit",
  background: "the background",
  prop: "prop",
};

/** What an upload is, in words, for a tooltip. */
export function inputWhat(u: Pick<WanUpload, "role" | "char" | "label">): string {
  if (u.role === "prop") return u.label?.trim() ? `“${u.label.trim()}”` : "a prop";
  if (u.char === null || u.char === undefined) return ROLE[u.role];
  return `Subject ${u.char + 1}’s ${ROLE[u.role]}`;
}

/** One exact input as a link to its original (never the thumb) in a new tab. `onHover` hears the
 *  pointer come in (true) and leave (false) — the rail lights the input's tag in the prompt. */
export function InputLink({ url, token, what, className, onHover, children }: {
  url: string;
  token: string;
  what?: string;
  className?: string;
  onHover?: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onMouseEnter={onHover ? () => onHover(true) : undefined}
      onMouseLeave={onHover ? () => onHover(false) : undefined}
      title={`open full size · ${token}${what ? ` · ${what}` : ""}`}
      aria-label={`open ${token}${what ? ` (${what})` : ""} full size in a new tab`}
    >
      {children}
    </a>
  );
}

/** The input tags a prompt names: a Wan prompt's @Video1 / @ImageN, a swap prompt's <imageN>. */
export type PromptTags = "wan" | "swap";
const TAG_RE: Record<PromptTags, RegExp> = { wan: /@(?:Video|Image)\d+/g, swap: /<image\d+>/gi };

/** The text with its tags as chips, the ones equal to `lit` (any case) lit. */
function withChips(text: string, tags: PromptTags, lit: string | null | undefined): ReactNode[] {
  const want = lit?.toLowerCase() ?? null;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TAG_RE[tags])) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(<TokenChip key={at} token={m[0]} lit={want !== null && m[0].toLowerCase() === want} />);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The prompt that shipped, full text, scrollable, with Copy and the hand-edited marker. `tags`: its
 *  input tags as chips, the `lit` one lit (see the header); Copy always copies the plain text. */
export function ShippedPrompt({ params, tags, lit, label = "Prompt" }: {
  params: Record<string, unknown> | null | undefined;
  tags?: PromptTags;
  lit?: string | null;
  /** the box's heading (the Bulk › Photos monitor's detail: "Written prompt") */
  label?: string;
}) {
  const text = typeof params?.prompt === "string" ? params.prompt.replace(/\s+$/, "") : "";
  const box = useRef<HTMLDivElement | null>(null);
  // a lit tag out of sight: scroll the box (only the box) so the first one sits a third of the way
  // down the part of it that shows (the rail's own scroll may cut the box off at the bottom)
  useEffect(() => {
    const el = box.current;
    if (!el || !lit) return;
    const chips = [...el.querySelectorAll<HTMLElement>(".st-tok.lit")];
    if (!chips.length) return;
    let top = el.getBoundingClientRect().top;
    let bottom = top + el.clientHeight;
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === "visible") continue;
      const r = p.getBoundingClientRect();
      top = Math.max(top, r.top);
      bottom = Math.min(bottom, r.bottom);
    }
    if (bottom - top < 24) return; // the box is out of sight itself: the rail is not moved
    const seen = chips.some((c) => {
      const r = c.getBoundingClientRect();
      return r.top >= top && r.bottom <= bottom;
    });
    if (seen) return;
    const y = el.scrollTop + chips[0].getBoundingClientRect().top - top - (bottom - top) / 3;
    el.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  }, [lit, tags]);
  if (!text) return null;
  const edited = params?.promptEdited === true;
  const copy = () => {
    const fail = () => toast({ title: "Copy failed", detail: "select the text and press ⌘C" });
    try {
      navigator.clipboard.writeText(text).then(() => toast({ kind: "ok", title: "Prompt copied" }), fail);
    } catch {
      fail();
    }
  };
  return (
    <div className="st-lbprompt">
      <div className="hd">
        <span className="k">{label}</span>
        {edited && <span className="ed">hand-edited</span>}
        <span className="st-spacer" />
        <button type="button" className="st-link" onClick={copy}>
          Copy
        </button>
      </div>
      <div ref={box} className="txt" tabIndex={0} aria-label="the prompt that was sent">
        {tags ? withChips(text, tags, lit) : text}
      </div>
    </div>
  );
}

/** The job's "Why" fold (see the header): `notes` = jobNotes(row.params); null = nothing is drawn. */
export function WhyFold({ notes }: { notes: JobNotes | null }) {
  if (!notes) return null;
  return (
    <details className="st-lbwritten st-why" data-why>
      <summary>
        <span className="ln">
          <b>Why:</b> {whyLine(notes)}
        </span>
      </summary>
      <div className="bd">
        <span className="by">{notes.author}</span>
        {notes.pairs.length > 0 && (
          <dl className="st-lbrows">
            {notes.pairs.map((p) => (
              <Fragment key={p.label}>
                <dt>{p.label}</dt>
                <dd>{p.value}</dd>
              </Fragment>
            ))}
          </dl>
        )}
      </div>
    </details>
  );
}

// ── RailRun (the Feed's lightbox — see the header) ────────────────────────────────────────────────────────────────
/** a run still moving: its view is read again every 10 s while the rail shows it (the route nudges it, ≤ 10 s) */
const RUN_LIVE_POLL_MS = 10_000;
const TERMINAL_RUN = new Set(["done", "failed", "cancelled"]);

/** A run's view through the client cache: the last value at once (null until the first read lands), re-read every
 *  10 s while the run is live. `id` null = none. */
export function useRunView(id: string | null): RunView | null {
  const key = id ? WF_KEYS.run(id) : "";
  const listen = useCallback((cb: () => void) => (key ? subscribe(key, cb) : () => {}), [key]);
  const read = useCallback(() => (key ? (peek<RunView>(key) ?? null) : null), [key]);
  const view = useSyncExternalStore(listen, read, () => null);
  const live = !!view && !TERMINAL_RUN.has(view.status);
  useEffect(() => {
    if (!id) return;
    void getRun(id).catch(() => {});
    if (!live) return;
    const t = setInterval(() => void getRun(id).catch(() => {}), RUN_LIVE_POLL_MS);
    return () => clearInterval(t);
  }, [id, live]);
  return view;
}

/** The run's block in the lightbox rail (a row a workflow made — nothing for any other row). */
export function RailRun({ job }: { job: Pick<Job, "id" | "dbId" | "status" | "params"> }) {
  const stamp = feedRunOf(job);
  const view = useRunView(stamp?.runId ?? null);
  const parent = useRunView(view?.parentRunId ?? null);
  if (!stamp) return null;
  return <RailRunBlock runId={stamp.runId} model={view ? railRunOf(view, job, parent) : null} />;
}

/** RailRun's markup: the head, the step rows, the cost line — `model` null = the run's view has not landed yet (the
 *  head alone, its link already there). */
export function RailRunBlock({ runId, model: m }: { runId: string; model: RailRunModel | null }) {
  const id = m?.runId ?? runId;
  return (
    <div className="fd-railrun" data-run={id}>
      <div className="hd">
        <b>Run</b>
        <span className="t">{m ? m.title : "…"}</span>
        <span className="st-spacer" />
        <Link className="num" href={m?.href ?? `/runs/${id}`} title="Open the run">
          {id.slice(0, 4)} ↗
        </Link>
      </div>
      {m && m.rows.length > 0 && (
        // one grid for every row: the times and the costs line up; a long name wraps instead of being cut
        <div className="rows">
          {m.rows.map((r) => (
            <div className="rw" key={r.key} data-step={r.key}>
              <span className="nm">{r.name}</span>
              <span className="tm num">{r.time}</span>
              <span className="c num">{r.cost}</span>
            </div>
          ))}
        </div>
      )}
      {m && (
        <div className="tot">
          <span>cost</span>
          <span className="num">{m.cost}</span>
        </div>
      )}
    </div>
  );
}
