"use client";

// The Workflows screen in Hairline (slice U3, 2026-10-12 — design/handoff-agent-2026-10-12/CHANGES.md §8, the prototype
// Workflows.dc.html; the Hairline README §3 for what §8 keeps). /workflows/<id> (`builtin:<slug>`, an id or a slug,
// `new`, `new?model=<id>`) and /workflows (the first workflow of the sidebar). The page never scrolls (the shell's
// .st-panel holds it); inside it, at 1440 × 900 (§8.1 "Layout"):
//   the sidebar   x 0–260, the panel's full height, z 2 (Sidebar.tsx; hidden from the toolbar's toggle)
//   the toolbar   x 260–1440 (0– with the sidebar hidden), 48 px, z 3 (Toolbar.tsx; the Run popover is its child)
//   the board     under the toolbar (Canvas.tsx: the dot grid, pan by drag, ⌘ / ctrl + wheel zoom, no scrollbars)
//   the toast     bottom 22, centred on the board, z 25 (hwToast.ts)
// What it holds: the definition (useEditorState — every edit saved: a system workflow's first edit makes the copy at
// once), the run's values and the presets (useRunValues), the picker's pools (usePickerPools), the view (zoom 50–140 %,
// fit on open), the sidebar's tab, the popover. Run = one run over the picked clips (the run route), the toast, the
// toolbar's running state; Stop = the cancel route. Keys: Esc closes the popover, then the selection · Delete /
// Backspace removes the selected node of a workflow of the user's · ⌘Z / ⇧⌘Z · ⌘S saves.
// The Run sheet is retired as the workflow runner: every opener lands here (`?run=1`, `?preset=<id>`; useRunSheet's
// hand-off carries the values and the items).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { useIsPhone } from "@/lib/useIsPhone";
import { useWardrobe } from "@/lib/useWardrobe";
import { cancelRun, getLibrary, importWorkflow, runWorkflow, WorkflowsApiError, type LibraryCard, type PresetCard } from "@/lib/workflows/client";
import { isTerminalRun, type StepSpec } from "@/lib/workflows/types";
import { openProviderKeyDialog, useKeyMeta } from "@/components/shell/KeyMeta";
import { providerOf } from "@/lib/providers";
import { loadAtlasBalancesIfStale, useAtlasBalances } from "@/lib/useAtlasBalances";
import { fmtUsd } from "@/lib/pricing";
import { runSheet, useRunSheet } from "@/components/run/useRunSheet";
import RunPopover, { engineOf, mediaInputOf } from "@/components/run/RunPopover";
import { usePickerPools, type PickerPools } from "@/components/run/ClipPicker";
import { copyTrending, inLanes, trimClip, type PoolClip } from "@/components/run/clipSources";
import { PresetDialog } from "@/components/run/RunPresetDialog";
import { RS_WORDS, presetSaveWords } from "@/components/run/runSheetView";
import type { LineStep } from "@/components/run/popoverView";
import type { Names } from "@/components/workflows/libraryView";
import { OUT_ID, selectorValue, type ProblemAct } from "./graph";
import Canvas from "./Canvas";
import { NodeEnvProvider, type NodeEnv } from "./NodeFields";
import { useNodeCounts } from "./useNodeCounts";
import type { NodeWriting } from "./Node";
import { openLibrary } from "@/components/library";
import { orderedPicks } from "@/components/run/ClipPicker";
import { posterUrlOf } from "@/lib/poster";
import ValidationBanner from "./ValidationBanner";
import Sidebar, { presetsOf, type SideTab } from "./Sidebar";
import Toolbar from "./Toolbar";
import { showToast, useHwToast } from "./hwToast";
import { useEditorState, type EditorState } from "./useEditorState";
import { useRunValues } from "./useRunValues";
import { type View } from "./layout";
import {
  NODE_LIBRARY,
  SCRIPT_TEMPLATE,
  WF_WORDS,
  ZOOM,
  addedWords,
  displayModelName,
  doneWords,
  metaLine,
  needsWords,
  outputNoun,
  payerWords,
  perOutput,
  placeBelow,
  runStatusOf,
  startedWords,
  zoomStep,
  PHONE_BOARD,
  PHONE_WORDS,
  focusView,
  fitPhone,
  openPhone,
  phoneToast,
  phoneZoomStep,
  type LibItem,
} from "./screenView";
import { PhoneAddSheet, PhoneMoreMenu, PhonePresetMenu, PhoneRunBar, PhoneSubBar, PhoneZoom } from "./PhoneParts";
import { useHideTabBar, usePushedStrip } from "@/components/shell/phoneSlots";
import PhoneList from "./PhoneList";
import { modelMenuOptions, twinCountsOf } from "@/components/playground/catalogView";
import { useModelFavourites } from "@/components/playground/useFavourites";
import { PHONE_QUERY } from "@/lib/useIsPhone";

