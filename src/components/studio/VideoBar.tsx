"use client";

// Studio › Video's generation bar and everything that opens above it (docs/REDESIGN_2026-09.md
// §5 R1 · Studio Photo Stack, wardrobe layout d). Rendered straight into the main panel
// (position:relative), so the bar, the panels (bottom 348), the peeks and the gear sheet share
// one coordinate space.
//   Stack: the clip card (hover → ClipPanel, click → pinned) with the person cards fanned on top
//   (hover → RefsPanel, click → pinned; the name ▾ → CharacterPicker; ✕ removes a person but
//   the last) and "+ person n/3".
//   Middle: the Wardrobe | Prompt seg → WardrobeView (outfit · background · props) or
//   NotesPane (2026-09-26: the describe checkbox + the Notes prompt enhance reads; the full prompt
//   is edited in the Prompting sheet only). Hovering an input lights its tokens (in the sheet).
//   RunColumn (R7): resolution, length (Auto = the clip's, Custom = a slider 2 … the clip's
//   whole seconds), one ratio cell that cycles, one Sound cell that toggles (the seed lives in the Prompting sheet),
//   the cost on the Atlas key (+ Gemini's cent when it will run), the gear (PromptingSheet) and
//   Generate (⌘⏎) = useStudioState.generate(). Blocked: the verb stays, the first reason under it;
//   a missing Atlas key opens the Account menu's key dialog.
// Esc closes the topmost layer (picker › sheet › pinned panel).

import { useEffect, useRef, useState, type DragEvent } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import RunColumn, { fmtClock } from "@/components/bar/RunColumn";
import { ClipCard, StackLayout, type StackPerson } from "@/components/bar/Stack";
import Peek, { peekX, type PeekProps } from "@/components/bar/Peek";
import ClipPanel from "@/components/studio/ClipPanel";
import RefsPanel from "@/components/studio/RefsPanel";
import CharacterPicker from "@/components/studio/CharacterPicker";
import WardrobeView, { type PeekAsk } from "@/components/studio/WardrobeView";
import NotesPane from "@/components/studio/NotesPane";
import PromptingSheet from "@/components/studio/PromptingSheet";
import BarTabs from "@/components/studio/BarTabs";
import { estWanUsd, fmtUsdFlat } from "@/lib/pricing";
import { characterAvatar } from "@/lib/characters";
import { WAN_RATIOS } from "@/lib/wan/settings";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";
import { thumbUrl } from "@/lib/thumb";

type View = "wardrobe" | "prompt";
const VIEW_KEY = "rs.studio.view";
const HIDE_MS = 180; // a panel waits this long after the pointer leaves (room to reach it)

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const stem = (name: string) => name.replace(/\.[a-z0-9]{2,4}$/i, "");

