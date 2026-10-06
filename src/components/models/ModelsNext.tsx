"use client";

// The Models page /models (2026-10-07, docs/MODELS.md §5 "As built — F"; the designer's handoff
// design/handoff-agentic-2026-10-06 — CHANGES.md "Models", chosen 1a, phone 1c; the look Models.dc.html). Daniel: "maybe
// a very simple playground … very agentic friendly" — every model the agent can run (src/lib/models), on the user's own
// key, the form made from the model's own inputs, the runs (the agent's and yours) under it. The provider is never named.
// Desktop (1a): the header ("Models" · "the models the agent can run · priced on your key" · the spend chip), then three
// regions that scroll on their own — the picker (300) · the form with the runs grid under it (flex) · the run column
// (196) — the document never scrolls. Phone (1c): one scrolling column — a model button (name · vendor · price) opens
// the picker as a bottom sheet; the form; the runs; the cost + Run pinned above the tab bar.
// Data: the lists (GET /api/models — the curated set, then ?all=1 behind it for the search and "Show all"), the model's
// inputs (GET /api/models/info) and every run (useModelRuns) through the client cache; the estimate (POST
// /api/models/estimate, 300 ms after the last change) prices the form as it is filled. Run = POST /api/models/run with
// the card's own id, so the Realtime row lands on the card "sending" at the click; a refusal → a toast with the
// server's words (the card goes); 428 → the key dialog. ⌘⏎ runs. A run's lightbox: Reuse fills the form from its inputs.
// History's Reuse on a run lands here as /models?run=<generationId>: the row is read (the runs held, else one select),
// its model picked and the form filled (the same Reuse), the param taken out of the address.
// The picked model is remembered on this device (localStorage "rs.models.pick" — never the URL: some ids carry the
// provider's name).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SpendChip from "@/components/costs/SpendChip";
import { ToastHost, toast } from "@/components/ui/feedback";
import { openAtlasKeyDialog, useKeyMeta } from "@/components/rail/AccountPopover";
import { cachedFetch, peek } from "@/lib/clientCache";
import { uploadFile } from "@/lib/uploadClient";
import { useIsPhone } from "@/lib/useIsPhone";
import type { Job } from "@/lib/jobs";
import {
  readRunParams,
  type CatalogEntry,
  type CatalogModel,
  type FieldSpec,
  type ModelEstimate,
  type ModelInfoAnswer,
  type ModelListAnswer,
  type RunAnswer,
  type RunParams,
} from "@/lib/models/types";
import ModelPicker from "@/components/models/ModelPicker";
import SchemaForm from "@/components/models/SchemaForm";
import ModelRun from "@/components/models/ModelRun";
import ModelRuns from "@/components/models/ModelRuns";
import ModelLightbox from "@/components/models/ModelLightbox";
import { fetchRun, useModelRuns } from "@/components/models/useModelRuns";
import {
  WORDS,
  blockedReasons,
  controlOf,
  estimateInputs,
  initialValues,
  inputsOf,
  lowestPrice,
  withoutRunParam,
  missingOf,
  readRunParam,
  valuesFrom,
  vendorName,
  visibleFields,
  type FieldValue,
  type FormValues,
  type ModelEstimateAnswer,
  type PickerKind,
} from "@/components/models/modelsView";

const PICK_KEY = "rs.models.pick";
const LIST_TTL = 10 * 60_000;
/** a sound or another non-picture file goes as a data: URI (the app's upload takes pictures and videos) — this much */
const DATA_MAX_BYTES = 3 * 1024 * 1024;
const ESTIMATE_WAIT_MS = 300;

type Info = { model: CatalogModel } | { error: string };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body;
}
const listKey = (all: boolean) => (all ? "models:list:all" : "models:list");
const readList = (all: boolean) => cachedFetch(listKey(all), () => getJson<ModelListAnswer>(`/api/models${all ? "?all=1" : ""}`), { ttlMs: LIST_TTL });
const infoKey = (id: string) => `models:info:${id}`;
const readInfo = (id: string) =>
  cachedFetch(infoKey(id), () => getJson<ModelInfoAnswer>(`/api/models/info?model=${encodeURIComponent(id)}`), { ttlMs: LIST_TTL });

