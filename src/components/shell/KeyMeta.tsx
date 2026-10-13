"use client";

// The Atlas key plumbing of the app shell — moved here from rail/AccountPopover.tsx in slice U0 (2026-10-12) with no
// change in logic; only the key dialog's look moved onto the popup glass (hairline.css .hl-keydlg).
// - <KeyMetaProvider> holds the key state for the whole app shell and shares it through useKeyMeta(). An account
//   holds several named keys, one active (docs/ATLAS_KEYS.md): `meta` = { active, keys, deleted, set, last4 } —
//   `set` / `last4` are derived from `active`. The (app) layout reads it on the server and hands it in as `initial`
//   (no mount fetch); the provider re-reads GET /api/account/atlas-key on window focus so a key added / switched in
//   another tab is seen.
// - openAtlasKeyDialog() is a tiny event bus: anything — e.g. a blocked run whose reason is "Save your Atlas key
//   first", or the account menu's key row — can open the key dialog, which the provider always has mounted
//   (openAddAtlasKeyDialog() opens it on the add form, for Costs › Keys). A change there updates the shared state and
//   fires the "rs-atlas-key" window event with the new KeyState.
// - initialOf(): the account's initial (the strip's button, the menu's avatar).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import AtlasKeyPanel, { type KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { NO_KEYS, readKeyState, sameKeyState, type KeyState } from "@/lib/atlasKeys";

// ── the Atlas key: shared meta + the dialog bus ─────────────────────────────

const OPEN_EVT = "rs-atlas-key-dialog";
/** Fired on window after a key was added, switched, renamed or deleted; detail = the new KeyState. */
const KEY_CHANGED_EVT = "rs-atlas-key";

type OpenDetail = { add: boolean; activate: boolean };

/** Open the Atlas key dialog from anywhere (the provider hosts it): the active key + "Add a key";
 *  a key added from here becomes the active one unless its box is unticked. */
export function openAtlasKeyDialog() {
  window.dispatchEvent(new CustomEvent<OpenDetail>(OPEN_EVT, { detail: { add: false, activate: true } }));
}

/** Open the dialog straight on the add form, the new key NOT made active by default (Costs ›
 *  Keys "+ Add key", 2026-09-26: the list's toggle is where switching happens). */
export function openAddAtlasKeyDialog() {
  window.dispatchEvent(new CustomEvent<OpenDetail>(OPEN_EVT, { detail: { add: true, activate: false } }));
}

type KeyMetaCtx = {
  /** the key state; null only outside the app shell (the default context) */
  meta: KeyState | null;
  /** replace the shared state (after a change elsewhere); a bare {set: false} (a 428) clears the
   *  active key locally and re-reads the truth from the server */
  setMeta: (m: KeyMeta) => void;
  /** read it again from the server */
  refresh: () => void;
};

const KeyMetaContext = createContext<KeyMetaCtx>({ meta: null, setMeta: () => {}, refresh: () => {} });

/** The shared Atlas key state. `meta` is null only outside the app shell. */
export function useKeyMeta(): KeyMetaCtx {
  return useContext(KeyMetaContext);
}

export function KeyMetaProvider({ initial, children }: {
  /** The key state as the (app) layout read it on the server (on error: no keys). */
  initial: KeyState;
  children: ReactNode;
}) {
  const [meta, setMetaState] = useState<KeyState | null>(initial);
  const [open, setOpen] = useState<OpenDetail | null>(null);

  const refresh = useCallback(() => {
    fetch("/api/account/atlas-key", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((b: unknown) => {
        const next = readKeyState(b);
        if (!next) return;
        // same answer → keep the same object (a focus re-read re-renders nothing)
        setMetaState((m) => (m && sameKeyState(m, next) ? m : next));
      })
      .catch(() => setMetaState((m) => m ?? NO_KEYS));
  }, []);

  const setMeta = useCallback((m: KeyMeta) => {
    let next: KeyState;
    if (Array.isArray(m.keys) && m.active !== undefined) {
      // the full state (a route answer): set / last4 re-derived from active
      next = {
        active: m.active,
        keys: m.keys,
        deleted: m.deleted ?? [],
        set: m.active !== null,
        last4: m.active?.last4 ?? null,
      };
      setMetaState(next);
    } else {
      // the legacy {set, last4}: only "no key" is reported this way (a submit's 428) — nothing is
      // active as far as the server knows; the list itself is re-read (2026-09-26)
      setMetaState((prev) => {
        const base = prev ?? NO_KEYS;
        return m.set ? base : { ...base, active: null, keys: base.keys.map((k) => ({ ...k, active: false })), set: false, last4: null };
      });
      refresh();
      return;
    }
    window.dispatchEvent(new CustomEvent<KeyState>(KEY_CHANGED_EVT, { detail: next }));
  }, [refresh]);

  useEffect(() => {
    // no mount fetch (the server answered already) — a focus re-read catches a key added or
    // switched in another tab (what the per-page fetchers used to be for; 2026-09-26)
    const onFocus = () => refresh();
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<OpenDetail | undefined>).detail;
      setOpen({ add: d?.add === true, activate: d?.activate !== false });
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener(OPEN_EVT, onOpen);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(OPEN_EVT, onOpen);
    };
  }, [refresh]);

  const value = useMemo(() => ({ meta, setMeta, refresh }), [meta, setMeta, refresh]);
  return (
    <KeyMetaContext.Provider value={value}>
      {children}
      {open && (
        <AtlasKeyDialog meta={meta} mode={open} onChange={setMeta} onClose={() => setOpen(null)} />
      )}
    </KeyMetaContext.Provider>
  );
}

function AtlasKeyDialog({ meta, mode, onChange, onClose }: {
  meta: KeyState | null;
  mode: OpenDetail;
  onChange: (s: KeyState) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="rs-modal-ov" onMouseDown={onClose}>
      <div
        className="rs-dialog hl-keydlg" /* the popup glass (U0: look only, hairline.css) */
        role="dialog"
        aria-label="API key"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button type="button" className="st-x plain" style={{ position: "absolute" }} title="Close" onClick={onClose}>
          ✕
        </button>
        {meta === null ? (
          <p>Reading your key…</p>
        ) : (
          <AtlasKeyPanel
            meta={meta}
            onChange={onChange}
            adding={mode.add}
            activateDefault={mode.activate}
            onDone={onClose}
          />
        )}
      </div>
    </div>
  );
}

/** First letter of the account's name, for the avatar disc. */
export function initialOf(name: string | null | undefined): string {
  const c = (name ?? "").trim().charAt(0);
  return c ? c.toUpperCase() : "·";
}