export default function VideoBar() {
  const s = useStudio();
  const v = s.video;
  const people = v.job.characters;
  const many = people.length > 1;
  const clip = v.job.clip;

  // ── hover / pin / layers ──
  const [hover, setHoverState] = useState<string | null>(null);
  const hideT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverIn = (k: string) => {
    if (hideT.current) clearTimeout(hideT.current);
    hideT.current = null;
    setHoverState(k);
  };
  const hoverOut = () => {
    if (hideT.current) clearTimeout(hideT.current);
    hideT.current = setTimeout(() => setHoverState(null), HIDE_MS);
  };
  useEffect(() => () => {
    if (hideT.current) clearTimeout(hideT.current);
  }, []);
  const [pin, setPin] = useState<string | null>(null);
  const togglePin = (k: string) => setPin((p) => (p === k ? null : k));
  const [peek, setPeek] = useState<(PeekProps & { key: string }) | null>(null);
  const [picker, setPicker] = useState<number | null>(null);
  const [gear, setGear] = useState(false);
  const [who, setWho] = useState(0);
  const [view, setViewState] = useState<View>("wardrobe");
  const [clipOver, setClipOver] = useState(false);
  const clipInput = useRef<HTMLInputElement>(null);

  // the Wardrobe | Prompt choice outlives a reload (per device)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === "prompt") queueMicrotask(() => setViewState("prompt"));
    } catch {}
  }, []);
  const setView = (x: View) => {
    setViewState(x);
    try {
      localStorage.setItem(VIEW_KEY, x);
    } catch {}
  };

  // a removed person can't stay pinned / picked / active
  const pinnedPerson = pin?.startsWith("p:") ? Number(pin.slice(2)) : null;
  const validPin = pinnedPerson === null || pinnedPerson < people.length ? pin : null;
  const validPicker = picker !== null && picker < people.length ? picker : null;

  // the panel above the bar: the hovered card's, else the pinned one's
  const hovCard = hover === "clip" || hover?.startsWith("p:") ? hover : null;
  const active = hovCard ?? validPin;
  const activePerson = active?.startsWith("p:") ? Number(active.slice(2)) : null;

  // ── the tokens the hovered input lights ──
  const tokensFor = (k: string | null): string[] => {
    if (!k) return [];
    if (k === "clip") return ["@Video1"];
    if (k.startsWith("p:")) {
      const i = Number(k.slice(2));
      return v.order.filter((u) => u.char === i && u.role !== "outfit").map((u) => u.token);
    }
    if (k.startsWith("o:")) {
      const i = Math.min(who, people.length - 1);
      return v.order.filter((u) => u.char === i && u.role === "outfit").map((u) => u.token);
    }
    if (k === "bg") return v.order.filter((u) => u.role === "background").map((u) => u.token);
    if (k.startsWith("r:")) {
      const i = Number(k.slice(2));
      return v.order.filter((u) => u.role === "prop" && u.index === i).map((u) => u.token);
    }
    return [];
  };
  const lit = tokensFor(peek?.key ?? hover);

  const onPeek = (p: PeekAsk) => {
    if (!p) {
      setPeek(null);
      return;
    }
    const panel = p.el.closest(".st-panel") as HTMLElement | null;
    setPeek({ key: p.key, x: peekX(p.el, panel, p.w), title: p.title, sub: p.sub, src: thumbUrl(p.src, 400), w: p.w, h: p.h });
  };

  // ── keys: ⌘⏎ generates; Esc closes the topmost layer ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (s.lightboxId) return; // the lightbox owns the keys while open
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        void s.generate();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".rs-modal-ov")) return; // a dialog is up: it closes itself
      if (validPicker !== null) setPicker(null);
      else if (gear) setGear(false);
      else if (validPin) setPin(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s, validPicker, gear, validPin]);

  // ── the stack ──
  // a person without a character: its typed name (R15, "This person"), else "Person N" — or nothing yet
  const nameOf = (i: number) =>
    v.characterOf(i)?.name || people[i]?.name?.trim() || (people[i]?.face || many ? `Person ${i + 1}` : "Pick a character");
  const persons: StackPerson[] = people.map((c, i) => {
    const face = c.face ? c.face.preview || c.face.url : null;
    // the card shows the character's avatar (R12: thumbnail, else the default face) while the face
    // slot is still the character's own default; a per-video face or own pictures show themselves
    const ch = v.characterOf(i);
    const avatar = ch && (!c.face || v.isDefaultRef(i, "face")) ? (characterAvatar(ch) ?? face) : face;
    return {
      name: nameOf(i),
      avatar,
      role: many ? `Person ${i + 1}` : "Replaces",
      lifted: hover === `p:${i}` || validPin === `p:${i}`,
      onClick: () => togglePin(`p:${i}`),
      onMouseEnter: () => hoverIn(`p:${i}`),
      onMouseLeave: hoverOut,
      onName: () => setPicker((p) => (p === i ? null : i)),
      onRemove: many ? () => v.removePerson(i) : undefined,
    };
  });
  const clipLabel = clip
    ? clip.originalUrl
      ? `▶ ${fmtClock(clip.seconds ?? 0)} · trimmed`
      : `▶ ${clip.seconds ? fmtClock(clip.seconds) : "—"} · ${stem(clip.name ?? "clip")}`
    : undefined;
  const dropClip = (e: DragEvent) => {
    e.preventDefault();
    setClipOver(false);
    const f = Array.from(e.dataTransfer.files ?? []).find((x) => x.type.startsWith("video/"));
    if (f) return v.setClip(f);
    const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (url) v.setClipUrl(url);
  };

  // ── the run column ──
  const blocked = v.blockers[0];
  const onBlockedClick = () => {
    if (!blocked) return;
    if (v.keyMissing && blocked.startsWith("save your Atlas key")) v.openKeyPanel();
    else if (blocked.startsWith("Turn prompt enhance on")) setGear(true);
    // the prompt itself is edited in the Prompting sheet (the bar's Prompt view shows the notes since 2026-09-26)
    else if (blocked.startsWith("the edited prompt") || blocked.startsWith("the prompt is")) setGear(true);
    else if (blocked.startsWith("add the clip")) clipInput.current?.click();
    else if (blocked.startsWith("pick a character")) setPicker(0);
  };
  const usd = estWanUsd(v.duration, v.resolution);
  const lengthMode = typeof v.settings.duration === "number" ? "custom" : "auto";

  return (
    <>
      {/* the panels above the bar */}
      {activePerson !== null && activePerson < people.length && validPicker === null && (
        <RefsPanel
          v={v}
          i={activePerson}
          pinned={validPin === `p:${activePerson}`}
          onClose={() => {
            setPin(null);
            setHoverState(null);
          }}
          onKeep={() => hoverIn(`p:${activePerson}`)}
          onLeave={hoverOut}
          onPinned={() => setPin(`p:${activePerson}`)}
        />
      )}
      {active === "clip" && clip && validPicker === null && (
        <ClipPanel
          v={v}
          pinned={validPin === "clip"}
          onPin={() => setPin("clip")}
          onClose={() => {
            setPin(null);
            setHoverState(null);
          }}
          onKeep={() => hoverIn("clip")}
          onLeave={hoverOut}
          onReplace={() => clipInput.current?.click()}
        />
      )}
      {validPicker !== null && <CharacterPicker v={v} i={validPicker} onClose={() => setPicker(null)} />}
      {peek && <Peek x={peek.x} title={peek.title} sub={peek.sub} src={peek.src} w={peek.w} h={peek.h} />}
      {gear && <PromptingSheet v={v} lit={lit} onClose={() => setGear(false)} />}

      <div className="st-bar-wrap">
        <BarTabs />
        <div className="st-bar st-vbar">
          <StackLayout
            people={persons}
            max={v.maxPeople}
            onAddPerson={() => {
              v.addPerson();
              setWho(people.length);
            }}
            clip={
              <ClipCard
                url={clip ? clip.preview || clip.url || null : null}
                label={clipLabel}
                busy={clip?.uploading ? "uploading" : clip?.trimming ? "trimming" : undefined}
                onRemove={clip ? () => v.setClip(null) : undefined}
                over={clipOver}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!clipOver) setClipOver(true);
                }}
                onDragLeave={() => setClipOver(false)}
                onDrop={dropClip}
                onClick={() => (clip ? togglePin("clip") : clipInput.current?.click())}
                onMouseEnter={clip ? () => hoverIn("clip") : undefined}
                onMouseLeave={clip ? hoverOut : undefined}
                emptyTitle="+ Add the clip"
                emptySub="drop a video here"
              />
            }
          />
          <div className="st-bar-mid">
            <div className="st-viewseg">
              <span className="st-seg" role="tablist" aria-label="Wardrobe or prompt">
                <button type="button" role="tab" aria-selected={view === "wardrobe"} className={view === "wardrobe" ? "on" : undefined} onClick={() => setView("wardrobe")}>
                  Wardrobe
                </button>
                <button type="button" role="tab" aria-selected={view === "prompt"} className={view === "prompt" ? "on" : undefined} onClick={() => setView("prompt")}>
                  Prompt
                </button>
              </span>
            </div>
            {view === "wardrobe" ? (
              <WardrobeView v={v} who={Math.min(who, people.length - 1)} onWho={setWho} onPeek={onPeek} />
            ) : (
              <NotesPane v={v} />
            )}
          </div>
          <div className="st-bar-sep" />
          <RunColumn
            resolution={v.resolution}
            onResolution={(r) => v.setSettings({ resolution: r as typeof v.resolution })}
            length={{
              mode: lengthMode,
              auto: v.autoLength,
              value: typeof v.settings.duration === "number" ? v.settings.duration : v.autoLength,
              // never longer than the source clip (R7); no clip yet → the clip cap
              max: v.customMax ?? CLIP_MAX_SECONDS,
              onChange: ({ mode, value }) => v.setSettings({ duration: mode === "auto" ? "auto" : value }),
            }}
            cost={`≈ ${fmtUsdFlat(usd)}`}
            costNote={
              <>
                {v.resolution} · <span className="num">{v.duration} s</span> · on your Atlas key
                {v.needsGemini && (
                  <>
                    {" "}· <span className="st-nowrap">Prompt enhance <span className="num">≈ $0.01</span></span>
                  </>
                )}
              </>
            }
            ratio={{ value: v.ratio, options: WAN_RATIOS, onChange: (r) => v.setSettings({ ratio: r as typeof v.ratio }) }}
            sound={{ value: v.audio, onChange: (on) => v.setSettings({ audio: on }) }}
            gearOn={gear}
            onGear={() => setGear((g) => !g)}
            primary={{
              label: "Generate",
              shortcut: "⌘⏎",
              onClick: () => void s.generate(),
              blocked: blocked ? cap(blocked) : undefined,
              onBlockedClick,
            }}
          />
        </div>
      </div>
      <input
        ref={clipInput}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) v.setClip(f);
          e.target.value = "";
        }}
      />
    </>
  );
}
