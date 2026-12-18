"use client";
// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the HappyWan swap's bar — its settings in the draft
// (draft.settings[HW_ENGINE]), the reel (the bar's one video: its first 10 s drive the movement), her pictures (hers, the
// bar's picks over them), the outfit (a Library picture: its description goes into the prompt), HappyWan's own settings
// (its Atlas schema, as a plain model's rows, less what the engine fills), Generate's price, and the press: ONE run of
// the system workflow "HappyWan swap" (/api/studio/happywan), a try of the strip like every engine's (the owner, 12-12:
// "you're just adding an engine"). The Output side is the Studio's own: nothing here reads tries.
// HFD4: her videos as references, their seconds in the price (HFD8: her suggested ones are her pictures, never videos).
// ET2 (2026-12-13, the owner: "there should not be a need to write the prompt in motion control"): no prompt box, no
// template — the engine's prompt for the Control, shown in the Inputs popup; the run writes the very same words.
// OF1 (2026-12-14, docs/changes/2026-12-14-motion-picture-jobs-of1.md, the owner: "outfits only come from the outfit
// reference"): the Outfits group (up to 3) — a Library outfit goes there by itself, anything else only when dropped there;
// OF3: the Props group the same way (a Library Props picture goes there by itself);
// her grey places say so; Gemini reads her pictures during the run (hwRunInputs `sort`).
// MP1 (12-14): the Model pick — the picked HappyWan's Atlas schema (its settings rows), its quote and its input rate (Prime
// bills the video it watches at 60 %) for the price, its name in the Inputs popup.

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { readModelInfo } from "@/lib/models/readInfo";
import { picUsed, sentSettings, stampOf, studioStarts, type StudioDraft, type StudioPic, type StudioValue } from "@/lib/studio/play";
import { appTagOf } from "@/lib/studio/tags";
import type { CharacterWithAssets } from "@/lib/characters";
import type { CatalogModel } from "@/lib/models/types";
import { HW_EXTRAS_MAX, HW_OUTFITS_MAX, HW_OWN_FIELDS, HW_PROPS_MAX, HW_REF_KEYS, HW_REF_NAMES, HW_STARTS, clipSecondsOf, hwImagesOf, hwInRateOf, hwModelName, hwNeedsSort, hwPriceLines, hwWatchUsdPerS, type HwRefKey } from "@/lib/happywan/model";
import { linesTotal } from "@/lib/studio/priceLines";
import { isOwnStorageUrl } from "@/lib/media";
import {
  HW_ENGINE, HW_NAME, hwBoxPrompt, hwControlPreview, hwSentView, hwBlocked, hwDescriptionOf, hwExtrasOf, hwGreyOf, hwHerOf, hwIsOutfitPic, hwIsPropPic, hwOutfitPicksOf, hwOutfitsOf, hwOwnOf, hwPropsOf, hwRunInputs, hwSceneOn, hwSetExtra, hwSetHer,
  hwSetOutfit, hwSetProp, hwSetVids, hwSettingsValue, hwTagOf, hwVideoTagOf, hwVidsOf, readHwSettings, type HwSettings,
} from "@/lib/studio/happywanEngine";
import type { NewTry } from "../useStudioRuns";
import { startVideoSwap } from "../swapVideo/useSwapVideo";
import { useMediaSize } from "../useMediaSize";

const PRICE_PAUSE_MS = 400;

/** one price through /api/models/estimate (Atlas's quote on the account's key, free), asked a moment after `key`
 *  changes; "" asks nothing. null = not read yet or none. `quotedOnly`: the price list's figure (no key, no answer) is
 *  not taken — it prices the video alone and knows nothing of a reference video. */
function useQuote(key: string, quotedOnly = false): number | null {
  const [got, setGot] = useState<{ key: string; usd: number | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: key });
        const b = (await r.json().catch(() => null)) as { estimate?: { usd?: number; quoted?: boolean } | null } | null;
        const n = b?.estimate?.usd;
        setGot({ key, usd: typeof n === "number" && n > 0 && (!quotedOnly || b?.estimate?.quoted === true) ? n : null });
      } catch {
        setGot({ key, usd: null });
      }
    }, PRICE_PAUSE_MS);
    return () => clearTimeout(t);
  }, [key, quotedOnly]);
  return got && got.key === key ? got.usd : null;
}

