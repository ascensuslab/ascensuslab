"use client";

// The tools as engines (CSW3, 2026-12-01 — the Character swap handoff, section 6): what each tool's bar holds (kept per
// Studio in the browser), its one button, the tries it makes and where a result goes next.
//   Keyframe        a reel in; Take this frame = POST /api/blueprints/frame (free, our server, full size): a try kept in
//                   the browser (no run). The reel stays for the next one.
//   Cut-out, Depth  a picture in; one model's one-step run on the person's Atlas key, stamped as this morning's helper
//                   (params.studio = { page: "helper", tool, model, input }) — a try of this Studio's Your tries.
//   Prompt   this morning's useHelper (pictures and a reel, the template, her look, your note, the model).
// The Next targets: Use in Character swap · Use as a picture (the plain model used last, Seedream 5.5 Edit if none; a
// depth map first, as img1) · Use as the prompt (in the template's place for Neon's words, else the whole prompt; ⌘Z
// brings the old text back) · Depth map / Cut-out (that tool with the picture in).
// CSW2 × CSW3: the tool's place is a bar place (lib/studio/source.ts, `useBarPlace`): Keyframe takes a reel, Cut-out and
// Depth map a picture (a reel or a carousel gives the picture its tile shows), Neon pictures or a reel. A frame keeps its
// reel (./frameSource.ts): its tag's "Pick another frame" opens the bar's frame picker on that reel, at that time (CSW8).
// DT1: Draw (../draw/useDraw.ts): a picture in, marks drawn on it; Save = the marked copy uploaded (free, no run), a try
// kept in the browser like Keyframe's.
// ED1: Edit (../edit/useEdit.tsx): a picture or a video in, the Lightbox's retouch on it; Save as new = a new output (free,
// no run), a try kept in the browser like Draw's.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { readModelInfo } from "@/lib/models/readInfo";
import type { ModelInfoAnswer } from "@/lib/models/types";
import type { CharacterWithAssets } from "@/lib/characters";
import { CHARACTER_SWAP, isCharacterSwap } from "@/lib/studio/characterSwap";
import { isDescribeEngine } from "@/lib/studio/describeEngine";
import { toolStampOf, type ToolStamp } from "@/lib/studio/helperTools";
import type { HelperStamp } from "@/lib/studio/helper";
import { SAM_CUTOUT_MODEL, SAM_CUTOUT_USD } from "@/lib/studio/samCutout";
import { SAM_PROMPT_MAX, samPromptFor } from "@/lib/characterSwap/templates";
import { startVideoSwap } from "../swapVideo/useSwapVideo";
import { picUsed, type StudioDraft, type StudioKind, type StudioPic } from "@/lib/studio/play";
import { modelAccepts, pictureAccepts, reelAccepts, type BarPlace } from "@/lib/studio/source";
import {
  FALLBACK_PLAIN, FRAME_TRIES_MAX, framePic, originOf, IMAGE_TOOL_SPEC, LAST_PLAIN_KEY, TOOL_NAME, TOOL_PRICE, isToolEngine, promptWithWords, readFrameTries, toolId, toolKeyOf,
  type FrameTry, type ToolKey,
} from "@/lib/studio/tools";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { startCall } from "../calls";
import { openSession } from "@/lib/studio/session";
import type { StudioTry } from "../useStudioRuns";
import { useBarPlace } from "../source/useBar";
import { readJson, writeJson } from "./store";
// CSW7: the tools' inputs and frames kept per account
import { readKept, useKeeper, writeKept } from "../keep/useKept";
import { rememberReel, reelOfFrame, type FrameReel } from "./frameSource";
import { buildToolInputs, useEstimate } from "./toolInputs";
import { useHelper } from "./useHelper";
import { useToolViews, type ToolView } from "./useToolViews";
import { useDraw } from "../draw/useDraw";
import { drawPic } from "@/lib/studio/draw";
import { useEdit } from "../edit/useEdit";
import { editPic } from "@/lib/studio/edit";

