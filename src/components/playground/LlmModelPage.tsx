"use client";

// The Playground's LLM page /playground/llm/<id> (PV1, 2026-10-30 — Daniel: "do the same thing with OpenRouter … it needs
// to show if it's from OpenRouter or from Atlas … everything needs to be reproducible with workflows"; docs/MODELS.md
// "Providers (PV1)"). One chat model run directly, the model page's frame (ModelPage.tsx — the same classes, the same
// InputsPanel): the inputs on the left — the llm node's OWN ports for this model (llmPageView.llmPageFields over GET
// /api/workflows?nodes=1&model=<id>: pictures only when it reads them, a clip when it watches video, a sound when it hears
// audio, the response format when it answers to a JSON schema) —, the answer on the right (TextStage: the text as it
// came, pre-wrap; the parsed JSON in mono; Copy; the facts line "finish stop · 1210 → 14 tokens · $0.0042"; Open in
// History), the runs at the bottom (text tiles), the crumb "Models › Google › Gemini 3.8 Flash › google/gemini-3.8-flash ·
// OpenRouter" with the ★.
// Run = a ONE-STEP WORKFLOW run: POST /api/workflows/run-definition with llmDefinition(entry, fields), the form's inputs,
// the card's id as the run's id and the stamp { model, provider: "openrouter" } — History shows the run and its step's
// request / answer; usePlaygroundRuns reads this model's runs back. 428 → the OpenRouter key dialog. "Use in a workflow"
// opens the same one-step definition in the editor (/workflows/new?llm=<id>). ⌘ / Ctrl + Enter runs.
// /playground/llm/<id>?run=<run id> (History's Reuse) fills the form from that run and selects it.
// This component imports only pure view modules (never src/lib/workflows/nodes/llm.ts — ffmpeg / sharp).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openProviderKeyDialog, useKeyMeta } from "@/components/shell/KeyMeta";
import { useHideTabBar, usePushedStrip } from "@/components/shell/phoneSlots";
import { actionLabel } from "@/components/shell/ActionBar";
import { toast } from "@/components/ui/feedback";
import { uploadFile } from "@/lib/uploadClient";
import { useIsPhone } from "@/lib/useIsPhone";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { providerOf, PROVIDERS } from "@/lib/providers";
import { WorkflowsApiError, getNodeShapes, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { llmDefinition } from "@/lib/workflows/oneStep";
import type { FieldSpec, LlmEntry } from "@/lib/models/types";
import { initialValues, inputsOf, missingOf, valuesFrom, visibleFields, type FieldValue, type FormValues } from "@/components/models/modelsView";
import { CAT_COPY, llmPriceOf, priceLine } from "@/components/playground/catalogView";
import { HISTORY_HREF, PG_COPY, isRunId, resetValues, roomOf, runHistoryHref, statusOf, withAdded, withRemoved, type MediaGroup, type Try } from "@/components/playground/modelPageView";
import { LLM_COPY, llmBlockedReasons, llmEstimateLine, llmEstimateUsd, llmPageFields, llmTryOf, stageText, textFacts } from "@/components/playground/llmPageView";
import InputsPanel from "@/components/playground/InputsPanel";
import { fetchLlmRun, usePlaygroundRuns } from "@/components/playground/usePlaygroundRuns";
import { useModelFavourites } from "@/components/playground/useFavourites";
import Star from "@/components/playground/Star";

const COPIED_MS = 1400;
// the form's values per model, for the session
const memo = new Map<string, FormValues>();

function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function Chevron() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="sep" aria-hidden>
      <path d="M9 6l6 6-6 6" />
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
function CopyIc({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 9h10v11H9z M5 15V4h10" />
    </svg>
  );
}

/** the answer on the stage: the text as it came (pre-wrap), the parsed JSON in mono; "Writing" while it works; the words
 *  of a failed run */
export function TextStage({ t, facts, copied, onCopy }: { t: Try | null; facts: string; copied: boolean; onCopy: (text: string) => void }) {
  if (!t) {
    return (
      <div className="pg-empty-out">
        <b>{LLM_COPY.nothingYet}</b>
        <span>{LLM_COPY.fillIn}</span>
      </div>
    );
  }
  if (t.state === "running") return <div className="pg-text-stage running" data-try={t.id}><span className="pg-stword">{LLM_COPY.writing}</span></div>;
  if (t.state === "failed") {
    return (
      <div className="pg-text-stage failed" data-try={t.id}>
        <b>{PG_COPY.failed}</b>
        {t.error && <span>{t.error}</span>}
      </div>
    );
  }
  const s = stageText(t);
  return (
    <div className="pg-text-stage" data-try={t.id}>
      <pre className={s.mono ? "mono" : undefined}>{s.body}</pre>
      <div className="ft">
        <span className="facts">{facts}</span>
        <span className="sp" />
        <button type="button" onClick={() => onCopy(s.body)}>
          <CopyIc size={12} />
          {copied ? LLM_COPY.copied : LLM_COPY.copy}
        </button>
      </div>
    </div>
  );
}

/** a text try in the strip: the answer's first words (a JSON answer's start, mono), "…" while it works */
export function TextTryTile({ t, on, onPick }: { t: Try; on: boolean; onPick: () => void }) {
  const s = stageText(t);
  return (
    <button type="button" className={`pg-try text ${t.state}${on ? " on" : ""}`} aria-label={PG_COPY.open(t.id)} aria-pressed={on} onClick={onPick} data-try={t.id}>
      {t.preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pg-tm pv" src={thumbUrl(t.preview, 200)} alt="" loading="lazy" draggable={false} onError={thumbFallback} />
      )}
      <span className={`tx${s.mono ? " mono" : ""}`}>{t.state === "running" ? "…" : t.state === "failed" ? PG_COPY.failed : s.body.slice(0, 160)}</span>
    </button>
  );
}

