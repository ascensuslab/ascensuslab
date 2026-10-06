"use client";

// Studio › Video's generation bar and everything that opens above it (docs/REDESIGN_2026-09.md
// §5 R1 · round 2 "4b", 2026-09-26: the 236 px bar). Rendered straight into the main panel
// (position:relative), so the bar, the panels (bottom 306), the peeks and the gear sheet share
// one coordinate space.
//   Stack (262): the clip card (hover → ClipPanel, click → pinned) with the person cards fanned on
//   top (hover → RefsPanel; click → SELECT that person + pin the RefsPanel; Esc / ✕ unpins, the
//   selection stays; the name ▾ → CharacterPicker; ✕ removes a person but the last) and
//   "+ person n/3". With 2+ people the selected card has the --select border and sits on top;
//   selection defaults to person 1.
//   Middle: BarSlots (Outfit 102 — the SELECTED person's, its avatar pill cycles the selection —
//   · Background 102 · Props 94) · 1 px line · BarPane (Notes | Prompt, default Notes, kept in
//   localStorage rs.bar.pane). Hovering an input lights its tokens (in the pane and the sheet).
//   RunColumn: resolution, length (Auto = the clip's, Custom = a slider 2 … the clip's whole
//   seconds, in the same row), ratio | sound side by side, the cost on the Atlas key (+ prompt
//   enhance's cent when it will run), the gear (PromptingSheet) and Generate (⌘⏎) =
//   useStudioState.generate(). Blocked: the verb stays, the first reason replaces the cost note;
//   a missing Atlas key opens the Account menu's key dialog; a bad edited prompt opens the pane's
//   Prompt mode.
// Esc closes the topmost layer (picker › sheet › pinned panel).
// Phone (≤ 700 px, 2026-09-27 — design/handoff-mobile-2026-09-27 M1–M3): the same bar, re-laid by
// stone.css as a bottom sheet above the tab bar. Collapsed = the phone-only summary (grabber, "Video
// · Wan 3.0 … Outfit · Background · Notes ⌃", the mini stack, the name, the cost, Generate); a tap
// anywhere but Generate expands it into the full bar as one scrolling column (the cost + gear +
// Generate pinned at its foot). No hover on phone: a tap on the clip / a person pins its panel as a
// sheet; the Peek is off (a slot tap opens the finder). A click-catcher behind the sheets closes the
// topmost layer, then the sheet.
// Studio › Image (2026-09-29): BarTabs is the Video | Image row (StudioNext mounts this bar or
// ImageBar); on phone the sheet's header carries the Video | Image seg (PhoneModeSeg) where it said
// "Video". ⌘⏎ is this bar's only while the Video tab is shown.
// INSTANT (2026-10-06, docs/INSTANT.md): the phone mini's clip is its poster still (VideoStill), never the mp4.

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import RunColumn, { fmtClock } from "@/components/bar/RunColumn";
import { ClipCard, StackLayout, type StackPerson } from "@/components/bar/Stack";
import Peek, { peekX, type PeekProps } from "@/components/bar/Peek";
import ClipPanel from "@/components/studio/ClipPanel";
import RefsPanel from "@/components/studio/RefsPanel";
import CharacterPicker from "@/components/studio/CharacterPicker";
import BarSlots, { type PeekAsk } from "@/components/studio/BarSlots";
import BarPane, { PANE_KEY, type PaneMode } from "@/components/studio/BarPane";
import PromptingSheet from "@/components/studio/PromptingSheet";
import BarTabs, { PhoneModeSeg, takeSheetCarry } from "@/components/studio/BarTabs";
import { estWanUsd, fmtUsdFlat } from "@/lib/pricing";
import { characterAvatar } from "@/lib/characters";
import { WAN_RATIOS } from "@/lib/wan/settings";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";
import { thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import VideoStill from "@/components/ui/VideoStill";

const HIDE_MS = 180; // a panel waits this long after the pointer leaves (room to reach it)

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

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
  const [pane, setPaneState] = useState<PaneMode>("notes");
  const [clipOver, setClipOver] = useState(false);
  const clipInput = useRef<HTMLInputElement>(null);
  const phone = useIsPhone();
  // phone: the bar sheet expanded (collapsed = the summary row above the tab bar)
  const [sheetOpen, setSheetOpen] = useState(false);
  // phone: switched here from the Image tab's open sheet — this sheet opens too
  useEffect(() => {
    if (takeSheetCarry()) queueMicrotask(() => setSheetOpen(true));
  }, []);

  // the Notes | Prompt choice outlives a reload (per device)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PANE_KEY);
      if (saved === "prompt") queueMicrotask(() => setPaneState("prompt"));
    } catch {}
  }, []);
  const setPane = (x: PaneMode) => {
    setPaneState(x);
    try {
      localStorage.setItem(PANE_KEY, x);
    } catch {}
  };

  // a removed person can't stay pinned / picked / active
  const pinnedPerson = pin?.startsWith("p:") ? Number(pin.slice(2)) : null;
  const validPin = pinnedPerson === null || pinnedPerson < people.length ? pin : null;
  const validPicker = picker !== null && picker < people.length ? picker : null;
  // the selected person (whose outfit the slot shows) — person 1 unless picked
  const sel = Math.max(0, Math.min(who, people.length - 1));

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
    if (k.startsWith("o:")) return v.order.filter((u) => u.char === sel && u.role === "outfit").map((u) => u.token);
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
    setPeek({
      key: p.key,
      x: peekX(p.el, panel, p.w),
      title: p.title,
      sub: p.sub,
      src: p.frame ? p.src : thumbUrl(p.src, 400),
      w: p.w,
      h: p.h,
      token: p.token,
      frame: p.frame,
    });
  };

  // ── keys: ⌘⏎ generates; Esc closes the topmost layer ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (s.lightboxId) return; // the lightbox owns the keys while open
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        if (s.mode !== "video") return; // the Image tab's bar owns ⌘⏎ then
        e.preventDefault();
        void s.generate();
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".rs-modal-ov")) return; // a dialog is up: it closes itself
      if (validPicker !== null) setPicker(null);
      else if (gear) setGear(false);
      else if (validPin) setPin(null);
      else if (sheetOpen) setSheetOpen(false); // phone only (never open on desktop)
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s, validPicker, gear, validPin, sheetOpen]);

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
      selected: many && i === sel,
      // a click selects the person (the Outfit slot follows) and pins their references
      onClick: () => {
        setWho(i);
        togglePin(`p:${i}`);
      },
      // phone: no hover — the tap (onClick) pins the references sheet
      onMouseEnter: phone ? undefined : () => hoverIn(`p:${i}`),
      onMouseLeave: phone ? undefined : hoverOut,
      onName: () => setPicker((p) => (p === i ? null : i)),
      onRemove: many ? () => v.removePerson(i) : undefined,
    };
  });
  // round 2: the 118 px card shows the length only (the name is the ClipPanel's title and the tooltip)
  const clipLabel = clip
    ? clip.originalUrl
      ? `▶ ${fmtClock(clip.seconds ?? 0)} · trimmed`
      : `▶ ${clip.seconds ? fmtClock(clip.seconds) : "—"}`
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
    // a bad hand edit: the pane's Prompt mode shows it (the sheet stays one click away on the gear)
    else if (blocked.startsWith("the edited prompt") || blocked.startsWith("the prompt is")) setPane("prompt");
    else if (blocked.startsWith("add the clip")) clipInput.current?.click();
    else if (blocked.startsWith("pick a character")) setPicker(0);
  };
  const usd = estWanUsd(v.duration, v.resolution);
  const lengthMode = typeof v.settings.duration === "number" ? "custom" : "auto";
  const costNote = (
    <>
      {v.resolution} · <span className="num">{v.duration} s</span> · on your Atlas key
      {v.needsGemini && (
        <>
          {" "}· <span className="st-nowrap">Prompt enhance <span className="num">≈ $0.01</span></span>
        </>
      )}
    </>
  );

  // ── phone: the layers above the bar sheet, and what a tap on the click-catcher closes ──
  const layerOpen = validPicker !== null || gear || validPin !== null;
  const closeTop = () => {
    if (validPicker !== null) setPicker(null);
    else if (gear) setGear(false);
    else if (validPin) {
      setPin(null);
      setHoverState(null);
    } else setSheetOpen(false);
  };
  const generateOrExplain = () => {
    if (!blocked) return void s.generate();
    setSheetOpen(true); // the reason sits in the sheet's footer
    onBlockedClick();
  };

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
      {peek && <Peek x={peek.x} title={peek.title} sub={peek.sub} src={peek.src} w={peek.w} h={peek.h} token={peek.token} frame={peek.frame} />}
      {gear && <PromptingSheet v={v} lit={lit} onClose={() => setGear(false)} />}

      {phone && (sheetOpen || layerOpen) && <div className={`st-pscrim${layerOpen ? " top" : ""}`} onClick={closeTop} aria-hidden />}
      <div className={phone ? `st-bar-wrap st-pbar${sheetOpen ? " open" : ""}` : "st-bar-wrap"}>
        {!phone ? (
          <BarTabs />
        ) : sheetOpen ? (
          <div className="st-pbar-head">
            <span className="st-pbar-grab" aria-hidden />
            <PhoneModeSeg open />
            <span className="k">Wan 3.0</span>
            <span className="st-spacer" />
            <button type="button" className="st-pbar-chev" title="Close" aria-label="Close the generation bar" onClick={() => setSheetOpen(false)}>
              <Chevron down />
            </button>
          </div>
        ) : (
          <PhoneBarSummary
            clipUrl={clip ? clip.preview || clip.url || null : null}
            clipLen={clip?.seconds ? fmtClock(clip.seconds) : null}
            person={persons[0] ?? null}
            names={people.map((_, i) => nameOf(i)).join(" + ")}
            cost={`≈ ${fmtUsdFlat(usd)}`}
            note={blocked ? cap(blocked) : costNote}
            blocked={!!blocked}
            onOpen={() => setSheetOpen(true)}
            onGenerate={generateOrExplain}
          />
        )}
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
                onMouseEnter={clip && !phone ? () => hoverIn("clip") : undefined}
                onMouseLeave={clip && !phone ? hoverOut : undefined}
                emptyTitle="+ Add the clip"
                emptySub="drop a video here"
              />
            }
          />
          <div className="st-bar-mid">
            <BarSlots
              v={v}
              who={sel}
              onNextWho={() => {
                const next = (sel + 1) % people.length;
                setWho(next);
                // a pinned person's references follow the selection
                if (pinnedPerson !== null) setPin(`p:${next}`);
              }}
              onPeek={onPeek}
            />
            <div className="st-bar-sep" />
            <BarPane v={v} lit={lit} mode={pane} onMode={setPane} />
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
            costNote={costNote}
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

