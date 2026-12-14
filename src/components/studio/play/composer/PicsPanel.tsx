"use client";

// A plain model's pictures in the old bar (CSW3, 2026-12-01 — the Character swap handoff, section 7, screen 08; this
// morning's composer grid of 8fbb355 stood up in it): a panel with a grid 4 across (3:4), 8 apart. Each picture: its tag
// top left (img1…, vid1… — places among the ticked ones, pictures and reels apart; Prompt numbers 1, 2…), Remove
// top right, the use / leave-out box bottom right; drag to reorder (the tags follow live); an unticked one stays dimmed
// without a tag; one the model can never take is greyed with the reason. The last row: the dashed place ("Drop
// pictures here, or add") with the count at its right end and Clear beside it — when the last row has room, the place
// fills the rest of that row instead. A click on the place shows the right side's last source; a drag the bar takes lights it.
// CSW8: the same tile in fixed places — `SlotsPanel` (Character swap's bar: the picture or the reel to reproduce, her
// face, bust, body): no reorder, no use box, no last row; an empty place a dashed tile named for what goes there; ↶ at
// the bottom right puts hers back; a drop aimed at a tile (data-bar-place) lands in it.
// AU1 (2026-12-12): a model with an audio input — its sounds (lib/studio/sounds.ts) are tiles in the same grid after the
// pictures: a play button over the sound's bars and its name, its tag (aud1…) and length top left, Remove, the use box;
// a click plays it (one sound on the page at a time). Under the grid: the sounds' count, and her voices one pick away
// ("Add her voice").
// AM2 (2026-12-14): a picture already made for her, when the bar holds several, has its mark bottom left (made/MadeMark.tsx).
// DZ1 (2026-12-13): what is on its way in waits IN the panel — a waiting tile each ("Bringing it over…", the engines'
// look), before the dashed place; a fixed place being brought into shows it on its own tile (<DropHere bringing>).

import { useEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import type { StudioPic } from "@/lib/studio/play";
import { tagsOf } from "@/lib/studio/tags";
import { moved, useReorder } from "@/components/ui/useReorder";
import { DropHere, useBringing } from "../source/useBar";
import { dragPicProps } from "@/lib/mediaDrop";
import { Icon, Menu } from "@/components/blueprints/bits";
import { claimPlayback, releasePlayback } from "@/components/voice/onePlayer";
import type { StudioSound } from "@/lib/studio/sounds";
import type { AgencyVoice } from "@/lib/trending/agencyVoices";
import { barHeights, seededBars } from "@/lib/voiceWave";
import { fmtClock } from "@/components/feed/feedItems";
import MadeMark from "../made/MadeMark";
import { Media } from "../shared";
import { ToolIcon } from "../toolIcons";

const COLS = 4;

/** a reel's small ▶ (drawn, not a character: some fonts paint ▶ as an emoji) */
export function PlayMark() {
  return (
    <svg width={6} height={7} viewBox="0 0 6 7" aria-hidden>
      <path d="M0 0l6 3.5L0 7z" fill="currentColor" />
    </svg>
  );
}

/** a reel's length after its tag: ▶ 0:12 */
function Len({ s }: { s: number | null | undefined }) {
  return s ? (
    <span className="len">
      <PlayMark />
      {fmtClock(s)}
    </span>
  ) : null;
}

/** one tile: the picture (a click: `onOpen`), its tag top left, Remove top right, then the caller's (the use box, ↶) */
function Tile({ pic, className, title, tag, onOpen, openLabel, openTab = false, onRemove, removeLabel, rest, children }: {
  pic: StudioPic;
  className: string;
  title: string;
  tag: ReactNode;
  onOpen: () => void;
  openLabel: string;
  /** the picture's click is reached by Tab (a fixed place's pick) */
  openTab?: boolean;
  onRemove: (() => void) | null;
  removeLabel: string;
  rest?: HTMLAttributes<HTMLDivElement> & { draggable?: boolean; "data-bar-place"?: string };
  children?: ReactNode;
}) {
  return (
    <div className={`cp-cell${className}`} title={title} {...rest}>
      <button type="button" className="m" onClick={onOpen} aria-label={openLabel} tabIndex={openTab ? undefined : -1}>
        <Media url={pic.url} kind={pic.kind} />
      </button>
      {tag}
      {onRemove ? (
        <button type="button" className="rx" onClick={onRemove} aria-label={removeLabel} title="Remove">
          {Icon.x(9)}
        </button>
      ) : null}
      {/* AM2 · several photos: this one was already made for her */}
      <MadeMark pic={pic} />
      {children}
    </div>
  );
}

/** AU1: the panel's sounds (a model with an audio input, or ones kept from one) and her voices to add */
export type PanelSounds = {
  list: readonly StudioSound[];
  /** each sound's tag ("aud1"; "" left out) */
  tags: readonly string[];
  /** why every sound is greyed (the model takes none), else null */
  refused: string | null;
  /** the sounds' count under the grid ("Sounds 1 of 10"; "" = the model takes none) */
  line: string;
  onTick: (url: string) => void;
  onRemove: (url: string) => void;
  /** her agency voices not in the bar yet (none: no menu) */
  hers: readonly AgencyVoice[];
  onHer: (voiceId: string) => void;
  /** the voice being copied over now */
  bringing: string | null;
};

const SOUND_BARS = 18;

/** AU1: one sound's tile — a click plays it (one sound at a time on the page), again pauses */
function SoundTile({ s, tag, why, onTick, onRemove }: { s: StudioSound; tag: string; why: string | null; onTick: () => void; onRemove: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [len, setLen] = useState<number | null>(null);
  const bars = useMemo(() => barHeights(seededBars(s.url, SOUND_BARS), 20, 3), [s.url]);
  useEffect(() => {
    const a = audio.current;
    // its length when the file's head was read before this ran (a cached file)
    if (a && a.readyState >= 1 && Number.isFinite(a.duration)) setLen(Math.max(1, Math.round(a.duration)));
    return () => {
      a?.pause();
      releasePlayback(a);
    };
  }, []);
  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) {
      claimPlayback(a);
      void a.play().catch(() => setPlaying(false));
    } else a.pause();
  };
  return (
    <div className={`cp-cell cp-snd${s.off ? " off" : ""}${why ? " no" : ""}${playing ? " playing" : ""}`} title={why ?? `${s.label}${s.from ? ` · ${s.from}` : ""}${s.off ? " · left out" : ""}`}>
      <button type="button" className="m" onClick={toggle} aria-label={playing ? `Pause ${s.label}` : `Play ${s.label}`}>
        <span className="sp" aria-hidden>
          {playing ? Icon.pause(12) : Icon.play(12)}
        </span>
        <span className="sb" aria-hidden>
          {bars.map((h, i) => (
            <i key={i} style={{ height: h }} />
          ))}
        </span>
        <span className="sn">{s.label}</span>
      </button>
      {tag ? <span className="at">{tag}</span> : null}
      {len ? <span className="sl">{fmtClock(len)}</span> : null}
      <button type="button" className="rx" onClick={onRemove} aria-label={`Remove ${s.label}`} title="Remove">
        {Icon.x(9)}
      </button>
      <button type="button" className={`ck${s.off ? "" : " on"}`} onClick={onTick} aria-pressed={!s.off} aria-label={s.off ? "Left out: tick to use it" : `${tag}: used, untick to leave it out`} title={why ?? (s.off ? "Use it" : "Leave it out")}>
        {s.off ? null : Icon.check(10)}
      </button>
      <audio
        ref={audio}
        src={s.url}
        preload="metadata"
        onLoadedMetadata={(e) => setLen(Number.isFinite(e.currentTarget.duration) ? Math.max(1, Math.round(e.currentTarget.duration)) : null)}
        onPlay={() => setPlaying(true)}
        onPause={(e) => (setPlaying(false), releasePlayback(e.currentTarget))}
        onEnded={(e) => (setPlaying(false), releasePlayback(e.currentTarget))}
      />
    </div>
  );
}

