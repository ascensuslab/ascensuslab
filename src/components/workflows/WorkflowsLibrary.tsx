"use client";

// The Workflows library /workflows (slice U1, 2026-10-07; the designer's handoff design/handoff-workflows-2026-10-07/
// CHANGES.md "Workflows library /workflows (new)", the look Workflows Library.dc.html — 2e desktop with "Library",
// "New ▾ open", "Mine empty"; 2f phone). Everything is a workflow (docs/WORKFLOWS.md §5): the system workflows, yours,
// the presets you saved and every model as a one-step workflow (the Models page folds in here — /models redirects to
// /workflows?group=models, which this page scrolls to).
// Desktop: the header ("Workflows" · "system, yours, and the presets you saved" · the spend chip), the tools row
// (search "Search workflows" 300 · the seg All · Video · Image · Audio by the FIRST output · "New ▾"), the groups
// System · Mine · Presets "a workflow with saved values" · Models "a model is a one-step workflow" (ModelPicker's
// curated set + "+ N more · search to find them" + "Show all 413"), the rows (WorkflowRow), the side panel on select
// (WorkflowSidePanel; the first system workflow until one is picked). The list scrolls; the panel floats (a list page).
// The SYSTEM LIBRARY (S4b, RAW 2026-10-07 — Daniel: "built-ins are templates: workflows I found working; a system library
// of workflows; a user can delete them; you can save your own"): a system card's "…" is Open · Export · Hide (a confirm
// "Hide Video · Wan 3.0?" — "nothing is deleted" — then DELETE builtin:<slug> and the route's words as the toast); the
// System group's foot, while some are hidden, is the quiet switch "Show system workflows · 2 hidden" (GET
// /api/workflows?hidden=1), which lists the hidden ones dimmed, each with Restore (POST …/restore → "Video · Wan 3.0 is
// back"). Open edits a system workflow in the editor; its first save is a copy of the user's (the editor's toast).
// Phone (2f): the same groups; a row = name · its chips as one line · the last run, Run and "…"; "New" in the header;
// a tapped row's panel, the "…" menu and New open as bottom sheets.
// Data, all through the client cache (shared with the Models page and the other workflow surfaces): the library (GET
// /api/workflows — each card: its inputs as declared, its steps with the literal model / worker / workflow ids they
// name, its outputs, `runs` + `lastRunAt`; enough for the chips, a one-model-step price, the panel's inputs), the
// estimate with the defaults ONLY for a card the card alone cannot price (a GPU step, several paid steps — GET
// /api/workflows/<ref>; the four system ones: Image only), the models list (/api/models, then ?all=1 behind it, the
// Models page's keys), the LLM catalog (imported on demand: the LLM steps' names), the GPU workers' names (the node
// shapes, once per worker), the runs (GET /api/workflows/runs?limit=100: a preset's "last run", a card's only when the
// card carries no `lastRunAt` — the count then only when the page holds every run — and the side panel's tiles from
// the finished runs' views), the characters (a preset's face). Run → the Run sheet (useRunSheet, slice U2); "…" → Duplicate (→ the editor) · Export
// (the file) · Delete (a confirm, then archive); a system workflow has Open · Export · Hide. The provider is never named.

import "@/components/workflows/workflows.css";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import { toast } from "@/components/ui/feedback";
import { confirm } from "@/components/ui/Dialog";
import { useIsPhone } from "@/lib/useIsPhone";
import { cachedFetch, peek } from "@/lib/clientCache";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import type { CatalogEntry, FieldSpec, ModelInfoAnswer, ModelListAnswer } from "@/lib/models/types";
import { groupOf, moreLine, pickerGroups, pickerRow, vendorLine } from "@/components/models/modelsView";
import { runSheet } from "@/components/run/useRunSheet";
import {
  WF_KEYS,
  archiveWorkflow,
  deletePreset,
  exportUrl,
  getLibrary,
  getNodeShapes,
  getRun,
  getWorkflow,
  hideSystem,
  importWorkflow,
  listRuns,
  restoreSystem,
  savePreset,
  saveWorkflow,
  type LibraryAnswer,
  type LibraryCard,
  type PresetCard,
  type RunSummary,
} from "@/lib/workflows/client";
import type { RunEstimate } from "@/lib/workflows/types";
import WorkflowRow from "@/components/workflows/WorkflowRow";
import WorkflowSidePanel, { type SideDetail } from "@/components/workflows/WorkflowSidePanel";
import NewMenu from "@/components/workflows/NewMenu";
import {
  SEGS,
  WORDS,
  cardRunStat,
  copyName,
  fieldRows,
  filterRows,
  firstOutputKind,
  firstPicture,
  givesLine,
  inputRows,
  lastRunLine,
  modelRows,
  needsEstimate,
  presetCounts,
  presetStatus,
  presetSub,
  priceLine,
  runMedia,
  runStats,
  stepChips,
  workflowStatus,
  workflowSub,
  type KindSeg,
  type LibRow,
  type Names,
  type RunMedia,
} from "@/components/workflows/libraryView";