/** The chevron of the phone bar's header (up = open, down = close). */
function Chevron({ down }: { down?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={down ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6"} />
    </svg>
  );
}

/** Phone only (M1): the collapsed bar — grabber, the header row, the mini stack (clip 64×114 −2°,
 *  person 62×86 3°), the name, the cost + note, Generate. A tap anywhere but Generate opens the sheet. */
function PhoneBarSummary({ clipUrl, clipLen, person, names, cost, note, blocked, onOpen, onGenerate }: {
  clipUrl: string | null;
  clipLen: string | null;
  person: StackPerson | null;
  names: string;
  cost: string;
  note: ReactNode;
  blocked: boolean;
  onOpen: () => void;
  onGenerate: () => void;
}) {
  return (
    <div className="st-pbar-mini" onClick={onOpen}>
      <span className="st-pbar-grab" aria-hidden />
      <div className="st-pbar-hd">
        <PhoneModeSeg />
        <span className="k">Wan 3.0</span>
        <span className="st-spacer" />
        <span className="s">Outfit · Background · Notes</span>
        <button type="button" className="st-pbar-chev" title="Open" aria-label="Open the generation bar" aria-expanded={false}>
          <Chevron />
        </button>
      </div>
      <div className="st-pbar-body">
        <div className="st-pbar-stack" aria-hidden>
          <div className={`clip${clipUrl ? "" : " none"}`}>
            {clipUrl ? (
              <>
                <VideoStill src={clipUrl} thumbWidth={200} hoverPlay={false} />
                {clipLen && <span className="len num">▶ {clipLen}</span>}
              </>
            ) : (
              <span>+ clip</span>
            )}
          </div>
          {person?.avatar ? (
            <div className="person">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(person.avatar, 200)} alt="" />
            </div>
          ) : (
            <div className="person none">
              <span>+ person</span>
            </div>
          )}
        </div>
        <div className="st-pbar-info">
          <div className="m">
            <b title={names}>{names}</b>
            <span className="cost num">{cost}</span>
            <span className={`note${blocked ? " why" : ""}`}>{note}</span>
          </div>
          <button
            type="button"
            className="st-primary"
            aria-disabled={blocked || undefined}
            onClick={(e) => {
              e.stopPropagation();
              onGenerate();
            }}
          >
            Generate
          </button>
        </div>
      </div>
    </div>
  );
}
