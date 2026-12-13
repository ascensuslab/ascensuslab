"use client";
// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): Seedance creative's bar — its settings in the draft
// (draft.settings[SC_ENGINE]), the clip (the bar's one video: Neon watches it, Seedance never gets it), her references
// (hers, the bar's picks over them), the labelled products / props / scene, Seedance 2.5's own settings (its Atlas
// schema, as a plain model's rows), and the two presses:
//   Write     ONE run of the system workflow "Seedance creative · prompt" (/api/studio/seedance-creative; page
//             "sc-step", so it is no try of the strip) — read back until it settles, its prompt into the bar
//   Generate  ONE plain Seedance 2.5 Reference-to-video try (run-definition, as a plain model's Generate) with the
//             prompt in the bar and @Image1..N in his manifest's order — a try of the strip like every engine's (the
//             owner, 12-12: "you're just adding an engine"). The Output side is the Studio's own: nothing here reads tries.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { readModelInfo } from "@/lib/models/readInfo";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import { buildStudioInputs } from "@/lib/studio/studioInputs";
import { WorkflowsApiError, getRunViews, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { picUsed, sentSettings, stampOf, studioDefaults, studioStarts, type StudioDraft, type StudioPic, type StudioTemplate, type StudioValue } from "@/lib/studio/play";
import { templateStampOf } from "@/lib/studio/templatePrompts";
import { sentOfInputs, type SentView } from "@/lib/studio/sentView";
import { appTagOf, normalizeTags } from "@/lib/studio/tags";
import { SEEDANCE_MIN_DURATION_S } from "@/lib/seedance/creativeEngine/manifest";
import type { CharacterWithAssets } from "@/lib/characters";
import type { CatalogModel } from "@/lib/models/types";
import { SC_CLIP_MAX_S, SC_NEON, SC_VIDEO_MODEL, scWriteUsd, type ScItemRole } from "@/lib/seedanceCreative/model";
import {
  SC_ENGINE, SC_HER_KEYS, SC_HER_NAMES, SC_NAME, checkPrompt, scBindingOf, scBoxPrompt, scCondenseOf, scLengthOf, generateBlocked, herDefaults, herOf, itemsFor, lookOf, missingLine, readScSettings, scManifestOf, scRequestOf, scSentPrompt, scSettingsValue, scTagRefs, sentImages, setHerPick, tagOfUrl, writeBlocked,
  type ScHerKey, type ScItem, type ScSettings,
} from "@/lib/studio/seedanceCreative";
import type { NewTry } from "../useStudioRuns";
import { startVideoSwap } from "../swapVideo/useSwapVideo";
import { useLlms } from "../useMakerPick";

const PRICE_PAUSE_MS = 400;
const POLL_MS = 3_000;
const POLL_LIMIT_MS = 8 * 60_000;
/** what a click on an empty place picks for: one of her four, or a new labelled picture of that kind */
export type ScPickFor = ScHerKey | ScItem["role"];

export function useSeedanceCreative(opts: {
  on: boolean;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  character: CharacterWithAssets | null;
  /** a file's size and length as the page read it (useMediaSize); undefined = still reading */
  sizeOf: (url: string) => { w: number; h: number; seconds: number | null } | null | undefined;
  /** the strip's own: a try sent now, the one on show, a try that failed at once */
  add: (t: NewTry) => void;
  select: (id: string) => void;
  failed: (id: string, why: string) => void;
  /** EP1: the prompt templates as read (the try's stamp: whether the box still holds the picked one's text) */
  templates: readonly StudioTemplate[] | null;
}) {
  const { on, draft, setDraft, character, add, select, failed, templates } = opts;
  const settings = useMemo(() => readScSettings(draft?.settings[SC_ENGINE]), [draft?.settings]);
  const setSettings = useCallback(
    (f: (s: ScSettings) => ScSettings) => setDraft((d) => ({ ...d, settings: { ...d.settings, [SC_ENGINE]: scSettingsValue(f(readScSettings(d.settings[SC_ENGINE]))) } })),
    [setDraft],
  );
  const characterId = draft?.characterId ?? null;

  // ── the clip: the bar's one video ──
  const clipUrl = draft?.pictures.find((p) => p.kind === "video")?.url ?? null;
  const clipRead = clipUrl ? opts.sizeOf(clipUrl) : null;
  /** its length is still being read */
  const clipReading = !!clipUrl && clipRead === undefined;
  const clipSeconds = clipRead?.seconds ?? null;
  const clipW = clipRead?.w ?? 0;
  const clipH = clipRead?.h ?? 0;
  const clip = useMemo(() => (clipUrl ? { url: clipUrl, seconds: clipSeconds, ...(clipW && clipH ? { width: clipW, height: clipH } : {}) } : null), [clipUrl, clipSeconds, clipW, clipH]);
  /** a new clip replaces the one in the bar (her pictures and the products are kept in the engine's settings) */
  const setClip = useCallback((p: StudioPic | null) => setDraft((d) => ({ ...d, pictures: p ? [picUsed(p, true)] : [] })), [setDraft]);

  // ── her references and the labelled pictures ──
  const own = useMemo(() => herDefaults(character), [character]);
  const her = useMemo(() => herOf(settings, characterId, own), [settings, characterId, own]);
  const items = useMemo(() => itemsFor(settings, characterId), [settings, characterId]);
  const setHer = useCallback((k: ScHerKey, v: string | null | undefined) => setSettings((s) => setHerPick(s, characterId, k, v)), [setSettings, characterId]);
  /** the bar replaced or took out this one of hers (↶ puts hers back) */
  const picked = useCallback((k: ScHerKey) => !!characterId && settings.herFor === characterId && settings.her[k] !== undefined, [characterId, settings.herFor, settings.her]);
  const addItem = useCallback(
    (role: ScItem["role"], pic: StudioPic) =>
      setSettings((s) => {
        const kept = itemsFor(s, characterId);
        if (kept.some((i) => i.url === pic.url && i.role === role)) return s;
        // her extras are hers: they need her picked (herFor) to stay
        return { ...s, items: [...kept, { role, url: pic.url, label: "" }], ...(role === "extra" && s.herFor !== (characterId ?? "") ? { her: {}, herFor: characterId ?? "" } : {}) };
      }),
    [setSettings, characterId],
  );
  const removeItem = useCallback((url: string, role: ScItem["role"]) => setSettings((s) => ({ ...s, items: s.items.filter((i) => !(i.url === url && i.role === role)) })), [setSettings]);
  const nameItem = useCallback((url: string, role: ScItem["role"], label: string) => setSettings((s) => ({ ...s, items: s.items.map((i) => (i.url === url && i.role === role ? { ...i, label } : i)) })), [setSettings]);
  /** the place a click on an empty tile asked for: the next + on the right lands there */
  const [pickFor, setPickFor] = useState<ScPickFor | null>(null);
  /** a picture let go over a place (`spot` = its tile's: "face", "product" …), else the clicked place's, else hers → more
   *  of her, any other → a product */
  const put = useCallback(
    (pic: StudioPic, spot?: string | null) => {
      const to = (spot as ScPickFor | null | undefined) || pickFor || (pic.her ? "extra" : "product");
      setPickFor(null);
      // HFD3: her list's plain place — a Library picture is her outfit (while she has none)
      if (to === "extra" && pic.from === "Library" && !her.outfit) return setHer("outfit", pic.url);
      if ((SC_HER_KEYS as readonly string[]).includes(to)) setHer(to as ScHerKey, pic.url);
      else addItem(to as ScItem["role"], pic);
    },
    [pickFor, her.outfit, setHer, addItem],
  );
  /** HFD3: one of her suggested pictures taken out (↶ on her add place puts them back) */
  const removedOwn = SC_HER_KEYS.some((k) => !!own[k] && !her[k]);
  const restoreOwn = useCallback(
    () => setSettings((s) => ({ ...s, her: Object.fromEntries(Object.entries(s.her).filter(([, v]) => v !== "")) })),
    [setSettings],
  );

  // ── his manifest: the tags on the tiles, the order Seedance gets ──
  const look = useMemo(() => lookOf(character), [character]);
  const manifest = useMemo(() => scManifestOf(scBindingOf({ her, items, look })), [her, items, look]);
  const tagOf = useCallback((url: string | null | undefined) => tagOfUrl(manifest, url), [manifest]);
  const images = manifest?.images.length ?? 0;
  /** EP1: the prompt's chips and @ menu — every picture Seedance gets, with the tag its tile wears (img1 …) */
  const tagRefs = useMemo(() => scTagRefs(manifest), [manifest]);

  // ── Seedance 2.5's own settings: its Atlas schema's rows, as a plain model's ──
  const [info, setInfo] = useState<{ model: CatalogModel | null; err: string | null } | null>(null);
  useEffect(() => {
    if (!on || info?.model) return;
    let live = true;
    readModelInfo(SC_VIDEO_MODEL)
      .then((a) => live && setInfo({ model: a.model, err: null }))
      .catch((e: unknown) => live && setInfo({ model: null, err: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [on, info?.model]);
  const model0 = info?.model ?? null;
  const model = useMemo(() => (model0 ? { ...model0, fields: studioFieldsOf(model0.id, model0.fields, "video") } : null), [model0]);
  const fields = useMemo(() => model?.fields ?? [], [model]);
  // LS1: the Length on the bar IS Seedance's duration (Auto = the clip's length; shorter = Neon condenses the clip into
  // it, model.ts scLengthLine), so its row leaves Settings and is set once
  const durField = fields.find((f) => f.name === "duration" && !f.hidden) ?? null;
  const fallback = typeof durField?.default === "number" && durField.default > 0 ? durField.default : SEEDANCE_MIN_DURATION_S;
  const ownLength = settings.params.duration;
  const length = useMemo(() => (durField ? scLengthOf(ownLength, !clipUrl ? false : clipReading ? undefined : clipSeconds, fallback) : null), [durField, ownLength, clipUrl, clipReading, clipSeconds, fallback]);
  /** LS2: the tag under the Length while Neon condenses the clip */
  const condensed = useMemo(() => scCondenseOf(clipSeconds, length), [clipSeconds, length]);
  const lengthField = useMemo(() => (durField && length ? { ...durField, kind: "slider" as const, options: undefined, min: length.min, max: length.max, step: 1 } : null), [durField, length]);
  const set = useMemo(() => {
    const out: Record<string, StudioValue> = { ...studioStarts(fields, "video"), ...settings.params };
    if (length?.seconds != null) out.duration = length.seconds;
    else if (length) delete out.duration;
    return out;
  }, [fields, settings.params, length]);
  const formValues = useMemo<Record<string, FieldValue>>(() => (model ? { ...initialValues(model.fields), ...studioDefaults(model.fields), ...set } : {}), [model, set]);
  const panel0 = model ? panelOf(model, formValues) : null;
  const panel = panel0 ? { ...panel0, settings: panel0.settings.filter((r) => r.field.name !== "duration") } : null;
  const sent = model ? sentSettings(model.fields, set, null, "video") : { settings: {}, waiting: false };
  const setParam = useCallback(
    (name: string, v: FieldValue) =>
      setSettings((s) => {
        const params: Record<string, StudioValue> = { ...s.params };
        if (v === null || v === "" || Array.isArray(v)) delete params[name];
        else params[name] = v as StudioValue;
        return { ...s, params };
      }),
    [setSettings],
  );
  const seconds = typeof sent.settings.duration === "number" && sent.settings.duration > 0 ? sent.settings.duration : null;
  const ratio = typeof sent.settings.ratio === "string" ? sent.settings.ratio : null;

  // ── Write: Neon watches the clip and writes the prompt ──
  const writing = !!settings.writing;
  const writeWhy = writeBlocked({ clip, reading: clipReading, her, images, writing, extras: items.filter((i) => i.role === "extra").length });
  const llms = useLlms(on);
  const writeUsd = scWriteUsd({ seconds: clip?.seconds ?? null, images, pricing: llms?.find((m) => m.modelId === SC_NEON)?.pricing ?? null });
  const write = async () => {
    if (writeWhy) return toast({ kind: "err", title: "Not sent", detail: writeWhy });
    const request = scRequestOf({ clip, her, items, s: settings, look, duration: seconds, ratio });
    if (!request) return;
    const id = crypto.randomUUID();
    setSettings((s) => ({ ...s, writing: id }));
    const no = await startVideoSwap(
      {
        id,
        inputs: { request },
        ...(characterId ? { characterId } : {}),
        note: `Studio · ${SC_NAME} · the prompt`,
        // its own page: the write run is a step of the bar, never a try of the strip
        studio: { v: 1, page: "sc-step", model: SC_ENGINE },
      },
      "/api/studio/seedance-creative",
    );
    if (!no) return;
    setSettings((s) => (s.writing === id ? { ...s, writing: "" } : s));
    toast({ kind: "err", title: "Neon did not write", detail: no.why });
  };
  /** the write run read back until it settles (a page opened again picks up the one in flight) */
  const runId = settings.writing;
  const t0 = useRef<{ id: string; at: number } | null>(null);
  useEffect(() => {
    if (!on || !runId) return;
    if (t0.current?.id !== runId) t0.current = { id: runId, at: Date.now() };
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = (p: Partial<ScSettings>, bad?: string) => {
      setSettings((s) => (s.writing === runId ? { ...s, ...p, writing: "" } : s));
      if (bad) toast({ kind: "err", title: "Neon did not write", detail: bad });
    };
    const tick = async () => {
      const v = (await getRunViews([runId]).catch(() => ({})) as Record<string, import("@/lib/workflows/types").RunView>)[runId];
      if (!live) return;
      if (v?.status === "done") {
        const prompt = typeof v.outputs?.prompt === "string" ? v.outputs.prompt : "";
        // EP1: Neon's words in the box's tags; they are not a template's
        return prompt.trim() ? done({ prompt: scBoxPrompt(prompt), tpl: null }) : done({}, "Neon gave no prompt.");
      }
      if (v && (v.status === "failed" || v.status === "cancelled")) return done({}, v.steps.find((s) => s.error)?.error ?? v.error ?? "The run failed.");
      if (Date.now() - (t0.current?.at ?? Date.now()) > POLL_LIMIT_MS) return done({}, "Neon took too long. Press Write again.");
      timer = setTimeout(() => void tick(), POLL_MS);
    };
    timer = setTimeout(() => void tick(), POLL_MS);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [on, runId, setSettings]);

  // ── EP1: the prompt box — the Studio's own (composer/PromptFoot): the app's tags (@img1 = the tiles'), its Template
  //    button; his checker and Seedance read @Image1..N (scSentPrompt) ──
  const prompt = scBoxPrompt(settings.prompt);
  const wire = scSentPrompt(prompt);
  const setPrompt = useCallback((v: string) => setSettings((s) => ({ ...s, prompt: v, tpl: v.trim() ? s.tpl : null })), [setSettings]);
  /** a template picked (its text in the box), or none (the box kept); `keep` = a rename (the box kept) */
  const pickTemplate = useCallback(
    (t: StudioTemplate | null, keep?: boolean) => setSettings((s) => ({ ...s, tpl: t ? { id: t.id, name: t.name } : null, prompt: t && !keep ? normalizeTags(t.prompt) : s.prompt })),
    [setSettings],
  );

  // ── Generate: one plain Seedance 2.5 try ──
  const report = useMemo(() => checkPrompt(wire, manifest), [wire, manifest]);
  // (his words name @Image3; the box and the tiles say img3)
  const missing0 = missingLine(report, manifest);
  const missing = missing0 ? normalizeTags(missing0) : null;
  const sentMedia = useMemo(() => (manifest ? sentImages(manifest).map((m) => ({ url: m.url, kind: "image" as const })) : []), [manifest]);
  const blocked0 = !model ? (info?.err ?? "Reading Seedance 2.5.") : length?.waiting ? "Reading the clip's length." : generateBlocked({ prompt: wire, manifest, writing, report });
  const blocked = blocked0 && report?.unknownSlots.length ? normalizeTags(blocked0) : blocked0;
  // the price of the try, read a moment after its inputs change (free; Seedance bills by the second)
  const priced = model && manifest ? buildStudioInputs(model.fields, wire.trim() || "-", sent.settings, sentMedia) : null;
  // EP2: what Seedance gets from this press (the Inputs popup beside Generate): the prompt as it reads it, the pictures
  // in @Image order with their labels — never the clip
  const sentView: SentView | null =
    model && manifest
      ? (() => {
        const b = buildStudioInputs(model.fields, wire.trim(), sent.settings, sentMedia);
        return b.ok
          ? sentOfInputs({
            model: model.name,
            inputs: b.inputs,
            tags: new Map(tagRefs.map((r) => [r.url, r.tag])),
            fields: model.fields,
            labels: new Map(manifest.images.map((im) => [im.uri, im.label])),
            notes: ["The clip goes to Neon only (for Write), never to Seedance."],
          })
          : null;
      })()
      : null;
  const priceKey = priced?.ok && !length?.waiting ? JSON.stringify({ model: SC_VIDEO_MODEL, inputs: { ...priced.inputs, prompt: "-" } }) : "";
  const [usd, setUsd] = useState<number | null>(null);
  useEffect(() => {
    if (!on || !priceKey) return void queueMicrotask(() => setUsd(null));
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: priceKey });
        const b = (await res.json().catch(() => null)) as { estimate?: { usd?: number } | null } | null;
        const n = b?.estimate?.usd;
        setUsd(typeof n === "number" && n > 0 ? n : null);
      } catch {
        setUsd(null);
      }
    }, PRICE_PAUSE_MS);
    return () => clearTimeout(t);
  }, [on, priceKey]);

  const generate = async () => {
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (!draft || !model || !manifest) return;
    // EP1: Seedance gets @Image1..N; the stamp and the try keep the box's words (@img1), as a plain model's
    const text = wire.trim();
    const box = prompt.trim();
    const b = buildStudioInputs(model.fields, text, sent.settings, sentMedia);
    if (!b.ok) return toast({ kind: "err", title: "Not sent", detail: b.error });
    const id = crypto.randomUUID();
    // the stamp keeps her pictures as sent (her ★ may change later) and the prompt as sent
    const frozen: ScSettings = { ...settings, writing: "", herFor: characterId ?? "", her: Object.fromEntries(SC_HER_KEYS.map((k) => [k, her[k] ?? ""])), items };
    // the page's pictures = the clip alone (it opens again with the try; Seedance never got it)
    const { basedOn: _was, ...base } = stampOf(draft);
    void _was;
    // EP1: the template is the engine's own pick (the page's belongs to the plain models), stamped as a plain try's is
    const t = templateStampOf(box, settings.tpl, settings.tpl ? (templates?.find((x) => x.id === settings.tpl!.id) ?? null) : null);
    const stamp = { ...base, prompt: box, pictures: base.pictures.filter((p) => p.kind === "video"), settings: scSettingsValue(frozen), template: t.template, edited: t.edited, ...(t.basedOn ? { basedOn: t.basedOn } : {}) };
    add({ id, at: Date.now(), model: SC_ENGINE, template: t.template, ...(t.basedOn ? { basedOn: t.basedOn } : {}), ...(t.edited ? { edited: true } : {}), original: null, prompt: box, characterId, refs: sentMedia.map((m) => m.url) });
    select(id);
    try {
      const out = (await runDefinition({
        definition: modelDefinition(model, { advanced: true }),
        inputs: b.inputs,
        id,
        ...(characterId ? { characterId } : {}),
        note: `Studio · ${SC_NAME}`,
        stamp: { model: model.id, provider: "atlas" },
        studio: stamp as unknown as Record<string, unknown>,
      })) as RunStartAnswer;
      if (out.status === "failed" || out.status === "cancelled") failed(id, (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error ?? "The run failed.");
    } catch (e) {
      if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog("atlas");
      failed(id, e instanceof Error ? e.message : String(e));
    }
  };

  /** every picture of the bar for the Lightbox (the clip is the page's own) */
  const lbExtra = useMemo<StudioPic[]>(
    () => [
      ...SC_HER_KEYS.flatMap((k) => (her[k] ? [{ url: her[k]!, kind: "image" as const, label: SC_HER_NAMES[k], from: appTagOf(tagOf(her[k])) || "Her" }] : [])),
      ...items.map((i) => ({ url: i.url, kind: "image" as const, label: i.label || ROLE_NAMES[i.role], from: appTagOf(tagOf(i.url)) || ROLE_NAMES[i.role] })),
    ],
    [her, items, tagOf],
  );

  return {
    settings, setSettings, clip, setClip, clipMax: SC_CLIP_MAX_S, own, her, items, setHer, picked, removedOwn, restoreOwn, addItem, removeItem, nameItem, pickFor, setPickFor, put,
    manifest, tagOf, tagRefs, images, model, panel, formValues, sent, set, setParam, length, lengthField, condensed,
    prompt, setPrompt, pickTemplate, template: settings.tpl, sentView,
    writing, writeWhy, writeUsd, write, report, missing, blocked, usd, generate, lbExtra,
  };
}
export type ScApi = ReturnType<typeof useSeedanceCreative>;

/** a labelled picture's kind, as the bar names it */
export const ROLE_NAMES: Readonly<Record<ScItem["role"], string>> = { extra: "More of her", product: "Product", prop: "Prop", scene: "Scene" };
export const isItemRole = (x: string): x is ScItemRole => x === "product" || x === "prop" || x === "scene";