/** TR2 · DZ1: a waiting tile — one on its way into the place (a Trending copy, a file uploading) */
const waitSlot = (key: string): PicSlot => ({ key, pic: null, tag: "", onClick: null, clickLabel: "Bringing it over", empty: "Bringing it over…", onRemove: null, onBack: null, busy: true });

/** a waiting tile in a plain panel (the same tile as a fixed panel's `waitSlot`) */
function WaitTile() {
  return (
    <div className="cp-cell cp-slot busy" role="status" aria-busy>
      <span className="w">
        <span>Bringing it over…</span>
      </span>
    </div>
  );
}

export default function PicsPanel({ pics, label, place, count, refused, seconds, ready, incoming = 0, onTick, onRemove, onMove, onAdd, onOpen, onFrame, onClear, numbering = tagsOf, sounds }: {
  pics: readonly StudioPic[];
  /** the block's name for screen readers ("Pictures", "Pictures or a reel") */
  label: string;
  /** the dashed place's words ("Drop pictures here, or add") */
  place: string;
  /** "4 of 10" (null: none shown) */
  count: string | null;
  /** a kind the model never takes: greyed, the reason in its tooltip */
  refused: (p: StudioPic) => string | null;
  /** a reel's length (its tag shows it) */
  seconds: (url: string) => number | null;
  /** CSW2: a drag the bar's place takes is on ("Drop it here") */
  ready: boolean;
  /** DZ1: how many are on their way in (a waiting tile each) */
  incoming?: number;
  onTick: (url: string) => void;
  onRemove: (url: string) => void;
  onMove: (from: number, to: number) => void;
  /** a click on the dashed place */
  onAdd: () => void;
  onOpen?: (url: string) => void;
  /** CSW8: a frame whose reel is known — its tag is a button: the frame picker on that reel (null = not one) */
  onFrame?: (p: StudioPic) => (() => void) | null;
  onClear: (() => void) | null;
  numbering?: (pics: readonly { kind: "image" | "video"; off?: boolean }[]) => string[];
  /** AU1: the sounds (none: no sound tiles, no menu) */
  sounds?: PanelSounds;
}) {
  const reorder = useReorder(onMove);
  // the tags while a tile is dragged: as if it were dropped where it hovers
  const order = useMemo(() => (reorder.dragging !== null && reorder.target !== null ? moved(pics, reorder.dragging, reorder.target) : pics), [pics, reorder.dragging, reorder.target]);
  const tags = useMemo(() => {
    const t = numbering(order);
    return new Map(order.map((p, i) => [p.url, t[i]] as const));
  }, [order, numbering]);
  const snd = sounds?.list ?? [];
  const rest = (pics.length + snd.length + incoming) % COLS;
  // the place fills the last row's room, else it is a row of its own
  const inRow = rest !== 0;
  const style = (inRow ? { gridColumn: `span ${COLS - rest}` } : undefined) as CSSProperties | undefined;
  return (
    <section className={`bp-sec st-step cp-panel src-place${ready ? " over" : ""}`} aria-label={label}>
      <DropHere on={ready} />
      <div className="cp-grid">
        {pics.map((p, i) => {
          const tag = tags.get(p.url) ?? "";
          const why = refused(p);
          const s = p.kind === "video" ? seconds(p.url) : null;
          const reFrame = onFrame?.(p) ?? null;
          return (
            <Tile
              key={p.url}
              pic={p}
              className={`${p.off ? " off" : ""}${why ? " no" : ""}${reorder.dragging === i ? " lift" : ""}${reorder.target === i && reorder.dragging !== i ? " target" : ""}`}
              title={why ?? `${p.label || "Picture"}${p.from ? ` · ${p.from}` : ""}${p.off ? " · left out" : ""} · drag to move it`}
              rest={reorder.itemProps(i, dragPicProps(p).onDragStart)}
              tag={
                reFrame ? (
                  <button type="button" className="at tag" onClick={reFrame} title={`${p.label} — pick another frame`} aria-label={`${tag || p.label}: pick another frame`}>
                    {ToolIcon.keyframe(11)}
                    {tag}
                  </button>
                ) : tag || s ? (
                  <span className="at">
                    {tag}
                    <Len s={s} />
                  </span>
                ) : null
              }
              onOpen={() => onOpen?.(p.url)}
              openLabel={`See ${p.label || tag || "it"} bigger`}
              onRemove={() => onRemove(p.url)}
              removeLabel={`Remove ${p.label || "it"}`}
            >
              <button
                type="button"
                className={`ck${p.off ? "" : " on"}`}
                onClick={() => onTick(p.url)}
                aria-pressed={!p.off}
                aria-label={p.off ? "Left out: tick to use it" : `${tag}: used, untick to leave it out`}
                title={why ?? (p.off ? "Use it" : "Leave it out")}
              >
                {p.off ? null : Icon.check(10)}
              </button>
            </Tile>
          );
        })}
        {snd.map((x, i) => (
          <SoundTile key={x.url} s={x} tag={sounds?.tags[i] ?? ""} why={sounds?.refused ?? null} onTick={() => sounds?.onTick(x.url)} onRemove={() => sounds?.onRemove(x.url)} />
        ))}
        {Array.from({ length: incoming }, (_, i) => (
          <WaitTile key={`wait:${i}`} />
        ))}
        <div className={`cp-last${inRow ? " in" : ""}`} style={style}>
          <button type="button" className="cp-place" onClick={onAdd} title="Trending, Saved, her photos and templates on the right: drag one in, or press + on it">
            <span className="w">
              {Icon.plus(14)} {place}
            </span>
            {count ? <Count line={count} /> : null}
          </button>
          {onClear && !inRow ? (
            <button type="button" className="lnk cp-clear" onClick={onClear}>
              Clear
            </button>
          ) : null}
        </div>
      </div>
      {sounds && (sounds.line || sounds.hers.length) ? <HerVoices sounds={sounds} /> : null}
    </section>
  );
}

