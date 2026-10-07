"use client";

// The Run sheet for a MODEL (2026-10-07, slice U2; CHANGES.md "Workflows library" → "A model row's Run opens the Run sheet
// with the model's form"): `model:<catalog id>` = a model as a one-step workflow. The workflow routes do not take a model
// ref (src/app/api/workflows/_lib/handlers.ts findWorkflow: `builtin:<slug>`, an id or a slug — see NOTES), so this sheet
// runs against the Models page's own routes: the inputs from GET /api/models/info (the Models form — SchemaForm, the
// fields in the schema's order, "Advanced N"), the price from POST /api/models/estimate (300 ms after the last change),
// Run = POST /api/models/run with the row's own id. The words of the run column are the Models page's (modelsView). No
// presets (a preset belongs to a saved workflow) and no editor link. The provider is never named; the model by its name.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SchemaForm from "@/components/models/SchemaForm";
import {
  WORDS,
  blockedReasons,
  controlOf,
  costView,
  estimateInputs,
  initialValues,
  inputsOf,
  missingOf,
  valuesFrom,
  visibleFields,
  type FieldValue,
  type FormValues,
  type ModelEstimateAnswer,
} from "@/components/models/modelsView";
import { openAtlasKeyDialog, useKeyMeta } from "@/components/rail/AccountPopover";
import { toast } from "@/components/ui/feedback";
import { cachedFetch } from "@/lib/clientCache";
import { uploadFile } from "@/lib/uploadClient";
import type { CatalogModel, FieldSpec, ModelInfoAnswer, RunAnswer } from "@/lib/models/types";
import { runSheet, type RunSheetRequest } from "@/components/run/useRunSheet";
import RunFrame, { PhoneBar, RunColumn } from "@/components/run/RunFrame";
import { startedToast } from "@/components/run/runSheetView";

const INFO_TTL = 10 * 60_000;
const ESTIMATE_WAIT_MS = 300;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body;
}
/** the Models page's cache key — one read for both */
const readInfo = (id: string) =>
  cachedFetch(`models:info:${id}`, () => getJson<ModelInfoAnswer>(`/api/models/info?model=${encodeURIComponent(id)}`), { ttlMs: INFO_TTL });

export default function RunModelSheet({ modelId, request, phone, onClose, onOpenRun }: {
  modelId: string;
  request: RunSheetRequest;
  phone: boolean;
  onClose: () => void;
  /** the toast's Open */
  onOpenRun: (href: string) => void;
}) {
  const [model, setModel] = useState<CatalogModel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    readInfo(modelId)
      .then((a) => on && setModel(a.model))
      .catch((e: unknown) => on && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      on = false;
    };
  }, [modelId]);
  if (!model) {
    return (
      <RunFrame
        phone={phone}
        name=""
        chips={[]}
        form={err ? <div className="md-note">{err}</div> : null}
        column={<RunColumn reasons={[]} big="—" note="" app={null} runText="Run" showSave={false} onReason={() => {}} onSave={() => {}} onRun={() => {}} />}
        phoneBar={<PhoneBar reasons={[]} big="—" line="" runText="Run" onReason={() => {}} onRun={() => {}} />}
        onClose={onClose}
      />
    );
  }
  return <ModelForm model={model} request={request} phone={phone} onClose={onClose} onOpenRun={onOpenRun} />;
}

