"use client";

// The provider keys' plumbing of the app shell (moved here from rail/AccountPopover.tsx in slice U0, 2026-10-12; PK1,
// 2026-10-30 — docs/PROVIDER_KEYS.md: every provider, Atlas Cloud · OpenRouter · RunPod).
// - <KeyMetaProvider> holds every provider's key state for the whole app shell and shares it through useKeyMeta(). An
//   account holds several named keys per provider, one active each: `states` = { atlas, openrouter, runpod } (KeyState
//   each); `meta` = the Atlas one — { active, keys, deleted, set, last4 }, `set` / `last4` derived from `active` — for
//   the readers that only gate on the media key (the Studio, the Playground, the editor, the Copy sheet, Costs). The
//   (app) layout reads the states on the server and hands them in as `initial` (no mount fetch); the provider re-reads
//   GET /api/account/keys on window focus so a key added / switched in another tab is seen.
// - openProviderKeyDialog(provider, { add, activate }) is a tiny event bus: anything — a blocked run whose reason is a
//   missing key, the account menu's key row, Settings › Keys' "+ Add key" — can open that provider's key dialog, which the
//   provider always has mounted. openAtlasKeyDialog / openAddAtlasKeyDialog are its Atlas calls under the old names. A
//   change there updates the shared states and fires the "rs-atlas-key" window event with the new Atlas KeyState (and
//   "rs-provider-keys" with all of them).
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
import ProviderKeyPanel, { type KeyMeta } from "@/components/ui/ProviderKeyPanel";
import {
  NO_KEYS,
  NO_PROVIDER_KEYS,
  readProviderKeyStates,
  sameKeyState,
  type KeyState,
  type ProviderKeyStates,
} from "@/lib/providerKeys";
import { PROVIDER_IDS, PROVIDERS, type ProviderId } from "@/lib/providers";

// ── the keys: shared states + the dialog bus ─────────────────────────────

const OPEN_EVT = "rs-atlas-key-dialog";
/** Fired on window after an Atlas key was added, switched, renamed or deleted; detail = the new Atlas KeyState. */
const KEY_CHANGED_EVT = "rs-atlas-key";
/** Fired on window after any key changed; detail = every provider's states. */
const KEYS_CHANGED_EVT = "rs-provider-keys";

type OpenDetail = { provider: ProviderId; add: boolean; activate: boolean };

/** Open a provider's key dialog from anywhere (the provider hosts it): its active key + "Add a key"; `add` opens it
 *  straight on the add form; a key added from here becomes the active one unless `activate` is false. */
export function openProviderKeyDialog(provider: ProviderId, opts: { add?: boolean; activate?: boolean } = {}) {
  window.dispatchEvent(new CustomEvent<OpenDetail>(OPEN_EVT, { detail: { provider, add: opts.add === true, activate: opts.activate !== false } }));
}

/** Open the Atlas key dialog from anywhere: the active key + "Add a key". */
export function openAtlasKeyDialog() {
  openProviderKeyDialog("atlas", { add: false, activate: true });
}

/** Open the Atlas dialog straight on the add form, the new key NOT made active by default (Settings › Keys "+ Add key",
 *  2026-09-26: the list's toggle is where switching happens). */
export function openAddAtlasKeyDialog() {
  openProviderKeyDialog("atlas", { add: true, activate: false });
}

type KeyMetaCtx = {
  /** the Atlas key state; null only outside the app shell (the default context) */
  meta: KeyState | null;
  /** every provider's key state; null only outside the app shell */
  states: ProviderKeyStates | null;
  /** replace the shared Atlas state (after a change elsewhere); a bare {set: false} (a 428) clears the active Atlas key
   *  locally and re-reads the truth from the server */
  setMeta: (m: KeyMeta) => void;
  /** replace every provider's state (a key route's answer) */
  setStates: (s: ProviderKeyStates) => void;
  /** read them again from the server */
  refresh: () => void;
};

const KeyMetaContext = createContext<KeyMetaCtx>({ meta: null, states: null, setMeta: () => {}, setStates: () => {}, refresh: () => {} });

/** The shared key states. `meta` (Atlas) and `states` are null only outside the app shell. */
export function useKeyMeta(): KeyMetaCtx {
  return useContext(KeyMetaContext);
}

/** Same content per provider → the old objects (a focus re-read re-renders nothing). */
function keepSame(prev: ProviderKeyStates | null, next: ProviderKeyStates): ProviderKeyStates {
  if (!prev) return next;
  let changed = false;
  const out = { ...next };
  for (const p of PROVIDER_IDS) {
    if (sameKeyState(prev[p], next[p])) out[p] = prev[p];
    else changed = true;
  }
  return changed ? out : prev;
}