export function useHappyWan(opts: {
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
  const settings = useMemo(() => readHwSettings(draft?.settings[HW_ENGINE]), [draft?.settings]);
  const setSettings = useCallback(
    (f: (s: HwSettings) => HwSettings) => setDraft((d) => ({ ...d, settings: { ...d.settings, [HW_ENGINE]: hwSettingsValue(f(readHwSettings(d.settings[HW_ENGINE]))) } })),
    [setDraft],
  );
  const characterId = draft?.characterId ?? null;

  // ── the reel: the bar's one video ──
  const reelUrl = draft?.pictures.find((p) => p.kind === "video")?.url ?? null;
  const reelRead = reelUrl ? opts.sizeOf(reelUrl) : null;
  const reelReading = !!reelUrl && reelRead === undefined;
  const reelSeconds = reelRead?.seconds ?? null;
  const reel = useMemo(() => (reelUrl ? { url: reelUrl, seconds: reelSeconds } : null), [reelUrl, reelSeconds]);
  /** the whole seconds the run keeps (≤ 10 with the skeleton, ≤ 15 otherwise): the video's length */
  const seconds = clipSecondsOf(reelSeconds, settings.control);
  /** a new reel replaces the one in the bar (her pictures are kept in the engine's settings) */
  const setReel = useCallback((p: StudioPic | null) => setDraft((d) => ({ ...d, pictures: p ? [picUsed(p, true)] : [] })), [setDraft]);

  // ── her pictures ──
  // HFD4: her 360° videos in place of her pictures when her page has them
  const ownOf = useMemo(() => hwOwnOf(character), [character]);
  const own = ownOf.refs;
  const refs = useMemo(() => hwHerOf(settings, characterId, own), [settings, characterId, own]);
  const videos = useMemo(() => hwVidsOf(settings, characterId, ownOf.videos), [settings, characterId, ownOf.videos]);
  /** one of her videos taken out (↶ on the add place puts hers back) */
  const dropVideo = useCallback(
    (url: string) => setSettings((s) => hwSetVids(s, characterId, videos.filter((v) => v.url !== url).map((v) => v.url))),
    [setSettings, characterId, videos],
  );
  const vtagOf = useCallback((url: string | null | undefined) => hwVideoTagOf(videos, url), [videos]);
  /** her videos' seconds together (HappyWan bills them; 45 s of videos at most); null = still reading or not known */
  const videoMedia = useMemo(() => videos.map((v) => ({ url: v.url, kind: "video" as const })), [videos]);
  const videoSizes = useMediaSize(videoMedia);
  // (the sizes map fills as each video is read and re-renders this hook: read on every render)
  const secondsEach = videos.map((v) => videoSizes.get(v.url)?.seconds);
  const videoSeconds = secondsEach.every((n): n is number => typeof n === "number") ? secondsEach.reduce((a, n) => a + n, 0) : null;
  /** one video's length (its tile shows it like the reel's) */
  const videoSecondsOf = (url: string): number | null => videoSizes.get(url)?.seconds ?? null;
  const setHer = useCallback((k: HwRefKey, v: string | null | undefined) => setSettings((s) => hwSetHer(s, characterId, k, v)), [setSettings, characterId]);
  /** the bar replaced or took out this one of hers (↶ puts hers back) */
  const picked = useCallback((k: HwRefKey) => !!characterId && settings.herFor === characterId && settings.her[k] !== undefined, [characterId, settings.herFor, settings.her]);
    // HFD2: more pictures of her, after her places
  const extras = useMemo(() => hwExtrasOf(settings, characterId), [settings, characterId]);
  const setExtra = useCallback((url: string, v: boolean) => setSettings((s) => hwSetExtra(s, characterId, url, v)), [setSettings, characterId]);
  const extrasFull = extras.length >= HW_EXTRAS_MAX;
  // OF1: the Outfits group — her clothes come only from here
  const outfitPicks = useMemo(() => hwOutfitPicksOf(settings, characterId), [settings, characterId]);
  const outfits = useMemo(() => hwOutfitsOf(outfitPicks), [outfitPicks]);
  const setOutfit = useCallback((url: string, v: boolean, label = "") => setSettings((s) => hwSetOutfit(s, characterId, url, v, label)), [setSettings, characterId]);
  const outfitsFull = outfitPicks.length >= HW_OUTFITS_MAX;
  // OF3: the Props group — the scene's objects (kept for any character)
  const propPicks = settings.props;
  const props = useMemo(() => hwPropsOf(propPicks), [propPicks]);
  const setProp = useCallback((url: string, v: boolean, label = "") => setSettings((s) => hwSetProp(s, url, v, label)), [setSettings]);
  const propsFull = propPicks.length >= HW_PROPS_MAX;
  /** the place a click on an add place asked for: the next + on the right lands there ("extra" = one more of her,
   *  "outfit" = one more outfit) */
  const [pickFor, setPickFor] = useState<HwPickKey | null>(null);
  /** HFD3: one plain list — a picture let go over one of hers replaces it (`spot`); OF1: let go over Outfits (or after a
   *  click there) it is an outfit, its Library words in the prompt; else a Library outfit goes to Outfits by itself and
   *  anything else is one more picture of her */
  const put = useCallback(
    (pic: StudioPic, spot?: HwPickKey | null) => {
      const to: HwPickKey = spot ?? pickFor ?? (hwIsOutfitPic(pic) ? "outfit" : hwIsPropPic(pic) ? "prop" : "extra");
      setPickFor(null);
      if (to === "outfit") {
        if (outfitsFull && !outfitPicks.some((o) => o.url === pic.url)) return void toast({ kind: "err", title: "Not added", detail: `Outfits takes ${HW_OUTFITS_MAX} pictures. Take one out first.` });
        return setOutfit(pic.url, true, pic.from === "Library" ? pic.label : "");
      }
      // OF3: Props, its Library name in the prompt
      if (to === "prop") {
        if (propsFull && !propPicks.some((o) => o.url === pic.url)) return void toast({ kind: "err", title: "Not added", detail: `Props takes ${HW_PROPS_MAX} pictures. Take one out first.` });
        return setProp(pic.url, true, pic.from === "Library" ? pic.label : "");
      }
      if (to === "extra") return void (extrasFull ? toast({ kind: "err", title: "Not added", detail: `Her list takes ${HW_EXTRAS_MAX} more pictures. Take one out first.` }) : setExtra(pic.url, true));
      setHer(to, pic.url);
    },
    [pickFor, outfitsFull, outfitPicks, propsFull, propPicks, extrasFull, setOutfit, setProp, setHer, setExtra, setPickFor],
  );
  /** HFD3: one of her suggested pictures taken out (↶ on the add place puts them back) */
  const removedOwn = HW_REF_KEYS.some((k) => !!own[k] && !refs[k]) || ownOf.videos.some((o) => !videos.some((v) => v.url === o.url));
  const restoreOwn = useCallback(
    () => setSettings((s) => ({ ...s, her: Object.fromEntries(Object.entries(s.her).filter(([, v]) => v !== "")), vids: null })),
    [setSettings],
  );
  const tagOf = useCallback((url: string | null | undefined) => hwTagOf(refs, url, extras, outfits, props), [refs, extras, outfits, props]);
  const description = useMemo(() => hwDescriptionOf(character), [character]);
  /** OF1: her grey bust / body (her swap pictures) in her places: the prompt's grey-clothes words are for those only */
  const grey = useMemo(() => hwGreyOf(character, refs), [character, refs]);

  // ── ET2: the engine's prompt for what is sent (the app's tags) — no box: the Inputs popup shows it ──
  const prompt = useMemo(() => hwBoxPrompt({ refs, extras, outfits, props, videos, grey, s: settings, description }), [refs, extras, outfits, props, videos, grey, settings, description]);

  // ── HappyWan's own settings: its Atlas schema's rows, as a plain model's (less what the engine fills) — MP1: the
  //    picked one's (HappyWan or HappyWan Prime), each read once ──
  const modelId = settings.model;
  const [infos, setInfos] = useState<Record<string, { model: CatalogModel | null; err: string | null }>>({});
  const info = infos[modelId] ?? null;
  useEffect(() => {
    if (!on || info?.model) return;
    let live = true;
    readModelInfo(modelId)
      .then((a) => live && setInfos((m) => ({ ...m, [modelId]: { model: a.model, err: null } })))
      .catch((e: unknown) => live && setInfos((m) => ({ ...m, [modelId]: { model: null, err: e instanceof Error ? e.message : String(e) } })));
    return () => {
      live = false;
    };
  }, [on, modelId, info?.model]);
  const model0 = info?.model ?? null;
  const model = useMemo(() => (model0 ? { ...model0, fields: model0.fields.filter((f) => !HW_OWN_FIELDS.includes(f.name)) } : null), [model0]);
  const fields = useMemo(() => model?.fields ?? [], [model]);
  // round 3's 480p and 9:16 over the Studio's starts; the bar's own picks over both
  const set = useMemo<Record<string, StudioValue>>(() => ({ ...studioStarts(fields, "video"), ...HW_STARTS, ...settings.params }), [fields, settings.params]);
  const formValues = useMemo<Record<string, FieldValue>>(() => (model ? { ...initialValues(model.fields), ...set } : {}), [model, set]);
  const panel = model ? panelOf(model, formValues) : null;
  const sent = useMemo(() => (model ? sentSettings(model.fields, set, null, "video") : { settings: {}, waiting: false }), [model, set]);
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

  // ── the price: HappyWan's quote for the video (on the account's key, free), + the reel it watches and her videos
  //    (billed by the second too), + what drives her (SAM 3, the depth map, nothing) ──
  const res = typeof sent.settings.resolution === "string" ? sent.settings.resolution : HW_STARTS.resolution;
  const priceKey = on && model && seconds ? JSON.stringify({ model: modelId, inputs: { prompt: "-", resolution: res, duration: seconds } }) : "";
  // HP1 (2026-12-18): the same quote with the reel as its reference video — what Atlas bills a second watched (Prime's
  // 60 %, an ESR tier's source rate) is read off the two, not off a table (lib/happywan/model.ts hwWatchUsdPerS). A
  // reel Atlas cannot read (not on our storage) keeps the model's share.
  const watchKey = priceKey && isOwnStorageUrl(reelUrl) ? JSON.stringify({ model: modelId, inputs: { prompt: "-", resolution: res, duration: seconds, reference_videos: [reelUrl] } }) : "";
  const outUsd = useQuote(priceKey);
  const withReelUsd = useQuote(watchKey, true);
  const watchUsdPerS = hwWatchUsdPerS(outUsd, withReelUsd, reelSeconds);
  // HFD4: her videos' seconds billed like the reel (not known yet = no price shown); MP1: HappyWan bills what it watches
  // at its output rate, HappyWan Prime at 60 % of it
  // PB1: the press step by step (Generate's hover) — what drives her, Gemini's reads when the press makes them, HappyWan;
  // the price is their total
  const priceLines = useMemo(
    () => (seconds ? hwPriceLines({ seconds, outUsd, control: settings.control, model: modelId, resolution: res, inRate: hwInRateOf(modelId), watchUsdPerS, videos: videos.length, videoSeconds, scene: hwSceneOn(settings), sort: hwNeedsSort(refs, extras, outfits, props) }) : null),
    [seconds, outUsd, settings, modelId, res, watchUsdPerS, videos.length, videoSeconds, refs, extras, outfits, props],
  );
  const usd = priceLines ? linesTotal(priceLines) : null;

  // EP2: what HappyWan gets from this press (the Inputs popup beside Generate) — the driver made during the run says so
  const sentView = model
    ? hwSentView({ reel: reel?.url ?? null, videos, refs, extras, outfits, props, box: prompt, control: settings.control, noScene: settings.noScene, model: modelId, seconds, sent: sent.settings, fields: model0?.fields, preview: hwControlPreview(settings.control) })
    : null;

  // ── Generate: one run, its try in the strip at once (a refusal takes it out again) ──
  const blocked = !model ? (info?.err ?? `Reading ${hwModelName(modelId)}.`) : hwBlocked({ reel, reading: reelReading, characterId, refs, extras, videos, clipSeconds: seconds, videoSeconds });
  const generate = useCallback(async () => {
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (!draft || !reel) return;
    const id = crypto.randomUUID();
    // the stamp keeps her pictures as sent (her ★ may change later); the page's pictures = the reel alone
    const frozen: HwSettings = { ...settings, herFor: characterId ?? "", her: Object.fromEntries(HW_REF_KEYS.map((k) => [k, refs[k] ?? ""])), outfits: outfitPicks, extras, vids: videos.map((v) => v.url) };
    const { basedOn: _was, ...base } = stampOf(draft);
    void _was;
    // ET2: no template (the engine's prompt is its structure for the Control)
    const stamp = { ...base, prompt: "", pictures: base.pictures.filter((p) => p.kind === "video"), settings: hwSettingsValue(frozen), template: null, edited: false };
    add({ id, at: Date.now(), model: HW_ENGINE, template: null, original: null, prompt: "", characterId, refs: hwImagesOf(refs, extras, outfits, props).map((i) => i.url) });
    select(id);
    const no = await startVideoSwap(
      {
        id,
        inputs: hwRunInputs({ reel: reel.url, characterId, refs, extras, outfits, props, grey, videos, s: settings, description, gender: character?.gender, sent: sent.settings }),
        ...(characterId ? { characterId } : {}),
        note: `Studio · ${HW_NAME}`,
        studio: stamp as unknown as Record<string, unknown>,
      },
      "/api/studio/happywan",
    );
    if (!no) return;
    if (!no.made) drop(id);
    else failed(id, no.why);
    toast({ kind: "err", title: "Not sent", detail: no.why });
  }, [blocked, draft, reel, settings, characterId, refs, extras, outfitPicks, outfits, props, grey, videos, description, character?.gender, sent.settings, add, select, drop, failed]);

  /** her pictures and videos for the Lightbox (the reel is the page's own) */
  const lbExtra = useMemo<StudioPic[]>(
    () => [
      ...videos.map((v) => ({ url: v.url, kind: "video" as const, label: "Her", from: appTagOf(vtagOf(v.url)) || "Her" })),
      ...HW_REF_KEYS.flatMap((k) => (refs[k] ? [{ url: refs[k]!, kind: "image" as const, label: HW_REF_NAMES[k], from: appTagOf(tagOf(refs[k])) || "Her" }] : [])),
      ...extras.map((url) => ({ url, kind: "image" as const, label: "Her", from: appTagOf(tagOf(url)) || "Her" })),
      ...outfitPicks.map((o) => ({ url: o.url, kind: "image" as const, label: o.label || "Outfit", from: appTagOf(tagOf(o.url)) || "Outfit" })),
      ...propPicks.map((o) => ({ url: o.url, kind: "image" as const, label: o.label || "Prop", from: appTagOf(tagOf(o.url)) || "Prop" })),
    ],
    [refs, extras, outfitPicks, propPicks, tagOf, videos, vtagOf],
  );

  return {
    settings, setSettings, reel, setReel, seconds, own, refs, setHer, picked, removedOwn, restoreOwn, extras, setExtra, extrasFull, outfitPicks, setOutfit, outfitsFull, propPicks, setProp, propsFull, pickFor, setPickFor, put, tagOf, description,
    videos, dropVideo, vtagOf, videoSeconds, videoSecondsOf,
    prompt, sentView, model, panel, formValues, sent, set, setParam, usd, priceLines, blocked, generate, lbExtra,
  };
}
export type HwApi = ReturnType<typeof useHappyWan>;
/** a place a picture can be put in: one of her five, one more of her, one more outfit (OF1) or one more prop (OF3) */
export type HwPickKey = HwRefKey | "extra" | "outfit" | "prop";
