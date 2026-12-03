"use client";

// SS3 (2026-12-03, the owner: "something … that lets us switch to the sessions … shows the current session generations
// in full, so we don't have to compromise with screen"; "output is fully visible then"): the Sessions button in the title
// row's free space. On, the right side is the open session only — its tabs, Select, and every try in a big grid. Off, the
// output alone fills it. A phone has no button: the strip stays under the output there. Kept per Studio in the browser.

import { useCallback, useSyncExternalStore } from "react";
import { Icon } from "@/components/blueprints/bits";
import type { StudioKind } from "@/lib/studio/play";

const key = (studio: StudioKind) => `studio-sessview:v1:${studio}`;
// this visit's value when the browser keeps nothing (a private window)
const memory = new Map<StudioKind, boolean>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const read = (studio: StudioKind): boolean => {
  try {
    const v = window.localStorage.getItem(key(studio));
    return v === null ? (memory.get(studio) ?? false) : v === "1";
  } catch {
    return memory.get(studio) ?? false;
  }
};

/** whether the right side shows the session in full (the server renders it off) */
export function useSessionView(studio: StudioKind) {
  const on = useSyncExternalStore(
    subscribe,
    () => read(studio),
    () => false,
  );
  const set = useCallback(
    (v: boolean) => {
      memory.set(studio, v);
      try {
        window.localStorage.setItem(key(studio), v ? "1" : "0");
      } catch {
        // a private window: this visit only (memory)
      }
      listeners.forEach((fn) => fn());
    },
    [studio],
  );
  return { on, set };
}

/** the title row's switch: the open session's name and its count; pressed = the session in full */
export function SessionsButton({ on, name, n, onPress }: { on: boolean; name: string | null; n: number; onPress: () => void }) {
  return (
    <button type="button" className={`bp-hbtn st-sessbtn${on ? " on" : ""}`} aria-pressed={on} onClick={onPress} title={on ? "Back to the output" : "Show the session in full"}>
      {Icon.grid(14)}
      Sessions
      {name ? (
        <span className="m">
          {name} · {n}
        </span>
      ) : null}
    </button>
  );
}
