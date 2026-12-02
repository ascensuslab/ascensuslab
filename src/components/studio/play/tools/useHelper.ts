"use client";

// CSW3 (2026-12-01): this morning's useHelper (8fbb355) is Prompt's state in the Studio's bar; Write tells the
// page its run's id at once, so the try shows in Your tries while Neon writes.
// The helper's Prompt tool (Create · Studio slice 2, 2026-12-01 — the handoff's section 4a): its model (an OpenRouter LLM that sees pictures), its template, its own
// pictures (numbered 1, 2…), the template's text as edited for this run, her look, your note — and the call: Write the
// prompt = a one-step workflow run on the user's OpenRouter key (src/lib/studio/helper.ts helperDefinition), stamped
// params.studio { page: "helper", tool: "prompt" } so it never shows in the Studio's feed; its answer is read back from
// the run's step (calls.ts, polled while it works). The answer is never pasted for you: Copy. The box around it (open,
// folded, which tool) is useHelperBox.ts.
// Kept per Studio kind in the browser (the draft, the last answer); her look per character.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pollCall, startCall, type CallRead } from "../calls";
import { readJson, writeJson } from "./store";
// CSW7: the draft and the last answer kept per account
import { readKept, useKeeper, writeKept } from "../keep/useKept";
import { toast } from "@/components/ui/feedback";
import { moved } from "@/components/ui/useReorder";
import { llmEstimateUsd } from "@/components/playground/llmPageView";
import { characterOfMedia, type StudioKind, type StudioPic } from "@/lib/studio/play";
import type { CharacterWithAssets } from "@/lib/characters";
import type { LlmEntry } from "@/lib/models/types";
import {
  HELPER_LIMITS, lookWords, fillTemplate, helperDefinition, helperNumbers, helperParts, helperRefusal, hiddenBuiltins, mergeTemplates, migrateHelperDraft, newHelperDraft, readHelperDraft,
  recipeCall, recipeDefinition, templateInputs,
  type HelperDraft, type HelperExample, type HelperStamp, type HelperTemplate,
} from "@/lib/studio/helper";
import { herThree } from "@/lib/studio/characterSwap";

export type HelperAnswer = { runId: string | null; status: "idle" | "writing" | "done" | "failed"; text: string; error: string | null };
const IDLE: HelperAnswer = { runId: null, status: "idle", text: "", error: null };

const DRAFT_KEY = (k: StudioKind) => `studio-helper:v1:${k}`;
const ANSWER_KEY = (k: StudioKind) => `studio-helper:answer:v1:${k}`;
const LOOKS_KEY = "studio-helper:looks:v1";

const readAnswer = (v: unknown): HelperAnswer => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  if (!o || !["writing", "done", "failed"].includes(String(o.status))) return IDLE;
  return { runId: typeof o.runId === "string" ? o.runId : null, status: o.status as HelperAnswer["status"], text: typeof o.text === "string" ? o.text : "", error: typeof o.error === "string" ? o.error : null };
};

// ── the models that see pictures (OpenRouter), read once ──
let llmsOnce: Promise<LlmEntry[]> | null = null;
function loadLlms(): Promise<LlmEntry[]> {
  llmsOnce ??= fetch("/api/models?providers=openrouter&kind=llm&all=1", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`models: ${r.status}`))))
    .then((a: { models?: LlmEntry[] }) => (a.models ?? []).filter((m) => m.kind === "llm" && (m.vision || m.video)))
    .catch((e: unknown) => {
      llmsOnce = null;
      throw e;
    });
  return llmsOnce;
}

// ── the account's templates (the built-ins + its own), read once a visit ──
let savedOnce: Promise<HelperTemplate[]> | null = null;
const loadSaved = (): Promise<HelperTemplate[]> => {
  savedOnce ??= fetch("/api/studio/helper-templates", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`templates: ${r.status}`))))
    .then((a: { templates?: HelperTemplate[] }) => a.templates ?? [])
    .catch((e: unknown) => {
      savedOnce = null;
      throw e;
    });
  return savedOnce;
};
/** CSW3: the helper templates as the menus list them (the built-ins, the account's copies and its own) — Character
 *  swap's Template menu on Neon's paragraph */
