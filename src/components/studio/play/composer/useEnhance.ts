"use client";

// EP3 Enhance prompt (2026-12-13, lib/studio/enhance.ts is the logic): the plain model's "Enhance with" row — the LLM
// picked (kept per Studio and account in the browser; the Image Studio's default reads pictures, the Video Studio's
// watches reels), which of the bar's references it reads, the call's price, and the press: ONE one-step run on the
// owner's own OpenRouter key (stamped params.studio { page: "enhance" }: in History, never a try), its answer read back
// from the run (calls.ts) and put in the box. ⌘Z (or the toast's Undo) brings the prompt from before back while the box
// still holds the enhanced one. Nothing runs unless Enhance is pressed.
// TB1 (2026-12-14): the press keeps the bar it was pressed from with the call (enhanceStampOf: `bar`). An answer is put in
// the box only while the bar is still that setup (enhanceBarKey: the model, her, the pictures in use); once it has moved on,
// the toast's Open goes back to that setup with the answer in it (the running-jobs tray's way: ?show=<run>). `resume` waits
// for a call pressed elsewhere (its tray row opened while it is still writing), `reopened` arms ⌘Z for one opened done.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { llmEstimateUsd } from "@/components/playground/llmPageView";
import {
  ENHANCE_CLIP_EST_SECONDS, ENHANCE_DEFAULT, ENHANCE_LIMITS, enhanceBarKey, enhanceBlocked, enhanceDefinition, enhancedPrompt, enhanceInstructions, enhanceRefsOf, enhanceStampOf, enhanceText,
  type EnhanceAsk, type EnhanceRef, type EnhanceRefView,
} from "@/lib/studio/enhance";
import type { LlmEntry } from "@/lib/models/types";
import type { StudioStamp } from "@/lib/studio/play";
import { pollCall, startCall, type CallRead } from "../calls";
import { readKept, useKeeper, writeKept } from "../keep/useKept";
import { useLlms } from "../useMakerPick";

const MODEL_KEY = (k: "image" | "video") => `studio-enhance:model:v1:${k}`;

export type EnhanceInput = Omit<EnhanceAsk, "refs" | "note"> & {
  refs: readonly EnhanceRef[];
  characterId: string | null;
  /** the enhanced prompt goes in the box (false: the box is not there any more — another engine was picked) */
  put: (prompt: string) => boolean;
  /** TB1: the bar now as a try's stamp would hold it (every picture, the left-out ones too); null = no plain model */
  bar: StudioStamp | null;
  /** TB1: an answer for a setup the bar has left — go back to that setup with it (the tray's way) */
  open: (runId: string) => void;
};
/** TB1: what a call was pressed from: the box's prompt, the setup (enhanceBarKey), the note sent, the model's name */
type PressedFrom = { prompt: string; key: string; note: string; name: string };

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
  const barKey = ask.bar ? enhanceBarKey(ask.bar) : "";
  const keyNow = useRef(barKey);
  const openNow = useRef(ask.open);
  useLayoutEffect(() => {
    promptNow.current = ask.prompt;
    putNow.current = ask.put;
    keyNow.current = barKey;
    openNow.current = ask.open;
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
        studio: enhanceStampOf({ studio, llm: entry.modelId, forModel: ask.model, bar: ask.bar }),
      },
      "openrouter",
    );
    if (refused) {
      live.current = null;
      setWriting(null);
      return toast({ kind: "err", title: "Not enhanced", detail: refused });
    }
    const at: PressedFrom = { prompt: from, key: barKey, note: noteSent, name: entry.name };
    pollCall(runId, () => live.current === runId, (c) => land(runId, c, at));
  };

  /** the answer of a call: in the box while the bar is still the setup it was pressed from (TB1), else offered back */
  const land = (runId: string, c: CallRead | null, at: PressedFrom) => {
    live.current = null;
    setWriting(null);
    if (!c) return toast({ kind: "err", title: "No answer yet", detail: "It may still come: open History to see the call." });
    if (c.status !== "done") return toast({ kind: "err", title: "Not enhanced", detail: c.error ?? "The call failed." });
    const prompt = enhancedPrompt(c.outputs?.text);
    if (!prompt) return toast({ kind: "err", title: "Not enhanced", detail: `${at.name} sent back no prompt.` });
    // TB1: another model, her or other pictures since the press: the answer stays with the setup it was written for
    if (at.key !== keyNow.current)
      return toast({ kind: "ok", title: "Prompt enhanced", detail: "For the inputs you had when you pressed Enhance. Open brings them back with it.", action: { label: "Open", run: () => openNow.current(runId) } });
    if (!putNow.current(prompt)) return toast({ kind: "err", title: "Not put in", detail: "Another engine is open now: pick the model again to enhance." });
    before.current = { prompt: at.prompt, after: prompt, note: at.note };
    // EN1: the note was carried out: it goes (Undo brings it back with the draft)
    if (at.note.trim()) {
      setNoteState("");
      setNoteOpen(false);
    }
    toast({ kind: "ok", title: "Prompt enhanced", detail: `${at.name}. ⌘Z brings yours back.`, action: { label: "Undo", run: () => void undo() } });
  };

  /** TB1: a call pressed elsewhere (another visit, another tab), still writing, its bar back in place: its answer lands
   *  here as a press's would (`from` = its prompt as typed, `key` = its setup, `llm` = the model it asked) */
  const resume = (runId: string, o: { from: string; key: string; llm: string }) => {
    if (live.current === runId) return;
    live.current = runId;
    setWriting(runId);
    const name = llms?.find((m) => m.modelId === o.llm)?.name ?? "The model";
    pollCall(runId, () => live.current === runId, (c) => land(runId, c, { prompt: o.from, key: o.key, note: "", name }));
  };
  /** TB1: a finished call opened with its bar, the answer already in the box: ⌘Z / Undo brings the prompt as typed back */
  const reopened = (from: string, after: string) => {
    live.current = null;
    setWriting(null);
    before.current = { prompt: from, after, note: "" };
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

  return { llms, modelId, setModel, entry, refs, usd, blocked, writing: !!writing, press, undo, note, setNote, noteOpen, setNoteOpen, resume, reopened };
}
export type EnhanceApi = ReturnType<typeof useEnhance>;
