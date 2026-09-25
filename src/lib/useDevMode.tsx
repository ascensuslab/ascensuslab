"use client";

// Dev mode (2026-09-25c): the Krea image features (Studio Image, templates,
// Bulk images/frames, Carousels) are switched OFF in production and come back
// only for an allowlisted account that turned dev mode on. The SERVER decides
// both halves (allowlist + profiles.dev_mode) and refuses the image routes on
// its own — this flag only hides UI. One provider in the (app) layout; every
// consumer reads the same state via useDevMode().
//
// Fails closed: until the first answer lands `loaded` is false (the layout
// holds the page until then), and any fetch failure reads as allowed:false,
// on:false — images stay hidden.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export interface DevModeState {
  /** The first GET answered (or failed). */
  loaded: boolean;
  /** This account may toggle dev mode (server allowlist). */
  allowed: boolean;
  /** Dev mode is on (always false when not allowed). */
  on: boolean;
  /** Image features visible — identical to `on`. */
  images: boolean;
  /** POST the new value; state follows the server's answer. Throws on non-2xx. */
  setOn(on: boolean): Promise<void>;
  /** Re-read the flag from the server. */
  refresh(): Promise<void>;
}

const OFF = { allowed: false, on: false };

async function noop() {}

const DevModeContext = createContext<DevModeState>({
  loaded: false,
  ...OFF,
  images: false,
  setOn: noop,
  refresh: noop,
});

type Flag = { allowed: boolean; on: boolean };

function parseFlag(body: unknown): Flag {
  const b = (body ?? {}) as { allowed?: unknown; on?: unknown };
  const allowed = b.allowed === true;
  return { allowed, on: allowed && b.on === true };
}

export function DevModeProvider({ children }: { children: React.ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [flag, setFlag] = useState<Flag>(OFF);

  const refresh = useCallback(async () => {
    let next: Flag = OFF;
    try {
      const res = await fetch("/api/account/dev-mode", { cache: "no-store" });
      if (res.ok) next = parseFlag(await res.json());
    } catch {
      next = OFF;
    }
    // Same answer → keep the same object (a focus refresh re-renders nothing).
    setFlag((prev) => (prev.allowed === next.allowed && prev.on === next.on ? prev : next));
    setLoaded(true);
  }, []);

  const setOn = useCallback(async (on: boolean) => {
    const res = await fetch("/api/account/dev-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ on }),
    });
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      throw new Error(body?.error || `dev mode: HTTP ${res.status}`);
    }
    setFlag(parseFlag(body));
    setLoaded(true);
  }, []);

  useEffect(() => {
    // async fetch — setState lands after the await, off the effect body
    queueMicrotask(refresh);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const value = useMemo<DevModeState>(
    () => ({
      loaded,
      allowed: flag.allowed,
      on: flag.on,
      images: flag.on,
      setOn,
      refresh,
    }),
    [loaded, flag, setOn, refresh],
  );

  return <DevModeContext.Provider value={value}>{children}</DevModeContext.Provider>;
}

export function useDevMode(): DevModeState {
  return useContext(DevModeContext);
}