export const loadHelperTemplates = (): Promise<HelperTemplate[]> => loadSaved().then(mergeTemplates);
export type TemplateSave =Partial<Pick<HelperTemplate, "id" | "builtin" | "line" | "writes" | "needs" | "examples">> & Pick<HelperTemplate, "name" | "text">;

/** a settled call → the answer (null: no answer within the wait) */
const answerOf = (runId: string, c: CallRead | null): HelperAnswer =>
  !c ? { runId, status: "failed", text: "", error: "No answer yet. It may still come: open History to see the call." }
  : c.status === "done" ? { runId, status: "done", text: typeof c.outputs?.text === "string" ? c.outputs.text : "", error: null }
  : { runId, status: "failed", text: "", error: c.error ?? "The call failed." };

export function useHelper(kind: StudioKind, ctx: { characters: CharacterWithAssets[] | null; characterId: string | null; show: () => void }) {
  const who = useKeeper();
  const [draft, setDraftState] = useState<HelperDraft | null>(null);
  const [answer, setAnswerState] = useState<HelperAnswer>(IDLE);
  const [llms, setLlms] = useState<LlmEntry[] | null>(null);
  const [saved, setSaved] = useState<HelperTemplate[] | null>(null);
  /** the draft from before "Try this example" / a result's inputs (one step back) */
  const [before, setBefore] = useState<{ draft: HelperDraft; answer: HelperAnswer } | null>(null);

  // the kind's draft and answer
  useEffect(() => {
    queueMicrotask(() => {
      const kept = readHelperDraft(readKept(DRAFT_KEY(kind), who));
      setDraftState(kept ? migrateHelperDraft(kept) : newHelperDraft());
      setAnswerState(readAnswer(readKept(ANSWER_KEY(kind), who)));
    });
  }, [kind, who]);
  const setDraft = useCallback(
    (f: (d: HelperDraft) => HelperDraft) =>
      setDraftState((d) => {
        if (!d) return d;
        const n = f(d);
        writeKept(DRAFT_KEY(kind), who, n);
        return n;
      }),
    [kind, who],
  );
  const setAnswer = useCallback(
    (a: HelperAnswer) => {
      setAnswerState(a);
      writeKept(ANSWER_KEY(kind), who, a);
    },
    [kind, who],
  );

  useEffect(() => {
    let on = true;
    loadLlms()
      .then((l) => on && setLlms(l))
      .catch(() => on && setLlms([]));
    loadSaved()
      .then((t) => on && setSaved(t))
      .catch(() => on && setSaved([]));
    return () => {
      on = false;
    };
  }, []);

  const templates = useMemo(() => mergeTemplates(saved ?? []), [saved]);
  const hidden = useMemo(() => hiddenBuiltins(saved ?? []), [saved]);
  const template = templates.find((t) => t.id === draft?.templateId) ?? null;
  const entry = llms?.find((m) => m.modelId === draft?.model) ?? null;
  const pics = useMemo(() => draft?.pictures ?? [], [draft?.pictures]);
  const numbers = useMemo(() => helperNumbers(pics), [pics]);
  const used = useMemo(() => pics.filter((p) => !p.off), [pics]);
  const refusal = helperRefusal(entry ? { name: entry.name, vision: entry.vision, video: entry.video } : null, pics);

  // her look: the character's (the composer's chip, else the one the helper's pictures belong to)
  const guess = characterOfMedia(pics.map((p) => p.url));
  const character = ctx.characters?.find((c) => c.id === (ctx.characterId ?? guess)) ?? null;
  const lookKey = character?.id ?? "none";
  // CSW6: the template's inputs in order — her bust / body from the character (Character swap's rule), the rest the
  // ticked pictures; a required one missing keeps Write off with the reason
  const her = useMemo(() => {
    const h = herThree(character);
    return { name: character?.name ?? null, bust: h.bust, body: h.body };
  }, [character]);
  const inputs = useMemo(() => templateInputs(template, pics, her), [template, pics, her]);
  useEffect(() => {
    const looks = readJson(LOOKS_KEY) as Record<string, string> | null;
    const look = looks?.[lookKey] || lookWords(character?.settings?.look);
    queueMicrotask(() => setDraft((d) => (d.look === look ? d : { ...d, look })));
  }, [lookKey, character?.settings?.look, setDraft]);
  const setLook = useCallback(
    (look: string) => {
      const looks = (readJson(LOOKS_KEY) as Record<string, string> | null) ?? {};
      writeJson(LOOKS_KEY, { ...looks, [lookKey]: look });
      setDraft((d) => ({ ...d, look }));
    },
    [lookKey, setDraft],
  );

  const filled = draft ? fillTemplate(draft.text, { look: draft.look, note: draft.note }) : "";
  const parts = useMemo(() => helperParts(filled, pics), [filled, pics]);
  // CSW6: a recipe template (Swap · Body / Pose match) sends the recipe's own call — MP2: the text as the system prompt
  // (the instructions), the pictures in order, the recipe's short ask
  const call = template?.recipe && entry ? recipeCall(template, entry.modelId, inputs.list, filled) : null;
  const estimate = entry
    ? call
      ? llmEstimateUsd(entry, { user: `${String(call.system ?? "")}\n\n${(call.parts as { text?: unknown }[]).map((x) => (typeof x.text === "string" ? x.text : "")).join("")}`, images: inputs.list.flatMap((x) => (x.url ? [x.url] : [])), video: [], maxSeconds: HELPER_LIMITS.reelSeconds })
      : llmEstimateUsd(entry, { user: filled, images: used.filter((p) => p.kind === "image").map((p) => p.url), video: used.filter((p) => p.kind === "video").map((p) => p.url), maxSeconds: HELPER_LIMITS.reelSeconds })
    : null;

  // ── the pictures (the composer's rules: ticked or not, numbered among the ticked, drag to reorder) ──
  const addPics = useCallback(
    (list: StudioPic[], at?: number) =>
      setDraft((d) => {
        const fresh = list.filter((p) => !d.pictures.some((x) => x.url === p.url)).map((p) => {
          const q = { ...p };
          delete q.off;
          return q;
        });
        if (!fresh.length) return d;
        const next = [...d.pictures];
        next.splice(at === undefined ? next.length : Math.max(0, Math.min(at, next.length)), 0, ...fresh);
        return { ...d, pictures: next };
      }),
    [setDraft],
  );
  const toggleUse = useCallback((url: string) => setDraft((d) => ({ ...d, pictures: d.pictures.map((p) => (p.url !== url ? p : p.off ? { url: p.url, kind: p.kind, label: p.label, from: p.from } : { ...p, off: true as const })) })), [setDraft]);
  const removePic = useCallback((url: string) => setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== url) })), [setDraft]);
  const movePic = useCallback((from: number, to: number) => setDraft((d) => ({ ...d, pictures: moved(d.pictures, from, to) })), [setDraft]);
  const has = useCallback((url: string) => pics.some((p) => p.url === url), [pics]);
  const togglePic = useCallback((p: StudioPic) => (has(p.url) ? removePic(p.url) : addPics([p])), [has, removePic, addPics]);

  // ── a template picked: its text, fresh (the run's edits start again from it) ──
  const pickTemplate = useCallback((t: HelperTemplate) => setDraft((d) => ({ ...d, templateId: t.id, text: t.text })), [setDraft]);
  const resetText = useCallback(() => template && setDraft((d) => ({ ...d, text: template.text })), [template, setDraft]);

  // ── the call ──
  const polling = useRef<string | null>(null);
  const poll = useCallback(
    (runId: string) => {
      polling.current = runId;
      pollCall(
        runId,
        () => polling.current === runId,
        (c) => {
          polling.current = null;
          setAnswer(answerOf(runId, c));
        },
      );
    },
    [setAnswer],
  );
  // an answer still being written when the page opened: read it again
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || answer.status !== "writing" || !answer.runId) return;
    resumed.current = true;
    poll(answer.runId);
  }, [answer, poll]);

  const snapshot = useCallback(
    (a: HelperAnswer = answer): HelperStamp | null => (draft ? { ...draft, templateName: template?.name ?? null, answer: a.status === "done" ? a.text : null, runId: a.runId } : null),
    [draft, template, answer],
  );

  /** CSW3: every Write is a new try — `onStart` gets its run's id at once, `onRefused` why it was not sent */
  const write = async (onStart?: (runId: string) => void, onRefused?: (runId: string, why: string) => void) => {
    if (!draft) return;
    if (!entry) return toast({ kind: "err", title: "Not sent", detail: llms ? "Pick a model that sees pictures." : "The models are still loading." });
    if (refusal) return toast({ kind: "err", title: "Not sent", detail: refusal });
    if (!filled.trim()) return toast({ kind: "err", title: "Not sent", detail: "The template is empty: pick one or write it." });
    if (inputs.missing) return toast({ kind: "err", title: "Not sent", detail: inputs.missing });
    if (template?.recipe && !call) return toast({ kind: "err", title: "Not sent", detail: "The template's pictures are not all there." });
    const runId = crypto.randomUUID();
    const pending: HelperAnswer = { runId, status: "writing", text: "", error: null };
    setAnswer(pending);
    onStart?.(runId);
    const refused = await startCall(
      {
        definition: call ? recipeDefinition(entry, call) : helperDefinition(entry, parts),
        inputs: {},
        id: runId,
        ...(character ? { characterId: character.id } : {}),
        note: `Studio · Prompt · ${entry.name}${template ? ` · ${template.name}` : ""}`.slice(0, 200),
        stamp: { model: entry.modelId, provider: "openrouter" },
        studio: { v: 1, page: "helper", tool: "prompt", helper: snapshot(pending) } as unknown as Record<string, unknown>,
      },
      "openrouter",
    );
    if (refused) {
      setAnswer({ runId, status: "failed", text: "", error: refused });
      onRefused?.(runId, refused);
    } else poll(runId);
  };

  const copy = async () => {
    if (answer.status !== "done" || !answer.text) return;
    try {
      await navigator.clipboard.writeText(answer.text);
      toast({ title: "Copied", detail: "Paste it in the prompt." });
    } catch {
      toast({ kind: "err", title: "Not copied", detail: "Select the answer and copy it." });
    }
  };

  // ── templates: save (a built-in's edit or example makes the account's copy of it), delete ──
  const saveTemplate = useCallback(async (t: TemplateSave): Promise<HelperTemplate | null> => {
    const id = t.id && !t.id.startsWith("builtin:") ? t.id : undefined;
    const r = await fetch("/api/studio/helper-templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...t, id }) });
    const a = (await r.json().catch(() => ({}))) as { template?: HelperTemplate; error?: string };
    if (!r.ok || !a.template) {
      toast({ kind: "err", title: "Not saved", detail: a.error ?? `The server answered ${r.status}.` });
      return null;
    }
    const got = a.template;
    savedOnce = null;
    setSaved((s) => [got, ...(s ?? []).filter((x) => x.id !== got.id)]);
    // the draft on the built-in moves to its copy
    setDraft((d) => (d.templateId === t.id && got.id !== t.id ? { ...d, templateId: got.id } : d));
    return got;
  }, [setDraft]);
  const deleteTemplate = useCallback(async (t: HelperTemplate) => {
    const r = await fetch(`/api/studio/helper-templates?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
    if (!r.ok) {
      const a = (await r.json().catch(() => ({}))) as { error?: string };
      toast({ kind: "err", title: "Not deleted", detail: a.error ?? `The server answered ${r.status}.` });
      return false;
    }
    savedOnce = null;
    setSaved((s) => (s ?? []).filter((x) => x.id !== t.id));
    return true;
  }, []);
  /** a built-in (or the account's copy of it) deleted: hidden for the account, back with bringBack */
  const hideBuiltin = useCallback(async (t: HelperTemplate) => {
    if (!t.builtin) return false;
    const r = await fetch(`/api/studio/helper-templates?builtin=${encodeURIComponent(t.builtin)}`, { method: "DELETE" });
    if (!r.ok) {
      const a = (await r.json().catch(() => ({}))) as { error?: string };
      toast({ kind: "err", title: "Not deleted", detail: a.error ?? `The server answered ${r.status}.` });
      return false;
    }
    savedOnce = null;
    const key = t.builtin;
    setSaved((s) => {
      const list = s ?? [];
      const copy = list.find((x) => x.builtin === key);
      return copy ? list.map((x) => (x === copy ? { ...x, hidden: true as const } : x)) : [{ ...t, id: `hidden:${key}`, text: "", hidden: true as const }, ...list];
    });
    return true;
  }, []);
  const bringBack = useCallback(async (key: string) => {
    const r = await fetch("/api/studio/helper-templates", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ builtin: key, hidden: false }) });
    if (!r.ok) {
      const a = (await r.json().catch(() => ({}))) as { error?: string };
      toast({ kind: "err", title: "Not brought back", detail: a.error ?? `The server answered ${r.status}.` });
      return false;
    }
    savedOnce = null;
    // the marker row goes (the built-in shows), a copy loses its flag
    setSaved((s) => (s ?? []).flatMap((x) => (x.builtin !== key || !x.hidden ? [x] : x.text.trim() ? [{ ...x, hidden: undefined }] : [])));
    return true;
  }, []);
  /** the answer kept as an example of use on its template */
  const saveExample = async () => {
    if (!draft || !template || answer.status !== "done") return;
    const n = template.examples.length + 1;
    const ex: HelperExample = { name: draft.note.trim().slice(0, 60) || `Example ${n}`, pictures: used.map((p) => ({ url: p.url, kind: p.kind })), note: draft.note, answer: answer.text, model: draft.model };
    const got = await saveTemplate({ ...template, examples: [...template.examples, ex].slice(-HELPER_LIMITS.examples) });
    if (got) toast({ title: "Kept as an example", detail: got.name });
  };

  // ── filled from elsewhere (Try this example, a result's inputs): the draft before is one step back ──
  const fill = useCallback(
    (next: HelperDraft, nextAnswer: HelperAnswer = IDLE) => {
      if (draft) setBefore({ draft, answer });
      polling.current = null;
      setDraft(() => next);
      setAnswer(nextAnswer);
      ctx.show();
    },
    // ctx.show: the box's, stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, answer, setDraft, setAnswer],
  );
  const tryExample = useCallback(
    (t: HelperTemplate, ex: HelperExample) =>
      fill(
        { ...(draft ?? newHelperDraft()), templateId: t.id, text: t.text, note: ex.note, model: ex.model || draft?.model || newHelperDraft().model, pictures: ex.pictures.map((p, i) => ({ url: p.url, kind: p.kind, label: `${i + 1}`, from: "Example" })) },
        { runId: null, status: "done", text: ex.answer, error: null },
      ),
    [fill, draft],
  );
  /** a result's helper part (Use these inputs) — null: the result had none, the helper stays */
  const restore = useCallback(
    (h: HelperStamp | null, callId?: string) => {
      if (!h) return;
      const { answer: a, runId } = h;
      const d: HelperDraft = { v: 1, model: h.model, templateId: h.templateId, text: h.text, note: h.note, look: h.look, pictures: h.pictures };
      // a helper call opened from History: its answer is read from the call itself
      const id = callId ?? runId;
      fill(d, a ? { runId, status: "done", text: a, error: null } : callId ? { runId: callId, status: "writing", text: "", error: null } : IDLE);
      if (!a && callId && id) poll(id);
    },
    [fill, poll],
  );
  const backToDraft = useCallback(() => {
    if (!before) return;
    setDraft(() => before.draft);
    setAnswer(before.answer);
    setBefore(null);
  }, [before, setDraft, setAnswer]);
  const clearAnswer = useCallback(() => setAnswer(IDLE), [setAnswer]);

  return {
    draft, setDraft, llms, entry, templates, hidden, templatesLoaded: saved !== null, template, pics, numbers, used, refusal,
    character, setLook, filled, estimate, answer, inputs: inputs.list, missing: inputs.missing, write, copy, clearAnswer, saveExample, saveTemplate, deleteTemplate, hideBuiltin, bringBack, pickTemplate, resetText,
    addPics, toggleUse, removePic, movePic, has, togglePic, tryExample, restore, snapshot, before, backToDraft,
  };
}
export type HelperApi = ReturnType<typeof useHelper>;
