"use client";

// Theme preference (Addendum 02; Stone since REDESIGN_2026-09): tri-state
// system → light → dark, persisted PER DEVICE in localStorage. "system" follows
// prefers-color-scheme live; an explicit choice overrides it. The resolved
// theme lands as <html data-theme="...">: stone.css carries dark on :root and the
// (provisional) light values under [data-theme="light"]. Dark is the design
// target, so it is also the fallback when the OS can't be asked (no matchMedia,
// server render).
//
// layout.tsx carries a tiny inline no-FOUC script that mirrors resolve() —
// keep the two in sync if the storage key or logic ever changes.

import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";
export const THEME_KEY = "rs.theme";
const ORDER: ThemePref[] = ["system", "light", "dark"];

export function getThemePref(): ThemePref {
  if (typeof window === "undefined") return "system";
  let v: string | null = null;
  try {
    v = localStorage.getItem(THEME_KEY);
  } catch {}
  return v === "light" || v === "dark" ? v : "system";
}

export function resolveTheme(pref: ThemePref): "light" | "dark" {
  if (pref !== "system") return pref;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyThemePref(pref: ThemePref) {
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {}
  document.documentElement.dataset.theme = resolveTheme(pref);
  window.dispatchEvent(new CustomEvent<ThemePref>("rs-theme", { detail: pref }));
}

/** Theme state: current pref + resolved theme + cycle() / set() (the Account
 *  popover's System · Light · Dark seg). Follows OS changes live while in
 *  "system", and stays in sync across components via the rs-theme window event. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>("system");
  const [resolved, setResolved] = useState<"light" | "dark">("dark");

  useEffect(() => {
    const sync = () => {
      const p = getThemePref();
      setPref(p);
      setResolved(resolveTheme(p));
    };
    sync();
    const onEvent = () => sync();
    window.addEventListener("rs-theme", onEvent);
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const onMq = () => {
      if (getThemePref() === "system") {
        document.documentElement.dataset.theme = resolveTheme("system");
        sync();
      }
    };
    mq?.addEventListener("change", onMq);
    return () => {
      window.removeEventListener("rs-theme", onEvent);
      mq?.removeEventListener("change", onMq);
    };
  }, []);

  return {
    pref,
    resolved,
    cycle() {
      const next = ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length];
      applyThemePref(next);
    },
    set(next: ThemePref) {
      applyThemePref(next);
    },
  };
}
