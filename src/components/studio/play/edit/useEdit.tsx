"use client";

// The Edit tool's state (ED1, 2026-12-21; lib/studio/edit.ts is the shape): the Lightbox's retouch — body, mesh, skin; a
// picture or a video — run on the file in the bar, with no Lightbox. ONE editor: the engines are the Lightbox's own
// (useRetouchHost → usePhotoRetouch / useVideoRetouch); the tool places what they hand up — the stage on the Output side
// (./EditStage.tsx), the panel in the bar (./EditBlock.tsx) — and Save as new is their own save (saveEditedMedia: the file
// uploaded, a NEW output of the account in All generations; the original is never touched). Free, no run: the saved
// edits are tries kept in the browser like Draw's pictures, numbered with the rest. The file in the bar is kept per Studio
// and account (CSW7); the edit itself (its sliders) is not.
//   - the file's place (CSW2: a drop, + on a tile, a try dragged in, an upload): a picture or a video as it is, a carousel
//     gives its slide; it must be on our storage (the editor reads the file through the app's origin — the storage
//     answers CORS for it): everything the bar takes is, as bringTrending copies the rest over first.
//   - Edit's stage shows on the Output side while a file is in and no try was picked after it (`stageUp`); "Show the
//     editor" puts it back.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import { isOwnStorageUrl } from "@/lib/media";
import { displayStillOf } from "@/lib/poster";
import { editFileNameOf, generationRowOfUrl } from "@/lib/editedMediaModel";
import { RT_COPY } from "@/components/lightbox/retouch/retouchModel";
import { useRetouchHost } from "@/components/lightbox/retouch/useRetouchHost";
import type { RetouchOpts } from "@/components/lightbox/retouch/types";
import { useIsPhone } from "@/lib/useIsPhone";
import { EDIT_TRIES_MAX, NEW_EDIT, editOn, readEditDraft, readEditTries, type EditDraft, type EditTry } from "@/lib/studio/edit";
import type { StudioKind, StudioPic } from "@/lib/studio/play";
import { mediaAccepts, type BarPlace } from "@/lib/studio/source";
import { toolId } from "@/lib/studio/tools";
import { openSession } from "@/lib/studio/session";
import type { StudioTry } from "../useStudioRuns";
import { readKept, writeKept } from "../keep/useKept";

const DRAFT_KEY = (k: StudioKind) => `studio-tools:edit:v1:${k}`;
const TRIES_KEY = (k: StudioKind) => `studio-tools:edits:v1:${k}`;

