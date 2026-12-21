// The local editor's page (editor.html): THE app's picture editor (the Lightbox's Edit v2 — usePhotoRetouch, its stage and
// its Body · Mesh · Skin · Steps panel) in a plain frame: open / drop / paste a picture, edit, Download. Nothing leaves the
// computer. The frame mirrors the Lightbox's (top strip: Undo · Redo · Before · Reset · Download); the engine and the panel
// are the app's own files, bundled — so a change to the app's editor reaches this page with the next build.

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { RetouchSession } from "@/components/lightbox/retouch/types";
import { usePhotoRetouch } from "@/components/lightbox/retouch/usePhotoRetouch";

// the hook reads its file with fetch(`${src}?cors=…`): a blob URL has no query. And the AI background model lives on the
// app's storage, which answers only the app's own pages (CORS): when this page is served by `node edit.mjs serve` the
// model comes through the launcher's own /ext door (cached on disk); opened as a plain file it cannot, and the editor stays
// on its fast background fill (as in the app when the model is unreachable).
const realFetch = window.fetch.bind(window);
const MODEL_HOST = /^https:\/\/storage\.(ascensuslab\.com|realstagram\.ai)\//;
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  if (typeof input === "string") {
    if (input.startsWith("blob:")) input = input.replace(/[?&]cors=\d+$/, "");
    else if (location.protocol === "http:" && MODEL_HOST.test(input)) input = `/ext?u=${encodeURIComponent(input)}`;
  }
  return realFetch(input, init);
};
const SERVED = location.protocol === "http:";

type Opened = { url: string; name: string; key: number };

const PhotoHost = memo(function PhotoHost({ opened, onSession }: { opened: Opened; onSession: (key: number, s: RetouchSession | null) => void }) {
  const s = usePhotoRetouch({ src: opened.url, name: opened.name, phone: false });
  useEffect(() => onSession(opened.key, s), [opened.key, s, onSession]);
  useEffect(() => () => onSession(opened.key, null), [opened.key, onSession]);
  return null;
});

function App() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [hosted, setHosted] = useState<{ key: number; session: RetouchSession | null } | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">(() => (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const keyN = useRef(0);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const onSession = useCallback((key: number, s: RetouchSession | null) => setHosted((cur) => (s || cur?.key === key ? { key, session: s } : cur)), []);
  const session = opened && hosted?.key === opened.key ? hosted.session : null;

  const open = useCallback((file: File | undefined | null) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type)) {
      alert("Pictures only here: JPEG, PNG, WebP or AVIF.");
      return;
    }
    setOpened((cur) => {
      if (cur) URL.revokeObjectURL(cur.url);
      return { url: URL.createObjectURL(file), name: file.name, key: ++keyN.current };
    });
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => open(Array.from(e.clipboardData?.files ?? [])[0]);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes((t as HTMLInputElement).type)))) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        (e.shiftKey ? session?.redo : session?.undo)?.();
      }
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, session]);

  const [copied, setCopied] = useState(false);
  const copySettings = useCallback(async () => {
    const json = JSON.stringify(session?.settings?.() ?? {}, null, 2);
    try {
      await navigator.clipboard.writeText(json);
    } catch {
      // no clipboard (a plain file page on some browsers): a file instead
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      a.download = `${(opened?.name ?? "picture").replace(/\.[a-z0-9]{2,5}$/i, "")}.settings.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }, [session, opened]);

  const busy = session?.busy ?? null;
  const compare = session?.compare ?? null;
  const dirtyMark = useMemo(() => (session?.dirty ? " •" : ""), [session?.dirty]);

  return (
    <div
      className={`ed${drag ? " drag" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        open(e.dataTransfer.files[0]);
      }}
    >
      <header className="ed-top">
        <b className="ed-brand">Ascensus Lab · Editor</b>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden onChange={(e) => open(e.target.files?.[0])} />
        <button type="button" className="quiet" onClick={() => input.current?.click()}>
          Open picture
        </button>
        {opened && <span className="ed-name">{opened.name}{dirtyMark}</span>}
        <span className="ed-gap" />
        {busy && (
          <span className="ed-busy">
            <i />
            {busy}
          </span>
        )}
        {session?.error && <span className="ed-err">{session.error}</span>}
        <button type="button" className="quiet" disabled={!session?.undo} onClick={() => session?.undo?.()} title="⌘Z">
          Undo
        </button>
        <button type="button" className="quiet" disabled={!session?.redo} onClick={() => session?.redo?.()} title="⇧⌘Z">
          Redo
        </button>
        <button
          type="button"
          className="quiet"
          disabled={!compare}
          title="Hold: the original (or hold \)"
          onPointerDown={() => compare?.set(true)}
          onPointerUp={() => compare?.set(false)}
          onPointerLeave={() => compare?.set(false)}
        >
          Before
        </button>
        <button type="button" className="quiet" disabled={!session?.dirty} onClick={() => session?.reset()}>
          Reset
        </button>
        <button type="button" className="quiet" disabled={!session?.ready || !session.settings} onClick={() => void copySettings()} title="Copy these settings as JSON — Claude's command line can do the same on other pictures (--settings)">
          {copied ? "Copied" : "Copy settings"}
        </button>
        <button type="button" className="main" disabled={!session?.ready || !!busy} onClick={() => void session?.download()}>
          Download
        </button>
        <button type="button" className="quiet" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="Light / dark">
          {theme === "dark" ? "☀" : "☾"}
        </button>
      </header>
      <main className="ed-main">
        <section className="ed-stage">
          {session?.stage ?? (
            <div className="ed-empty">
              <h1>Drop a picture here</h1>
              <p>or press ⌘V to paste one, or use Open picture.</p>
              <p className="small">The picture stays on this computer. The result is a new file: the original is never changed.</p>
              {!SERVED && <p className="small">Opened as a plain file: the AI background fill is off (fast fill instead). Use “Open editor” (the launcher) for the AI fill.</p>}
            </div>
          )}
        </section>
        <aside className="ed-panel">{session?.panel ?? <p className="ed-hint">Body · Mesh · Skin appear here once a picture is open.</p>}</aside>
      </main>
      {opened && <PhotoHost key={opened.key} opened={opened} onSession={onSession} />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
