"use client";

// The Account popover (Stone, REDESIGN_2026-09 §3): opens from the dock's avatar — name,
// email, this week's $, the theme seg (System · Light · Dark), the Atlas key row, Costs, Sign
// out. (The Dev mode switch went with the image pipeline, 2026-09-26.)
//
// Also home of the Atlas key plumbing the bar needs (§0.5):
// - <KeyMetaProvider> holds the key state for the whole app shell and shares it through
//   useKeyMeta(). Since 2026-09-26 an account holds several named keys, one active
//   (docs/ATLAS_KEYS.md): `meta` = { active, keys, deleted, set, last4 } — `set` / `last4` are
//   derived from `active`, so the Studio / Bulk gating reads them unchanged. The (app) layout
//   reads it on the server and hands it in as `initial` (no mount fetch); the provider re-reads
//   GET /api/account/atlas-key on window focus so a key added / switched in another tab is seen.
// - openAtlasKeyDialog() is a tiny event bus (the shell-tabs.ts pattern): anything — e.g. a
//   blocked Generate whose reason is "Save your Atlas key first" — can open the key dialog,
//   which the provider always has mounted (openAddAtlasKeyDialog() opens it on the add form, for
//   Costs › Keys). A change there updates the shared state and fires the "rs-atlas-key" window
//   event with the new KeyState.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AtlasKeyPanel, { type KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { NO_KEYS, readKeyState, sameKeyState, type KeyState } from "@/lib/atlasKeys";
import { createClient } from "@/lib/supabase/client";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { useTheme, type ThemePref } from "@/lib/theme";
import { useCredits } from "@/lib/useCredits";
import { useSpend } from "@/lib/useSpend";
import { balanceText, balanceTitle, loadAtlasBalancesIfStale, useAtlasBalances } from "@/lib/useAtlasBalances";
import { useIsPhone } from "@/lib/useIsPhone";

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
        className="rs-dialog st-keydlg"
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

// ── the popover ─────────────────────────────────────────────────────────────

const THEMES: { v: ThemePref; label: string }[] = [
  { v: "system", label: "System" },
  { v: "light", label: "Light" },
  { v: "dark", label: "Dark" },
];

/** First letter of the account's name, for the avatar disc. */
export function initialOf(name: string | null | undefined): string {
  const c = (name ?? "").trim().charAt(0);
  return c ? c.toUpperCase() : "·";
}

/** Mounted only while open — keeps the spend queries off every dock render. */
function WeekLine() {
  const spend = useSpend();
  const { credits } = useCredits();
  if (BILLING_MODE !== "usd") {
    return (
      <div className="wk">
        <span>Credits</span>
        <b>{credits ?? "—"}</b>
      </div>
    );
  }
  return (
    <div className="wk">
      <span>This week</span>
      {/* app + every Atlas key, as the header chip (2026-09-26) */}
      <b>{spend.loaded ? fmtUsd(spend.combinedUsd) : "$—"}</b>
    </div>
  );
}

export default function AccountPopover({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { displayName, email } = useCredits();
  const theme = useTheme();
  const { meta } = useKeyMeta();
  const ref = useRef<HTMLDivElement>(null);
  // the phone has no dock: Models is a row here (2026-10-07, design/handoff-agentic-2026-10-06 CHANGES.md "Shell")
  const phone = useIsPhone();
  // the active key's balance (2026-09-26): the same read as Costs › Keys — re-read on open only
  // when there is none yet or it is older than a minute (free, but no need to ask on every open)
  const bal = useAtlasBalances();
  const activeBal = meta?.active ? bal.byId[meta.active.id] : undefined;
  const hasKeys = (meta?.keys.length ?? 0) > 0;
  useEffect(() => {
    if (hasKeys) loadAtlasBalancesIfStale();
  }, [hasKeys]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const el = ref.current;
      // the avatar toggles the popover itself — let its click through
      if (el && !el.contains(e.target as Node) && !(e.target as Element | null)?.closest?.("[data-account-trigger]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const name = displayName || email || "…";
  return (
    <div ref={ref} className="st-pop st-acct" role="dialog" aria-label="Account">
      <div className="me">
        <span className="st-avatar" aria-hidden>{initialOf(name)}</span>
        <div className="who">
          <b>{name}</b>
          {email && email !== name && <span>{email}</span>}
        </div>
      </div>
      <WeekLine />
      <div className="theme" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <button
            key={t.v}
            type="button"
            role="radio"
            aria-checked={theme.pref === t.v}
            className={theme.pref === t.v ? "on" : undefined}
            onClick={() => theme.set(t.v)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {/* the ACTIVE key (several per account since 2026-09-26): Change opens the dialog (add a
          key, made active by default); Keys → Costs, where keys are switched, renamed, deleted */}
      <div className="row" data-acct-key={meta?.active?.id ?? ""}>
        <span title={meta?.active ? `${meta.active.name} ····${meta.active.last4} — new videos use this key` : undefined}
          style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {meta === null ? (
            "API key · …"
          ) : meta.active ? (
            <>
              {meta.active.name} <span className="num">····{meta.active.last4}</span>
            </>
          ) : (
            "API key · not saved"
          )}
        </span>
        {activeBal?.ok && (
          <b className="num" data-acct-key-balance title={balanceTitle(activeBal, bal.at)} style={{ flex: "none", fontWeight: 400 }}>
            {balanceText(activeBal)}
          </b>
        )}
        <button
          type="button"
          className="st-link"
          onClick={() => {
            openAtlasKeyDialog();
            onClose();
          }}
        >
          {meta?.active ? "Change" : "Add"}
        </button>
        {meta && meta.keys.length > 0 && (
          <button
            type="button"
            className="st-link"
            title="Costs → Keys: switch, rename or delete keys"
            onClick={() => {
              router.push("/credits");
              onClose();
            }}
          >
            Keys
          </button>
        )}
      </div>
      <div className="rule" />
      {/* the phone has no dock: Workflows · Runs are rows here (2026-10-07, design/handoff-workflows-2026-10-07
          CHANGES.md "Shell" — they replace the Models row once Daniel retires the old surfaces; Models stays till then) */}
      {phone && (
        <>
          <Link href="/workflows" className="act" onClick={onClose}>
            Workflows
          </Link>
          <Link href="/runs" className="act" onClick={onClose}>
            Runs
          </Link>
        </>
      )}
      {phone && (
        <Link href="/models" className="act" onClick={onClose}>
          Models
        </Link>
      )}
      <Link href="/credits" className="act" onClick={onClose}>
        {BILLING_MODE === "usd" ? "Costs" : "Buy credits"}
      </Link>
      <button type="button" className="act dim" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}
