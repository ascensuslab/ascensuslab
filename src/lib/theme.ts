"use client";

// Theme preference (Addendum 02; Stone since REDESIGN_2026-09; Hairline since U0, 2026-10-12): tri-state
// System · Light · Dark (the account menu's seg), persisted PER DEVICE in localStorage. "system" follows
// prefers-color-scheme live; an explicit choice overrides it. The resolved theme lands as <html data-theme="...">:
// hairline.css carries the --m-* tokens per theme (stone.css its own).
// LIGHT IS THE DEFAULT (docs/HAIRLINE_PLAN.md D3): nothing stored → light, and light is also the fallback when the
// OS can't be asked (no matchMedia, server render). So "system" is now stored as itself ("system"), not as an empty
// key — an empty key means the default, light.
//
// layout.tsx carries a tiny inline no-FOUC script (THEME_BOOT) that mirrors getThemePref() + resolveTheme() —
// keep the two in sync if the storage key or logic ever changes (both flipped dark → light together in U0).

import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";
const THEME_KEY = "rs.theme";
const ORDER: ThemePref[] = ["system", "light", "dark"];

function getThemePref(): ThemePref {
  if (typeof window === "undefined") return "light";
  let v: string | null = null;
  try {
    v = localStorage.getItem(THEME_KEY);
  } catch {}
  // nothing (or junk) stored → light (D3)
  return v === "system" || v === "dark" ? v : "light";
}

function resolveTheme(pref: ThemePref): "light" | "dark" {
  if (pref !== "system") return pref;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyThemePref(pref: ThemePref) {
  try {
    // "system" is stored as itself: an empty key is the default, light (D3)
    localStorage.setItem(THEME_KEY, pref);
  } catch {}
  document.documentElement.dataset.theme = resolveTheme(pref);
  window.dispatchEvent(new CustomEvent<ThemePref>("rs-theme", { detail: pref }));
}

/** Theme state: current pref + resolved theme + cycle() / set() (the account
 *  menu's System · Light · Dark seg). Follows OS changes live while in
 *  "system", and stays in sync across components via the rs-theme window event. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>("light");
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
