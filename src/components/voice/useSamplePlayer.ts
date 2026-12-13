"use client";

// VP2 (2026-12-13, docs/VOICE.md "Playing a sample"): one <audio> player's state for a voice tile or one of her lines —
// idle · loading · playing · error — from the element's events and play()'s promise (lib/voice/playback.ts), never from
// `paused` alone (a failed load leaves `paused` false). A click plays from the user's gesture (the sound on, a dead element
// loaded again, the page's one-at-a-time slot), a second click stops; a failure shows until the next try (the retry is a
// click); a sample still loading after LOAD_TIMEOUT_MS stops and says so.
// The component calls `note(event, element)` from its <audio>'s handlers (play · playing · waiting · pause · ended · error).
import { useCallback, useEffect, useRef, useState } from "react";
import { ensureAudible } from "@/lib/ui/volume";
import { LOAD_TIMEOUT_MS, clickWants, playFromGesture, statusOn, type PlayErrorKind, type PlayEvent, type PlayStatus } from "@/lib/voice/playback";
import { claimPlayback, releasePlayback } from "./onePlayer";

export function useSamplePlayer(get: () => HTMLAudioElement | null): {
  status: PlayStatus;
  /** why the last try failed (only while status is "error") */
  error: PlayErrorKind | null;
  play: () => void;
  toggle: () => void;
  note: (ev: Exclude<PlayEvent, "timeout" | "rejected">, a: HTMLAudioElement) => void;
} {
  const [status, setStatus] = useState<PlayStatus>("idle");
  const [kind, setKind] = useState<PlayErrorKind | null>(null);
  const now = useRef<PlayStatus>("idle");
  const tries = useRef(0);
  const stale = useRef(false); // the try before timed out: load the file again on the next one
  const last = useRef<HTMLAudioElement | null>(null); // the element last used (the ref is already gone at unmount)
  const getRef = useRef(get);
  useEffect(() => {
    getRef.current = get;
  }, [get]);

  const move = useCallback((ev: PlayEvent, why?: PlayErrorKind) => {
    const next = statusOn(now.current, ev);
    now.current = next;
    setStatus(next);
    if (ev === "play") setKind(null);
    else if (why) setKind(why);
  }, []);

  const note = useCallback(
    (ev: Exclude<PlayEvent, "timeout" | "rejected">, a: HTMLAudioElement) => {
      last.current = a;
      if (ev === "play") claimPlayback(a);
      if (ev === "pause" || ev === "ended" || ev === "error") releasePlayback(a);
      move(ev, ev === "error" ? "failed" : undefined);
    },
    [move],
  );

  const play = useCallback(() => {
    const a = getRef.current();
    if (!a) return;
    last.current = a;
    const n = ++tries.current;
    const reload = stale.current;
    stale.current = false;
    playFromGesture(a, {
      claim: () => claimPlayback(a),
      ensureAudible,
      reload,
      onFail: (k) => {
        if (tries.current !== n) return; // a later try took over
        releasePlayback(a);
        move("rejected", k);
      },
    });
  }, [move]);

  const toggle = useCallback(() => {
    const a = getRef.current();
    if (!a) return;
    if (clickWants(now.current) === "stop") a.pause();
    else play();
  }, [play]);

  // still no sound after LOAD_TIMEOUT_MS: stop, say so; the next click loads the file again
  useEffect(() => {
    if (status !== "loading") return;
    const id = window.setTimeout(() => {
      stale.current = true;
      move("timeout", "timeout");
      getRef.current()?.pause();
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [status, move]);

  // leaving: the one-at-a-time slot is let go
  useEffect(() => () => releasePlayback(last.current), []);

  return { status, error: status === "error" ? (kind ?? "failed") : null, play, toggle, note };
}
