"use client";

// A tool's bar (CSW3, 2026-12-01 — the Character swap handoff, section 6, screens 06 and 07): under the picks, what
// the tool needs; in the foot only what the tool asks for and its one black button, which fills the width.
//   Keyframe        the reel's frame big (9:16, Remove on it); beside it "This frame", the time to a hundredth, "of" the
//                   length, "Frame n of total", a frame back · play · a frame on (← → and the space bar); the filmstrip
//                   across the bar with its playhead, drag to scrub. Take this frame · Free.
//   Cut-out, Depth  the picture's place across the bar's width; Cut out with Bria RMBG 2.0 · Midjourney V8.2; the button.
//   Prompt   the pictures grid ("Drop pictures or a reel here, or add"); the Template menu over the template's
//                   text (her look a chip, "+ your note"); Writes with and the model; Write ≈ $0.05.
// CSW2 × CSW3: the tool's place is a bar place (useTools `place`): a drag it takes lights it ("Drop it here"); a click on
// it empty shows the right side's last source.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Icon, Seg } from "@/components/blueprints/bits";
import { useFilmstrip } from "@/components/ui/useFilmstrip";
import { posterUrlOf } from "@/lib/poster";
import { thumbUrl } from "@/lib/thumb";
import { helperNumbers } from "@/lib/studio/helper";
import { FPS, IMAGE_TOOL_SPEC, TOOL_NAME, TOOL_VERB, frameCount, frameNo, hundredthClock, lengthClock } from "@/lib/studio/tools";
import { Media } from "../shared";
import { ToolIcon } from "../toolIcons";
import PicsPanel from "../composer/PicsPanel";
import { DropHere } from "../source/useBar";
import LlmMenu from "./LlmMenu";
import TemplateText, { type NumberedPic } from "./TemplateText";
import TemplatesDialog from "./TemplatesDialog";
import type { ToolsApi } from "./useTools";

