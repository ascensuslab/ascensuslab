"use client";

// The Studio (ST1, 2026-11-26 — Bartolic: "redesign studio to basically be playground but with easily selectable stuff
// from trending and our models"): the Playground's generator with the team's own things one tap away. The left side:
// the model, her (a character) and her reference pictures, the newest Trending reels, the pictures in order, one prompt
// sent exactly as typed (@ names a picture), the model's settings, the tries per press and Generate. The right side:
// the try on show and every Studio try below it. A Generate is the Playground's one-step run with the page stamped on
// it (src/lib/studio/play.ts), so its results show "Open in Studio" and open here again (?open=<run>).
// CS1 (2026-11-30, Bartolic: "Character swap"): Image Studio's combos (src/lib/studio/combos.ts). With one picked, step 2
// starts with the picture to reproduce (Neon and the depth model read it; the main model never gets it) and the depth map
// (Image 1, locked first), then her pictures (from her Reels setup when she has one); a new step 3 "Meta prompt" (a meta
// template, the text, "Write the prompt": two one-step runs started at once, the depth model's and Neon's, each polled on
// its own — the depth map in the tray the moment it is back, Neon's answer editable when it is); step 4 the prompt, whose {{neon}} slot is filled with Neon's answer when sent. Generate is the main
// model's as before, with [depth map, her pictures] and the filled prompt; its stamp keeps the combo.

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
import type { CatalogModel, FieldSpec, ModelInfoAnswer } from "@/lib/models/types";
import { runShortId } from "@/lib/displayIds";
import {
  TRIES, autoDurationOf, withAutoDuration, triesByTemplate, characterOfMedia, isShapeField, kindOfUrl, newDraft, openedDraft, picNumbers, readDraft, SMART_DURATION, ratioOf, sentSettings, stampOf, studioAuto, studioDefaults, studioShown, studioShownSettings, studioNoteOf, picUsed, usedPictures, withPicture, LAST_STUDIO_KEY, STUDIO_DEFAULT_MODEL, STUDIO_PATH, studioKindOf,
  comboOn, comboSent, depthPic, prepStampOf, readPrepStamp, withCombo, withEngine,
  type ComboJob, type ComboState, type ComboWritten, type StudioDraft, type StudioKind, type StudioPic,
} from "@/lib/studio/play";
import {
  CHARACTER_SWAP, COMBOS, NEON_SLOT, NEON_WRITE_USD, PREP_PARTS, comboOf, depthDefinition, depthInputs, neonDefinition, neonInputs, prepNoteOf, prepResultOf, prepUsdOf, wordCount, type PrepPart,
} from "@/lib/studio/combos";
import { invalidate } from "@/lib/clientCache";
import type { ProviderId } from "@/lib/providers";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import { thumbUrl } from "@/lib/thumb";
import { WF_KEYS, WorkflowsApiError, getRun, runDefinition, type DryRunAnswer, type RunStartAnswer } from "@/lib/workflows/client";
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
import CharacterMenu from "./CharacterMenu";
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

// SP1: each Studio keeps its own page between visits; the one Studio's page from before the split seeds both
const storeKey = (k: StudioKind) => `studio-play:v1:${k}`;
const OLD_STORE_KEY = "studio-play:v1";
const WAN_PRIME = "alibaba/wan-3.0-prime/reference-to-video";
const TRENDING_ROW = 12;

