"use client";

// A tool's bar (CSW3, 2026-12-01 — the Character swap handoff, section 6, screens 06 and 07): under the picks, what
// the tool needs; in the foot only what the tool asks for and its one black button, which fills the width.
//   Keyframe        the reel's frame big (9:16, Remove on it); beside it "This frame", the time to a hundredth, "of" the
//                   length, "Frame n of total", a frame back · play · a frame on (← → and the space bar); the filmstrip
//                   across the bar with its playhead, drag to scrub. Take this frame · Free.
//   Cut-out, Depth  the picture's place across the bar's width; Cut out with Bria RMBG 2.0 · Midjourney V8.2; the button.
//   Prompt   the pictures grid ("Drop pictures or a reel here, or add"); the Template menu over the template's
//                   text (her look a chip, "+ your note"); Writes with and the model; Write ≈ $0.05.
//   Draw (DT1)      the picture's place; with a picture, the Edit page's drawing surface (../draw/DrawBlock.tsx). Save · Free.
//   Edit (ED1)      the file's place (a picture or a video); with one, its card over the Lightbox editor's panel
//                   (../edit/EditBlock.tsx; its stage is on the Output side). Save as new · Free.
// CSW2 × CSW3: the tool's place is a bar place (useTools `place`): a drag it takes lights it ("Drop it here"); a click on
// it empty shows the right side's last source. DZ1: what is on its way into it is shown on it ("Bringing it over…").

import { useCallback, useMemo, useState } from "react";
import { Icon, Seg } from "@/components/blueprints/bits";
import { thumbUrl } from "@/lib/thumb";
import { helperNumbers } from "@/lib/studio/helper";
import { IMAGE_TOOL_SPEC, TOOL_NAME, TOOL_VERB } from "@/lib/studio/tools";
import { Media } from "../shared";
import { ToolIcon } from "../toolIcons";
import PicsPanel from "../composer/PicsPanel";
import { DropHere, useBringing } from "../source/useBar";
import { KeyframePlayer } from "./KeyframePlayer";
// DT1: Draw's bar (the Edit page's drawing surface)
import { DrawBlock } from "../draw/DrawBlock";
// ED1: Edit's bar (the Lightbox editor's panel)
import { EditBlock } from "../edit/EditBlock";
import LlmMenu from "./LlmMenu";
import TemplateText, { type NumberedPic } from "./TemplateText";
import TemplatesDialog from "./TemplatesDialog";
import type { ToolsApi } from "./useTools";

export const toolIcon = (k: keyof typeof TOOL_NAME, s = 14) =>
  k === "keyframe" ? ToolIcon.keyframe(s) : k === "cutout" ? ToolIcon.cutout(s) : k === "depth" ? ToolIcon.depth(s) : k === "draw" ? ToolIcon.draw(s) : k === "edit" ? ToolIcon.edit(s) : Icon.spark(s - 1);

/** an empty place: dashed, takes a drop, a click shows the right side's last source */
function EmptyPlace({ title, line, icon, onAdd, over }: { title: string; line: string; icon: React.ReactNode; onAdd: () => void; over: boolean }) {
  return (
    <button type="button" className={`cs-empty tl-empty${over ? " over" : ""}`} onClick={onAdd}>
      <span className="ic">{icon}</span>
      <b>{title}</b>
      <span>{line}</span>
    </button>
  );
}

// ── Keyframe ──
function KeyframeBlock({ t, onAdd }: { t: ToolsApi; onAdd: () => void }) {
  const reel = t.td.keyframe.reel;
  const bringing = useBringing()(t.place?.id);
  if (!reel) {
    return (
      <section className="bp-sec st-step tl-one src-place" aria-label="The reel">
        <DropHere on={t.ready} bringing={bringing} />
        <div className="tl-oneplace">
          <EmptyPlace title="Drop a reel here" line="from Trending, Saved or your tries" icon={Icon.film(22)} onAdd={onAdd} over={t.ready} />
        </div>
      </section>
    );
  }
  return (
    <section className="bp-sec st-step tl-kf src-place" aria-label="The reel">
      <DropHere on={t.ready} bringing={bringing} />
      <KeyframePlayer reel={reel} at={t.at} setAt={t.setAt} len={t.len} setLen={t.setLen} onRemove={() => t.setReel(null)} />
    </section>
  );
}