/** AU1: the sounds' count and "Add her voice" (her agency voices not in the bar yet) under a panel's grid */
function HerVoices({ sounds }: { sounds: PanelSounds }) {
  return (
    <div className="cp-hers">
      <span className="l">{sounds.line}</span>
      {sounds.hers.length ? (
        <Menu
          label="Add her voice"
          value={null}
          placeholder={sounds.bringing ? "Adding…" : "Add her voice"}
          options={sounds.hers.map((v) => ({ value: v.voice_id, label: v.voice_name, ...(v.note ? { note: v.note } : {}) }))}
          onPick={(id) => sounds.onHer(id)}
        />
      ) : null}
    </div>
  );
}

/** SC-1L: a group's sound tiles */
function GroupSoundTiles({ sounds }: { sounds: GroupSounds }) {
  return (
    <>
      {sounds.list.map((x, i) => (
        <SoundTile key={x.url} s={x} tag={sounds.tags[i] ?? ""} why={sounds.refused} onTick={() => sounds.onTick(x.url)} onRemove={() => sounds.onRemove(x.url)} />
      ))}
    </>
  );
}

/** the count line, a part per kind ("Pictures 3 of 30", "Videos 0 of 10"): one line beside the words, or stacked when
 *  the place fills a single tile of the last row (OV1 — the line never pushes past the panel) */
function Count({ line }: { line: string }) {
  return (
    <span className="c">
      {line.split(" · ").map((t, i) => (
        <span key={i} className="ci">
          {t}
        </span>
      ))}
    </span>
  );
}

