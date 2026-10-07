"use client";

// The Run sheet (2026-10-07, slice U2 — replaces Fable's placeholder; the designer's handoff
// design/handoff-workflows-2026-10-07/CHANGES.md "Run sheet (new) — run/RunSheet.tsx", the look Feed.dc.html states "Run
// sheet" · "Run sheet · blocked" · "Run sheet · 12 clips" · "Save as preset", phone 2b). Daniel, 2026-10-07: "Bulk just
// becomes running that specific workflow multiple times with different inputs" — the ONE manual runner: every surface
// opens it through the store (`useRunSheet().open({ workflow, presetId?, values?, items?, source? })`) and this renders it.
//   · the workflow: GET /api/workflows/<ref> (the definition; the client cache), a preset's values (GET …/presets), the
//     request's values over both; `model:<id>` = a model as a one-step workflow → RunModelSheet (the Models routes);
//   · the form: the definition's inputs IN DECLARED ORDER, each drawn by its type / widget (runSheetView.componentOf —
//     the spec's list: the clip drop card, the people, the Background / Outfit slots, Misc, the notes, the LLM switch
//     (titled by its own label — "Analyze the clip with Gemini · Gemini 3.8 Flash", S4b), a checkbox, the length,
//     segs / dropdowns / anything else through the Models form's FieldRow), "Advanced N" folding
//     the advanced ones; the uploads go to our storage first (uploadFile — a video gets its poster), a clip over the
//     input's length is cut on the server (/api/video/trim — the Studio's rule) and Trim re-cuts it from a start;
//   · a LIST: several clips dropped ("+ more clips", a multi-drop) or `items` given → Bulk's ClipGrid in the form, the
//     selection (click · ⌘ · ⇧ · ⌘A · esc) edits the selected clips' own values (their `items[i]`), the fields say
//     their scope ("every clip" · "for 3 selected clips" · "Mixed · pick to set all" · "every clip · 1 clip has its own");
//   · the run column: the cost from the route's DRY RUN (POST /api/workflows/<ref>/run { …, dryRun: true }, 400 ms
//     after the last change, only while nothing blocks), the reasons in order when blocked (they block Run only), Save
//     as preset (a preset may be partial: it goes as soon as any value is filled), Run ⌘⏎;
//   · Run: the run's id is made here, the sheet closes at once (`runSheet.started(id)`) with the toast "Run 7af6 started
//     · 12 clips · Open" — the request goes on (the route advances the run ≤ 120 s) and a refusal comes back as a toast.
// The provider is never named; a model is named by its own name (an LLM step's from the LLM catalog, loaded on demand).

// run-sheet.css is loaded by src/app/(app)/layout.tsx, as models.css is — not here: AppShell mounts this sheet and the pure
// goldens import AppShell (tsx loads no CSS)
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import FieldRow from "@/components/models/FieldRow";
import { openAtlasKeyDialog, useKeyMeta } from "@/components/rail/AccountPopover";
import { toast } from "@/components/ui/feedback";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import { readVideoMeta } from "@/components/ui/VideoStill";
import type { ClickMods } from "@/components/bulk/ClipGrid";
import type { FieldValue } from "@/components/models/modelsView";
import { fetchCharacters, type CharacterRole, type CharacterWithAssets } from "@/lib/characters";
import { uploadFile } from "@/lib/uploadClient";
import { useIsPhone } from "@/lib/useIsPhone";
import { useWardrobe } from "@/lib/useWardrobe";
import type { WardrobeItem } from "@/lib/wardrobe";
import { presetValuesFor } from "@/lib/workflows/presets";
import { getWorkflow, listPresets, runWorkflow, savePreset, WorkflowsApiError, type PresetCard, type WorkflowAnswer } from "@/lib/workflows/client";
import type { InputSpec, WorkflowDefinition } from "@/lib/workflows/types";
import { runSheet, useRunSheet, type RunSheetRequest } from "@/components/run/useRunSheet";
import RunFrame, { PhoneBar, RunColumn } from "@/components/run/RunFrame";
import RunClipList, { type ItemLooks, type Staged } from "@/components/run/RunClipList";
import RunModelSheet from "@/components/run/RunModelSheet";
import { PresetDialog, PresetMenu } from "@/components/run/RunPresetDialog";
import {
  AdvancedButton,
  CharacterField,
  CheckField,
  LengthField,
  LlmSwitchCard,
  MediaField,
  MiscField,
  NotesField,
  PeopleField,
  PlanField,
  TrimPop,
  WardrobeField,
  outfitOf,
  readPeople,
  readProps,
  type MediaMeta,
  type PersonValue,
} from "@/components/run/RunFields";
import {
  LIST_MAX,
  MIXED,
  RS_WORDS,
  blockedReasons,
  cleanLabel,
  componentOf,
  costView,
  engineValues,
  fieldSpecOf,
  fmtClock,
  formRows,
  formValuesOf,
  isAdvanced,
  isEmptyValue,
  isFieldRow,
  lengthWord,
  listSummary,
  needsKey,
  noteCorner,
  phoneCostLine,
  phoneFold,
  presetDraft,
  presetSavable,
  presetSaveWords,
  runLabel,
  scopeLine,
  scopedValue,
  startedToast,
  stepChips,
  switchCard,
  isGatedLlmStep,
  tooLongWord,
  TRIM_MAX_SECONDS,
  type LlmNameOf,
  type RunComponent,
} from "@/components/run/runSheetView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRY_RUN_WAIT_MS = 400;
/** the trim route's longest cut (src/lib/trimServer.ts VIDEO_TRIM_MAX_SECONDS) — a longer cap is refused, not cut */
const TRIM_MAX = TRIM_MAX_SECONDS;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** the LLM catalog (≈ 200 KB of names and prices) — loaded on demand, once: the LLM steps' model names */
type LlmMod = typeof import("@/lib/workflows/llmCatalog");
let llmModP: Promise<LlmMod> | null = null;
function useLlmName(): LlmNameOf | undefined {
  const [mod, setMod] = useState<LlmMod | null>(null);
  useEffect(() => {
    let on = true;
    (llmModP ??= import("@/lib/workflows/llmCatalog")).then((m) => on && setMod(m)).catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return useMemo(() => (mod ? (id: string | null) => mod.getLlmModel(id ?? mod.DEFAULT_LLM)?.name ?? null : undefined), [mod]);
}

/** one id per opened request (a new open = a fresh sheet) */
const openIds = new WeakMap<object, number>();
let nextOpen = 1;
const openKey = (r: object) => {
  let k = openIds.get(r);
  if (!k) openIds.set(r, (k = nextOpen++));
  return k;
};

export function RunSheet() {
  const s = useRunSheet();
  if (!s.isOpen || !s.request) return null;
  return <OpenSheet key={openKey(s.request)} request={s.request} />;
}
export default RunSheet;

function OpenSheet({ request }: { request: RunSheetRequest }) {
  const phone = useIsPhone();
  const router = useRouter();
  const close = useCallback(() => runSheet.close(), []);
  const go = useCallback((href: string) => router.push(href), [router]);
  if (request.workflow.startsWith("model:")) {
    return <RunModelSheet modelId={request.workflow.slice("model:".length)} request={request} phone={phone} onClose={close} onOpenRun={go} />;
  }
  return <WorkflowLoader request={request} phone={phone} onClose={close} onOpenRun={go} />;
}

/** the workflow + the preset to start from, then the sheet (no spinner: the frame stands while it is read) */
function WorkflowLoader({ request, phone, onClose, onOpenRun }: { request: RunSheetRequest; phone: boolean; onClose: () => void; onOpenRun: (href: string) => void }) {
  const [wf, setWf] = useState<WorkflowAnswer | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [preset, setPreset] = useState<PresetCard | null | undefined>(request.presetId ? undefined : null);
  useEffect(() => {
    let on = true;
    getWorkflow(request.workflow)
      .then((a) => on && setWf(a))
      .catch((e: unknown) => on && setErr(errText(e)));
    if (request.presetId) {
      listPresets(request.workflow)
        .then((a) => on && setPreset(a.presets.find((p) => p.id === request.presetId) ?? null))
        .catch(() => on && setPreset(null));
    }
    return () => {
      on = false;
    };
  }, [request.workflow, request.presetId]);
  if (!wf || preset === undefined) {
    return (
      <RunFrame
        phone={phone}
        name=""
        chips={[]}
        form={err ? <div className="md-note">{err}</div> : null}
        column={<RunColumn reasons={[]} big="—" note="" app={null} runText={RS_WORDS.run} showSave={false} onReason={() => {}} onSave={() => {}} onRun={() => {}} />}
        phoneBar={<PhoneBar reasons={[]} big="—" line="" runText={RS_WORDS.run} onReason={() => {}} onRun={() => {}} />}
        onClose={onClose}
      />
    );
  }
  // a built-in is addressed as builtin:<slug> (the route's answer names it by its slug alone)
  const ref = request.workflow.startsWith("builtin:") ? request.workflow : (wf.id ?? request.workflow);
  return <WorkflowSheet wf={wf} wfRef={ref} preset0={preset} request={request} phone={phone} onClose={onClose} onOpenRun={onOpenRun} />;
}

// ── small hooks ──────────────────────────────────────────────────────────────────────────────────────────────────
function useCharacters(enabled: boolean): CharacterWithAssets[] {
  const [list, setList] = useState<CharacterWithAssets[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let on = true;
    fetchCharacters()
      .then((l) => on && setList(l))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [enabled]);
  return list;
}

/** a picture's size (the photo card's "1080×1920") */
function readImageSize(src: string, done: (w: number, h: number) => void): () => void {
  const img = new Image();
  let over = false;
  img.onload = () => !over && done(img.naturalWidth, img.naturalHeight);
  img.src = src;
  return () => {
    over = true;
  };
}

const nameOfUrl = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").pop() ?? url);
  } catch {
    return url.split("/").pop() ?? url;
  }
};