/** a file → the run's input: a picture or a video is uploaded to our storage (its URL); anything else rides as a data:
 *  URI (≤ 3 MB — the run core stores it on our storage). Refuses a file the slot does not take. */
async function fileToInput(file: File, accept: FieldSpec["accept"]): Promise<string> {
  const fam = file.type.split("/")[0];
  if (accept && accept !== "any" && fam !== accept) {
    throw new Error(`this input takes ${accept === "image" ? "an image" : accept === "video" ? "a video" : "a sound"}`);
  }
  if (fam === "image" || fam === "video") return uploadFile(file);
  if (file.size > DATA_MAX_BYTES) throw new Error("a sound or another file over 3 MB can’t be sent from this page yet");
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("the file could not be read")));
    r.onerror = () => reject(new Error("the file could not be read"));
    r.readAsDataURL(file);
  });
}

/** the page's own card at the click (its id = the row's): params.run as the row will carry it */
function localCard(id: string, model: CatalogModel, inputs: Record<string, unknown>, estimate: ModelEstimate): Job {
  const run: RunParams = {
    model: model.id,
    name: model.name,
    kind: model.kind,
    task: model.task,
    endpoint: model.endpoint,
    resultPath: model.resultPath,
    inputs,
    estimate,
    note: null,
    characterId: null,
    vertical: model.curated?.vertical ?? [],
  };
  return {
    id,
    dbId: id,
    seed: 0,
    prompt: typeof inputs.prompt === "string" ? inputs.prompt : "",
    width: 0,
    height: 0,
    status: "submitting",
    startedAt: Date.now(),
    mode: "model",
    model: model.id,
    params: { run },
    kind: model.kind,
  };
}

