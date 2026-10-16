"use client";

// "Do manually" — the one-model page's hand-off state (slice M1, 2026-10-16; the brief §2). ModelPage.tsx calls
// useManual(model, values, setValues) and gets what it draws: the head block's props, the slot pickers, the Outfit row,
// Prepare and its line, the run's character.
//   - /playground/<model>?clip=<reel id>&character=<id>: our copy of the reel (POST /api/playground/clip — the per-user
//     copy is made first when the store has none; "Preparing the clip…" meanwhile) and her pictures (the characters list)
//     → the form: the clip in the video slot, her pictures per role (manualView.defaultPicks — wanJobBuild's rule) in the
//     workflow's order, her default outfit; once per model id (a version switch fills that version's form too; Back to
//     the address does not overwrite edits). The params stay in the address (a reload fills the form again).
//   - the state lives in a module store for the session (the form's values already do — ModelPage's memo), so a version
//     switch keeps the pickers, the note and the prepared run.
//   - Prepare: POST /api/playground/prepare (≤ 120 s; 202 = still preparing → GET ?run= every 3 s, at most 3 min more) →
//     the prompt, the settings and the references written over the form (manualView.preparedValues); the line; the notes.
//   - The prepared workflow run stays PAUSED until the model's own Run: then it is cancelled (DELETE
//     /api/workflows/runs/<id> — cancel_run's route; nothing of it was ever paid); a page left without a Run leaves it
//     paused (History shows it; Continue there would run the workflow's own video — the user's choice).

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { fetchCharacters, characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { uploadFile } from "@/lib/uploadClient";
import { openLibrary } from "@/components/library";
import { toast } from "@/components/ui/feedback";
import type { CatalogModel } from "@/lib/models/types";
import type { FormValues } from "@/components/models/modelsView";
import type { MediaGroup } from "@/components/playground/modelPageView";
import type { SlotActions } from "@/components/playground/SlotPicker";
import type { ManualHeadProps, OutfitRowItem, PrepState } from "@/components/playground/ManualParts";
import { pickOf, requestPick, usePicks } from "@/components/trending/copy/useCopyData";
import type { OutfitMode } from "@/components/trending/copy/copyModel";
import {
  MANUAL_COPY, autoNeedsPickOf, autoOutfitOf, autoUrlOf, clipInForm, defaultPicks, manualInputs, manualModelFor, manualModelOf, mergeValues, outfitOf, picturesInOrder,
  prepareBodyOf, prepareMenuOf, preparedLine, preparedValues, readManualParams, slotInfoOf, withOutfit, withReplaced,
  type ManualModel, type ManualParams, type ManualRole, type PrepareAnswer, type PrepareItem, type Picks, type SlotInfo,
} from "@/components/playground/manualView";

type ReelClip = { reel_id: string; url: string; seconds: number; handle: string; poster: string | null };
export type ManualState = {
  params: ManualParams;
  /** the model page the hand-off was opened on (its block shows there while the clip is prepared) */
  openedOn: string;
  clip: ReelClip | null;
  clipError: string | null;
  character: CharacterWithAssets | null;
  charError: string | null;
  roleByUrl: Record<string, ManualRole>;
  outfitIdByUrl: Record<string, string>;
  outfitNames: Record<string, string>;
  /** the Copy sheet's four: Auto (the default) · Pick… · Own clothes · None */
  outfitMode: OutfitMode;
  /** Pick…'s outfit, chosen in the Library */
  byHand: OutfitRowItem | null;
  note: string;
  /** the model ids whose form the hand-off filled */
  applied: Record<string, true>;
  prep: PrepState;
  /** the prepared workflow run, while it is paused */
  prepRun: string | null;
};

// ── the module store ─────────────────────────────────────────────────────────────────────────────────────────────
let store: ManualState | null = null;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const read = () => store;
function patch(f: (s: ManualState) => ManualState): void {
  if (!store) return;
  store = f(store);
  for (const s of subs) s();
}

/** the layout a model takes the hand-off in: the two models', and their other versions by family */
export function layoutFor(modelId: string | null | undefined): ManualModel | null {
  if (!modelId) return null;
  const exact = manualModelFor(modelId);
  if (exact) return exact;
  if (!/reference-to-video/.test(modelId)) return null;
  if (modelId.startsWith("alibaba/wan-")) return manualModelOf("wan");
  if (modelId.startsWith("bytedance/seedance-")) return manualModelOf("seedance");
  return null;
}
/** the field that holds the pictures (Wan's mixed refers; Seedance's reference_images) */
const imageField = (m: ManualModel) => (m.key === "wan" ? "refers" : "reference_images");
const isImageUrl = (u: string) => !/\.(mp4|mov|webm|m4v|mkv|mp3|wav|m4a|aac|ogg|flac)$/i.test(u.split(/[?#]/)[0]);
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

async function postJson<T>(url: string, body: unknown): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? { error: `HTTP ${res.status}` }) as T & { error?: string } };
}
async function getJson<T>(url: string): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { cache: "no-store" });
  return { status: res.status, body: ((await res.json().catch(() => null)) ?? { error: `HTTP ${res.status}` }) as T & { error?: string } };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const POLL_MS = 3_000;
