"use client";

// The Playground's one-model page /playground/<id> (slice U4, 2026-10-12 — Hairline README §5 "Playground — one model",
// Playground.dc.html `start="model"`; shot 29. Phone: the phone package CHANGES §5 "One model", P-Model.dc.html; shot 36).
// Run one model directly: the inputs on the left, the output on the right (not too big), the runs at the bottom, a
// breadcrumb and a version switch — "about the inputs and how fast you can change them" (the Hairline CLAUDE.md).
// Desktop: the breadcrumb bar (44 px glass: "Models › {developer} › {name} › {id}" — the id copies on click, "Copied"
// 1.4 s; right: "Versions" + a segmented switch of the model's versions, each a link), the inputs panel (520 px —
// InputsPanel; the footer Reset · "≈ $0.76 a run" · Run "⌘↵"; ⌘/Ctrl + Enter runs), the Output card (header "Output",
// the status, the try's id in mono, Copy id / Download; the stage centred — a clip 9:16 at 440, a picture 3:4 at 400, a
// sound as a waveform player; while it works the blurred preview and "Generating" — counts only, no %; the footer's
// cost note from the real numbers and the Next chips), the Runs strip (176 px: "Runs", "N with this version", "All in
// History"; 120 px tries at the output's shape, the selected one ringed).
// Phone: the pushed strip (back to Models · the name · Reset), the version sub-bar (44 px), one column (the id row with
// the price, the inputs, Settings, Output, the cost note + "Upscale it", Runs), the bottom bar ("Use in a workflow" ·
// "Run · ≈ $0.76"); the tab bar hidden.
// Data: the entry and its versions come from the server page; the inputs (GET /api/models/info), the estimate (POST
// /api/models/estimate, 300 ms after the last change — free), the runs (useModelRuns: the account's model runs, live)
// plus the account's own finished outputs made with this model (a Wan bar clip is a try of Wan 3.0 Prime's
// reference-to-video), the key's balance (the cost note). Run = PV1 (2026-10-30 — Daniel: "everything needs to be
// reproducible with workflows"): a ONE-STEP WORKFLOW run — POST /api/workflows/run-definition with the model's one-step
// definition (src/lib/workflows/oneStep.ts modelDefinition, the advanced fields too: the form's), the form's inputs, the
// card's id as the RUN's id and the stamp { model, provider: "atlas" }; the row the model step makes lands on the card
// (jobs.ts adoptRunRows — params.workflow.runId), History shows one run named after the model with its clip folded, and
// the try's "Open in History" opens it. A refusal → a toast with the server's words; 428 → the missing provider's key
// dialog (openProviderKeyDialog).
// The form's values are kept per version for the session (switching versions or going back to the catalogue keeps
// them). /playground/<id>?run=<id> (History's Reuse) fills the form from that run and selects it — a generation's id
// (its params.run.inputs), else (PV1) a Playground workflow run's (GET /api/workflows/runs/<id> — its inputs).
// ST1 (2026-10-17): the M1 "Do manually" layer moved to the Studio (src/components/studio/); the Playground is the raw
// catalogue again — /playground/<model>?clip=&character= redirects to /studio?mode=video&reel=&for= (next.config.ts).
// AR4 (2026-10-24): the header carries the twin's "for" line after the name (what this version is for — the server page
// reads it) and the ★ (useFavourites — "not available yet" until the favourites table exists); the phone: the ★ in the
// pushed strip beside Reset, the "for" line under the id row.