type ImageKey = "cutout" | "depth";
type ToolsDraft = {
  v: 1;
  /** 12-02 (the owner: "make sam3 default"): kept after SAM 3 became the default; a draft kept before it (Bria
   *  remembered) opens on SAM 3 once */
  sam?: 1;
  keyframe: { reel: StudioPic | null };
  /** samPrompt: what SAM 3 cuts out, as typed ("" / absent = her gender's word) */
  cutout: { model: string; input: StudioPic | null; samPrompt?: string };
  depth: { model: string; input: StudioPic | null };
};
const NEW: ToolsDraft = {
  v: 1,
  sam: 1,
  keyframe: { reel: null },
  cutout: { model: IMAGE_TOOL_SPEC.cutout.models[0].id, input: null },
  depth: { model: IMAGE_TOOL_SPEC.depth.models[0].id, input: null },
};
const DRAFT_KEY = (k: StudioKind) => `studio-tools:v1:${k}`;
const FRAMES_KEY = (k: StudioKind) => `studio-tools:frames:v1:${k}`;

const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//.test(v);
function readPic(v: unknown, kind: "image" | "video"): StudioPic | null {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  if (!o || !isUrl(o.url)) return null;
  return { url: o.url, kind, label: typeof o.label === "string" ? o.label.slice(0, 120) : "", from: typeof o.from === "string" ? o.from.slice(0, 120) : "", ...originOf(o.origin) };
}
function readToolsDraft(v: unknown): ToolsDraft {
  const o = v && typeof v === "object" ? (v as Record<string, Record<string, unknown> | undefined>) : null;
  if (!o) return NEW;
  const model = (k: ImageKey) => {
    const m = o[k]?.model;
    const kept = k !== "cutout" || (o as { sam?: unknown }).sam === 1;
    return kept && IMAGE_TOOL_SPEC[k].models.some((x) => x.id === m) ? (m as string) : IMAGE_TOOL_SPEC[k].models[0].id;
  };
  return {
    v: 1,
    sam: 1,
    keyframe: { reel: readPic(o.keyframe?.reel, "video") },
    cutout: {
      model: model("cutout"),
      input: readPic(o.cutout?.input, "image"),
      ...(typeof o.cutout?.samPrompt === "string" ? { samPrompt: o.cutout.samPrompt.slice(0, SAM_PROMPT_MAX) } : {}),
    },
    depth: { model: model("depth"), input: readPic(o.depth?.input, "image") },
  };
}