const POLL_MAX = 60;

function begin(params: ManualParams, openedOn: string): void {
  store = {
    params, openedOn, clip: null, clipError: null, character: null, charError: null, roleByUrl: {}, outfitIdByUrl: {}, outfitNames: {},
    outfitMode: "auto", byHand: null, note: "", applied: {}, prep: { state: "idle" }, prepRun: null,
  };
  for (const s of subs) s();
  // a newer hand-off replaces this one: its answers are dropped
  const mineOnly = (f: (s: ManualState) => ManualState) => patch((s) => (s.params === params ? f(s) : s));
  postJson<ReelClip>("/api/playground/clip", { reel_id: params.clip })
    .then((r) => {
      if (r.status === 200 && r.body.url) mineOnly((s) => ({ ...s, clip: r.body }));
      else mineOnly((s) => ({ ...s, clipError: r.body.error ?? `HTTP ${r.status}` }));
    })
    .catch((e: unknown) => mineOnly((s) => ({ ...s, clipError: e instanceof Error ? e.message : String(e) })));
  fetchCharacters()
    .then((cs) => {
      const c = cs.find((x) => x.id === params.character) ?? null;
      patch((s) => (s.params === params ? { ...s, character: c, charError: c ? null : MANUAL_COPY.charGone } : s));
    })
    .catch((e: unknown) => patch((s) => (s.params === params ? { ...s, charError: e instanceof Error ? e.message : String(e) } : s)));
}

export type ManualApi = {
  active: boolean;
  head: ManualHeadProps | null;
  slotOf: ((g: MediaGroup, it: MediaGroup["items"][number]) => SlotInfo | null) | undefined;
  slotActions: ((g: MediaGroup, it: MediaGroup["items"][number]) => SlotActions) | undefined;
  prepareItems: PrepareItem[];
  prepare: (it: PrepareItem) => void;
  prep: PrepState;
  busy: boolean;
  characterId: string | null;
  /** the model's Run was sent: the paused preparation goes */
  onRunStarted: () => void;
};