import Link from "next/link";
import { volumeRef } from "@/lib/ui/volume";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import VideoStill from "@/components/ui/VideoStill";
import Segmented from "@/components/shell/Segmented";
import { useHideTabBar, usePushedStrip } from "@/components/shell/phoneSlots";
import { openAtlasKeyDialog, openProviderKeyDialog, useKeyMeta } from "@/components/shell/KeyMeta";
import { WorkflowsApiError, getRun, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { providerOf } from "@/lib/providers";
import { toast } from "@/components/ui/feedback";
import { cachedFetch } from "@/lib/clientCache";
import { downloadUrl } from "@/lib/download";
import { uploadFile } from "@/lib/uploadClient";
import { useIsPhone } from "@/lib/useIsPhone";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { Job } from "@/lib/jobs";
import { readRunParams, type CatalogEntry, type CatalogModel, type ModelEstimate, type ModelInfoAnswer, type RunParams } from "@/lib/models/types";
import {
  WORDS,
  blockedReasons,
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
import { CAT_COPY, capabilityOf, developerOf, displayIdOf, modelHref, modelNameOf, priceLine, priceOf, versionLabelOf } from "@/components/playground/catalogView";
import { PROVIDERS } from "@/lib/providers";
import {
  HISTORY_HREF,
  I2V_TARGET,
  PG_COPY,
  UPSCALE_TARGET,
  costNote,
  estimateText,
  handOff,
  isRunId,
  nextChips,
  outKindOf,
  prefillMedia,
  resetValues,
  roomOf,
  runHistoryHref,
  statusOf,
  takeHandoff,
  tryOf,
  tryOfOutput,
  withAdded,
  withRemoved,
  workflowFromModelHref,
  type MediaGroup,
  type NextChip,
  type OutKind,
  type Try,
} from "@/components/playground/modelPageView";
import InputsPanel from "@/components/playground/InputsPanel";
import { fetchRun, useModelRuns } from "@/components/playground/useModelRuns";
import { useAccountOutputs, useKeyBalance } from "@/components/playground/usePlaygroundData";
import { useModelFavourites } from "@/components/playground/useFavourites";
import Star from "@/components/playground/Star";
import { actionLabel } from "@/components/shell/ActionBar";

const INFO_TTL = 10 * 60_000;
const ESTIMATE_WAIT_MS = 300;
const COPIED_MS = 1400;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body;
}
/** the Models page's cache key — one read shared with the Workflows editor's model nodes */
const readInfo = (id: string) => cachedFetch(`models:info:${id}`, () => getJson<ModelInfoAnswer>(`/api/models/info?model=${encodeURIComponent(id)}`), { ttlMs: INFO_TTL });

// the form's values per version, for the session (a version switch is a navigation; the values stay)
const memo = new Map<string, FormValues>();

/** the page's own card at the click — PV1: its id = the RUN's id (no row yet: no dbId; the model step's row takes its
 *  place — jobs.ts adoptRunRows): params.run as the row will carry it */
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
  return { id, seed: 0, prompt: typeof inputs.prompt === "string" ? inputs.prompt : "", width: 0, height: 0, status: "submitting", startedAt: Date.now(), mode: "model", model: model.id, params: { run }, kind: model.kind };
}

/** a file → the run's input: a picture or a video is uploaded to our storage; anything else rides as a data: URI
 *  (≤ 3 MB — the run core stores it on our storage). Refuses a file the slot does not take. */
const DATA_MAX_BYTES = 3 * 1024 * 1024;
async function fileToInput(file: File, kind: MediaGroup["kind"]): Promise<string> {
  const fam = file.type.split("/")[0];
  if (kind !== "any" && fam !== kind) throw new Error(`this slot takes ${kind === "image" ? "an image" : kind === "video" ? "a video" : "a sound"}`);
  if (fam === "image" || fam === "video") return uploadFile(file);
  if (file.size > DATA_MAX_BYTES) throw new Error("a sound or another file over 3 MB can’t be sent from this page yet");
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("the file could not be read")));
    r.onerror = () => reject(new Error("the file could not be read"));
    r.readAsDataURL(file);
  });
}

function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function useCopied(): [string | null, (key: string, text: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copy = useCallback((key: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(key);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setCopied(null), COPIED_MS);
  }, []);
  return [copied, copy];
}

function Chevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="sep" aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
const ICON = {
  copy: "M9 9h10v11H9z M5 15V4h10",
  download: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
};
function Ic({ d, size }: { d: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
function Play({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M7 4.5v15l12-7.5z" />
    </svg>
  );
}

const WAVE_BIG = Array.from({ length: 60 }, (_, i) => `${Math.round(12 + 86 * Math.abs(Math.sin(i * 0.5) * Math.cos(i * 0.17 + 1)))}%`);
const WAVE_SMALL = Array.from({ length: 20 }, (_, i) => `${Math.round(18 + 70 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.31)))}%`);
const fmtClock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

/** the sound on the stage: play / pause, the waveform, "0:00 / 0:08" (README §5 "audio as a waveform player") */
function AudioStage({ url }: { url: string }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);
  const [t, setT] = useState({ at: 0, len: 0 });
  useEffect(() => () => ref.current?.pause(), []);
  const toggle = () => {
    if (!ref.current) {
      const a = new Audio(url);
      a.ontimeupdate = () => setT({ at: a.currentTime, len: Number.isFinite(a.duration) ? a.duration : 0 });
      a.onloadedmetadata = () => setT((x) => ({ ...x, len: Number.isFinite(a.duration) ? a.duration : 0 }));
      a.onended = () => setOn(false);
      ref.current = a;
    }
    if (on) ref.current.pause();
    else void ref.current.play().catch(() => setOn(false));
    setOn(!on);
  };
  return (
    <div className="pg-audio">
      <button type="button" className="pl" aria-label={on ? "Pause" : "Play"} onClick={toggle}>
        {on ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
          </svg>
        ) : (
          <Play size={12} />
        )}
      </button>
      <div className="wave" aria-hidden>
        {WAVE_BIG.map((h, i) => (
          <span key={i} style={{ height: h }} />
        ))}
      </div>
      <span className="tm">{`${fmtClock(t.at)} / ${fmtClock(t.len)}`}</span>
    </div>
  );
}

/** the stage's media (README §5 "Stage"): the still at rest (a click plays the clip), the blurred preview + "Generating"
 *  while it works, grey + "Failed" when it failed */
function Stage({ t, phone, err }: { t: Try; phone: boolean; err: string | null }) {
  const [playing, setPlaying] = useState(false);
  if (t.kind === "audio" && t.state === "done" && t.url) return <AudioStage url={t.url} />;
  const h = phone ? 400 : t.kind === "image" ? 400 : 440;
  const style = { height: h, aspectRatio: t.ar.toFixed(4) };
  return (
    <div className={`pg-media-stage ${t.state}`} style={style} data-try={t.id}>
      {t.state === "done" && t.url && t.kind === "video" ? (
        playing ? (
          // VT2: the app's one volume (src/lib/ui/volume.ts), followed while mounted
          <video ref={volumeRef} className="pg-stm" src={t.url} controls autoPlay playsInline />
        ) : (
          <button type="button" className="pg-stplay" aria-label={`Play ${t.id}`} onClick={() => setPlaying(true)}>
            <VideoStill src={t.url} hoverPlay={false} className="pg-stm" />
          </button>
        )
      ) : t.state === "done" && t.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pg-stm" src={t.url} alt={t.id} draggable={false} />
      ) : t.preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pg-stm blur" src={thumbUrl(t.preview, 400)} alt="" draggable={false} onError={thumbFallback} />
      ) : null}
      {t.state === "running" && <span className="pg-stword">{PG_COPY.generating}</span>}
      {t.state === "failed" && (
        <span className="pg-stfail">
          <b>{PG_COPY.failed}</b>
          {err && <span title={err}>{err}</span>}
        </span>
      )}
    </div>
  );
}

function TryTile({ t, on, onPick }: { t: Try; on: boolean; onPick: () => void }) {
  return (
    <button type="button" className={`pg-try ${t.state}${on ? " on" : ""}`} style={{ aspectRatio: t.ar.toFixed(4) }} aria-label={PG_COPY.open(t.id)} aria-pressed={on} onClick={onPick} data-try={t.id}>
      {t.kind === "audio" ? (
        <span className="pg-twave" aria-hidden>
          {WAVE_SMALL.map((h, i) => (
            <span key={i} style={{ height: h }} />
          ))}
        </span>
      ) : t.state === "done" && t.url && t.kind === "video" ? (
        <VideoStill src={t.url} hoverPlay={false} thumbWidth={200} className="pg-tm" />
      ) : t.state === "done" && t.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pg-tm" src={thumbUrl(t.url, 200)} alt="" loading="lazy" draggable={false} onError={thumbFallback} />
      ) : t.preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pg-tm" src={thumbUrl(t.preview, 200)} alt="" draggable={false} onError={thumbFallback} />
      ) : null}
    </button>
  );
}