// ── Cut-out, Depth map ──
function PictureBlock({ t, k, onAdd, onOpen }: { t: ToolsApi; k: "cutout" | "depth"; onAdd: () => void; onOpen: (url: string) => void }) {
  const input = t.td[k].input;
  const bringing = useBringing()(t.place?.id);
  return (
    <section className="bp-sec st-step tl-one src-place" aria-label="The picture">
      <DropHere on={t.ready} bringing={bringing} />
      <div className="tl-oneplace">
        {input ? (
          <div className="cs-in">
            <button type="button" className="tl-big" onClick={() => onOpen(input.url)} aria-label="See it bigger">
              <Media url={input.url} kind="image" big />
            </button>
            <button type="button" className="cs-rm" onClick={() => t.setInput(k, null)} aria-label="Remove the picture" title="Remove">
              {Icon.x(9)}
            </button>
          </div>
        ) : (
          <EmptyPlace title={k === "cutout" ? "Drop the picture to cut out" : "Drop the picture"} line="from Trending, Saved or your tries" icon={Icon.image(22)} onAdd={onAdd} over={t.ready} />
        )}
      </div>
    </section>
  );
}

// ── Prompt ──
function NeonBlock({ t, onAdd, onOpen, seconds }: { t: ToolsApi; onAdd: () => void; onOpen: (url: string) => void; seconds: (url: string) => number | null }) {
  const h = t.helper;
  const refused = useCallback(() => null, []);
  const bringing = useBringing()(t.place?.id);
  if (!h.draft) return null;
  return (
    <PicsPanel
      pics={h.pics}
      label="Pictures and reels the model reads"
      place="Drop pictures or a reel here, or add"
      count={null}
      refused={refused}
      seconds={seconds}
      ready={t.ready}
      incoming={bringing}
      onTick={h.toggleUse}
      onRemove={h.removePic}
      onMove={h.movePic}
      onAdd={onAdd}
      onOpen={onOpen}
      onClear={h.pics.length ? () => h.setDraft((d) => ({ ...d, pictures: [] })) : null}
      numbering={helperNumbers}
    />
  );
}

/** what the tool needs, under the picks */
export function ToolBlock({ t, onAdd, onOpen, seconds }: { t: ToolsApi; onAdd: () => void; onOpen: (url: string) => void; seconds: (url: string) => number | null }) {
  if (t.key === "keyframe") return <KeyframeBlock t={t} onAdd={onAdd} />;
  if (t.key === "cutout" || t.key === "depth") return <PictureBlock t={t} k={t.key} onAdd={onAdd} onOpen={onOpen} />;
  if (t.key === "neon") return <NeonBlock t={t} onAdd={onAdd} onOpen={onOpen} seconds={seconds} />;
  if (t.key === "draw")
    return <DrawBlock draw={t.draw} ready={t.ready} empty={<EmptyPlace title="Drop the picture to draw on" line="from Trending, Saved or your tries" icon={Icon.image(22)} onAdd={onAdd} over={t.ready} />} />;
  if (t.key === "edit")
    return <EditBlock e={t.edit} ready={t.ready} empty={<EmptyPlace title="Drop a picture or a video to edit" line="from Trending, Saved or your tries" icon={Icon.image(22)} onAdd={onAdd} over={t.ready} />} />;
  return null;
}

