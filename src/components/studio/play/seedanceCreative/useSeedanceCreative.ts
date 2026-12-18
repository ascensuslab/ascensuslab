"use client";
// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): Seedance creative's bar — its settings in the draft
// (draft.settings[SC_ENGINE]), the clip (the bar's one video: Neon watches it, Seedance never gets it), her references
// (hers, the bar's picks over them), the labelled products / props / scene, Seedance 2.5's own settings (its Atlas
// schema, as a plain model's rows), and the press.
// ET2 (2026-12-13, the owner: "seedance prompt is fully written with neon right so we just have to add stuff that neon
// needs to take into consideration and the style"): ONE press — Generate = ONE run of the system workflow "Seedance
// creative" (/api/studio/seedance-creative/video): Gemini 4 Neon watches the clip and writes the prompt, his checker
// checks it (one repair), Seedance 2.5 Reference-to-video makes the video with @Image1..N in his manifest's order — a
// try of the strip like every engine's (the owner, 12-12: "you're just adding an engine"). No prompt box, no Write, no
// template. The Output side is the Studio's own: nothing here reads tries.
// SC-1L (2026-12-14, docs/changes/2026-12-14-seedance-creative-one-list.md): one References list — every picture or video
// added besides hers is a plain reference (no products / props / scene, no names), the draft's sounds are references
// too; Neon works out what each is, and Seedance gets them as @Image / @Video / @Audio. The clip stays Neon's alone.

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { readModelInfo } from "@/lib/models/readInfo";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import { buildStudioInputs } from "@/lib/studio/studioInputs";
import { SMART_DURATION, picUsed, sentSettings, stampOf, studioDefaults, studioStarts, type StudioDraft, type StudioPic, type StudioValue } from "@/lib/studio/play";
import { linesTotal, type PriceLine } from "@/lib/studio/priceLines";
import { sentOfInputs, type SentView } from "@/lib/studio/sentView";
import { appTagOf } from "@/lib/studio/tags";
import { SEEDANCE_MIN_DURATION_S } from "@/lib/seedance/creativeEngine/manifest";
import type { CharacterWithAssets } from "@/lib/characters";
import type { CatalogModel } from "@/lib/models/types";
import { SC_CLIP_MAX_S, SC_NEON, SC_VIDEO_MODEL, SC_VIDEO_OWN, scWriteUsd } from "@/lib/seedanceCreative/model";
import { usedSounds } from "@/lib/studio/sounds";
import {
  APPEAL_NAMES, PHYSICS_NAMES, SC_ENGINE, SC_HER_KEYS, SC_HER_NAMES, SC_NAME, scBindingOf, scBlocked, scCondenseOf, scLengthOf, herDefaults, herOf, itemsFor, lookOf, readScSettings, scManifestOf, scRequestOf, scSettingsValue, scTagRefs, sentMedia as sentMediaOf, setHerPick, tagOfUrl,
  type ScHerKey, type ScItem, type ScSettings,
} from "@/lib/studio/seedanceCreative";
import type { NewTry } from "../useStudioRuns";
import { startVideoSwap } from "../swapVideo/useSwapVideo";
import { useLlms } from "../useMakerPick";
import { useMediaSize } from "../useMediaSize";
import { useSoundSeconds } from "./useSoundSeconds";

const PRICE_PAUSE_MS = 400;
/** what a click on an empty place picks for: one of her four, or one more reference ("extra": the list's add place) */
export type ScPickFor = ScHerKey | "extra";

