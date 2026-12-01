"use client";

// The helper's Prompt tool (Create · Studio slice 2 — handoff 4a, boards CB-B1, CB-B2, CB-B4): the model chip and the
// Template chip; its own pictures (90×160, numbered 1, 2…, reels with ▶ and their length); the template's text in full,
// editable for this run, with her look and your note as slots; Write the prompt with its price. When the answer is
// there: green Ready, the answer, Copy, Write again — the template box shrinks to a few lines (a click opens it). The
// answer is never pasted for you. Folded: the model and the state ("Gemini 4 Neon · Ready · Copy").

import { useCallback, useMemo, useState } from "react";
import { Icon } from "@/components/blueprints/bits";
import { useMediaDrop } from "@/components/ui/useMediaDrop";
import { money } from "@/components/studio/play/shared";
import { thumbUrl } from "@/lib/thumb";
import PicGrid from "../PicGrid";
import { helperNumbers } from "@/lib/studio/helper";
import LlmMenu, { markOf } from "./LlmMenu";
import TemplateText, { type NumberedPic } from "./TemplateText";
import type { HelperApi } from "./useHelper";

export const PROMPT_COPY = {
  write: "Write the prompt",
  writing: "Writing…",
  again: "Write again",
  ready: "Ready",
  copy: "Copy",
  failed: "Not written",
  template: "Template",
  none: "None",
  note: "+ your note",
  look: "How Neon writes her in",
  keep: "Keep as an example",
  back: "Back to your draft",
} as const;

function CopyIc() {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 9h10v11H9z M5 15V4h10" />
    </svg>
  );
}

export type PromptToolProps = {
  h: HelperApi;
  /** this button is the page's one black button (the composer's prompt is empty) */
  primary: boolean;
  onAddPicture: () => void;
  onOpenPicture: (url: string) => void;
  onTemplates: () => void;
  seconds: (url: string) => number | null;
};

