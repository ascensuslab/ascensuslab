"use client";

// EP3 Enhance prompt (2026-12-13, lib/studio/enhance.ts is the logic): the plain model's "Enhance with" row — the LLM
// picked (kept per Studio and account in the browser; the Image Studio's default reads pictures, the Video Studio's
// watches reels), which of the bar's references it reads, the call's price, and the press: ONE one-step run on the
// owner's own OpenRouter key (stamped params.studio { page: "enhance" }: in History, never a try), its answer read back
// from the run (calls.ts) and put in the box. ⌘Z (or the toast's Undo) brings the prompt from before back while the box
// still holds the enhanced one. Nothing runs unless Enhance is pressed.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { llmEstimateUsd } from "@/components/playground/llmPageView";
import {
  ENHANCE_CLIP_EST_SECONDS, ENHANCE_DEFAULT, ENHANCE_LIMITS, enhanceBlocked, enhanceDefinition, enhancedPrompt, enhanceInstructions, enhanceRefsOf, enhanceText,
  type EnhanceAsk, type EnhanceRef, type EnhanceRefView,
} from "@/lib/studio/enhance";
import type { LlmEntry } from "@/lib/models/types";
import { pollCall, startCall } from "../calls";
import { readKept, useKeeper, writeKept } from "../keep/useKept";
import { useLlms } from "../useMakerPick";

const MODEL_KEY = (k: "image" | "video") => `studio-enhance:model:v1:${k}`;

export type EnhanceInput = Omit<EnhanceAsk, "refs" | "note"> & {
  refs: readonly EnhanceRef[];
  characterId: string | null;
  /** the enhanced prompt goes in the box (false: the box is not there any more — another engine was picked) */
  put: (prompt: string) => boolean;
};

export function useEnhance(on: boolean, ask: EnhanceInput) {
  const who = useKeeper();
  const studio = ask.studio;
  const llms = useLlms(on);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    const kept = readKept(MODEL_KEY(studio), who);
    queueMicrotask(() => setPicked(typeof kept === "string" && kept ? kept : null));
  }, [studio, who]);
  const modelId = picked ?? ENHANCE_DEFAULT[studio];
  const setModel = useCallback(
    (id: string) => {
      setPicked(id);
      writeKept(MODEL_KEY(studio), who, id);
    },
    [studio, who],
  );
  const entry: LlmEntry | null = llms?.find((m) => m.modelId === modelId) ?? null;
  const reader = entry ? { modelId: entry.modelId, name: entry.name, vision: entry.vision, video: entry.video, audio: entry.audio } : null;
  const refs: EnhanceRefView[] = enhanceRefsOf(ask.refs, reader);
  // EN1: the note to the model (folded unless opened; cleared once an Enhance with it lands, Undo brings it back)
  const [note, setNoteState] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const setNote = (v: string) => setNoteState(v.slice(0, ENHANCE_LIMITS.note));
  const full: EnhanceAsk = { studio, model: ask.model, settings: ask.settings, her: ask.her, refs, prompt: ask.prompt, note };
  const text = enhanceText(full);
  const sent = refs.filter((r) => r.sent);
  const usd = entry
    ? llmEstimateUsd(entry, {
      system: enhanceInstructions(studio),
      user: text,
      images: sent.filter((r) => r.kind === "image").map((r) => r.url),
      video: sent.filter((r) => r.kind === "video").map((r) => r.url),
      maxSeconds: ENHANCE_CLIP_EST_SECONDS,
    })
    : null;
  const blocked = enhanceBlocked({ reader, loading: llms === null, prompt: ask.prompt, note, refs });

  // ── the call ──
  const [writing, setWriting] = useState<string | null>(null);
  const live = useRef<string | null>(null);
  /** the prompt from before the last enhance, while the box still holds the enhanced one */
  const before = useRef<{ prompt: string; after: string; note: string } | null>(null);
  // the box's text and its setter as the page holds them now (a layout effect: ⌘Z's flush hands the last keys over in a
  // flushSync first; an answer lands after other renders)
  const promptNow = useRef(ask.prompt);
  const putNow = useRef(ask.put);
  useLayoutEffect(() => {
    promptNow.current = ask.prompt;
    putNow.current = ask.put;
  });
  useEffect(() => () => void (live.current = null), []);

  const press = async () => {
    if (writing) return;
    if (blocked || !entry) return toast({ kind: "err", title: "Not sent", detail: blocked ?? "Pick a model." });
    const runId = crypto.randomUUID();
    const from = ask.prompt;
    const noteSent = note;
    live.current = runId;
    setWriting(runId);
    const refused = await startCall(
      {
        definition: enhanceDefinition(entry, full),
        inputs: {},
        id: runId,
        ...(ask.characterId ? { characterId: ask.characterId } : {}),
        note: `Studio · Enhance prompt · ${entry.name}`.slice(0, 200),
        stamp: { model: entry.modelId, provider: "openrouter" },
        studio: { v: 1, page: "enhance", tool: studio, model: entry.modelId, for: ask.model },
      },
      "openrouter",
    );
    if (refused) {
      live.current = null;
      setWriting(null);
      return toast({ kind: "err", title: "Not enhanced", detail: refused });
    }
    pollCall(
      runId,
      () => live.current === runId,
      (c) => {
        live.current = null;
        setWriting(null);
        if (!c) return toast({ kind: "err", title: "No answer yet", detail: "It may still come: open History to see the call." });
        if (c.status !== "done") return toast({ kind: "err", title: "Not enhanced", detail: c.error ?? "The call failed." });
        const prompt = enhancedPrompt(c.outputs?.text);
        if (!prompt) return toast({ kind: "err", title: "Not enhanced", detail: `${entry.name} sent back no prompt.` });
        if (!putNow.current(prompt)) return toast({ kind: "err", title: "Not put in", detail: "Another engine is open now: pick the model again to enhance." });
        before.current = { prompt: from, after: prompt, note: noteSent };
        // EN1: the note was carried out: it goes (Undo brings it back with the draft)
        if (noteSent.trim()) {
          setNoteState("");
          setNoteOpen(false);
        }
        toast({ kind: "ok", title: "Prompt enhanced", detail: `${entry.name}. ⌘Z brings yours back.`, action: { label: "Undo", run: () => void undo() } });
      },
    );
  };

  /** ⌘Z / Undo: the prompt from before, while the box still holds the enhanced one (true = done) */
  const undo = (): boolean => {
    const b = before.current;
    if (!b || promptNow.current.trim() !== b.after.trim()) return false;
    before.current = null;
    const ok = putNow.current(b.prompt);
    if (ok && b.note.trim()) {
      setNoteState(b.note);
      setNoteOpen(true);
    }
    return ok;
  };

  return { llms, modelId, setModel, entry, refs, usd, blocked, writing: !!writing, press, undo, note, setNote, noteOpen, setNoteOpen };
}
export type EnhanceApi = ReturnType<typeof useEnhance>;