/** one fixed place of `SlotsPanel` */
export type PicSlot = {
  key: string;
  /** what is in it (null: a dashed tile with `empty`'s words) */
  pic: StudioPic | null;
  /** its tag top left ("To reproduce", "Face"; a picture's Frame / Slide tag — a Frame tag shows the keyframe mark and its time) */
  tag: string;
  /** a reel's length after its tag */
  seconds?: number | null;
  /** the tag as a button (a Frame tag whose reel is known: Pick another frame) */
  onTag?: (() => void) | null;
  /** a click on it (a picture: see it bigger, or pick another; empty: where one comes from); null = nothing to do */
  onClick: (() => void) | null;
  clickLabel: string;
  /** empty: the dashed tile's words ("Drop the picture to reproduce", "Body") */
  empty: string;
  onRemove: (() => void) | null;
  /** ↶ bottom right: hers back (the bar replaced or took out hers) */
  onBack: (() => void) | null;
  backLabel?: string;
  /** being picked now (Her photos open for it) */
  on?: boolean;
  /** a drop aimed at this tile lands in this bar place (BarPlace.aimed); `over` while a drag it takes is over it */
  place?: string;
  over?: boolean;
  /** BK1: an empty place that adds (the + and the words in ink: "Drop the reel to reproduce", "Drop more reels") */
  add?: boolean;
  /** BK1: a small count under an empty place's words ("3 reels") */
  count?: string | null;
  /** BK1: the tile that says "Drop it here" while the panel's own place takes the drag (else the first) */
  drop?: boolean;
  /** DG4: a small slot under this tile (its own place: a picture of its own, or empty and dashed) */
  under?: PicSlot;
  /** TR2: a waiting tile — one on its way into the place ("Bringing it over…") */
  busy?: boolean;
  /** DZ1: how many are on their way into this tile from a place of the block's own (the Carousel's picture, an engine's
   *  "any other picture" place) — shown on it as "Bringing it over…" */
  bringing?: number;
};

/** CSW8: the panel in fixed places (Character swap's bar). `ready` = the panel's own place takes the drag: "Drop it
 *  here" on the first place */
/** a labelled group of the panel's places (12-01, Character swap: the pictures to swap apart from her references) */
/** `place`: DG2 — a drag let go anywhere over the group lands in that bar place (an aimed place, or the bar's own) */
/** SC-1L: a group's sound tiles (the Studio's sounds, as a plain model's panel shows them), before its add tile */
export type GroupSounds = PanelSounds;
export type SlotGroup = { key: string; title: string; note?: string | null; bulk?: boolean; place?: string; slots: readonly PicSlot[]; sounds?: GroupSounds };

/** `className`: SC1 — an engine's own panel class (Seedance creative's tags must stay whole on a phone).
 *  DZ1: an aimed tile (its `place`) or group shows what is on its way into it by itself (useBringing); a tile shows a
 *  place of the block's own through `PicSlot.bringing` */