export function PromptPanel({ h, primary, onAddPicture, onOpenPicture, onTemplates, seconds }: PromptToolProps) {
  const d = h.draft;
  const [edit, setEdit] = useState<"note" | "look" | null>(null);
  const [opened, setOpened] = useState(false);
  /** the answer shown in full (a new answer starts folded again) */
  const [fullOf, setFullOf] = useState<string | null>(null);
  const drop = useMediaDrop({ accept: "media", onPics: (ps) => h.addPics(ps) });
  const refs = useMemo<NumberedPic[]>(() => h.pics.flatMap((p, i) => (h.numbers[i] ? [{ n: h.numbers[i], url: p.url, kind: p.kind }] : [])), [h.pics, h.numbers]);
  const face = h.character?.assets.face?.[0]?.url ?? h.character?.avatar_url ?? null;
  const look = useMemo(() => ({ name: h.character?.name ?? "Her", words: d?.look ?? "", thumb: face ? thumbUrl(face, 64) : null }), [h.character?.name, d?.look, face]);
  const refused = useCallback(() => null, []);
  if (!d) return null;
  const a = h.answer;
  const shown = a.status !== "idle";
  const full = fullOf === (a.runId ?? "");
  const setFull = () => setFullOf(a.runId ?? "");
  const price = h.estimate !== null ? money(h.estimate) : null;
  const holes = Math.max(0, 3 - h.pics.length);

  return (
    <div className="hb-prompt">
      <div className="hb-chips">
        <LlmMenu llms={h.llms} value={d.model} pics={h.pics} onPick={(m) => h.setDraft((x) => ({ ...x, model: m }))} />
        <button type="button" className="hb-chip hb-tpl" onClick={onTemplates} title="Templates">
          <span className="k">{PROMPT_COPY.template}</span>
          <span className="v">{h.template?.name ?? PROMPT_COPY.none}</span>
          {Icon.chevron(11)}
        </button>
      </div>
      <PicGrid
        pics={d.pictures}
        seconds={seconds}
        refused={refused}
        drop={drop}
        onTick={h.toggleUse}
        onRemove={h.removePic}
        onMove={h.movePic}
        onAdd={onAddPicture}
        onOpen={onOpenPicture}
        holes={holes}
        cell={{ w: 90, h: 160 }}
        numbering={helperNumbers}
      />
      {h.refusal ? <div className="cs-err">{h.refusal}</div> : null}
      <TemplateText
        value={d.text}
        onChange={(text) => h.setDraft((x) => ({ ...x, text }))}
        refs={refs}
        look={look}
        note={d.note}
        onLook={() => setEdit("look")}
        onNote={() => setEdit("note")}
        onAddPicture={onAddPicture}
        short={shown && !opened}
        onOpen={() => setOpened(true)}
      />
      {edit === "note" ? (
        <label className="hb-note">
          <input
            autoFocus={edit === "note"}
            value={d.note}
            maxLength={2000}
            placeholder={PROMPT_COPY.note}
            aria-label="Your note"
            onChange={(e) => h.setDraft((x) => ({ ...x, note: e.target.value }))}
            onBlur={() => setEdit(null)}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          />
        </label>
      ) : null}
      {edit === "look" ? (
        <label className="hb-look">
          <span className="k">
            {PROMPT_COPY.look}
            {h.character ? ` · ${h.character.name}` : ""}
          </span>
          <textarea autoFocus value={d.look} rows={3} onChange={(e) => h.setLook(e.target.value)} onBlur={() => setEdit(null)} aria-label="Her look" />
        </label>
      ) : null}
      {h.before ? (
        <button type="button" className="cs-back" onClick={h.backToDraft}>
          {Icon.undo(12)} {PROMPT_COPY.back}
        </button>
      ) : null}
      {shown ? (
        <div className={`hb-answer ${a.status}`} aria-live="polite">
          <div className="hd">
            {a.status === "done" ? (
              <span className="hb-st ok">
                <span className="tick">{Icon.check(10)}</span>
                {PROMPT_COPY.ready}
              </span>
            ) : a.status === "writing" ? (
              <span className="hb-st">
                <span className="spin" aria-hidden />
                {PROMPT_COPY.writing}
              </span>
            ) : (
              <span className="hb-st bad">{PROMPT_COPY.failed}</span>
            )}
            <span className="sp" />
            {a.status !== "writing" ? (
              <button type="button" className="hb-ghost" onClick={() => void h.write()} disabled={!!h.refusal}>
                {Icon.spark(12)} {PROMPT_COPY.again}
                {price ? <span className="pr">{price}</span> : null}
              </button>
            ) : null}
            {a.status === "done" ? (
              <button type="button" className={`hb-btn${primary ? " on" : ""}`} onClick={() => void h.copy()}>
                <CopyIc /> {PROMPT_COPY.copy}
              </button>
            ) : null}
          </div>
          {a.status === "done" ? (
            <div className={`tx${full ? " all" : ""}`} role="button" tabIndex={0} aria-expanded={full} title={full ? undefined : "Show all of it"} onClick={setFull} onKeyDown={(e) => e.key === "Enter" && setFull()}>
              {a.text}
            </div>
          ) : a.status === "failed" ? <div className="tx cs-err">{a.error}</div> : null}
          {a.status === "done" && h.template ? (
            <button type="button" className="hb-keep" onClick={() => void h.saveExample()}>
              {PROMPT_COPY.keep}
            </button>
          ) : null}
        </div>
      ) : (
        <button type="button" className={`hb-btn wide${primary ? " on" : ""}`} onClick={() => void h.write()} aria-disabled={!!h.refusal || !h.entry} title={h.refusal ?? "On your OpenRouter key"}>
          {Icon.spark(14)} {PROMPT_COPY.write}
          {price ? <span className="pr">{price}</span> : null}
        </button>
      )}
    </div>
  );
}

/** folded (board CB-B2): the model; then Ready with Copy, Writing…, or the template's name */
export function promptFolded({ h, primary }: Pick<PromptToolProps, "h" | "primary">) {
  const a = h.answer;
  const name = h.entry?.name ?? h.draft?.model ?? "";
  return {
    head: (
      <>
        <span className="hb-mk">{markOf(name)}</span>
        <span className="hb-fname">{name}</span>
      </>
    ),
    state:
      a.status === "done" ? (
        <>
          <span className="hb-st ok">
            <span className="tick">{Icon.check(10)}</span>
            {PROMPT_COPY.ready}
          </span>
          <span className="sp" />
          <button type="button" className={`hb-btn${primary ? " on" : ""}`} onClick={() => void h.copy()}>
            <CopyIc /> {PROMPT_COPY.copy}
          </button>
        </>
      ) : a.status === "writing" ? (
        <span className="hb-st">
          <span className="spin" aria-hidden />
          {PROMPT_COPY.writing}
        </span>
      ) : a.status === "failed" ? (
        <span className="hb-st bad">{PROMPT_COPY.failed}</span>
      ) : (
        <span className="hb-st mute">{h.template?.name ?? PROMPT_COPY.write}</span>
      ),
  };
}