type Obj = Record<string, unknown>;
const NO_PORTS: readonly string[] = [];
const pad3 = (n: number) => String(n).padStart(3, "0");
/** /workflows with no id: the phone's list screen (CHANGES phone §5), the desktop's first workflow */
function WorkflowsRoot() {
  const phone = useIsPhone();
  return phone ? <PhoneList /> : <FirstWorkflow />;
}

/** /workflows with no id: the sidebar's first workflow (Yours, else System) */
function FirstWorkflow() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    getLibrary({ nodes: true })
      .then((lib) => {
        // the phone shows the list (the first paint reads "desktop" until the media query is read)
        if (!on || window.matchMedia(PHONE_QUERY).matches) return;
        const first = lib.workflows[0] ?? lib.builtins[0];
        if (first) router.replace(`/workflows/${encodeURIComponent(first.ref)}`);
        else router.replace("/workflows/new");
      })
      .catch((e: unknown) => on && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      on = false;
    };
  }, [router]);
  return <div className="hw-screen">{err && <div className="hw-missing">{err}</div>}</div>;
}

export default function Editor({ id, model, llm = null, advanced = false, preset, run }: { id: string | null; model: string | null; llm?: string | null; advanced?: boolean; preset?: string | null; run?: boolean }) {
  if (id === null) return <WorkflowsRoot />;
  return <Screen id={id} model={model} llm={llm} advanced={advanced} presetParam={preset ?? null} runParam={!!run} />;
}

/** the clock, every 30 s (a finished run's status stays on the toolbar for half an hour) */
function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function useBalance(): { usd: number; text: string } | null {
  const { meta } = useKeyMeta();
  const bal = useAtlasBalances();
  const active = meta?.active?.id;
  useEffect(() => {
    if (active) loadAtlasBalancesIfStale();
  }, [active]);
  const b = active ? bal.byId[active] : undefined;
  return b && b.ok ? { usd: b.balance, text: fmtUsd(b.balance) } : null;
}

/** the paid steps as the popover's lines name them, and which one is billed on the clip's seconds */
function lineStepsOf(st: EditorState): LineStep[] {
  const out: LineStep[] = [];
  for (const s of st.def.steps) {
    if (s.kind === "llm") {
      const idm = selectorValue(s, "model") ?? st.defaultLlm;
      out.push({ key: s.key, kind: s.kind, name: st.llm?.getLlmModel(idm)?.name ?? "LLM" });
    } else if (s.kind === "model") {
      const idm = selectorValue(s, "model");
      const e = idm ? (st.catalog.all?.find((x) => x.id === idm) ?? st.catalog.curated.find((x) => x.id === idm)) : null;
      const dur = s.with?.duration;
      const bySeconds = (typeof dur === "string" && dur.startsWith("$")) || (dur === undefined && typeof (s.with?.budget as Obj | undefined)?.duration === "number");
      out.push({ key: s.key, kind: s.kind, name: e ? displayModelName(e.name) : (s.title ?? "Model"), bySeconds });
    } else if (s.kind === "gpu") {
      out.push({ key: s.key, kind: s.kind, name: (s.title ?? "GPU").replace(/ swap$/, "") });
    }
  }
  return out;
}
/** the Measure max the clip input runs through (a longer clip sends this many seconds — trimmed first) */
function capOf(steps: readonly StepSpec[], mediaKey: string | null, inputMax: number | undefined): number | null {
  if (!mediaKey) return null;
  const m = steps.find((s) => s.kind === "measure" && s.with?.video === `$inputs.${mediaKey}`);
  const v = m?.with?.maxSeconds;
  return typeof v === "number" && v > 0 ? v : inputMax && inputMax > 0 ? inputMax : null;
}