/** a page in the right Studio: a model of the other kind → this Studio's own; no videos in the picture Studio */
const fitKind = (d0: StudioDraft, k: StudioKind, vids?: ReadonlySet<string>): StudioDraft => {
  // CS1: combos are Image Studio's
  const d = k === "video" && d0.combo?.id ? { ...d0, combo: { ...d0.combo, id: null } } : d0;
  return studioKindOf(d.model, vids) === k ? d : { ...d, model: STUDIO_DEFAULT_MODEL[k], pictures: k === "image" ? d.pictures.filter((p) => p.kind === "image") : d.pictures };
};
/** CS1: the labels of her Reels pictures, in the recipe's order (face, bust grey, body circle grey) */
const REELS_LABELS = ["Face", "Bust", "Body"];
/** CS1b: one run of a write changed (the other kept) */
const withJob = (w: ComboWritten, part: PrepPart, j: Partial<ComboJob>): ComboWritten => (w.jobs[part] ? { ...w, jobs: { ...w.jobs, [part]: { ...w.jobs[part]!, ...j } } } : w);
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
  /** the Add sheet; `source` (CS1) = it picks the picture to reproduce */
  const [sheet, setSheet] = useState<{ tab: PickTab; reel: ReelItem | null; source?: boolean } | null>(null);
  const [trending, setTrending] = useState<{ key: string; reels: ReelItem[] } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const runs = useStudioRuns("studio");
  const templates = useTemplates();
  /** "Your tries" narrowed to one template ("none" = made without one); null = all */
  const [tplShow, setTplShow] = useState<string | null>(null);
  const tries = useTries(useMemo(() => runs.tries.map((t) => t.id), [runs.tries]));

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
        const d = openedDraft({ studio: v.studio, inputs: v.inputs, model, characterId: null, run: { id: runId, status: v.status, error: v.error, outputs: v.outputs, steps: v.steps } }, base);
        if (!d) throw new Error("That try does not hold what was sent.");
        // a try of the other kind opens in the other Studio
        const k = studioKindOf(d.model, vids);
        if (k !== studio) {
          moved = true;
          router.replace(`${STUDIO_PATH[k]}?open=${runId}${model ? `&model=${encodeURIComponent(model)}` : ""}`);
          return;
        }
        setDraftState(d);
        // CS1: a "Write the prompt" run is not a try — the page opens on Character swap with its picture, meta prompt,
        // depth map and Neon's answer (the other run of the write is read on)
        if (readPrepStamp(v.studio)) {
          toast({ kind: "ok", title: "Opened Character swap", detail: "The picture to reproduce, the meta prompt, the depth map and Neon's answer. Nothing is spent until you press Generate." });
          return;
        }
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
      // CS1: a meta prompt goes to Character swap's step 3 (Image Studio)
      if (t.kind === "meta") {
        if (studio !== "image") return toast({ kind: "err", title: "A meta prompt is for Image Studio", detail: "Open it from Image Studio's Character swap." });
        setDraft((d) => {
          const d1 = comboOn(d) ? d : withCombo(d, CHARACTER_SWAP);
          return { ...d1, combo: { ...d1.combo!, metaTemplate: { id: t.id, name: t.name }, meta: t.prompt } };
        });
        return toast({ kind: "ok", title: `Meta prompt “${t.name}”`, detail: "In step 3. Pick the picture to reproduce, then Write the prompt." });
      }
      setDraft((d) => ({ ...d, template: { id: t.id, name: t.name }, prompt: t.prompt }));
      toast({ kind: "ok", title: `Template “${t.name}”`, detail: "Its prompt is in the box. Pick the pictures, then Generate." });
    });
  }, [wantTpl, draft, templates.list, setDraft, studio]);

  useEffect(() => {
    fetchCharacters()
      .then(setCharacters)
      .catch(() => setCharacters([]));
  }, []);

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
  // CS1: the combo on (Image Studio), the picture to reproduce, and what a try sends — the depth map first (Image 1),
  // then her pictures in use, the prompt with Neon's answer in its {{neon}} slot
  const on = draft && studio === "image" ? comboOn(draft) : null;
  const cs = draft && studio === "image" ? comboSent(draft) : null;
  const source = on?.s.source ?? null;
  /** Image 1's place while a combo is on: the depth map, else (for the count and the price only) the picture it will be
   *  made from */
  const leadUrl = on ? (on.depth ?? source?.url ?? null) : null;
  const sendPics = useMemo(() => (leadUrl ? [depthPic(leadUrl), ...used] : used), [leadUrl, used]);
  const media = useMemo(() => sendPics.map((p) => ({ url: p.url, kind: p.kind })), [sendPics]);
  /** for the count only: Image 1's place is kept even before there is a picture to reproduce */
  const countMedia = on && !leadUrl ? [{ url: "combo:depth", kind: "image" as const }, ...media] : media;
  const takes = model ? takesOf(model.fields, countMedia) : { video: false, any: true, line: String(countMedia.length) };
  // the model's own settings, as the Playground shows them (panelOf); a shape setting "Like picture 1" reads its shape
  const allMedia = useMemo(() => [...(source ? [source] : []), ...pics].map((p) => ({ url: p.url, kind: p.kind })), [pics, source]);
  const sizes = useMediaSize(allMedia);
  // CS1: picture 1 is the depth map, the picture to reproduce's shape
  const firstPic = source ?? used.find((p) => p.kind === "image");
  const firstSizeRead = firstPic ? sizes.get(firstPic.url) : null;
  const firstSize = firstSizeRead === undefined ? undefined : firstSizeRead ? { w: firstSizeRead.w, h: firstSizeRead.h } : null;
  // a reference opened big (Bartolic: "when we click on reference it should display bigger") — THE lightbox, ← → through
  // the references in their order
  const [lb, setLb] = useState<string | null>(null);
  // CS1: the picture to reproduce and the depth map open big too, first
  const depthUrl = on?.depth ?? null;
  const lbPics = useMemo(() => [...(source ? [{ ...source, label: "Picture to reproduce" }] : []), ...(depthUrl ? [depthPic(depthUrl)] : []), ...pics], [source, depthUrl, pics]);
  const lbItems = useMemo<LbItem[]>(
    () =>
      lbPics.map((p, i) => {
        const s = sizes.get(p.url);
        const ar = s ? s.w / s.h : p.kind === "video" ? 9 / 16 : 3 / 4;
        const lead = source && i === 0 ? "Picture to reproduce" : depthUrl && p.url === depthUrl ? "Depth map" : null;
        return {
          key: p.url,
          url: p.url,
          video: p.kind === "video",
          ar,
          ratio: s ? ratioOf(s.w, s.h) : "",
          id: lead ?? `Reference ${i + 1 - (source ? 1 : 0) - (depthUrl ? 1 : 0)}`,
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
    [lbPics, sizes, sizes.size],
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
  const built = model && draft ? buildStudioInputs(model.fields, cs ? cs.prompt : draft.prompt, sent.settings, media) : null;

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
  const has = useCallback((url: string) => pics.some((p) => p.url === url) || source?.url === url, [pics, source]);
  /** why one more of this kind does not fit the model (null = it does); CS1: with a combo on, Image 1 is the depth map */
  const noRoom = (list: readonly StudioPic[]): string | null => {
    if (!model) return null;
    const p = placeMedia(model.fields, [...(on ? [{ url: "combo:depth", kind: "image" as const }] : []), ...usedPictures(list).map((x) => ({ url: x.url, kind: x.kind }))], false);
    return p.ok ? null : p.error;
  };
  /** CS1: the combo's state changed (nothing when no combo is on) */
  const setCombo = useCallback((f: (c: ComboState) => ComboState) => setDraft((d) => (d.combo ? { ...d, combo: f(d.combo) } : d)), [setDraft]);
  /** CS1: the picture to reproduce (null = none); a picture only, never left out */
  const setSource = (pic: StudioPic | null) => setCombo((c) => ({ ...c, source: pic && pic.kind === "image" ? picUsed(pic, true) : null }));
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
  const addAll = (list0: readonly StudioPic[], first = false) => {
    // CS1: with a combo on and no picture to reproduce yet, the first picture picked is it
    let list = list0;
    if (on && !source) {
      const head = list0.find((p) => p.kind === "image");
      if (head) {
        setSource(head);
        list = list0.filter((p) => p.url !== head.url);
      }
    }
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
    if (source?.url === pic.url) return setSource(null);
    if (has(pic.url)) return setDraft((d) => ({ ...d, pictures: d.pictures.filter((p) => p.url !== pic.url) }));
    add(pic, false);
  };
  const addFirst = (pic: StudioPic) => add(pic, true);
  // pictures (and videos, when the model takes one) dropped on the Pictures area: as Add › Upload
  const drop = useMediaDrop({ accept: takes.video ? "media" : "image", off: !takes.any, onPics: (ps) => addAll(ps) });
  const movePic = (from: number, to: number) => setDraft((d) => ({ ...d, pictures: moved(d.pictures, from, to) }));
  const reorder = useReorder(movePic);

  // CS1: a combo picked turns it on with its main model (an empty prompt / meta prompt gets the combo's own words); a
  // plain engine turns it off and keeps it for later
  const pickModel = (id: string) => {
    const c = comboOf(id);
    if (c) {
      setDraft((d) => withCombo(d, c));
      setAddTab(null);
      return;
    }
    setDraft((d) => withEngine(d, id));
  };

  // CS1: her pictures from her Reels setup (face, bust grey, body circle grey — the recipe's order) when a combo is on,
  // she is picked and none of hers are in yet; asked once per character
  const comboId = on?.c.id ?? null;
  const charId = draft?.characterId ?? null;
  const noHers = !pics.length;
  const askedSetup = useRef<string | null>(null);
  useEffect(() => {
    if (!comboId || !charId || !noHers) return;
    const key = `${comboId}:${charId}`;
    if (askedSetup.current === key) return;
    askedSetup.current = key;
    fetch(`/api/reels/setup?character=${encodeURIComponent(charId)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((b: { setup?: { face?: unknown; bodyRefs?: unknown } | null } | null) => {
        const s0 = b?.setup;
        const urls = s0 ? [s0.face, ...(Array.isArray(s0.bodyRefs) ? s0.bodyRefs : [])].filter((u): u is string => typeof u === "string" && /^https?:\/\//.test(u)) : [];
        if (!urls.length) return;
        const list: StudioPic[] = urls.map((url, i) => ({ url, kind: "image", label: REELS_LABELS[i] ?? `Body ${i}`, from: "Reels setup" }));
        setDraft((d) => (d.pictures.length || d.characterId !== charId ? d : { ...d, pictures: list }));
        toast({ kind: "ok", title: "Her Reels pictures are in", detail: `${list.map((p) => p.label).join(", ")}, in the recipe's order. Reorder or untick as you like.` });
      })
      .catch(() => undefined);
  }, [comboId, charId, noHers, setDraft]);

  // ── CS1 · step 3: "Write the prompt" = two runs started at the same moment (CS1b, Bartolic: "run in parallel", "this
  // must be immediate"): the depth model's one-step run and Neon's — the Playground's own path, each read on its own ──
  const meta = on?.s.meta ?? "";
  const written = on?.s.written ?? null;
  // the depth model as the app runs it (its fields make the depth run's definition and inputs)
  const depthId = on?.c.depth ?? null;
  const [depthModel, setDepthModel] = useState<CatalogModel | null>(null);
  useEffect(() => {
    if (!depthId) return;
    let live = true;
    readModelInfo(depthId)
      .then((a) => live && setDepthModel(a.model))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [depthId]);
  const depthM = depthModel && depthModel.id === depthId ? depthModel : null;
  // the price before the press: the depth run's dry run (free) + Neon's measured line (combos.ts NEON_WRITE_USD — the
  // quote's LLM rule misses the reasoning)
  const depthIn = depthM && source ? depthInputs(depthM, source.url) : null;
  const depthKey = depthM && depthIn ? JSON.stringify({ definition: depthDefinition(depthM), inputs: depthIn, dryRun: true }) : "";
  const [depthPrice, setDepthPrice] = useState<{ key: string; usd: number | null } | null>(null);
  useEffect(() => {
    if (!depthKey) return;
    let live = true;
    const t = setTimeout(() => {
      runDefinition(JSON.parse(depthKey))
        .then((a) => {
          const usd = (a as DryRunAnswer).estimate?.usd;
          if (live) setDepthPrice({ key: depthKey, usd: typeof usd === "number" && usd > 0 ? usd : null });
        })
        .catch(() => live && setDepthPrice({ key: depthKey, usd: null }));
    }, 600);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [depthKey]);
  const depthUsd = depthPrice && depthPrice.key === depthKey ? depthPrice.usd : null;
  /** the Write button's figure: both runs (Neon measured + the depth quote); `writeAt` = when the running ones started */
  const writeUsd = prepUsdOf(PREP_PARTS, depthUsd);
  const writeAt = written ? Math.max(0, ...PREP_PARTS.map((p) => (written.jobs[p]?.state === "working" ? (written.jobs[p]?.at ?? 0) : 0))) : 0;
  /** one run of the write, changed — only while it is still the one with this id */
  const patchJob = useCallback(
    (part: PrepPart, run: string, f: (w: ComboWritten) => ComboWritten) => setCombo((c) => (c.written && c.written.jobs[part]?.run === run ? { ...c, written: f(c.written) } : c)),
    [setCombo],
  );
  /** both runs (a write, or Write again: both replaced), or one alone (the one that failed) */
  const writePrompt = async (parts: readonly PrepPart[] = PREP_PARTS) => {
    if (!draft || !on || parts.some((p) => on.busy[p])) return;
    if (!source) return toast({ kind: "err", title: "Not sent", detail: "Pick the picture to reproduce first (step 2)." });
    if (parts.includes("neon") && !meta.trim()) return toast({ kind: "err", title: "Not sent", detail: "The meta prompt is empty." });
    let dm = depthM;
    if (parts.includes("depth") && !dm) {
      try {
        dm = (await readModelInfo(on.c.depth)).model;
      } catch {
        return toast({ kind: "err", title: "Not sent", detail: "The depth model could not be read. Try again in a moment." });
      }
    }
    const dIn = dm ? depthInputs(dm, source.url) : null;
    if (parts.includes("depth") && (!dm || !dIn)) return toast({ kind: "err", title: "Not sent", detail: "The depth model takes no picture here." });
    // the parts written now start working (their old value goes: a new write replaces it); the other part stays
    const prev = written && written.source === source.url ? written : null;
    const at = Date.now();
    const jobs: Record<PrepPart, ComboJob | null> = { depth: prev?.jobs.depth ?? null, neon: prev?.jobs.neon ?? null };
    for (const p of parts) jobs[p] = { run: crypto.randomUUID(), at, state: "working", error: null };
    setCombo((c) => ({
      ...c,
      written: { source: source.url, depth: parts.includes("depth") ? null : (prev?.depth ?? null), answer: parts.includes("neon") ? null : (prev?.answer ?? null), jobs },
    }));
    const guess = characterOfMedia([source.url, ...used.map((p) => p.url)]);
    const who = draft.characterId ?? (guess && characters?.some((c) => c.id === guess) ? guess : null);
    const start = async (p: PrepPart) => {
      const id = jobs[p]!.run;
      const pair = jobs[p === "depth" ? "neon" : "depth"]?.run || null;
      try {
        const out = (await runDefinition({
          definition: p === "depth" ? depthDefinition(dm!) : neonDefinition(on.c),
          inputs: p === "depth" ? dIn! : neonInputs(source.url, meta),
          id,
          ...(who ? { characterId: who } : {}),
          note: prepNoteOf(on.c, p),
          stamp: p === "depth" ? { model: on.c.depth, provider: "atlas" } : { model: on.c.neon, provider: "openrouter" },
          studio: prepStampOf(on.c, p, pair, source, meta, on.s.metaTemplate) as unknown as Record<string, unknown>,
        })) as RunStartAnswer;
        if (out.status === "failed" || out.status === "cancelled") {
          const r = prepResultOf(p, out);
          patchJob(p, id, (w) => withJob(w, p, { state: "failed", error: r.error }));
        }
      } catch (e) {
        if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog((e.missing?.[0] as ProviderId | undefined) ?? (p === "depth" ? "atlas" : "openrouter"));
        patchJob(p, id, (w) => withJob(w, p, { state: "failed", error: e instanceof Error ? e.message : String(e) }));
      }
    };
    // both at the same moment
    await Promise.all(parts.map(start));
  };
  // each running part read every two seconds until it ends: the depth map the moment its run is done, Neon's answer the
  // moment its run is
  const pollKey = written
    ? PREP_PARTS.flatMap((p) => {
        const j = written.jobs[p];
        return j && j.state === "working" && j.run ? [`${p}|${j.run}|${j.at}`] : [];
      }).join(",")
    : "";
  useEffect(() => {
    if (!pollKey) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const left = pollKey.split(",").map((x) => {
      const [part, run, at] = x.split("|");
      return { part: part as PrepPart, run, at: Number(at) || 0 };
    });
    const look = async () => {
      await Promise.all(
        [...left].map(async (j) => {
          let ended = false;
          try {
            invalidate(WF_KEYS.run(j.run));
            const v = await getRun(j.run);
            if (!live) return;
            const r = prepResultOf(j.part, v);
            if (r.state === "working") return;
            ended = true;
            patchJob(j.part, j.run, (w) => ({
              ...withJob(w, j.part, { state: r.state, error: r.error }),
              ...(r.state === "done" ? (j.part === "depth" ? { depth: r.value } : { answer: r.value }) : {}),
            }));
            if (r.state === "done" && j.part === "neon") toast({ kind: "ok", title: "Neon wrote the prompt", detail: "It fills the prompt's {{neon}} (step 4). Read it, then Generate." });
          } catch (e) {
            // the run's row is written by the press: a moment of "not found" first is normal; for a minute, it is gone
            if (live && e instanceof WorkflowsApiError && e.status === 404 && (j.at === 0 || Date.now() - j.at > 60_000)) {
              ended = true;
              patchJob(j.part, j.run, (w) => withJob(w, j.part, { state: "failed", error: "The run was not found." }));
            }
          }
          if (ended) left.splice(left.indexOf(j), 1);
        }),
      );
      if (live && left.length) timer = setTimeout(() => void look(), 2000);
    };
    timer = setTimeout(() => void look(), 1500);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [pollKey, patchJob]);
  const setSetting = (name: string, v: FieldValue) =>
    setDraft((d) => {
      const cur = { ...(d.settings[d.model] ?? {}) };
      if (v === null || v === "" || Array.isArray(v)) delete cur[name];
      else cur[name] = v;
      return { ...d, settings: { ...d.settings, [d.model]: cur } };
    });

  // ── Generate: one run per try ──
  const generate = async () => {
    if (!draft || sending) return;
    if (!model) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    if (sent.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading picture 1's size. Try again in a moment." });
    if (dur.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading the video's length. Try again in a moment." });
    // CS1: a combo try needs its depth map and Neon's answer (every try of the press reuses them)
    if (cs?.why) return toast({ kind: "err", title: "Not sent", detail: cs.why });
    const b = buildStudioInputs(model.fields, cs ? cs.prompt : draft.prompt, sent.settings, media);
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
          note: studioNoteOf(on ? on.c.name : model.name, draft.template?.name),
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
  const backTo = (runId: string, no: number) => {
    setSel(runId);
    tapped.current = runId;
    getRun(runId)
      .then((v) => {
        if (tapped.current !== runId) return;
        const d = draft && openedDraft({ studio: v.studio, inputs: v.inputs, model: null, characterId: null }, draft);
        if (!d) throw new Error("That try does not hold what was sent.");
        setDraftState(d);
        toast({ kind: "ok", title: `Try ${no}'s inputs are back`, detail: "Its pictures, prompt and settings. Nothing is spent until you press Generate." });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Its inputs were not read", detail: e instanceof Error ? e.message : String(e) }));
  };
  // SP1: this Studio's tries only (a picture model's in the Image Studio, a video model's in the Video Studio)
  const list = useMemo(() => runs.tries.filter((t) => studioKindOf(t.model, vids) === studio), [runs.tries, studio, vids]);
  // ST2: the tries per template ("see what kind of prompt templates were outputed") — the strip can show one's alone
  const byTpl = triesByTemplate(list);
  const tplOn = tplShow && (tplShow === "none" ? byTpl.none > 0 : byTpl.by.some((g) => g.id === tplShow)) ? tplShow : null;
  const strip = tplOn ? list.filter((t) => (tplOn === "none" ? !t.template : t.template?.id === tplOn)) : list;
  const shown = list.find((t) => t.id === sel) ?? list[0] ?? null;
  const v = shown ? tries.byId[shown.id] : undefined;
  const shownErr = shown ? (errs[shown.id] ?? (v?.status === "failed" ? v.error : null)) : null;
  const working = list.some((t) => !errs[t.id] && tries.byId[t.id]?.status !== "done" && tries.byId[t.id]?.status !== "failed");
  // the clock runs while a try runs, or (CS1) while a write's runs do
  const now = useNow(working || !!on?.working);
  const shownNo = shown ? list.length - list.indexOf(shown) : 0;
  const shownUrl = v?.status === "done" ? v.url : null;
  useAmbient(shownUrl && v?.kind === "image" ? thumbUrl(shownUrl, 400) : pics[0] && pics[0].kind === "image" ? thumbUrl(pics[0].url, 400) : null);

  const useAsPicture = () => {
    if (!shownUrl || !shown) return;
    togglePic({ url: shownUrl, kind: kindOfUrl(shownUrl), label: `Try ${shownNo}`, from: modelLabel(shown.model) });
  };
  const makeVideo = () => {
    if (!shownUrl || !shown) return;
    // SP1: in the Video Studio, this picture first
    const vd = loadDraft("video", vids);
    saveDraft("video", { ...vd, model: WAN_PRIME, pictures: [{ url: shownUrl, kind: "image" as const, label: `Try ${shownNo}`, from: modelLabel(shown.model) }, ...vd.pictures.filter((p) => p.url !== shownUrl && p.kind === "image")].slice(0, 4) });
    router.push(STUDIO_PATH.video);
    toast({ kind: "ok", title: "Video Studio: Wan 3.0 Prime, with this picture first", detail: "Write the video's prompt, then Generate." });
  };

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
  // CS1: a Character swap try got the depth map first and the prompt with Neon's answer in it
  const shownCombo = shownUsed ? comboSent(shownUsed) : null;
  const shownSent = shownUsed ? { pictures: shownCombo ? shownCombo.pictures : usedPictures(shownUsed.pictures), prompt: shownCombo ? shownCombo.prompt : shownUsed.prompt } : null;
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

  if (!draft) return <div className="bp st" />;

  // CS1: with a combo on the @ names count the depth map as image 1 (its stand-in left out of the list until it exists)
  const refs = on ? promptRefs([{ url: on.depth ?? "", kind: "image", label: "Depth map" }, ...used], kind).filter((r) => r.url) : promptRefs(used, kind);
  const perTry = estimate;
  const total = perTry !== null ? perTry * draft.tries : null;
  // Smart duration: the model picks the length, so the estimate is the most a try can cost
  const upTo = Number(formValues.duration) === SMART_DURATION ? "≤ " : "";
  const twin = wanTwin(draft.model);
  // the numbers (and the prompt's @ names) count only the pictures sent; one left out shows none
  // CS1: with a combo on, hers count from 2 (the depth map is 1)
  const usedNums = on ? picNumbers([{ kind: "image" }, ...used]).slice(1) : picNumbers(used);
  const picNums = pics.map((p) => (p.off ? "" : usedNums[used.indexOf(p)]));
  const sendNums = picNumbers(sendPics);
  const offCount = pics.length - used.length;
  // SL1: the Add tab on show — hers once she is picked, else Trending
  // CS1: with a combo on and no picture to reproduce, Trending first (a frame is the usual one)
  const wantSource = !!on && !source;
  const tab = addTab ?? (character && !wantSource ? "her" : "trending");
  /** a tile of the Add grid: a tap puts it in (or takes it out of) "Sent with the prompt" */
  const tile = (pic: StudioPic) => {
    const isIn = has(pic.url);
    return (
      <button key={pic.url} type="button" className={`st-pt${isIn ? " on" : ""}`} onClick={() => togglePic(pic)} aria-pressed={isIn} title={`${pic.label}${isIn ? " · in" : ""}`}>
        <span className="m">
          <Media url={pic.url} kind={pic.kind} />
          <span className={`ck${isIn ? " on" : ""}`}>{isIn ? Icon.check(11) : null}</span>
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
    <div className="bp st">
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
            {/* SL1 · step 1: the engine and her, side by side */}
            <section className="bp-sec st-step">
              <div className="st-sthd">
                <span className="st-no">1</span>
                <b>Engine and character</b>
              </div>
              <div className="st-s1">
                <div className="st-model">
                  <EnginePicker kind={studio} value={on ? on.c.id : draft.model} onPick={pickModel} combos={studio === "image" ? COMBOS : undefined} />
                </div>
                <div className="st-char">
                  <CharacterMenu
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
            {/* SL1 · step 2: what is sent with the prompt first, then where pictures come from (one grid under four tabs) */}
            <section className={`bp-sec st-step bp-dropzone${drop.over ? " over" : ""}`} {...drop.bind}>
              <DropHint drop={drop} />
              <div className="st-sthd">
                <span className="st-no">2</span>
                <b>{takes.video ? "Media" : "Pictures"}</b>
              </div>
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
                {on ? (
                  <>
                    {/* CS1: the picture to reproduce (Neon and the depth model read it; the main model never gets it) */}
                    {source ? (
                      <div className="bp-pic st-pic st-lead src" title="The picture to reproduce · not sent to the engine">
                        <div className="th">
                          <button type="button" className="st-big" onClick={() => setLb(source.url)} aria-label="See the picture to reproduce bigger" title="See it bigger">
                            <Media url={source.url} kind="image" />
                          </button>
                          <span className="n st-cap">To reproduce</span>
                        </div>
                        <button type="button" className="rm" onClick={() => setSource(null)} aria-label="Remove the picture to reproduce">
                          {Icon.x(9)}
                        </button>
                      </div>
                    ) : (
                      <div className="bp-pic add st-lead">
                        <button type="button" className="th" onClick={() => setSheet({ tab: "trending", reel: null, source: true })} aria-label="Pick the picture to reproduce" title="Trending, Saved, Characters, Library, My results, Upload">
                          {Icon.plus(18)}
                          <span className="st-capin">To reproduce</span>
                        </button>
                      </div>
                    )}
                    {/* CS1: the depth map, Image 1, locked first */}
                    <div className="bp-pic st-pic st-lead" title={on.depth ? "Depth map · image 1, always first" : "The depth map comes from step 3"}>
                      <div className="th">
                        {on.depth ? (
                          <button type="button" className="st-big" onClick={() => setLb(on.depth)} aria-label="See the depth map bigger" title="See it bigger">
                            <Media url={on.depth} kind="image" />
                          </button>
                        ) : on.busy.depth ? (
                          <span className="rs-skel" />
                        ) : (
                          <span className={`st-wait${on.fails.depth ? " bad" : ""}`}>{on.fails.depth ? "Failed" : "Step 3"}</span>
                        )}
                        <span className="n">1</span>
                        <span className="n st-cap">Depth map</span>
                      </div>
                    </div>
                  </>
                ) : null}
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
                    <button type="button" className="th" onClick={() => setSheet({ tab: "trending", reel: null, source: wantSource })} aria-label={takes.video ? "Add media from everywhere" : "Add a picture from everywhere"} title="Trending, Saved, Characters, Library, My results, Upload">
                      {Icon.plus(18)}
                    </button>
                  </div>
                ) : null}
              </div>
              {!takes.any && model ? <div className="bp-note">{model.name} takes no pictures: the prompt only.</div> : null}
              {on && !source ? <div className="bp-note">Pick the picture to reproduce first: Neon and the depth map read it, the engine never gets it.</div> : null}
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
                      <button type="button" className="lnk" onClick={() => setSheet({ tab: "trending", reel: null, source: wantSource })}>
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
                            <button key={r.id} type="button" className="st-reel" onClick={() => setSheet({ tab: "trending", reel: r, source: wantSource })} title={wantSource ? `@${r.handle} — pick the frame to reproduce` : `@${r.handle} — pick a frame${takes.video ? " or the reel" : ""}`}>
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
            {/* CS1 · step 3 (a combo on): the meta prompt Neon reads the picture with, "Write the prompt", Neon's answer */}
            {on ? (
              <section className="bp-sec st-step st-meta">
                <div className="st-sthd">
                  <span className="st-no">3</span>
                  <b>Meta prompt</b>
                  <TemplatePicker
                    list={templates.list}
                    value={on.s.metaTemplate}
                    prompt={meta}
                    characters={tagChars}
                    characterId={draft.characterId}
                    kind="meta"
                    onPick={(t, keep) => setCombo((c) => ({ ...c, metaTemplate: t ? { id: t.id, name: t.name } : null, meta: t && !keep ? t.prompt : c.meta }))}
                    onSave={templates.save}
                    onRemove={templates.remove}
                  />
                </div>
                <div className="st-metaby">
                  <span>
                    <b>{on.c.neonName}</b> reads the picture to reproduce with it and writes the prompt; the depth map is made at the same moment, in its own run.
                  </span>
                  {meta !== on.c.meta ? (
                    <button type="button" className="lnk" onClick={() => setCombo((c) => ({ ...c, meta: on.c.meta, metaTemplate: null }))} title={`Put ${on.c.name}'s own meta prompt back`}>
                      Default
                    </button>
                  ) : null}
                </div>
                <textarea
                  className="bp-prompt st-metabox"
                  value={meta}
                  onChange={(e) => {
                    const x = e.target.value;
                    setCombo((c) => ({ ...c, meta: x }));
                  }}
                  rows={5}
                  spellCheck={false}
                  aria-label="Meta prompt"
                  placeholder="What Neon is asked to write, looking at the picture to reproduce."
                />
                <div className="st-writerow">
                  <span className="c">
                    {!source ? (
                      "Pick the picture to reproduce first (step 2)."
                    ) : !written || written.source !== source.url ? (
                      "Two runs at once: the depth map and Neon."
                    ) : (
                      <>
                        <span className={on.fails.depth ? "bad" : undefined}>Depth map {on.busy.depth ? "…" : on.depth ? "✓" : on.fails.depth ? "failed" : "–"}</span>
                        {" · "}
                        <span className={on.fails.neon ? "bad" : undefined}>Neon {on.busy.neon ? "…" : on.answer !== null ? "✓" : on.fails.neon ? "failed" : "–"}</span>
                      </>
                    )}
                  </span>
                  <span className="sp" />
                  <button
                    type="button"
                    className="bp-gen st-write"
                    onClick={() => void writePrompt()}
                    disabled={on.working || !source || !meta.trim()}
                    title={`${writeUsd !== null ? `≈ ${money(writeUsd)}: ` : ""}Neon ≈ ${money(NEON_WRITE_USD)} (measured on a real call: the picture, this meta prompt, reasoning) on your OpenRouter key + the depth map${depthUsd !== null ? ` ${money(depthUsd)}` : ""} on your Atlas key — both start at once`}
                  >
                    {Icon.spark(14)}
                    {on.working ? `Writing${writeAt ? ` · ${clock(Math.max(0, now - writeAt) / 1000)}` : "…"}` : on.answer !== null || on.depth ? "Write again" : "Write the prompt"}
                    {writeUsd !== null && !on.working ? <span className="pr">≈ {money(writeUsd)}</span> : null}
                  </button>
                </div>
                {PREP_PARTS.map((p) =>
                  on.fails[p] ? (
                    <div key={p} className="bp-err st-prepfail">
                      <span>
                        {p === "depth" ? "The depth map failed" : "Neon failed"}: {on.fails[p]}
                      </span>
                      <button type="button" className="lnk" onClick={() => void writePrompt([p])} disabled={on.busy[p]}>
                        {p === "depth" ? "Make it again" : "Ask Neon again"}
                        {prepUsdOf([p], depthUsd) !== null ? ` · ≈ ${money(prepUsdOf([p], depthUsd)!)}` : ""}
                      </button>
                    </div>
                  ) : null,
                )}
                {on.answer !== null || on.busy.neon ? (
                  <div className="st-answer">
                    <div className="hd">
                      <span className="l">Neon&apos;s answer</span>
                      <span className="c">{on.busy.neon && on.answer === null ? "writing…" : `${wordCount(on.answer)} words · goes in the prompt's ${NEON_SLOT}`}</span>
                    </div>
                    {on.busy.neon && on.answer === null ? (
                      <div className="st-answerskel" aria-label="Neon is writing">
                        <span className="rs-skel" />
                        <span className="rs-skel" />
                        <span className="rs-skel" />
                      </div>
                    ) : (
                      <textarea
                        className="bp-prompt st-answerbox"
                        value={on.answer ?? ""}
                        onChange={(e) => {
                          const x = e.target.value;
                          setCombo((c) => (c.written ? { ...c, written: { ...c.written, answer: x } } : c));
                        }}
                        readOnly={on.busy.neon}
                        rows={6}
                        aria-label="Neon's answer"
                      />
                    )}
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
          {/* SL1 · step 3, pinned: the prompt (its template menu), the settings folded, the tries and Generate */}
          <div ref={s3.ref} className={`bp-foot st-foot st-s3${s3.grown ? " grown" : ""}`} style={s3.style}>
            {s3.handle ? (
              <div className="st-s3grip" role="separator" aria-orientation="horizontal" aria-label="Resize the prompt" title="Drag to make the prompt taller · double-click for the default" tabIndex={0} {...s3.handle}>
                <span aria-hidden />
              </div>
            ) : null}
            <div className="st-sthd">
              <span className="st-no">{on ? 4 : 3}</span>
              <b>Prompt</b>
              {sendPics.length ? (
                <span className="st-s3pics" aria-label={`Sent with the prompt: ${sendPics.length}`}>
                  <span className="c">Sent with the prompt · {sendPics.length}</span>
                  {sendPics.slice(0, 4).map((p, i) => (
                    <span key={p.url} className="th">
                      <Media url={p.url} kind={p.kind} />
                      <span className="n">{sendNums[i]}</span>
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
            <PromptBox value={draft.prompt} onChange={(x) => setDraft((d) => ({ ...d, prompt: x }))} refs={refs} rows={4} />
            {/* CS1: what the prompt's {{neon}} is filled with, as sent */}
            {cs ? (
              <div className={`st-slot${cs.slot.has && !cs.slot.missing ? " ok" : ""}`}>
                {cs.slot.has ? (
                  <>
                    <code>{NEON_SLOT}</code>
                    <span>{cs.slot.missing ? (on?.busy.neon ? "= Neon's answer, still writing" : on?.fails.neon ? "= Neon's answer: Neon failed, ask again (step 3)" : "= Neon's answer: write the prompt first (step 3)") : `= Neon's answer, ${wordCount(cs.answer)} words`}</span>
                  </>
                ) : (
                  <>
                    <span>
                      No <code>{NEON_SLOT}</code> in the prompt: Neon&apos;s answer is not sent.
                    </span>
                    <button type="button" className="lnk" onClick={() => setDraft((d) => ({ ...d, prompt: on?.c.prompt ?? d.prompt, template: null }))} title="Put the combo's own prompt in the box (it holds the slot)">
                      Use the {on?.c.name ?? "combo"} prompt
                    </button>
                  </>
                )}
              </div>
            ) : null}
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
        </aside>
        <main className={`bp-main${list.length ? "" : " empty"}`}>
          <div className="bp-out">
            <div className="hd">
              {shown ? (
                <>
                  <b>Try {shownNo}</b>
                  <span className="st">
                    {modelLabel(shown.model)}{shown.template ? ` · ${shown.template.name}` : ""} · {shownErr ? "failed" : v?.status === "done" ? ago(shown.at, now) : `generating · ${clock(Math.max(0, now - shown.at) / 1000)}`}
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
                    <span>Pick the engine and her, add pictures, write the prompt, then Generate. Every try stays below.</span>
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
                  ) : !shownUsed || !shownSent ? (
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
                          {shownCombo ? `${comboOf(shownUsed.combo?.id)?.name ?? "Combo"} · ` : ""}
                          {modelLabel(shownUsed.model)}
                          {shownUsed.characterId ? ` · ${characters?.find((c) => c.id === shownUsed.characterId)?.name ?? "her"}` : ""}
                        </span>
                      </div>
                      {shownCombo && shownUsed.combo?.source ? (
                        <div className="st-infosec">
                          <span className="k">Picture to reproduce</span>
                          <span className="st-infopics">
                            <span className="th" title={`${shownUsed.combo.source.label} · read by Neon and the depth model, not sent`}>
                              <Media url={shownUsed.combo.source.url} kind="image" />
                            </span>
                          </span>
                        </div>
                      ) : null}
                      {shownSent.pictures.length ? (
                        <div className="st-infosec">
                          <span className="k">Sent with it</span>
                          <span className="st-infopics">
                            {shownSent.pictures.map((p, i) => (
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
                          {shownSent.prompt.trim() ? (
                            <button type="button" className="bp-hbtn st-copy" onClick={() => copyPrompt(shown.id, shownSent.prompt)} title="Copy this try's prompt">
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
                          {shownSent.prompt.trim() ? promptParts(shownSent.prompt) : <span className="none">No prompt</span>}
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
                <button type="button" className="bp-hbtn" onClick={useAsPicture}>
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
                  <button type="button" className="bp-hbtn" onClick={makeVideo}>
                    {Icon.film(13)} Make a video with Wan 3.0 Prime
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          {list.length ? (
            <div className="bp-runs">
              <div className="hd">
                <b>Your tries</b>
                <span className="m">{tplOn ? `${strip.length} of ${list.length}` : list.length}</span>
                <span className="sp" />
                <Link className="lnk" href="/history">
                  All in History
                </Link>
              </div>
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
              <div className="bp-strip">
                {strip.map((t) => {
                  const i = list.indexOf(t);
                  const tv = tries.byId[t.id];
                  const err = errs[t.id] ?? (tv?.status === "failed" ? tv.error : null);
                  const state = err ? "failed" : tv?.status === "done" && tv.url ? "done" : "working";
                  return (
                    <button key={t.id} type="button" className={`bp-try ${state}${shown && t.id === shown.id ? " on" : ""}`} onClick={() => backTo(t.id, list.length - i)} title={`Try ${list.length - i} · ${modelLabel(t.model)}${t.template ? ` · ${t.template.name}` : ""}`}>
                      {state === "done" ? <Media url={tv!.url!} kind={tv!.kind} /> : state === "working" ? <span className="rs-skel" /> : <span className="x">Failed</span>}
                      <span className="no">{list.length - i}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </main>
      </div>
      <Lightbox items={lbItems} openKey={lb} onOpen={setLb} />
      {sheet?.source ? (
        // CS1: the sheet picks the picture to reproduce — one picture, the sheet closes
        <PickSheet
          start={sheet.tab}
          reel={sheet.reel}
          characters={characters}
          characterId={draft.characterId}
          agencyName={agencyName}
          takesVideo={false}
          has={(url) => source?.url === url}
          onToggle={(p) => (setSource(source?.url === p.url ? null : p), setSheet(null))}
          onAdd={(p) => (setSource(p), setSheet(null))}
          onDropped={(ps) => (ps[0] ? setSource(ps[0]) : undefined, setSheet(null))}
          onClose={() => setSheet(null)}
        />
      ) : sheet ? (
        <PickSheet
          start={sheet.tab}
          reel={sheet.reel}
          characters={characters}
          characterId={draft.characterId}
          agencyName={agencyName}
          takesVideo={takes.video}
          has={has}
          onToggle={togglePic}
          onAdd={addFirst}
          onDropped={addAll}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}
