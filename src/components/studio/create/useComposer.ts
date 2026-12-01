"use client";

// The composer's state and its one action (Create · Studio, 2026-12-01; the logic the Image and Video Studios had,
// StudioPlay before it): the draft kept per kind between visits, the model's schema read once, the pictures (ticked or
// left out, in order), the settings the model shows, the price read from the very inputs Generate sends, and Generate =
// the Playground's one-step run per try with the page stamped on it (src/lib/studio/play.ts). The prompt keeps the
// positional tags (@img1 / @vid1) and is written the model's way only at send time (src/lib/studio/tags.ts). The helper
// box rides along through `helperRef` (HelperLink): its part is stamped on a Generate and put back with a result's inputs.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { placeMedia, mediaFieldsOf } from "@/lib/blueprints/model";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { readModelInfo } from "@/lib/models/readInfo";
import type { FieldSpec, ModelInfoAnswer } from "@/lib/models/types";
import { runShortId } from "@/lib/displayIds";
import {
  autoDurationOf, withAutoDuration, characterOfMedia, newDraft, openedDraft, readDraft, SMART_DURATION, sentSettings, stampOf, studioAuto, studioDefaults,
  studioShown, studioShownSettings, studioNoteOf, picUsed, usedPictures, withPicture, LAST_STUDIO_KEY, STUDIO_DEFAULT_MODEL, STUDIO_PATH, studioKindOf,
  readStudioStamp, type StudioDraft, type StudioKind, type StudioPic, type StudioStamp,
} from "@/lib/studio/play";
import { readHelperStamp, type HelperStamp } from "@/lib/studio/helper";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import { fromOldTags, missingTags, tagsOf, toModelPrompt } from "@/lib/studio/tags";
import { WorkflowsApiError, getRun, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import { lowResOk } from "@/components/ui/lowResConfirm";
import { moved } from "@/components/ui/useReorder";
import { useMediaSize } from "@/components/studio/play/useMediaSize";
import { useStudioRuns } from "@/components/studio/play/useStudioRuns";
import { buildStudioInputs } from "@/components/studio/play/shared";

const storeKey = (k: StudioKind) => `studio-play:v1:${k}`;

/** a draft in the right Studio: a model of the other kind → this Studio's own; no reels in the picture Studio */
const fitKind = (d: StudioDraft, k: StudioKind, vids?: ReadonlySet<string>): StudioDraft =>
  studioKindOf(d.model, vids) === k ? d : { ...d, model: STUDIO_DEFAULT_MODEL[k], pictures: k === "image" ? d.pictures.filter((p) => p.kind === "image") : d.pictures };
function loadDraft(k: StudioKind, vids?: ReadonlySet<string>): StudioDraft {
  try {
    const raw = window.localStorage.getItem(storeKey(k));
    const d = raw ? readDraft(JSON.parse(raw)) : newDraft();
    return fitKind({ ...d, prompt: fromOldTags(d.prompt) }, k, vids);
  } catch {
    return fitKind(newDraft(), k, vids);
  }
}
function saveDraft(k: StudioKind, d: StudioDraft) {
  try {
    window.localStorage.setItem(storeKey(k), JSON.stringify(d));
  } catch {
    // a private window or full storage: the page lives for this visit only
  }
}
/** a run's inputs as a draft (its stamp; an older stamp's @Image1 tags as @img1) */
const draftOfRun = (v: { studio?: unknown; inputs?: unknown }, base: StudioDraft, model: string | null): StudioDraft | null => {
  const d = openedDraft({ studio: v.studio, inputs: v.inputs, model, characterId: null }, base);
  return d ? { ...d, prompt: fromOldTags(d.prompt) } : null;
};

/** what the model takes: whether a reel goes in at all, and whether it takes any file */
function takesOf(fields: readonly FieldSpec[]): { video: boolean; any: boolean } {
  const t = mediaFieldsOf(fields);
  return { video: t.some((f) => f.accept === undefined || f.accept === "any" || f.accept === "video"), any: t.length > 0 };
}

/** the helper box as the composer sees it (CreateStudio wires useHelper in): its part of a Generate's stamp, and a
 *  result's helper part put back (Use these inputs, a helper run opened from History) */
export type HelperLink = {
  snapshot: () => HelperStamp | null;
  restore: (h: HelperStamp | null, runId?: string) => void;
  back: () => void;
};

export function useComposer(studio: StudioKind, videoModels: readonly string[], helperRef?: RefObject<HelperLink | null>) {
  const router = useRouter();
  const vids = useMemo(() => new Set(videoModels), [videoModels]);
  const BASE = STUDIO_PATH[studio];
  const [draft, setDraftState] = useState<StudioDraft | null>(null);
  const setDraft = useCallback((f: (d: StudioDraft) => StudioDraft) => setDraftState((d) => (d ? f(d) : d)), []);
  /** the draft from before a "Use these inputs" (one step back) */
  const [before, setBefore] = useState<StudioDraft | null>(null);
  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
  const [info, setInfo] = useState<{ id: string; a: ModelInfoAnswer | null; err: string | null } | null>(null);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [sending, setSending] = useState(0);
  const runs = useStudioRuns("studio");

  // the draft as left last time, or a run opened again (?open=<run>, from History or another page)
  useEffect(() => {
    const base = loadDraft(studio, vids);
    try {
      window.localStorage.setItem(LAST_STUDIO_KEY, studio);
    } catch {
      /* no storage */
    }
    let open: string | null = null;
    let model: string | null = null;
    try {
      const q = new URLSearchParams(window.location.search);
      const id = (q.get("open") ?? "").trim();
      open = /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
      model = q.get("model");
    } catch {
      open = null;
    }
    queueMicrotask(() => setDraftState(base));
    if (!open) return;
    const runId = open;
    let away = false;
    getRun(runId)
      .then((v) => {
        // a helper call (Write the prompt) opens in the helper box
        const st = (v as { studio?: unknown }).studio;
        if (st && typeof st === "object" && (st as { page?: unknown }).page === "helper") {
          const h = readHelperStamp((st as { helper?: unknown }).helper);
          if (!h) throw new Error("That call does not hold what was sent.");
          helperRef?.current?.restore(h, runId);
          toast({ kind: "ok", title: `Opened call ${runShortId(runId)}`, detail: "In the helper box: its model, template, pictures and answer." });
          return;
        }
        const d = draftOfRun(v, base, model);
        if (!d) throw new Error("That try does not hold what was sent.");
        const k = studioKindOf(d.model, vids);
        if (k !== studio) {
          away = true;
          router.replace(`${STUDIO_PATH[k]}?open=${runId}${model ? `&model=${encodeURIComponent(model)}` : ""}`);
          return;
        }
        setDraftState(d);
        toast({ kind: "ok", title: `Opened try ${runShortId(runId)}`, detail: "Its model, prompt, pictures and settings. Nothing is spent until you press Generate." });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Not opened", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => !away && router.replace(BASE));
  }, [router, studio, BASE, vids, helperRef]);
  useEffect(() => {
    if (draft) saveDraft(studio, draft);
  }, [draft, studio]);

  useEffect(() => {
    fetchCharacters()
      .then(setCharacters)
      .catch(() => setCharacters([]));
  }, []);

  // ── the model's schema ──
  const modelId = draft?.model ?? null;
  useEffect(() => {
    if (!modelId) return;
    let live = true;
    readModelInfo(modelId)
      .then((a) => live && setInfo({ id: modelId, a, err: null }))
      .catch((e: unknown) => live && setInfo({ id: modelId, a: null, err: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [modelId]);
  const model0 = info && info.id === modelId ? info.a?.model ?? null : null;
  const model = useMemo(() => (model0 ? { ...model0, fields: studioFieldsOf(model0.id, model0.fields, model0.kind === "video" ? "video" : "image") } : null), [model0]);
  const infoErr = info && info.id === modelId ? info.err : null;
  const kind: StudioKind = model?.kind === "video" ? "video" : studio;

  // ── the pictures ──
  const pics = useMemo(() => draft?.pictures ?? [], [draft?.pictures]);
  const used = useMemo(() => usedPictures(pics), [pics]);
  const media = useMemo(() => used.map((p) => ({ url: p.url, kind: p.kind })), [used]);
  const tags = useMemo(() => tagsOf(pics), [pics]);
  const takes = model ? takesOf(model.fields) : { video: studio === "video", any: true };
  const allMedia = useMemo(() => pics.map((p) => ({ url: p.url, kind: p.kind })), [pics]);
  const sizes = useMediaSize(allMedia);

  /** why one more of these does not fit the model (null = it does) — e.g. "Grok Imagine Image 2.0 takes 5 pictures" */
  const noRoom = useCallback(
    (list: readonly StudioPic[]): string | null => {
      if (!model) return null;
      const p = placeMedia(model.fields, usedPictures(list).map((x) => ({ url: x.url, kind: x.kind })), false);
      return p.ok ? null : p.error;
    },
    [model],
  );
  /** a picture of a kind the model never takes (a reel for a picture model): greyed, with the reason */
  const refusedKind = useCallback((p: StudioPic): string | null => (p.kind === "video" && model && !takes.video ? `${model.name} takes pictures only.` : null), [model, takes.video]);
  // pictures the model has no room for are still added, left out (a tick tries again)
  const placed = useCallback(
    (cur: readonly StudioPic[], list: readonly StudioPic[], at: number | null) => {
      let next = [...cur];
      let why: string | null = null;
      let out = 0;
      let i = at;
      for (const pic of list) {
        if (next.some((p) => p.url === pic.url)) continue;
        const kindWhy = pic.kind === "video" && model && !takesOf(model.fields).video ? `${model.name} takes pictures only.` : null;
        const full = kindWhy ?? noRoom(withPicture(next, picUsed(pic, true), null) ?? next);
        if (full) (why = full), out++;
        const one = picUsed(pic, !full);
        if (i === null || i >= next.length) next = [...next, one];
        else (next = [...next.slice(0, i), one, ...next.slice(i)]), i++;
      }
      return { next, changed: next.length !== cur.length, why, out };
    },
    [model, noRoom],
  );
  /** pictures in (at the end, or before place `at`) */
  const addPics = useCallback(
    (list: readonly StudioPic[], at: number | null = null) => {
      const r = placed(draft?.pictures ?? [], list, at);
      if (!r.changed) return;
      if (r.why) toast({ kind: "ok", title: r.out > 1 ? `${r.out} added, left out` : "Added, left out", detail: `${r.why} Tick one to use it.` });
      setDraft((d) => ({ ...d, pictures: placed(d.pictures, list, at).next }));
    },
    [draft?.pictures, placed, setDraft],
  );
  const has = useCallback((url: string) => pics.some((p) => p.url === url), [pics]);
  /** a tick: in the try or left out (it stays in the grid either way); a refused tick says why */
  const toggleUse = (url: string) => {
    const p = pics.find((x) => x.url === url);
    if (!p) return;
    const on = !!p.off;
    const why = on ? (refusedKind(p) ?? noRoom(pics.map((x) => (x.url === url ? picUsed(x, true) : x)))) : null;
    if (why) return toast({ kind: "err", title: "Not ticked", detail: `${why} Untick another one first.` });
    setDraft((d) => ({ ...d, pictures: d.pictures.map((x) => (x.url === url ? picUsed(x, on) : x)) }));
  };
  const removePic = (url: string) => setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== url) }));
  const togglePic = (pic: StudioPic) => (has(pic.url) ? removePic(pic.url) : addPics([pic]));
  const movePic = (from: number, to: number) => setDraft((d) => ({ ...d, pictures: moved(d.pictures, from, to) }));

  // ── the settings the model shows, and what is sent ──
  const settings = useMemo(() => (draft && model ? studioShownSettings(model.fields, draft.settings[model.id] ?? {}, kind) : {}), [draft, model, kind]);
  const firstPic = used.find((p) => p.kind === "image");
  const firstSizeRead = firstPic ? sizes.get(firstPic.url) : null;
  const firstSize = firstSizeRead === undefined ? undefined : firstSizeRead ? { w: firstSizeRead.w, h: firstSizeRead.h } : null;
  // the length follows vid1 (read from the file in the browser)
  const refVideo = used.find((p) => p.kind === "video");
  const refRead = refVideo ? sizes.get(refVideo.url) : undefined;
  const refSeconds: number | null | undefined | false = !refVideo ? false : refRead === undefined ? undefined : (refRead?.seconds ?? null);
  const dur = useMemo(() => autoDurationOf(model?.kind === "video" ? model.fields : [], settings, refSeconds), [model, settings, refSeconds]);
  const formValues = useMemo<Record<string, FieldValue>>(() => (model ? { ...initialValues(model.fields), ...studioDefaults(model.fields), ...dur.shown } : {}), [model, dur.shown]);
  const panel0 = model ? panelOf(model, formValues) : null;
  const rows = panel0 ? withAutoDuration(panel0.settings.filter((r) => studioShown(r.field, kind)), dur) : [];
  const sent0 = model ? sentSettings(model.fields, dur.sent, firstSize, kind) : { settings: {}, waiting: false };
  const sent = model ? { ...sent0, settings: studioAuto(model.fields, sent0.settings, kind) } : sent0;
  const modelPrompt = model && draft ? toModelPrompt(draft.prompt, model.id, kind) : "";
  const built = model && draft ? buildStudioInputs(model.fields, modelPrompt, sent.settings, media) : null;
  const setSetting = useCallback(
    (name: string, v: FieldValue) =>
      setDraft((d) => {
        const cur = { ...(d.settings[d.model] ?? {}) };
        if (v === null || v === "" || Array.isArray(v)) delete cur[name];
        else cur[name] = v;
        return { ...d, settings: { ...d.settings, [d.model]: cur } };
      }),
    [setDraft],
  );

  // the price of one try, read again a moment after the inputs change (free)
  const builtKey = built?.ok && model && !dur.waiting ? JSON.stringify({ model: model.id, inputs: built.inputs }) : "";
  useEffect(() => {
    if (!builtKey) {
      queueMicrotask(() => setEstimate(null));
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: builtKey });
        const b = (await res.json().catch(() => null)) as { estimate?: { usd?: number } | null } | null;
        const usd = b?.estimate?.usd;
        setEstimate(typeof usd === "number" && usd > 0 ? usd : null);
      } catch {
        setEstimate(null);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [builtKey]);
  const tries = kind === "video" ? 1 : (draft?.tries ?? 1);
  const upTo = Number(formValues.duration) === SMART_DURATION;

  // ── Generate: one run per try ──
  const generate = async () => {
    if (!draft || sending) return;
    if (!model) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    if (!draft.prompt.trim()) return toast({ kind: "err", title: "Not sent", detail: "Write the prompt first." });
    const missing = missingTags(draft.prompt, tags);
    if (missing.length) return toast({ kind: "err", title: "Not sent", detail: `${missing.map((t) => `@${t}`).join(", ")}: no ticked picture has that number.` });
    if (sent.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading img1's size. Try again in a moment." });
    if (dur.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading the reel's length. Try again in a moment." });
    const b = buildStudioInputs(model.fields, modelPrompt, sent.settings, media);
    if (!b.ok) return toast({ kind: "err", title: "Not sent", detail: b.error });
    if (!(await lowResOk(model.fields, b.inputs, setSetting))) return;
    const guess = characterOfMedia(media.map((m) => m.url));
    const who = draft.characterId ?? (guess && characters?.some((c) => c.id === guess) ? guess : null);
    setSending(tries);
    // the helper's part goes with it when the helper wrote something
    const hs = helperRef?.current?.snapshot() ?? null;
    const stamp: StudioStamp = { ...stampOf(draft), ...(hs?.answer ? { helper: hs } : {}) };
    for (let i = 0; i < tries; i++) {
      const id = crypto.randomUUID();
      runs.add({ id, at: Date.now(), model: model.id, template: null, original: null });
      try {
        const out = (await runDefinition({
          definition: modelDefinition(model, { advanced: true }),
          inputs: b.inputs,
          id,
          ...(who ? { characterId: who } : {}),
          note: studioNoteOf(model.name),
          stamp: { model: model.id, provider: "atlas" },
          studio: stamp as unknown as Record<string, unknown>,
        })) as RunStartAnswer;
        if (out.status === "failed" || out.status === "cancelled") {
          const e = (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error;
          toast({ kind: "err", title: "The try failed", detail: e ?? "The run failed." });
        }
      } catch (e) {
        toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
        if (e instanceof WorkflowsApiError && e.status === 428) {
          openProviderKeyDialog("atlas");
          break;
        }
      } finally {
        setSending((x) => Math.max(0, x - 1));
      }
    }
    setSending(0);
  };
  // ⌘↵ generates from anywhere on the page
  const genRef = useRef(generate);
  useEffect(() => {
    genRef.current = generate;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void genRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── Use these inputs (the lightbox): the result's run fills the composer; the draft before it is one step back ──
  const tapped = useRef<string | null>(null);
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const fillFromRun = useCallback((runId: string) => {
    tapped.current = runId;
    getRun(runId)
      .then((v) => {
        const cur = draftRef.current;
        if (tapped.current !== runId || !cur) return;
        const d = draftOfRun(v, cur, null);
        if (!d) throw new Error("That result does not hold what was sent.");
        setBefore(cur);
        setDraftState(d);
        helperRef?.current?.restore(readStudioStamp((v as { studio?: unknown }).studio)?.helper ?? null);
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Its inputs were not read", detail: e instanceof Error ? e.message : String(e) }));
  }, [helperRef]);
  const backToDraft = () => {
    if (!before) return;
    setDraftState(before);
    setBefore(null);
    helperRef?.current?.back();
  };

  return {
    draft, setDraft, characters, model, infoErr, kind, pics, used, tags, takes, sizes, firstSize,
    settings, formValues, rows, built, estimate, tries, upTo, sending,
    addPics, has, toggleUse, removePic, togglePic, movePic, setSetting, refusedKind,
    generate, fillFromRun, before, backToDraft, runs,
  };
}
export type Composer = ReturnType<typeof useComposer>;
