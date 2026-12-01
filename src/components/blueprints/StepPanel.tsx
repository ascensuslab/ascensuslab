"use client";

// One generating step: the settings on the left (model, pictures in order, the outfit when the step takes one, the
// prompt, the model's few settings) with one Generate button; the tries on the right, newest first, each with
// "Use this". A Generate is a one-step run on the Playground's path (runDefinition + modelDefinition).

import { useEffect, useMemo, useRef, useState } from "react";
import { modelLabel, type Blueprint, type BlueprintStep } from "@/lib/blueprints";
import {
  REF_VIDEO_MAX_S, buildInputs, stampOf, characterPictureGroups, kindOfUrl, resolveRef, shownSettings, standOf,
  type ResolveCtx, type RunState, type RunStep, type StepStand,
} from "@/lib/blueprints/model";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { isShapeField, ratioOf, sentSettings, type StudioValue } from "@/lib/studio/play";
import { readModelInfo } from "@/lib/models/readInfo";
import type { ModelInfoAnswer } from "@/lib/models/types";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { DropHint, useMediaDrop } from "@/components/ui/useMediaDrop";
import { moved, useReorder } from "@/components/ui/useReorder";
import { fetchWardrobe, type WardrobeItem } from "@/lib/wardrobe";
import { WorkflowsApiError, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import { lowResOk } from "@/components/ui/lowResConfirm";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { DownloadButton, Icon, Menu, Seg, ago, clock, type MenuOption } from "./bits";
import { optionLabel, optionTitle, type ModelEstimateAnswer } from "@/components/models/modelsView";
import { offeredSizeField, offeredSizeValue } from "@/lib/models/sizeClass";
import ModelMenu from "./ModelMenu";
import PromptBox, { promptRefs } from "./PromptBox";
import type { TryView } from "./useTries";
import ShapePicker from "@/components/studio/play/ShapePicker";
import TemplatePicker from "@/components/studio/play/TemplatePicker";
import { useTemplates } from "@/components/studio/play/useTemplates";
import { read as readMediaSize, useMediaSize } from "@/components/studio/play/useMediaSize";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";

/** a Wan 3.0 model → [its Prime id, its normal id] (the same task), else null */
const wanTwin = (id: string): [string, string] | null => {
  const m = /^alibaba\/wan-3\.0(?:-prime)?\/(.+)$/.exec(id);
  return m ? [`alibaba/wan-3.0-prime/${m[1]}`, `alibaba/wan-3.0/${m[1]}`] : null;
};

type Props = {
  bp: Blueprint;
  step: BlueprintStep;
  run: RunState;
  setRun: (f: (r: RunState) => RunState) => void;
  character: CharacterWithAssets | null;
  tries: Record<string, TryView>;
  refreshTries: () => void;
  chosenUrl: (key: string) => string | null;
  /** the batch: every reel's run (this one among them), a change to one reel, one to every reel */
  runs: RunState[];
  setRunById: (rid: string, f: (r: RunState) => RunState) => void;
  setAllRuns: (f: (r: RunState) => RunState) => void;
  /** a reel's chosen result on a step */
  chosenFor: (run: RunState, key: string) => string | null;
  /** tries that failed before a row existed, by id */
  errs: Record<string, string>;
  setErr: (id: string, msg: string) => void;
  /** put another reel on screen */
  onOpenReel: (rid: string) => void;
  /** every character (the prompt templates' tags) */
  characters: CharacterWithAssets[] | null;
};

/** one Generate for one reel: its ticked pictures (the reel cut to 15 s when longer), its prompt, the shared model and
 *  settings → a one-step run; the try goes on the reel at once. Throws when it cannot be sent (a picture missing). */
async function sendTry(o: {
  bp: Blueprint;
  step: BlueprintStep;
  run: RunState;
  character: CharacterWithAssets | null;
  info: ModelInfoAnswer;
  chosenUrl: (key: string) => string | null;
  setRun: (f: (r: RunState) => RunState) => void;
  setErr: (id: string, msg: string) => void;
  onSent?: (id: string) => void;
}): Promise<string> {
  const { bp, step, run, info } = o;
  const s = run.steps[step.key];
  if (!run.characterId) throw new Error("Pick a character on the Reel tab.");
  const ctx: ResolveCtx = { bp, run, stepKey: step.key, character: o.character, chosenUrl: o.chosenUrl };
  const resolved = s.pictures.filter((p) => p.on).map((p) => resolveRef(p.ref, ctx));
  const miss = resolved.find((r) => !r.url);
  if (miss) throw new Error(`${miss.label}: ${"missing" in miss ? miss.missing : ""}`);
  let files = resolved.map((r) => ({ url: r.url as string, kind: (r as { kind: "image" | "video" }).kind }));
  const reelLong = !!run.reel && run.reel.seconds > REF_VIDEO_MAX_S;
  const reelSeconds = run.reel ? Math.min(run.reel.seconds, REF_VIDEO_MAX_S) : null;
  // the reel as a reference video: at most 15 s — a longer one goes in as its first 15 s (cut once, kept)
  if (run.reel && reelLong && files.some((m) => m.url === run.reel!.url)) {
    let cut = run.reelCut;
    if (!cut) {
      const res = await fetch("/api/video/trim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: run.reel.url, start: 0, seconds: REF_VIDEO_MAX_S }) });
      const b = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !b?.url) throw new Error(`The reel could not be cut to 15 s: ${b?.error ?? `HTTP ${res.status}`}`);
      cut = b.url;
      const c = cut;
      o.setRun((r) => ({ ...r, reelCut: c }));
    }
    files = files.map((m) => (m.url === run.reel!.url ? { url: cut!, kind: "video" as const } : m));
  }
  // a shape setting on "Like picture 1" (the Studio's rule) → the option nearest picture 1's shape, read now
  const firstFile = files[0];
  const firstSize = firstFile ? await readMediaSize(firstFile.url, firstFile.kind) : null;
  const settings = sentSettings(info.model.fields, s.settings, firstSize ? { w: firstSize.w, h: firstSize.h } : null, undefined, step.kind).settings;
  const inputs = buildInputs(info.model.fields, { prompt: s.prompt, settings: settings as RunStep["settings"] }, files, reelSeconds);
  if (!inputs.ok) throw new Error(inputs.error);
  const id = crypto.randomUUID();
  o.setRun((r) => ({ ...r, steps: { ...r.steps, [step.key]: { ...r.steps[step.key], tries: [{ id, at: Date.now(), model: info.model.id }, ...r.steps[step.key].tries] } } }));
  o.onSent?.(id);
  try {
    const out = (await runDefinition({
      definition: modelDefinition(info.model, { advanced: true }),
      inputs: inputs.inputs,
      id,
      characterId: run.characterId,
      note: `Blueprint · ${bp.name} · ${step.label}${run.reel ? ` · @${run.reel.handle.replace(/^@/, "")}` : ""}`,
      stamp: { model: info.model.id, provider: "atlas" },
      // the step as it was set, so the result opens here again exactly (Lightbox / History → Open in Blueprints)
      blueprint: stampOf(bp, run, step.key, info.model.id) as unknown as Record<string, unknown>,
    })) as RunStartAnswer;
    if (out.status === "failed" || out.status === "cancelled") {
      const e = (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error;
      o.setErr(id, e ?? "The run failed.");
    }
  } catch (e) {
    if (e instanceof WorkflowsApiError && e.status === 428) openProviderKeyDialog("atlas");
    o.setErr(id, e instanceof Error ? e.message : String(e));
  }
  return id;
}

function Media({ url, kind, big }: { url: string; kind: "image" | "video"; big?: boolean }) {
  if (kind === "video") return big ? <video key={url} src={url} poster={posterUrlOf(url) ?? undefined} loop playsInline autoPlay muted controls preload="auto" /> : <VideoThumb url={url} />;
  return <img src={big ? url : thumbUrl(url, 200)} onError={big ? undefined : thumbFallback} alt="" loading={big ? "eager" : "lazy"} />;
}

/** a video's first frame as its thumbnail (a stored video may have no poster file) */
function VideoThumb({ url }: { url: string }) {
  return <video src={`${url}#t=0.1`} poster={posterUrlOf(url) ?? undefined} muted playsInline preload="metadata" tabIndex={-1} />;
}

/** a clock that ticks every second while something works */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

export default function StepPanel({ bp, step, run, setRun, character, tries, refreshTries, chosenUrl, runs, setRunById, setAllRuns, chosenFor, errs, setErr, onOpenReel, characters }: Props) {
  const s = run.steps[step.key];
  const patch = (p: Partial<RunStep>) => setRun((r) => ({ ...r, steps: { ...r.steps, [step.key]: { ...r.steps[step.key], ...p } } }));
  /** the model and the settings are the batch's: a change goes to every reel */
  const patchAll = (p: Partial<RunStep>) => setAllRuns((r) => ({ ...r, steps: { ...r.steps, [step.key]: { ...r.steps[step.key], ...p } } }));
  const many = runs.length > 1;
  const [view, setView] = useState<"reel" | "all">("reel");
  const [bulk, setBulk] = useState<{ done: number; of: number } | null>(null);
  const [info, setInfo] = useState<ModelInfoAnswer | null>(null);
  const [infoErr, setInfoErr] = useState<string | null>(null);
  const [sending, setSending] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const [adding, setAdding] = useState(false);
  /** pictures (or videos) from Add, or dropped on the Pictures area (DD1): at the end, each once, in */
  const addUrls = (urls: string[]) =>
    setRun((r) => {
      const cur = r.steps[step.key];
      const fresh = urls.filter((u, i) => urls.indexOf(u) === i && !cur.pictures.some((x) => x.ref === `url:${u}`));
      return fresh.length ? { ...r, steps: { ...r.steps, [step.key]: { ...cur, pictures: [...cur.pictures, ...fresh.map((u) => ({ ref: `url:${u}`, on: true }))] } } } : r;
    });
  const drop = useMediaDrop({ accept: "media", onPics: (ps) => addUrls(ps.map((p) => p.url)) });
  // DD2: a picture dragged onto another takes its place (the order is image 1, image 2, …)
  const reorder = useReorder((from, to) =>
    setRun((r) => ({ ...r, steps: { ...r.steps, [step.key]: { ...r.steps[step.key], pictures: moved(r.steps[step.key].pictures, from, to) } } })),
  );
  const [estimate, setEstimate] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      setInfo(null);
      setInfoErr(null);
    });
    readModelInfo(s.model)
      .then((b) => live && setInfo(b))
      .catch((e: unknown) => live && setInfoErr(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [s.model]);

  const ctx: ResolveCtx = { bp, run, stepKey: step.key, character, chosenUrl };
  const resolved = s.pictures.map((p) => ({ ...p, r: resolveRef(p.ref, ctx) }));
  const media = resolved.filter((p) => p.on && p.r.url).map((p) => ({ url: p.r.url as string, kind: p.r.url ? (p.r as { kind: "image" | "video" }).kind : "image" }));
  const missing = resolved.find((p) => p.on && !p.r.url);
  const reelLong = !!run.reel && run.reel.seconds > REF_VIDEO_MAX_S;
  const reelSeconds = run.reel ? Math.min(run.reel.seconds, REF_VIDEO_MAX_S) : null;
  // picture 1's shape, for a size on "Like picture 1" (undefined = still reading, null = no picture)
  // every picture's size (picture 1 for the shape, all of them for the large view)
  const allPics = resolved.filter((p) => p.r.url).map((p) => ({ url: p.r.url as string, kind: (p.r as { kind: "image" | "video" }).kind }));
  const sizes = useMediaSize(allPics);
  const firstRead = media[0] ? sizes.get(media[0].url) : null;
  const firstSize = firstRead === undefined ? undefined : firstRead ? { w: firstRead.w, h: firstRead.h } : null;
  // a picture opened big (Bartolic: "clicking on the images in Pictures… make them bigger just like the output") — THE
  // lightbox, ← → through the step's pictures in their order, as the Studio does
  const [lb, setLb] = useState<string | null>(null);
  const lbItems: LbItem[] = allPics.map((m, i) => {
    const z = sizes.get(m.url);
    const p = resolved.find((x) => x.r.url === m.url);
    const name = p?.r.label ?? `Picture ${i + 1}`;
    return {
      key: m.url,
      url: m.url,
      video: m.kind === "video",
      ar: z ? z.w / z.h : m.kind === "video" ? 9 / 16 : 3 / 4,
      ratio: z ? ratioOf(z.w, z.h) : "",
      id: `Picture ${i + 1}`,
      name,
      sub: p?.on ? "In this step" : "Left out",
      seconds: z?.seconds ?? 0,
      sources: [],
      info: [],
      file: { type: (m.url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toUpperCase() || (m.kind === "video" ? "MP4" : "PNG"), bytes: null },
      link: null,
      thumb: m.url,
    };
  });
  const templates = useTemplates();
  const tagChars = useMemo(() => (characters ?? []).map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c) })), [characters]);
  // the prompt: sent exactly as it stands in the box
  const sent = s.prompt;
  const edited = s.prompt !== step.prompt;
  const shownFields = info ? sentSettings(info.model.fields, s.settings, firstSize, undefined, step.kind).settings : s.settings;
  const built = info ? buildInputs(info.model.fields, { prompt: sent, settings: shownFields as RunStep["settings"] }, media, reelSeconds) : null;

  // the price, read again a moment after the inputs change
  const builtKey = built?.ok ? JSON.stringify(built.inputs) : "";
  useEffect(() => {
    if (!builtKey || !info) {
      queueMicrotask(() => setEstimate(null));
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: info.model.id, inputs: JSON.parse(builtKey) }) });
        const b = (await res.json().catch(() => null)) as ModelEstimateAnswer | null;
        const usd = b?.estimate?.usd;
        setEstimate(typeof usd === "number" && usd > 0 ? `≈ $${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}` : null);
      } catch {
        setEstimate(null);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [builtKey, info]);

  // the 480p warning, once per Generate (or per "Generate all"), on the step's settings as they will be sent
  const lowResFine = () =>
    info && built?.ok ? lowResOk(info.model.fields, built.inputs, (f, v) => patchAll({ settings: { ...s.settings, [f]: v } })) : Promise.resolve(true);
  const generate = async () => {
    if (!info) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    if (!(await lowResFine())) return;
    setSending((n) => n + 1);
    try {
      await sendTry({ bp, step, run, character, info, chosenUrl, setRun, setErr, onSent: (id) => setPick(id) });
      refreshTries();
    } catch (e) {
      toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending((n) => n - 1);
    }
  };

  // where every reel stands on this step; "Generate all" sends the ones ready (and the failed again), one by one
  const stands = runs.map((r) => ({ run: r, stand: standOf({ bp, run: r, stepKey: step.key, character, tries, errs }) }));
  const goers = stands.filter((x) => x.stand.kind === "ready" || x.stand.kind === "failed");
  const generateAll = async () => {
    if (!info) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    if (!goers.length || bulk) return;
    if (!(await lowResFine())) return;
    setView("all");
    const list = goers.map((x) => x.run);
    let bad = 0;
    setBulk({ done: 0, of: list.length });
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      try {
        await sendTry({ bp, step, run: r, character, info, chosenUrl: (k) => chosenFor(r, k), setRun: (f) => setRunById(r.rid, f), setErr });
      } catch (e) {
        bad++;
        toast({ kind: "err", title: `Reel ${runs.indexOf(r) + 1} not sent`, detail: e instanceof Error ? e.message : String(e) });
      }
      setBulk({ done: i + 1, of: list.length });
      refreshTries();
    }
    setBulk(null);
    if (!bad) toast({ kind: "ok", title: `${list.length} ${list.length === 1 ? "try" : "tries"} sent` });
  };
  /** one reel from the all-reels view: Generate (again) for it */
  const generateFor = async (r: RunState) => {
    if (!info) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    if (!(await lowResFine())) return;
    try {
      await sendTry({ bp, step, run: r, character, info, chosenUrl: (k) => chosenFor(r, k), setRun: (f) => setRunById(r.rid, f), setErr });
      refreshTries();
    } catch (e) {
      toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const chooseFor = (r: RunState, id: string) => setRunById(r.rid, (x) => ({ ...x, steps: { ...x.steps, [step.key]: { ...x.steps[step.key], chosen: id, skipped: false } } }));
  const toReview = stands.filter((x) => x.stand.kind === "review");
  const promptDiffers = many && runs.some((r) => r.steps[step.key]?.prompt !== s.prompt || JSON.stringify(r.steps[step.key]?.pictures) !== JSON.stringify(s.pictures));

  const settingsShown = info ? shownSettings(info.model.fields) : [];
  let imgN = 0;
  let vidN = 0;

  // the stage shows the picked try, else the one in use, else the newest
  const shownId = (pick && s.tries.some((t) => t.id === pick) ? pick : null) ?? s.chosen ?? s.tries[0]?.id ?? null;
  const shown = shownId ? s.tries.find((t) => t.id === shownId) ?? null : null;
  const shownV = shownId ? tries[shownId] : undefined;
  const shownErr = shownId ? (errs[shownId] ?? (shownV?.status === "failed" ? shownV.error : null)) : null;
  const working = s.tries.some((t) => !errs[t.id] && tries[t.id]?.status !== "done" && tries[t.id]?.status !== "failed");
  const now = useNow(working || !!shown || (many && stands.some((x) => x.stand.kind === "working")));
  const shownNo = shown ? s.tries.length - s.tries.indexOf(shown) : 0;
  const use = (id: string) => patch({ chosen: id, skipped: false });

  // ⌘↵ generates from anywhere on the step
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

  return (
    <div className="bp-body">
      <aside className="bp-side">
        <span className="bp-glass side" aria-hidden />
        <div className="bp-scroll">
          <div className="bp-step-hd">
            <div className="t">{step.label}</div>
            <div className="h">{step.hint}</div>
          </div>
          <section className="bp-sec">
            <div className="hd">
              <span className="l">Model</span>
              {s.model !== step.model ? (
                <button type="button" className="lnk" onClick={() => patchAll({ model: step.model })}>
                  {Icon.undo(12)} Blueprint&apos;s model
                </button>
              ) : null}
            </div>
            <ModelMenu kind={step.kind} value={s.model} blueprint={step.model} onPick={(v) => patchAll({ model: v })} />
            {wanTwin(s.model) ? (
              <div className="bp-wan">
                <Seg
                  label="Wan 3.0 Prime or Wan 3.0"
                  value={s.model.includes("/wan-3.0-prime/") ? "prime" : "normal"}
                  options={[{ value: "prime", label: "Prime" }, { value: "normal", label: "Normal" }]}
                  onPick={(v) => patchAll({ model: wanTwin(s.model)![v === "prime" ? 0 : 1] })}
                />
                <span className="c">{many ? `for all ${runs.length} reels` : "Wan 3.0"}</span>
              </div>
            ) : null}
            {infoErr ? <div className="bp-err">{infoErr}</div> : null}
          </section>
          <section className={`bp-sec bp-dropzone${drop.over ? " over" : ""}`} {...drop.bind}>
            <DropHint drop={drop} />
            <div className="hd">
              <span className="l">Pictures</span>
              <span className="c">in order: image 1, image 2, …</span>
            </div>
            <div className="bp-pics">
              {resolved.map((p, i) => {
                const vid = p.r.url && "kind" in p.r && p.r.kind === "video";
                const num = p.on && p.r.url ? (vid ? "Video" : String(++imgN)) : "";
                if (vid && p.on) vidN++;
                const why = "missing" in p.r ? p.r.missing : undefined;
                return (
                  <div
                    key={`${p.ref}-${i}`}
                    className={`bp-pic${p.on ? "" : " off"}${p.r.url ? "" : " miss"}${reorder.dragging === i ? " moving" : ""}${reorder.target === i && reorder.dragging !== i ? " target" : ""}`}
                    title={why ?? `${p.r.label} · drag to move it`}
                    {...reorder.itemProps(i)}
                  >
                    <button
                      type="button"
                      className="th big"
                      onClick={() => (p.r.url ? setLb(p.r.url) : setAdding(true))}
                      aria-label={p.r.url ? `See ${p.r.label} bigger` : `${p.r.label} is missing`}
                      title={p.r.url ? "See it bigger" : why}
                    >
                      {p.r.url ? vid ? <VideoThumb url={p.r.url} /> : <img src={thumbUrl(p.r.url, 200)} onError={thumbFallback} alt="" /> : <span className="none">Missing</span>}
                      {num ? <span className="n">{num}</span> : null}
                    </button>
                    <button
                      type="button"
                      className={`tick${p.on ? " on" : ""}`}
                      onClick={() => patch({ pictures: s.pictures.map((x, k) => (k === i ? { ...x, on: !x.on } : x)) })}
                      aria-pressed={p.on}
                      aria-label={`${p.r.label}: ${p.on ? "in, tap to leave it out" : "out, tap to put it in"}`}
                      title={p.on ? "In — tap to leave it out" : "Out — tap to put it in"}
                    >
                      <span>{p.on ? Icon.check(10) : null}</span>
                    </button>
                    {p.ref.startsWith("url:") ? (
                      <button type="button" className="rm" onClick={() => patch({ pictures: s.pictures.filter((_, k) => k !== i) })} aria-label="Remove">
                        {Icon.x(9)}
                      </button>
                    ) : null}
                  </div>
                );
              })}
              <div className="bp-pic add">
                <button type="button" className="th" onClick={() => setAdding(true)} aria-label="Add a picture">
                  {Icon.plus(18)}
                </button>
              </div>
            </div>
            {missing ? <div className="bp-err">{"missing" in missing.r ? missing.r.missing : ""}</div> : null}
            {reelLong && vidN > 0 ? <div className="bp-note">The reel is {Math.round(run.reel!.seconds)} s; its first 15 s go in.</div> : null}
          </section>
          {step.outfit ? <OutfitPicker run={run} setRun={setRun} setAllRuns={many ? setAllRuns : null} /> : null}
          <section className="bp-sec">
            <div className="hd">
              <span className="l">Prompt</span>
              <span className="c">{sent.length.toLocaleString()} characters</span>
              {edited ? (
                <button type="button" className="lnk" onClick={() => patch({ prompt: step.prompt })}>
                  {Icon.undo(11)} Blueprint&apos;s prompt
                </button>
              ) : null}
            </div>
            {promptDiffers ? (
              <button
                type="button"
                className="bp-applyall"
                onClick={() => setAllRuns((r) => ({ ...r, steps: { ...r.steps, [step.key]: { ...r.steps[step.key], prompt: s.prompt, pictures: s.pictures } } }))}
              >
                This reel&apos;s prompt and pictures differ from the others. Use them for all {runs.length} reels
              </button>
            ) : null}
            <TemplatePicker
              list={templates.list}
              value={s.template ?? null}
              prompt={s.prompt}
              characters={tagChars}
              characterId={run.characterId}
              onPick={(t, keep) => patchAll({ template: t ? { id: t.id, name: t.name } : null, ...(t && !keep ? { prompt: t.prompt } : {}) })}
              onSave={templates.save}
              onRemove={templates.remove}
            />
            <PromptBox value={s.prompt} onChange={(v) => patch({ prompt: v })} refs={promptRefs(resolved.filter((p) => p.on && p.r.url).map((p) => ({ url: p.r.url as string, kind: (p.r as { kind: "image" | "video" }).kind, label: p.r.label })), step.kind)} />
          </section>
          {settingsShown.length ? (
            <section className="bp-sec">
              <div className="hd">
                <span className="l">Settings</span>
              </div>
              <div className="bp-rows">
                {settingsShown.map((f) => {
                  if (isShapeField(f))
                    return (
                      <div key={f.name} className="bp-shape" data-field={f.name}>
                        <span className="l">{(f.label || f.name).charAt(0).toUpperCase() + (f.label || f.name).slice(1)}</span>
                        <ShapePicker field={f} value={s.settings[f.name] as StudioValue | undefined} first={firstSize} kind={step.kind} onPick={(x) => patchAll({ settings: { ...s.settings, [f.name]: x } })} />
                      </div>
                    );
                  // SZ1b: one size per class — the in-between ones are not offered; a value on one shows the kept one
                  const v = String(offeredSizeValue(f, s.settings[f.name] ?? (f.default as string | number | undefined), step.kind) ?? "");
                  const opts: MenuOption[] = [
                    ...(f.name === "duration" ? [{ value: "reel", label: `Reel length${reelSeconds ? ` · ${Math.round(reelSeconds)} s` : ""}` }] : []),
                    ...(offeredSizeField(f, step.kind).options ?? []).map((o) => ({ value: String(o.value), label: optionLabel(f, o, step.kind), title: optionTitle(f, o, step.kind) ?? undefined })),
                  ];
                  const set = (x: string) => patchAll({ settings: { ...s.settings, [f.name]: x } });
                  const label = f.label || f.name;
                  return (
                    <div key={f.name} className="bp-row">
                      <span className="lb">
                        <span className="l">{label.charAt(0).toUpperCase() + label.slice(1)}</span>
                      </span>
                      {opts.length <= 3 && opts.every((o) => o.label.length <= 8) ? (
                        <Seg label={label} value={v} options={opts} onPick={set} />
                      ) : (
                        <Menu label={label} value={v} options={opts} onPick={set} />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
        <div className="bp-foot">
          <span className="est">{estimate ? `${estimate} per try` : ""}</span>
          <span className="sp" />
          {many ? (
            <button
              type="button"
              className="bp-genall"
              onClick={() => void generateAll()}
              disabled={!info || !goers.length || !!bulk}
              title={goers.length ? `One try for each reel that is ready (${goers.length} of ${runs.length})` : "No reel is ready for this step: see All reels"}
            >
              {bulk ? `Sending ${bulk.done}/${bulk.of}…` : `Generate all ${goers.length || ""}`.trim()}
            </button>
          ) : null}
          <button type="button" className="bp-gen" onClick={() => void generate()} disabled={!info || sending > 0}>
            {Icon.spark(14)}
            {sending > 0 ? "Sending…" : many ? "This reel" : "Generate"}
            <span className="k">⌘↵</span>
          </button>
        </div>
      </aside>
      <main className="bp-main">
        {many ? (
          <div className="bp-views">
            <Seg
              label="Show"
              value={view}
              options={[
                { value: "reel", label: `Reel ${runs.findIndex((r) => r.rid === run.rid) + 1}` },
                { value: "all", label: `All reels · ${runs.length}` },
              ]}
              onPick={(v) => setView(v as "reel" | "all")}
            />
            {view === "all" && toReview.length ? (
              <button type="button" className="bp-hbtn" onClick={() => toReview.forEach((x) => x.stand.kind === "review" && chooseFor(x.run, x.stand.id))} title="Use the newest try of every reel that has one to review">
                {Icon.check(12)} Use all {toReview.length} new
              </button>
            ) : null}
          </div>
        ) : null}
        {many && view === "all" ? (
          <AllReels
            step={step}
            stands={stands}
            activeRid={run.rid}
            now={now}
            onOpen={(rid) => {
              onOpenReel(rid);
              setView("reel");
            }}
            onUse={chooseFor}
            onGenerate={(r) => void generateFor(r)}
            busy={!!bulk}
          />
        ) : (
        <>
        <div className="bp-out">
          <div className="hd">
            {shown ? (
              <>
                <b>Try {shownNo}</b>
                <span className="st">
                  {modelLabel(shown.model)} · {shownErr ? "failed" : shownV?.status === "done" ? ago(shown.at, now) : `generating · ${clock((now - shown.at) / 1000)}`}
                </span>
                <span className="sp" />
                {shownV?.status === "done" && shownV.url ? (
                  <>
                    <DownloadButton url={shownV.url} />
                    <a className="bp-hbtn" href={shownV.url} target="_blank" rel="noreferrer">
                      {Icon.open(12)} Original
                    </a>
                    {s.chosen === shown.id ? (
                      <span className="bp-inuse">{Icon.check(12)} In use</span>
                    ) : (
                      <button type="button" className="bp-use" onClick={() => use(shown.id)}>
                        Use this
                      </button>
                    )}
                  </>
                ) : null}
              </>
            ) : (
              <>
                <b>{step.label}</b>
                <span className="st">No tries yet</span>
              </>
            )}
          </div>
          <div className="stage">
            {!shown ? (
              <div className="bp-emptyout">
                <span className="ic">{step.kind === "video" ? Icon.film(26) : Icon.image(26)}</span>
                <b>Nothing generated yet</b>
                <span>Check the pictures and the prompt, then press Generate. Every try stays here; pick one with Use this.</span>
              </div>
            ) : shownV?.status === "done" && shownV.url ? (
              <button type="button" className={`bp-media${step.kind === "video" ? " vid" : ""}`} onClick={() => step.kind !== "video" && setBig(true)} aria-label="Open large">
                <Media url={shownV.url} kind={shownV.kind} big />
              </button>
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
                      Generating <span className="num">{clock((now - shown.at) / 1000)}</span>
                    </span>
                    <span className="bar">
                      <ProgressBar pct={null} sweep label="Generating" />
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        {s.tries.length ? (
          <div className="bp-runs">
            <div className="hd">
              <b>Tries</b>
              <span className="m">{s.tries.length}</span>
              <span className="sp" />
              <span className="m">{s.chosen ? "One is in use" : "None in use yet"}</span>
            </div>
            <div className="bp-strip">
              {s.tries.map((t, i) => {
                const v = tries[t.id];
                const err = errs[t.id] ?? (v?.status === "failed" ? v.error : null);
                const state = err ? "failed" : v?.status === "done" && v.url ? "done" : "working";
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`bp-try ${state}${t.id === shownId ? " on" : ""}${step.kind === "video" ? " vid" : ""}`}
                    onClick={() => setPick(t.id)}
                    title={`Try ${s.tries.length - i} · ${modelLabel(t.model)}`}
                  >
                    {state === "done" ? <Media url={v!.url!} kind={v!.kind} /> : state === "working" ? <span className="rs-skel" /> : <span className="x">Failed</span>}
                    <span className="no">{s.tries.length - i}</span>
                    {s.chosen === t.id ? <span className="inuse">{Icon.check(10)}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        </>
        )}
      </main>
      {big && shownV?.url ? (
        <div className="bp-ov" onClick={() => setBig(false)} role="dialog" aria-modal="true" aria-label="Try">
          <div className="bp-viewer" onClick={(e) => e.stopPropagation()}>
            <img src={shownV.url} alt="" />
            <div className="row">
              <a className="bp-hbtn" href={shownV.url} target="_blank" rel="noreferrer">
                {Icon.open(12)} Original
              </a>
              <span className="sp" />
              <button type="button" className="bp-hbtn" onClick={() => setBig(false)}>
                Close
              </button>
              {shown && s.chosen === shown.id ? (
                <span className="bp-inuse">{Icon.check(12)} In use</span>
              ) : shown ? (
                <button type="button" className="bp-use" onClick={() => (use(shown.id), setBig(false))}>
                  Use this
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      {adding ? (
        <AddSheet
          character={character}
          run={run}
          tries={tries}
          onPick={(urls) => {
            addUrls(urls);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}
      <Lightbox items={lbItems} openKey={lb} onOpen={setLb} />
    </div>
  );
}

/** the Outfit step's outfit: her outfits in the Library ("clean" folders first), picked by hand */
function OutfitPicker({ run, setRun, setAllRuns }: {
  run: RunState;
  setRun: (f: (r: RunState) => RunState) => void;
  /** a batch: "Same for all reels" */
  setAllRuns: ((f: (r: RunState) => RunState) => void) | null;
}) {
  const [items, setItems] = useState<WardrobeItem[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    fetchWardrobe("outfit")
      .then(setItems)
      .catch(() => setItems([]));
  }, []);
  const cid = run.characterId;
  const list = useMemo(() => {
    if (!items) return [];
    const hers = items.filter((it) => !!cid && (it.characters ?? []).includes(cid));
    const pick = all || !hers.length ? items : hers;
    const rank = (it: WardrobeItem) => (cid && (it.paths?.[cid] ?? "").startsWith("clean") ? 0 : 1);
    return [...pick].sort((a, b) => rank(a) - rank(b) || a.folder.localeCompare(b.folder) || a.sort - b.sort);
  }, [items, all, cid]);
  return (
    <section className="bp-sec">
      <div className="hd">
        <span className="l">Outfit</span>
        <span className="c">{run.outfit ? "picked" : "pick one"}</span>
        {setAllRuns && run.outfit ? (
          <button type="button" className="lnk" onClick={() => setAllRuns((r) => ({ ...r, outfit: run.outfit }))} title="Give every reel in the batch this outfit">
            Same for all reels
          </button>
        ) : null}
        <button type="button" className={`lnk${setAllRuns && run.outfit ? " nx" : ""}`} onClick={() => setAll((x) => !x)}>
          {all ? "Only hers" : "All outfits"}
        </button>
      </div>
      {items === null ? <div className="bp-note">Loading…</div> : null}
      {items && !list.length ? <div className="bp-note">No outfits in the Library yet.</div> : null}
      <div className="bp-outfits">
        {list.map((it) => (
          <button
            key={it.id}
            type="button"
            className={`bp-fit${run.outfit?.id === it.id ? " on" : ""}`}
            onClick={() => setRun((r) => ({ ...r, outfit: { id: it.id, url: it.url } }))}
            title={it.description ?? it.name ?? ""}
          >
            <img src={thumbUrl(it.url, 200)} onError={thumbFallback} alt="" loading="lazy" />
            {run.outfit?.id === it.id ? <span className="ck">{Icon.check(10)}</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}

/** "+ Add": one of her pictures, a frame or a result of this run, or an upload (the button, or files dropped on the sheet) */
function AddSheet({ character, run, tries, onPick, onClose }: {
  character: CharacterWithAssets | null;
  run: RunState;
  tries: Record<string, TryView>;
  onPick: (urls: string[]) => void;
  onClose: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const drop = useMediaDrop({ accept: "media", onPics: (ps) => onPick(ps.map((p) => p.url)) });
  const busy = drop.busy > 0;
  const hers = characterPictureGroups(character);
  const made = Object.values(run.steps)
    .flatMap((s) => s.tries)
    .map((t) => tries[t.id])
    .filter((t): t is TryView => !!t && t.status === "done" && !!t.url);
  const tile = (url: string, label: string, kind: "image" | "video" = "image") => (
    <button key={url} type="button" className="bp-addt" onClick={() => onPick([url])} title={label}>
      <span className="m">{kind === "video" ? <VideoThumb url={url} /> : <img src={thumbUrl(url, 200)} onError={thumbFallback} alt="" loading="lazy" />}</span>
    </button>
  );
  return (
    <div className="bp-ov" onClick={onClose} role="dialog" aria-modal="true">
      <div className={`bp-sheet bp-dropzone${drop.over ? " over" : ""}`} onClick={(e) => e.stopPropagation()} {...drop.bind}>
        <DropHint drop={drop} label="Drop to upload and add" />
        <div className="hd">
          <span className="t">Add a picture</span>
          <span className="sp" />
          <button type="button" className="bp-hbtn" disabled={busy} onClick={() => file.current?.click()}>
            {Icon.plus(12)} {busy ? "Uploading…" : "Upload from this device"}
          </button>
          <button type="button" className="bp-x" onClick={onClose} aria-label="Close">
            {Icon.x(12)}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*,video/mp4,video/quicktime"
            multiple
            hidden
            onChange={(e) => {
              drop.addFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </div>
        <div className="bd">
          {made.length || run.frames.length ? (
            <>
              <div className="l">From this reel</div>
              <div className="bp-addg">
                {run.frames.map((f) => tile(f.url, "Frame"))}
                {made.map((t) => tile(t.url!, "Result", t.kind))}
              </div>
            </>
          ) : null}
          <div className="l">{character ? `${character.name}'s pictures` : "Her pictures"}</div>
          {!hers.pictures.length ? <div className="bp-note">{character ? "No pictures yet." : "Pick a character on the Reel tab."}</div> : null}
          <div className="bp-addg">{hers.pictures.map((p) => tile(p.url, p.label))}</div>
          {hers.templates.length ? (
            <>
              <div className="l">{character ? `${character.name}'s templates` : "Her templates"}</div>
              <div className="bp-addg tpl">{hers.templates.map((p) => tile(p.url, p.label))}</div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** a batch on one step: every reel as a card — its result (or where it stands), Use this, Generate / Again, Open */
function AllReels({ step, stands, activeRid, now, onOpen, onUse, onGenerate, busy }: {
  step: BlueprintStep;
  stands: { run: RunState; stand: StepStand }[];
  activeRid: string;
  now: number;
  onOpen: (rid: string) => void;
  onUse: (r: RunState, id: string) => void;
  onGenerate: (r: RunState) => void;
  busy: boolean;
}) {
  const counts = {
    chosen: stands.filter((x) => x.stand.kind === "chosen").length,
    review: stands.filter((x) => x.stand.kind === "review").length,
    working: stands.filter((x) => x.stand.kind === "working").length,
  };
  return (
    <div className="bp-all">
      <div className="hd">
        <b>{step.label}</b>
        <span className="m">
          {[`${counts.chosen} of ${stands.length} in use`, counts.review ? `${counts.review} to review` : "", counts.working ? `${counts.working} generating` : ""].filter(Boolean).join(" · ")}
        </span>
      </div>
      <div className="bp-allgrid">
        {stands.map(({ run, stand }, i) => {
          const handle = run.reel?.handle.replace(/^@/, "");
          const url = stand.kind === "chosen" || stand.kind === "review" ? stand.url : null;
          const word =
            stand.kind === "chosen" ? "In use" : stand.kind === "review" ? "To review" : stand.kind === "working" ? `Generating ${clock((now - stand.at) / 1000)}` : stand.kind === "failed" ? "Failed" : stand.kind === "ready" ? "Ready" : stand.kind === "skipped" ? "Skipped" : "Waiting";
          return (
            <div key={run.rid} className={`bp-card ${stand.kind}${run.rid === activeRid ? " here" : ""}`}>
              <button type="button" className="pic" onClick={() => onOpen(run.rid)} aria-label={`Open reel ${i + 1}`} title="Open this reel">
                {url ? (
                  <Media url={url} kind={kindOfUrl(url)} />
                ) : run.frame ? (
                  <img className="dim" src={thumbUrl(run.frame, 200)} onError={thumbFallback} alt="" />
                ) : run.reel?.poster ? (
                  <img className="dim" src={thumbUrl(run.reel.poster, 200)} onError={thumbFallback} alt="" />
                ) : null}
                {stand.kind === "working" ? (
                  <span className="bar">
                    <ProgressBar pct={null} sweep label="Generating" />
                  </span>
                ) : null}
                <span className="no">{i + 1}</span>
                {stand.kind === "chosen" ? <span className="inuse">{Icon.check(10)}</span> : null}
              </button>
              <div className="meta">
                <span className="w">{word}</span>
                {handle ? <span className="h">@{handle}</span> : null}
              </div>
              {stand.kind === "blocked" || stand.kind === "failed" ? <div className="why">{stand.kind === "blocked" ? stand.why : stand.error}</div> : null}
              <div className="acts">
                {stand.kind === "review" ? (
                  <button type="button" className="bp-use sm" onClick={() => onUse(run, stand.id)}>
                    Use this
                  </button>
                ) : null}
                {stand.kind === "ready" || stand.kind === "failed" ? (
                  <button type="button" className="bp-hbtn sm" onClick={() => onGenerate(run)} disabled={busy}>
                    {Icon.spark(12)} Generate
                  </button>
                ) : null}
                {stand.kind === "review" || stand.kind === "chosen" ? (
                  <button type="button" className="bp-hbtn sm" onClick={() => onGenerate(run)} disabled={busy} title="One more try for this reel">
                    Again
                  </button>
                ) : null}
                <span className="sp" />
                <button type="button" className="bp-hbtn sm" onClick={() => onOpen(run.rid)}>
                  Open
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