const TILE_W = 34;
export const toolIcon = (k: keyof typeof TOOL_NAME, s = 14) => (k === "keyframe" ? ToolIcon.keyframe(s) : k === "cutout" ? ToolIcon.cutout(s) : k === "depth" ? ToolIcon.depth(s) : Icon.spark(s - 1));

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
  const video = useRef<HTMLVideoElement | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const dragging = useRef(false);
  const { setAt, setLen, len } = t;
  const { count, canvasRef } = useFilmstrip(strip, reel?.url ?? null, len, TILE_W);

  const seek = useCallback(
    (x: number) => {
      const v = video.current;
      if (!v || !len) return;
      const s = Math.max(0, Math.min(len - 0.001, x));
      v.pause();
      v.currentTime = s;
      setAt(s);
    },
    [len, setAt],
  );
  const step = useCallback((frames: number) => seek((video.current?.currentTime ?? 0) + frames / FPS), [seek]);
  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  }, []);
  // ← → and the space bar while the reel is in the bar (not while typing)
  useEffect(() => {
    if (!reel) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName)) && !(el.tagName === "BUTTON" && el.closest(".tl-kf"))) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        step((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1));
      } else if (e.key === " ") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reel, step, toggle]);
  const timeAt = (clientX: number) => {
    const r = strip.current?.getBoundingClientRect();
    return r && len ? ((clientX - r.left) / r.width) * len : 0;
  };
  const pct = (x: number) => `${len ? (Math.min(x, len) / len) * 100 : 0}%`;

  if (!reel) {
    return (
      <section className="bp-sec st-step tl-one src-place" aria-label="The reel">
        <DropHere on={t.ready} />
        <div className="tl-oneplace">
          <EmptyPlace title="Drop a reel here" line="from Trending, Saved or your tries" icon={Icon.film(22)} onAdd={onAdd} over={t.ready} />
        </div>
      </section>
    );
  }
  const ticks = len ? [0, len / 4, len / 2, (3 * len) / 4] : [];
  return (
    <section className="bp-sec st-step tl-kf src-place" aria-label="The reel">
      <DropHere on={t.ready} />
      <div className="tl-kfrow">
        <div className="tl-kfp">
          <video
            ref={video}
            key={reel.url}
            src={reel.url}
            poster={posterUrlOf(reel.url) ?? undefined}
            playsInline
            muted
            preload="auto"
            onClick={toggle}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setLen(v.duration || 0);
              if (t.at > 0 && v.duration) v.currentTime = Math.min(t.at, v.duration - 0.001);
            }}
            onTimeUpdate={(e) => !dragging.current && setAt(e.currentTarget.currentTime)}
            onSeeked={(e) => setAt(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
          <button type="button" className="cs-rm" onClick={() => t.setReel(null)} aria-label="Remove the reel" title="Remove the reel">
            {Icon.x(9)}
          </button>
        </div>
        <div className="tl-kfside">
          <span className="k">This frame</span>
          <span className="tc">{hundredthClock(t.at)}</span>
          <span className="of">of {lengthClock(len)}</span>
          <span className="of">
            Frame {frameNo(t.at)} of {frameCount(len)}
          </span>
          <span className="sp" />
          <div className="tl-ibs" role="group" aria-label="Step through the reel">
            <button type="button" onClick={() => step(-1)} aria-label="A frame back" title="A frame back (←)">
              {Icon.prev(13)}
            </button>
            <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} title={`${playing ? "Pause" : "Play"} (space)`}>
              {playing ? Icon.pause(12) : Icon.play(12)}
            </button>
            <button type="button" onClick={() => step(1)} aria-label="A frame on" title="A frame on (→)">
              {Icon.next(13)}
            </button>
          </div>
        </div>
      </div>
      <div className="tl-tline">
        <div
          ref={strip}
          className="tl-tstrip"
          role="slider"
          tabIndex={0}
          aria-label="Scrub the reel"
          aria-valuemin={0}
          aria-valuemax={Math.round(len * 100) / 100}
          aria-valuenow={Math.round(t.at * 100) / 100}
          aria-valuetext={hundredthClock(t.at)}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seek(timeAt(e.clientX));
          }}
          onPointerMove={(e) => dragging.current && seek(timeAt(e.clientX))}
          onPointerUp={(e) => {
            dragging.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          onPointerCancel={() => (dragging.current = false)}
        >
          <div className="tiles">
            {Array.from({ length: count }, (_, i) => (
              <canvas key={`${reel.url}-${count}-${i}`} ref={canvasRef(i)} width={68} height={132} />
            ))}
          </div>
          <span className="tph" style={{ left: pct(t.at) }} />
        </div>
        <div className="tl-tru">
          {ticks.map((x) => (
            <span key={x} style={{ left: pct(x) } as CSSProperties}>
              {lengthClock(x).replace(/\.\d$/, "")}
            </span>
          ))}
          <span className="end">{lengthClock(len)}</span>
        </div>
      </div>
    </section>
  );
}

// ── Cut-out, Depth map ──
function PictureBlock({ t, k, onAdd, onOpen }: { t: ToolsApi; k: "cutout" | "depth"; onAdd: () => void; onOpen: (url: string) => void }) {
  const input = t.td[k].input;
  return (
    <section className="bp-sec st-step tl-one src-place" aria-label="The picture">
      <DropHere on={t.ready} />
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
  return null;
}

/** the template's text with her look and your note (Prompt's foot) */
function NeonFoot({ t, onAdd }: { t: ToolsApi; onAdd: () => void }) {
  const h = t.helper;
  const d = h.draft;
  const [edit, setEdit] = useState<"note" | "look" | null>(null);
  const [dialog, setDialog] = useState(false);
  const refs = useMemo<NumberedPic[]>(() => h.pics.flatMap((p, i) => (h.numbers[i] ? [{ n: h.numbers[i], url: p.url, kind: p.kind }] : [])), [h.pics, h.numbers]);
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
          <span className="k">How Neon writes her in{h.character ? ` · ${h.character.name}` : ""}</span>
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
      {k === "neon" ? <NeonFoot t={t} onAdd={onAdd} /> : null}
      <button type="button" className="bp-gen tl-go" onClick={t.press} disabled={!!t.blocked} title={t.blocked ?? (k === "keyframe" ? "The frame at full size, on our server (free)" : k === "neon" ? "On your OpenRouter key" : "On your Atlas key")}>
        {k === "keyframe" && t.busy ? <span className="tl-spin" aria-hidden /> : toolIcon(k, 14)}
        {k === "keyframe" && t.busy ? "Taking…" : TOOL_VERB[k]}
        <span className="pr">{t.price}</span>
        {k === "neon" ? <span className="k">⌘↵</span> : null}
      </button>
    </div>
  );
}
