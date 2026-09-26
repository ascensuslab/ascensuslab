"use client";

// The Account popover (Stone, REDESIGN_2026-09 §3): opens from the dock's avatar — name,
// email, this week's $, the theme seg (System · Light · Dark), the Dev mode switch (only for
// an allow-listed account), the Atlas key row, Costs, Sign out.
//
// Also home of the Atlas key plumbing the bar needs (§0.5):
// - <KeyMetaProvider> holds {set, last4} for the whole app shell and shares it through
//   useKeyMeta(). Since 2026-09-26 the (app) layout reads it on the server and hands it in as
//   `initial` (no mount fetch); the provider re-reads GET /api/carousels/key on window focus so
//   a key saved in another tab is still seen. Studio, Bulk (clips + the carousel tab) and the
//   Carousels page read it here — none of them fetches its own copy any more.
// - openAtlasKeyDialog() is a tiny event bus (the shell-tabs.ts pattern): anything — e.g. a
//   blocked Generate whose reason is "Save your Atlas key first" — can open the key dialog,
//   which the provider always has mounted. A save/remove there updates the shared meta and
//   fires the "rs-atlas-key" window event with the new {set, last4}.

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
import { toast } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/client";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { useTheme, type ThemePref } from "@/lib/theme";
import { useCredits } from "@/lib/useCredits";
import { useDevMode } from "@/lib/useDevMode";
import { useSpend } from "@/lib/useSpend";

// ── the Atlas key: shared meta + the dialog bus ─────────────────────────────

const OPEN_EVT = "rs-atlas-key-dialog";
/** Fired on window after the key was saved or removed; detail = the new KeyMeta. */
export const KEY_CHANGED_EVT = "rs-atlas-key";

/** Open the Atlas key dialog from anywhere (the provider hosts it). */
export function openAtlasKeyDialog() {
  window.dispatchEvent(new Event(OPEN_EVT));
}

type KeyMetaCtx = {
  /** the key status; null only outside the app shell (the default context) */
  meta: KeyMeta | null;
  /** replace the shared meta (after a save/remove elsewhere) */
  setMeta: (m: KeyMeta) => void;
  /** read it again from the server */
  refresh: () => void;
};

const KeyMetaContext = createContext<KeyMetaCtx>({ meta: null, setMeta: () => {}, refresh: () => {} });

/** The shared Atlas key meta. `meta` is null only outside the app shell. */
export function useKeyMeta(): KeyMetaCtx {
  return useContext(KeyMetaContext);
}

export function KeyMetaProvider({ initial, children }: {
  /** The key status as the (app) layout read it on the server (on error: not set). */
  initial: KeyMeta;
  children: ReactNode;
}) {
  const [meta, setMetaState] = useState<KeyMeta | null>(initial);
  const [open, setOpen] = useState(false);

  const refresh = useCallback(() => {
    fetch("/api/carousels/key", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((b: { set?: unknown; last4?: unknown }) => {
        const next = { set: b.set === true, last4: typeof b.last4 === "string" ? b.last4 : null };
        // same answer → keep the same object (a focus re-read re-renders nothing)
        setMetaState((m) => (m && m.set === next.set && m.last4 === next.last4 ? m : next));
      })
      .catch(() => setMetaState((m) => m ?? { set: false, last4: null }));
  }, []);

  const setMeta = useCallback((m: KeyMeta) => {
    setMetaState(m);
    window.dispatchEvent(new CustomEvent<KeyMeta>(KEY_CHANGED_EVT, { detail: m }));
  }, []);

  useEffect(() => {
    // no mount fetch (the server answered already) — a focus re-read catches a key saved or
    // removed in another tab (what the per-page fetchers used to be for; 2026-09-26)
    const onFocus = () => refresh();
    const onOpen = () => setOpen(true);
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
      {open && <AtlasKeyDialog meta={meta} onChange={setMeta} onClose={() => setOpen(false)} />}
    </KeyMetaContext.Provider>
  );
}

function AtlasKeyDialog({ meta, onChange, onClose }: {
  meta: KeyMeta | null;
  onChange: (m: KeyMeta) => void;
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
        aria-label="Atlas key"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button type="button" className="st-x plain" style={{ position: "absolute" }} title="Close" onClick={onClose}>
          ✕
        </button>
        {meta === null ? (
          <p>Reading your key…</p>
        ) : (
          <AtlasKeyPanel meta={meta} onChange={onChange} product="video" />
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
      <b>{spend.loaded ? fmtUsd(spend.totalUsd) : "$—"}</b>
    </div>
  );
}

export default function AccountPopover({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { displayName, email } = useCredits();
  const theme = useTheme();
  const dev = useDevMode();
  const { meta } = useKeyMeta();
  const [devBusy, setDevBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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

  // Dev mode (2026-09-25c): only allow-listed accounts see the switch; the server decides and
  // refuses the image routes on its own.
  async function toggleDev() {
    if (devBusy) return;
    const on = !dev.on;
    setDevBusy(true);
    try {
      await dev.setOn(on);
      toast({ kind: "ok", title: on ? "Dev mode on — reload other tabs" : "Dev mode off — reload other tabs" });
    } catch (e) {
      toast({ title: "Dev mode not changed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setDevBusy(false);
    }
  }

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
      {dev.allowed && (
        <div className="row">
          <span>Dev mode</span>
          <button
            type="button"
            role="switch"
            aria-checked={dev.on}
            aria-label="Dev mode — images, templates, carousels"
            title="Dev mode — images, templates, carousels"
            className={`st-toggle sm${dev.on ? " on" : ""}`}
            disabled={devBusy}
            onClick={() => void toggleDev()}
          />
        </div>
      )}
      <div className="row">
        <span>
          Atlas key ·{" "}
          {meta === null ? "…" : meta.set ? <>saved <span className="num">····{meta.last4 ?? "????"}</span></> : "not saved"}
        </span>
        <button
          type="button"
          className="st-link"
          onClick={() => {
            openAtlasKeyDialog();
            onClose();
          }}
        >
          {meta?.set ? "Change" : "Add"}
        </button>
      </div>
      <div className="rule" />
      <Link href="/credits" className="act" onClick={onClose}>
        {BILLING_MODE === "usd" ? "Costs" : "Buy credits"}
      </Link>
      <button type="button" className="act dim" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}
