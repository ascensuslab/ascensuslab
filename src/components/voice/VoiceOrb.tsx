"use client";

// RV1b (2026-12-05, docs/VOICE.md "The UI"): a voice's orb — the agency's Orb Kit (./orb/voice-orb.js, vendored; the CRM's
// "A · Abstract" orb: a blurred abstract image flowing in a sphere, one shared WebGL context, a static gradient without
// WebGL, one still frame under reduced motion). React only mounts the kit's orb in a box and forwards the props:
//   - `family` (orbFamilies.ts: one family per voice, never twice) + `seed` (the voice id: the arrangement and its shade)
//   - `playing` → the kit's speech-like motion; `level` (0–1, optional) → the real level (useAudioLevel), else synthetic
//   - `active` → livelier without the speech rhythm: a line being made
//   - `onPlay` → the kit's round play / pause button on the orb (the orb IS the play button)
// The box keeps the size before the kit is mounted (no jump); the server renders the empty box.
import { useEffect, useRef } from "react";
import VoiceOrbKit, { type OrbHandle } from "./orb/voice-orb";

export default function VoiceOrb({ seed, family, size, playing = false, active = false, level = null, label, onPlay, className }: {
  seed: string;
  family?: string | null;
  size: number;
  playing?: boolean;
  active?: boolean;
  level?: number | null;
  label?: string;
  onPlay?: () => void;
  className?: string;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const orb = useRef<OrbHandle | null>(null);
  const play = useRef(onPlay);
  useEffect(() => {
    play.current = onPlay;
  }, [onPlay]);
  const hasPlay = !!onPlay;

  // the kit's orb: made once per box (and again only when the play button comes or goes); the rest is forwarded below
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const h = VoiceOrbKit.create(el, {
      seed,
      family: family ?? null,
      size,
      playing,
      active,
      level,
      label,
      ...(hasPlay ? { onPlay: () => play.current?.() } : {}),
    });
    orb.current = h;
    return () => {
      h.destroy();
      orb.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the setters below follow every other prop
  }, [hasPlay]);
  useEffect(() => {
    orb.current?.setSeed(seed);
  }, [seed]);
  useEffect(() => {
    orb.current?.setFamily(family ?? null);
  }, [family]);
  useEffect(() => {
    orb.current?.setSize(size);
  }, [size]);
  useEffect(() => {
    orb.current?.setPlaying(playing);
  }, [playing]);
  useEffect(() => {
    orb.current?.setActive(active);
  }, [active]);
  useEffect(() => {
    orb.current?.setLevel(level);
  }, [level]);
  useEffect(() => {
    orb.current?.setLabel(label ?? "");
  }, [label]);

  return <span ref={box} className={["vo-box", className].filter(Boolean).join(" ")} style={{ width: size, height: size }} data-orb-box="" />;
}
