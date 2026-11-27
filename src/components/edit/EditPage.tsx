"use client";

// The Edit page (/edit): one picture, marks drawn on it to show exactly what should change, one prompt sent exactly as
// typed, an image-edit model (Seedream 5.5 for now; lib/edit/edit.ts EDIT_MODELS), Generate. The left side: the
// picture, more pictures (references, optional), the prompt with the Studio's templates, the model's settings, tries
// and Generate. The right side: Draw (the picture with the drawing tools) or Result (a try over its original, a line to
// drag between them), and every Edit try below. A result can be edited again, or added as a reference.
// The model gets the original with the marks painted in (render.ts, uploaded once per set of marks) as picture 1.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { mediaFieldsOf } from "@/lib/blueprints/model";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { SeedSetting, Setting } from "@/components/playground/InputsPanel";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { readModelInfo } from "@/lib/models/readInfo";
import type { ModelInfoAnswer } from "@/lib/models/types";
import { runShortId } from "@/lib/displayIds";
import { characterOfMedia, isShapeField, sentSettings, studioDefaults, type StudioPic } from "@/lib/studio/play";
import {
  EDIT_MODELS, EDIT_TRIES, MARKS_LINE, PIC_DRAG_TYPE, editModelOf, editNoteOf, editStampOf, markedKeyOf, newEditDraft, openedEditDraft, readEditDraft,
  type EditDraft, type Mark,
} from "@/lib/edit/edit";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { imageSize } from "@/lib/imageSize";
import { WorkflowsApiError, getRun, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { useAmbient } from "@/components/shell/Ambient";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Icon, Seg, ago, clock } from "@/components/blueprints/bits";
import PromptBox, { promptRefs } from "@/components/blueprints/PromptBox";
import { useTries } from "@/components/blueprints/useTries";
import PickSheet from "@/components/studio/play/PickSheet";
import TemplatePicker from "@/components/studio/play/TemplatePicker";
import ShapePicker from "@/components/studio/play/ShapePicker";
import { useStudioRuns } from "@/components/studio/play/useStudioRuns";
import { useTemplates } from "@/components/studio/play/useTemplates";
import { useMediaSize } from "@/components/studio/play/useMediaSize";
import { Media, buildStudioInputs, money, useNow } from "@/components/studio/play/shared";
import { useIsPhone } from "@/lib/useIsPhone";
import MarkCanvas, { type Placed } from "./MarkCanvas";
import { isOwnStorageUrl } from "@/lib/media";
import Compare from "./Compare";
import { markedFile } from "./render";

const STORE_KEY = "edit-page:v1";

function loadDraft(): EditDraft {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw ? readEditDraft(JSON.parse(raw)) : newEditDraft();
  } catch {
    return newEditDraft();
  }
}
function saveDraft(d: EditDraft) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(d));
  } catch {
    // a private window or full storage: the page lives for this visit only
  }
}

/** a picture of the page made draggable onto the canvas */
function dragPic(p: StudioPic) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      e.dataTransfer.setData(PIC_DRAG_TYPE, JSON.stringify(p));
      e.dataTransfer.setData("text/uri-list", p.url);
      e.dataTransfer.effectAllowed = "copy";
    },
  };
}
const readDragPic = (raw: string): StudioPic | null => {
  try {
    const p = raw ? (JSON.parse(raw) as Partial<StudioPic>) : null;
    return p && typeof p.url === "string" && isOwnStorageUrl(p.url) ? { url: p.url, kind: "image", label: p.label || "Picture", from: p.from || "" } : null;
  } catch {
    return null;
  }
};

/** " · 3 marks · 1 picture on top" */
function markCount(marks: readonly Mark[]): string {
  const pics = marks.filter((m) => m.t === "image").length;
  const n = marks.length - pics;
  return `${n ? ` · ${n} mark${n === 1 ? "" : "s"}` : ""}${pics ? ` · ${pics} picture${pics === 1 ? "" : "s"} on top` : ""}`;
}

