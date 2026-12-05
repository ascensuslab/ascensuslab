"use client";

// LE2 (2026-12-05, docs/changes/2026-12-05-lightbox-editors-le1.md § LE2): a picture's retouch INSIDE the lightbox — the
// agency CRM's photo editor ENGINE (public/vendor/photo-editor.js, the Lab's copy patched with `mount`), only its
// Retouch · Body · Reshape tools. The module draws into two boxes this hook hands the lightbox: the stage (the photo, its
// brushes, zoom and pan) and the panel (the tool tabs and their controls, styled by lightbox.css `.lb-rt-*`). The
// lightbox owns the frame (Save as new · Download · Cancel, the keys); the original is never touched — Save makes a NEW
// output through saveEditedMedia. Output: the module's export, full resolution (JPEG with the source's EXIF; PNG stays PNG).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveEditedMedia, type SavedEdit } from "@/lib/editedMedia";
import { EDIT_COPY } from "@/lib/editedMediaModel";
import type { RetouchOpts, RetouchSession, UseRetouch } from "@/components/lightbox/retouch/types";
import { RT_COPY } from "@/components/lightbox/retouch/retouchModel";

/** the vendored module (its version = the first 12 hex of its sha256 — the Lab's patched copy) */
export const PHOTO_EDITOR_SRC = "/vendor/photo-editor.js?v=9416c543852d";
/** the tools offered in the lightbox (the full editor — crop, adjust, filters, text — stays in the agency CRM) */
const TOOLS = ["retouch", "body", "reshape"] as const;

type EditorOut = { blob: Blob; mime: string; ext: string; name: string; width: number; height: number };
type EditorState = { ready: boolean; dirty: boolean; canUndo: boolean; canRedo: boolean; comparing: boolean; error: string | null };
type Mounted = { undo: () => void; redo: () => void; reset: () => void; compare: (on: boolean) => void; export: () => Promise<EditorOut>; saved: () => void; destroy: () => void };
declare global {
  interface Window {
    AscPhotoEditor?: {
      mount: (opts: {
        stage: HTMLElement;
        panel: HTMLElement;
        tools: readonly string[];
        pad?: number;
        preview?: string;
        prepare?: Promise<{ source: Blob; name?: string; mime?: string }>;
        name?: string;
        lang: "en" | "fr";
        onChange: (s: EditorState) => void;
      }) => Mounted;
    };
  }
}

let loading: Promise<void> | null = null;
/** the module's script, once (a failure lets the next Edit try again) */
function loadPhotoEditor(): Promise<void> {
  if (window.AscPhotoEditor?.mount) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = PHOTO_EDITOR_SRC;
      s.async = true;
      s.onload = () => (window.AscPhotoEditor?.mount ? resolve() : reject(new Error(EDIT_COPY.loadFail)));
      s.onerror = () => {
        loading = null;
        s.remove();
        reject(new Error(EDIT_COPY.loadFail));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/** the file's bytes, never a cached no-CORS copy of the stage's <img> (download.ts's recipe) */
async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}cors=${Date.now()}`, { mode: "cors", credentials: "omit", cache: "reload" });
  if (!res.ok) throw new Error(`${EDIT_COPY.sourceFail} (HTTP ${res.status})`);
  return res.blob();
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const IDLE: EditorState = { ready: false, dirty: false, canUndo: false, canRedo: false, comparing: false, error: null };

export const usePhotoRetouch: UseRetouch = (opts: RetouchOpts | null): RetouchSession | null => {
  // the two boxes the module draws into (callback refs: the effect mounts once both are in the page)
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const [panelEl, setPanelEl] = useState<HTMLDivElement | null>(null);
  const [st, setSt] = useState<EditorState>(IDLE);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const api = useRef<Mounted | null>(null);
  const src = opts?.src ?? null;
  const name = opts?.name ?? "";
  const from = opts?.from;
  const fromRef = useRef(from);
  useEffect(() => {
    fromRef.current = from;
  });

  // a new picture (or none): a clean slate — React's "adjust state when a prop changes" pattern, no effect
  const [was, setWas] = useState(src);
  if (was !== src) {
    setWas(src);
    setSt(IDLE);
    setBusy(null);
    setFailed(null);
  }

  useEffect(() => {
    if (!src || !stageEl || !panelEl) return;
    let gone = false;
    let mounted: Mounted | null = null;
    // the editor opens AT ONCE on the stage's picture (preview); the full file follows
    const prepare = fetchBlob(src).then((blob) => ({ source: blob, name, mime: blob.type || undefined }));
    prepare.catch(() => {}); // read by the module; a failure shows there (onChange.error)
    loadPhotoEditor().then(
      () => {
        if (gone || !window.AscPhotoEditor) return;
        try {
          mounted = window.AscPhotoEditor.mount({
            stage: stageEl,
            panel: panelEl,
            tools: TOOLS,
            pad: 0,
            preview: src,
            prepare,
            name,
            lang: "en",
            onChange: (s) => {
              if (!gone) setSt(s);
            },
          });
          api.current = mounted;
        } catch (e) {
          setFailed(errText(e));
        }
      },
      (e) => {
        if (!gone) setFailed(errText(e));
      },
    );
    return () => {
      gone = true;
      if (mounted) mounted.destroy();
      if (api.current === mounted) api.current = null;
    };
  }, [src, name, stageEl, panelEl]);

  const render = useCallback(async (): Promise<EditorOut> => {
    const a = api.current;
    if (!a) throw new Error(EDIT_COPY.loadFail);
    return a.export();
  }, []);

  const save = useCallback(async (): Promise<SavedEdit> => {
    setFailed(null);
    setBusy(RT_COPY.rendering);
    try {
      const out = await render();
      setBusy(`${RT_COPY.uploading} 0 %`);
      const saved = await saveEditedMedia(out.blob, {
        name: out.name,
        kind: "image",
        from: fromRef.current,
        width: out.width,
        height: out.height,
        onProgress: (f) => setBusy(`${RT_COPY.uploading} ${Math.round(f * 100)} %`),
      });
      api.current?.saved();
      return saved;
    } catch (e) {
      setFailed(RT_COPY.saveFail(errText(e)));
      throw e;
    } finally {
      setBusy(null);
    }
  }, [render]);

  const download = useCallback(async (): Promise<void> => {
    setFailed(null);
    setBusy(RT_COPY.rendering);
    try {
      const out = await render();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(out.blob);
      a.download = out.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    } catch (e) {
      setFailed(RT_COPY.downloadFail(errText(e)));
    } finally {
      setBusy(null);
    }
  }, [render]);

  const setCompare = useCallback((on: boolean) => api.current?.compare(on), []);
  const undo = useCallback(() => api.current?.undo(), []);
  const redo = useCallback(() => api.current?.redo(), []);
  const reset = useCallback(() => api.current?.reset(), []);

  const stage = useMemo(() => <div ref={setStageEl} className="lb-rt-host" data-retouch-stage="" />, []);
  const panel = useMemo(() => <div ref={setPanelEl} className="lb-rt-tools" data-retouch-panel="" />, []);

  if (!opts) return null;
  // loading: the module's own line over the preview on the stage; `busy` is the strip's (preparing / uploading)
  return {
    stage,
    panel,
    ready: st.ready,
    dirty: st.dirty,
    busy,
    error: failed ?? st.error,
    compare: st.ready ? { on: st.comparing, set: setCompare } : null,
    undo: st.ready && st.canUndo && !busy ? undo : null,
    redo: st.ready && st.canRedo && !busy ? redo : null,
    reset,
    save,
    download,
  };
};
