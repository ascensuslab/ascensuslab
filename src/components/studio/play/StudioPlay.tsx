"use client";

// The Studio (ST1, 2026-11-26 — Bartolic: "redesign studio to basically be playground but with easily selectable stuff
// from trending and our models"): the Playground's generator with the team's own things one tap away. The left side:
// the model, her (a character) and her reference pictures, the newest Trending reels, the pictures in order, one prompt
// sent exactly as typed (@ names a picture), the model's settings, the tries per press and Generate. The right side:
// the try on show and every Studio try below it. A Generate is the Playground's one-step run with the page stamped on
// it (src/lib/studio/play.ts), so its results show "Open in Studio" and open here again (?open=<run>).
// CSW1 (2026-12-01, the Character swap handoff): no numbered headings in the bar (each block keeps its aria-label), no
// line under the prompt; Character swap is an engine (lib/studio/characterSwap.ts): its own block and foot in the bar
// (swap/SwapBar.tsx), its tries one per take of its run, shown with their steps (swap/SwapTry.tsx).

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { modelLabel } from "@/lib/blueprints";
import { characterPictureGroups, mediaFieldsOf, placeMedia } from "@/lib/blueprints/model";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { Setting } from "@/components/playground/InputsPanel";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { readModelInfo } from "@/lib/models/readInfo";
import type { FieldSpec, ModelInfoAnswer } from "@/lib/models/types";
import { runShortId } from "@/lib/displayIds";
import {
  TRIES, autoDurationOf, withAutoDuration, triesByTemplate, characterOfMedia, isShapeField, kindOfUrl, newDraft, openedDraft, picNumbers, readDraft, SMART_DURATION, ratioOf, sentSettings, stampOf, studioAuto, studioDefaults, studioShown, studioShownSettings, studioNoteOf, picUsed, usedPictures, withPicture, LAST_STUDIO_KEY, STUDIO_DEFAULT_MODEL, STUDIO_PATH, studioKindOf,
  type StudioDraft, type StudioKind, type StudioPic,
} from "@/lib/studio/play";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import { thumbUrl } from "@/lib/thumb";
import { WorkflowsApiError, cancelRun, getRun, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { CHARACTER_SWAP, SWAP_NAME, isCharacterSwap, swapTryOf, type SwapReuse, type SwapSettings } from "@/lib/studio/characterSwap";
import type { RunView } from "@/lib/workflows/types";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { useAmbient } from "@/components/shell/Ambient";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import { lowResOk } from "@/components/ui/lowResConfirm";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { DownloadButton, Icon, Seg, ago, clock } from "@/components/blueprints/bits";
import EnginePicker from "./EnginePicker";
import { familyOf } from "@/lib/models/videoPicker";
import { imageFamilyOf } from "@/lib/models/imagePicker";
import PromptBox, { promptRefs } from "@/components/blueprints/PromptBox";
import { useTries } from "@/components/blueprints/useTries";
import PickSheet, { UploadTab, readTrendingReels, type PickTab, type ReelItem } from "./PickSheet";
import CharacterMenu, { type CharacterMenuHandle } from "./CharacterMenu";
import { useStudioRuns } from "./useStudioRuns";
import { useTemplates } from "./useTemplates";
import TemplatePicker from "./TemplatePicker";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { useIsPhone } from "@/lib/useIsPhone";
import { useMediaSize } from "./useMediaSize";
import { usePromptGrow } from "./usePromptGrow";
import { useTeam } from "@/lib/useTeam";
import { DropHint, useMediaDrop } from "@/components/ui/useMediaDrop";
import { moved, useReorder } from "@/components/ui/useReorder";
import ShapePicker from "./ShapePicker";
import { Media, buildStudioInputs, money, useNow } from "./shared";
import { SwapBlock, SwapFoot } from "./swap/SwapBar";
import SwapTry from "./swap/SwapTry";
import { useSwapPress } from "./swap/useSwapPress";
import { useSwapViews } from "./swap/useSwapViews";
import type { StudioTry } from "./useStudioRuns";

/** a tile of Your tries: a try, or one take of a Character swap run (`<run>#<take>`, take from 1) */
type Tile = StudioTry & { key: string; take: number | null };
const tilesOf = (list: readonly StudioTry[]): Tile[] =>
  list.flatMap((t): Tile[] =>
    isCharacterSwap(t.model)
      ? // newest first: the run's last take on top, so take 1 has the lowest number
        Array.from({ length: Math.max(1, t.takes ?? 1) }, (_, k) => ({ ...t, key: `${t.id}#${k + 1}`, take: k + 1 })).reverse()
      : [{ ...t, key: t.id, take: null }],
  );
const runEnded = (v: RunView | undefined) => v?.status === "done" || v?.status === "failed" || v?.status === "cancelled";
/** a tile's label in the strip and on the try ("Character swap", else the model's) */
const engineLabel = (id: string) => (isCharacterSwap(id) ? SWAP_NAME : modelLabel(id));

// SP1: each Studio keeps its own page between visits; the one Studio's page from before the split seeds both
const storeKey = (k: StudioKind) => `studio-play:v1:${k}`;
const OLD_STORE_KEY = "studio-play:v1";
const WAN_PRIME = "alibaba/wan-3.0-prime/reference-to-video";
const TRENDING_ROW = 12;

/** a page in the right Studio: a model of the other kind → this Studio's own; no videos in the picture Studio */
const fitKind = (d: StudioDraft, k: StudioKind, vids?: ReadonlySet<string>): StudioDraft =>
  studioKindOf(d.model, vids) === k ? d : { ...d, model: STUDIO_DEFAULT_MODEL[k], pictures: k === "image" ? d.pictures.filter((p) => p.kind === "image") : d.pictures };
function loadDraft(k: StudioKind, vids?: ReadonlySet<string>): StudioDraft {
  try {
    const raw = window.localStorage.getItem(storeKey(k)) ?? window.localStorage.getItem(OLD_STORE_KEY);
    return fitKind(raw ? readDraft(JSON.parse(raw)) : newDraft(), k, vids);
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

/** a Wan 3.0 model → [its Prime id, its normal id] (the same task), else null */
const wanTwin = (id: string): [string, string] | null => {
  const m = /^alibaba\/wan-3\.0(?:-prime)?\/(.+)$/.exec(id);
  return m ? [`alibaba/wan-3.0-prime/${m[1]}`, `alibaba/wan-3.0/${m[1]}`] : null;
};

/** how many files the model takes and whether a video is one of them (its picture list, else its single file inputs) */
/** what the model takes: its file fields (Seedance: pictures and videos apart; Wan: one list of both), whether a video
 *  goes in, and the count line ("2 of 10", or "Pictures 2 of 30 · Videos 1 of 10") for the files in */
function takesOf(fields: readonly FieldSpec[], media: readonly { url: string; kind: "image" | "video" }[]): { video: boolean; any: boolean; line: string } {
  const t = mediaFieldsOf(fields);
  const placed = placeMedia(fields, media, false);
  const n = (name: string) => (placed.ok ? (placed.into[name]?.length ?? 0) : 0);
  const of = (f: FieldSpec) => (f.kind === "upload" ? 1 : (f.maxItems ?? null));
  const word = (f: FieldSpec) => (f.accept === "video" ? "Videos" : f.accept === "image" ? "Pictures" : "Files");
  const line =
    t.length === 0 ? "" : t.length === 1 || t[0].kind === "upload"
      ? `${media.length}${t.reduce<number | null>((a, f) => (a === null || of(f) === null ? null : a + of(f)!), 0) !== null ? ` of ${t.reduce((a, f) => a + (of(f) ?? 0), 0)}` : ""}`
      : t.map((f) => `${word(f)} ${n(f.name)}${of(f) !== null ? ` of ${of(f)}` : ""}`).join(" · ");
  return { video: t.some((f) => f.accept === undefined || f.accept === "any" || f.accept === "video"), any: t.length > 0, line };
}

/** a try's prompt with its @Image1 / @Video1 names marked (the side panel) */
function promptParts(text: string) {
  return text.split(/(@(?:Image|Video|Audio)\d+)/g).map((part, i) => (i % 2 ? <span key={i} className="at">{part}</span> : part));
}

export default function StudioPlay({ studio, videoModels }: {
  /** SP1: the picture Studio (/studio/images) or the video one (/studio/videos) — its models, its page, its tries */
  studio: StudioKind;
  /** the catalog's video model ids (which Studio a try or a page belongs in) */
  videoModels: readonly string[];
}) {
  const router = useRouter();
  const vids = useMemo(() => new Set(videoModels), [videoModels]);
  const BASE = STUDIO_PATH[studio];
  const phone = useIsPhone();
  const [draft, setDraftState] = useState<StudioDraft | null>(null);
  const setDraft = useCallback((f: (d: StudioDraft) => StudioDraft) => setDraftState((d) => (d ? f(d) : d)), []);
  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
  const [info, setInfo] = useState<{ id: string; a: ModelInfoAnswer | null; err: string | null } | null>(null);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [sending, setSending] = useState(0);
  const [sheet, setSheet] = useState<{ tab: PickTab; reel: ReelItem | null } | null>(null);
  const [trending, setTrending] = useState<{ key: string; reels: ReelItem[] } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const runs = useStudioRuns("studio");
  const templates = useTemplates();
  /** "Your tries" narrowed to one template ("none" = made without one); null = all */
  const [tplShow, setTplShow] = useState<string | null>(null);
  const tries = useTries(useMemo(() => runs.tries.filter((t) => !isCharacterSwap(t.model)).map((t) => t.id), [runs.tries]));
  // CSW1: a Character swap try is read from its run's steps (what went in and out of each)
  const swapRuns = useSwapViews(useMemo(() => runs.tries.filter((t) => isCharacterSwap(t.model)).map((t) => t.id), [runs.tries]));
  const charMenu = useRef<CharacterMenuHandle>(null);

  // the page as left last time, or a try opened again (?open=<run>), or a template picked from the Templates page
  // (?template=<id>, ST2b — applied once the list is read)
  const [wantTpl, setWantTpl] = useState<string | null>(null);
  useEffect(() => {
    const base = loadDraft(studio, vids);
    try {
      window.localStorage.setItem(LAST_STUDIO_KEY, studio);
    } catch {
      /* no storage */
    }
    let open: string | null = null;
    let model: string | null = null;
    let tpl: string | null = null;
    try {
      const q = new URLSearchParams(window.location.search);
      const id = (q.get("open") ?? "").trim();
      open = /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
      model = q.get("model");
      const t = (q.get("template") ?? "").trim();
      tpl = /^[0-9a-f-]{36}$/i.test(t) ? t.toLowerCase() : null;
    } catch {
      open = null;
    }
    queueMicrotask(() => setDraftState(base));
    if (tpl && !open) {
      const want = tpl;
      queueMicrotask(() => setWantTpl(want));
      router.replace(BASE);
      return;
    }
    if (!open) return;
    const runId = open;
    let moved = false;
    getRun(runId)
      .then((v) => {
        const d = openedDraft({ studio: v.studio, inputs: v.inputs, model, characterId: null }, base);
        if (!d) throw new Error("That try does not hold what was sent.");
        // a try of the other kind opens in the other Studio
        const k = studioKindOf(d.model, vids);
        if (k !== studio) {
          moved = true;
          router.replace(`${STUDIO_PATH[k]}?open=${runId}${model ? `&model=${encodeURIComponent(model)}` : ""}`);
          return;
        }
        setDraftState(d);
        setSel(runId);
        toast({ kind: "ok", title: `Opened try ${runShortId(runId)}`, detail: "Its model, prompt, pictures and settings. Nothing is spent until you press Generate." });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Not opened", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => !moved && router.replace(BASE));
  }, [router, studio, BASE, vids]);
  useEffect(() => {
    if (draft) saveDraft(studio, draft);
  }, [draft, studio]);
  useEffect(() => {
    if (!wantTpl || !draft || templates.list === null) return;
    const t = templates.list.find((x) => x.id === wantTpl);
    queueMicrotask(() => {
      setWantTpl(null);
      if (!t) return toast({ kind: "err", title: "That template is gone", detail: "It was deleted." });
      setDraft((d) => ({ ...d, template: { id: t.id, name: t.name }, prompt: t.prompt }));
      toast({ kind: "ok", title: `Template “${t.name}”`, detail: "Its prompt is in the box. Pick the pictures, then Generate." });
    });
  }, [wantTpl, draft, templates.list, setDraft]);

  useEffect(() => {
    fetchCharacters()
      .then(setCharacters)
      .catch(() => setCharacters([]));
  }, []);

  const swapOn = isCharacterSwap(draft?.model);
  // Character swap is no catalog model: nothing to read for it
  const modelId = draft && !swapOn ? draft.model : null;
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
  // FM1: a free-text size ("W*H") becomes the Studio's formats × 1K / 2K / 4K (lib/studio/freeSize); the Playground keeps the raw field
  // FM2: Wan 2.7 / 2.7 Pro image-edit's size too, as formats × 1K / 2K sent as "W*H"
  const model = useMemo(() => (model0 ? { ...model0, fields: studioFieldsOf(model0.id, model0.fields, model0.kind === "video" ? "video" : "image") } : null), [model0]);
  const infoErr = info && info.id === modelId ? info.err : null;

  const character = characters?.find((c) => c.id === draft?.characterId) ?? null;
  const tagChars = useMemo(() => (characters ?? []).map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c) })), [characters]);
  const agencyName = character?.agency_names?.[0] ?? null;
  const herPics = useMemo(() => characterPictureGroups(character), [character]);

  // the Trending row: her reels when the agency gave her name to some, else the newest
  const trendKey = agencyName ?? "";
  useEffect(() => {
    let live = true;
    readTrendingReels(trendKey || null, TRENDING_ROW)
      .then(async (reels) => (reels.length || !trendKey ? reels : readTrendingReels(null, TRENDING_ROW)))
      .then((reels) => live && setTrending({ key: trendKey, reels }))
      .catch(() => live && setTrending({ key: trendKey, reels: [] }));
    return () => {
      live = false;
    };
  }, [trendKey]);
  const trendReels = trending && trending.key === trendKey ? trending.reels : null;

  const pics = useMemo(() => draft?.pictures ?? [], [draft?.pictures]);
  const kind: "image" | "video" = model?.kind === "video" ? "video" : "image";
  // ST1: only the shown settings are restored (a saved value for a hidden one — an old try, a template — is ignored)
  const settings = useMemo(() => (draft && model ? studioShownSettings(model.fields, draft.settings[model.id] ?? {}, kind) : {}), [draft, model, kind]);
  // the pictures the try sends: the page keeps the ones left out (UR1), the model never gets them
  const used = useMemo(() => usedPictures(pics), [pics]);
  const media = useMemo(() => used.map((p) => ({ url: p.url, kind: p.kind })), [used]);
  const takes = model ? takesOf(model.fields, media) : { video: false, any: true, line: String(media.length) };
  // the model's own settings, as the Playground shows them (panelOf); a shape setting "Like picture 1" reads its shape
  const allMedia = useMemo(() => pics.map((p) => ({ url: p.url, kind: p.kind })), [pics]);
  const sizes = useMediaSize(allMedia);
  const firstPic = used.find((p) => p.kind === "image");
  const firstSizeRead = firstPic ? sizes.get(firstPic.url) : null;
  const firstSize = firstSizeRead === undefined ? undefined : firstSizeRead ? { w: firstSizeRead.w, h: firstSizeRead.h } : null;
  // CSW1: Character swap's press (its place is the first picture sent: firstSize is its size)
  const swap = useSwapPress({ on: swapOn, draft, character, placeSize: firstSize, add: runs.add, select: setSel });
  // a reference opened big (Bartolic: "when we click on reference it should display bigger") — THE lightbox, ← → through
  // the references in their order
  const [lb, setLb] = useState<string | null>(null);
  const lbItems = useMemo<LbItem[]>(
    () =>
      pics.map((p, i) => {
        const s = sizes.get(p.url);
        const ar = s ? s.w / s.h : p.kind === "video" ? 9 / 16 : 3 / 4;
        return {
          key: p.url,
          url: p.url,
          video: p.kind === "video",
          ar,
          ratio: s ? ratioOf(s.w, s.h) : "",
          id: `Reference ${i + 1}`,
          name: p.label || p.from,
          sub: p.from,
          seconds: s?.seconds ?? 0,
          sources: [],
          info: [{ label: "From", value: p.from || "—" }],
          file: { type: (p.url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toUpperCase() || (p.kind === "video" ? "MP4" : "PNG"), bytes: null },
          link: null,
          thumb: p.url,
        };
      }),
    // sizes: the shared map, read again on each render the reads cause
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pics, sizes, sizes.size],
  );
  // DU1: the Duration's "Auto" = the reference video's length (@Video1, read from the file's metadata in the browser)
  const refVideo = used.find((p) => p.kind === "video");
  const refRead = refVideo ? sizes.get(refVideo.url) : undefined;
  const refSeconds: number | null | undefined | false = !refVideo ? false : refRead === undefined ? undefined : (refRead?.seconds ?? null);
  const dur = useMemo(() => autoDurationOf(model?.kind === "video" ? model.fields : [], settings, refSeconds), [model, settings, refSeconds]);
  const formValues = useMemo<Record<string, FieldValue>>(() => (model ? { ...initialValues(model.fields), ...studioDefaults(model.fields), ...dur.shown } : {}), [model, dur.shown]);
  const panel0 = model ? panelOf(model, formValues) : null;
  // ST1: the Studio shows only the shape and the resolution (Image) / resolution, length, shape, sound (Video); the rest is
  // set by the rule table at send time (studioAuto) — the price below is read from the very inputs Generate sends
  const panel = panel0 ? { ...panel0, settings: withAutoDuration(panel0.settings.filter((r) => studioShown(r.field, kind)), dur) } : null;
  const sent0 = model ? sentSettings(model.fields, dur.sent, firstSize, kind) : { settings: {}, waiting: false };
  const sent = model ? { ...sent0, settings: studioAuto(model.fields, sent0.settings, kind) } : sent0;
  const built = model && draft ? buildStudioInputs(model.fields, draft.prompt, sent.settings, media) : null;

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

  // ── pictures ──
  const has = useCallback((url: string) => pics.some((p) => p.url === url), [pics]);
  /** why one more of this kind does not fit the model (null = it does) */
  const noRoom = (list: readonly StudioPic[]): string | null => {
    if (!model) return null;
    const p = placeMedia(model.fields, usedPictures(list).map((x) => ({ url: x.url, kind: x.kind })), false);
    return p.ok ? null : p.error;
  };
  // pictures the model has no room for are still added, left out (UR1: "I could have 10 references but only use 2")
  const placed = (cur: readonly StudioPic[], list: readonly StudioPic[], first: boolean) => {
    let next = [...cur];
    let why: string | null = null;
    let out = 0;
    for (const pic of first ? [...list].reverse() : list) {
      if (next.some((p) => p.url === pic.url)) continue;
      const full = noRoom(withPicture(next, picUsed(pic, true), null, first) ?? next);
      if (full) (why = full), out++;
      next = withPicture(next, picUsed(pic, !full), null, first) ?? next;
    }
    return { next, changed: next.length !== cur.length, why, out };
  };
  const addAll = (list: readonly StudioPic[], first = false) => {
    const r = placed(draft?.pictures ?? [], list, first);
    if (!r.changed) return;
    if (r.why) toast({ kind: "ok", title: r.out > 1 ? `${r.out} added, left out` : "Added, left out", detail: `${model?.name ?? "This model"}: ${r.why} Tick one to use it.` });
    setDraft((d) => ({ ...d, pictures: placed(d.pictures, list, first).next }));
  };
  const add = (pic: StudioPic, first: boolean) => addAll([pic], first);
  /** a picture in or out of the try (it stays on the page either way) */
  const toggleUse = (url: string) => {
    const cur = draft?.pictures ?? [];
    const on = cur.some((p) => p.url === url && p.off);
    const next = cur.map((p) => (p.url === url ? picUsed(p, on) : p));
    const why = on ? noRoom(next) : null;
    if (why) return toast({ kind: "err", title: `${model?.name ?? "This model"}: not used`, detail: `${why} Leave another one out first.` });
    setDraft((d) => ({ ...d, pictures: d.pictures.map((p) => (p.url === url ? picUsed(p, on) : p)) }));
  };
  const togglePic = (pic: StudioPic) => {
    if (has(pic.url)) return setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== pic.url) }));
    add(pic, false);
  };
  const addFirst = (pic: StudioPic) => add(pic, true);
  // pictures (and videos, when the model takes one) dropped on the Pictures area: as Add › Upload
  const drop = useMediaDrop({ accept: !swapOn && takes.video ? "media" : "image", off: !swapOn && !takes.any, onPics: (ps) => (swapOn ? ps[0] && setPlace(ps[0]) : addAll(ps)) });
  // CSW1: Character swap's picture to reproduce — first and sent; the page's other pictures stay (left as they were)
  const setPlace = (pic: StudioPic) => setDraft((d) => ({ ...d, pictures: [picUsed(pic, true), ...d.pictures.filter((p) => p.url !== pic.url)] }));
  const setSwapSettings = (x: SwapSettings) => setDraft((d) => ({ ...d, settings: { ...d.settings, [CHARACTER_SWAP]: { quality: x.quality, shape: x.shape } } }));
  const movePic = (from: number, to: number) => setDraft((d) => ({ ...d, pictures: moved(d.pictures, from, to) }));
  const reorder = useReorder(movePic);

  const pickModel = (id: string) => setDraft((d) => ({ ...d, model: id }));
  const setSetting = (name: string, v: FieldValue) =>
    setDraft((d) => {
      const cur = { ...(d.settings[d.model] ?? {}) };
      if (v === null || v === "" || Array.isArray(v)) delete cur[name];
      else cur[name] = v;
      return { ...d, settings: { ...d.settings, [d.model]: cur } };
    });

  // ── Generate: one run per try ──
  const generate = async () => {
    if (swapOn) return void swap.generate();
    if (!draft || sending) return;
    if (!model) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    if (sent.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading picture 1's size. Try again in a moment." });
    if (dur.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading the video's length. Try again in a moment." });
    const b = buildStudioInputs(model.fields, draft.prompt, sent.settings, media);
    if (!b.ok) return toast({ kind: "err", title: "Not sent", detail: b.error });
    if (!(await lowResOk(model.fields, b.inputs, setSetting))) return;
    // the character: her chip, else the one whose pictures these are (so the try is hers in the Feed)
    const guess = characterOfMedia(media.map((m) => m.url));
    const who = draft.characterId ?? (guess && characters?.some((c) => c.id === guess) ? guess : null);
    const n = draft.tries;
    setSending(n);
    const stamp = stampOf(draft, draft.template ? (templates.list?.find((t) => t.id === draft.template!.id)?.prompt ?? null) : null);
    for (let i = 0; i < n; i++) {
      const id = crypto.randomUUID();
      runs.add({ id, at: Date.now(), model: model.id, template: draft.template, original: null });
      if (i === 0) setSel(id);
      try {
        const out = (await runDefinition({
          definition: modelDefinition(model, { advanced: true }),
          inputs: b.inputs,
          id,
          ...(who ? { characterId: who } : {}),
          note: studioNoteOf(model.name, draft.template?.name),
          stamp: { model: model.id, provider: "atlas" },
          studio: stamp as unknown as Record<string, unknown>,
        })) as RunStartAnswer;
        if (out.status === "failed" || out.status === "cancelled") {
          const e = (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error;
          setErrs((m) => ({ ...m, [id]: e ?? "The run failed." }));
        }
      } catch (e) {
        if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog("atlas");
        setErrs((m) => ({ ...m, [id]: e instanceof Error ? e.message : String(e) }));
        if (e instanceof WorkflowsApiError && e.status === 428) break;
      } finally {
        setSending((x) => Math.max(0, x - 1));
      }
    }
    setSending(0);
    tries.refresh();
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

  // ── the try on show ──
  // UR2 (Bartolic: "when i click on recent generations it should actually go back to that"): a tap on a try shows it
  // AND puts its inputs back — its model, its pictures in their order, its prompt as typed, its settings (its stamp,
  // as ?open= does). The number of tries stays the page's. A later tap wins over a slower earlier read.
  const tapped = useRef<string | null>(null);
  const backTo = (t: Tile, no: number) => {
    setSel(t.key);
    tapped.current = t.key;
    getRun(t.id)
      .then((v) => {
        if (tapped.current !== t.key) return;
        const d = draft && openedDraft({ studio: v.studio, inputs: v.inputs, model: null, characterId: null }, draft);
        if (!d) throw new Error("That try does not hold what was sent.");
        setDraftState(d);
        const what = t.take !== null ? "Its picture, her and the settings." : "Its pictures, prompt and settings.";
        toast({ kind: "ok", title: `Try ${no}'s inputs are back`, detail: `${what} Nothing is spent until you press Generate.` });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Its inputs were not read", detail: e instanceof Error ? e.message : String(e) }));
  };
  // SP1: this Studio's tries only (a picture model's in the Image Studio, a video model's in the Video Studio)
  const list = useMemo(() => tilesOf(runs.tries.filter((t) => studioKindOf(t.model, vids) === studio)), [runs.tries, studio, vids]);
  // ST2: the tries per template ("see what kind of prompt templates were outputed") — the strip can show one's alone
  const byTpl = triesByTemplate(list);
  const tplOn = tplShow && (tplShow === "none" ? byTpl.none > 0 : byTpl.by.some((g) => g.id === tplShow)) ? tplShow : null;
  const strip = tplOn ? list.filter((t) => (tplOn === "none" ? !t.template : t.template?.id === tplOn)) : list;
  // a run opened by its id (?open=) shows its first take
  const shown = list.find((t) => t.key === sel) ?? list.find((t) => t.key === `${sel}#1`) ?? list[0] ?? null;
  const v = shown && shown.take === null ? tries.byId[shown.id] : undefined;
  const swapView = shown && shown.take !== null ? swapRuns.byId[shown.id] : undefined;
  const shownErr = shown ? (errs[shown.id] ?? (v?.status === "failed" ? v.error : null)) : null;
  const working = list.some((t) => (t.take !== null ? !runEnded(swapRuns.byId[t.id]) : !errs[t.id] && tries.byId[t.id]?.status !== "done" && tries.byId[t.id]?.status !== "failed"));
  const now = useNow(working);
  const shownNo = shown ? list.length - list.indexOf(shown) : 0;
  const shownUrl = v?.status === "done" ? v.url : null;
  // a Character swap try: its steps, read from its run (the strip's tiles too)
  const swapTiles = useMemo(() => {
    const out: Record<string, ReturnType<typeof swapTryOf>> = {};
    for (const t of list) if (t.take !== null && swapRuns.byId[t.id]) out[t.key] = swapTryOf(swapRuns.byId[t.id], t.take, null);
    return out;
  }, [list, swapRuns.byId]);
  const swapState = shown ? swapTiles[shown.key]?.status : undefined;
  const swapResult = shown ? (swapTiles[shown.key]?.result ?? null) : null;
  const ambientUrl = shownUrl && v?.kind === "image" ? shownUrl : (swapResult ?? (pics[0]?.kind === "image" ? pics[0].url : null));
  useAmbient(ambientUrl ? thumbUrl(ambientUrl, 400) : null);

  const asPicture = (url: string, label: string, from: string) => togglePic({ url, kind: kindOfUrl(url), label, from });
  const makeVideo = (url: string, label: string, from: string) => {
    // SP1: in the Video Studio, this picture first
    const vd = loadDraft("video", vids);
    saveDraft("video", { ...vd, model: WAN_PRIME, pictures: [{ url, kind: "image" as const, label, from }, ...vd.pictures.filter((p) => p.url !== url && p.kind === "image")].slice(0, 4) });
    router.push(STUDIO_PATH.video);
    toast({ kind: "ok", title: "Video Studio: Wan 3.0 Prime, with this picture first", detail: "Write the video's prompt, then Generate." });
  };
  // CSW1: a Character swap try's own buttons — Use again (its picture, her and the settings back in the bar), Cancel,
  // Swap again (a new try from this one's run)
  const swapUseAgain = (view: RunView, no: number) => {
    if (!draft) return;
    const d = openedDraft({ studio: view.studio, inputs: view.inputs, model: null, characterId: null }, draft);
    if (!d) return toast({ kind: "err", title: "Its inputs were not read", detail: "That try does not hold what was sent." });
    setDraftState(d);
    toast({ kind: "ok", title: `Try ${no} is back in the bar`, detail: "Its picture, her and the settings. Nothing is spent until you press Generate." });
  };
  const swapCancel = (runId: string) =>
    void cancelRun(runId)
      .catch((e: unknown) => toast({ kind: "err", title: "Not cancelled", detail: e instanceof Error ? e.message : String(e) }))
      .finally(swapRuns.refresh);
  const swapAgain = (view: RunView, take: number, no: number) => (reuse: SwapReuse) => swap.swapAgain(view, take, no, reuse);

  // SL1 (layout A4): the try on show at its own shape — its size read once (as the "Like picture 1" setting reads one)
  const shownKind = v?.kind ?? "image";
  const shownMedia = useMemo(() => (shownUrl ? [{ url: shownUrl, kind: shownKind }] : []), [shownUrl, shownKind]);
  const shownSizes = useMediaSize(shownMedia);
  const shownSize = shownUrl ? shownSizes.get(shownUrl) : null;
  const shownAr = shownSize ? shownSize.w / shownSize.h : shownKind === "video" ? 9 / 16 : 3 / 4;
  // SL1: the try's own inputs for its side panel (the prompt, what was sent with it, the engine and her) — the run's stamp,
  // read once a try has ended; "Use again" puts them back in the three steps (as a tap on a try does, UR2)
  const [usedBy, setUsedBy] = useState<Record<string, { view: { studio?: unknown; inputs?: unknown }; model: string } | "none">>({});
  const shownId = shown?.id ?? null;
  const shownModel = shown?.model ?? "";
  const shownEnded = v?.status === "done" || v?.status === "failed";
  const shownRead = shownId ? usedBy[shownId] : undefined;
  useEffect(() => {
    if (!shownId || !shownEnded || shownRead) return;
    let live = true;
    getRun(shownId)
      .then((rv) => live && setUsedBy((m) => ({ ...m, [shownId]: { view: { studio: rv.studio, inputs: rv.inputs }, model: shownModel } })))
      .catch(() => live && setUsedBy((m) => ({ ...m, [shownId]: "none" })));
    return () => {
      live = false;
    };
  }, [shownId, shownEnded, shownModel, shownRead]);
  const shownUsed = shownRead && shownRead !== "none" ? openedDraft({ ...shownRead.view, model: shownRead.model, characterId: null }, newDraft()) : null;
  // SL1b: "Copy" on the side panel's prompt — the try it was pressed on, so "Copied" leaves with it
  const [copiedTry, setCopiedTry] = useState<string | null>(null);
  const copiedT = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedT.current) clearTimeout(copiedT.current);
  }, []);
  const copyPrompt = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedTry(id);
    if (copiedT.current) clearTimeout(copiedT.current);
    copiedT.current = setTimeout(() => setCopiedTry(null), 1400);
  };
  /** "Add pictures": the tab on show (null = hers when she is picked, else Trending) */
  const [addTab, setAddTab] = useState<"her" | "tpl" | "trending" | "upload" | null>(null);
  const [setsOpen, setSetsOpen] = useState(false);
  // SL1c: step 3 taller by its top edge (desktop), kept per person and per Studio
  const me = useTeam().actor.id;
  const s3 = usePromptGrow({ on: !phone && !!draft, studio, who: me });
  const useAgain = () => {
    if (!shown || !draft || !shownRead || shownRead === "none") return;
    const d = openedDraft({ ...shownRead.view, model: shownRead.model, characterId: null }, draft);
    if (!d) return toast({ kind: "err", title: "Its inputs were not read", detail: "That try does not hold what was sent." });
    tapped.current = shown.id;
    setDraftState(d);
    setAddTab(null);
    toast({ kind: "ok", title: `Try ${shownNo} is back in the steps`, detail: "Its engine, character, pictures, prompt and settings. Nothing is spent until you press Generate." });
  };

  if (!draft) return <div className="bp st st-play" />;

  const refs = promptRefs(used, kind);
  const perTry = estimate;
  const total = perTry !== null ? perTry * draft.tries : null;
  // Smart duration: the model picks the length, so the estimate is the most a try can cost
  const upTo = Number(formValues.duration) === SMART_DURATION ? "≤ " : "";
  const twin = wanTwin(draft.model);
  // the numbers (and the prompt's @ names) count only the pictures sent; one left out shows none
  const usedNums = picNumbers(used);
  const picNums = pics.map((p) => (p.off ? "" : usedNums[used.indexOf(p)]));
  const offCount = pics.length - used.length;
  // SL1: the Add tab on show — hers once she is picked, else Trending
  const tab = addTab ?? (character ? "her" : "trending");
  /** a tile of the Add grid: a tap puts it in (or takes it out of) "Sent with the prompt" */
  const tile = (pic: StudioPic) => {
    const on = has(pic.url);
    return (
      <button key={pic.url} type="button" className={`st-pt${on ? " on" : ""}`} onClick={() => togglePic(pic)} aria-pressed={on} title={`${pic.label}${on ? " · in" : ""}`}>
        <span className="m">
          <Media url={pic.url} kind={pic.kind} />
          <span className={`ck${on ? " on" : ""}`}>{on ? Icon.check(11) : null}</span>
        </span>
      </button>
    );
  };
  // the folded Settings row names the chosen options (resolution, length…), at most three
  const setsLine = (panel?.settings ?? [])
    .filter((r) => !isShapeField(r.field) && r.field.options?.length)
    .map((r) => r.options.find((o) => o.on)?.label ?? "") // SZ1: the row's labels (a size reads its class); SZ1b: the option shown selected (a hidden size → its kept one)
    .filter(Boolean)
    .slice(0, 3)
    .join(" · ");

  return (
    <div className="bp st st-play">
      <header className="bp-bar st-bar">
        <span className="bp-glass" aria-hidden />
        <div className="bp-title">
          <span className="t">{studio === "video" ? "Video Studio" : "Image Studio"}</span>
        </div>
        <div className="bp-next">
          {twin ? (
            <Seg label="Wan 3.0 Prime or Wan 3.0" value={draft.model.includes("/wan-3.0-prime/") ? "prime" : "normal"} options={[{ value: "prime", label: "Prime" }, { value: "normal", label: "Normal" }]} onPick={(x) => pickModel(twin[x === "prime" ? 0 : 1])} />
          ) : null}
          {studio === "image" ? (
            <Link className="bp-go ghost" href="/studio/carousel" title="Carousel: a photo post made again, slide by slide">
              Carousel
            </Link>
          ) : null}
        </div>
      </header>
      <div className="bp-body">
        <aside className="bp-side">
          <span className="bp-glass side" aria-hidden />
          <div className="bp-scroll">
            {infoErr ? <div className="bp-err">{infoErr}</div> : null}
            {model?.unsupported ? <div className="bp-err">This model cannot run here: {model.unsupported}</div> : null}
            {/* SL1 · the engine and her, side by side (CSW1: no numbered headings; each block keeps its name for screen readers) */}
            <section className="bp-sec st-step" aria-label="Engine and character">
              <div className="st-s1">
                <div className="st-model">
                  <EnginePicker kind={studio} value={draft.model} onPick={pickModel} />
                </div>
                <div className="st-char">
                  <CharacterMenu
                    ref={charMenu}
                    characters={characters}
                    value={draft.characterId}
                    onPick={(id) => {
                      setDraft((d) => ({ ...d, characterId: id }));
                      setAddTab(null);
                    }}
                  />
                </div>
              </div>
            </section>
            {swapOn ? (
              <SwapBlock
                place={swap.place}
                her={swap.her}
                drop={drop}
                onAdd={() => setSheet({ tab: "trending", reel: null })}
                onRemove={() => swap.place && togglePic(swap.place)}
                onPickHer={character ? null : () => charMenu.current?.open()}
              />
            ) : (
            /* SL1 · what is sent with the prompt first, then where pictures come from (one grid under four tabs) */
            <section className={`bp-sec st-step bp-dropzone${drop.over ? " over" : ""}`} aria-label={takes.video ? "Media" : "Pictures"} {...drop.bind}>
              <DropHint drop={drop} />
              <div className="hd">
                <span className="l">Sent with the prompt</span>
                <span className="c">
                  {takes.line} · in this order{offCount ? ` · ${offCount} left out` : ""}
                </span>
                {pics.length ? (
                  <button type="button" className="lnk" onClick={() => setDraft((d) => ({ ...d, pictures: [] }))}>
                    Clear
                  </button>
                ) : null}
              </div>
              <div className="bp-pics st-tray">
                {pics.map((p, i) => {
                  const num = picNums[i];
                  return (
                    <div
                      key={p.url}
                      className={`bp-pic st-pic${p.off ? " off" : ""}${reorder.dragging === i ? " moving" : ""}${reorder.target === i && reorder.dragging !== i ? " target" : ""}`}
                      title={`${p.label} · ${p.from}${p.off ? " · left out" : ""} · drag to move it`}
                      {...reorder.itemProps(i)}
                    >
                      <div className="th">
                        <button type="button" className="st-big" onClick={() => setLb(p.url)} aria-label={`See ${p.label || "it"} bigger`} title="See it bigger">
                          <Media url={p.url} kind={p.kind} />
                        </button>
                        {num ? <span className="n">{num}</span> : null}
                        <button
                          type="button"
                          className={`tick${p.off ? "" : " on"}`}
                          onClick={() => toggleUse(p.url)}
                          aria-pressed={!p.off}
                          aria-label={`${p.label || "This picture"}: ${p.off ? "left out, tap to use it" : "used, tap to leave it out"}`}
                          title={p.off ? "Left out — tap to use it" : "Used — tap to leave it out"}
                        >
                          <span>{p.off ? null : Icon.check(10)}</span>
                        </button>
                      </div>
                      <button type="button" className="rm" onClick={() => togglePic(p)} aria-label={`Remove ${p.label}`}>
                        {Icon.x(9)}
                      </button>
                      {pics.length > 1 ? (
                        <span className="mv">
                          <button type="button" onClick={() => movePic(i, i - 1)} disabled={i === 0} aria-label="Earlier">
                            ‹
                          </button>
                          <button type="button" onClick={() => movePic(i, i + 1)} disabled={i === pics.length - 1} aria-label="Later">
                            ›
                          </button>
                        </span>
                      ) : null}
                    </div>
                  );
                })}
                {takes.any ? (
                  <div className="bp-pic add">
                    <button type="button" className="th" onClick={() => setSheet({ tab: "trending", reel: null })} aria-label={takes.video ? "Add media from everywhere" : "Add a picture from everywhere"} title="Trending, Saved, Characters, Library, My results, Upload">
                      {Icon.plus(18)}
                    </button>
                  </div>
                ) : null}
              </div>
              {!takes.any && model ? <div className="bp-note">{model.name} takes no pictures: the prompt only.</div> : null}
              {built && !built.ok && pics.length && draft.prompt.trim() ? <div className="bp-err">{built.error}</div> : null}
              <div className="hd st-addhd">
                <span className="l">{takes.video ? "Add media" : "Add pictures"}</span>
              </div>
              <div className="st-tabs st-addtabs" role="tablist" aria-label={takes.video ? "Add media" : "Add pictures"}>
                {(
                  [
                    ["her", "Her photos", character ? herPics.pictures.length : null],
                    ["tpl", "Templates", character ? herPics.templates.length : null],
                    ["trending", "Trending", null],
                    ["upload", "Upload", null],
                  ] as const
                ).map(([key, label, n]) => (
                  <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "on" : undefined} onClick={() => setAddTab(key)}>
                    {label}
                    {n ? <span className="ct">{n}</span> : null}
                  </button>
                ))}
              </div>
              <div className="st-addbody" role="tabpanel">
                {tab === "her" || tab === "tpl" ? (
                  !character ? (
                    <div className="bp-note">Pick her in step 1 to see her {tab === "her" ? "photos" : "templates"}.</div>
                  ) : (tab === "her" ? herPics.pictures : herPics.templates).length ? (
                    <div className={`st-addgrid${tab === "tpl" ? " tpl" : ""}`}>
                      {(tab === "her" ? herPics.pictures : herPics.templates).map((p) => tile({ url: p.url, kind: kindOfUrl(p.url), label: p.label, from: character.name }))}
                    </div>
                  ) : (
                    <div className="bp-note">
                      {character.name} has no {tab === "her" ? "reference pictures" : "templates"} yet (Characters › {character.name}).
                    </div>
                  )
                ) : tab === "trending" ? (
                  <>
                    <div className="st-addline">
                      <span className="c">{agencyName && trendReels?.length ? `For ${agencyName}` : "Newest"}</span>
                      <button type="button" className="lnk" onClick={() => setSheet({ tab: "trending", reel: null })}>
                        Browse all
                      </button>
                    </div>
                    <div className="st-addgrid reels">
                      {trendReels === null
                        ? Array.from({ length: 8 }, (_, i) => (
                            <span key={i} className="st-reel">
                              <span className="rs-skel" />
                            </span>
                          ))
                        : trendReels.map((r) => (
                            <button key={r.id} type="button" className="st-reel" onClick={() => setSheet({ tab: "trending", reel: r })} title={`@${r.handle} — pick a frame${takes.video ? " or the reel" : ""}`}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              {r.poster ? <img src={r.poster} alt="" loading="lazy" /> : null}
                              <span className="h">@{r.handle}</span>
                            </button>
                          ))}
                    </div>
                    {trendReels && !trendReels.length ? <div className="bp-note">No reels in Trending yet.</div> : null}
                  </>
                ) : (
                  <UploadTab drop={drop} takesVideo={takes.video} tile={tile} />
                )}
              </div>
            </section>
            )}
          </div>
          {swapOn ? (
            <SwapFoot
              settings={swap.settings}
              qualities={swap.qualities}
              onSettings={setSwapSettings}
              tries={draft.tries}
              onTries={(n) => setDraft((d) => ({ ...d, tries: n }))}
              price={swap.price}
              blocked={swap.blocked}
              sending={swap.sending}
              onGenerate={() => void generate()}
            />
          ) : (
          /* SL1 · pinned: the prompt (its template menu), the settings folded, the tries and Generate */
          <div ref={s3.ref} className={`bp-foot st-foot st-s3${s3.grown ? " grown" : ""}`} style={s3.style} aria-label="Prompt, settings and Generate">
            {s3.handle ? (
              <div className="st-s3grip" role="separator" aria-orientation="horizontal" aria-label="Resize the prompt" title="Drag to make the prompt taller · double-click for the default" tabIndex={0} {...s3.handle}>
                <span aria-hidden />
              </div>
            ) : null}
            <div className="st-sthd">
              {used.length ? (
                <span className="st-s3pics" aria-label={`Sent with the prompt: ${used.length}`}>
                  <span className="c">Sent with the prompt · {used.length}</span>
                  {used.slice(0, 4).map((p, i) => (
                    <span key={p.url} className="th">
                      <Media url={p.url} kind={p.kind} />
                      <span className="n">{usedNums[i]}</span>
                    </span>
                  ))}
                </span>
              ) : null}
              <TemplatePicker
                list={templates.list}
                value={draft.template}
                prompt={draft.prompt}
                characters={tagChars}
                characterId={draft.characterId}
                kind={studio}
                engine={(studio === "video" ? familyOf : imageFamilyOf)({ id: draft.model, family: model?.family ?? "", vendor: model?.vendor ?? "" }).key}
                onPick={(t, keep) => setDraft((d) => ({ ...d, template: t ? { id: t.id, name: t.name } : null, prompt: t && !keep ? t.prompt : d.prompt }))}
                onSave={templates.save}
                onRemove={templates.remove}
              />
            </div>
            <PromptBox value={draft.prompt} onChange={(x) => setDraft((d) => ({ ...d, prompt: x }))} refs={refs} rows={4} hint={false} placeholder="Write the prompt. Type @ to tag a picture." />
            {panel && panel.settings.length ? (
              <div className={`st-sets${setsOpen ? " open" : ""}`}>
                <button type="button" className="st-setsbtn" aria-expanded={setsOpen} onClick={() => setSetsOpen((o) => !o)}>
                  <span className="l">Settings</span>
                  <span className="c">{setsLine}</span>
                  <span className="ch">{Icon.chevron(12)}</span>
                </button>
                {setsOpen ? (
                  <div className="pg-settings st-settings">
                    <div className="rows">
                      {panel.settings.map((row) =>
                        isShapeField(row.field) ? (
                          <div key={row.field.name} className="pg-row block" data-field={row.field.name}>
                            <span className="l">{row.label}</span>
                            <ShapePicker field={row.field} value={settings[row.field.name]} first={firstSize} kind={kind} start onPick={(v) => setSetting(row.field.name, v)} />
                          </div>
                        ) : (
                          <Setting key={row.field.name} row={row} value={formValues[row.field.name]} phone={phone} onValue={(v) => setSetting(row.field.name, v)} />
                        ),
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="st-gen">
              <span className="st-tries">
                <span className="l">Tries</span>
                <Seg label="Tries per press" value={String(draft.tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => setDraft((d) => ({ ...d, tries: Number(x) }))} />
              </span>
              <span className="sp" />
              <button type="button" className="bp-gen" onClick={() => void generate()} disabled={!model || sending > 0} title={perTry !== null ? `${upTo || "≈ "}${money(perTry)} a try${upTo ? " (Smart length: at most this)" : ""}, on your Atlas key` : "On your Atlas key"}>
                {Icon.spark(14)}
                {sending > 0 ? "Sending…" : "Generate"}
                {total !== null ? <span className="pr">{upTo}{money(total)}</span> : null}
                <span className="k">⌘↵</span>
              </button>
            </div>
          </div>
          )}
        </aside>
        <main className={`bp-main${list.length ? "" : " empty"}`}>
          <div className="bp-out">
            {shown && shown.take !== null ? (
              <SwapTry
                key={shown.key}
                no={shownNo}
                take={shown.take}
                view={swapView}
                characterName={characters?.find((c) => c.id === swapView?.inputs.characterId)?.name ?? null}
                when={swapState === "done" ? ago(shown.at, now) : swapState === "failed" || swapState === "cancelled" ? swapState : `generating · ${clock(Math.max(0, now - shown.at) / 1000)}`}
                inPictures={has}
                onUseAgain={() => swapView && swapUseAgain(swapView, shownNo)}
                onUseAsPicture={(url) => asPicture(url, `Try ${shownNo}`, SWAP_NAME)}
                onMakeVideo={(url) => makeVideo(url, `Try ${shownNo}`, SWAP_NAME)}
                onSwapAgain={swapView ? swapAgain(swapView, shown.take, shownNo) : async () => {}}
                onCancel={() => swapCancel(shown.id)}
              />
            ) : (
              <>
              <div className="hd">
                {shown ? (
                  <>
                    <b>Try {shownNo}</b>
                    <span className="st">
                      {engineLabel(shown.model)}{shown.template ? ` · ${shown.template.name}` : ""} · {shownErr ? "failed" : v?.status === "done" ? ago(shown.at, now) : `generating · ${clock(Math.max(0, now - shown.at) / 1000)}`}
                    </span>
                    <span className="sp" />
                    {shownUrl ? (
                      <>
                        <DownloadButton url={shownUrl} />
                        <a className="bp-hbtn" href={shownUrl} target="_blank" rel="noreferrer">
                          {Icon.open(12)} Original
                        </a>
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    <b>Output</b>
                    <span className="st">No tries yet</span>
                  </>
                )}
              </div>
              <div className={`st-view${shown && shownEnded ? " with-info" : ""}`}>
                <div className="stage">
                  {!shown ? (
                    <div className="bp-emptyout">
                      <span className="ic">{kind === "video" ? Icon.film(26) : Icon.image(26)}</span>
                      <b>Nothing generated yet</b>
                      <span>{swapOn ? "Pick the engine and her, give it a picture, then Generate." : "Pick the engine and her, add pictures, write the prompt, then Generate. Every try stays below."}</span>
                    </div>
                  ) : shownUrl && v ? (
                    <div className="st-fit">
                      <span className={`bp-media st-true${v.kind === "video" ? " vid" : ""}`} style={{ "--ar": String(shownAr) } as CSSProperties}>
                        <Media url={shownUrl} kind={v.kind} big />
                      </span>
                    </div>
                  ) : (
                    <div className={`bp-media wait${shownErr ? " bad" : ""}`}>
                      {shownErr ? (
                        <span className="fail">
                          <b>Failed</b>
                          <span>{shownErr}</span>
                        </span>
                      ) : (
                        <>
                          <span className="rs-skel" />
                          <span className="word">
                            Generating <span className="num">{clock(Math.max(0, now - shown.at) / 1000)}</span>
                          </span>
                          <span className="bar">
                            <ProgressBar pct={null} sweep label="Generating" />
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
                {shown && shownEnded ? (
                  <aside className="st-info" aria-label={`Try ${shownNo}: what was sent`}>
                    {shownRead === undefined ? (
                      <div className="st-infoskel">
                        <span className="rs-skel" />
                        <span className="rs-skel" />
                        <span className="rs-skel" />
                      </div>
                    ) : !shownUsed ? (
                      <div className="bp-note">What this try was sent with could not be read.</div>
                    ) : (
                      <>
                        {/* SL1b: Use again, the engine and the pictures stay on top; the prompt takes what is left and scrolls in its box */}
                        <button type="button" className="bp-hbtn st-again" onClick={useAgain} title="Put this try's engine, character, pictures, prompt and settings back in the steps">
                          {Icon.undo(12)} Use again
                        </button>
                        <div className="st-infosec">
                          <span className="k">{shownUsed.characterId ? "Engine · character" : "Engine"}</span>
                          <span className="v">
                            {modelLabel(shownUsed.model)}
                            {shownUsed.characterId ? ` · ${characters?.find((c) => c.id === shownUsed.characterId)?.name ?? "her"}` : ""}
                          </span>
                        </div>
                        {usedPictures(shownUsed.pictures).length ? (
                          <div className="st-infosec">
                            <span className="k">Sent with it</span>
                            <span className="st-infopics">
                              {usedPictures(shownUsed.pictures).map((p, i) => (
                                <span key={p.url} className="th" title={`${p.label}${p.from ? ` · ${p.from}` : ""}`}>
                                  <Media url={p.url} kind={p.kind} />
                                  <span className="n">{i + 1}</span>
                                </span>
                              ))}
                            </span>
                          </div>
                        ) : null}
                        <div className="st-infosec st-infoprsec">
                          <span className="st-infohd">
                            <span className="k">Prompt</span>
                            {shownUsed.prompt.trim() ? (
                              <button type="button" className="bp-hbtn st-copy" onClick={() => copyPrompt(shown.id, shownUsed.prompt)} title="Copy this try's prompt">
                                {copiedTry === shown.id ? (
                                  <>
                                    {Icon.check(11)} Copied
                                  </>
                                ) : (
                                  "Copy"
                                )}
                              </button>
                            ) : null}
                          </span>
                          <p className="st-infoprompt" tabIndex={0}>
                            {shownUsed.prompt.trim() ? promptParts(shownUsed.prompt) : <span className="none">No prompt</span>}
                          </p>
                        </div>
                      </>
                    )}
                  </aside>
                ) : null}
              </div>
              {shownUrl && v ? (
                <div className="ft st-next">
                  <span className="m">Next</span>
                  <button type="button" className="bp-hbtn" onClick={() => asPicture(shownUrl, `Try ${shownNo}`, modelLabel(shown!.model))}>
                    {has(shownUrl) ? (
                      <>
                        {Icon.check(12)} In the pictures
                      </>
                    ) : (
                      <>
                        {Icon.plus(12)} Use as a picture
                      </>
                    )}
                  </button>
                  {v.kind === "image" ? (
                    <button type="button" className="bp-hbtn" onClick={() => makeVideo(shownUrl, `Try ${shownNo}`, modelLabel(shown!.model))}>
                      {Icon.film(13)} Make a video with Wan 3.0 Prime
                    </button>
                  ) : null}
                </div>
              ) : null}
              </>
            )}
          </div>
          {list.length ? (
            // CSW1: 172 px high, the template filter in the header row
            <div className="bp-runs" aria-label="Your tries">
              <div className="hd">
                <b>Your tries</b>
                <span className="m">{tplOn ? `${strip.length} of ${list.length}` : list.length}</span>
                {byTpl.by.length ? (
                  <div className="st-tplfilter" role="group" aria-label="Tries by template">
                    <button type="button" className={!tplOn ? "on" : undefined} aria-pressed={!tplOn} onClick={() => setTplShow(null)}>
                      All <span className="n">{list.length}</span>
                    </button>
                    {byTpl.by.map((g) => (
                      <button key={g.id} type="button" className={tplOn === g.id ? "on" : undefined} aria-pressed={tplOn === g.id} onClick={() => setTplShow(tplOn === g.id ? null : g.id)} title={`The tries made from “${templates.list?.find((t) => t.id === g.id)?.name ?? g.name}”`}>
                        {templates.list?.find((t) => t.id === g.id)?.name ?? g.name} <span className="n">{g.n}</span>
                      </button>
                    ))}
                    {byTpl.none ? (
                      <button type="button" className={tplOn === "none" ? "on" : undefined} aria-pressed={tplOn === "none"} onClick={() => setTplShow(tplOn === "none" ? null : "none")}>
                        No template <span className="n">{byTpl.none}</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <span className="sp" />
                <Link className="lnk" href="/history">
                  All in History
                </Link>
              </div>
              <div className="bp-strip">
                {strip.map((t) => {
                  const no = list.length - list.indexOf(t);
                  const on = shown?.key === t.key;
                  const title = `Try ${no} · ${engineLabel(t.model)}${t.template ? ` · ${t.template.name}` : ""}`;
                  if (t.take !== null) {
                    // a Character swap try: its result; running, the picture given at half opacity with the share of steps done
                    const sw = swapTiles[t.key];
                    const state = sw?.status === "done" ? "done" : sw?.status === "failed" || sw?.status === "cancelled" ? "failed" : "working";
                    const place = sw?.steps[0].url ?? null;
                    return (
                      <button key={t.key} type="button" className={`bp-try ${state}${on ? " on" : ""}`} onClick={() => backTo(t, no)} title={title}>
                        {state === "done" && sw?.result ? (
                          <Media url={sw.result} kind="image" />
                        ) : state === "failed" ? (
                          <span className="x">Failed</span>
                        ) : place ? (
                          <>
                            <span className="cs-tryw">
                              <Media url={place} kind="image" />
                            </span>
                            <span className="cs-bar" aria-hidden>
                              <span style={{ width: `${Math.round((sw?.progress ?? 0) * 100)}%` }} />
                            </span>
                          </>
                        ) : (
                          <span className="rs-skel" />
                        )}
                        <span className="no">{no}</span>
                      </button>
                    );
                  }
                  const tv = tries.byId[t.id];
                  const err = errs[t.id] ?? (tv?.status === "failed" ? tv.error : null);
                  const state = err ? "failed" : tv?.status === "done" && tv.url ? "done" : "working";
                  return (
                    <button key={t.key} type="button" className={`bp-try ${state}${on ? " on" : ""}`} onClick={() => backTo(t, no)} title={title}>
                      {state === "done" ? <Media url={tv!.url!} kind={tv!.kind} /> : state === "working" ? <span className="rs-skel" /> : <span className="x">Failed</span>}
                      <span className="no">{no}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </main>
      </div>
      <Lightbox items={lbItems} openKey={lb} onOpen={setLb} />
      {sheet ? (
        <PickSheet
          start={sheet.tab}
          reel={sheet.reel}
          characters={characters}
          characterId={draft.characterId}
          agencyName={agencyName}
          takesVideo={!swapOn && takes.video}
          has={swapOn ? (url) => swap.place?.url === url : has}
          // CSW1: for Character swap a pick is the picture to reproduce (the sheet closes on it)
          onToggle={swapOn ? (p) => (setPlace(p), setSheet(null)) : togglePic}
          onAdd={swapOn ? (p) => (setPlace(p), setSheet(null)) : addFirst}
          onDropped={swapOn ? (ps) => ps[0] && (setPlace(ps[0]), setSheet(null)) : addAll}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}