export default function EditPage() {
  const router = useRouter();
  const phone = useIsPhone();
  const [draft, setDraftState] = useState<EditDraft | null>(null);
  const setDraft = useCallback((f: (d: EditDraft) => EditDraft) => setDraftState((d) => (d ? f(d) : d)), []);
  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
  const [info, setInfo] = useState<{ id: string; a: ModelInfoAnswer | null; err: string | null } | null>(null);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [sending, setSending] = useState<"" | "marking" | "sending">("");
  const [sheet, setSheet] = useState<"picture" | "refs" | "layer" | null>(null);
  /** where a picture picked for the canvas goes (the drawing surface's put) */
  const putLayer = useRef<((pic: Placed) => void) | null>(null);
  const [view, setView] = useState<"draw" | "result">("draw");
  const [sel, setSel] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const runs = useStudioRuns("edit");
  const templates = useTemplates();
  const tries = useTries(useMemo(() => runs.tries.map((t) => t.id), [runs.tries]));
  // on a phone the stage sits above the form: a try picked or sent brings it back into view
  const outRef = useRef<HTMLDivElement>(null);
  const showStage = () => {
    if (phone) outRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  // the page as left last time, or a try opened again (?open=<run>)
  useEffect(() => {
    const base = loadDraft();
    let open: string | null = null;
    try {
      const id = (new URLSearchParams(window.location.search).get("open") ?? "").trim();
      open = /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
    } catch {
      open = null;
    }
    queueMicrotask(() => setDraftState(base));
    if (!open) return;
    const runId = open;
    getRun(runId)
      .then((v) => {
        const d = openedEditDraft(v.studio, base);
        if (!d) throw new Error("That try was not made on the Edit page.");
        setDraftState(d);
        setSel(runId);
        setView("result");
        toast({ kind: "ok", title: `Opened try ${runShortId(runId)}`, detail: "Its picture, marks, prompt and settings. Nothing is spent until you press Generate." });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Not opened", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => router.replace("/edit"));
  }, [router]);
  useEffect(() => {
    if (draft) saveDraft(draft);
  }, [draft]);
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
  const model = info && info.id === modelId ? (info.a?.model ?? null) : null;
  const infoErr = info && info.id === modelId ? info.err : null;
  const modelName = editModelOf(draft?.model ?? "")?.label ?? model?.name ?? "";
  const tagChars = useMemo(() => (characters ?? []).map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c) })), [characters]);

  const picture = draft?.picture ?? null;
  const refs = useMemo(() => draft?.refs ?? [], [draft?.refs]);
  const media = useMemo(() => [...(picture ? [picture] : []), ...refs].map((p) => ({ url: p.url, kind: p.kind })), [picture, refs]);
  const sizes = useMediaSize(media);
  const firstRead = picture ? sizes.get(picture.url) : null;
  const firstSize = firstRead === undefined ? undefined : firstRead ? { w: firstRead.w, h: firstRead.h } : null;
  const settings = useMemo(() => (draft && model ? (draft.settings[model.id] ?? {}) : {}), [draft, model]);
  const formValues = useMemo<Record<string, FieldValue>>(() => (model ? { ...initialValues(model.fields), ...studioDefaults(model.fields), ...settings } : {}), [model, settings]);
  const panel = model ? panelOf(model, formValues) : null;
  const sent = model ? sentSettings(model.fields, settings, firstSize) : { settings: {}, waiting: false };
  const built = model && draft ? buildStudioInputs(model.fields, draft.prompt, sent.settings, media) : null;
  /** how many pictures the model takes in all (Seedream 5.5: 10) */
  const maxPics = model ? (mediaFieldsOf(model.fields).reduce((a, f) => a + (f.kind === "upload" ? 1 : (f.maxItems ?? 10)), 0) || 1) : 10;

  // the price of one try, read again a moment after the inputs change (free)
  const builtKey = built?.ok && model ? JSON.stringify({ model: model.id, inputs: built.inputs }) : "";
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

  // ── the pictures ──
  const setPicture = (p: StudioPic) => {
    if (p.kind !== "image") return toast({ kind: "err", title: "Pick a picture", detail: "The Edit page edits pictures, not videos." });
    setDraft((d) => ({ ...d, picture: p, marks: d.picture?.url === p.url ? d.marks : [], marked: null, refs: d.refs.filter((r) => r.url !== p.url) }));
    setSheet(null);
    setView("draw");
  };
  const toggleRef = (p: StudioPic) =>
    setDraft((d) => {
      if (d.refs.some((r) => r.url === p.url)) return { ...d, refs: d.refs.filter((r) => r.url !== p.url) };
      if (p.kind !== "image") {
        toast({ kind: "err", title: "Pictures only", detail: "The edit model takes pictures, not videos." });
        return d;
      }
      if (d.picture?.url === p.url) return d;
      if (1 + d.refs.length >= maxPics) {
        toast({ kind: "err", title: `${modelName} takes ${maxPics} pictures at most`, detail: "Remove one first." });
        return d;
      }
      return { ...d, refs: [...d.refs, p] };
    });
  const moveRef = (i: number, by: -1 | 1) =>
    setDraft((d) => {
      const j = i + by;
      if (j < 0 || j >= d.refs.length) return d;
      const r = [...d.refs];
      [r[i], r[j]] = [r[j], r[i]];
      return { ...d, refs: r };
    });
  const pickLayer = useCallback((put: (pic: { url: string; w: number; h: number }) => void) => {
    putLayer.current = put;
    setSheet("layer");
  }, []);
  // pictures dropped on the canvas: files from the computer (uploaded like the Add sheet's Upload), a picture dragged
  // from this page, or a link to our storage. The data is read during the drop; the uploads follow.
  const [adding, setAdding] = useState(0);
  const dropPictures = (dt: DataTransfer, put: ((pic: Placed) => void) | null) => {
    const raw = dt.getData(PIC_DRAG_TYPE);
    const uri = (dt.getData("text/uri-list") || "").split("\n").map((x) => x.trim()).find((x) => x && !x.startsWith("#")) ?? "";
    const files = [...dt.files].filter((f) => f.type.startsWith("image/"));
    if (!raw && !uri && !files.length) return toast({ kind: "err", title: "Not a picture", detail: "Drop a picture file, or a picture from this page." });
    setAdding((n) => n + 1);
    (async () => {
      const pics: StudioPic[] = [];
      const own = readDragPic(raw);
      if (own) pics.push(own);
      else if (!files.length && uri) {
        if (!isOwnStorageUrl(uri)) throw new Error("That picture is on another website. Save it and drop the file, or pick it with Picture.");
        pics.push({ url: uri, kind: "image", label: "Dropped picture", from: "Drop" });
      }
      for (const f of files) pics.push({ url: await uploadFile(f), kind: "image", label: f.name.replace(/\.[^.]+$/, "").slice(0, 40) || "Upload", from: "Upload" });
      if (!pics.length) return;
      if (!put) {
        setPicture(pics[0]);
        if (pics.length > 1) toast({ kind: "ok", title: "The first picture is the canvas", detail: "Drop the others on it to put them on top." });
        return;
      }
      for (const p of pics) {
        const size = await imageSize(p.url);
        if (!size) throw new Error(`${p.label}: its size could not be read.`);
        put({ url: p.url, w: size.w, h: size.h });
      }
    })()
      .catch((e: unknown) => toast({ kind: "err", title: "Not added to the canvas", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => setAdding((n) => n - 1));
  };
  const putPicked = (p: StudioPic) => {
    setSheet(null);
    if (p.kind !== "image") return toast({ kind: "err", title: "Pictures only", detail: "A video cannot go on the canvas." });
    imageSize(p.url)
      .then((size) => {
        if (!size) throw new Error("Its size could not be read.");
        putLayer.current?.({ url: p.url, w: size.w, h: size.h });
      })
      .catch((e: unknown) => toast({ kind: "err", title: "Not put on the canvas", detail: e instanceof Error ? e.message : String(e) }));
  };
  const setMarks = useCallback((marks: Mark[]) => setDraft((d) => ({ ...d, marks })), [setDraft]);
  const setSetting = (name: string, v: FieldValue) =>
    setDraft((d) => {
      const cur = { ...(d.settings[d.model] ?? {}) };
      if (v === null || v === "" || Array.isArray(v)) delete cur[name];
      else cur[name] = v;
      return { ...d, settings: { ...d.settings, [d.model]: cur } };
    });

  // ── Generate: the marked copy once, then one run per try ──
  const generate = async () => {
    if (!draft || sending) return;
    if (!model) return toast({ kind: "err", title: infoErr ?? "The model is still loading." });
    const pic = draft.picture;
    if (!pic) return toast({ kind: "err", title: "Pick a picture first", detail: "The picture to edit is picture 1." });
    if (!draft.prompt.trim()) return toast({ kind: "err", title: "Write the prompt", detail: "Say what should change." });
    if (sent.waiting) return toast({ kind: "err", title: "Not sent", detail: "Reading the picture's size. Try again in a moment." });
    let marked: string | null = null;
    if (draft.marks.length) {
      const key = markedKeyOf(pic.url, draft.marks);
      if (draft.marked?.key === key) marked = draft.marked.url;
      else {
        setSending("marking");
        try {
          marked = await uploadFile(await markedFile(pic.url, draft.marks), { library: false });
          const url = marked;
          setDraft((d) => ({ ...d, marked: { key, url } }));
        } catch (e) {
          setSending("");
          return toast({ kind: "err", title: "The marks could not be put on the picture", detail: e instanceof Error ? e.message : String(e) });
        }
      }
    }
    const first: StudioPic = marked ? { ...pic, url: marked, label: `${pic.label || "Picture"} · marked` } : pic;
    const sentPics = [first, ...draft.refs];
    const b = buildStudioInputs(model.fields, draft.prompt, sent.settings, sentPics.map((p) => ({ url: p.url, kind: p.kind })));
    if (!b.ok) {
      setSending("");
      return toast({ kind: "err", title: "Not sent", detail: b.error });
    }
    // the character whose pictures these are, so the try is hers in the Feed
    const guess = characterOfMedia([pic.url, ...draft.refs.map((r) => r.url)]);
    const who = guess && characters?.some((c) => c.id === guess) ? guess : null;
    const tplPrompt = draft.template ? (templates.list?.find((t) => t.id === draft.template!.id)?.prompt ?? null) : null;
    const stamp = editStampOf(draft, { original: pic, marked, sent: sentPics, settings: sent.settings, characterId: who, templatePrompt: tplPrompt });
    setSending("sending");
    setView("result");
    showStage();
    for (let i = 0; i < draft.tries; i++) {
      const id = crypto.randomUUID();
      runs.add({ id, at: Date.now(), model: model.id, template: draft.template, original: pic.url });
      if (i === 0) setSel(id);
      try {
        const out = (await runDefinition({
          definition: modelDefinition(model, { advanced: true }),
          inputs: b.inputs,
          id,
          ...(who ? { characterId: who } : {}),
          note: editNoteOf(modelName, draft.template?.name),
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
      }
    }
    setSending("");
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
  const list = runs.tries;
  const shown = list.find((t) => t.id === sel) ?? list[0] ?? null;
  const v = shown ? tries.byId[shown.id] : undefined;
  const shownErr = shown ? (errs[shown.id] ?? (v?.status === "failed" ? v.error : null)) : null;
  const working = list.some((t) => !errs[t.id] && tries.byId[t.id]?.status !== "done" && tries.byId[t.id]?.status !== "failed");
  const now = useNow(working);
  const shownNo = shown ? list.length - list.indexOf(shown) : 0;
  const shownUrl = v?.status === "done" ? v.url : null;
  useAmbient(view === "result" && shownUrl ? thumbUrl(shownUrl, 400) : picture ? thumbUrl(picture.url, 400) : null);

  const editAgain = () => {
    if (!shownUrl) return;
    setPicture({ url: shownUrl, kind: "image", label: `Try ${shownNo}`, from: `Edit · ${modelName}` });
    toast({ kind: "ok", title: `Editing try ${shownNo}`, detail: "Draw the next change on it. The prompt is kept." });
  };
  const asRef = () => {
    if (!shownUrl) return;
    toggleRef({ url: shownUrl, kind: "image", label: `Try ${shownNo}`, from: `Edit · ${modelName}` });
  };

  if (!draft) return <div className="bp st ed" />;

  const promptPics = [...(picture ? [{ ...picture, label: draft.marks.length ? "the picture, marked" : "the picture" }] : []), ...refs];
  const atRefs = promptRefs(promptPics, "image");
  const total = estimate !== null ? estimate * draft.tries : null;
  const hasLine = draft.prompt.includes(MARKS_LINE);
  const pickFirst = (
    <div className="bp-emptyout">
      <span className="ic">{Icon.image(26)}</span>
      <b>Drop a picture here, or pick one</b>
      <span>It becomes the canvas. Then draw on it what should change (a box, a circle, an arrow, a brush stroke, a word) or put other pictures on top of it.</span>
      <button type="button" className="bp-gen" onClick={() => setSheet("picture")}>
        {Icon.plus(14)} Pick a picture
      </button>
    </div>
  );

  return (
    <div className="bp st ed">
      <header className="bp-bar st-bar">
        <span className="bp-glass" aria-hidden />
        <div className="bp-title">
          <span className="t">Edit</span>
        </div>
        <div className="st-model">
          {EDIT_MODELS.length > 1 ? (
            <Seg label="Model" value={draft.model} options={EDIT_MODELS.map((m) => ({ value: m.id, label: m.label }))} onPick={(id) => setDraft((d) => ({ ...d, model: id }))} />
          ) : (
            <div className="bp-model ed-model" title={draft.model}>
              <span className="ic">{Icon.image(18)}</span>
              <span className="tx">
                <span className="n">{modelName}</span>
                <span className="s">{EDIT_MODELS[0].sub}</span>
              </span>
            </div>
          )}
        </div>
        <div className="bp-next" />
      </header>
      <div className="bp-body">
        <aside className="bp-side">
          <span className="bp-glass side" aria-hidden />
          <div className="bp-scroll">
            {infoErr ? <div className="bp-err">{infoErr}</div> : null}
            <section className="bp-sec">
              <div className="hd">
                <span className="l">Picture to edit</span>
                <span className="c">image 1{markCount(draft.marks)}</span>
              </div>
              {picture ? (
                <div className="ed-card">
                  <button type="button" className="th" onClick={() => setView("draw")} title="Draw on it" {...dragPic(picture)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(picture.url, 200)} onError={thumbFallback} alt="" />
                  </button>
                  <span className="tx">
                    <span className="n">{picture.label || "Picture"}</span>
                    <span className="s">{picture.from || "—"}{firstRead ? ` · ${firstRead.w} × ${firstRead.h}` : ""}</span>
                  </span>
                  <button type="button" className="bp-hbtn" onClick={() => setSheet("picture")}>
                    Change
                  </button>
                </div>
              ) : (
                <button type="button" className="ed-pick" onClick={() => setSheet("picture")}>
                  {Icon.plus(16)} Pick a picture
                </button>
              )}
            </section>
            <section className="bp-sec">
              <div className="hd">
                <span className="l">More pictures</span>
                <span className="c">optional · image 2 on, in this order</span>
                {refs.length ? (
                  <button type="button" className="lnk" onClick={() => setDraft((d) => ({ ...d, refs: [] }))}>
                    Clear
                  </button>
                ) : null}
              </div>
              <div className="bp-pics">
                {refs.map((p, i) => (
                  <div key={p.url} className="bp-pic st-pic" title={`${p.label} · ${p.from} · drag it onto the canvas to put it on top`} {...dragPic(p)}>
                    <span className="th">
                      <Media url={p.url} kind={p.kind} />
                      <span className="n">{i + 2}</span>
                    </span>
                    <span className="nm">{p.label || p.from}</span>
                    <button type="button" className="rm" onClick={() => toggleRef(p)} aria-label={`Remove ${p.label}`}>
                      {Icon.x(9)}
                    </button>
                    {refs.length > 1 ? (
                      <span className="mv">
                        <button type="button" onClick={() => moveRef(i, -1)} disabled={i === 0} aria-label="Earlier">
                          ‹
                        </button>
                        <button type="button" onClick={() => moveRef(i, 1)} disabled={i === refs.length - 1} aria-label="Later">
                          ›
                        </button>
                      </span>
                    ) : null}
                  </div>
                ))}
                {1 + refs.length < maxPics ? (
                  <div className="bp-pic add">
                    <button type="button" className="th" onClick={() => setSheet("refs")} aria-label="Add a picture">
                      {Icon.plus(18)}
                    </button>
                    <span className="nm">Add</span>
                  </div>
                ) : null}
              </div>
            </section>
            <section className="bp-sec">
              <div className="hd">
                <span className="l">Prompt</span>
                <span className="c">sent exactly as typed · @ names a picture</span>
              </div>
              <TemplatePicker
                list={templates.list}
                value={draft.template}
                prompt={draft.prompt}
                characters={tagChars}
                characterId={null}
                onPick={(t, keep) => setDraft((d) => ({ ...d, template: t ? { id: t.id, name: t.name } : null, prompt: t && !keep ? t.prompt : d.prompt }))}
                onSave={templates.save}
                onRemove={templates.remove}
              />
              <PromptBox value={draft.prompt} onChange={(x) => setDraft((d) => ({ ...d, prompt: x }))} refs={atRefs} rows={7} />
              {draft.marks.some((m) => m.t !== "image") && !hasLine ? (
                <div className="ed-line">
                  <span>The marks are on image 1. Tell the model they must not show in the result.</span>
                  <button type="button" className="bp-hbtn sm" onClick={() => setDraft((d) => ({ ...d, prompt: `${d.prompt.replace(/\s+$/, "")}${d.prompt.trim() ? "\n\n" : ""}${MARKS_LINE}` }))}>
                    {Icon.plus(11)} Add the marks line
                  </button>
                </div>
              ) : null}
            </section>
            {panel && (panel.settings.length || panel.seed) ? (
              <section className="bp-sec">
                <div className="hd">
                  <span className="l">Settings</span>
                </div>
                <div className="pg-settings st-settings">
                  <div className="rows">
                    {panel.settings.map((row) =>
                      isShapeField(row.field) ? (
                        <div key={row.field.name} className="pg-row block" data-field={row.field.name}>
                          <span className="l">{row.label}</span>
                          <ShapePicker field={row.field} value={settings[row.field.name]} first={firstSize} onPick={(x) => setSetting(row.field.name, x)} />
                        </div>
                      ) : (
                        <Setting key={row.field.name} row={row} value={formValues[row.field.name]} phone={phone} onValue={(x) => setSetting(row.field.name, x)} />
                      ),
                    )}
                    {panel.seed ? <SeedSetting field={panel.seed} value={formValues[panel.seed.name]} phone={phone} onValue={(x) => setSetting(panel.seed!.name, x)} /> : null}
                  </div>
                </div>
              </section>
            ) : null}
          </div>
          <div className="bp-foot st-foot">
            <span className="st-tries">
              <span className="l">Tries</span>
              <Seg label="Tries per press" value={String(draft.tries)} options={EDIT_TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => setDraft((d) => ({ ...d, tries: Number(x) }))} />
            </span>
            <span className="sp" />
            <button type="button" className="bp-gen" onClick={() => void generate()} disabled={!model || !!sending || !picture} title={estimate !== null ? `≈ ${money(estimate)} a try, on your Atlas key` : "On your Atlas key"}>
              {Icon.spark(14)}
              {sending === "marking" ? "Marking…" : sending ? "Sending…" : "Generate"}
              {total !== null ? <span className="pr">{money(total)}</span> : null}
              <span className="k">⌘↵</span>
            </button>
          </div>
        </aside>
        <main className="bp-main">
          <div className="bp-out ed-out" ref={outRef}>
            <div className="hd">
              <Seg
                label="Draw or see the result"
                value={view}
                options={[
                  { value: "draw", label: "Draw" },
                  { value: "result", label: list.length ? `Result${shown ? ` · try ${shownNo}` : ""}` : "Result" },
                ]}
                onPick={(x) => setView(x as "draw" | "result")}
              />
              <span className="st">
                {view === "draw"
                  ? picture
                    ? "Draw what should change"
                    : "No picture yet"
                  : shown
                    ? `${editModelOf(shown.model)?.label ?? modelName}${shown.template ? ` · ${shown.template.name}` : ""} · ${shownErr ? "failed" : v?.status === "done" ? ago(shown.at, now) : `generating · ${clock(Math.max(0, now - shown.at) / 1000)}`}`
                    : "No tries yet"}
              </span>
              <span className="sp" />
              {view === "result" && shownUrl ? (
                <a className="bp-hbtn" href={shownUrl} target="_blank" rel="noreferrer">
                  {Icon.open(12)} <span className="lb">Original file</span>
                </a>
              ) : null}
            </div>
            {view === "draw" ? (
              <MarkCanvas url={picture?.url ?? null} marks={draft.marks} onMarks={setMarks} onPickPicture={pickLayer} onDropPictures={dropPictures} adding={adding > 0} empty={pickFirst} />
            ) : !shown ? (
              <div className="ed-stage">
                <div className="bp-emptyout">
                  <span className="ic">{Icon.image(26)}</span>
                  <b>Nothing edited yet</b>
                  <span>Draw on the picture, write what should change, then Generate. Each try shows here over its original.</span>
                </div>
              </div>
            ) : shownUrl ? (
              <Compare key={shown.id} before={shown.original} after={shownUrl} />
            ) : (
              <div className="ed-stage">
                <div className={`bp-media wait ed-wait${shownErr ? " bad" : ""}`}>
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
              </div>
            )}
            {view === "result" && shownUrl ? (
              <div className="ft st-next">
                <span className="m">Next</span>
                <button type="button" className="bp-hbtn" onClick={editAgain}>
                  {Icon.undo(12)} Edit this result
                </button>
                <button type="button" className="bp-hbtn" onClick={asRef}>
                  {refs.some((r) => r.url === shownUrl) ? (
                    <>
                      {Icon.check(12)} In the pictures
                    </>
                  ) : (
                    <>
                      {Icon.plus(12)} Use as a picture
                    </>
                  )}
                </button>
              </div>
            ) : null}
          </div>
          {list.length ? (
            <div className="bp-runs">
              <div className="hd">
                <b>Your edits</b>
                <span className="m">{list.length}</span>
                <span className="sp" />
                <Link className="lnk" href="/history">
                  All in History
                </Link>
              </div>
              <div className="bp-strip">
                {list.map((t, i) => {
                  const tv = tries.byId[t.id];
                  const err = errs[t.id] ?? (tv?.status === "failed" ? tv.error : null);
                  const state = err ? "failed" : tv?.status === "done" && tv.url ? "done" : "working";
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`bp-try ${state}${view === "result" && shown && t.id === shown.id ? " on" : ""}`}
                      {...(state === "done" ? dragPic({ url: tv!.url!, kind: "image", label: `Try ${list.length - i}`, from: `Edit · ${modelName}` }) : {})}
                      onClick={() => (setSel(t.id), setView("result"), showStage())}
                      title={`Try ${list.length - i}${t.template ? ` · ${t.template.name}` : ""}`}
                    >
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
      {sheet ? (
        <PickSheet
          start={sheet === "picture" ? "results" : sheet === "layer" ? "library" : "characters"}
          reel={null}
          characters={characters}
          characterId={null}
          agencyName={null}
          takesVideo={false}
          has={(url) => (sheet === "picture" ? picture?.url === url : sheet === "layer" ? false : refs.some((r) => r.url === url))}
          onToggle={sheet === "picture" ? setPicture : sheet === "layer" ? putPicked : toggleRef}
          onAdd={sheet === "picture" ? setPicture : sheet === "layer" ? putPicked : toggleRef}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}
