"use client";

// A helper tool that runs one model on one picture (Create · Studio slice 3 — handoff 4c Cut-out, 4d Depth; board
// CB-H2): its model (the spec's list), its picture, its result. The run is the model's one-step workflow on the person's
// Atlas key (the Playground's own definition), stamped params.studio = { page: "helper", tool, model, input }: in
// History, kept out of the Studio feed. Its result is read back from the run's step (`url`). Kept per Studio kind.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { buildToolInputs, useEstimate } from "@/components/studio/play/shared";
import { readModelInfo } from "@/lib/models/readInfo";
import type { ModelInfoAnswer } from "@/lib/models/types";
import { newToolDraft, readToolDraft, toolStampOf, type ImageToolSpec, type ToolDraft, type ToolStamp } from "@/lib/studio/helperTools";
import type { StudioKind, StudioPic } from "@/lib/studio/play";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { pollCall, startCall } from "./calls";
import { readJson, writeJson } from "./store";

export type ToolResult = { runId: string | null; status: "idle" | "working" | "done" | "failed"; url: string | null; error: string | null };
const IDLE: ToolResult = { runId: null, status: "idle", url: null, error: null };
const readResult = (v: unknown): ToolResult => {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  if (!o || !["working", "done", "failed"].includes(String(o.status))) return IDLE;
  return { runId: typeof o.runId === "string" ? o.runId : null, status: o.status as ToolResult["status"], url: typeof o.url === "string" ? o.url : null, error: typeof o.error === "string" ? o.error : null };
};

export function useImageTool(kind: StudioKind, spec: ImageToolSpec, ctx: { show: () => void }) {
  const DRAFT = `studio-helper:${spec.key}:v1:${kind}`;
  const RESULT = `studio-helper:${spec.key}:result:v1:${kind}`;
  const [draft, setDraftState] = useState<ToolDraft>(() => newToolDraft(spec));
  const [result, setResultState] = useState<ToolResult>(IDLE);
  const [info, setInfo] = useState<{ id: string; a: ModelInfoAnswer | null; err: string | null } | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setDraftState(readToolDraft(spec, readJson(DRAFT)));
      setResultState(readResult(readJson(RESULT)));
    });
  }, [spec, DRAFT, RESULT]);
  const setDraft = useCallback(
    (f: (d: ToolDraft) => ToolDraft) =>
      setDraftState((d) => {
        const n = f(d);
        writeJson(DRAFT, n);
        return n;
      }),
    [DRAFT],
  );
  const setResult = useCallback(
    (r: ToolResult) => {
      setResultState(r);
      writeJson(RESULT, r);
    },
    [RESULT],
  );

  // the model's schema (its picture field, its own settings at their defaults)
  useEffect(() => {
    let live = true;
    readModelInfo(draft.model)
      .then((a) => live && setInfo({ id: draft.model, a, err: null }))
      .catch((e: unknown) => live && setInfo({ id: draft.model, a: null, err: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [draft.model]);
  const model = info?.id === draft.model ? (info.a?.model ?? null) : null;
  const infoErr = info?.id === draft.model ? info.err : null;
  const name = spec.models.find((m) => m.id === draft.model)?.name ?? model?.name ?? draft.model;
  const built = useMemo(() => (model && draft.input ? buildToolInputs(model.fields, [{ url: draft.input.url, kind: "image" }]) : null), [model, draft.input]);
  const estimate = useEstimate(built?.ok && model ? JSON.stringify({ model: model.id, inputs: built.inputs }) : "");

  // ── the picture in (a new one clears the result: it no longer matches) ──
  const setInput = useCallback(
    (p: StudioPic | null) => {
      if (p && p.kind !== "image") {
        toast({ kind: "err", title: "Not added", detail: `${spec.label} takes a picture. Take a frame of the reel in Keyframe first.` });
        return;
      }
      setDraft((d) => ({ ...d, input: p ? { url: p.url, kind: "image", label: p.label, from: p.from } : null }));
      setResult(IDLE);
    },
    [setDraft, setResult, spec.label],
  );
  const setModel = useCallback((id: string) => setDraft((d) => ({ ...d, model: id })), [setDraft]);
  const has = useCallback((url: string) => draft.input?.url === url, [draft.input]);

  // ── the run ──
  const polling = useRef<string | null>(null);
  const poll = useCallback(
    (runId: string) => {
      polling.current = runId;
      pollCall(
        runId,
        () => polling.current === runId,
        (c) => {
          polling.current = null;
          const url = typeof c?.outputs?.url === "string" ? c.outputs.url : null;
          setResult(c?.status === "done" && url ? { runId, status: "done", url, error: null } : { runId, status: "failed", url: null, error: c ? (c.error ?? "The run gave no picture.") : "Not done yet. It may still come: open History to see the run." });
        },
      );
    },
    [setResult],
  );
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || result.status !== "working" || !result.runId) return;
    resumed.current = true;
    poll(result.runId);
  }, [result, poll]);

  const run = async () => {
    if (result.status === "working") return;
    if (!draft.input) return toast({ kind: "err", title: "Not sent", detail: "Add a picture first." });
    if (!model) return toast({ kind: "err", title: "Not sent", detail: infoErr ?? "The model is still loading." });
    if (!built?.ok) return toast({ kind: "err", title: "Not sent", detail: built?.error ?? "The picture does not fit this model." });
    const runId = crypto.randomUUID();
    setResult({ runId, status: "working", url: null, error: null });
    const stamp: ToolStamp = toolStampOf(spec, model.id, draft.input.url);
    const refused = await startCall(
      {
        definition: modelDefinition(model, { advanced: true }),
        inputs: built.inputs,
        id: runId,
        note: `Studio · ${spec.label} · ${name}`.slice(0, 200),
        stamp: { model: model.id, provider: "atlas" },
        studio: stamp as unknown as Record<string, unknown>,
      },
      "atlas",
    );
    if (refused) setResult({ runId, status: "failed", url: null, error: refused });
    else poll(runId);
  };

  /** a run of this tool opened from History: its model and picture, its result read from the run */
  const restore = useCallback(
    (st: ToolStamp, runId: string) => {
      setDraft(() => ({ v: 1, model: spec.models.some((m) => m.id === st.model) ? st.model : spec.models[0].id, input: { url: st.input.url, kind: "image", label: "Picture", from: "History" } }));
      setResult({ runId, status: "working", url: null, error: null });
      poll(runId);
      ctx.show();
    },
    // ctx.show: the box's, stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setDraft, setResult, poll, spec],
  );

  /** the result as a picture for the composer */
  const resultPic: StudioPic | null = result.status === "done" && result.url ? { url: result.url, kind: "image", label: spec.result, from: spec.label } : null;

  return { spec, draft, model, name, infoErr, built, estimate, result, resultPic, setInput, setModel, has, run, restore };
}
export type ImageToolApi = ReturnType<typeof useImageTool>;
