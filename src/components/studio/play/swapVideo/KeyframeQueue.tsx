"use client";

// KP1 (2026-12-02 — the owner: "by default it should prompt u to select keyframe when u run the videos"): the keyframe
// picker of Character swap in the Video Studio. Generate opens it over the page on the press's reels, one after the
// other ("Reel 2 of 5"): the Keyframe tool's player (../tools/KeyframePlayer.tsx — ← → a frame, ⇧ ten, the space bar
// plays), Enter or "Use this frame" takes the time and moves on, Back goes a reel back, a reel's tile jumps to it (✓ once
// picked). The last reel's button sends the press (its words and price given). Only the time is kept: the run takes the
// frame on the worker (free). A try waiting at its Keyframe step (Neon's pick refused) opens it on its reel the same way.

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/blueprints/bits";
import { ToolIcon } from "../toolIcons";
import { Media } from "../shared";
import { KeyframePlayer } from "../tools/KeyframePlayer";
import { clock, pickedAt } from "@/lib/characterSwap/video";
import { SWAP_VIDEO_MAX_SECONDS } from "@/lib/characterSwap/videoDefinition";
import type { KeyframeAsk } from "./useSwapVideo";
import "../frame/frame.css";

export function KeyframeQueue({ ask, onClose }: { ask: KeyframeAsk; onClose: () => void }) {
  const n = ask.items.length;
  const [i, setI] = useState(0);
  const [times, setTimes] = useState<(number | null)[]>(() => ask.items.map(() => null));
  const [at, setAt] = useState(ask.items[0]?.at ?? 0);
  const [len, setLen] = useState(0);
  const item = ask.items[i];

  const goTo = useCallback((j: number, kept: (number | null)[]) => {
    setI(j);
    setAt(kept[j] ?? ask.items[j].at);
    setLen(0);
  }, [ask.items]);
  const take = useCallback(() => {
    if (!len) return;
    const next = times.map((x, j) => (j === i ? at : x));
    setTimes(next);
    // the next reel not picked yet (after this one, then from the start); none left = the press goes
    const after = [...next.keys()].slice(i + 1).concat([...next.keys()].slice(0, i)).find((j) => next[j] === null);
    if (after === undefined) {
      onClose();
      ask.done(next.map((x, j) => x ?? ask.items[j].at));
    } else goTo(after, next);
  }, [len, times, i, at, goTo, onClose, ask]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        take();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, take]);

  if (!item) return null;
  const left = times.filter((x, j) => x === null && j !== i).length;
  const goes = left === 0;
  const over = len > SWAP_VIDEO_MAX_SECONDS && at > SWAP_VIDEO_MAX_SECONDS - 0.1;
  return (
    <div className="bp-ov fp-ov" onClick={onClose} role="dialog" aria-modal="true" aria-label="Pick the keyframes">
      <div className="bp-sheet fp-sheet csv-kq" onClick={(e) => e.stopPropagation()}>
        <div className="hd">
          <span className="t">{n > 1 ? `Pick the keyframe · ${i + 1} of ${n}` : "Pick the keyframe"}</span>
          <span className="m">The frame she is swapped into. ← → a frame, Enter takes it</span>
        </div>
        {n > 1 ? (
          <div className="csv-kqreels" aria-label="The reels">
            {ask.items.map((x, j) => (
              <button key={x.key} type="button" className={`th${j === i ? " on" : ""}`} onClick={() => goTo(j, times)} title={times[j] !== null ? `At ${clock(times[j]!, true)}` : "Not picked yet"} aria-label={`Reel ${j + 1}`} aria-pressed={j === i}>
                <Media url={x.reel.url} kind="video" />
                {times[j] !== null ? <span className="ok">{Icon.check(9)}</span> : <span className="no">{j + 1}</span>}
              </button>
            ))}
          </div>
        ) : null}
        <div className="bd tl-kf">
          <KeyframePlayer key={item.key} reel={item.reel} at={at} setAt={setAt} len={len} setLen={setLen} />
        </div>
        {over ? <p className="csv-kqnote">Only the first {SWAP_VIDEO_MAX_SECONDS} s of a reel are used: the frame is taken at {clock(pickedAt(at, null), true)}.</p> : null}
        <div className="ft">
          <button type="button" className="bp-hbtn" onClick={onClose}>
            Cancel
          </button>
          {n > 1 && i > 0 ? (
            <button type="button" className="bp-hbtn" onClick={() => goTo(i - 1, times)}>
              Back
            </button>
          ) : null}
          <span className="sp" />
          <button type="button" className="bp-gen fp-go" onClick={take} disabled={!len} title={goes ? "Take this frame and send" : "Take this frame, then the next reel"}>
            {ToolIcon.keyframe(14)}
            {goes ? ask.go.label : "Use this frame"}
            {goes && ask.go.price ? <span className="pr">{ask.go.price}</span> : null}
          </button>
        </div>
      </div>
    </div>
  );
}