/** POST /api/video/trim — `seconds` of one of the user's own clips from `start` → the new file and its length */
async function trimClip(url: string, seconds: number, start = 0): Promise<{ url: string; seconds: number }> {
  const res = await fetch("/api/video/trim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, seconds, ...(start > 0 ? { start } : {}) }),
  });
  const b = (await res.json().catch(() => null)) as { url?: string; seconds?: number; error?: string } | null;
  if (!res.ok || typeof b?.url !== "string") throw new Error(b?.error ?? `the clip could not be trimmed (HTTP ${res.status})`);
  return { url: b.url, seconds: typeof b.seconds === "number" && b.seconds > 0 ? b.seconds : seconds };
}

let stagedSeq = 0;
const stagedId = () => `s${++stagedSeq}-${Date.now().toString(36)}`;

/** the request's `items` → the staged list (when they carry the clip input's key): the clip + the rest as its own */
function initialList(items: Obj[] | undefined, clip: InputSpec | null, inputs: readonly InputSpec[]): Staged[] | null {
  if (!items?.length || !clip) return null;
  const withClip = items.filter((it) => typeof it[clip.key] === "string");
  if (!withClip.length) return null;
  return withClip.slice(0, LIST_MAX).map((it) => {
    const rest: Obj = {};
    for (const [k, v] of Object.entries(it)) if (k !== clip.key && inputs.some((i) => i.key === k)) rest[k] = v;
    const url = it[clip.key] as string;
    return { id: stagedId(), url, preview: null, name: nameOfUrl(url), seconds: 0, width: -1, height: 0, own: formValuesOf(inputs.filter((i) => i.key in rest), rest) };
  });
}

