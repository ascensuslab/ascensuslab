"use client";
// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the HappyWan swap's bar — its settings in the draft
// (draft.settings[HW_ENGINE]), the reel (the bar's one video: its first 10 s drive the movement), her pictures (hers, the
// bar's picks over them), the outfit (a Library picture: its description goes into the prompt), HappyWan's own settings
// (its Atlas schema, as a plain model's rows, less what the engine fills), Generate's price, and the press: ONE run of
// the system workflow "HappyWan swap" (/api/studio/happywan), a try of the strip like every engine's (the owner, 12-12:
// "you're just adding an engine"). The Output side is the Studio's own: nothing here reads tries.
// HFD4: her videos as references, their seconds in the price (HFD8: her suggested ones are her pictures, never videos).

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { readModelInfo } from "@/lib/models/readInfo";
import { picUsed, sentSettings, stampOf, studioStarts, type StudioDraft, type StudioPic, type StudioTemplate, type StudioValue } from "@/lib/studio/play";
import { templateStampOf } from "@/lib/studio/templatePrompts";
import { appTagOf, normalizeTags } from "@/lib/studio/tags";
import type { CharacterWithAssets } from "@/lib/characters";
import type { CatalogModel } from "@/lib/models/types";
import { HW_EXTRAS_MAX, HW_MODEL, HW_OWN_FIELDS, HW_PROMPT_MAX, HW_REF_KEYS, HW_REF_NAMES, HW_STARTS, clipSecondsOf, hwImagesOf, hwUsdOf, type HwRefKey } from "@/lib/happywan/model";
import {
  HW_ENGINE, HW_NAME, hwBoxPrompt, hwControlPreview, hwSentView, hwBlocked, hwDescriptionOf, hwExtrasOf, hwHerOf, hwOwnOf, hwRunInputs, hwSetExtra, hwSetHer, hwSetVids, hwSettingsValue, hwTagOf, hwTagRefs, hwVideoTagOf, hwVidsOf,
  readHwSettings, type HwSettings,
} from "@/lib/studio/happywanEngine";
import type { NewTry } from "../useStudioRuns";
import { startVideoSwap } from "../swapVideo/useSwapVideo";
import { useMediaSize } from "../useMediaSize";