export function useEdit(o: {
  studio: StudioKind;
  who: string;
  /** Edit is the Studio's engine now (the engines only run while it is) */
  on: boolean;
  /** the page's try on show (null = none picked: Edit's stage shows) and the way to pick one */
  sel: string | null;
  select: (id: string | null) => void;
}) {
  const { studio, who, on, sel, select } = o;
  const phone = useIsPhone();
  const [dd, setDdState] = useState<EditDraft>(NEW_EDIT);
  const [list, setList] = useState<EditTry[]>([]);
  const [saving, setSaving] = useState(false);
  // a file put in starts a new editing (the same file again too): the editor's key
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    queueMicrotask(() => {
      setDdState(readEditDraft(readKept(DRAFT_KEY(studio), who)));
      setList(readEditTries(readKept(TRIES_KEY(studio), who)));
    });
  }, [studio, who]);
  const setDd = useCallback(
    (d: EditDraft) => {
      setDdState(d);
      writeKept(DRAFT_KEY(studio), who, d);
    },
    [studio, who],
  );
  const addTry = useCallback(
    (t: EditTry) =>
      setList((l) => {
        const n = [t, ...l].slice(0, EDIT_TRIES_MAX);
        writeKept(TRIES_KEY(studio), who, n);
        return n;
      }),
    [studio, who],
  );

  const input = dd.input;
  // the editor: only while Edit is the engine and there is a file (a tool left = its engines go away, the file stays kept)
  const opts = useMemo<RetouchOpts | null>(
    () =>
      input
        ? {
            src: input.url,
            name: editFileNameOf(input.url, input.kind) || input.label || "edit",
            ...(input.kind === "video" ? { poster: input.poster ?? displayStillOf(input.url) ?? undefined } : {}),
            from: { url: input.url, row: generationRowOfUrl(input.url), item: null, folder: null },
            phone,
          }
        : null,
    [input, phone],
  );
  const { host, session } = useRetouchHost(on && input && opts ? { key: `${epoch}|${input.url}`, kind: input.kind, opts } : null);

  /** the file to edit (a new one starts a new edit; null takes it out); a changed edit asks first */
  const setInput = useCallback(
    async (p: StudioPic | null) => {
      if (p && !isOwnStorageUrl(p.url)) return toast({ kind: "err", title: "Not added", detail: "Edit takes a file from the app's storage: bring it over from Trending, Saved or your tries." });
      if (session?.dirty && !saving) {
        const ok = await confirm({ title: RT_COPY.discardTitle, body: RT_COPY.discardBody, confirmLabel: RT_COPY.discard, cancelLabel: RT_COPY.keep, danger: true });
        if (!ok) return;
      }
      setDd(editOn(p));
      if (p) {
        setEpoch((n) => n + 1);
        // the stage is the Output side's: no try stays picked over it
        select(null);
      }
    },
    [session, saving, setDd, select],
  );

  /** the file's place in the bar (while Edit is the engine) */
  const place: BarPlace = useMemo(() => ({ id: "tool-edit", order: 0, accepts: mediaAccepts(), put: (p) => void setInput(p) }), [setInput]);

  const busy = useRef(false);
  const save = async () => {
    if (!input || !session?.ready || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const saved = await session.save();
      const t: EditTry = {
        id: `edit:${crypto.randomUUID()}`,
        at: Date.now(),
        url: saved.url,
        kind: saved.kind,
        row: saved.row,
        folder: saved.folder,
        from: { url: input.url, kind: input.kind, label: input.label, from: input.from },
        session: openSession(),
      };
      addTry(t);
      // the edit is saved: its file leaves the bar (the try's Next row edits it again)
      setDd(NEW_EDIT);
      select(t.id);
    } catch (e) {
      // the session says it (its `error`, under the panel's title); a toast too, the stage may be out of sight
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  /** why Save is off (null = on) */
  const blocked: string | null = !input
    ? "Add a picture or a video first."
    : !session
      ? RT_COPY.preparing
      : !session.ready
        ? (session.busy ?? RT_COPY.loading)
        : session.busy
          ? session.busy
          : !session.dirty
            ? "Change something first."
            : saving
              ? "Saving…"
              : null;

  // ⌘Z / ⇧⌘Z undo and redo the edit while its stage is up (not in a text field)
  const stageUp = !!input && on && sel === null;
  const live = useRef(session);
  useEffect(() => {
    live.current = session;
  });
  useEffect(() => {
    if (!stageUp) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(range|checkbox|radio|button)$/.test((el as HTMLInputElement).type)))) return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey || !/^[zZyY]$/.test(e.key)) return;
      const s = live.current;
      const redo = e.key === "y" || e.key === "Y" || e.shiftKey;
      if (redo ? !s?.redo : !s?.undo) return;
      e.preventDefault();
      if (redo) s?.redo?.();
      else s?.undo?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stageUp]);

  const byId = useMemo(() => new Map(list.map((t) => [t.id, t] as const)), [list]);
  /** the tries as the page's tries (numbered with the rest) */
  const tries = useMemo<StudioTry[]>(() => list.map((t) => ({ id: t.id, at: t.at, model: toolId("edit"), template: null, original: null, tool: "edit", session: t.session ?? null })), [list]);

  return {
    dd, input, setInput, place, host, session, saving, save, blocked, byId, tries,
    /** Edit's stage is on the Output side */
    stageUp,
    /** put the editor back on the Output side (a try was picked over it) */
    showStage: () => select(null),
  };
}
export type EditApi = ReturnType<typeof useEdit>;