export function useSeedanceCreative(opts: {
  on: boolean;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  character: CharacterWithAssets | null;
  /** a file's size and length as the page read it (useMediaSize); undefined = still reading */
  sizeOf: (url: string) => { w: number; h: number; seconds: number | null } | null | undefined;
  /** the strip's own: a try sent now, the one on show, a refused one taken out, a try that failed at once */
  add: (t: NewTry) => void;
  select: (id: string) => void;
  drop: (id: string) => void;
  failed: (id: string, why: string) => void;
}) {
  const { on, draft, setDraft, character, add, select, drop, failed } = opts;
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
        return { ...s, items: [...kept, { role, url: pic.url, kind: role === "reference" && pic.kind === "video" ? "video" : "image" }], ...(role === "extra" && s.herFor !== (characterId ?? "") ? { her: {}, herFor: characterId ?? "" } : {}) };
      }),
    [setSettings, characterId],
  );
  const removeItem = useCallback((url: string, role: ScItem["role"]) => setSettings((s) => ({ ...s, items: s.items.filter((i) => !(i.url === url && i.role === role)) })), [setSettings]);
  /** VC1: a reference video cut in the bar — the cut takes its place (its role kept; the same cut twice is kept once) */
  const replaceItem = useCallback(
    (from: string, to: string) =>
      setSettings((s) => {
        const items = s.items.map((i) => (i.url === from ? { ...i, url: to } : i));
        return { ...s, items: items.filter((i, k) => items.findIndex((j) => j.url === i.url && j.role === i.role) === k) };
      }),
    [setSettings],
  );
  /** the place a click on an empty tile asked for: the next + on the right lands there */
  const [pickFor, setPickFor] = useState<ScPickFor | null>(null);
  /** a file let go over a place (`spot` = its tile's: "face" … or "extra", the list's add place), else the clicked
   *  place's: a picture on one of her tiles replaces it; any other picture is one more of her when it comes from her
   *  photos, else a reference (SC-1L: Neon works out what it is); a video is always a reference */
  const put = useCallback(
    (pic: StudioPic, spot?: string | null) => {
      const to = (spot as ScPickFor | null | undefined) || pickFor || "extra";
      setPickFor(null);
      if (pic.kind === "video") return addItem("reference", pic);
      if ((SC_HER_KEYS as readonly string[]).includes(to)) return setHer(to as ScHerKey, pic.url);
      addItem(pic.her ? "extra" : "reference", pic);
    },
    [pickFor, setHer, addItem],
  );
  /** HFD3: one of her suggested pictures taken out (↶ on her add place puts them back) */
  const removedOwn = SC_HER_KEYS.some((k) => !!own[k] && !her[k]);
  const restoreOwn = useCallback(
    () => setSettings((s) => ({ ...s, her: Object.fromEntries(Object.entries(s.her).filter(([, v]) => v !== "")) })),
    [setSettings],
  );

  // ── his manifest: the tags on the tiles, the order Seedance gets ──
  const look = useMemo(() => lookOf(character), [character]);
  // SC-1L: the draft's sounds in use are references too (the Studio's sound tiles; Seedance takes WAV / MP3)
  const sounds = useMemo(() => (on ? usedSounds(draft?.sounds ?? []) : []), [on, draft?.sounds]);
  const manifest = useMemo(() => scManifestOf(scBindingOf({ her, items, sounds, look })), [her, items, sounds, look]);
  const tagOf = useCallback((url: string | null | undefined) => tagOfUrl(manifest, url), [manifest]);
  const images = manifest?.images.length ?? 0;
  /** EP1: every picture Seedance gets, with the tag its tile wears (img1 …) */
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

  // ── ET2: Generate — one run: Neon watches the clip and writes the prompt, his checker, Seedance makes the video ──
  const llms = useLlms(on);
  // SC-1L: the reference videos' and sounds' lengths (Seedance: 2–30 s each, 30 s in all per kind)
  const refVideos = useMemo(() => items.filter((i) => i.role === "reference" && i.kind === "video").map((i) => ({ url: i.url, kind: "video" as const })), [items]);
  const videoSizes = useMediaSize(refVideos);
  const soundSecs = useSoundSeconds(useMemo(() => sounds.map((x) => x.url), [sounds]));
  const videosTimed = refVideos.map((v) => ({ url: v.url, seconds: videoSizes.has(v.url) ? (videoSizes.get(v.url)?.seconds ?? null) : undefined }));
  const soundsTimed = sounds.map((x) => ({ url: x.url, seconds: soundSecs.has(x.url) ? soundSecs.get(x.url) : undefined }));
  const sum = (l: readonly { seconds: number | null | undefined }[]) => l.reduce((a, x) => a + (typeof x.seconds === "number" ? x.seconds : 0), 0);
  const writeUsd = scWriteUsd({ seconds: clip?.seconds ?? null, images, videoSeconds: sum(videosTimed), soundSeconds: sum(soundsTimed), pricing: llms?.find((m) => m.modelId === SC_NEON)?.pricing ?? null });
  // the pictures, videos and sounds Seedance gets, in his manifest's order
  const sentAll = useMemo(() => (manifest ? sentMediaOf(manifest) : []), [manifest]);
  const sentMedia = useMemo(() => sentAll.flatMap((m) => (m.kind === "audio" ? [] : [{ url: m.url, kind: m.kind }])), [sentAll]);
  const sentSounds = useMemo(() => sentAll.flatMap((m) => (m.kind === "audio" ? [{ url: m.url }] : [])), [sentAll]);
  // Seedance's inputs less what the run writes (the prompt, the references): the bar's settings as the schema takes them;
  // the references go in too for the price (a reference video changes Seedance's bill) and the Inputs popup
  const built = model && manifest ? buildStudioInputs(model.fields, "-", sent.settings, sentMedia, sentSounds) : null;
  const params = built?.ok ? Object.fromEntries(Object.entries(built.inputs).filter(([k]) => !SC_VIDEO_OWN.includes(k))) : null;
  const blocked = !model
    ? (info?.err ?? "Reading Seedance 2.5.")
    : length?.waiting
      ? "Reading the clip's length."
      : (scBlocked({ clip, reading: clipReading, her, images, extras: items.filter((i) => i.role === "extra").length, videos: videosTimed, sounds: soundsTimed }) ?? (built && !built.ok ? built.error : null));
  // EP2: what Seedance gets from this press (the Inputs popup beside Generate): the references in his manifest's order
  // with their labels, the settings — the prompt is Neon's, written during the run; never the clip
  const sentView: SentView | null =
    model && manifest && built?.ok
      ? sentOfInputs({
        model: model.name,
        inputs: { ...built.inputs, prompt: "" },
        tags: new Map(tagRefs.map((r) => [r.url, r.tag])),
        fields: model.fields,
        labels: new Map(sentAll.map((m) => [m.url, m.label.replace(/^@\w+\d+ · /, "")])),
        later: [{ token: "", says: `Gemini 4 Neon watches the clip and writes it during the run, with every reference's tag (Appeal ${APPEAL_NAMES[settings.appeal]}, Physics ${PHYSICS_NAMES[settings.physics]}${settings.note.trim() ? ", your note" : ""}); his checker checks it before Seedance gets it. The finished try shows it.` }],
        notes: ["The clip goes to Neon only, never to Seedance."],
      })
      : null;
  // the price of the video, read a moment after its inputs change (free; Seedance bills by the second)
  const priceKey = built?.ok && !length?.waiting ? JSON.stringify({ model: SC_VIDEO_MODEL, inputs: { ...built.inputs, prompt: "-" } }) : "";
  const [quote, setQuote] = useState<{ key: string; usd: number | null } | null>(null);
  useEffect(() => {
    if (!on || !priceKey) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: priceKey });
        const b = (await res.json().catch(() => null)) as { estimate?: { usd?: number } | null } | null;
        const n = b?.estimate?.usd;
        setQuote({ key: priceKey, usd: typeof n === "number" && n > 0 ? n : null });
      } catch {
        setQuote({ key: priceKey, usd: null });
      }
    }, PRICE_PAUSE_MS);
    return () => clearTimeout(t);
  }, [on, priceKey]);
  const videoUsd = quote && quote.key === priceKey ? quote.usd : null;
  /** the press's price: Neon's write (≈) and Seedance's video. PB1: step by step for Generate's hover, the price their
   *  total; a Smart length is quoted at Seedance's longest (the most it can cost) */
  const smart = sent.settings.duration === SMART_DURATION;
  const res = typeof sent.settings.resolution === "string" ? sent.settings.resolution : "";
  const priceLines: PriceLine[] = [
    { name: "Prompt", model: "Gemini 4 Neon watches the clip", usd: Math.round(writeUsd * 10000) / 10000, approx: true, payer: "openrouter" },
    { name: "Video", model: ["Seedance 2.5", res, smart ? "Smart length, at its longest" : seconds ? `${seconds} s` : ""].filter(Boolean).join(" · "), usd: videoUsd, ...(smart ? { upTo: true } : { approx: true }), payer: "atlas" },
  ];
  const usd = linesTotal(priceLines);

  const generate = async () => {
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (!draft || !params) return;
    const request = scRequestOf({ clip, her, items, sounds, s: settings, look, duration: seconds, ratio });
    if (!request) return;
    const id = crypto.randomUUID();
    // the stamp keeps her pictures as sent (her ★ may change later)
    const frozen: ScSettings = { ...settings, herFor: characterId ?? "", her: Object.fromEntries(SC_HER_KEYS.map((k) => [k, her[k] ?? ""])), items };
    // the page's pictures = the clip alone (it opens again with the try; Seedance never got it); no prompt: Neon's is
    // the run's (its outputs), no template
    const { basedOn: _was, ...base } = stampOf(draft);
    void _was;
    const stamp = { ...base, prompt: "", pictures: base.pictures.filter((p) => p.kind === "video"), settings: scSettingsValue(frozen), template: null, edited: false };
    add({ id, at: Date.now(), model: SC_ENGINE, template: null, original: null, prompt: "", characterId, refs: sentMedia.map((m) => m.url) });
    select(id);
    const no = await startVideoSwap(
      {
        id,
        inputs: { request, params },
        ...(characterId ? { characterId } : {}),
        note: `Studio · ${SC_NAME}`,
        studio: stamp as unknown as Record<string, unknown>,
      },
      "/api/studio/seedance-creative/video",
    );
    if (!no) return;
    if (!no.made) drop(id);
    else failed(id, no.why);
    toast({ kind: "err", title: "Not sent", detail: no.why });
  };

  /** every picture of the bar for the Lightbox (the clip is the page's own) */
  const lbExtra = useMemo<StudioPic[]>(
    () => [
      ...SC_HER_KEYS.flatMap((k) => (her[k] ? [{ url: her[k]!, kind: "image" as const, label: SC_HER_NAMES[k], from: appTagOf(tagOf(her[k])) || "Her" }] : [])),
      ...items.map((i) => ({ url: i.url, kind: i.kind, label: ROLE_NAMES[i.role], from: appTagOf(tagOf(i.url)) || ROLE_NAMES[i.role] })),
    ],
    [her, items, tagOf],
  );

  return {
    settings, setSettings, clip, setClip, clipMax: SC_CLIP_MAX_S, own, her, items, setHer, picked, removedOwn, restoreOwn, addItem, removeItem, replaceItem, pickFor, setPickFor, put, sounds, videosTimed,
    manifest, tagOf, images, model, panel, formValues, sent, set, setParam, length, lengthField, condensed,
    sentView, writeUsd, videoUsd, blocked, usd, priceLines, smart, generate, lbExtra,
  };
}
export type ScApi = ReturnType<typeof useSeedanceCreative>;

/** a labelled picture's kind, as the bar names it */
export const ROLE_NAMES: Readonly<Record<ScItem["role"], string>> = { extra: "More of her", reference: "Reference" };