export default function LlmModelPage({ entry }: { entry: LlmEntry }) {
  const phone = useIsPhone();
  const router = useRouter();
  const now = useNow();
  const fav = useModelFavourites();
  const starred = fav.isFav(entry.id);
  const { states } = useKeyMeta();
  const keySaved = states ? states.openrouter.set : null;
  const api = usePlaygroundRuns(entry.modelId);
  const [copied, setCopied] = useState<string | null>(null);
  const copyT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copy = useCallback((key: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(key);
    if (copyT.current) clearTimeout(copyT.current);
    copyT.current = setTimeout(() => setCopied(null), COPIED_MS);
  }, []);
  const vendor = entry.vendor || PG_COPY.crumbModels;
  const price = llmPriceOf(entry);

  // ── the fields: the llm node's own ports for this model ──
  const [fields, setFields] = useState<{ id: string; fields: FieldSpec[] | null; error: string | null } | null>(null);
  const [fieldsTry, setFieldsTry] = useState(0);
  useEffect(() => {
    let on = true;
    getNodeShapes({ model: entry.modelId })
      .then((a) => {
        const card = a.nodes.find((n) => n.kind === "llm" && !n.problems);
        if (!on) return;
        if (!card) setFields({ id: entry.modelId, fields: null, error: a.nodes.find((n) => n.kind === "llm")?.problems?.[0] ?? "This model’s inputs could not be read." });
        else setFields({ id: entry.modelId, fields: llmPageFields(card.inputs), error: null });
      })
      .catch((e: unknown) => on && setFields({ id: entry.modelId, fields: null, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      on = false;
    };
  }, [entry.modelId, fieldsTry]);
  const list = fields && fields.id === entry.modelId ? fields.fields : null;
  const fieldsError = fields && fields.id === entry.modelId ? fields.error : null;
  const model = useMemo(() => (list ? { fields: list } : null), [list]);

  // ── the form (kept for the session) ──
  const [valuesBy, setValuesBy] = useState<FormValues | null>(null);
  const initial = useMemo(() => (list ? initialValues(list) : {}), [list]);
  const values = useMemo<FormValues>(() => valuesBy ?? memo.get(entry.modelId) ?? initial, [valuesBy, entry.modelId, initial]);
  const setValues = useCallback(
    (next: (cur: FormValues) => FormValues) =>
      setValuesBy((p) => {
        const v = next(p ?? memo.get(entry.modelId) ?? (list ? initialValues(list) : {}));
        memo.set(entry.modelId, v);
        return v;
      }),
    [entry.modelId, list],
  );
  const setField = useCallback((name: string, v: FieldValue) => setValues((cur) => ({ ...cur, [name]: v })), [setValues]);

  // uploads: pictures and clips to our storage; a sound must be on our storage already (the app uploads no sound) — a
  // clip dropped on the sound slot gives its sound
  const [uploading, setUploading] = useState<Record<string, number>>({});
  const bump = (key: string, d: number) => setUploading((p) => ({ ...p, [key]: Math.max(0, (p[key] ?? 0) + d) }));
  const onFiles = (g: MediaGroup, files: File[]) => {
    const take = files.slice(0, Math.max(0, roomOf(g, values[g.field.name]) - (uploading[g.key] ?? 0)));
    for (const file of take) {
      const fam = file.type.split("/")[0];
      const ok = g.kind === "audio" ? fam === "video" : g.kind === "any" || fam === g.kind;
      if (!ok) {
        toast({ title: "Not added", detail: `${file.name}: ${g.kind === "audio" ? LLM_COPY.soundNotOwn : `this slot takes ${g.kind === "image" ? "an image" : "a video"}`}` });
        continue;
      }
      bump(g.key, 1);
      uploadFile(file)
        .then((url) => setValues((cur) => ({ ...cur, [g.field.name]: withAdded(g, cur[g.field.name], [url]) })))
        .catch((e: unknown) => toast({ title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }))
        .finally(() => bump(g.key, -1));
    }
  };
  const onUrl = (g: MediaGroup, url: string) => setValues((cur) => ({ ...cur, [g.field.name]: withAdded(g, cur[g.field.name], [url]) }));
  const onRemove = (g: MediaGroup, index: number) => setValues((cur) => ({ ...cur, [g.field.name]: withRemoved(g, cur[g.field.name], index) }));
  const busy = Object.values(uploading).some((n) => n > 0);

  const inputs = useMemo(() => (list ? inputsOf(list, values).inputs : {}), [list, values]);
  const missing = useMemo(() => (list ? missingOf(list, values) : []), [list, values]);
  const reasons = useMemo(() => (list ? llmBlockedReasons({ missing, uploading: busy, keySaved }) : ["Reading the model’s inputs"]), [list, missing, busy, keySaved]);
  const estText = list ? llmEstimateLine(entry, values) : null;
  const estUsd = list && !entry.free ? llmEstimateUsd(entry, values) : null;

  // ── the tries ──
  const tries = useMemo(() => api.runs.map((x) => ({ t: llmTryOf(x.run, x.step), step: x.step })), [api.runs]);
  const [sel, setSel] = useState<string | null>(null);
  const cur = tries.find((x) => x.t.key === sel) ?? tries[0] ?? null;

  // ── Run ──
  const explain = useCallback(
    (why: string) => {
      if (why === LLM_COPY.noKey) return openProviderKeyDialog("openrouter");
      toast({ title: why });
      if (why.startsWith("Fill in") && list) {
        const f = visibleFields(list).find((x) => x.required && missing.includes(x.label));
        const el = f ? document.querySelector<HTMLElement>(`.pg-model [data-field="${CSS.escape(f.name)}"], .pg-model [data-group^="${CSS.escape(f.name)}"]`) : null;
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        el?.querySelector<HTMLElement>("textarea, input, button")?.focus({ preventScroll: true });
      }
    },
    [list, missing],
  );
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  });
  const run = useCallback(async () => {
    if (reasons.length) return explain(reasons[0]);
    if (!list) return;
    const a = apiRef.current;
    const id = crypto.randomUUID();
    a.addLocal({ id, status: "queued", created_at: new Date().toISOString(), finished_at: null, inputs, error: null, params: { source: "playground", model: entry.modelId, provider: "openrouter" } });
    setSel(id);
    try {
      const out = (await runDefinition({ definition: llmDefinition(entry, list), inputs, id, stamp: { model: entry.modelId, provider: "openrouter" } })) as RunStartAnswer;
      const step = (out.steps as { error?: string | null }[]).find((s) => typeof s.error === "string" && s.error);
      a.patch(id, { status: out.status, ...(step?.error ? { error: step.error } : {}) });
      a.reread();
    } catch (e) {
      a.drop(id);
      if (e instanceof WorkflowsApiError && e.status === 428) {
        openProviderKeyDialog(providerOf(e.missing?.[0]) ?? "openrouter");
        return;
      }
      toast({ title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    }
  }, [reasons, explain, list, inputs, entry]);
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

  // ── ?run=<run id>: History's Reuse — its inputs in the form, the run selected; the param goes at once ──
  const pending = useRef<Record<string, unknown> | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("run");
    if (!isRunId(id)) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("run");
    window.history.replaceState(window.history.state, "", `${u.pathname}${u.search}${u.hash}`);
    void fetchLlmRun(id).then((got) => {
      if (!got) return;
      apiRef.current.addLocal(got.run, got.step);
      setSel(got.run.id);
      pending.current = got.run.inputs ?? {};
    });
  }, []);
  useEffect(() => {
    const given = pending.current;
    if (!list || !given) return;
    pending.current = null;
    queueMicrotask(() => setValues(() => valuesFrom(list, given)));
  });

  const reset = useCallback(() => {
    if (list) setValues((c) => resetValues({ fields: list }, c, initialValues(list)));
  }, [list, setValues]);
  const resetRef = useRef(reset);
  useEffect(() => {
    resetRef.current = reset;
  });
  const toWorkflow = () => router.push(`/workflows/new?llm=${encodeURIComponent(entry.modelId)}`);

  // ── the phone frame ──
  const toggleStar = fav.toggle;
  const pushed = useMemo(
    () => ({
      title: entry.name,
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
    [entry.name, entry.id, starred, toggleStar],
  );
  usePushedStrip(phone ? pushed : null);
  useHideTabBar(phone);

  const status = statusOf(cur?.t ?? null, now);
  const runHint = reasons.length ? reasons.join(" · ") : undefined;
  const facts = cur ? textFacts(cur.step) : "";
  const stage = <TextStage t={cur?.t ?? null} facts={facts} copied={!!cur && copied === `ans:${cur.t.id}`} onCopy={(text) => cur && copy(`ans:${cur.t.id}`, text)} />;
  const idLabel = copied === "model" ? PG_COPY.copied : entry.modelId;
  const chip = (
    <span className="pg-cprov" data-provider="openrouter" title={CAT_COPY.providerTitle(PROVIDERS.openrouter.name)}>
      {PROVIDERS.openrouter.name}
    </span>
  );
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
  ) : fieldsError ? (
    <div className="pg-note">
      {fieldsError}{" "}
      <button type="button" className="pg-link" onClick={() => setFieldsTry((n) => n + 1)}>
        Try again
      </button>
    </div>
  ) : null;
  const strip = (
    <div className="pg-strip" data-flush>
      {tries.map((x) => (
        <TextTryTile key={x.t.key} t={x.t} on={x === cur} onPick={() => setSel(x.t.key)} />
      ))}
    </div>
  );
  const history = cur?.t.runId ? (
    <Link href={runHistoryHref(cur.t.runId)} className="pg-ohist">
      {PG_COPY.openInHistory}
    </Link>
  ) : null;

  if (phone) {
    return (
      <div className="pg-model llm phone">
        <button type="button" className="pg-idrow" aria-label={PG_COPY.copyModelId} onClick={() => copy("model", entry.modelId)}>
          <span className="id">{idLabel}</span>
          <span className="pr">{priceLine(price)}</span>
          {chip}
        </button>
        {entry.curated?.note && <div className="pg-pfor">{entry.curated.note}</div>}
        {panel}
        <div className="pg-ohead">
          <b>{PG_COPY.output}</b>
          <span className="st">{status}</span>
          <span className="sp" />
          {cur && <span className="id">{cur.t.id}</span>}
        </div>
        <div className="pg-ostage">{stage}</div>
        {history && <div className="pg-obtns">{history}</div>}
        <div className="pg-pnote">
          <span className="note">{estText}</span>
        </div>
        <div className="pg-rhead">
          <b>{PG_COPY.runs}</b>
          <span className="m">{PG_COPY.runsMeta(tries.length).replace("version", "model")}</span>
          <Link href={HISTORY_HREF}>{PG_COPY.allInHistory}</Link>
        </div>
        {strip}
        <div className="pg-pbar" role="toolbar" aria-label="Actions">
          <span className="hl-glass up" aria-hidden />
          <button type="button" className="sec" onClick={toWorkflow}>
            {PG_COPY.useInWorkflow}
          </button>
          <button type="button" className="pri" aria-disabled={reasons.length > 0} title={runHint} onClick={() => void run()}>
            <Play size={12} />
            {actionLabel(PG_COPY.run, null, estUsd && estUsd > 0 ? estUsd : null)}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pg-model llm">
      <div className="pg-crumb">
        <span className="pg-glass" aria-hidden />
        <Link href="/playground" className="c">
          {PG_COPY.crumbModels}
        </Link>
        <Chevron />
        <Link href="/playground" className="c">
          {vendor}
        </Link>
        <Chevron />
        <b className="nm">{entry.name}</b>
        <Star on={starred} onStar={() => fav.toggle(entry.id)} size={14} className="pg-cstar" />
        <Chevron />
        <button type="button" className="id" title={PG_COPY.copyModelId} aria-label={PG_COPY.copyModelId} onClick={() => copy("model", entry.modelId)}>
          {idLabel}
        </button>
        {chip}
        <span className="sp" />
      </div>
      <aside className="pg-inputs">
        <span className="pg-glass side" aria-hidden />
        <div className="body">{panel}</div>
        <div className="foot">
          <button type="button" className="reset" onClick={reset} disabled={!list}>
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
            {cur && <span className="id">{cur.t.id}</span>}
            <span className="sp" />
            {history}
          </div>
          <div className="stage text">{stage}</div>
          <div className="ft">
            <span className="note">{priceLine(price)}</span>
            <span className="nx">{PG_COPY.next}</span>
            <button type="button" className="chip" onClick={toWorkflow}>
              {PG_COPY.useInWorkflow}
            </button>
          </div>
        </section>
        <section className="pg-runs" aria-label={PG_COPY.runs}>
          <span className="pg-glass up" aria-hidden />
          <div className="hd">
            <b>{PG_COPY.runs}</b>
            <span className="m">{PG_COPY.runsMeta(tries.length).replace("version", "model")}</span>
            <span className="sp" />
            <Link href={HISTORY_HREF}>{PG_COPY.allInHistory}</Link>
          </div>
          {strip}
        </section>
      </div>
    </div>
  );
}
