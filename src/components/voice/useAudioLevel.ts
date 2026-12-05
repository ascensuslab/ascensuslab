"use client";

// RV1b (2026-12-05): the real level (0–1) of an <audio> while it plays, for the orb (VoiceOrb `level`). Only for a file
// our own origin serves (a RealVoice line, /api/voice/file/<id>): an agency sample has no CORS headers, and routing such
// a file through Web Audio would play silence — those orbs keep the kit's synthetic speech motion (level null).
// One AudioContext per page; an element is routed once (createMediaElementSource), and only after the context is
// running — if it can't run, nothing is routed and the sound is untouched. The level is rounded to 1/20 (the CRM's step)
// so the row re-renders only when it changes.
import { useEffect, useState } from "react";

let ctx: AudioContext | null = null;
const routed = new WeakMap<HTMLMediaElement, AnalyserNode>();

// The file route may answer a redirect to the public storage (VOICE_STORE=r2): that file is cross-origin and would play
// silence through Web Audio, so it is asked once without following redirects — only a direct answer is routed.
const direct = new Map<string, Promise<boolean>>();
function servedDirectly(url: string): Promise<boolean> {
  let p = direct.get(url);
  if (!p) {
    p = (async () => {
      const ac = new AbortController();
      try {
        const r = await fetch(url, { redirect: "manual", cache: "no-store", signal: ac.signal });
        return r.ok && r.type !== "opaqueredirect";
      } catch {
        return false;
      } finally {
        ac.abort();
      }
    })();
    direct.set(url, p);
  }
  return p;
}

async function analyserFor(el: HTMLMediaElement, url: string): Promise<AnalyserNode | null> {
  const had = routed.get(el);
  if (had) return had;
  try {
    if (!(await servedDirectly(url))) return null;
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const C = w.AudioContext ?? w.webkitAudioContext;
    if (!C) return null;
    ctx ??= new C();
    if (ctx.state !== "running") await ctx.resume();
    if (ctx.state !== "running") return null;
    const src = ctx.createMediaElementSource(el);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    an.smoothingTimeConstant = 0.5;
    src.connect(an);
    an.connect(ctx.destination);
    routed.set(el, an);
    return an;
  } catch {
    return null;
  }
}

/** a same-origin path ("/api/…"), never a full URL */
export const isOwnOriginPath = (src: string | null | undefined): boolean => !!src && src.startsWith("/") && !src.startsWith("//");

export function useAudioLevel(el: HTMLAudioElement | null, playing: boolean, url: string | null): number | null {
  const own = isOwnOriginPath(url);
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    if (!el || !playing || !own) return;
    let on = true;
    let raf = 0;
    void analyserFor(el, url!).then((an) => {
      if (!on || !an) return;
      const buf = new Uint8Array(an.fftSize);
      let prev = -1;
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const lvl = Math.round(Math.min(1, Math.sqrt(sum / buf.length) * 4) * 20) / 20;
        if (lvl !== prev) {
          prev = lvl;
          setLevel(lvl);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      on = false;
      cancelAnimationFrame(raf);
      setLevel(null);
    };
  }, [el, playing, own, url]);
  return playing && own ? level : null;
}
