"use client";

// The Workflows screen's toast (slice U3a, 2026-10-12; CHANGES §8.11 "Toast"): one line, 38 px, --m-btn / --m-on-btn,
// bottom 22 centred on the board, gone after 2.8 s. A module store, so a toast survives the editor moving to another
// workflow (a system workflow's first edit opens the copy; Edit a copy opens it). Errors keep the app's own toast
// (components/ui/feedback) — these are the screen's words only.

import { useSyncExternalStore } from "react";

export const TOAST_MS = 2800;
type T = { text: string; at: number } | null;
let cur: T = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function showToast(text: string) {
  cur = { text, at: Date.now() };
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    cur = null;
    timer = null;
    emit();
  }, TOAST_MS);
  emit();
}

export function useHwToast(): T {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => cur,
    () => null,
  );
}