function ModelForm({ model, request, phone, onClose, onOpenRun }: {
  model: CatalogModel;
  request: RunSheetRequest;
  phone: boolean;
  onClose: () => void;
  onOpenRun: (href: string) => void;
}) {
  const { meta, setMeta } = useKeyMeta();
  const keySaved = meta ? meta.set : null;
  const [values, setValues] = useState<FormValues>(() => (request.values ? valuesFrom(model.fields, request.values) : initialValues(model.fields)));
  const [advOpen, setAdvOpen] = useState(false);
  const [uploading, setUploading] = useState<Record<string, number>>({});
  const bump = (k: string, d: number) => setUploading((p) => ({ ...p, [k]: Math.max(0, (p[k] ?? 0) + d) }));
  const set = (name: string, v: FieldValue) => setValues((p) => ({ ...p, [name]: v }));

  const onFiles = (f: FieldSpec, files: File[]) => {
    const many = controlOf(f) === "uploads";
    const cur = values[f.name];
    const room = many ? (f.maxItems === undefined ? files.length : Math.max(0, f.maxItems - (Array.isArray(cur) ? cur.length : 0) - (uploading[f.name] ?? 0))) : 1;
    for (const file of files.slice(0, room)) {
      bump(f.name, 1);
      uploadFile(file)
        .then((url) => setValues((p) => ({ ...p, [f.name]: many ? [...(Array.isArray(p[f.name]) ? (p[f.name] as string[]) : []), url] : url })))
        .catch((e: unknown) => toast({ title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }))
        .finally(() => bump(f.name, -1));
    }
  };

  const { inputs, bad } = useMemo(() => inputsOf(model.fields, values), [model, values]);
  const missing = useMemo(() => missingOf(model.fields, values), [model, values]);
  const busy = Object.values(uploading).some((n) => n > 0);
  const reasons = blockedReasons({ picked: true, unsupported: !!model.unsupported, missing, uploading: busy, keySaved });

  // the price, 300 ms after the last change (the Models page's estimate route)
  const estBody = useMemo(() => JSON.stringify({ model: model.id, inputs: estimateInputs(inputs) }), [model, inputs]);
  const [est, setEst] = useState<{ body: string; answer: ModelEstimateAnswer } | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: estBody, signal: ctl.signal })
        .then((r) => r.json() as Promise<ModelEstimateAnswer>)
        .then((answer) => setEst({ body: estBody, answer }))
        .catch(() => {});
    }, ESTIMATE_WAIT_MS);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [estBody]);
  const estimate = est && est.body === estBody ? (est.answer.estimate ?? null) : null;
  const cost = costView(model, estimate, values);

  const explain = useCallback(
    (why: string) => {
      if (why === WORDS.noKey) return openAtlasKeyDialog();
      if (why.startsWith("Fill in")) {
        const f = visibleFields(model.fields).find((x) => x.required && missing.includes(x.label));
        if (f?.advanced) setAdvOpen(true);
        const el = f ? document.querySelector<HTMLElement>(`.rsh-sheet [data-field="${CSS.escape(f.name)}"], .rsh-phone [data-field="${CSS.escape(f.name)}"]`) : null;
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        el?.querySelector<HTMLElement>("textarea, input:not([type=file]), select, button")?.focus({ preventScroll: true });
      }
    },
    [model, missing],
  );

  const runRef = useRef<() => void>(() => {});
  const run = useCallback(() => {
    if (reasons.length) return explain(reasons[0]);
    const id = crypto.randomUUID();
    // the sheet closes at once; the row lands in the feed / the Models page as it is written
    runSheet.started(id);
    toast({ kind: "ok", title: startedToast(id, 1), action: { label: "Open", run: () => onOpenRun(`/models?run=${id}`) } });
    void fetch("/api/models/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: model.id, inputs, id }) })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as (RunAnswer & { error?: string }) | null;
        if (res.ok && body?.generationId) return;
        if (res.status === 428) {
          setMeta({ set: false, last4: null });
          openAtlasKeyDialog();
        }
        toast({ title: `${startedToast(id, 1).replace(" started", "")} not sent`, detail: body?.error ?? `HTTP ${res.status}` });
      })
      .catch((e: unknown) => toast({ title: "Not sent", detail: e instanceof Error ? e.message : String(e) }));
  }, [reasons, explain, model, inputs, onOpenRun, setMeta]);
  useEffect(() => {
    runRef.current = run;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        runRef.current();
      } else if (e.key === "Escape" && !document.querySelector(".rs-modal-ov")) {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT")) t.blur();
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const form = (
    <>
      {model.unsupported && <div className="md-note">{WORDS.unsupported}: {model.unsupported}</div>}
      <SchemaForm
        model={model}
        values={values}
        onChange={(f, v) => set(f.name, v)}
        onFiles={onFiles}
        uploading={uploading}
        bad={bad}
        advOpen={advOpen}
        onAdvToggle={() => setAdvOpen((o) => !o)}
      />
    </>
  );
  const runText = "Run";
  return (
    <RunFrame
      phone={phone}
      name={model.name}
      chips={[model.name]}
      form={form}
      column={<RunColumn reasons={reasons} big={cost.big} note={cost.note} app={null} runText={runText} showSave={false} onReason={explain} onSave={() => {}} onRun={run} />}
      phoneBar={<PhoneBar reasons={reasons} big={cost.big} line={cost.note || WORDS.onKey} runText={runText} onReason={explain} onRun={run} />}
      onClose={onClose}
    />
  );
}