const LIST_TTL = 10 * 60_000;
/** the runs page the library reads (the route's maximum): fewer back = every run is in hand, the counts are exact */
const RUNS_PAGE = 100;
/** finished runs looked at for the side panel's three tiles */
const RECENT_LOOK = 6;

type LlmMod = typeof import("@/lib/workflows/llmCatalog");

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body;
}
// the Models page's own cache keys and reads (ModelsNext.tsx): one list for both pages
const MODELS_KEY = (all: boolean) => (all ? "models:list:all" : "models:list");
const readModels = (all: boolean) =>
  cachedFetch(MODELS_KEY(all), () => getJson<ModelListAnswer>(`/api/models${all ? "?all=1" : ""}`), { ttlMs: LIST_TTL });
const readInfo = (id: string) =>
  cachedFetch(`models:info:${id}`, () => getJson<ModelInfoAnswer>(`/api/models/info?model=${encodeURIComponent(id)}`), { ttlMs: LIST_TTL });

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const workflowHref = (ref: string) => `/workflows/${encodeURIComponent(ref)}`;

function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function SearchIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}

export default function WorkflowsLibrary() {
  const router = useRouter();
  const phone = useIsPhone();
  const now = useNow();

  // ── the library ──
  const [lib, setLib] = useState<LibraryAnswer | null>(() => peek<LibraryAnswer>(WF_KEYS.library) ?? null);
  const [libErr, setLibErr] = useState<string | null>(null);
  const [libTick, setLibTick] = useState(0);
  const reload = useCallback(() => setLibTick((t) => t + 1), []);
  useEffect(() => {
    let on = true;
    getLibrary()
      .then((a) => {
        if (!on) return;
        setLib(a);
        setLibErr(null);
      })
      .catch((e: unknown) => on && setLibErr(msg(e)));
    return () => {
      on = false;
    };
  }, [libTick]);

  // ── the hidden system workflows ("Show system workflows · 2 hidden": GET /api/workflows?hidden=1, read when shown) ──
  const hiddenN = lib?.count.hiddenBuiltins ?? 0;
  const [showHidden, setShowHidden] = useState(false);
  const [hiddenCards, setHiddenCards] = useState<LibraryCard[] | null>(null);
  useEffect(() => {
    if (!showHidden || hiddenN === 0) return;
    let on = true;
    getLibrary({ hidden: true })
      .then((a) => on && setHiddenCards(a.builtins.filter((c) => c.hidden)))
      .catch((e: unknown) => {
        if (!on) return;
        setHiddenCards([]);
        toast({ kind: "err", title: "Could not list the hidden workflows", detail: msg(e) });
      });
    return () => {
      on = false;
    };
  }, [showHidden, hiddenN, libTick]);

  // ── the estimate with the defaults, for the cards the card alone cannot price (a GPU step, several paid steps) ──
  const [ests, setEsts] = useState<Record<string, RunEstimate | null>>({});
  const estKey = useMemo(
    () => [...(lib?.builtins ?? []), ...(lib?.workflows ?? [])].filter((c) => needsEstimate(c.steps)).map((c) => `${c.ref}@${c.version}`).join("|"),
    [lib],
  );
  useEffect(() => {
    let on = true;
    for (const k of estKey.split("|").filter(Boolean)) {
      const ref = k.slice(0, k.lastIndexOf("@"));
      getWorkflow(ref)
        .then((a) => on && setEsts((p) => ({ ...p, [ref]: a.estimate })))
        .catch(() => {});
    }
    return () => {
      on = false;
    };
  }, [estKey]);

  // ── the models (the Models page's lists): the curated set, then every model behind it ──
  const [curated, setCurated] = useState<CatalogEntry[] | null>(() => peek<ModelListAnswer>(MODELS_KEY(false))?.models ?? null);
  const [all, setAll] = useState<CatalogEntry[] | null>(() => peek<ModelListAnswer>(MODELS_KEY(true))?.models ?? null);
  useEffect(() => {
    let on = true;
    readModels(false)
      .then((a) => {
        if (on) setCurated(a.models);
        return on ? readModels(true) : null;
      })
      .then((a) => {
        if (on && a) setAll(a.models);
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);

  // ── the LLM catalog (on demand: the LLM steps' names and rates) ──
  const [llm, setLlm] = useState<LlmMod | null>(null);
  useEffect(() => {
    let on = true;
    import("@/lib/workflows/llmCatalog")
      .then((m) => on && setLlm(m))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);

  // ── the GPU workers' names (the node shapes) ──
  const workerKey = useMemo(() => {
    const ids = new Set<string>();
    for (const c of [...(lib?.builtins ?? []), ...(lib?.workflows ?? [])]) for (const s of c.steps) if (s.kind === "gpu" && s.worker) ids.add(s.worker);
    return [...ids].sort().join("|");
  }, [lib]);
  const [workers, setWorkers] = useState<Record<string, string>>({});
  useEffect(() => {
    let on = true;
    for (const id of workerKey.split("|").filter(Boolean)) {
      getNodeShapes({ worker: id })
        .then((a) => {
          const name = a.nodes.find((n) => n.kind === "gpu")?.model?.name;
          if (on && name) setWorkers((p) => (p[id] === name ? p : { ...p, [id]: name }));
        })
        .catch(() => {});
    }
    return () => {
      on = false;
    };
  }, [workerKey]);

  // ── the runs ──
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  useEffect(() => {
    let on = true;
    listRuns({ limit: RUNS_PAGE })
      .then((a) => on && setRuns(a.runs))
      .catch(() => on && setRuns([]));
    return () => {
      on = false;
    };
  }, [libTick]);
  const stats = useMemo(() => runStats(runs ?? [], (runs?.length ?? 0) < RUNS_PAGE), [runs]);

  // ── the characters (a preset's face) ──
  const needFaces = !!lib?.presets.some((p) => p.characterId);
  const [faces, setFaces] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!needFaces) return;
    let on = true;
    fetchCharacters()
      .then((cs) => {
        if (!on) return;
        const m: Record<string, string> = {};
        for (const c of cs) {
          const a = characterAvatar(c);
          if (a) m[c.id] = a;
        }
        setFaces(m);
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [needFaces]);

  // ── the names the chips read ──
  const modelById = useMemo(() => {
    const m = new Map<string, CatalogEntry>();
    for (const e of all ?? []) m.set(e.id, e);
    for (const e of curated ?? []) m.set(e.id, e);
    return m;
  }, [curated, all]);
  const cardByRef = useMemo(() => {
    const m = new Map<string, LibraryCard>();
    for (const c of [...(lib?.builtins ?? []), ...(lib?.workflows ?? [])]) {
      m.set(c.ref, c);
      if (c.id) m.set(c.id, c);
      if (c.slug) m.set(c.slug, c);
    }
    return m;
  }, [lib]);
  const names: Names = useMemo(
    () => ({
      model: (id) => modelById.get(id) ?? null,
      llm: (id) => {
        if (!llm) return null;
        const m = llm.getLlmModel(id ?? llm.DEFAULT_LLM);
        return m ? { name: m.name, promptUsdPerM: m.pricing.prompt } : null;
      },
      worker: (id) => workers[id] ?? null,
      workflow: (ref) => cardByRef.get(ref)?.name ?? null,
    }),
    [modelById, llm, workers, cardByRef],
  );

  // ── the rows ──
  const groups = useMemo(() => {
    if (!lib) return null;
    const cardRow = (c: LibraryCard, kind: "builtin" | "mine"): LibRow => {
      const st = cardRunStat(c, stats);
      return {
        key: c.ref,
        kind,
        ref: c.ref,
        id: c.id,
        name: c.name,
        sub: workflowSub(c, now),
        agent: c.createdBy === "agent",
        agentToken: c.createdVia ?? null,
        thumbs: [],
        chips: stepChips(c.steps, names),
        price: priceLine(c, ests[c.ref], names),
        last: lastRunLine(st.last, st.count, now),
        outKind: firstOutputKind(c, names),
        description: c.description,
        readOnly: c.readOnly,
      };
    };
    const builtin = lib.builtins.filter((c) => !c.hidden).map((c) => cardRow(c, "builtin"));
    const mine = lib.workflows.map((c) => cardRow(c, "mine"));
    const byRef = new Map([...builtin, ...mine].map((r) => [r.ref, r]));
    const presets = lib.presets.map((p): LibRow => {
      const card = p.workflow ? cardByRef.get(p.workflow) : undefined;
      const wf = card ? byRef.get(card.ref) : undefined;
      const inputs = card?.inputs ?? [];
      const { saved, total } = presetCounts(p.values, inputs);
      const st = stats.get(`preset:${p.id}`);
      const face = p.characterId ? faces[p.characterId] : undefined;
      const pic = firstPicture(p.values);
      return {
        key: `preset:${p.id}`,
        kind: "preset",
        ref: card?.ref ?? p.workflow ?? "",
        id: p.id,
        name: p.name,
        sub: presetSub(card?.name ?? "a removed workflow", saved, total),
        agent: false,
        agentToken: null,
        thumbs: [face, pic].filter((x): x is string => !!x),
        chips: wf?.chips ?? [],
        price: wf?.price ?? null,
        last: lastRunLine(st?.last, st?.count, now),
        outKind: wf?.outKind ?? null,
        description: card?.description ?? null,
        readOnly: false,
      };
    });
    // the hidden system workflows (only while "Show system workflows" is on): their chips, dimmed, no price
    const hidden = (hiddenCards ?? []).map((c) => ({ ...cardRow(c, "builtin"), key: `hidden:${c.ref}`, sub: WORDS.hiddenSub, price: null, last: null }));
    return { builtin, mine, presets, hidden };
  }, [lib, ests, names, stats, now, cardByRef, faces, hiddenCards]);

  // ── the tools ──
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState<KindSeg>("all");
  const [showAll, setShowAll] = useState(false);
  const filtering = !!q.trim() || seg !== "all";
  const shown = useMemo(
    () => (groups ? { builtin: filterRows(groups.builtin, seg, q), mine: filterRows(groups.mine, seg, q), presets: filterRows(groups.presets, seg, q) } : null),
    [groups, seg, q],
  );
  const mv = useMemo(() => pickerGroups({ curated: curated ?? [], all, kind: seg, q, showAll }), [curated, all, seg, q, showAll]);
  const models = useMemo(() => modelRows(mv.groups), [mv]);
  const modelsN = q.trim() ? models.length : all ? all.filter((e) => seg === "all" || groupOf(e) === seg).length : null;

  // ── the selection (desktop: the first system workflow until one is picked) ──
  const [selKey, setSelKey] = useState<string | null>(null);
  const effKey = selKey ?? (phone ? null : (groups?.builtin[0]?.key ?? null));
  const sel: LibRow | null = useMemo(() => {
    if (!effKey || !groups) return null;
    const hit = [...groups.builtin, ...groups.mine, ...groups.presets].find((r) => r.key === effKey);
    if (hit) return hit;
    if (effKey.startsWith("model:")) {
      const e = modelById.get(effKey.slice("model:".length));
      if (e) return modelRows([{ key: groupOf(e), label: "", rows: [pickerRow(e)] }])[0];
    }
    return null;
  }, [effKey, groups, modelById]);

  // a model's inputs (the Models page's info read)
  const [infos, setInfos] = useState<Record<string, FieldSpec[] | null>>({});
  const selModel = sel?.kind === "model" ? sel.id : null;
  useEffect(() => {
    if (!selModel) return;
    let on = true;
    readInfo(selModel)
      .then((a) => on && setInfos((p) => ({ ...p, [selModel]: a.model.fields })))
      .catch(() => on && setInfos((p) => ({ ...p, [selModel]: null })));
    return () => {
      on = false;
    };
  }, [selModel]);

  // the selected row's finished runs → their first picture / video (the run views; a finished run is never nudged)
  const selAllRuns = useMemo(() => {
    if (!sel || sel.kind === "model") return [];
    return stats.get(sel.kind === "preset" ? `preset:${sel.id}` : sel.ref)?.runs ?? [];
  }, [sel, stats]);
  const selRuns = useMemo(() => selAllRuns.filter((r) => r.status === "done").slice(0, RECENT_LOOK), [selAllRuns]);
  const doneKey = selRuns.map((r) => r.id).join("|");
  const [media, setMedia] = useState<Record<string, RunMedia | null>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    let on = true;
    for (const id of doneKey.split("|").filter(Boolean)) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      getRun(id)
        .then((v) => on && setMedia((p) => ({ ...p, [id]: runMedia(v.outputs) })))
        .catch(() => on && setMedia((p) => ({ ...p, [id]: null })));
    }
    return () => {
      on = false;
    };
  }, [doneKey]);

  const detail: SideDetail | null = useMemo(() => {
    if (!sel || !lib) return null;
    if (sel.kind === "model") {
      const e = sel.id ? modelById.get(sel.id) : undefined;
      const fields = sel.id ? infos[sel.id] : undefined;
      return {
        name: sel.name,
        status: e ? vendorLine(e) : sel.sub,
        description: e?.curated?.note ?? null,
        inputs: fields ? fieldRows(fields) : null,
        gives: e ? e.kind : null,
        editWord: WORDS.open,
      };
    }
    const preset: PresetCard | undefined = sel.kind === "preset" ? lib.presets.find((p) => p.id === sel.id) : undefined;
    const card = cardByRef.get(sel.ref);
    const inputs = card?.inputs ?? null;
    let status = card ? workflowStatus(card, now) : "";
    if (preset) {
      const { saved, total } = presetCounts(preset.values, inputs ?? []);
      status = presetStatus(card?.name ?? "a removed workflow", saved, total);
    }
    const looked = selRuns.map((r) => r.id);
    const tiles = looked.flatMap((id) => (media[id] ? [{ id, media: media[id]! }] : [])).slice(0, 3);
    const pending = looked.some((id) => !(id in media));
    return {
      name: sel.name,
      status,
      description: sel.description,
      inputs: inputs ? inputRows(inputs, preset?.values ?? null) : null,
      gives: card ? givesLine(card.outputs) : null,
      recent: runs === null || (tiles.length === 0 && pending) ? null : tiles,
      hasRuns: selAllRuns.length > 0,
      editWord: sel.kind === "builtin" ? WORDS.open : sel.kind === "preset" ? WORDS.editPreset : WORDS.edit,
    };
  }, [sel, lib, modelById, infos, cardByRef, now, selRuns, selAllRuns, media, runs]);

  // ── the actions ──
  const run = useCallback((row: LibRow) => {
    if (row.kind === "preset" && row.id) runSheet.open({ workflow: row.ref, presetId: row.id, source: "library" });
    else runSheet.open({ workflow: row.ref, source: "library" });
  }, []);
  const edit = useCallback(
    (row: LibRow) => {
      if (row.kind === "model" && row.id) router.push(`/workflows/new?model=${encodeURIComponent(row.id)}`);
      else if (row.kind === "preset" && row.id) router.push(`${workflowHref(row.ref)}?preset=${encodeURIComponent(row.id)}`);
      else router.push(workflowHref(row.ref));
    },
    [router],
  );

  const [more, setMore] = useState<{ row: LibRow; top: number; left: number } | null>(null);
  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMore(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [more]);
  const openMore = (row: LibRow) => (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setMore({ row, top: Math.max(8, Math.min(r.bottom + 6, window.innerHeight - 160)), left: Math.max(8, r.right - 200) });
  };

  // the system library: hide (a confirm, nothing deleted) and restore — the library is read again after each
  async function hide(row: LibRow) {
    setMore(null);
    const ok = await confirm({ title: WORDS.hideTitle(row.name), body: WORDS.hideBody, confirmLabel: WORDS.hideConfirm });
    if (!ok) return;
    try {
      const out = await hideSystem(row.ref);
      if (selKey === row.key) setSelKey(null);
      reload();
      toast({ kind: "ok", title: out.note || WORDS.hideTitle(out.name) });
    } catch (e) {
      toast({ kind: "err", title: "Could not hide", detail: msg(e) });
    }
  }
  async function restore(row: LibRow) {
    try {
      const out = await restoreSystem(row.ref);
      setHiddenCards((p) => (p ? p.filter((c) => c.ref !== row.ref) : p));
      // the last hidden one back: the switch goes off with its foot
      if (hiddenN <= 1) setShowHidden(false);
      reload();
      toast({ kind: "ok", title: WORDS.restored(out.name || row.name) });
    } catch (e) {
      toast({ kind: "err", title: "Could not restore", detail: msg(e) });
    }
  }

  async function duplicate(row: LibRow) {
    setMore(null);
    try {
      if (row.kind === "preset") {
        const p = lib?.presets.find((x) => x.id === row.id);
        if (!p?.workflow) return;
        const out = await savePreset({ workflow: p.workflow, name: copyName(p.name), values: p.values, characterId: p.characterId });
        setSelKey(`preset:${out.id}`);
        reload();
        return;
      }
      const a = await getWorkflow(row.ref);
      const out = await saveWorkflow({ ...a.definition, name: copyName(a.definition.name), slug: undefined });
      router.push(workflowHref(out.id));
    } catch (e) {
      toast({ kind: "err", title: "Could not duplicate", detail: msg(e) });
    }
  }
  function exportRow(row: LibRow) {
    setMore(null);
    const a = document.createElement("a");
    a.href = exportUrl(row.ref);
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  async function remove(row: LibRow) {
    setMore(null);
    const isPreset = row.kind === "preset";
    const ok = await confirm({
      title: isPreset ? "Delete this preset?" : "Delete this workflow?",
      body: isPreset ? `“${row.name}” and its saved values go. Its runs stay in Runs.` : `“${row.name}” leaves the library. Its runs stay in Runs.`,
      confirmLabel: isPreset ? "Delete preset" : "Delete workflow",
    });
    if (!ok || !row.id) return;
    try {
      if (isPreset) await deletePreset(row.id);
      else await archiveWorkflow(row.id);
      if (selKey === row.key) setSelKey(null);
      reload();
    } catch (e) {
      toast({ kind: "err", title: "Could not delete", detail: msg(e) });
    }
  }
  async function doImport(file: File) {
    try {
      const out = await importWorkflow(await file.text());
      router.push(workflowHref(out.id));
    } catch (e) {
      toast({ kind: "err", title: "Could not import", detail: msg(e) });
    }
  }

  // /workflows?group=models (the Models page's redirect): that group in view once it is drawn
  const groupParam = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (groupParam.current === undefined) groupParam.current = new URLSearchParams(window.location.search).get("group");
    const g = groupParam.current;
    if (!g || !lib) return;
    const el = document.getElementById(`wf-g-${g}`);
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    groupParam.current = null;
  }, [lib, curated]);

  const newMenu = (
    <NewMenu
      phone={phone}
      curated={curated ?? []}
      all={all}
      onBlank={() => router.push("/workflows/new")}
      onModel={(id) => router.push(`/workflows/new?model=${encodeURIComponent(id)}`)}
      onImport={(f) => void doImport(f)}
    />
  );

  const rowsOf = (rows: LibRow[]) =>
    rows.map((r) => (
      <WorkflowRow
        key={r.key}
        row={r}
        phone={phone}
        selected={!phone && r.key === effKey}
        onSelect={() => setSelKey(r.key)}
        onRun={() => run(r)}
        onMore={r.kind === "model" ? null : openMore(r)}
      />
    ));
  const head = (label: string, n: number | null, note?: string) => (
    <div className="wf-gh">
      <b>{label}</b>
      {n !== null && <span className="num">{n.toLocaleString("en-US")}</span>}
      {note && !phone && <span className="note">{note}</span>}
    </div>
  );

  return (
    <>
      <div className="st-head">
        <span className="st-title">{WORDS.title}</span>
        <span className="st-sub">{WORDS.sub}</span>
        <span className="st-spacer" />
        {phone ? newMenu : <SpendChip />}
      </div>
      <div className="wf-tools">
        <label className="md-search wf-search">
          <SearchIcon size={phone ? 14 : 13} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={WORDS.search} aria-label={WORDS.search} />
        </label>
        {!phone && (
          <>
            <div className="md-kinds" role="group" aria-label="Kind">
              {SEGS.map((s) => (
                <button key={s.k} type="button" className={seg === s.k ? "on" : undefined} aria-pressed={seg === s.k} onClick={() => setSeg(s.k)}>
                  {s.label}
                </button>
              ))}
            </div>
            <span className="st-spacer" />
            {newMenu}
          </>
        )}
      </div>
      <div className="st-hbody wf-body">
        {!lib && libErr && (
          <div className="st-hempty">
            <b>{libErr}</b>
            <button type="button" className="st-link" onClick={reload}>
              Try again
            </button>
          </div>
        )}
        {shown && (
          <>
            {(!filtering || shown.builtin.length > 0) && (
              <section className="wf-group" id="wf-g-builtin">
                {head(WORDS.builtin, shown.builtin.length)}
                {rowsOf(shown.builtin)}
                {!filtering && hiddenN > 0 && (
                  <>
                    <div className="wf-foot">
                      <button
                        type="button"
                        className="wf-showall"
                        role="switch"
                        aria-checked={showHidden}
                        aria-label={WORDS.hidden(hiddenN)}
                        onClick={() => setShowHidden((v) => !v)}
                      >
                        <span className={`st-toggle${showHidden ? " on" : ""}`} aria-hidden />
                        <span>
                          {WORDS.showSystem} · <span className="num">{hiddenN}</span> hidden
                        </span>
                      </button>
                    </div>
                    {showHidden &&
                      groups?.hidden.map((r) => (
                        <WorkflowRow key={r.key} row={r} phone={phone} selected={false} onSelect={() => {}} onRun={() => {}} onMore={null} onRestore={() => void restore(r)} />
                      ))}
                  </>
                )}
              </section>
            )}
            {(!filtering || shown.mine.length > 0) && (
              <section className="wf-group" id="wf-g-mine">
                {head(WORDS.mine, shown.mine.length)}
                {!filtering && shown.mine.length === 0 && <div className="wf-empty">{WORDS.mineEmpty}</div>}
                {rowsOf(shown.mine)}
              </section>
            )}
            {(!filtering || shown.presets.length > 0) && (
              <section className="wf-group" id="wf-g-presets">
                {head(WORDS.presets, shown.presets.length, WORDS.presetsNote)}
                {rowsOf(shown.presets)}
              </section>
            )}
            {(!filtering || models.length > 0) && (
              <section className="wf-group" id="wf-g-models">
                {head(WORDS.models, modelsN, WORDS.modelsNote)}
                {rowsOf(models)}
                {(mv.more > 0 || (!phone && !q.trim() && all)) && (
                  <div className="wf-foot">
                    {mv.more > 0 && <span>{moreLine(mv.more)}</span>}
                    {!phone && !q.trim() && all && (
                      <button type="button" className="wf-showall" role="switch" aria-checked={showAll} onClick={() => setShowAll((v) => !v)}>
                        <span className={`st-toggle${showAll ? " on" : ""}`} aria-hidden />
                        <span>
                          {WORDS.showAll} <span className="num">{all.length.toLocaleString("en-US")}</span>
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
      <WorkflowSidePanel
        detail={detail}
        phone={{ open: phone && !!selKey && !!detail, onClose: () => setSelKey(null) }}
        onEdit={() => sel && edit(sel)}
        onRun={() => sel && run(sel)}
        onOpenRun={(id) => router.push(`/runs/${encodeURIComponent(id)}`)}
      />
      {more && (
        <>
          <div className="wf-catch" onClick={() => setMore(null)} aria-hidden />
          <div className="st-pop wf-menu wf-more" role="menu" aria-label={more.row.name} style={phone ? undefined : { top: more.top, left: more.left }}>
            {more.row.kind === "builtin" ? (
              // a system workflow: Open (the editor; its first save is a copy) · Export · Hide
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMore(null);
                    edit(more.row);
                  }}
                >
                  {WORDS.open}
                </button>
                <button type="button" role="menuitem" onClick={() => exportRow(more.row)}>
                  {WORDS.exportIt}
                </button>
                <button type="button" role="menuitem" onClick={() => void hide(more.row)}>
                  {WORDS.hide}
                </button>
              </>
            ) : (
              <>
                <button type="button" role="menuitem" onClick={() => void duplicate(more.row)}>
                  {WORDS.duplicate}
                </button>
                <button type="button" role="menuitem" onClick={() => exportRow(more.row)}>
                  {WORDS.exportIt}
                </button>
                {!more.row.readOnly && (
                  <button type="button" role="menuitem" onClick={() => void remove(more.row)}>
                    {WORDS.deleteIt}
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