export function useManual(model: CatalogModel | null, values: FormValues, setValues: (m: CatalogModel, next: (cur: FormValues) => FormValues) => void, phone: boolean): Omit<ManualApi, "head"> & { head: Omit<ManualHeadProps, "phone" | "line"> | null } {
  const s = useSyncExternalStore(subscribe, read, () => null);
  const modelId = model?.id ?? null;

  // the address's hand-off (once per new one)
  useEffect(() => {
    if (!modelId) return;
    const p = readManualParams(window.location.search);
    if (!p) return;
    if (store && store.params.clip === p.clip && store.params.character === p.character) return;
    begin(p, modelId);
  }, [modelId]);

  const lay = layoutFor(modelId);
  const active = !!s && !!model && !!lay && (!!s.applied[model.id] || s.openedOn === model.id);

  // the form filled once her pictures and the clip are in
  useEffect(() => {
    if (!model || !lay || !s || !s.clip || !s.character || s.applied[model.id]) return;
    if (s.openedOn !== model.id && !Object.keys(s.applied).length) return;
    const c = s.character;
    const picks: Picks = defaultPicks(c, model.id);
    const outfit = outfitOf(c, { mode: "default" });
    const pics = picturesInOrder(lay, picks, outfit?.url ?? null);
    const roleByUrl: Record<string, ManualRole> = { ...s.roleByUrl };
    for (const p of pics) roleByUrl[p.url] = p.role;
    const inputs = manualInputs(lay, { clip: s.clip.url, images: pics.map((p) => p.url) });
    queueMicrotask(() => {
      setValues(model, (cur) => mergeValues(model.fields, cur, inputs));
      patch((x) => ({
        ...x,
        roleByUrl,
        outfitIdByUrl: outfit ? { ...x.outfitIdByUrl, [outfit.url]: outfit.id } : x.outfitIdByUrl,
        outfitNames: outfit && c.default_outfit ? { ...x.outfitNames, [outfit.url]: displayNameOf(c.default_outfit) } : x.outfitNames,
        applied: { ...x.applied, [model.id]: true },
      }));
    });
  }, [model, lay, s, setValues]);

  // ── the slots ──
  const imgs = lay ? listOf(values[imageField(lay)]).filter(isImageUrl) : [];
  const outfitUrl = s ? (imgs.find((u) => s.roleByUrl[u] === "outfit") ?? null) : null;
  const replace = useCallback(
    (field: string, many: boolean, index: number, oldUrl: string, url: string, outfitId?: string, outfitName?: string) => {
      if (!model) return;
      setValues(model, (cur) => ({ ...cur, [field]: withReplaced(many, cur[field], index, url) }));
      patch((x) => {
        const role = x.roleByUrl[oldUrl];
        const roleByUrl = { ...x.roleByUrl };
        if (role) {
          delete roleByUrl[oldUrl];
          roleByUrl[url] = role;
        }
        return {
          ...x,
          roleByUrl,
          ...(role === "outfit" ? { outfitIdByUrl: { ...x.outfitIdByUrl, ...(outfitId ? { [url]: outfitId } : {}) }, outfitNames: { ...x.outfitNames, ...(outfitName ? { [url]: outfitName } : {}) } } : {}),
        };
      });
    },
    [model, setValues],
  );
  const slotOf = useMemo(() => {
    if (!active || !s) return undefined;
    const ctx = { character: s.character, roleByUrl: s.roleByUrl, outfitNames: s.outfitNames, clip: s.clip ? { url: s.clip.url, handle: s.clip.handle } : null };
    return (_g: MediaGroup, it: MediaGroup["items"][number]) => slotInfoOf(ctx, it);
  }, [active, s]);
  const slotActions = useMemo(() => {
    if (!active || !s) return undefined;
    return (g: MediaGroup, it: MediaGroup["items"][number]): SlotActions => ({
      onPick: (url) => replace(g.field.name, g.many, it.index, it.url, url),
      onLibrary: () => {
        const role = s.roleByUrl[it.url];
        openLibrary({
          for: `${s.character?.name ?? ""} · ${role ? MANUAL_COPY.roleShort[role] : MANUAL_COPY.roleShort.file}`.replace(/^ · /, ""),
          folder: role === "outfit" ? "outfits" : (s.character?.name.toLowerCase() ?? undefined),
          current: it.url,
          none: false,
          onPick: (item) => item && replace(g.field.name, g.many, it.index, it.url, item.url, item.kind === "outfit" ? item.id : undefined, displayNameOf(item)),
        });
      },
      onUpload: (file) => {
        uploadFile(file)
          .then((url) => replace(g.field.name, g.many, it.index, it.url, url))
          .catch((e: unknown) => toast({ title: "Not added", detail: `${file.name}: ${e instanceof Error ? e.message : String(e)}` }));
      },
    });
  }, [active, s, replace]);

  // ── the outfit row: Auto · Pick… · Own clothes · None (the Copy sheet's control) ──
  // the outfit picture in / out of the form (reads the live list and roles — a Library pick lands after this render)
  type OutfitPic = { id: string; url: string; name: string } | null;
  const applyOutfit = useCallback(
    (o: OutfitPic, mode?: OutfitMode, byHand?: OutfitPic) => {
      if (!model || !lay) return;
      const field = imageField(lay);
      setValues(model, (cur) => {
        const roles = store?.roleByUrl ?? {};
        const old = listOf(cur[field]).find((u) => roles[u] === "outfit") ?? null;
        if (old === (o?.url ?? null)) return cur;
        return { ...cur, [field]: withOutfit(cur[field], old, o?.url ?? null, roles) };
      });
      patch((x) => {
        const roleByUrl = Object.fromEntries(Object.entries(x.roleByUrl).filter(([, r]) => r !== "outfit")) as Record<string, ManualRole>;
        if (o) roleByUrl[o.url] = "outfit";
        return {
          ...x,
          roleByUrl,
          ...(mode ? { outfitMode: mode } : {}),
          ...(byHand !== undefined ? { byHand } : {}),
          outfitIdByUrl: o ? { ...x.outfitIdByUrl, [o.url]: o.id } : x.outfitIdByUrl,
          outfitNames: o ? { ...x.outfitNames, [o.url]: o.name } : x.outfitNames,
        };
      });
    },
    [model, lay, setValues],
  );
  usePicks(); // a pick landing re-renders (its store is the Copy sheet's: one pick per reel + character)
  const reelId = s?.params.clip ?? null;
  const charId = s?.character?.id ?? null;
  const dOut = s?.character?.default_outfit ?? null;
  const defaultOutfit = useMemo<OutfitPic>(() => (dOut ? { id: dOut.id, url: dOut.url, name: displayNameOf(dOut) } : null), [dOut]);
  const pick = reelId && charId ? pickOf(reelId, charId) : null;
  const auto = autoOutfitOf(defaultOutfit, pick);
  // Auto with no default of hers: ask for the pick once (the route answers a pick it already made at once, free)
  const autoNeedsPick = active && s?.outfitMode === "auto" && !!reelId && !!charId && autoNeedsPickOf(auto);
  useEffect(() => {
    if (autoNeedsPick && reelId && charId) requestPick(reelId, charId);
  }, [autoNeedsPick, reelId, charId]);
  // Auto's value into the form: her default, the landed pick, or nothing (a failed pick falls back to None)
  const autoUrl = s?.outfitMode === "auto" ? autoUrlOf(auto) : undefined;
  useEffect(() => {
    if (!active || autoUrl === undefined || autoUrl === outfitUrl) return;
    const o: OutfitPic = defaultOutfit ?? (pick?.kind === "picked" ? { id: pick.outfit.id, url: pick.outfit.url, name: pick.outfit.name } : null);
    queueMicrotask(() => applyOutfit(autoUrl ? o : null));
  }, [active, autoUrl, outfitUrl, pick, defaultOutfit, applyOutfit]);
  const openOutfits = useCallback(() => {
    openLibrary({
      for: store?.character?.name ?? MANUAL_COPY.outfit,
      folder: "outfits",
      current: store?.byHand?.id ?? null,
      onPick: (item) =>
        item
          ? applyOutfit({ id: item.id, url: item.url, name: displayNameOf(item) }, "pick", { id: item.id, url: item.url, name: displayNameOf(item) })
          : applyOutfit(null, "own"), // None in the Library = she keeps her own clothes (the Copy sheet's rule)
    });
  }, [applyOutfit]);
  const onOutfitMode = useCallback(
    (m: OutfitMode) => {
      if (m === "pick") {
        const h = store?.byHand ?? null;
        if (h) applyOutfit(h, "pick");
        else {
          patch((x) => ({ ...x, outfitMode: "pick" }));
          applyOutfit(null, "pick");
          openOutfits();
        }
        return;
      }
      if (m === "auto") return patch((x) => ({ ...x, outfitMode: "auto" }));
      applyOutfit(null, m);
    },
    [applyOutfit, openOutfits],
  );
  const tryAgain = useCallback(() => {
    if (reelId && charId) requestPick(reelId, charId, true);
  }, [reelId, charId]);

  // ── Prepare ──
  const prepare = useCallback(
    (it: PrepareItem) => {
      const m = manualModelOf(it.key);
      if (!model || !s || !m || !it.enabled || !s.character) return;
      if (s.prep.state === "running") return;
      const clip = clipInForm(m, values) ?? s.clip?.url ?? null;
      if (!clip) return toast({ title: MANUAL_COPY.prepareFailed(MANUAL_COPY.needClip) });
      const list = listOf(values[imageField(m)]);
      const picks: Picks = {};
      for (const u of list) {
        const r = s.roleByUrl[u];
        if ((r === "face" || r === "body" || r === "expressions") && !picks[r]) picks[r] = { url: u, assetId: null, name: null, forUse: "any", star: false, rule: "picked" };
      }
      const ou = list.find((u) => s.roleByUrl[u] === "outfit") ?? null;
      const outfitId = ou ? (s.outfitIdByUrl[ou] ?? ou) : null;
      const voice = m.key === "seedance" ? (listOf(values.reference_audios)[0] ?? null) : null;
      const body = prepareBodyOf(m, { clip, characterId: s.character.id, picks, outfitId, voice, note: s.note });
      // a preparation made before goes (it never paid anything; the new one replaces it)
      const old = s.prepRun;
      if (old) void fetch(`/api/workflows/runs/${old}`, { method: "DELETE" }).catch(() => {});
      patch((x) => ({ ...x, prep: { state: "running", label: MANUAL_COPY.preparing(m.label) }, prepRun: null }));
      const apply = (a: PrepareAnswer) => {
        setValues(model, (cur) => preparedValues(model.fields, cur, a));
        patch((x) => ({ ...x, prep: { state: "done", line: preparedLine(m, a.prepared), runId: a.run_id, notes: a.notes }, prepRun: a.run_id }));
      };
      const fail = (error: string, runId?: string | null) => patch((x) => ({ ...x, prep: { state: "failed", error, runId: runId ?? null } }));
      void (async () => {
        try {
          let r = await postJson<PrepareAnswer & { pending?: boolean; run_id?: string }>("/api/playground/prepare", body);
          for (let n = 0; r.status === 202 && r.body.run_id && n < POLL_MAX; n++) {
            await sleep(POLL_MS);
            r = await getJson(`/api/playground/prepare?run=${encodeURIComponent(r.body.run_id)}&clip=${encodeURIComponent(clip)}`);
          }
          if (r.status === 200 && r.body.inputs) apply(r.body);
          else fail(r.body.error ?? (r.status === 202 ? MANUAL_COPY.preparing(m.label) : `HTTP ${r.status}`), r.body.run_id ?? null);
        } catch (e) {
          fail(e instanceof Error ? e.message : String(e));
        }
      })();
    },
    [model, s, values, setValues],
  );

  const onRunStarted = useCallback(() => {
    const id = store?.prepRun;
    if (!id) return;
    void fetch(`/api/workflows/runs/${id}`, { method: "DELETE" }).catch(() => {});
    patch((x) => ({ ...x, prepRun: null, prep: x.prep.state === "done" ? { ...x.prep, cancelled: true } : x.prep }));
  }, []);

  const head =
    active && s
      ? {
          character: s.character ? { name: s.character.name, avatar: characterAvatar(s.character) } : null,
          clip: s.clip ? { handle: s.clip.handle, seconds: s.clip.seconds } : null,
          error: s.clipError ? MANUAL_COPY.clipFailed(s.clipError) : s.charError,
          outfit: s.character
            ? {
                mode: s.outfitMode,
                auto,
                byHand: s.byHand,
                onMode: onOutfitMode,
                onTryAgain: tryAgain,
                onLibrary: openOutfits,
                phone,
              }
            : null,
          note: s.note,
          onNote: (note: string) => patch((x) => ({ ...x, note })),
        }
      : null;

  return {
    active,
    head,
    slotOf,
    slotActions,
    prepareItems: active ? prepareMenuOf(model?.id) : [],
    prepare,
    prep: active && s ? s.prep : { state: "idle" },
    busy: !!s && s.prep.state === "running",
    characterId: active && s?.character ? s.character.id : null,
    onRunStarted,
  };
}