function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export default function ModelsNext() {
  const phone = useIsPhone();
  const { meta, setMeta } = useKeyMeta();
  const keySaved = meta ? meta.set : null;
  const runsApi = useModelRuns();
  const now = useNow();

  // ── the lists ──
  const [curated, setCurated] = useState<CatalogEntry[] | null>(() => peek<ModelListAnswer>(listKey(false))?.models ?? null);
  const [all, setAll] = useState<CatalogEntry[] | null>(() => peek<ModelListAnswer>(listKey(true))?.models ?? null);
  useEffect(() => {
    let on = true;
    readList(false)
      .then((a) => on && setCurated(a.models))
      .catch((e: unknown) => {
        if (!on) return;
        setCurated((c) => c ?? []);
        toast({ title: "The models could not be read", detail: e instanceof Error ? e.message : String(e) });
      })
      .finally(() => {
        // the whole catalog behind it: the search, "Show all", the counts
        readList(true)
          .then((a) => on && setAll(a.models))
          .catch(() => {});
      });
    return () => {
      on = false;
    };
  }, []);

  // ── the picked model (remembered on this device) ──
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    let last: string | null = null;
    try {
      last = localStorage.getItem(PICK_KEY);
    } catch {}
    if (last) queueMicrotask(() => setPicked((p) => p ?? last));
  }, []);
  const [sheet, setSheet] = useState(false);
  const pick = useCallback((id: string) => {
    setPicked(id);
    setSheet(false);
    try {
      localStorage.setItem(PICK_KEY, id);
    } catch {}
  }, []);
  const entry = useMemo(
    () => (picked ? (curated?.find((e) => e.id === picked) ?? all?.find((e) => e.id === picked) ?? null) : null),
    [picked, curated, all],
  );

  // ── the picker's own state ──
  const [kind, setKind] = useState<PickerKind>("all");
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // ── the model's inputs ──
  const [infos, setInfos] = useState<Record<string, Info>>({});
  const [infoTry, setInfoTry] = useState(0);
  useEffect(() => {
    if (!picked) return;
    let on = true;
    readInfo(picked)
      .then((a) => on && setInfos((p) => ({ ...p, [picked]: { model: a.model } })))
      .catch((e: unknown) => on && setInfos((p) => ({ ...p, [picked]: { error: e instanceof Error ? e.message : String(e) } })));
    return () => {
      on = false;
    };
  }, [picked, infoTry]);
  const info = picked ? infos[picked] : undefined;
  const model = info && "model" in info ? info.model : null;
  const infoError = info && "error" in info ? info.error : null;

  // ── the form ──
  const [valuesBy, setValuesBy] = useState<Record<string, FormValues>>({});
  const [advOpen, setAdvOpen] = useState(false);
  const values = useMemo(() => (model ? (valuesBy[model.id] ?? initialValues(model.fields)) : {}), [model, valuesBy]);
  const setField = useCallback((m: CatalogModel, name: string, next: (cur: FieldValue) => FieldValue) => {
    setValuesBy((p) => {
      const cur = p[m.id] ?? initialValues(m.fields);
      return { ...p, [m.id]: { ...cur, [name]: next(cur[name] ?? null) } };
    });
  }, []);
  const fill = useCallback((m: CatalogModel, inputs: Record<string, unknown> | null) => {
    setValuesBy((p) => ({ ...p, [m.id]: valuesFrom(m.fields, inputs) }));
  }, []);
  // a Reuse picked before the model's inputs were read: filled once they are
  const pendingFill = useRef<{ model: string; inputs: Record<string, unknown> } | null>(null);
  useEffect(() => {
    const p = pendingFill.current;
    if (!p || !model || model.id !== p.model) return;
    pendingFill.current = null;
    queueMicrotask(() => fill(model, p.inputs));
  }, [model, fill]);

  // uploads in flight: "<model>\n<field>" → how many
  const [uploading, setUploading] = useState<Record<string, number>>({});
  const bump = (key: string, d: number) => setUploading((p) => ({ ...p, [key]: Math.max(0, (p[key] ?? 0) + d) }));
  const onFiles = (f: FieldSpec, files: File[]) => {
    const m = model;
    if (!m) return;
    const many = controlOf(f) === "uploads";
    const cur = values[f.name];
    const room = many ? (f.maxItems === undefined ? files.length : Math.max(0, f.maxItems - (Array.isArray(cur) ? cur.length : 0) - (uploading[`${m.id}\n${f.name}`] ?? 0))) : 1;
    const take = files.slice(0, room);
    if (!take.length) {
      toast({ title: "No room", detail: `${f.label} takes at most ${f.maxItems}` });
      return;
    }
    const key = `${m.id}\n${f.name}`;
    for (const file of take) {
      bump(key, 1);
      fileToInput(file, f.accept)
        .then((url) =>
          setField(m, f.name, (v) => (many ? [...(Array.isArray(v) ? v : []), url].slice(0, f.maxItems ?? Infinity) : url)),
        )
        .catch((e: unknown) => toast({ title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }))
        .finally(() => bump(key, -1));
    }
  };
  const fieldUploads = useMemo(() => {
    const out: Record<string, number> = {};
    if (!model) return out;
    for (const [k, n] of Object.entries(uploading)) if (n > 0 && k.startsWith(`${model.id}\n`)) out[k.slice(model.id.length + 1)] = n;
    return out;
  }, [model, uploading]);

  const { inputs, bad } = useMemo(() => (model ? inputsOf(model.fields, values) : { inputs: {}, bad: {} }), [model, values]);
  const missing = useMemo(() => (model ? missingOf(model.fields, values) : []), [model, values]);
  const reasons = blockedReasons({
    picked: !!picked,
    unsupported: !!model?.unsupported,
    missing,
    uploading: Object.keys(fieldUploads).length > 0,
    keySaved,
  });

  // ── the estimate: 300 ms after the last change ──
  const estBody = useMemo(() => (model ? JSON.stringify({ model: model.id, inputs: estimateInputs(inputs) }) : null), [model, inputs]);
  const [est, setEst] = useState<{ model: string; answer: ModelEstimateAnswer } | null>(null);
  useEffect(() => {
    if (!estBody) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      const id = (JSON.parse(estBody) as { model: string }).model;
      fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: estBody, signal: ctl.signal })
        .then((r) => r.json() as Promise<ModelEstimateAnswer>)
        .then((answer) => setEst({ model: id, answer }))
        .catch(() => {});
    }, ESTIMATE_WAIT_MS);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [estBody]);
  const estimate = est && model && est.model === model.id ? (est.answer.estimate ?? null) : null;

  // ── Run, and why not ──
  const explain = useCallback(
    (why: string) => {
      if (why === WORDS.pick) {
        if (phone) setSheet(true);
        else searchRef.current?.focus();
      } else if (why === WORDS.noKey) {
        openAtlasKeyDialog();
      } else if (why.startsWith("Fill in") && model) {
        const f = visibleFields(model.fields).find((x) => x.required && missing.includes(x.label));
        if (f?.advanced) setAdvOpen(true);
        const el = f ? document.querySelector<HTMLElement>(`[data-field="${CSS.escape(f.name)}"]`) : null;
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        el?.querySelector<HTMLElement>("textarea, input:not([type=file]), select, button")?.focus({ preventScroll: true });
      }
    },
    [phone, model, missing],
  );

  const runsRef = useRef(runsApi);
  useEffect(() => {
    runsRef.current = runsApi;
  });
  const run = useCallback(async () => {
    if (reasons.length) return explain(reasons[0]);
    if (!model) return;
    const api = runsRef.current;
    const id = crypto.randomUUID();
    const zero: ModelEstimate = { usd: 0, row: "", unit: "", units: 1, estimated: true, text: "" };
    api.addLocal(localCard(id, model, inputs, estimate ?? zero));
    try {
      const res = await fetch("/api/models/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: model.id, inputs, id }),
      });
      const body = (await res.json().catch(() => null)) as (RunAnswer & { error?: string; generationId?: string }) | null;
      if (res.ok && body?.generationId) {
        // the row is in and sent: the card moves on unless its row already brought more news
        api.patch(id, { status: "generating", jobRef: body.jobRef }, (j) => j.status === "submitting");
        return;
      }
      if (res.status === 428) {
        setMeta({ set: false, last4: null });
        openAtlasKeyDialog();
        api.drop(id);
        toast({ title: "No key saved", detail: "add one in Costs › Keys" });
        return;
      }
      // a row that went in and failed keeps its card (its row lands failed); a refusal before it takes it out
      if (body?.generationId) api.patch(id, { status: "error", error: body.error ?? `HTTP ${res.status}` }, (j) => j.status === "submitting");
      else api.drop(id);
      toast({ title: "Not sent", detail: body?.error ?? `HTTP ${res.status}` });
    } catch (e) {
      api.drop(id);
      toast({ title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    }
  }, [reasons, explain, model, inputs, estimate, setMeta]);

  // ── the runs of this model, and the lightbox ──
  const runs = useMemo(() => (picked ? runsApi.runs.filter((j) => readRunParams(j.params)?.model === picked) : []), [runsApi.runs, picked]);
  const [lbId, setLbId] = useState<string | null>(null);
  const reuse = useCallback(
    (j: Job) => {
      const r = readRunParams(j.params);
      if (!r) return;
      setLbId(null);
      const known = infos[r.model];
      if (known && "model" in known) fill(known.model, r.inputs);
      else pendingFill.current = { model: r.model, inputs: r.inputs };
      pick(r.model);
    },
    [infos, fill, pick],
  );

  // History's Reuse on a run: /models?run=<id> → that run's model and inputs; the param goes at once (a reload
  // keeps the form as the device remembers it, not the run again). No cancel flag: StrictMode's second pass finds the
  // param gone, so the first pass's read must land.
  const reuseRef = useRef(reuse);
  useEffect(() => {
    reuseRef.current = reuse;
  });
  useEffect(() => {
    const id = readRunParam(window.location.search);
    if (!id) return;
    window.history.replaceState(window.history.state, "", withoutRunParam(window.location.href));
    const held = runsRef.current.runs.find((j) => j.dbId === id || j.id === id);
    void (held ? Promise.resolve(held) : fetchRun(id).catch(() => null)).then((j) => {
      if (j && readRunParams(j.params)) {
        if (!held) runsRef.current.addLocal(j);
        reuseRef.current(j);
      } else toast({ title: "That run could not be found", detail: "it may have been archived — pick a model to start" });
    });
  }, []);

  // ⌘⏎ runs (not while the lightbox or the sheet is up)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!((e.metaKey || e.ctrlKey) && e.key === "Enter")) return;
      if (lbId || sheet || document.querySelector(".rs-modal-ov")) return;
      e.preventDefault();
      void run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run, lbId, sheet]);

  // ── the form column ──
  const name = model?.name ?? entry?.name ?? "";
  const vEntry = model ?? entry;
  const meta2 = vEntry
    ? [vendorName(vEntry.vendor) || null, vEntry.task || null, model ? `${visibleFields(model.fields).length} inputs` : null].filter(Boolean).join(" · ")
    : "";
  const form = !picked ? (
    <div className="md-empty">
      <b>{WORDS.pick}</b>
      <span>{WORDS.pickSub}</span>
    </div>
  ) : (
    <>
      <div className="md-fhead">
        <div className="t">
          {!phone && <b>{name}</b>}
          {meta2 && <span>{meta2}</span>}
        </div>
        {model && (
          <>
            <button
              type="button"
              className="md-try"
              disabled={!model.exampleInputs}
              title={model.exampleInputs ? "fill the form with the model’s own example" : "this model has no example"}
              onClick={() => fill(model, model.exampleInputs)}
            >
              {WORDS.tryExample}
            </button>
            <button type="button" className="md-reset" onClick={() => fill(model, null)}>
              {WORDS.reset}
            </button>
          </>
        )}
      </div>
      {infoError && (
        <div className="md-note">
          {infoError}{" "}
          <button type="button" className="st-link" onClick={() => setInfoTry((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {model?.unsupported && <div className="md-note">{WORDS.unsupported}: {model.unsupported}</div>}
      {model && (
        <SchemaForm
          model={model}
          values={values}
          onChange={(f, v) => setField(model, f.name, () => v)}
          onFiles={onFiles}
          uploading={fieldUploads}
          bad={bad}
          advOpen={advOpen}
          onAdvToggle={() => setAdvOpen((o) => !o)}
        />
      )}
      <ModelRuns runs={runs} now={now} onOpen={setLbId} />
    </>
  );

  const runCol = (
    <ModelRun model={model} picked={!!picked} estimate={estimate} values={values} reasons={reasons} onRun={() => void run()} onReason={explain} phone={phone} />
  );
  const picker = (
    <ModelPicker
      curated={curated ?? []}
      all={all}
      picked={picked}
      kind={kind}
      onKind={setKind}
      q={q}
      onQ={setQ}
      showAll={showAll}
      onShowAll={setShowAll}
      onPick={pick}
      sheet={phone}
      searchRef={searchRef}
    />
  );

  return (
    <>
      <div className="st-head">
        <span className="st-title">{WORDS.title}</span>
        <span className="st-sub">{WORDS.sub}</span>
        <span className="st-spacer" />
        <SpendChip />
      </div>
      {phone ? (
        <div className="md-phone">
          <button type="button" className="md-pbtn" onClick={() => setSheet(true)} aria-haspopup="dialog">
            <span className="t">
              <b>{entry?.name ?? model?.name ?? WORDS.pick}</b>
              {vEntry && (
                <span>
                  {vendorName(vEntry.vendor) || "Realstagram"} · <span className="num">{lowestPrice(vEntry)}</span>
                </span>
              )}
            </span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {form}
          {runCol}
          {sheet && (
            <>
              <div className="st-sheet-scrim" onClick={() => setSheet(false)} />
              <div className="st-sheet md-psheet" role="dialog" aria-label="Pick a model">
                {picker}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="md-body">
          {picker}
          <div className="md-main">{form}</div>
          {runCol}
        </div>
      )}
      <ModelLightbox runs={runs} openId={lbId} onOpen={setLbId} model={model} now={now} onReuse={reuse} />
      <ToastHost />
    </>
  );
}