export default function ModelPage({ entry, versions, forLine = null }: { entry: CatalogEntry; versions: CatalogEntry[]; forLine?: string | null }) {
  const phone = useIsPhone();
  const fav = useModelFavourites();
  const starred = fav.isFav(entry.id);
  const router = useRouter();
  const now = useNow();
  const { meta, setMeta } = useKeyMeta();
  const keySaved = meta ? meta.set : null;
  const balance = useKeyBalance();
  const runsApi = useModelRuns();
  const [copied, copy] = useCopied();

  const shownId = displayIdOf(entry);
  const name = modelNameOf(entry, versions.length > 1);
  const kind: OutKind = outKindOf(entry.kind);
  const price = priceOf(entry);

  // ── the model's inputs ──
  const [info, setInfo] = useState<{ id: string; model: CatalogModel | null; error: string | null } | null>(null);
  const [infoTry, setInfoTry] = useState(0);
  useEffect(() => {
    let on = true;
    readInfo(entry.id)
      .then((a) => on && setInfo({ id: entry.id, model: a.model, error: null }))
      .catch((e: unknown) => on && setInfo({ id: entry.id, model: null, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      on = false;
    };
  }, [entry.id, infoTry]);
  const model = info && info.id === entry.id ? info.model : null;
  const infoError = info && info.id === entry.id ? info.error : null;

  // ── the form (per version, kept for the session) ──
  const [valuesBy, setValuesBy] = useState<Record<string, FormValues>>({});
  const initial = useMemo(() => (model ? initialValues(model.fields) : {}), [model]);
  const values = useMemo<FormValues>(() => (model ? (valuesBy[model.id] ?? memo.get(model.id) ?? initial) : {}), [model, valuesBy, initial]);
  const setValues = useCallback((m: CatalogModel, next: (cur: FormValues) => FormValues) => {
    setValuesBy((p) => {
      const cur = p[m.id] ?? memo.get(m.id) ?? initialValues(m.fields);
      const v = next(cur);
      memo.set(m.id, v);
      return { ...p, [m.id]: v };
    });
  }, []);
  const setField = useCallback((name: string, v: FieldValue) => model && setValues(model, (cur) => ({ ...cur, [name]: v })), [model, setValues]);
  // a hand-off (a model's Run from elsewhere, a Next chip) fills the form once the inputs are read
  useEffect(() => {
    if (!model) return;
    const h = takeHandoff(model.id);
    if (!h) return;
    queueMicrotask(() =>
      setValues(model, (cur) => {
        const base = h.values ? valuesFrom(model.fields, h.values) : cur;
        return h.media ? { ...base, ...valuesFrom(model.fields, prefillMedia(model, h.media)) } : base;
      }),
    );
  }, [model, setValues]);

  // uploads in flight per media group
  const [uploading, setUploading] = useState<Record<string, number>>({});
  const bump = (key: string, d: number) => setUploading((p) => ({ ...p, [key]: Math.max(0, (p[key] ?? 0) + d) }));
  const onFiles = (g: MediaGroup, files: File[]) => {
    const m = model;
    if (!m) return;
    const take = files.slice(0, Math.max(0, roomOf(g, values[g.field.name]) - (uploading[g.key] ?? 0)));
    if (!take.length) return;
    for (const file of take) {
      bump(g.key, 1);
      fileToInput(file, g.kind)
        .then((url) => setValues(m, (cur) => ({ ...cur, [g.field.name]: withAdded(g, cur[g.field.name], [url]) })))
        .catch((e: unknown) => toast({ title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }))
        .finally(() => bump(g.key, -1));
    }
  };
  const onUrl = (g: MediaGroup, url: string) => model && setValues(model, (cur) => ({ ...cur, [g.field.name]: withAdded(g, cur[g.field.name], [url]) }));
  const onRemove = (g: MediaGroup, index: number) => model && setValues(model, (cur) => ({ ...cur, [g.field.name]: withRemoved(g, cur[g.field.name], index) }));
  const busy = Object.values(uploading).some((n) => n > 0);

  const { inputs } = useMemo(() => (model ? inputsOf(model.fields, values) : { inputs: {} as Record<string, unknown> }), [model, values]);
  const missing = useMemo(() => (model ? missingOf(model.fields, values) : []), [model, values]);
  const reasons = blockedReasons({ picked: true, unsupported: !!model?.unsupported, missing, uploading: busy, keySaved });

  // ── the estimate: 300 ms after the last change (free) ──
  const estBody = useMemo(() => (model ? JSON.stringify({ model: model.id, inputs: estimateInputs(inputs) }) : null), [model, inputs]);
  const [est, setEst] = useState<{ body: string; answer: ModelEstimateAnswer } | null>(null);
  useEffect(() => {
    if (!estBody) return;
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
  // the last answer stands while the next one is read (the number never blinks)
  const estimate = est && model && est.body.includes(`"model":${JSON.stringify(model.id)}`) ? (est.answer.estimate ?? null) : null;
  const estText = estimateText(model, estimate, values);
  const note = costNote(model, estimate, values, balance);

  // ── the tries: this version's runs + the account's own outputs made with it ──
  const outputs = useAccountOutputs(useCallback((id: string) => id === entry.id, [entry.id]));
  const tries = useMemo(() => {
    const runs = runsApi.runs.filter((j) => readRunParams(j.params)?.model === entry.id).map((j) => tryOf(j, kind));
    const held = new Set(runs.map((t) => t.dbId));
    const more = (outputs.get(entry.id) ?? []).filter((o) => !held.has(o.id)).map(tryOfOutput);
    return [...runs, ...more].sort((a, b) => b.startedAt - a.startedAt);
  }, [runsApi.runs, outputs, entry.id, kind]);
  const [sel, setSel] = useState<string | null>(null);
  // PV1: a selection made on the card (the run's id) follows it onto the row that takes its place
  const cur = tries.find((t) => t.key === sel || (t.dbId && t.dbId === sel) || (t.runId && t.runId === sel)) ?? tries[0] ?? null;
  const curJob = cur ? runsApi.runs.find((j) => j.id === cur.key) : undefined;

  // ── Run ──
  const explain = useCallback(
    (why: string) => {
      if (why === WORDS.noKey) return openAtlasKeyDialog();
      toast({ title: why });
      if (why.startsWith("Fill in") && model) {
        const f = visibleFields(model.fields).find((x) => x.required && missing.includes(x.label));
        const el = f ? document.querySelector<HTMLElement>(`.pg-model [data-field="${CSS.escape(f.name)}"], .pg-model [data-group^="${CSS.escape(f.name)}"]`) : null;
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        el?.querySelector<HTMLElement>("textarea, input, button")?.focus({ preventScroll: true });
      }
    },
    [model, missing],
  );
  const runsRef = useRef(runsApi);
  useEffect(() => {
    runsRef.current = runsApi;
  });
  const run = useCallback(async () => {
    if (reasons.length) return explain(reasons[0]);
    if (!model) return;
    const api = runsRef.current;
    // PV1: the card's id is the one-step workflow run's id (the row the model step makes carries it)
    const id = crypto.randomUUID();
    const zero: ModelEstimate = { usd: 0, row: "", unit: "", units: 1, estimated: true, text: "" };
    api.addLocal(localCard(id, model, inputs, estimate ?? zero));
    setSel(id);
    try {
      const out = (await runDefinition({ definition: modelDefinition(model, { advanced: true }), inputs, id, stamp: { model: model.id, provider: entry.provider } })) as RunStartAnswer;
      if (out.status === "failed" || out.status === "cancelled") {
        const step = (out.steps as { error?: string | null }[]).find((s) => typeof s.error === "string" && s.error);
        api.patch(id, { status: "error", error: step?.error ?? "The run failed." }, (j) => j.status === "submitting");
        return;
      }
      api.patch(id, { status: "generating" }, (j) => j.status === "submitting");
    } catch (e) {
      api.drop(id);
      if (e instanceof WorkflowsApiError && e.status === 428) {
        // the missing provider's key (PK1's `missing`, registry order) — its dialog
        const p = providerOf(e.missing?.[0]) ?? "atlas";
        if (p === "atlas") setMeta({ set: false, last4: null });
        openProviderKeyDialog(p);
        return;
      }
      toast({ title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    }
  }, [reasons, explain, model, inputs, estimate, setMeta, entry.provider]);
  // ⌘ / Ctrl + Enter runs (README §5 footer) — not while a dialog is up
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!((e.metaKey || e.ctrlKey) && e.key === "Enter")) return;
      if (document.querySelector(".rs-modal-ov")) return;
      e.preventDefault();
      void runRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── ?run=<id>: History's Reuse — that run's inputs in the form, the run selected; the param goes at once. A generation's
  //    id (its params.run), else (PV1) a Playground workflow run's (its view's inputs — the one-step definition's inputs
  //    are the model's own fields) ──
  const modelRef = useRef(model);
  useEffect(() => {
    modelRef.current = model;
  });
  const pendingRun = useRef<Job | null>(null);
  const pendingInputs = useRef<Record<string, unknown> | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("run");
    if (!isRunId(id)) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("run");
    window.history.replaceState(window.history.state, "", `${u.pathname}${u.search}${u.hash}`);
    const held = runsRef.current.runs.find((j) => j.dbId === id || j.id === id);
    void (held ? Promise.resolve(held) : fetchRun(id).catch(() => null)).then(async (j) => {
      const r = j ? readRunParams(j.params) : null;
      if (!j || !r) {
        // PV1: a workflow run (the Playground's one-step run) — its inputs; the try is the row it made, when held
        const view = await getRun(id).catch(() => null);
        if (!view) return;
        setSel(id);
        pendingInputs.current = view.inputs ?? {};
        const m = modelRef.current;
        if (m) {
          pendingInputs.current = null;
          setValues(m, () => valuesFrom(m.fields, view.inputs ?? {}));
        }
        return;
      }
      if (!held) runsRef.current.addLocal(j);
      setSel(j.id);
      pendingRun.current = j;
      const m = modelRef.current;
      if (m && m.id === r.model) {
        pendingRun.current = null;
        setValues(m, () => valuesFrom(m.fields, r.inputs));
      }
    });
  }, [setValues]);
  useEffect(() => {
    const given = pendingInputs.current;
    if (model && given) {
      pendingInputs.current = null;
      queueMicrotask(() => setValues(model, () => valuesFrom(model.fields, given)));
      return;
    }
    const j = pendingRun.current;
    const r = j ? readRunParams(j.params) : null;
    if (!model || !r || r.model !== model.id) return;
    pendingRun.current = null;
    queueMicrotask(() => setValues(model, () => valuesFrom(model.fields, r.inputs)));
  }, [model, setValues]);

  const reset = useCallback(() => {
    if (model) setValues(model, (cur) => resetValues(model, cur, initialValues(model.fields)));
  }, [model, setValues]);
  const resetRef = useRef(reset);
  useEffect(() => {
    resetRef.current = reset;
  });

  // ── Next ──
  const doNext = (c: NextChip) => {
    if (c.kind === "workflow") return router.push(workflowFromModelHref(entry.id));
    const media = cur?.state === "done" && cur.url ? cur.url : undefined;
    const target = c.kind === "upscale" ? UPSCALE_TARGET : I2V_TARGET;
    handOff(target, { media });
    router.push(`/playground/${target}`);
  };
  const chips = nextChips(kind, phone);

  // ── the phone frame: the pushed strip (back · name · Reset), no tab bar ──
  const toggleStar = fav.toggle;
  const pushed = useMemo(
    () => ({
      title: name,
      back: "/playground",
      actions: (
        <>
          <Star on={starred} onStar={() => toggleStar(entry.id)} size={18} className="pg-pstar" />
          <button type="button" className="pg-preset" onClick={() => resetRef.current()}>
            {PG_COPY.reset}
          </button>
        </>
      ),
    }),
    [name, starred, toggleStar, entry.id],
  );
  usePushedStrip(phone ? pushed : null);
  useHideTabBar(phone);

  const status = statusOf(cur, now);
  const curErr = curJob?.status === "error" ? (curJob.error ?? null) : null;
  const runHint = reasons.length ? reasons.join(" · ") : undefined;

  const output = (
    <>
      {cur ? (
        <Stage key={cur.key} t={cur} phone={phone} err={curErr} />
      ) : (
        <div className="pg-empty-out">
          <b>{PG_COPY.nothingYet}</b>
          <span>{PG_COPY.fillIn}</span>
        </div>
      )}
    </>
  );
  const copyLabel = cur && copied === `try:${cur.id}` ? PG_COPY.copied : PG_COPY.copyId;
  const idLabel = copied === "model" ? PG_COPY.copied : shownId;
  const panel = model ? (
    <InputsPanel
      model={model}
      values={values}
      phone={phone}
      uploading={uploading}
      onValue={setField}
      onFiles={onFiles}
      onUrl={onUrl}
      onRemove={onRemove}
      onBadUrl={() => toast({ title: "Not added", detail: "only a link from your own storage can go in" })}
    />
  ) : infoError ? (
    <div className="pg-note">
      {infoError}{" "}
      <button type="button" className="pg-link" onClick={() => setInfoTry((n) => n + 1)}>
        Try again
      </button>
    </div>
  ) : null;
  const tryStrip = (
    <div className="pg-strip" data-flush>
      {tries.map((t) => (
        <TryTile key={t.key} t={t} on={t === cur} onPick={() => setSel(t.key)} />
      ))}
    </div>
  );

  if (phone) {
    return (
      <div className="pg-model phone">
        {versions.length > 1 && (
          <div className="pg-vbar">
            <span className="pg-glass2" aria-hidden />
            <Segmented
              label={PG_COPY.versions}
              value={entry.id}
              onChange={(id) => {
                const v = versions.find((x) => x.id === id);
                if (v && v.id !== entry.id) router.push(modelHref(v));
              }}
              items={versions.map((v) => ({ key: v.id, label: versionLabelOf(v.id) }))}
            />
          </div>
        )}
        <button type="button" className="pg-idrow" aria-label={PG_COPY.copyModelId} onClick={() => copy("model", shownId)}>
          <span className="id">{idLabel}</span>
          <span className="pr">{priceLine(price)}</span>
          <span className="pg-cprov" data-provider={entry.provider} title={CAT_COPY.providerTitle(PROVIDERS[entry.provider].name)}>
            {PROVIDERS[entry.provider].badge}
          </span>
        </button>
        {forLine && <div className="pg-pfor">{forLine}</div>}
        {model?.unsupported && <div className="pg-note">{WORDS.unsupported}: {model.unsupported}</div>}
        {panel}
        <div className="pg-ohead">
          <b>{PG_COPY.output}</b>
          <span className="st">{status}</span>
          <span className="sp" />
          {cur && <span className="id">{cur.id}</span>}
        </div>
        <div className="pg-ostage">{output}</div>
        {cur && (
          <div className="pg-obtns">
            <button type="button" onClick={() => copy(`try:${cur.id}`, cur.id)}>
              <Ic d={ICON.copy} size={15} />
              {copyLabel}
            </button>
            <button type="button" disabled={!cur.url} onClick={() => cur.url && void downloadUrl(cur.url)}>
              <Ic d={ICON.download} size={15} />
              {PG_COPY.download}
            </button>
            {cur.runId && (
              <Link href={runHistoryHref(cur.runId)} className="pg-ohist">
                {PG_COPY.openInHistory}
              </Link>
            )}
          </div>
        )}
        <div className="pg-pnote">
          <span className="note">{note}</span>
          {chips.length > 0 && (
            <div className="nx">
              <span>{PG_COPY.next}</span>
              {chips.map((c) => (
                <button key={c.label} type="button" onClick={() => doNext(c)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="pg-rhead">
          <b>{PG_COPY.runs}</b>
          <span className="m">{PG_COPY.runsMeta(tries.length)}</span>
          <Link href={HISTORY_HREF}>{PG_COPY.allInHistory}</Link>
        </div>
        {tryStrip}
        <div className="pg-pbar" role="toolbar" aria-label="Actions">
          <span className="hl-glass up" aria-hidden />
          <button type="button" className="sec" onClick={() => doNext({ label: PG_COPY.useInWorkflow, kind: "workflow" })}>
            {PG_COPY.useInWorkflow}
          </button>
          <button type="button" className="pri" aria-disabled={reasons.length > 0} title={runHint} onClick={() => void run()}>
            <Play size={12} />
            {actionLabel(PG_COPY.run, null, estimate && estimate.usd > 0 ? estimate.usd : null)}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pg-model">
      <div className="pg-crumb">
        <span className="pg-glass" aria-hidden />
        <Link href="/playground" className="c">
          {PG_COPY.crumbModels}
        </Link>
        <Chevron />
        <Link href="/playground" className="c">
          {developerOf(entry)}
        </Link>
        <Chevron />
        <b className="nm">{name}</b>
        {forLine && (
          <span className="for" title={forLine}>
            {forLine}
          </span>
        )}
        <Star on={starred} onStar={() => fav.toggle(entry.id)} size={14} className="pg-cstar" />
        <Chevron />
        <button type="button" className="id" title={PG_COPY.copyModelId} aria-label={PG_COPY.copyModelId} onClick={() => copy("model", shownId)}>
          {idLabel}
        </button>
        {/* PV1: who serves it — the crumb's quiet chip */}
        <span className="pg-cprov" data-provider={entry.provider} title={CAT_COPY.providerTitle(PROVIDERS[entry.provider].name)}>
          {PROVIDERS[entry.provider].name}
        </span>
        <span className="sp" />
        {versions.length > 1 && (
          <>
            <span className="vl">{PG_COPY.versions}</span>
            <nav className="pg-vseg" aria-label={PG_COPY.versions}>
              {versions.map((v) => {
                const on = v.id === entry.id;
                return (
                  <Link key={v.id} href={modelHref(v)} className={on ? "on" : undefined} aria-current={on ? "page" : undefined} title={capabilityOf(v).cap}>
                    {versionLabelOf(v.id)}
                  </Link>
                );
              })}
            </nav>
          </>
        )}
      </div>
      <aside className="pg-inputs">
        <span className="pg-glass side" aria-hidden />
        <div className="body">
          {model?.unsupported && <div className="pg-note">{WORDS.unsupported}: {model.unsupported}</div>}
          {panel}
        </div>
        <div className="foot">
          <button type="button" className="reset" onClick={reset} disabled={!model}>
            {PG_COPY.reset}
          </button>
          <span className="sp" />
          {estText && <span className="est">{estText}</span>}
          <button type="button" className="run" aria-disabled={reasons.length > 0} title={runHint} onClick={() => void run()}>
            <Play size={10} />
            {PG_COPY.run}
            <span className="k">{PG_COPY.runKeys}</span>
          </button>
        </div>
      </aside>
      <div className="pg-right">
        <section className="pg-out" aria-label={PG_COPY.output}>
          <div className="hd">
            <b>{PG_COPY.output}</b>
            <span className="st">{status}</span>
            {cur && <span className="id">{cur.id}</span>}
            <span className="sp" />
            {cur && (
              <>
                <button type="button" onClick={() => copy(`try:${cur.id}`, cur.id)}>
                  <Ic d={ICON.copy} size={12} />
                  {copyLabel}
                </button>
                <button type="button" disabled={!cur.url} onClick={() => cur.url && void downloadUrl(cur.url)}>
                  <Ic d={ICON.download} size={12} />
                  {PG_COPY.download}
                </button>
                {cur.runId && (
                  <Link href={runHistoryHref(cur.runId)} className="pg-ohist">
                    {PG_COPY.openInHistory}
                  </Link>
                )}
              </>
            )}
          </div>
          <div className="stage">{output}</div>
          <div className="ft">
            <span className="note">{note}</span>
            <span className="nx">{PG_COPY.next}</span>
            {chips.map((c) => (
              <button key={c.label} type="button" className="chip" onClick={() => doNext(c)}>
                {c.label}
              </button>
            ))}
          </div>
        </section>
        <section className="pg-runs" aria-label={PG_COPY.runs}>
          <span className="pg-glass up" aria-hidden />
          <div className="hd">
            <b>{PG_COPY.runs}</b>
            <span className="m">{PG_COPY.runsMeta(tries.length)}</span>
            <span className="sp" />
            <Link href={HISTORY_HREF}>{PG_COPY.allInHistory}</Link>
          </div>
          {tryStrip}
        </section>
      </div>
    </div>
  );
}