export function useTools(o: {
  studio: StudioKind;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  characters: CharacterWithAssets[] | null;
  /** the page's tries (the tool runs among them are read here) */
  tries: readonly StudioTry[];
  add: (t: StudioTry) => void;
  /** the try on show (null = none picked) and the way to pick one (null puts none: Edit's stage shows) */
  sel: string | null;
  select: (id: string | null) => void;
}) {
  const { studio, draft, setDraft, add, select } = o;
  const who = useKeeper();
  const key = toolKeyOf(draft?.model);
  const [td, setTdState] = useState<ToolsDraft>(NEW);
  // Keyframe: where the reel is (the bar's playhead), its length, a frame being taken
  const [at, setAt] = useState(0);
  const [len, setLen] = useState(0);
  const [busy, setBusy] = useState(false);
  const [frames, setFramesState] = useState<FrameTry[]>([]);
  useEffect(() => {
    queueMicrotask(() => {
      setTdState(readToolsDraft(readKept(DRAFT_KEY(studio), who)));
      setFramesState(readFrameTries(readKept(FRAMES_KEY(studio), who)));
    });
  }, [studio, who]);
  const setTd = useCallback(
    (f: (d: ToolsDraft) => ToolsDraft) =>
      setTdState((d) => {
        const n = f(d);
        writeKept(DRAFT_KEY(studio), who, n);
        return n;
      }),
    [studio, who],
  );
  const addFrame = useCallback(
    (f: FrameTry) =>
      setFramesState((l) => {
        const n = [f, ...l].slice(0, FRAME_TRIES_MAX);
        writeKept(FRAMES_KEY(studio), who, n);
        return n;
      }),
    [studio, who],
  );

  // the plain model used last (Use as a picture / as the prompt go back to it)
  const draftModel = draft?.model;
  useEffect(() => {
    if (draftModel && !isToolEngine(draftModel) && !draftModel.startsWith("custom:") && !isCharacterSwap(draftModel) && !isDescribeEngine(draftModel)) {
      writeJson(LAST_PLAIN_KEY, draftModel);
    }
  }, [draftModel]);
  const lastPlain = () => {
    const m = readJson(LAST_PLAIN_KEY);
    return typeof m === "string" && m && !isToolEngine(m) && !m.startsWith("custom:") && !isCharacterSwap(m) && !isDescribeEngine(m) ? m : FALLBACK_PLAIN;
  };

  // ── Draw (DT1) ──
  const draw = useDraw({ studio, who, select });

  // ── Edit (ED1) ──
  const edit = useEdit({ studio, who, on: key === "edit", sel: o.sel, select });

  // ── Prompt: this morning's helper ──
  const helper = useHelper(studio, { characters: o.characters, characterId: draft?.characterId ?? null, show: () => {} });

  // ── Cut-out, Depth map: the model's schema, the inputs, the price ──
  const imageKey: ImageKey | null = key === "cutout" || key === "depth" ? key : null;
  // SAM 3 (12-02): its own two-step run (SAM's mask, then the free mask cut), not the one-model run
  const sam = imageKey === "cutout" && td.cutout.model === SAM_CUTOUT_MODEL;
  const imageModel = imageKey && !sam ? td[imageKey].model : null;
  // what SAM 3 cuts out by default: the picked character's gender ("woman" / "man"), "person" with none
  const samDefault = samPromptFor(o.characters?.find((c) => c.id === draft?.characterId)?.gender);
  const samPrompt = td.cutout.samPrompt?.trim() || samDefault;
  const [info, setInfo] = useState<{ id: string; a: ModelInfoAnswer | null; err: string | null } | null>(null);
  useEffect(() => {
    if (!imageModel) return;
    let live = true;
    readModelInfo(imageModel)
      .then((a) => live && setInfo({ id: imageModel, a, err: null }))
      .catch((e: unknown) => live && setInfo({ id: imageModel, a: null, err: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [imageModel]);
  const model = info && info.id === imageModel ? (info.a?.model ?? null) : null;
  const imageInput = imageKey ? td[imageKey].input : null;
  const built = useMemo(() => (model && imageInput ? buildToolInputs(model.fields, [{ url: imageInput.url, kind: "image" }]) : null), [model, imageInput]);
  const estimate = useEstimate(built?.ok && model ? JSON.stringify({ model: model.id, inputs: built.inputs }) : "");

  // ── the tries the tools made ──
  const [errs, setErrs] = useState<Record<string, string>>({});
  const runIds = useMemo(() => o.tries.filter((t) => t.tool && t.tool !== "keyframe" && !errs[t.id]).map((t) => t.id), [o.tries, errs]);
  const views = useToolViews(runIds);
  const frameTries = useMemo<StudioTry[]>(() => frames.map((f) => ({ id: f.id, at: f.at, model: toolId("keyframe"), template: null, original: null, tool: "keyframe", session: f.session ?? null })), [frames]);
  const frameById = useMemo(() => new Map(frames.map((f) => [f.id, f] as const)), [frames]);
  /** a tool try's state: its run read back, or the reason it was not sent */
  const viewOf = (id: string): ToolView | undefined => (errs[id] ? { id, status: "failed", url: null, text: null, error: errs[id], input: null, helper: null } : views[id]);

  // ── the bar's places ──
  const setReel = useCallback((p: StudioPic | null, at0 = 0) => {
    if (p && p.kind !== "video") return toast({ kind: "err", title: "Not added", detail: "Keyframe takes a reel. Put a picture in Cut-out or Depth map." });
    setTd((d) => ({ ...d, keyframe: { reel: p ? { url: p.url, kind: "video", label: p.label, from: p.from, ...originOf(p.origin) } : null } }));
    setAt(Math.max(0, at0));
  }, [setTd]);
  const setInput = useCallback((k: ImageKey, p: StudioPic | null) => {
    if (p && p.kind !== "image") return toast({ kind: "err", title: "Not added", detail: `${TOOL_NAME[k]} takes a picture. Take a frame of the reel in Keyframe first.` });
    setTd((d) => ({ ...d, [k]: { ...d[k], input: p ? { url: p.url, kind: "image", label: p.label, from: p.from, ...originOf(p.origin) } : null } }));
  }, [setTd]);
  const setModel = useCallback((k: ImageKey, id: string) => setTd((d) => ({ ...d, [k]: { ...d[k], model: id } })), [setTd]);
  /** what SAM 3 cuts out, as typed ("" = her gender's word) */
  const setSamPrompt = useCallback((v: string) => setTd((d) => ({ ...d, cutout: { ...d.cutout, samPrompt: v.slice(0, SAM_PROMPT_MAX) } })), [setTd]);

  /** the tool's place in the bar (CSW2's contract: what a drag, + on a tile, Upload or a file lands in); null = no tool */
  const place: BarPlace | null = !key
    ? null
    : key === "keyframe"
      ? { id: "tool-keyframe", order: 0, accepts: reelAccepts("Keyframe takes a frame out of a reel: drop a reel here."), put: (p) => setReel(p) }
      : key === "neon"
        ? { id: "tool-neon", order: 0, accepts: modelAccepts({ name: TOOL_NAME.neon, any: true, video: true }), put: (p) => helper.addPics([p]) }
        : key === "draw"
          ? draw.place
          : key === "edit"
            ? edit.place
            : { id: `tool-${key}`, order: 0, accepts: pictureAccepts(), put: (p) => setInput(key, p) };
  /** a drag the tool's place takes is on (it draws "Drop it here") */
  const ready = useBarPlace(place);

  const busyRef = useRef(false);

  const take = async () => {
    const reel = td.keyframe.reel;
    if (!reel || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const time = at;
    try {
      const r = await fetch("/api/blueprints/frame", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: reel.url, at: Math.max(0, time) }) });
      const a = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !a.url) return toast({ kind: "err", title: "No frame", detail: a.error ?? `The server answered ${r.status}.` });
      const f: FrameTry = { id: `frame:${crypto.randomUUID()}`, at: Date.now(), url: a.url, reel: { url: reel.url, label: reel.label, from: reel.from, ...originOf(reel.origin) }, time, length: len, session: openSession() };
      addFrame(f);
      rememberReel(f.url, f.reel, time);
      select(f.id);
    } catch (e) {
      toast({ kind: "err", title: "No frame", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const runSam = async (input: StudioPic) => {
    const id = crypto.randomUUID();
    add({ id, at: Date.now(), model: toolId("cutout"), template: null, original: null, tool: "cutout" });
    select(id);
    const no = await startVideoSwap(
      {
        id,
        inputs: { image: input.url, samPrompt },
        note: `Studio · ${TOOL_NAME.cutout} · SAM 3 · ${samPrompt}`.slice(0, 200),
        studio: toolStampOf(IMAGE_TOOL_SPEC.cutout, SAM_CUTOUT_MODEL, input.url, samPrompt, input.origin) as unknown as Record<string, unknown>,
      },
      "/api/studio/cutout",
    );
    if (no) setErrs((m) => ({ ...m, [id]: no.why }));
  };

  const runImage = async (k: ImageKey) => {
    const spec = IMAGE_TOOL_SPEC[k];
    const input = td[k].input;
    if (!input) return toast({ kind: "err", title: "Not sent", detail: "Add a picture first." });
    if (k === "cutout" && sam) return runSam(input);
    if (!model) return toast({ kind: "err", title: "Not sent", detail: info?.err ?? "The model is still loading." });
    if (!built?.ok) return toast({ kind: "err", title: "Not sent", detail: built?.error ?? "The picture does not fit this model." });
    const id = crypto.randomUUID();
    add({ id, at: Date.now(), model: toolId(k), template: null, original: null, tool: k });
    select(id);
    const name = spec.models.find((m) => m.id === model.id)?.name ?? model.name;
    const why = await startCall(
      {
        definition: modelDefinition(model, { advanced: true }),
        inputs: built.inputs,
        id,
        note: `Studio · ${TOOL_NAME[k]} · ${name}`.slice(0, 200),
        stamp: { model: model.id, provider: "atlas" },
        studio: toolStampOf(spec, model.id, input.url, undefined, input.origin) as unknown as Record<string, unknown>,
      },
      "atlas",
    );
    if (why) setErrs((m) => ({ ...m, [id]: why }));
  };

  const write = () =>
    helper.write(
      (id) => {
        add({ id, at: Date.now(), model: toolId("neon"), template: null, original: null, tool: "neon" });
        select(id);
      },
      (id, why) => setErrs((m) => ({ ...m, [id]: why })),
    );

  /** the tool's one black button */
  const press = () => {
    if (key === "keyframe") return void take();
    if (key === "cutout" || key === "depth") return void runImage(key);
    if (key === "neon") return void write();
    if (key === "draw") return void draw.save();
    if (key === "edit") return void edit.save();
  };
  /** why the button is off (null = on) */
  const blocked: string | null =
    key === "keyframe" ? (!td.keyframe.reel ? "Add a reel first." : busy ? "Taking the frame…" : null)
    : imageKey ? (!imageInput ? "Add a picture first." : sam ? null : !model ? (info?.err ?? "The model is still loading.") : built && !built.ok ? built.error : null)
    : key === "draw" ? draw.blocked
    : key === "edit" ? edit.blocked
    : key === "neon" ? (!helper.entry ? (helper.llms ? "Pick a model that sees pictures." : "The models are still loading.") : helper.refusal ?? (!helper.filled.trim() ? "The template is empty: pick one or write it." : helper.missing))
    : null;
  /** the button's price ("Free", "$0.02", "≈ $0.05") */
  const price = key === "keyframe" || key === "draw" || key === "edit" ? "Free" : imageKey ? usdShort(sam ? SAM_CUTOUT_USD : (estimate ?? TOOL_PRICE[imageKey])) : key === "neon" ? `≈ ${usdShort(helper.estimate || TOOL_PRICE.neon)}` : "";

  // ── where a result goes next ──
  const [undo, setUndo] = useState<{ before: string; words: string } | null>(null);
  const useInSwap = (pic: StudioPic) => {
    setDraft((d) => ({ ...d, model: CHARACTER_SWAP, pictures: [picUsed(pic, true), ...d.pictures.filter((p) => p.url !== pic.url)] }));
    toast({ kind: "ok", title: "Character swap, with this picture", detail: "Pick her if she is not picked, then Generate." });
  };
  const useAsPicture = (pic: StudioPic, first: boolean) => {
    const m = lastPlain();
    setDraft((d) => {
      const rest = d.pictures.filter((p) => p.url !== pic.url);
      const had = d.pictures.find((p) => p.url === pic.url);
      const one = had ? picUsed(had, true) : pic;
      return { ...d, model: m, pictures: first ? [one, ...rest] : had ? d.pictures.map((p) => (p.url === pic.url ? one : p)) : [...d.pictures, one] };
    });
  };
  const useAsPrompt = (words: string) => {
    if (!draft) return;
    const m = lastPlain();
    const prompt = promptWithWords(draft.prompt, words, undo?.words ?? null);
    setUndo({ before: draft.prompt, words: words.trim() });
    setDraft((d) => ({ ...d, model: m, prompt }));
    toast({ kind: "ok", title: "The words are in the prompt", detail: "Marked in the text. ⌘Z brings the old text back." });
  };
  const undoPrompt = () => {
    if (!undo) return false;
    const before = undo.before;
    setDraft((d) => ({ ...d, prompt: before }));
    setUndo(null);
    return true;
  };
  /** a finished tool try as the picture it gives (a frame, a cut-out, a depth map), for a drag into the bar; Neon: none */
  const picOf = (id: string, no: number | null): StudioPic | null => {
    const f = frameById.get(id);
    if (f) return framePic(f, no);
    const d = draw.byId.get(id);
    if (d) return drawPic(d, no);
    const ed = edit.byId.get(id);
    if (ed) return editPic(ed, no);
    const v = viewOf(id);
    if (v?.status !== "done" || !v.url || !v.input) return null;
    return { url: v.url, kind: "image", label: v.input.tool === "depth" ? "Depth map" : "Cut-out", from: no ? `Try ${no}` : TOOL_NAME[v.input.tool === "depth" ? "depth" : "cutout"] };
  };
  /** a "Frame …" picture's reel and time, when known (CSW8: its tag's "Pick another frame" opens the bar's frame picker
   *  on that reel, at that time) */
  const frameReel = (pic: StudioPic): FrameReel | null => {
    if (!/^Frame\b/.test(pic.label)) return null;
    const f = frames.find((x) => x.url === pic.url);
    return f ? { reel: { url: f.reel.url, kind: "video", label: f.reel.label, from: f.reel.from }, at: f.time } : reelOfFrame(pic.url);
  };
  const openTool = (k: ToolKey, pic: StudioPic) => {
    if (k === "keyframe") setReel(pic);
    else if (k === "neon") helper.addPics([pic]);
    else if (k === "draw") draw.setInput(pic);
    else if (k === "edit") void edit.setInput(pic);
    else setInput(k, pic);
    setDraft((d) => ({ ...d, model: toolId(k) }));
  };
  /** A Cut-out / Depth map / Prompt try's Use again (ToolTry's; TB1: its row in the running-jobs tray too): what it was
   *  made from back in the tool's bar — its picture and model (SAM 3's words), the Prompt tool's template, pictures and
   *  note (`callId`: its answer read back from that call). false = the try does not hold what was sent. */
  const againOf = (v: { input: ToolStamp | null; helper: HelperStamp | null }, from: string, callId?: string): boolean => {
    if (v.input) {
      openTool(v.input.tool, { url: v.input.input.url, kind: "image", label: "Picture", from });
      setModel(v.input.tool, v.input.model);
      if (v.input.tool === "cutout" && v.input.samPrompt) setSamPrompt(v.input.samPrompt);
      return true;
    }
    if (v.helper) {
      helper.restore(v.helper, callId);
      openTool("neon", v.helper.pictures[0] ?? { url: "", kind: "image", label: "", from: "" });
      return true;
    }
    return false;
  };

  return {
    key, td, setReel, setInput, setModel, setSamPrompt, sam, samPrompt, samDefault, place, ready, helper,
    at, setAt, len, setLen, busy,
    model, estimate, press, blocked, price,
    views, viewOf, frameTries, frameById, errs, draw, edit,
    marked: undo?.words ?? null, undoPrompt, clearMark: () => setUndo(null),
    useInSwap, useAsPicture, useAsPrompt, openTool, againOf, picOf, frameReel,
  };
}
export type ToolsApi = ReturnType<typeof useTools>;

/** "$0.02", "$0.002" */
export function usdShort(v: number): string {
  if (v >= 1) return `$${v.toFixed(2)}`;
  const s = v.toFixed(3).replace(/0$/, "");
  return `$${s}`;
}