export function KeyMetaProvider({ initial, children }: {
  /** Every provider's key state as the (app) layout read it on the server (on error: no keys). */
  initial: ProviderKeyStates;
  children: ReactNode;
}) {
  const [states, setStatesState] = useState<ProviderKeyStates | null>(initial);
  const [open, setOpen] = useState<OpenDetail | null>(null);

  const publish = useCallback((next: ProviderKeyStates, atlasChanged: boolean) => {
    window.dispatchEvent(new CustomEvent<ProviderKeyStates>(KEYS_CHANGED_EVT, { detail: next }));
    if (atlasChanged) window.dispatchEvent(new CustomEvent<KeyState>(KEY_CHANGED_EVT, { detail: next.atlas }));
  }, []);

  const refresh = useCallback(() => {
    fetch("/api/account/keys", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((b: unknown) => {
        const next = readProviderKeyStates(b);
        if (!next) return;
        setStatesState((s) => keepSame(s, next));
      })
      .catch(() => setStatesState((s) => s ?? NO_PROVIDER_KEYS));
  }, []);

  const setStates = useCallback((next: ProviderKeyStates) => {
    let atlasChanged = false;
    setStatesState((s) => {
      atlasChanged = !s || !sameKeyState(s.atlas, next.atlas);
      return keepSame(s, next);
    });
    publish(next, atlasChanged);
  }, [publish]);

  const setMeta = useCallback((m: KeyMeta) => {
    if (Array.isArray(m.keys) && m.active !== undefined) {
      // the full Atlas state (a route answer): set / last4 re-derived from active
      const atlas: KeyState = { active: m.active, keys: m.keys, deleted: m.deleted ?? [], set: m.active !== null, last4: m.active?.last4 ?? null };
      let next: ProviderKeyStates = NO_PROVIDER_KEYS;
      setStatesState((s) => (next = { ...(s ?? NO_PROVIDER_KEYS), atlas }));
      window.dispatchEvent(new CustomEvent<KeyState>(KEY_CHANGED_EVT, { detail: atlas }));
      window.dispatchEvent(new CustomEvent<ProviderKeyStates>(KEYS_CHANGED_EVT, { detail: next }));
      return;
    }
    // the legacy {set, last4}: only "no key" is reported this way (a submit's 428) — nothing is active as far as the
    // server knows; the lists themselves are re-read (2026-09-26)
    setStatesState((prev) => {
      const s = prev ?? NO_PROVIDER_KEYS;
      if (m.set) return s;
      const base = s.atlas ?? NO_KEYS;
      return { ...s, atlas: { ...base, active: null, keys: base.keys.map((k) => ({ ...k, active: false })), set: false, last4: null } };
    });
    refresh();
  }, [refresh]);

  useEffect(() => {
    // no mount fetch (the server answered already) — a focus re-read catches a key added or
    // switched in another tab (what the per-page fetchers used to be for; 2026-09-26)
    const onFocus = () => refresh();
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<Partial<OpenDetail> | undefined>).detail;
      const provider = d?.provider && PROVIDER_IDS.includes(d.provider) ? d.provider : "atlas";
      setOpen({ provider, add: d?.add === true, activate: d?.activate !== false });
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener(OPEN_EVT, onOpen);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(OPEN_EVT, onOpen);
    };
  }, [refresh]);

  const value = useMemo(() => ({ meta: states?.atlas ?? null, states, setMeta, setStates, refresh }), [states, setMeta, setStates, refresh]);
  return (
    <KeyMetaContext.Provider value={value}>
      {children}
      {open && (
        <ProviderKeyDialog meta={states?.[open.provider] ?? null} mode={open} onChange={setStates} onClose={() => setOpen(null)} />
      )}
    </KeyMetaContext.Provider>
  );
}

function ProviderKeyDialog({ meta, mode, onChange, onClose }: {
  meta: KeyState | null;
  mode: OpenDetail;
  onChange: (s: ProviderKeyStates) => void;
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
        aria-label={mode.provider === "atlas" ? "API key" : `${PROVIDERS[mode.provider].name} key`}
        data-provider={mode.provider}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button type="button" className="st-x plain" style={{ position: "absolute" }} title="Close" onClick={onClose}>
          ✕
        </button>
        {meta === null ? (
          <p>Reading your key…</p>
        ) : (
          <ProviderKeyPanel
            provider={mode.provider}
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