export function SlotsPanel({ label, slots, groups, ready, className }: { label: string; slots?: readonly PicSlot[]; groups?: readonly SlotGroup[]; ready: boolean; className?: string }) {
  const into = useBringing();
  // DZ1: a group that is a drop place (DG2) gets a waiting tile per item on its way in, before its add tile
  const parts: readonly SlotGroup[] = (groups ?? [{ key: "all", title: "", slots: slots ?? [] }]).map((g) => {
    const n = into(g.place);
    if (!n) return g;
    const waits = Array.from({ length: n }, (_, i) => waitSlot(`${g.key}:wait:${i}`));
    const last = g.slots[g.slots.length - 1];
    return { ...g, slots: last && !last.pic && last.add ? [...g.slots.slice(0, -1), ...waits, last] : [...g.slots, ...waits] };
  });
  const all = parts.flatMap((g) => g.slots);
  const over = ready || all.some((s) => s.over);
  const dropAt = Math.max(0, all.findIndex((s) => s.drop));
  let at = 0;
  const cell = (s: PicSlot, here: ReactNode, extra: string) => {
    const back = s.onBack ? (
      <button type="button" className="bk" onClick={s.onBack} aria-label={s.backLabel ?? "Put hers back"} title={s.backLabel ?? "Put hers back"}>
        {Icon.undo(10)}
      </button>
    ) : null;
    if (!s.pic)
      return (
        <div key={s.key} className={`cp-cell cp-slot${extra}${s.on ? " on" : ""}${s.add ? " add" : ""}${s.busy ? " busy" : ""}`} aria-busy={s.busy || undefined} data-bar-place={s.place}>
          <button type="button" className="w" onClick={s.onClick ?? undefined} disabled={!s.onClick} title={s.clickLabel} aria-label={`${s.empty}: ${s.clickLabel}`}>
            {s.add ? Icon.plus(14) : null}
            <span>{s.empty}</span>
            {s.count ? <span className="c">{s.count}</span> : null}
          </button>
          {back}
          {here}
        </div>
      );
    return (
      <Tile
        key={s.key}
        pic={s.pic}
        className={`${extra}${s.on ? " on" : ""}${s.onClick ? "" : " still"}`}
        title={s.clickLabel}
        rest={s.place ? { "data-bar-place": s.place } : undefined}
        tag={
          s.onTag ? (
            <button type="button" className="at tag" onClick={s.onTag} title={`${s.tag} — pick another frame`} aria-label={`${s.tag}: pick another frame`}>
              {ToolIcon.keyframe(11)}
              {s.tag.replace(/^Frame\s*/, "")}
            </button>
          ) : s.tag || s.seconds ? (
            <span className="at">
              {s.tag}
              <Len s={s.seconds} />
            </span>
          ) : null
        }
        onOpen={s.onClick ?? (() => {})}
        openLabel={s.clickLabel}
        openTab
        onRemove={s.onRemove}
        removeLabel={`Remove ${s.tag.toLowerCase()}`}
      >
        {back}
        {here}
      </Tile>
    );
  };
  return (
    <section className={`bp-sec st-step cp-panel cp-slots src-place${over ? " over" : ""}${groups ? " grouped" : ""}${className ? ` ${className}` : ""}`} aria-label={label}>
      {parts.map((g) => (
        <div key={g.key} className="cp-group" data-bar-place={g.place}>
          {g.title ? (
            <div className="cp-ghd">
              <b>{g.title}</b>
              {g.bulk ? <span className="bulk">Bulk</span> : null}
              {g.note ? <span className="n">{g.note}</span> : null}
            </div>
          ) : null}
          <div className="cp-grid">
            {g.slots.map((s, k) => {
              const i = at++;
              const main = cell(s, <DropHere on={i === dropAt ? ready : !!s.over} bringing={s.busy ? 0 : (s.place === g.place ? 0 : into(s.place)) + (s.bringing ?? 0)} />, "");
              // SC-1L: the group's sounds sit before its add tile (after the last tile when it has none)
              const snd = g.sounds && k === g.slots.length - 1 ? (s.pic ? "after" : "before") : null;
              const tiles = snd && g.sounds ? <GroupSoundTiles key={`${s.key}:sounds`} sounds={g.sounds} /> : null;
              // DG4: a small slot under a tile (Describe & generate's clothing per picture), its own drop place
              const one = s.under ? (
                <div key={s.key} className="cp-pair">
                  {main}
                  {cell(s.under, <DropHere on={!!s.under.over} bringing={into(s.under.place)} />, " cp-under")}
                </div>
              ) : main;
              return snd === "before" ? [tiles, one] : snd === "after" ? [one, tiles] : one;
            })}
          </div>
          {g.sounds && (g.sounds.line || g.sounds.hers.length) ? <HerVoices sounds={g.sounds} /> : null}
        </div>
      ))}
    </section>
  );
}
