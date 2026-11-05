"use client";

// The phone kit's slots (U0 phone follow-up, 2026-10-12 — design/handoff-phone-2026-10-12/README.md "The phone
// system"): what a page puts into the shell's phone frame below 700 px.
// - useStripSwitch(node): the root strip's switch or title (a page's own Segmented of links, or a 17/600 title); without
//   one the strip shows the page's own name (rootTitleOf in PhoneStrip). NV1 (2026-11-05): the shell's defaults are names
//   only — the Feed · Trending Hub · Saved and Workflows · Models switches are retired (the bar's Create / Media sheets).
// - usePushedStrip(props): the screen is a pushed one — the strip becomes back · title · actions (PushedStrip).
//   A few routes are pushed by default (pushedOf in PhoneStrip: /credits, /settings).
// - useHideTabBar(): a task screen with its own bottom bar (an opened review, the editor, one model) hides the tab bar
//   while it is mounted.
// Each setter lives in its own context, so a page that fills a slot never re-renders from it (no loop when it passes a
// new element every render).

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { PushedStripProps } from "@/components/shell/PhoneStrip";

type Setters = {
  setSwitch: (n: ReactNode) => void;
  setPushed: (p: PushedStripProps | null) => void;
  hide: (delta: 1 | -1) => void;
};
type Slots = { switchNode: ReactNode; pushed: PushedStripProps | null; tabBarHidden: boolean };

const SetCtx = createContext<Setters>({ setSwitch: () => {}, setPushed: () => {}, hide: () => {} });
const SlotsCtx = createContext<Slots>({ switchNode: null, pushed: null, tabBarHidden: false });

export function PhoneSlotsProvider({ children }: { children: ReactNode }) {
  const [switchNode, setSwitch] = useState<ReactNode>(null);
  const [pushed, setPushed] = useState<PushedStripProps | null>(null);
  const [hidden, setHidden] = useState(0);
  const hide = useCallback((d: 1 | -1) => setHidden((n) => Math.max(0, n + d)), []);
  const setters = useMemo(() => ({ setSwitch, setPushed, hide }), [hide]);
  const slots = useMemo(() => ({ switchNode, pushed, tabBarHidden: hidden > 0 }), [switchNode, pushed, hidden]);
  return (
    <SetCtx.Provider value={setters}>
      <SlotsCtx.Provider value={slots}>{children}</SlotsCtx.Provider>
    </SetCtx.Provider>
  );
}

/** What the shell reads to draw the phone frame. */
export function usePhoneSlots(): Slots {
  return useContext(SlotsCtx);
}

/** The root strip's switch or title (a Segmented of links, or a 17/600 title) while the calling page is mounted. */
export function useStripSwitch(node: ReactNode): void {
  const { setSwitch } = useContext(SetCtx);
  useEffect(() => {
    setSwitch(node);
  }, [node, setSwitch]);
  useEffect(() => () => setSwitch(null), [setSwitch]);
}

/** Make the calling screen a pushed one on the phone: back · title · one or two icon buttons or a state word. */
export function usePushedStrip(props: PushedStripProps | null): void {
  const { setPushed } = useContext(SetCtx);
  useEffect(() => {
    setPushed(props);
  }, [props, setPushed]);
  useEffect(() => () => setPushed(null), [setPushed]);
}

/** Hide the tab bar while the calling task screen is mounted (it has its own bottom bar, e.g. the ActionBar). */
export function useHideTabBar(on = true): void {
  const { hide } = useContext(SetCtx);
  useEffect(() => {
    if (!on) return;
    hide(1);
    return () => hide(-1);
  }, [on, hide]);
}