const PRICE_PAUSE_MS = 400;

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
  /** EP1: the prompt templates as read (the try's stamp: whether the box still holds the picked one's text) */
  templates: readonly StudioTemplate[] | null;
}) {
  const { on, draft, setDraft, character, add, select, drop, failed, templates } = opts;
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
  const setHer = useCallback((k: HwRefKey, v: string | null | undefined, label?: string) => setSettings((s) => hwSetHer(s, characterId, k, v, label)), [setSettings, characterId]);
  /** the bar replaced or took out this one of hers (↶ puts hers back) */
  const picked = useCallback((k: HwRefKey) => !!characterId && settings.herFor === characterId && settings.her[k] !== undefined, [characterId, settings.herFor, settings.her]);
    // HFD2: more pictures of her, after her places
  const extras = useMemo(() => hwExtrasOf(settings, characterId), [settings, characterId]);
  const setExtra = useCallback((url: string, v: boolean) => setSettings((s) => hwSetExtra(s, characterId, url, v)), [setSettings, characterId]);
  const extrasFull = extras.length >= HW_EXTRAS_MAX;
  /** the place a click on an empty tile asked for: the next + on the right lands there ("extra" = one more of her) */
  const [pickFor, setPickFor] = useState<HwPickKey | null>(null);
  /** HFD3: one plain list — a picture let go over one of hers replaces it (`spot`); else a Library picture is her outfit
   *  (its words go into the prompt), anything else one more picture of her */
  const put = useCallback(
    (pic: StudioPic, spot?: HwPickKey | null) => {
      const to: HwPickKey = spot && spot !== "extra" ? spot : pic.from === "Library" ? "outfit" : "extra";
      setPickFor(null);
      if (to === "extra") return void (extrasFull ? null : setExtra(pic.url, true));
      setHer(to, pic.url, to === "outfit" && pic.from === "Library" ? pic.label : "");
    },
    [extrasFull, setHer, setExtra, setPickFor],
  );
  /** HFD3: one of her suggested pictures taken out (↶ on the add place puts them back) */
  const removedOwn = HW_REF_KEYS.some((k) => !!own[k] && !refs[k]) || ownOf.videos.some((o) => !videos.some((v) => v.url === o.url));
  const restoreOwn = useCallback(
    () => setSettings((s) => ({ ...s, her: Object.fromEntries(Object.entries(s.her).filter(([, v]) => v !== "")), vids: null })),
    [setSettings],
  );
  const tagOf = useCallback((url: string | null | undefined) => hwTagOf(refs, url, extras), [refs, extras]);
  const description = useMemo(() => hwDescriptionOf(character), [character]);

  // ── HFD2: the prompt box — the engine's prompt for what is sent until it is typed over (Reset = the engine's again).
  //    EP1: the Studio's own prompt box (composer/PromptFoot): the app's tags (@img1 / @vid1 = the tiles'), its
  //    Template button — a template's text replaces the box (the engine's stops following), "No template" keeps it ──
  const enginePrompt = useMemo(() => hwBoxPrompt({ refs, extras, videos, s: settings, description }), [refs, extras, videos, settings, description]);
  const ownPrompt = settings.prompt.trim() !== "";
  const prompt = ownPrompt ? normalizeTags(settings.prompt) : enginePrompt;
  const setPrompt = useCallback(
    (v: string) => setSettings((s) => ({ ...s, prompt: v.trim() === enginePrompt.trim() ? "" : v.slice(0, HW_PROMPT_MAX), tpl: v.trim() ? s.tpl : null })),
    [setSettings, enginePrompt],
  );
  const resetPrompt = useCallback(() => setSettings((s) => ({ ...s, prompt: "", tpl: null })), [setSettings]);
  /** a template picked (its text in the box), or none (the box kept); `keep` = a rename (the box kept) */
  const pickTemplate = useCallback(
    (t: StudioTemplate | null, keep?: boolean) =>
      setSettings((s) => ({ ...s, tpl: t ? { id: t.id, name: t.name } : null, prompt: t && !keep ? normalizeTags(t.prompt).slice(0, HW_PROMPT_MAX) : s.prompt })),
    [setSettings],
  );
  /** the prompt's chips and @ menu: every reference with its tag (the reel vid1, her videos vid2 …, her pictures img1 …) */
  const tagRefs = useMemo(() => hwTagRefs({ reel: reel?.url ?? null, videos, refs, extras }), [reel?.url, videos, refs, extras]);

  // ── HappyWan's own settings: its Atlas schema's rows, as a plain model's (less what the engine fills) ──
  const [info, setInfo] = useState<{ model: CatalogModel | null; err: string | null } | null>(null);
  useEffect(() => {
    if (!on || info?.model) return;
    let live = true;
    readModelInfo(HW_MODEL)
      .then((a) => live && setInfo({ model: a.model, err: null }))
      .catch((e: unknown) => live && setInfo({ model: null, err: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [on, info?.model]);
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

  // ── the price: HappyWan's quote for the video (on the account's key, free), billed twice (the driver's seconds and
  //    the video's), + what drives her (SAM 3, the depth map, nothing) ──
  const res = typeof sent.settings.resolution === "string" ? sent.settings.resolution : HW_STARTS.resolution;
  const priceKey = on && model && seconds ? JSON.stringify({ model: HW_MODEL, inputs: { prompt: "-", resolution: res, duration: seconds } }) : "";
  const [quote, setQuote] = useState<{ key: string; usd: number | null } | null>(null);
  useEffect(() => {
    if (!priceKey) return;
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: priceKey });
        const b = (await r.json().catch(() => null)) as { estimate?: { usd?: number } | null } | null;
        const n = b?.estimate?.usd;
        setQuote({ key: priceKey, usd: typeof n === "number" && n > 0 ? n : null });
      } catch {
        setQuote({ key: priceKey, usd: null });
      }
    }, PRICE_PAUSE_MS);
    return () => clearTimeout(t);
  }, [priceKey]);
  const outUsd = quote && quote.key === priceKey ? quote.usd : null;
  // HFD4: her videos' seconds billed at the same rate (not known yet = no price shown)
  const usd = seconds && outUsd !== null && (!videos.length || videoSeconds !== null) ? hwUsdOf(seconds, outUsd, settings.control, videoSeconds ?? 0) : null;

  // EP2: what HappyWan gets from this press (the Inputs popup beside Generate) — the driver made during the run says so
  const sentView = model
    ? hwSentView({ reel: reel?.url ?? null, videos, refs, extras, box: prompt, control: settings.control, seconds, sent: sent.settings, fields: model0?.fields, preview: hwControlPreview(settings.control) })
    : null;

  // ── Generate: one run, its try in the strip at once (a refusal takes it out again) ──
  const blocked = !model ? (info?.err ?? "Reading HappyWan.") : hwBlocked({ reel, reading: reelReading, characterId, refs, extras, videos, clipSeconds: seconds, videoSeconds });
  const generate = useCallback(async () => {
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (!draft || !reel) return;
    const id = crypto.randomUUID();
    // the stamp keeps her pictures as sent (her ★ may change later); the page's pictures = the reel alone
    const frozen: HwSettings = { ...settings, herFor: characterId ?? "", her: Object.fromEntries(HW_REF_KEYS.map((k) => [k, refs[k] ?? ""])), extras, vids: videos.map((v) => v.url) };
    const { basedOn: _was, ...base } = stampOf(draft);
    void _was;
    // EP1: the template is the engine's own pick (the page's belongs to the plain models), stamped as a plain try's is:
    // counted only while the box holds its text
    const t = templateStampOf(prompt, settings.tpl, settings.tpl ? (templates?.find((x) => x.id === settings.tpl!.id) ?? null) : null);
    const stamp = { ...base, prompt: "", pictures: base.pictures.filter((p) => p.kind === "video"), settings: hwSettingsValue(frozen), template: t.template, edited: t.edited, ...(t.basedOn ? { basedOn: t.basedOn } : {}) };
    add({ id, at: Date.now(), model: HW_ENGINE, template: t.template, ...(t.basedOn ? { basedOn: t.basedOn } : {}), ...(t.edited ? { edited: true } : {}), original: null, prompt: "", characterId, refs: hwImagesOf(refs, extras).map((i) => i.url) });
    select(id);
    const no = await startVideoSwap(
      {
        id,
        inputs: hwRunInputs({ reel: reel.url, characterId, refs, extras, videos, s: settings, description, gender: character?.gender, sent: sent.settings }),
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
  }, [blocked, draft, reel, settings, characterId, refs, extras, videos, description, character?.gender, sent.settings, add, select, drop, failed, prompt, templates]);

  /** her pictures and videos for the Lightbox (the reel is the page's own) */
  const lbExtra = useMemo<StudioPic[]>(
    () => [
      ...videos.map((v) => ({ url: v.url, kind: "video" as const, label: "Her", from: appTagOf(vtagOf(v.url)) || "Her" })),
      ...HW_REF_KEYS.flatMap((k) => (refs[k] ? [{ url: refs[k]!, kind: "image" as const, label: HW_REF_NAMES[k], from: appTagOf(tagOf(refs[k])) || "Her" }] : [])),
      ...extras.map((url) => ({ url, kind: "image" as const, label: "Her", from: appTagOf(tagOf(url)) || "Her" })),
    ],
    [refs, extras, tagOf, videos, vtagOf],
  );

  return {
    settings, setSettings, reel, setReel, seconds, own, refs, setHer, picked, removedOwn, restoreOwn, extras, setExtra, extrasFull, pickFor, setPickFor, put, tagOf, description,
    videos, dropVideo, vtagOf, videoSeconds, videoSecondsOf,
    prompt, ownPrompt, setPrompt, resetPrompt, pickTemplate, template: settings.tpl, tagRefs, sentView, model, panel, formValues, sent, set, setParam, usd, blocked, generate, lbExtra,
  };
}
export type HwApi = ReturnType<typeof useHappyWan>;
/** a place a picture can be put in: one of her six, or one more of her */
export type HwPickKey = HwRefKey | "extra";
