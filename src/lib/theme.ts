"use client";

// Theme preference for the --rs-* design system (Addendum 02): tri-state
// system → light → dark, persisted PER DEVICE in localStorage. "system" follows
// prefers-color-scheme live; an explicit choice overrides it. The resolved
// theme lands as <html data-theme="...">, which the [data-theme="dark"] token
// block in rs.css keys off. Legacy screens don't consume --rs-* tokens, so
// applying this app-wide is a no-op for them.
//
// layout.tsx carries a tiny inline no-FOUC script that mirrors resolve() —
// keep the two in sync if the storage key or logic ever changes.

import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";
export const THEME_KEY = "rs.theme";
const ORDER: ThemePref[] = ["system", "light", "dark"];

export function getThemePref(): ThemePref {
  if (typeof window === "undefined") return "system";
  const v = localStorage.getItem(THEME_KEY);
  return v === "light" || v === "dark" ? v : "system";
}

export function resolveTheme(pref: ThemePref): "light" | "dark" {
  if (pref !== "system") return pref;
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyThemePref(pref: ThemePref) {
  if (pref === "system") localStorage.removeItem(THEME_KEY);
  else localStorage.setItem(THEME_KEY, pref);
  document.documentElement.dataset.theme = resolveTheme(pref);
  window.dispatchEvent(new CustomEvent<ThemePref>("rs-theme", { detail: pref }));
}

/** Rail-toggle state: current pref + resolved theme + cycle(). Follows OS
 *  changes live while in "system", and stays in sync across components via
 *  the rs-theme window event. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>("system");
  const [resolved, setResolved] = useState<"light" | "dark">("light");

  useEffect(() => {
    const sync = () => {
      const p = getThemePref();
      setPref(p);
      setResolved(resolveTheme(p));
    };
    sync();
    const onEvent = () => sync();
    window.addEventListener("rs-theme", onEvent);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMq = () => {
      if (getThemePref() === "system") {
        document.documentElement.dataset.theme = resolveTheme("system");
        sync();
      }
    };
    mq.addEventListener("change", onMq);
    return () => {
      window.removeEventListener("rs-theme", onEvent);
      mq.removeEventListener("change", onMq);
    };
  }, []);

  return {
    pref,
    resolved,
    cycle() {
      const next = ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length];
      applyThemePref(next);
    },
  };
}