function Screen({ id, model, llm, advanced, presetParam, runParam }: { id: string; model: string | null; llm: string | null; advanced: boolean; presetParam: string | null; runParam: boolean }) {
  const st = useEditorState({ id, model, llm, advanced });
  const phone = useIsPhone();
  const router = useRouter();
  const toastNow = useHwToast();
  const readOnly = st.meta.readOnly;
  const system = !!st.meta.system;
  /** the open workflow's ref as the library, the presets and the run route name it */
  const openRef = st.meta.id ?? (st.meta.system ? `builtin:${st.meta.system}` : st.meta.ref);

  // ── the screen's own state ──
  const [sideOpen, setSideOpen] = useState(true);
  const [tab, setTab] = useState<SideTab>("wf");
  const [view, setView] = useState<View>({ x: 0, y: 0, k: ZOOM.default });
  const [userView, setUserView] = useState(false);
  // another workflow opened in the same screen: its own first look (fit to view)
  const [seenId, setSeenId] = useState(id);
  if (seenId !== id) {
    setSeenId(id);
    setUserView(false);
  }
  const [popOpen, setPopOpen] = useState(false);
  const [inputsOpen, setInputsOpen] = useState(false);
  const [presetDialog, setPresetDialog] = useState(false);
  const [added, setAdded] = useState(0);
  const pools: PickerPools = usePickerPools();
  // the phone (design/handoff-phone-2026-10-12 CHANGES §5): no sidebar (the list is its own screen), the sheets and
  // menus of the editor's own
  const [phoneSheet, setPhoneSheet] = useState<null | "add">(null);
  const [presetMenu, setPresetMenu] = useState(false);
  const [moreMenu, setMoreMenu] = useState(false);
  // the sidebar's open / closed state per viewer (a convenience — never needed)
  useEffect(() => {
    try {
      // read after mount (the server render has no storage): a remembered hidden sidebar
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (window.localStorage.getItem("rs.wf.side") === "0") setSideOpen(false);
    } catch {
      /* storage off */
    }
  }, []);
  const toggleSide = () => {
    setSideOpen((o) => {
      try {
        window.localStorage.setItem("rs.wf.side", o ? "0" : "1");
      } catch {
        /* storage off */
      }
      return !o;
    });
  };

  // ── presets and values ──
  const presets: PresetCard[] = useMemo(() => (st.lib && openRef ? presetsOf({ ref: openRef, id: st.meta.id, slug: st.def.slug ?? null }, st.lib.presets) : []), [st.lib, openRef, st.meta.id, st.def.slug]);
  const rv = useRunValues({ inputs: st.def.inputs, presets, workflowRef: openRef, presetParam, onSaved: st.actions.reloadLib, onDropped: st.actions.dropPreset, onRenamed: st.actions.renamePresetHere, characters: st.characters });

  // ── the hand-off (a "Run again", a "Send to Run") and ?run=1: the popover opens ──
  const sheet = useRunSheet();
  const [ranParam, setRanParam] = useState(false);
  useEffect(() => {
    if (st.status !== "ready") return;
    // the hand-off lives in an external store (useRunSheet): taken here, once, when this workflow is ready
    const h = runSheet.takeHandoff(id);
    if (h) {
      if (h.presetId) rv.pick(h.presetId);
      if (h.values) rv.give(h.values);
      const media = mediaInputOf(st.def);
      if (media && h.items?.length) {
        const clips: PoolClip[] = h.items.flatMap((it) => (typeof it[media.key] === "string" ? [{ id: `gen:${it[media.key] as string}`, source: "History" as const, thumb: null, url: it[media.key] as string, seconds: null }] : []));
        pools.give(clips);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setInputsOpen(true);
      }
      setPopOpen(true);
      return;
    }
    if (runParam && !ranParam) {
      setRanParam(true);
      setPopOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.status, id, sheet.handoff, runParam]);

  // ── the catalogs' words ──
  const names: Names = useMemo(
    () => ({
      model: (mid) => st.catalog.all?.find((e) => e.id === mid) ?? st.catalog.curated.find((e) => e.id === mid) ?? null,
      llm: (lid) => {
        const m = st.llm?.getLlmModel(lid ?? st.defaultLlm);
        return m ? { name: m.name } : null;
      },
    }),
    [st.catalog, st.llm, st.defaultLlm],
  );
  const llmCallUsd = useMemo(() => (st.llm ? st.llm.estimateLlmUsd(st.defaultLlm).usd : null), [st.llm, st.defaultLlm]);
  // AR4 (2026-10-24): the model menus list the user's favourites first; a twin's line needs the whole catalog's twins
  const fav = useModelFavourites();
  const catalogTwins = useMemo(() => (st.catalog.all ? twinCountsOf(st.catalog.all) : undefined), [st.catalog.all]);
  const noun = outputNoun(st.def, names);
  const meta = metaLine(perOutput(st.meta.estimate, st.def.steps, noun), payerWords(st.meta.estimate));

  // ── the run on the board: the toolbar's status, Stop, the end toast ──
  const [pending, setPending] = useState<{ id: string; total: number } | null>(null);
  const r = st.run;
  if (pending && r && r.id === pending.id) setPending(null);
  const now = useNow();
  const recent = !!r && (!isTerminalRun(r.status) || (!!r.finishedAt && now - new Date(r.finishedAt).getTime() < 30 * 60_000));
  const writingIds = Object.keys(st.writing);
  const status = writingIds.length ? { t: "writing" as const } : pending ? { t: "running" as const, done: 0, total: pending.total } : recent ? runStatusOf(r) : null;
  // each node's own count (a batch: its children's steps) while the run is on the board
  const counts = useNodeCounts(recent ? r : null, st.def, "clip");
  const live = !!pending || (!!r && !isTerminalRun(r.status));
  const failedIds = useMemo(() => {
    if (!r) return [];
    const short = r.id.replace(/-/g, "").slice(0, 4);
    if (r.children?.length) return r.children.filter((c) => c.status === "failed").map((c) => `${short}/c-${pad3(c.itemIndex + 1)}`);
    return r.status === "failed" ? [short] : [];
  }, [r]);
  const watched = useRef<{ id: string; status: string } | null>(null);
  useEffect(() => {
    if (!r) return;
    const w = watched.current;
    if (w && w.id === r.id && !isTerminalRun(w.status) && r.status === "done") {
      const total = r.counts.items ?? (r.children?.length || 1);
      showToast(doneWords(total));
    }
    watched.current = { id: r.id, status: r.status };
  }, [r]);

  // ── the view ──
  const boardSize = () => {
    const el = document.querySelector<HTMLElement>(".hw-board");
    return { w: el?.clientWidth ?? 390, h: el?.clientHeight ?? 792 };
  };
  /** the phone: zoom to a node (the first tap — fields are under 44 px until then), at 100 % */
  const focusNode = (nid: string, k = 1) => {
    const n = st.nodes.find((x) => x.id === nid);
    if (!n) return;
    setUserView(true);
    setView(focusView({ x: n.x, y: n.y, w: n.w, h: n.box.h }, boardSize(), k));
  };
  const onNodeTap = (nid: string) => {
    setPresetMenu(false);
    setMoreMenu(false);
    if (st.selected === nid) {
      st.actions.select(null);
      return;
    }
    st.actions.select(nid);
    focusNode(nid);
  };
  const fitAll = () => {
    setUserView(true);
    setView(fitPhone(st.nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.box.h })), boardSize()));
  };
  const zoom = (dir: 1 | -1) => {
    setUserView(true);
    const { w, h: bh } = boardSize();
    // the phone zooms about the visible area's centre (under the sub-bar, over the run bar)
    const h = phone ? 2 * PHONE_BOARD.sub + (bh - PHONE_BOARD.sub - PHONE_BOARD.bar) : bh;
    setView((v) => {
      const k = phone ? phoneZoomStep(v.k, dir) : zoomStep(v.k, dir);
      const f = k / v.k;
      // about the board's centre
      return { k, x: w / 2 - (w / 2 - v.x) * f, y: h / 2 - (h / 2 - v.y) * f };
    });
  };

  // ── a node from the library: below the graph (or where it was dropped), the toast ──
  const addFromLibrary = (item: LibItem, at?: { x: number; y: number }) => {
    if (readOnly) return;
    const m = item.make;
    if (m.kind === "output") {
      if (st.nodes.some((n) => n.id === OUT_ID)) {
        st.actions.goto(OUT_ID);
        return;
      }
    }
    const pos = at ?? placeBelow(st.nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.box.h })), added);
    setAdded((k) => k + 1);
    switch (m.kind) {
      case "input":
        st.actions.addNode({ kind: "input", type: m.type, label: item.name, at: pos });
        break;
      case "character":
        st.actions.addNode({ kind: "character", at: pos });
        break;
      case "llm":
        st.actions.addNode({ kind: "llm", model: st.defaultLlm, with: { model: st.defaultLlm }, at: pos });
        break;
      case "model":
      case "upscale":
        st.actions.addNode({ kind: "model", model: m.model, at: pos });
        break;
      case "script":
        st.actions.addNode({ kind: "script", with: SCRIPT_TEMPLATE(), at: pos });
        break;
      case "output":
        st.actions.addNode({ kind: "output", at: pos });
        break;
    }
    showToast(addedWords(item.name));
    if (phone) {
      setPhoneSheet(null);
      setUserView(true);
      setView(focusView({ x: pos.x, y: pos.y, w: 220, h: 160 }, boardSize(), 1));
      return;
    }
    if (!at) {
      // bring it into view
      const el = document.querySelector<HTMLElement>(".hw-board");
      const w = el?.clientWidth ?? 1000;
      const h = el?.clientHeight ?? 700;
      setUserView(true);
      setView((v) => {
        const sx = pos.x * v.k + v.x;
        const sy = pos.y * v.k + v.y;
        if (sx > 20 && sx < w - 240 && sy > 20 && sy < h - 140) return v;
        return { ...v, x: Math.round(w / 2 - (pos.x + 110) * v.k), y: Math.round(h * 0.6 - pos.y * v.k) };
      });
    }
  };

  // ── Run: one run over the picks (copied in, trimmed to the cap), the toast, the toolbar's state ──
  const media = mediaInputOf(st.def);
  const cap = capOf(st.def.steps, media?.key ?? null, media?.maxSeconds);
  const startRun = async (picks: PoolClip[]) => {
    setPopOpen(false);
    setInputsOpen(false);
    const runId = crypto.randomUUID();
    const n = media ? picks.length : 1;
    showToast(startedWords(n, media ? "clip" : noun));
    setPending({ id: runId, total: n });
    st.actions.watchRun(runId);
    if (phone) {
      const m = st.def.steps.filter((x) => x.kind === "model" || x.kind === "gpu").pop();
      if (m) focusNode(`st:${m.key}`, PHONE_BOARD.open);
    }
    try {
      let ref = openRef;
      if (st.dirty) {
        const sv = await st.actions.saveNow({ quiet: true });
        if (!sv.ok || !sv.ref) throw new Error("The workflow is not saved — the board says why.");
        ref = sv.ref;
      }
      if (!ref) throw new Error("The workflow is not saved yet.");
      const engine = engineOf(st.def.inputs, rv.values);
      const inputs: Obj = { ...engine };
      if (rv.preset) for (const i of st.def.inputs) if (!(i.key in inputs) && i.key !== media?.key) inputs[i.key] = null;
      let items: Obj[] | undefined;
      if (media) {
        delete inputs[media.key];
        // a Trending pick and a Saved one (SV1 — the same trending reel) are copied by their trending id
        const tr = picks.filter((c) => (c.source === "Trending" || c.source === "Saved") && c.trendingId && !c.url).map((c) => c.trendingId!);
        const copied = tr.length ? await copyTrending(tr) : new Map<string, { url: string; seconds: number | null }>();
        const files = picks.map((c) => {
          const got = c.trendingId ? copied.get(c.trendingId) : undefined;
          return { url: c.url ?? got?.url ?? "", seconds: c.seconds ?? got?.seconds ?? null };
        });
        if (files.some((f) => !f.url)) throw new Error("A clip is not on our storage yet.");
        // a clip over the graph's cap is cut to its first seconds (the Measure step refuses a longer one)
        const sent = await inLanes(files, 4, async (f) => (cap && f.seconds !== null && f.seconds > cap + 0.05 && cap <= 30 ? trimClip(f.url, cap) : f.url));
        items = sent.map((url) => ({ [media.key]: url }));
      }
      const people = st.def.inputs.find((i) => i.type === "list" && i.item === "character");
      const cid = people && Array.isArray(rv.values[people.key]) ? ((rv.values[people.key] as Obj[])[0]?.characterId as string | undefined) : undefined;
      await runWorkflow(ref, { id: runId, inputs, ...(items ? { items } : {}), ...(rv.preset ? { presetId: rv.preset.id } : {}), ...(cid ? { characterId: cid } : {}) });
    } catch (e) {
      setPending(null);
      if (e instanceof WorkflowsApiError && e.status === 428) {
        runSheet.close();
        // PK1: the run route names the providers without a key — open the first one's key dialog
        const p = providerOf(e.missing?.[0]);
        if (p) openProviderKeyDialog(p, { add: true, activate: true });
      }
      toast({ kind: "err", title: "Not run", detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const stop = async () => {
    const rid = r?.id ?? pending?.id;
    if (!rid) return;
    try {
      await cancelRun(rid);
      setPending(null);
      showToast(WF_WORDS.toastStopped);
    } catch (e) {
      toast({ kind: "err", title: "Not stopped", detail: e instanceof Error ? e.message : String(e) });
    }
  };

  // ── Save preset / Save as preset ──
  const savePresetNow = () => {
    if (rv.preset) void rv.save();
    else setPresetDialog(true);
  };

  // ── keys ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (!!t.closest("input,textarea,select") || t.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!readOnly) void st.actions.saveNow();
        return;
      }
      if (e.key === "Escape") {
        if (presetDialog || document.querySelector(".rs-modal-ov, .st-wf")) return;
        if (typing) return t!.blur();
        // Esc closes the popover first (open point 16), then the selection
        if (popOpen) {
          setPopOpen(false);
          setInputsOpen(false);
          return;
        }
        st.actions.select(null);
        st.actions.selectWire(null);
        return;
      }
      if (typing) return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.actions.redo();
        else st.actions.undo();
        return;
      }
      // Delete removes the selected node of a workflow of the user's (§8.4 — a system workflow is read-only)
      const onBoard = !t || t === document.body || !!t.closest(".we-canvas");
      if ((e.key === "Backspace" || e.key === "Delete") && !readOnly && !system && onBoard) {
        if (st.selectedWire) {
          e.preventDefault();
          st.actions.removeWire(st.selectedWire);
        } else if (st.selected && st.selected !== OUT_ID) {
          e.preventDefault();
          st.actions.removeNode(st.selected);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st.actions, st.selected, st.selectedWire, readOnly, system, popOpen, presetDialog]);

  const onAct = (a: ProblemAct) => {
    switch (a.t) {
      case "goto":
      case "pick":
        st.actions.goto(a.node);
        break;
      case "addInput":
        st.actions.addInputFor(a.type, a.item, a.to);
        break;
      case "removeWire":
        st.actions.removeWire(a.wire);
        break;
      case "setModel":
        void st.actions.pickModel(a.step, a.model);
        break;
    }
  };

  // ── the popover's data ──
  const { meta: keyMeta, states: keyStates } = useKeyMeta();
  const balance = useBalance();
  const allOutfits = useWardrobe("outfit", true).items;
  const outfits = allOutfits;
  const lineSteps = useMemo(() => lineStepsOf(st), [st]);
  // a missing wire: the popover's needs line (open point 11) — "Needs a prompt. Run waits until it’s wired."
  const firstProblem = st.problems[0] ?? null;
  const blockedWire = firstProblem ? (firstProblem.port && ["unwired", "empty", "nothing"].includes(firstProblem.kind) ? needsWords(firstProblem.port) : firstProblem.text) : null;
  const shownName = st.def.name;

  // ── what the nodes' fields need (NodeFields.tsx) ──
  const firstPick = orderedPicks(pools)[0];
  const llmOptions = useMemo(() => (st.llm ? st.llm.listLlmModels().map((m) => ({ value: m.id, label: m.name })) : []), [st.llm]);
  const env: NodeEnv = {
    readOnly,
    phone,
    values: rv.values,
    setValue: rv.setValue,
    setWith: st.actions.setWith,
    stepOf: (k) => st.def.steps.find((x) => x.key === k),
    characters: st.characters ?? [],
    outfits: allOutfits,
    openInputs: () => {
      setPopOpen(true);
      setInputsOpen(true);
    },
    firstPick: firstPick ? (firstPick.thumb && firstPick.source !== "Trending" && firstPick.source !== "Saved" ? firstPick.thumb : firstPick.url ? posterUrlOf(firstPick.url) : firstPick.thumb) : null,
    openFinder: (kind, url, onPick, forLabel) => {
      openLibrary({ for: forLabel, folder: kind === "background" ? "backgrounds" : "outfits", current: url, onPick });
    },
    llmOptions: (() => {
      // the current pick stays in the list even when it is not one of the curated
      return llmOptions;
    })(),
    modelOptions: (stepKey) => {
      const s = st.def.steps.find((x) => x.key === stepKey);
      const mid = s ? selectorValue(s, "model") : null;
      const cur = mid ? (st.catalog.all?.find((e) => e.id === mid) ?? st.catalog.curated.find((e) => e.id === mid)) : null;
      const kind = cur?.kind ?? "video";
      const list = [...st.catalog.curated, ...(st.catalog.all ?? [])].filter((e, i, a) => e.kind === kind && e.task !== "tools" && a.findIndex((x) => x.id === e.id) === i);
      if (cur && !list.some((e) => e.id === cur.id)) list.unshift(cur);
      // AR4: the user's favourites first (★), then the important set, then the rest; a twin's "for" line under its name
      return modelMenuOptions(list, { favourites: fav.ids, twins: catalogTwins, label: (n) => n.replace(/([A-Za-z0-9])-(?=\d|[A-Z])/g, "$1 ") });
    },
    pickModel: (k, mid) => void st.actions.pickModel(k, mid),
    addScriptPort: st.actions.addScriptPort,
  };
  // the phone's pushed strip: back · the name · the badge · + (Add a node) · ⋯ (More); the tab bar hidden (a task screen)
  const strip = useMemo(
    () =>
      phone
        ? {
            title: shownName,
            back: "/workflows",
            meta: system ? WF_WORDS.badgeSystem : WF_WORDS.badgeYours,
            actions: (
              <>
                <button type="button" className={`hl-p44 hw-pact${phoneSheet === "add" ? " on" : ""}`} aria-label={PHONE_WORDS.addNode} onClick={() => setPhoneSheet("add")}>
                  <span className="v">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                      <path d="M12 5v14 M5 12h14" />
                    </svg>
                  </span>
                </button>
                <button type="button" className={`hl-p44 hw-pact${moreMenu ? " on" : ""}`} aria-label={PHONE_WORDS.more} onClick={() => setMoreMenu((o) => !o)}>
                  <span className="v">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                      <circle cx="5" cy="12" r="1.8" />
                      <circle cx="12" cy="12" r="1.8" />
                      <circle cx="19" cy="12" r="1.8" />
                    </svg>
                  </span>
                </button>
              </>
            ),
          }
        : null,
    [phone, shownName, system, phoneSheet, moreMenu],
  );
  usePushedStrip(strip);
  useHideTabBar(phone);
  // the phone opens on a state's subject: a script the agent writes, a node that failed (CHANGES phone §5 "Board view")
  const focused = useRef<string | null>(null);
  const failedNode = phone ? [...counts.entries()].find(([, v]) => v.state === "failed" && v.errors.length)?.[0] ?? null : null;
  const runningNode = phone && live ? [...counts.entries()].filter(([k, v]) => k.startsWith("st:") && v.state === "running").map(([k]) => k).pop() ?? null : null;
  const target = phone ? (Object.keys(st.writing)[0] ?? failedNode ?? (runningNode ? `${runningNode}@run` : null)) : null;
  useEffect(() => {
    if (!target || focused.current === target) return;
    // a run on the board: its running model node at 62 % (its counts and the next node's on screen); else at 100 %
    // (on the next frame: the node's place is the laid-out one)
    const raf = requestAnimationFrame(() => {
      focused.current = target;
      if (target.endsWith("@run")) focusNode(target.slice(0, -4), PHONE_BOARD.open);
      else focusNode(target);
    });
    return () => cancelAnimationFrame(raf);
    // the node's place is read when the target appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  const writingOf = (nid: string): NodeWriting => st.writing[nid] ?? null;
  const freshOf = (nid: string): readonly string[] => st.fresh[nid] ?? NO_PORTS;
  if (st.status === "missing")
    return (
      <div className="hw-screen">
        <div className="hw-missing">
          <span>{st.loadError ?? "No workflow here."}</span>
          <Link href="/workflows">All workflows</Link>
        </div>
      </div>
    );

  const popover = popOpen && st.status === "ready" && (
    <RunPopover
      name={shownName}
      wfRef={openRef}
      def={st.def}
      preset={rv.preset ? { id: rv.preset.id, name: rv.preset.name } : null}
      edited={rv.edited}
      values={rv.values}
      setValue={rv.setValue}
      pools={pools}
      inputsOpen={inputsOpen}
      setInputsOpen={setInputsOpen}
      lineSteps={lineSteps}
      capSeconds={cap}
      blockedWire={blockedWire}
      characters={st.characters ?? []}
      outfits={outfits}
      keySaved={keyMeta ? keyMeta.set : null}
      keyStates={keyStates}
      balance={balance}
      onSavePreset={savePresetNow}
      onRun={(picks) => void startRun(picks)}
      phone={phone}
      onClose={() => {
        setPopOpen(false);
        setInputsOpen(false);
      }}
    />
  );
  const words = presetSaveWords(st.def.inputs, []);
  const presetDialogEl = presetDialog && (
    <PresetDialog
      hairline
      initialName={st.def.name}
      count={words.count}
      rest=""
      foot={RS_WORDS.presetFoot(words.saved, words.total)}
      onCancel={() => setPresetDialog(false)}
      onSave={(nm) => {
        setPresetDialog(false);
        void rv.save(nm);
      }}
    />
  );

  if (phone)
    return (
      <div className={`hw-screen phone${system ? " sys" : ""}`}>
        <div className="hw-boardwrap">
          <NodeEnvProvider value={env}>
            <Canvas
              key={id}
              st={st}
              banner={null}
              view={view}
              setView={setView}
              userView={userView}
              setUserView={setUserView}
              nodeRun={(nid) => counts.get(nid) ?? null}
              writingOf={writingOf}
              freshOf={freshOf}
              phone
              onNodeTap={onNodeTap}
              opener={(rects) => openPhone(rects)}
              onTap={() => {
                setPresetMenu(false);
                setMoreMenu(false);
              }}
            />
          </NodeEnvProvider>
        </div>
        <PhoneSubBar
          presets={presets}
          preset={rv.preset ? { id: rv.preset.id, name: rv.preset.name } : null}
          edited={rv.edited}
          menuOpen={presetMenu}
          onMenu={() => setPresetMenu((o) => !o)}
          status={status}
          meta={meta}
          onSavePreset={() => void rv.save()}
        />
        <PhoneZoom k={view.k} onZoom={zoom} onFit={fitAll} hidden={!!toastNow} />
        <PhoneRunBar
          live={live}
          failedIds={status?.t === "failed" ? failedIds : []}
          runDisabled={st.status !== "ready"}
          onStop={() => void stop()}
          onRun={() => {
            st.actions.select(null);
            setPresetMenu(false);
            setMoreMenu(false);
            setPopOpen(true);
          }}
        />
        {toastNow && (
          <div key={toastNow.at} className="hw-toast phone" role="status">
            {phoneToast(toastNow.text)}
          </div>
        )}
        {presetMenu && (
          <PhonePresetMenu
            presets={presets}
            current={rv.preset?.id ?? null}
            onClose={() => setPresetMenu(false)}
            onPick={(p) => {
              setPresetMenu(false);
              rv.pick(p.id);
              router.replace(`/workflows/${encodeURIComponent(id)}?preset=${encodeURIComponent(p.id)}`);
            }}
          />
        )}
        {moreMenu && (
          <PhoneMoreMenu
            system={system}
            onClose={() => setMoreMenu(false)}
            onCopy={async () => {
              const nid = await st.actions.duplicate();
              if (nid && !system) st.actions.reloadLib();
            }}
          />
        )}
        {phoneSheet === "add" && <PhoneAddSheet catalog={st.catalog.all} llmCallUsd={llmCallUsd} onClose={() => setPhoneSheet(null)} onAdd={(it) => addFromLibrary(it)} />}
        {popover}
        {presetDialogEl}
      </div>
    );

  return (
    <div className={`hw-screen${sideOpen ? "" : " noside"}${phone ? " phone" : ""}`}>
      {sideOpen && (
        <Sidebar
          tab={tab}
          setTab={setTab}
          lib={st.lib}
          openRef={openRef}
          presetId={rv.presetId}
          names={names}
          catalog={st.catalog}
          llmCallUsd={llmCallUsd}
          onOpen={(c: LibraryCard) => {
            st.actions.select(null);
            setPopOpen(false);
            router.push(`/workflows/${encodeURIComponent(c.ref)}`);
          }}
          onOpenPreset={(c, p) => {
            st.actions.select(null);
            setPopOpen(false);
            if (c.ref === openRef || c.id === openRef) rv.pick(p.id);
            router.push(`/workflows/${encodeURIComponent(c.ref)}?preset=${encodeURIComponent(p.id)}`);
          }}
          onRenamePreset={(p, n) => void rv.rename(p, n)}
          onDeletePreset={(p) => void rv.remove(p)}
          onAdd={(it) => addFromLibrary(it)}
          newMenu={{
            onBlank: () => router.push("/workflows/new"),
            onModel: (mid) => router.push(`/workflows/new?model=${encodeURIComponent(mid)}`),
            onImport: (f) =>
              void f
                .text()
                .then((txt) => importWorkflow(txt))
                .then((out) => router.push(`/workflows/${out.id}`))
                .catch((e: unknown) => toast({ kind: "err", title: "Not imported", detail: e instanceof Error ? e.message : String(e) })),
          }}
        />
      )}
      <Toolbar
        sideOpen={sideOpen}
        onToggleSide={toggleSide}
        name={shownName}
        system={system}
        presets={presets}
        preset={rv.preset ? { id: rv.preset.id, name: rv.preset.name } : null}
        edited={rv.edited}
        onPickPreset={(p) => {
          rv.pick(p.id);
          router.replace(`/workflows/${encodeURIComponent(id)}?preset=${encodeURIComponent(p.id)}`);
        }}
        onSavePreset={() => void rv.save()}
        meta={meta}
        status={status}
        failedIds={failedIds}
        onCopyIds={() => {
          void navigator.clipboard?.writeText(failedIds.join(" ")).catch(() => {});
        }}
        onCopy={async () => {
          const nid = await st.actions.duplicate();
          if (nid && !system) st.actions.reloadLib();
        }}
        zoom={view.k}
        onZoom={zoom}
        live={live}
        onStop={() => void stop()}
        onRun={() => {
          st.actions.select(null);
          setPopOpen((o) => !o);
        }}
        runDisabled={st.status !== "ready"}
        popover={popover}
      />
      <div className="hw-boardwrap">
        <NodeEnvProvider value={env}>
        <Canvas
          key={id}
          st={st}
          banner={<ValidationBanner banner={st.banner} onAct={onAct} onClose={st.actions.clearBanner} />}
          view={view}
          setView={setView}
          userView={userView}
          setUserView={setUserView}
          nodeRun={(nid) => counts.get(nid) ?? null}
          writingOf={writingOf}
          freshOf={freshOf}
          onTap={() => {
            if (popOpen) {
              setPopOpen(false);
              setInputsOpen(false);
            }
          }}
          onDropNode={(itemId, at) => {
            const item = NODE_LIBRARY.flatMap((g) => g.items).find((x) => x.id === itemId);
            if (item) addFromLibrary(item, at);
          }}
        />
        </NodeEnvProvider>
      </div>
      {toastNow && (
        <div key={toastNow.at} className="hw-toast" role="status">
          {toastNow.text}
        </div>
      )}
      {presetDialogEl}
    </div>
  );
}
