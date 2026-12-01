"use client";

// The bar's frame picker (CSW8, 2026-12-01 — Bartolic: "if you accidentally put a video in the input of a model that
// doesn't take video, it will prompt keyframe"): a reel let go where only pictures go (a picture-only model, Character
// swap's picture, Cut-out, Depth map) opens this over the page, on that reel — the Keyframe tool's player
// (../tools/KeyframePlayer.tsx: the time to a hundredth, a frame back · play · a frame on, ← → and the space bar, the
// filmstrip). "Use this frame · Free" takes it full size (the frame route) and it lands in that place, tagged
// "Frame m:ss.ss", remembering its reel; Cancel (or Esc, or the scrim) lands nothing. A Frame tag in the bar opens it
// again on its reel at its time, and the frame picked replaces that picture where it is.

import { useEffect, useState } from "react";
import type { StudioPic } from "@/lib/studio/play";
import { toast } from "@/components/ui/feedback";
import { ToolIcon } from "../toolIcons";
import { KeyframePlayer } from "../tools/KeyframePlayer";
import { frameAt } from "../source/land";
import "./frame.css";

/** what the picker is open on: the reel, where to start, and where the frame goes */
export type FrameAsk = { reel: StudioPic; at: number; again: boolean; put: (frame: StudioPic) => void };

export function FramePick({ ask, onClose }: { ask: FrameAsk; onClose: () => void }) {
  const [at, setAt] = useState(ask.at);
  const [len, setLen] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const use = () => {
    setBusy(true);
    frameAt(ask.reel, at)
      .then((f) => {
        ask.put(f);
        onClose();
      })
      .catch((e: unknown) => {
        setBusy(false);
        toast({ kind: "err", title: "No frame taken", detail: e instanceof Error ? e.message : String(e) });
      });
  };
  return (
    <div className="bp-ov fp-ov" onClick={onClose} role="dialog" aria-modal="true" aria-label="Pick the frame">
      <div className="bp-sheet fp-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="hd">
          <span className="t">{ask.again ? "Pick another frame" : "Pick the frame"}</span>
          <span className="m">{ask.again ? "It replaces the picture where it is" : "Only a picture goes there: the frame you pick goes in"}</span>
        </div>
        <div className="bd tl-kf">
          <KeyframePlayer reel={ask.reel} at={at} setAt={setAt} len={len} setLen={setLen} />
        </div>
        <div className="ft">
          <button type="button" className="bp-hbtn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="bp-gen fp-go" onClick={use} disabled={busy || !len} title="The frame at full size, on our server (free)">
            {busy ? <span className="tl-spin" aria-hidden /> : ToolIcon.keyframe(14)}
            {busy ? "Taking…" : "Use this frame"}
            <span className="pr">Free</span>
          </button>
        </div>
      </div>
    </div>
  );
}
