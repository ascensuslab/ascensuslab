"use client";

// The Draw tool's state (DT1, 2026-12-01; lib/studio/draw.ts is the shape): the picture and its marks kept per Studio
// and account (CSW7: the Feed and back, or a reload, puts them back), the picture's bar place (CSW2: a drop, + on a tile,
// a try dragged in, an upload; a reel gives a frame through CSW8's picker — `pictureAccepts`), and Save: the marked
// copy at the picture's full size (./render.ts markedFile) uploaded to our storage — free, no run — a try kept in
// the browser like Keyframe's frames, numbered with the rest.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import type { Mark } from "@/lib/studio/marks";
import { markedFile } from "./render";
import { uploadFile } from "@/lib/uploadClient";
import { DRAW_TRIES_MAX, NEW_DRAW, drawOn, readDrawDraft, readDrawTries, type DrawDraft, type DrawTry } from "@/lib/studio/draw";
import type { StudioKind, StudioPic } from "@/lib/studio/play";
import { pictureAccepts, type BarPlace } from "@/lib/studio/source";
import { toolId } from "@/lib/studio/tools";
import { openSession } from "@/lib/studio/session";
import type { StudioTry } from "../useStudioRuns";
import { readKept, writeKept } from "../keep/useKept";

const DRAFT_KEY = (k: StudioKind) => `studio-tools:draw:v1:${k}`;
const TRIES_KEY = (k: StudioKind) => `studio-tools:draws:v1:${k}`;

export function useDraw(o: { studio: StudioKind; who: string; select: (id: string) => void }) {
  const { studio, who, select } = o;
  const [dd, setDdState] = useState<DrawDraft>(NEW_DRAW);
  const [list, setList] = useState<DrawTry[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      setDdState(readDrawDraft(readKept(DRAFT_KEY(studio), who)));
      setList(readDrawTries(readKept(TRIES_KEY(studio), who)));
    });
  }, [studio, who]);
  const setDd = useCallback(
    (f: (d: DrawDraft) => DrawDraft) =>
      setDdState((d) => {
        const n = f(d);
        writeKept(DRAFT_KEY(studio), who, n);
        return n;
      }),
    [studio, who],
  );
  const addTry = useCallback(
    (t: DrawTry) =>
      setList((l) => {
        const n = [t, ...l].slice(0, DRAW_TRIES_MAX);
        writeKept(TRIES_KEY(studio), who, n);
        return n;
      }),
    [studio, who],
  );

  /** the picture to draw on (a new one starts with no marks); null takes it out */
  const setInput = useCallback(
    (p: StudioPic | null) => {
      if (p && p.kind !== "image") return toast({ kind: "err", title: "Not added", detail: "Draw takes a picture. Take a frame of the reel in Keyframe first." });
      setDd((d) => drawOn(d, p));
    },
    [setDd],
  );
  const setMarks = useCallback((marks: Mark[]) => setDd((d) => ({ ...d, marks })), [setDd]);

  /** the picture's place in the bar (while Draw is the engine) */
  const place: BarPlace = useMemo(() => ({ id: "tool-draw", order: 0, accepts: pictureAccepts(), put: (p) => setInput(p) }), [setInput]);

  const busy = useRef(false);
  const save = async () => {
    const { input, marks } = dd;
    if (!input || !marks.length || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const url = await uploadFile(await markedFile(input.url, marks), { library: false });
      const t: DrawTry = { id: `draw:${crypto.randomUUID()}`, at: Date.now(), url, from: { url: input.url, label: input.label, from: input.from }, marks: marks.length, session: openSession() };
      addTry(t);
      select(t.id);
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  /** why Save is off (null = on) */
  const blocked: string | null = !dd.input ? "Add a picture first." : !dd.marks.length ? "Draw on it first." : saving ? "Saving…" : null;

  const byId = useMemo(() => new Map(list.map((t) => [t.id, t] as const)), [list]);
  /** the tries as the page's tries (numbered with the rest) */
  const tries = useMemo<StudioTry[]>(() => list.map((t) => ({ id: t.id, at: t.at, model: toolId("draw"), template: null, original: null, tool: "draw", session: t.session ?? null })), [list]);

  return { dd, setInput, setMarks, place, save, saving, blocked, byId, tries };
}
export type DrawApi = ReturnType<typeof useDraw>;
