"use client";

// The helper's Keyframe tool (Create · Studio slice 3 — handoff 4b, board CB-H1): a reel in, scrubbed in the browser;
// Take this frame asks our server for that frame at full size (POST /api/blueprints/frame: ffmpeg, a lossless PNG on our
// storage — free) and puts it in the tray. A still goes to the composer with + or a drag. Kept per Studio kind.

import { useCallback, useEffect, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { KEYFRAME_STILLS, readKeyframeDraft, type KeyframeDraft } from "@/lib/studio/helperTools";
import type { StudioKind, StudioPic } from "@/lib/studio/play";
import { readJson, writeJson } from "./store";

const KEY = (k: StudioKind) => `studio-helper:keyframe:v1:${k}`;

export function useKeyframe(kind: StudioKind) {
  const [draft, setDraftState] = useState<KeyframeDraft>({ v: 1, reel: null, stills: [] });
  const [at, setAt] = useState(0);
  const [taking, setTaking] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setDraftState(readKeyframeDraft(readJson(KEY(kind))));
      setAt(0);
    });
  }, [kind]);
  const setDraft = useCallback(
    (f: (d: KeyframeDraft) => KeyframeDraft) =>
      setDraftState((d) => {
        const n = f(d);
        writeJson(KEY(kind), n);
        return n;
      }),
    [kind],
  );

  /** a reel in (the library sheet, a drop); a picture is refused */
  const setReel = useCallback(
    (p: StudioPic | null) => {
      if (p && p.kind !== "video") {
        toast({ kind: "err", title: "Not added", detail: "Keyframe takes a reel. Drop a picture in Cut-out or Depth." });
        return;
      }
      setDraft((d) => ({ ...d, reel: p ? { url: p.url, kind: "video", label: p.label, from: p.from } : null }));
      setAt(0);
    },
    [setDraft],
  );

  /** the frame at `t` seconds, full size, into the tray (the newest last) */
  const take = async (t: number) => {
    const reel = draft.reel;
    if (!reel || taking) return;
    setTaking(true);
    try {
      const r = await fetch("/api/blueprints/frame", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: reel.url, at: Math.max(0, t) }) });
      const a = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !a.url) {
        toast({ kind: "err", title: "No frame", detail: a.error ?? `The server answered ${r.status}.` });
        return;
      }
      const url = a.url;
      setDraft((d) => ({ ...d, stills: [...d.stills.filter((s) => s.url !== url), { url, at: t }].slice(-KEYFRAME_STILLS) }));
    } catch (e) {
      toast({ kind: "err", title: "No frame", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setTaking(false);
    }
  };
  const removeStill = useCallback((url: string) => setDraft((d) => ({ ...d, stills: d.stills.filter((s) => s.url !== url) })), [setDraft]);
  const has = useCallback((url: string) => draft.reel?.url === url, [draft.reel]);

  return { reel: draft.reel, stills: draft.stills, at, setAt, taking, setReel, take, removeStill, has };
}
export type KeyframeApi = ReturnType<typeof useKeyframe>;
