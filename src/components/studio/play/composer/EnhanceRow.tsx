"use client";

// EP3 Enhance prompt (2026-12-13, lib/studio/enhance.ts): the row under a plain model's prompt — "Enhance with" the LLM
// picked (the Prompt tool's model menu: what each one reads as icons, "All models" behind), the references it will read
// as the prompt's own chips (one it can't read greyed, the reason on hover; a click opens the Lightbox), and Enhance with
// its price. Nothing runs until Enhance is pressed.
// EN1 (2026-12-14): Note beside Enhance opens the note to the model (the Notes box's text area); folded, a dot on the button
// says one is set. The prompt box stays the prompt.

import { Icon } from "@/components/blueprints/bits";
import { fmtCost } from "@/components/models/modelsView";
import { ENHANCE_LIMITS, ENHANCE_MODELS } from "@/lib/studio/enhance";
import { ToolIcon } from "../toolIcons";
import type { SentPic } from "../shared";
import LlmMenu from "../tools/LlmMenu";
import { liveStill, markDeadStill } from "./stills";
import { thumbOfPic } from "./TagPrompt";
import type { EnhanceApi } from "./useEnhance";

export default function EnhanceRow({ e, onPress, onOpen }: { e: EnhanceApi; onPress: () => void; onOpen: (list: readonly SentPic[], url: string) => void }) {
  const pics: SentPic[] = e.refs.flatMap((r) => (r.kind === "audio" ? [] : [{ url: r.url, kind: r.kind, label: r.label || r.tag, from: r.tag }]));
  const price = e.usd === null ? null : e.entry?.free ? "Free" : e.usd < 0.001 ? "< $0.001" : `≈ ${fmtCost(e.usd)}`;
  return (
    <div className="cp-enh" aria-label="Enhance the prompt">
      <div className="cp-enhl">
      <span className="l">Enhance with</span>
      <span className="cp-enhm">
        <LlmMenu llms={e.llms} value={e.modelId} pics={[]} short={ENHANCE_MODELS} onPick={e.setModel} />
      </span>
      <NoteButton e={e} />
      <EnhanceButton e={e} price={price} onPress={onPress} />
      </div>
      {e.noteOpen ? (
        <div className="rv-text cp-enhnotebox">
          <textarea
            className="rv-ta hv-ta"
            value={e.note}
            maxLength={ENHANCE_LIMITS.note}
            readOnly={e.writing}
            autoFocus
            placeholder="What should it do? It can write the prompt from this alone"
            aria-label="Note to the model"
            onChange={(ev) => e.setNote(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === "Escape") {
                ev.preventDefault();
                e.setNoteOpen(false);
              } else if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey) && !e.blocked && !e.writing) {
                ev.preventDefault();
                onPress();
              }
            }}
          />
        </div>
      ) : null}
      {e.refs.length ? (
        <span className="cp-enhrefs" aria-label="What it reads">
          {e.refs.map((r) => {
            const still = liveStill(thumbOfPic(r));
            const cls = `cp-chip${r.kind === "video" ? " vid" : r.kind === "audio" ? " aud" : ""}${r.sent ? "" : " off"}`;
            const title = r.sent ? `${e.entry?.name ?? "It"} reads ${r.tag}` : (r.why ?? "Left out");
            return r.kind === "audio" ? (
              <span key={`${r.tag}:${r.url}`} className={cls} title={title}>
                <img alt="" />
                <span className="t">{r.tag}</span>
              </span>
            ) : (
              <button key={`${r.tag}:${r.url}`} type="button" className={cls} title={title} onClick={() => onOpen(pics, r.url)}>
                <img alt="" {...(still ? { src: still } : {})} onError={() => still && markDeadStill(still)} />
                <span className="t">{r.tag}</span>
              </button>
            );
          })}
        </span>
      ) : null}
    </div>
  );
}

function NoteButton({ e }: { e: EnhanceApi }) {
  const set = !!e.note.trim();
  return (
    <button
      type="button"
      className={`bp-hbtn cp-enhnote${set ? " set" : ""}`}
      aria-expanded={e.noteOpen}
      onClick={() => e.setNoteOpen(!e.noteOpen)}
      title={set ? `Note: ${e.note.trim().slice(0, 120)}${e.note.trim().length > 120 ? "…" : ""}` : "A note to the model: what to do with the prompt"}
    >
      {ToolIcon.text(13)}
      Note
      {set && !e.noteOpen ? <span className="dot" aria-label="A note is set" /> : null}
    </button>
  );
}

function EnhanceButton({ e, price, onPress }: { e: EnhanceApi; price: string | null; onPress: () => void }) {
  return (
    <button
      type="button"
      className="bp-hbtn cp-enhbtn"
      onClick={onPress}
      disabled={!!e.blocked || e.writing}
      aria-busy={e.writing}
      title={e.blocked ?? `${e.entry?.name ?? "The model"} rewrites the prompt from what is in the bar${e.note.trim() ? " and your note" : ""}${price ? ` · ${price}` : ""}, on your OpenRouter key`}
    >
      {e.writing ? <span className="tl-spin" aria-hidden /> : Icon.spark(13)}
      {e.writing ? "Enhancing…" : "Enhance"}
      {price && !e.writing ? <span className="pr">{price}</span> : null}
    </button>
  );
}