/** the template's text with her look and your note (Prompt's foot) */
function NeonFoot({ t, onAdd }: { t: ToolsApi; onAdd: () => void }) {
  const h = t.helper;
  const d = h.draft;
  const [edit, setEdit] = useState<"note" | "look" | null>(null);
  const [dialog, setDialog] = useState(false);
  const refs = useMemo<NumberedPic[]>(() => h.pics.flatMap((p, i) => (h.numbers[i] ? [{ n: h.numbers[i], url: p.url, kind: p.kind, ...(p.poster ? { poster: p.poster } : {}) }] : [])), [h.pics, h.numbers]);
  const face = h.character?.assets.face?.[0]?.url ?? h.character?.avatar_url ?? null;
  const look = useMemo(() => ({ name: h.character?.name ?? "Her", words: d?.look ?? "", thumb: face ? thumbUrl(face, 64) : null }), [h.character?.name, d?.look, face]);
  if (!d) return null;
  return (
    <>
      <button type="button" className="tl-tplmenu" onClick={() => setDialog(true)} aria-haspopup="dialog" title="Templates">
        <span className="k">Template</span>
        <span className="v">{h.template?.name ?? "None"}</span>
        <span className="ch">{Icon.chevron(12)}</span>
      </button>
      {h.inputs.length ? (
        // CSW6: what the template takes, in order — her pictures from the character, the rest from the pictures above
        <ol className="tl-needs" aria-label="What the template takes">
          {h.inputs.map((x) => (
            <li key={x.n} className={x.url ? "on" : x.optional ? "opt" : "need"}>
              <span className="th">{x.url ? <Media url={x.url} kind="image" /> : null}</span>
              <span className="n">
                {x.n} · {x.label}
              </span>
              <span className="s">{x.url ? (x.from ? `${h.character?.name ?? "Her"}'s` : "From the pictures") : x.optional ? "Optional" : "Needed"}</span>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="tl-ttext" aria-label="What the model is asked">
        <TemplateText
          value={d.text}
          onChange={(text) => h.setDraft((x) => ({ ...x, text }))}
          refs={refs}
          look={look}
          note={d.note}
          onLook={() => setEdit("look")}
          onNote={() => setEdit("note")}
          onAddPicture={onAdd}
          short={false}
          onOpen={() => {}}
        />
      </div>
      {edit === "note" ? (
        <label className="hb-note">
          <input
            autoFocus
            value={d.note}
            maxLength={2000}
            placeholder="+ your note"
            aria-label="Your note"
            onChange={(e) => h.setDraft((x) => ({ ...x, note: e.target.value }))}
            onBlur={() => setEdit(null)}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          />
        </label>
      ) : null}
      {edit === "look" ? (
        <label className="hb-look">
          <span className="k">How the model writes her in{h.character ? ` · ${h.character.name}` : ""}</span>
          <textarea autoFocus value={d.look} rows={3} onChange={(e) => h.setLook(e.target.value)} onBlur={() => setEdit(null)} aria-label="Her look" />
        </label>
      ) : null}
      <div className="tl-setr">
        <span className="l">Writes with</span>
        <LlmMenu llms={h.llms} value={d.model} pics={h.pics} onPick={(m) => h.setDraft((x) => ({ ...x, model: m }))} />
      </div>
      {dialog ? <TemplatesDialog h={h} onClose={() => setDialog(false)} lookName={look.name} /> : null}
    </>
  );
}

/** the foot: only what the tool asks for, and its one black button (it fills the width) */
export function ToolFoot({ t, onAdd }: { t: ToolsApi; onAdd: () => void }) {
  const k = t.key;
  if (!k) return null;
  return (
    <div className="bp-foot st-foot tl-foot" aria-label={`${TOOL_NAME[k]}: the button`}>
      {k === "cutout" ? (
        <div className="tl-setr">
          <span className="l">Cut out with</span>
          <Seg label="Cut out with" value={t.td.cutout.model} options={IMAGE_TOOL_SPEC.cutout.models.map((m) => ({ value: m.id, label: m.name }))} onPick={(id) => t.setModel("cutout", id)} />
        </div>
      ) : null}
      {k === "cutout" && t.sam ? (
        <label className="tl-setr tl-sam">
          <span className="l">What SAM 3 cuts out</span>
          <input
            type="text"
            value={t.td.cutout.samPrompt ?? t.samDefault}
            maxLength={200}
            placeholder={t.samDefault}
            onChange={(e) => t.setSamPrompt(e.target.value)}
            aria-label="What SAM 3 cuts out"
          />
        </label>
      ) : null}
      {k === "neon" ? <NeonFoot t={t} onAdd={onAdd} /> : null}
      <button type="button" className="bp-gen tl-go" onClick={t.press} disabled={!!t.blocked} title={t.blocked ?? (k === "keyframe" ? "The frame at full size, on our server (free)" : k === "draw" ? "The picture with its marks, at full size, on our storage (free)" : k === "edit" ? "A new output in All generations; the original stays as it is (free)" : k === "neon" ? "On your OpenRouter key" : "On your Atlas key")}>
        {(k === "keyframe" && t.busy) || (k === "draw" && t.draw.saving) || (k === "edit" && t.edit.saving) ? <span className="tl-spin" aria-hidden /> : toolIcon(k, 14)}
        {k === "keyframe" && t.busy ? "Taking…" : (k === "draw" && t.draw.saving) || (k === "edit" && t.edit.saving) ? "Saving…" : TOOL_VERB[k]}
        <span className="pr">{t.price}</span>
        {k === "neon" ? <span className="k">⌘↵</span> : null}
      </button>
    </div>
  );
}