// ── the sheet ────────────────────────────────────────────────────────────────────────────────────────────────────
function WorkflowSheet({
  wf,
  wfRef,
  preset0,
  request,
  phone,
  onClose,
  onOpenRun,
}: {
  wf: WorkflowAnswer;
  wfRef: string;
  preset0: PresetCard | null;
  request: RunSheetRequest;
  phone: boolean;
  onClose: () => void;
  onOpenRun: (href: string) => void;
}) {
  const def: WorkflowDefinition = wf.definition;
  const inputs = def.inputs;
  const comp = useMemo(() => new Map(inputs.map((i) => [i.key, componentOf(i)] as const)), [inputs]);
  const compOf = (i: InputSpec): RunComponent => comp.get(i.key) ?? "field";
  const llmName = useLlmName();
  const chips = useMemo(() => stepChips(def.steps, llmName), [def.steps, llmName]);
  const hasGatedLlm = useMemo(() => def.steps.some((s) => isGatedLlmStep(s, inputs)), [def.steps, inputs]);
  const { meta } = useKeyMeta();
  const keySaved = meta ? meta.set : null;

  const clipInput = inputs.find((i) => compOf(i) === "clip") ?? null;
  const peopleInput = inputs.find((i) => compOf(i) === "people") ?? null;
  const charInput = inputs.find((i) => compOf(i) === "character") ?? null;
  const versionsInput = inputs.find((i) => compOf(i) === "versions") ?? null;
  const usesWardrobe = (k: "outfit" | "background") => inputs.some((i) => compOf(i) === k) || (k === "outfit" && !!peopleInput);
  const characters = useCharacters(!!peopleInput || !!charInput);
  const outfits = useWardrobe("outfit", usesWardrobe("outfit")).items;
  const backgrounds = useWardrobe("background", usesWardrobe("background")).items;

  // ── the values: the defaults < the preset's < the request's ──
  const [form, setForm] = useState<Obj>(() => formValuesOf(inputs, { ...(preset0?.values ?? {}), ...(request.values ?? {}) }));
  const [preset, setPreset] = useState<{ id: string; name: string } | null>(preset0 ? { id: preset0.id, name: preset0.name } : null);
  const [list, setList] = useState<Staged[] | null>(() => (phone ? null : initialList(request.items, clipInput, inputs)));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const [advOpen, setAdvOpen] = useState(false);
  const [foldOpen, setFoldOpen] = useState(false);

  // single media: the dropped file's preview, what is going on, its facts, the untrimmed original
  const [preview, setPreview] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [metaBy, setMetaBy] = useState<Record<string, MediaMeta>>({});
  const [original, setOriginal] = useState<Record<string, string>>({});
  const [uploads, setUploads] = useState<Record<string, number>>({});
  const [trimFor, setTrimFor] = useState<string | null>(null);
  const [finder, setFinder] = useState<{ kind: "outfit" | "background"; key: string; person?: number } | null>(null);
  const [dialog, setDialog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [presets, setPresets] = useState<PresetCard[] | null>(null);

  useEffect(() => {
    let on = true;
    listPresets(wfRef)
      .then((a) => on && setPresets(a.presets))
      .catch(() => on && setPresets([]));
    return () => {
      on = false;
    };
  }, [wfRef, preset]);

  const setVal = useCallback((key: string, v: unknown) => setForm((p) => ({ ...p, [key]: v })), []);
  const listOn = !!list && !!clipInput;
  const selItems = useMemo(() => (list ? list.filter((s) => selected.has(s.id)) : []), [list, selected]);
  const perItem = (c: RunComponent) => !["people", "character", "versions", "enhance", "plan", "clip", "clips", "photo"].includes(c);

  /** a field's value as shown: the shared one, or the selected clips' (MIXED when they differ) */
  const shown = (i: InputSpec): unknown => (listOn && selItems.length && perItem(compOf(i)) ? scopedValue(form[i.key], selItems.map((s) => s.own), i.key) : form[i.key]);
  /** set a field: the selected clips' own value in a list with a selection, else the shared one */
  const put = (i: InputSpec, v: unknown) => {
    if (listOn && selItems.length && perItem(compOf(i))) {
      const ids = new Set(selItems.map((s) => s.id));
      setList((l) => (l ? l.map((s) => (ids.has(s.id) ? { ...s, own: { ...s.own, [i.key]: v } } : s)) : l));
    } else setVal(i.key, v);
  };
  const scopeOf = (i: InputSpec): string | null => {
    if (!listOn) return null;
    const own = perItem(compOf(i)) ? list!.filter((s) => i.key in s.own).length : 0;
    return scopeLine({ selected: perItem(compOf(i)) ? selItems.length : 0, own });
  };

  // ── single media ──
  const probe = (key: string, url: string, kind: "video" | "image", name: string) => {
    const done = (seconds: number, width: number, height: number) => setMetaBy((p) => ({ ...p, [key]: { name, seconds, width, height } }));
    return kind === "video" ? readVideoMeta(url, (m) => done(m.duration, m.width, m.height)) : readImageSize(url, (w, h) => done(0, w, h));
  };
  // a value given by URL (a reuse, a preset, a "Run with…"): read its facts once
  // (a probe is never stopped: it reads metadata only, and StrictMode's second pass must not lose it)
  const probed = useRef(new Set<string>());
  useEffect(() => {
    for (const i of inputs) {
      const c = compOf(i);
      if (c !== "clip" && c !== "photo") continue;
      const v = form[i.key];
      if (typeof v !== "string" || !v || probed.current.has(v)) continue;
      probed.current.add(v);
      probe(i.key, v, c === "clip" ? "video" : "image", nameOfUrl(v));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, inputs]);

  /** cut a clip over the input's length to its first seconds (the Studio's rule) — up to the trim route's 30 s */
  const autoTrim = async (i: InputSpec, url: string) => {
      const max = i.maxSeconds;
      if (!max || max > TRIM_MAX) return;
      setBusy((p) => ({ ...p, [i.key]: "trimming" }));
      try {
        const cut = await trimClip(url, max);
        setOriginal((p) => ({ ...p, [i.key]: url }));
        setVal(i.key, cut.url);
        setMetaBy((p) => ({ ...p, [i.key]: { ...(p[i.key] ?? { name: nameOfUrl(url), width: 0, height: 0 }), seconds: cut.seconds } }));
        probed.current.add(cut.url);
      } catch (e) {
        toast({ title: "Not trimmed", detail: errText(e) });
      } finally {
        setBusy((p) => {
          const n = { ...p };
          delete n[i.key];
          return n;
        });
      }
  };
  // a clip that is over its length once both its file and its length are known: cut it
  const trimmedFor = useRef(new Set<string>());
  useEffect(() => {
    for (const i of inputs) {
      if (compOf(i) !== "clip" || !i.maxSeconds) continue;
      const v = form[i.key];
      const m = metaBy[i.key];
      if (typeof v !== "string" || !v || !m || busy[i.key] || trimmedFor.current.has(v)) continue;
      if (m.seconds > i.maxSeconds + 0.05 && i.maxSeconds <= TRIM_MAX) {
        trimmedFor.current.add(v);
        queueMicrotask(() => void autoTrim(i, v));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, metaBy, busy, inputs]);

  const uploadSingle = (i: InputSpec, file: File) => {
    const kind = compOf(i) === "clip" ? "video" : "image";
    const blob = URL.createObjectURL(file);
    setPreview((p) => ({ ...p, [i.key]: blob }));
    setBusy((p) => ({ ...p, [i.key]: "uploading" }));
    setVal(i.key, null);
    probe(i.key, blob, kind, file.name);
    uploadFile(file)
      .then((url) => {
        probed.current.add(url);
        setOriginal((p) => {
          const n = { ...p };
          delete n[i.key];
          return n;
        });
        setVal(i.key, url);
      })
      .catch((e: unknown) => toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` }))
      .finally(() => {
        setBusy((p) => {
          const n = { ...p };
          delete n[i.key];
          return n;
        });
        setPreview((p) => {
          const n = { ...p };
          delete n[i.key];
          return n;
        });
        URL.revokeObjectURL(blob);
      });
  };

  // ── the list ──
  const addToList = (files: File[]) => {
    if (!clipInput) return;
    const vids = files.filter((f) => f.type.startsWith("video/"));
    if (!vids.length) return;
    setList((cur) => {
      const base: Staged[] =
        cur ??
        (typeof form[clipInput.key] === "string" && form[clipInput.key]
          ? [
              {
                id: stagedId(),
                url: form[clipInput.key] as string,
                preview: null,
                name: metaBy[clipInput.key]?.name ?? nameOfUrl(form[clipInput.key] as string),
                seconds: metaBy[clipInput.key]?.seconds ?? 0,
                width: metaBy[clipInput.key]?.width || -1,
                height: metaBy[clipInput.key]?.height ?? 0,
                own: {},
                original: original[clipInput.key] ?? null,
              },
            ]
          : []);
      const room = Math.max(0, LIST_MAX - base.length);
      const added: Staged[] = vids.slice(0, room).map((f) => ({
        id: stagedId(),
        url: null,
        preview: URL.createObjectURL(f),
        name: f.name,
        seconds: 0,
        width: -1,
        height: 0,
        own: {},
        busy: "uploading",
      }));
      added.forEach((s, k) => {
        const f = vids[k];
        uploadFile(f)
          .then((url) => setList((l) => (l ? l.map((x) => (x.id === s.id ? { ...x, url, busy: null } : x)) : l)))
          .catch((e: unknown) => setList((l) => (l ? l.map((x) => (x.id === s.id ? { ...x, busy: null, error: `upload failed · ${errText(e)}` } : x)) : l)));
      });
      return [...base, ...added];
    });
    setVal(clipInput.key, null);
  };
  // a staged clip over the length: cut it once its file is up and its length known
  useEffect(() => {
    if (!list || !clipInput?.maxSeconds || clipInput.maxSeconds > TRIM_MAX) return;
    const max = clipInput.maxSeconds;
    for (const s of list) {
      if (!s.url || s.busy || s.error || s.original || !(s.seconds > max + 0.05)) continue;
      const src = s.url;
      queueMicrotask(() => {
        setList((l) => (l ? l.map((x) => (x.id === s.id ? { ...x, busy: "trimming" } : x)) : l));
        trimClip(src, max)
          .then((cut) => setList((l) => (l ? l.map((x) => (x.id === s.id ? { ...x, url: cut.url, seconds: cut.seconds, original: src, busy: null } : x)) : l)))
          .catch((e: unknown) => setList((l) => (l ? l.map((x) => (x.id === s.id ? { ...x, busy: null, original: src, error: `not trimmed · ${errText(e)}` } : x)) : l)));
      });
    }
  }, [list, clipInput]);
  const removeItems = (ids: ReadonlySet<string>) => {
    setSelected(new Set());
    setList((l) => {
      if (!l) return l;
      const left = l.filter((s) => !ids.has(s.id));
      for (const s of l) if (ids.has(s.id) && s.preview) URL.revokeObjectURL(s.preview);
      if (left.length > 1 || !clipInput) return left;
      // one left: back to the single clip
      const one = left[0];
      if (one?.url) {
        setVal(clipInput.key, one.url);
        setMetaBy((p) => ({ ...p, [clipInput.key]: { name: one.name, seconds: one.seconds, width: Math.max(0, one.width), height: one.height } }));
        probed.current.add(one.url);
      }
      return null;
    });
  };
  const onSelect = (id: string, mods: ClickMods) => {
    if (!list) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (mods.toggle) {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      } else if (mods.range && anchor.current) {
        const a = list.findIndex((s) => s.id === anchor.current);
        const b = list.findIndex((s) => s.id === id);
        if (a >= 0 && b >= 0) for (let k = Math.min(a, b); k <= Math.max(a, b); k++) next.add(list[k].id);
      } else {
        return prev.size === 1 && prev.has(id) ? new Set() : new Set([id]);
      }
      return next;
    });
    anchor.current = id;
  };

  // ── the people / the character ──
  const sharedPeople = peopleInput ? readPeople(form[peopleInput.key]) : [];
  const charById = (id: string | undefined) => (id ? characters.find((c) => c.id === id) : undefined);
  /** a picked character's saved settings fill the run's (the Studio's applyCharacter): resolution, ratio, describe */
  const applySettings = (c: CharacterWithAssets | undefined) => {
    const st = c?.settings;
    if (!st) return;
    for (const k of ["resolution", "ratio", "describe"] as const) {
      const i = inputs.find((x) => x.key === k);
      const v = st[k];
      if (!i || v === undefined) continue;
      setVal(k, isFieldRow(compOf(i)) ? formValuesOf([i], { [k]: v })[k] : v);
    }
  };
  const setPeople = (next: PersonValue[]) => {
    if (!peopleInput) return;
    if (next[0]?.characterId && next[0].characterId !== sharedPeople[0]?.characterId) applySettings(charById(next[0].characterId));
    setVal(peopleInput.key, next);
  };
  /** the outfit a list item gives person i: its own (`__outfits`), else the shared person's */
  const itemOutfitId = (s: Staged, i: number): string | null | undefined => {
    const o = s.own.__outfits;
    if (Array.isArray(o) && o[i] !== undefined) return o[i] as string | null;
    return sharedPeople[i]?.outfitId;
  };
  const outfitItem = (id: string | null | undefined, i: number): WardrobeItem | null =>
    id === null ? null : id === undefined ? (charById(sharedPeople[i]?.characterId)?.default_outfit ?? null) : (outfits.find((o) => o.id === id) ?? null);
  const pickOutfit = (person: number, item: WardrobeItem | null) => {
    if (!peopleInput) return;
    const id = item ? item.id : null;
    if (listOn && selItems.length) {
      const ids = new Set(selItems.map((s) => s.id));
      setList((l) =>
        l
          ? l.map((s) => {
              if (!ids.has(s.id)) return s;
              const arr = Array.isArray(s.own.__outfits) ? [...(s.own.__outfits as unknown[])] : [];
              arr[person] = id;
              return { ...s, own: { ...s.own, __outfits: arr } };
            })
          : l,
      );
      return;
    }
    setPeople(sharedPeople.map((p, k) => (k === person ? { ...p, outfitId: id } : p)));
  };

  // ── the run's values ──
  const shared = useMemo(() => engineValues(inputs, form), [inputs, form]);
  const body = useMemo(() => {
    const values = { ...shared.values };
    const out: { inputs: Obj; items?: Obj[]; characterId?: string; presetId?: string } = { inputs: values };
    if (listOn && list && clipInput) {
      delete values[clipInput.key];
      out.items = list.map((s) => {
        const ownInputs = inputs.filter((i) => i.key in s.own);
        const ownVals = engineValues(ownInputs, s.own).values;
        const item: Obj = { [clipInput.key]: s.url };
        for (const i of ownInputs) item[i.key] = i.key in ownVals ? ownVals[i.key] : null;
        if (peopleInput && Array.isArray(s.own.__outfits)) {
          item[peopleInput.key] = sharedPeople.map((p, k) => {
            const o = (s.own.__outfits as unknown[])[k];
            return o !== undefined ? { ...p, outfitId: o as string | null } : p;
          });
        }
        return item;
      });
    }
    if (preset) {
      // the route lays the preset's values under these: a value cleared here must say so
      for (const i of inputs) if (!(i.key in values) && !(listOn && i.key === clipInput?.key)) values[i.key] = null;
      out.presetId = preset.id;
    }
    const cid = sharedPeople[0]?.characterId ?? (charInput && typeof form[charInput.key] === "string" ? (form[charInput.key] as string) : undefined);
    if (cid && UUID_RE.test(cid)) out.characterId = cid;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared, list, listOn, preset, form]);

  // ── why Run cannot go ──
  const uploading = Object.values(busy).length > 0 || Object.values(uploads).some((n) => n > 0) || !!list?.some((s) => s.busy);
  const clipMeta = clipInput ? metaBy[clipInput.key] : undefined;
  const tooLong =
    clipInput?.maxSeconds && !listOn && clipMeta && clipMeta.seconds > clipInput.maxSeconds + 0.05 && !busy[clipInput.key] && typeof form[clipInput.key] === "string"
      ? tooLongWord(clipInput)
      : listOn && clipInput?.maxSeconds && list!.some((s) => s.url && !s.busy && s.seconds > clipInput.maxSeconds! + 0.05)
        ? tooLongWord(clipInput)
        : null;
  const local = blockedReasons({
    inputs,
    values: shared.values,
    listKey: listOn ? clipInput?.key : null,
    items: list?.length ?? 0,
    tooLong,
    uploading,
    needsKey: needsKey(def.steps),
    keySaved,
  });
  const badLines = Object.entries(shared.bad).map(([k, why]) => `${cleanLabel(inputs.find((i) => i.key === k) ?? { key: k })}: ${why}`);
  const localAll = [...local, ...badLines];

  // ── the price: the route's dry run, 400 ms after the last change, while nothing blocks ──
  const bodyKey = JSON.stringify(body);
  const [dry, setDry] = useState<{ key: string; est: Parameters<typeof costView>[0]; route: string[] } | null>(null);
  const blockedLocally = localAll.filter((r) => r !== RS_WORDS.noKey).length > 0;
  useEffect(() => {
    if (blockedLocally) return;
    let on = true;
    const t = setTimeout(() => {
      runWorkflow(wfRef, { ...body, dryRun: true })
        .then((a) => on && setDry({ key: bodyKey, est: "estimate" in a ? (a.estimate as Parameters<typeof costView>[0]) : null, route: [] }))
        .catch((e: unknown) => {
          if (!on) return;
          const route = e instanceof WorkflowsApiError && e.errors?.length ? e.errors.map((x) => x.message) : [errText(e)];
          setDry({ key: bodyKey, est: null, route });
        });
    }, DRY_RUN_WAIT_MS);
    return () => {
      on = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyKey, blockedLocally, wfRef]);
  const live = dry && dry.key === bodyKey ? dry : null;
  const reasons = [...localAll, ...(live?.route ?? [])];
  const n = listOn ? list!.length : 0;
  const durInput = inputs.find((i) => compOf(i) === "length");
  const cost = costView(live?.est ?? null, { items: n, noun: "clips", length: durInput ? lengthWord(shared.values[durInput.key] ?? durInput.default) : null, appName: chips.appName });
  const runText = runLabel(n);

  // ── explain a reason (its button): the field it is about ──
  const fieldEl = (key: string) => document.querySelector<HTMLElement>(`.rsh-sheet [data-field="${CSS.escape(key)}"], .rsh-phone [data-field="${CSS.escape(key)}"]`);
  const explain = (why: string) => {
    if (why === RS_WORDS.noKey) return openAtlasKeyDialog();
    const missingOf = (pred: (c: RunComponent) => boolean) =>
      inputs.find((i) => i.required && pred(compOf(i)) && isEmptyValue(shared.values[i.key]) && !(listOn && i.key === clipInput?.key));
    let target: InputSpec | undefined;
    if (why.startsWith("Add the ")) target = missingOf((c) => c === "clip" || c === "photo" || c === "clips");
    else if (why === RS_WORDS.pickCharacter) target = missingOf((c) => c === "people" || c === "character");
    else if (why.startsWith("Fill in ")) target = missingOf((c) => !["clip", "photo", "clips", "people", "character"].includes(c));
    else if (why.startsWith("Trim the ")) {
      if (clipInput && !listOn) setTrimFor(clipInput.key);
      return;
    }
    if (!target) return;
    if (isAdvanced(target)) setAdvOpen(true);
    if (phone) setFoldOpen(true);
    queueMicrotask(() => {
      const el = fieldEl(target!.key);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      const btn = el?.querySelector<HTMLElement>("button.st-dash, button.rsh-mdrop, textarea, input:not([type=file]), select, button");
      if (btn?.matches("button.st-dash, button.rsh-mdrop")) btn.click();
      else btn?.focus({ preventScroll: true });
    });
  };

  // ── Run ──
  const runRef = useRef<() => void>(() => {});
  const run = () => {
    if (reasons.length) return explain(reasons[0]);
    const id = crypto.randomUUID();
    const sent = { ...body, id };
    // the sheet closes at once: the route advances the run up to 120 s before it answers; a refusal comes back as a toast
    runSheet.started(id);
    toast({ kind: "ok", title: startedToast(id, n), action: { label: RS_WORDS.open, run: () => onOpenRun(`/runs/${id}`) } });
    void runWorkflow(wfRef, sent).catch((e: unknown) => {
      if (e instanceof WorkflowsApiError && e.status === 428) openAtlasKeyDialog();
      toast({ title: `${startedToast(id, n).replace(" started", "")} — not run`, detail: errText(e) });
    });
  };
  useEffect(() => {
    runRef.current = run;
  });

  // ── Save as preset ──
  const draft = useMemo(() => presetDraft(inputs, shared.values), [inputs, shared.values]);
  const checked = useMemo(() => presetValuesFor(def, draft), [def, draft]);
  const words = presetSaveWords(inputs, checked.ok ? checked.missing : inputs.filter((i) => !(i.key in draft)).map((i) => i.key));
  const enrichedPresets = useMemo(
    () =>
      presets?.map((p) => {
        const r = presetValuesFor(def, p.values);
        return r.ok ? { ...p, savedCount: inputs.length - r.missing.length, inputCount: inputs.length } : p;
      }) ?? null,
    [presets, def, inputs],
  );
  const firstName = charById(sharedPeople[0]?.characterId)?.name ?? (charInput ? charById(form[charInput.key] as string)?.name : undefined);
  const save = async (name: string) => {
    setSaving(true);
    try {
      const out = await savePreset({ workflow: wfRef, name, values: checked.ok ? checked.values : draft, characterId: body.characterId ?? null });
      setPreset({ id: out.id, name: out.name });
      setDialog(false);
      toast({ kind: "ok", title: `Preset saved · ${out.name}`, detail: words.foot.replace(/^Shows/, "It shows") });
    } catch (e) {
      toast({ title: "Not saved", detail: errText(e) });
    } finally {
      setSaving(false);
    }
  };
  const pickPreset = (p: PresetCard | null) => {
    // the run's own media stay; everything else comes from the preset (or the defaults)
    const keep: Obj = {};
    for (const i of inputs) if (["clip", "photo", "clips"].includes(compOf(i))) keep[i.key] = form[i.key];
    const next = formValuesOf(inputs, { ...(p?.values ?? {}) });
    setForm({ ...next, ...keep });
    setPreset(p ? { id: p.id, name: p.name } : null);
  };

  // ── the keys: ⌘⏎ runs · esc clears the selection, then closes · ⌘A selects every clip ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (trimFor && e.key === "Escape") return setTrimFor(null);
      if (dialog || finder || trimFor) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        runRef.current();
        return;
      }
      if (e.key === "Escape") {
        if (typing) return t!.blur();
        if (selected.size) {
          e.preventDefault();
          setSelected(new Set());
          return;
        }
        if (document.querySelector(".rs-modal-ov, .st-wf")) return;
        onClose();
        return;
      }
      if (list && !typing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelected(new Set(list.map((s) => s.id)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, finder, trimFor, selected, list, onClose]);

  // ── one input → its component ──
  const versionsPicks = (): Partial<Record<CharacterRole, string>> => {
    if (!versionsInput) return {};
    const v = form[versionsInput.key];
    if (versionsInput.widget === "face") return typeof v === "string" && v ? { face: v } : {};
    return isObj(v) ? (v as Partial<Record<CharacterRole, string>>) : {};
  };
  const versionRoles = (): string[] => {
    if (!versionsInput || !charInput) return [];
    if (versionsInput.widget === "face") return ["face"];
    return charInput.roles ?? ["face", "body", "expressions"];
  };

  const draw = (i: InputSpec): ReactNode => {
    const c = compOf(i);
    const v = shown(i);
    const mixed = v === MIXED;
    const val = mixed ? null : v;
    const scope = scopeOf(i);
    switch (c) {
      case "clip":
        if (listOn && list && i.key === clipInput?.key) {
          const looks: Record<string, ItemLooks> = {};
          for (const s of list) {
            const own = Array.isArray(s.own.__outfits) && (s.own.__outfits as unknown[])[0] !== undefined;
            const bgInput = inputs.find((x) => compOf(x) === "background");
            const ownBg = bgInput && bgInput.key in s.own ? (s.own[bgInput.key] as string | null) : undefined;
            looks[s.id] = {
              outfit: own ? outfitItem(itemOutfitId(s, 0), 0) : null,
              background: ownBg ? (backgrounds.find((b) => b.id === ownBg) ?? null) : null,
              own: own || ownBg !== undefined,
            };
          }
          return (
            <RunClipList
              key={i.key}
              input={i}
              list={list}
              selected={selected}
              looks={looks}
              onSelect={onSelect}
              onRemove={(id) => removeItems(new Set([id]))}
              onRemoveSelected={() => removeItems(new Set(selected))}
              onMeta={(id, d, w, h) => setList((l) => (l ? l.map((s) => (s.id === id ? { ...s, seconds: d, width: w, height: h } : s)) : l))}
              onFiles={addToList}
            />
          );
        }
      // falls through: one clip
      case "photo": {
        const kind = c === "clip" ? "video" : "image";
        const url = typeof form[i.key] === "string" && form[i.key] ? (form[i.key] as string) : null;
        const m = metaBy[i.key];
        const desc = c === "clip" && i.maxSeconds ? `up to ${i.maxSeconds} s${!phone && i.key === clipInput?.key ? " · drop several to run each one" : ""}` : (i.description ?? null);
        return (
          <MediaField
            key={i.key}
            input={i}
            kind={kind}
            url={url}
            preview={preview[i.key] ?? null}
            meta={m}
            busy={busy[i.key] ?? null}
            problem={c === "clip" && tooLong && !listOn ? `${fmtClock(m?.seconds ?? 0)} — over ${i.maxSeconds} s` : null}
            desc={desc}
            phone={phone}
            onFiles={(files) => {
              if (c === "clip" && files.length > 1 && !phone && i.key === clipInput?.key) addToList(files);
              else uploadSingle(i, files[0]);
            }}
            onClear={() => {
              setVal(i.key, null);
              setMetaBy((p) => {
                const n2 = { ...p };
                delete n2[i.key];
                return n2;
              });
            }}
            onTrim={c === "clip" && i.maxSeconds && i.maxSeconds <= TRIM_MAX ? () => setTrimFor(i.key) : undefined}
            onMore={c === "clip" && i.key === clipInput?.key && !phone ? () => moreRef.current?.click() : undefined}
          />
        );
      }
      case "people": {
        const people = readPeople(form[i.key]);
        // a list with a selection: the selected clips' outfit for the shown person (person 1 — the slot follows the card)
        let outfitShown: WardrobeItem | null | undefined;
        let outfitMixed = false;
        if (listOn && selItems.length) {
          const ids = selItems.map((s) => JSON.stringify(itemOutfitId(s, 0) ?? "__default"));
          outfitMixed = ids.some((x) => x !== ids[0]);
          outfitShown = outfitMixed ? null : outfitItem(itemOutfitId(selItems[0], 0), 0);
        }
        const ownOutfits = listOn ? list!.filter((s) => Array.isArray(s.own.__outfits)).length : 0;
        return (
          <PeopleField
            key={i.key}
            input={i}
            people={people}
            characters={characters}
            outfits={outfits}
            outfitScope={listOn ? scopeLine({ selected: selItems.length, own: selItems.length ? 0 : ownOutfits }) : null}
            outfitMixed={outfitMixed}
            outfitShown={outfitShown}
            desc={listOn ? `every clip · ${RS_WORDS.peopleDesc}` : (i.maxItems ?? 3) > 1 ? RS_WORDS.peopleDesc : undefined}
            phone={phone}
            onChange={setPeople}
            onOutfit={(k, action) => (action === "open" ? setFinder({ kind: "outfit", key: i.key, person: k }) : pickOutfit(k, null))}
          />
        );
      }
      case "character":
        return (
          <CharacterField
            key={i.key}
            input={i}
            value={typeof form[i.key] === "string" ? (form[i.key] as string) : null}
            characters={characters}
            roles={versionRoles()}
            picks={versionsPicks()}
            desc={i.description}
            phone={phone}
            onChange={(id) => {
              setVal(i.key, id);
              if (versionsInput) setVal(versionsInput.key, versionsInput.widget === "face" ? null : {});
            }}
            onPick={(role, id) => {
              if (!versionsInput) return;
              if (versionsInput.widget === "face") return setVal(versionsInput.key, id);
              const cur = { ...versionsPicks() };
              if (id === null) delete cur[role];
              else cur[role] = id;
              setVal(versionsInput.key, cur);
            }}
          />
        );
      case "versions":
        return null;
      case "outfit":
      case "background": {
        const items = c === "outfit" ? outfits : backgrounds;
        const id = typeof val === "string" ? val : null;
        return (
          <WardrobeField
            key={i.key}
            input={i}
            kind={c}
            item={id ? (items.find((x) => x.id === id) ?? null) : null}
            mixed={mixed}
            scope={scope}
            noneLabel={c === "outfit" && !clipInput ? "Keep the photo’s clothes" : undefined}
            onOpen={() => setFinder({ kind: c, key: i.key })}
            onClear={() => put(i, null)}
          />
        );
      }
      case "misc":
        return <MiscField key={i.key} input={i} value={readProps(val)} scope={scope} onChange={(next) => put(i, next)} />;
      case "notes":
        return (
          <NotesField
            key={i.key}
            input={i}
            value={typeof val === "string" ? val : ""}
            corner={noteCorner(i, hasGatedLlm)}
            scope={scope}
            mixed={mixed}
            phone={phone}
            onChange={(t) => put(i, t)}
          />
        );
      case "enhance":
        // the LLM switch: titled by the input's own label, the switched step's model, the note's cost and words
        return <LlmSwitchCard key={i.key} input={i} on={form[i.key] === true} words={switchCard(i, def.steps, llmName)} phone={phone} onChange={(on) => setVal(i.key, on)} />;
      case "check":
        return (
          <div key={i.key} className="rsh-checkrow">
            <CheckField input={i} on={val === true} mixed={mixed} onChange={(on) => put(i, on)} />
            {scope && <span className="rsh-scope">{scope}</span>}
          </div>
        );
      case "length": {
        const auto = listOn ? "each" : clipMeta && clipMeta.seconds > 0 ? fmtClock(Math.min(clipMeta.seconds, i.maxSeconds ?? clipInput?.maxSeconds ?? Infinity)) : "";
        return <LengthField key={i.key} input={i} value={mixed ? undefined : (val ?? i.default)} auto={auto} scope={scope} onChange={(x) => put(i, x)} />;
      }
      case "plan":
        return <PlanField key={i.key} input={i} value={form[i.key]} phone={phone} onChange={(p) => setVal(i.key, p)} />;
      default: {
        const spec = fieldSpecOf(i);
        const f = mixed ? { ...spec, description: `${RS_WORDS.mixed} · ${RS_WORDS.pickToSetAll}` } : scope ? { ...spec, description: scope } : spec;
        const isUpload = spec.kind === "upload" || spec.kind === "uploads";
        return (
          <div key={i.key} className={`rsh-fr${phone ? " ph" : ""}`}>
            <FieldRow
              f={f}
              value={(val ?? null) as FieldValue}
              onChange={(x) => put(i, x)}
              onFiles={isUpload ? (files) => uploadInto(i, files) : undefined}
              uploading={uploads[i.key] ?? 0}
              bad={shared.bad[i.key]}
            />
          </div>
        );
      }
    }
  };

  /** files for a FieldRow upload slot (a sound, a list of pictures): to our storage, then the value */
  const uploadInto = (i: InputSpec, files: File[]) => {
    const spec = fieldSpecOf(i);
    const many = spec.kind === "uploads";
    const cur = form[i.key];
    const room = many ? Math.max(0, (spec.maxItems ?? files.length) - (Array.isArray(cur) ? cur.length : 0) - (uploads[i.key] ?? 0)) : 1;
    for (const file of files.slice(0, room)) {
      setUploads((p) => ({ ...p, [i.key]: (p[i.key] ?? 0) + 1 }));
      uploadFile(file)
        .then((url) => setForm((p) => ({ ...p, [i.key]: many ? [...(Array.isArray(p[i.key]) ? (p[i.key] as string[]) : []), url] : url })))
        .catch((e: unknown) => toast({ title: "Not added", detail: `${file.name}: ${errText(e)}` }))
        .finally(() => setUploads((p) => ({ ...p, [i.key]: Math.max(0, (p[i.key] ?? 1) - 1) })));
    }
  };
  const moreRef = useRef<HTMLInputElement>(null);

  // ── the form ──
  const advanced = inputs.filter((i) => isAdvanced(i) && compOf(i) !== "versions");
  const rows = formRows(inputs);
  const drawRow = (row: InputSpec[], k: number) =>
    row.length === 1 ? (
      <div key={`r${k}`} className="rsh-row1">
        {draw(row[0])}
      </div>
    ) : (
      <div key={`r${k}`} className="rsh-rown">
        {row.map(draw)}
      </div>
    );
  let formNode: ReactNode;
  if (phone) {
    const fold = phoneFold(inputs);
    formNode = (
      <>
        {fold.main.map((i) => (
          <div key={i.key} className="rsh-row1">
            {draw(i)}
          </div>
        ))}
        {(fold.named.length > 0 || fold.rest.length > 0) && <AdvancedButton n={fold.rest.length} names={[]} label={fold.label} open={foldOpen} onToggle={() => setFoldOpen((o) => !o)} />}
        {foldOpen &&
          [...fold.named, ...fold.rest].map((i) => (
            <div key={i.key} className="rsh-row1">
              {draw(i)}
            </div>
          ))}
        {clipInput && <span className="rsh-phline">{RS_WORDS.phoneSeveral}</span>}
      </>
    );
  } else {
    formNode = (
      <>
        {rows.map(drawRow)}
        {advanced.length > 0 && (
          <AdvancedButton n={advanced.length} names={advanced.map((i) => cleanLabel(i))} open={advOpen} onToggle={() => setAdvOpen((o) => !o)} />
        )}
        {advOpen && advanced.map((i) => drawRow([i], 1000 + inputs.indexOf(i)))}
        <input
          ref={moreRef}
          type="file"
          hidden
          accept="video/*"
          multiple
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) addToList(files);
          }}
        />
      </>
    );
  }

  // ── what sits over the sheet ──
  const trimInput = trimFor ? inputs.find((i) => i.key === trimFor) : null;
  const trimSrc = trimInput ? (original[trimInput.key] ?? (typeof form[trimInput.key] === "string" ? (form[trimInput.key] as string) : null)) : null;
  const finderSel = (() => {
    if (!finder) return null;
    if (finder.person !== undefined) return outfitOf(sharedPeople[finder.person], charById(sharedPeople[finder.person]?.characterId), outfits)?.url ?? null;
    const id = form[finder.key];
    return typeof id === "string" ? ((finder.kind === "outfit" ? outfits : backgrounds).find((x) => x.id === id)?.url ?? null) : null;
  })();
  const overlay = (
    <>
      {trimInput && trimSrc && (
        <div className="rsh-ov soft" onMouseDown={() => setTrimFor(null)}>
          <div onMouseDown={(e) => e.stopPropagation()}>
            <TrimPop
              src={trimSrc}
              seconds={trimInput.maxSeconds ?? 14}
              onClose={() => setTrimFor(null)}
              onCut={(start) => {
                const src = trimSrc;
                const key = trimInput.key;
                setTrimFor(null);
                setBusy((p) => ({ ...p, [key]: "trimming" }));
                trimClip(src, trimInput.maxSeconds ?? 14, start)
                  .then((cut) => {
                    setOriginal((p) => ({ ...p, [key]: src }));
                    trimmedFor.current.add(cut.url);
                    probed.current.add(cut.url);
                    setVal(key, cut.url);
                    setMetaBy((p) => ({ ...p, [key]: { ...(p[key] ?? { name: nameOfUrl(src), width: 0, height: 0 }), seconds: cut.seconds } }));
                  })
                  .catch((e: unknown) => toast({ title: "Not trimmed", detail: errText(e) }))
                  .finally(() =>
                    setBusy((p) => {
                      const n2 = { ...p };
                      delete n2[key];
                      return n2;
                    }),
                  );
              }}
            />
          </div>
        </div>
      )}
      {finder && (
        <WardrobeFinder
          kind={finder.kind}
          open
          selectedUrl={finderSel}
          onPick={(item) => {
            if (finder.person !== undefined) pickOutfit(finder.person, item);
            else {
              const i = inputs.find((x) => x.key === finder.key);
              if (i) put(i, item ? item.id : null);
            }
          }}
          onClose={() => setFinder(null)}
        />
      )}
      {dialog && (
        <PresetDialog
          initialName={[firstName, def.name.split(" · ")[0]].filter(Boolean).join(" · ")}
          count={words.count}
          rest={words.rest}
          foot={words.foot}
          problem={checked.ok ? null : (checked.errors[0]?.message ?? null)}
          busy={saving}
          onCancel={() => setDialog(false)}
          onSave={(name) => void save(name)}
        />
      )}
    </>
  );

  const sum = listOn ? listSummary(list!.map((s) => s.seconds)) : null;
  const phoneLine = phoneCostLine(cost, (live?.est?.paidUsd ?? 0) > 0);
  return (
    <RunFrame
      phone={phone}
      name={wf.name}
      chips={chips.chips}
      presetSlot={<PresetMenu name={preset?.name ?? null} presets={enrichedPresets} onPick={pickPreset} />}
      editorHref={`/workflows/${encodeURIComponent(wf.id ?? wfRef)}`}
      wide={listOn}
      form={formNode}
      column={
        <RunColumn
          count={sum ? sum.n : null}
          countRest={sum ? sum.rest : null}
          reasons={reasons}
          big={cost.big}
          note={cost.note}
          app={cost.app}
          runText={runText}
          showSave
          saveEnabled={presetSavable(inputs, shared.values)}
          onReason={explain}
          onSave={() => setDialog(true)}
          onRun={() => runRef.current()}
        />
      }
      phoneBar={<PhoneBar reasons={reasons} big={cost.big} line={phoneLine} runText={runText} onReason={explain} onRun={() => runRef.current()} />}
      overlay={overlay}
      onClose={onClose}
    />
  );
}
