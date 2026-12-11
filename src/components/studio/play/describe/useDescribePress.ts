"use client";

// Describe & generate's presses (DG1, 2026-12-03): Generate = one run per original in the bar (bulk, as Character
// swap's BK1; the bar's place and its drop contract are Character swap's own — the same `swap-picture` place), each at its
// own size ("the picture's shape" is each original's), with her picked references and the engine's instructions; Generate
// again = a new run of one take that reuses what the try it came from already paid for (Neon's words or the prompt).

import { useEffect, useMemo, useState } from "react";
import { swapPlaces, swapQualitiesOf, swapSize, type SwapQuality, type SwapReuse } from "@/lib/studio/characterSwap";
import {
  DESCRIBE_ENGINE, addRefs, clothingOf, describeBlocked, describeBody, describePressUsd, describeSystemOf, describeSettingsValue, readDescribeSettings, readerUsdOf, templateSystemOf,
  type DescribeSettings,
} from "@/lib/studio/describeEngine";
import { MAKERS, makerFromModel, makerOf, makerRefused, makerSpecOf, makerUsd, ratioQualities, ratioSize, type Maker } from "@/lib/describeGenerate/generators";
import { readModelInfo } from "@/lib/models/readInfo";
import { PICTURE_READERS } from "@/lib/llm-models";
import type { LlmEntry } from "@/lib/models/types";
import { readStudioStamp, type StudioDraft, type StudioPic } from "@/lib/studio/play";
import type { RunView } from "@/lib/workflows/types";
import { toast } from "@/components/ui/feedback";
import type { NewTry } from "../useStudioRuns";
import { startSwap } from "../swap/useSwapViews";
import { useSeedreamSizes } from "../swap/useSwapPress";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import { DESCRIBE_MAX_REFS } from "@/lib/describeGenerate/definition";

/** DG7: his own templates (the Meta prompt menu lists them by name), read once a visit */
export type OwnMeta = { id: string; name: string; text: string };
let ownOnce: Promise<OwnMeta[]> | null = null;
const loadOwn = (): Promise<OwnMeta[]> => {
  ownOnce ??= fetch("/api/studio/helper-templates", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`templates: ${r.status}`))))
    .then((a: { templates?: (OwnMeta & { hidden?: true })[] }) =>
      (a.templates ?? []).filter((t) => !t.hidden && typeof t.id === "string" && typeof t.text === "string" && t.text.trim()).map((t) => ({ id: t.id, name: t.name, text: t.text })))
    .catch(() => {
      ownOnce = null;
      return [];
    });
  return ownOnce;
};
/** the next read fetches his templates again (one was just saved) */
const forgetOwn = () => {
  ownOnce = null;
};

/** DG7c: the OpenRouter models that see pictures (the Describe with menu's list), read once a visit */
let llmsOnce: Promise<LlmEntry[]> | null = null;
const loadLlms = (): Promise<LlmEntry[]> => {
  llmsOnce ??= fetch("/api/models?providers=openrouter&kind=llm&all=1", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`models: ${r.status}`))))
    .then((a: { models?: LlmEntry[] }) => (a.models ?? []).filter((m) => m.kind === "llm" && m.vision))
    .catch(() => {
      llmsOnce = null;
      return [];
    });
  return llmsOnce;
};

export function useDescribePress({ on, draft, setDraft, sizeOf, add, drop, select }: {
  on: boolean;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  sizeOf: (url: string) => { w: number; h: number } | null | undefined;
  add: (t: NewTry) => void;
  drop: (id: string) => void;
  select: (key: string) => void;
}) {
  const settings = readDescribeSettings(draft?.settings[DESCRIBE_ENGINE]);
  // DG7: the picked picture maker; a "W*H" model's sizes come from its schema, a ratio model's from its table. DG7c: a
  // model outside the table (any favourite that takes her pictures) is read from its own schema
  const pickedId = settings.maker || MAKERS[0].id;
  const tabled = MAKERS.some((m) => m.id === pickedId);
  const [read, setRead] = useState<{ id: string; maker: Maker | null } | null>(null);
  useEffect(() => {
    if (!on || tabled || read?.id === pickedId) return;
    let live = true;
    readModelInfo(pickedId)
      // the fields as the Image Studio offers them (free "W*H" sizes and Wan 2.7's 1K / 2K become lists of sizes)
      .then((a) => live && setRead({ id: pickedId, maker: a?.model ? makerFromModel({ ...a.model, fields: studioFieldsOf(pickedId, a.model.fields, "image") }) : null }))
      .catch(() => live && setRead({ id: pickedId, maker: null }));
    return () => { live = false; };
  }, [on, tabled, pickedId, read?.id]);
  const readMaker = !tabled && read?.id === pickedId ? read.maker : undefined;
  const maker: Maker = tabled ? makerOf(pickedId) : (readMaker ?? { ...makerOf(""), id: pickedId, name: pickedId.split("/").slice(1).join(" ") });
  const makerWhy = tabled ? null : readMaker === undefined ? "Reading the model…" : readMaker === null ? "That model takes no reference pictures: pick another in Generate with" : null;
  const [llms, setLlms] = useState<LlmEntry[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void loadLlms().then((l) => live && setLlms(l));
    return () => { live = false; };
  }, [on]);
  const readerId = settings.reader || PICTURE_READERS[0].id;
  const readerUsd = readerUsdOf(readerId, llms?.find((m) => m.modelId === readerId)?.pricing ?? null);
  const whOptions = useSeedreamSizes(on && maker.size === "wh", maker.id);
  const wh = maker.size === "wh";
  const options = wh ? whOptions : null;
  const [own, setOwn] = useState<OwnMeta[]>([]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void loadOwn().then((t) => live && setOwn(t));
    return () => { live = false; };
  }, [on]);
  const setSettings = (f: (s: DescribeSettings) => DescribeSettings) =>
    setDraft((d) => ({ ...d, settings: { ...d.settings, [DESCRIBE_ENGINE]: describeSettingsValue(f(readDescribeSettings(d.settings[DESCRIBE_ENGINE]))) } }));
  // cheap: worked out each render (no memo: the React compiler keeps it)
  const qualities: SwapQuality[] = maker.size === "none" ? [] : !wh ? ratioQualities(maker) : whOptions?.length ? swapQualitiesOf(whOptions) : ["1K", "2K", "4K"];
  const pics = draft?.pictures;
  const places = useMemo(() => (pics ? swapPlaces({ pictures: pics }) : []), [pics]);

  // DG2: the references field (starts empty; he fills it from the Library and Her photos), in order
  const refs = settings.refs;
  /** a picture into the references field (at the end; one already in it stays where it is) */
  const putRef = (pic: StudioPic) => setSettings((s) => ({ ...s, refs: addRefs(s.refs, [{ url: pic.url, label: pic.label || "Reference" }]) }));
  const removeRef = (url: string) => setSettings((s) => ({ ...s, refs: s.refs.filter((r) => r.url !== url) }));

  // DG4: the clothing per picture (by the picture's url), only for the pictures still in the bar; `clothingFor` = the
  // picture whose slot was clicked (the next + on the right lands there)
  const clothing = clothingOf(settings, places);
  const [clothingFor, setClothingFor] = useState<string | null>(null);
  const putClothing = (of: string, pic: StudioPic) => {
    setSettings((s) => ({ ...s, clothing: { ...clothingOf(s, places), [of]: { url: pic.url, label: pic.label || "Clothing" } } }));
    setClothingFor(null);
  };
  const removeClothing = (of: string) => setSettings((s) => { const c = { ...clothingOf(s, places) }; delete c[of]; return { ...s, clothing: c }; });

  const sized = places.map((place) => ({
    place,
    // "none": the model picks its own size (the run sends none; "auto" only fills the run's size input)
    size: maker.size === "none" ? "auto" : maker.size === "ratio" ? ratioSize(maker, settings, sizeOf(place.url) ?? null) : options ? swapSize(options, settings, sizeOf(place.url) ?? null) : null,
  }));
  const tries = draft?.tries ?? 1;
  const reading = (wh && options === null) || (settings.shape === "picture" && places.some((p) => sizeOf(p.url) === undefined));
  const unsized = sized.findIndex((x) => !x.size);
  const blocked =
    describeBlocked(places[0] ?? null, draft?.characterId ?? null, refs) ??
    makerWhy ??
    makerRefused(maker, refs.length + (places.some((p) => clothing[p.url]) ? 1 : 0)) ??
    (reading ? "Reading the sizes…" : unsized >= 0 ? `${maker.name} has no ${settings.quality} size in that shape${places.length > 1 ? ` (picture ${unsized + 1})` : ""}` : null);

  /** one run on its way: false = refused (no run was made: its try goes, and the rest of the press stops there) */
  const send = async (body: ReturnType<typeof describeBody>, takes: number): Promise<boolean> => {
    add({ id: body.id, model: DESCRIBE_ENGINE, template: null, original: null, takes });
    select(`${body.id}#1`);
    const no = await startSwap(body as unknown as Record<string, unknown>, "/api/studio/describe");
    if (!no) return true;
    if (!no.made) drop(body.id);
    toast({ kind: "err", title: "Not sent", detail: no.why });
    return no.made;
  };

  const generate = async () => {
    if (!draft) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    const { system, name } = describeSystemOf(settings, own);
    const bodies = sized.map((x) =>
      describeBody({ id: crypto.randomUUID(), place: x.place, characterId: draft.characterId!, refs, system, metaName: name, makerSpec: tabled ? undefined : makerSpecOf(maker), makerName: maker.name, size: x.size!, tries, settings, clothing: clothing[x.place.url] ?? null }),
    );
    // GN1: never a lock — each press sends in the background (its tries show at once); the next press can follow straight away
    for (const body of bodies) if (!(await send(body, tries))) break;
  };

  /** a new try from a try's run, one take, with what it reuses (the instructions and ask as the run had them) */
  const again = async (view: RunView, take: number, no: number, reuse: SwapReuse) => {
    const st = readStudioStamp(view.studio);
    const i = view.inputs;
    const placeUrl = typeof i.place === "string" ? i.place : null;
    const pic: StudioPic | null = placeUrl ? (st?.pictures[0] ?? { url: placeUrl, kind: "image", label: "", from: "" }) : null;
    const cid = typeof i.characterId === "string" ? i.characterId : (st?.characterId ?? null);
    const urls = (Array.isArray(i.refs) ? i.refs : []).filter((u): u is string => typeof u === "string");
    const labels = (Array.isArray(i.refLabels) ? i.refLabels : []).map((l) => (typeof l === "string" ? l : "Her picture"));
    const cloth = typeof i.clothing === "string" && i.clothing ? { url: i.clothing, label: labels[urls.indexOf(i.clothing)] ?? "Clothing" } : null;
    if (!pic || !cid || typeof i.size !== "string" || !urls.length) return toast({ kind: "err", title: "Not sent", detail: "That try does not hold what was sent." });
    const s = readDescribeSettings(st?.settings);
    await send(
      describeBody({
        id: crypto.randomUUID(),
        place: pic,
        characterId: cid,
        refs: urls.flatMap((url, k) => (url === cloth?.url ? [] : [{ url, label: labels[k] ?? "Her picture" }])),
        clothing: cloth,
        system: typeof i.system === "string" ? i.system : "",
        ask: typeof i.ask === "string" ? i.ask : undefined,
        size: i.size,
        tries: 1,
        settings: { quality: s.quality, shape: s.shape, stop: false, neonRefs: i.neonRefs === true, neonClothing: i.neonClothing !== false, reader: typeof i.reader === "string" ? i.reader : "", meta: s.meta, maker: typeof i.maker === "string" ? i.maker : "" },
        metaName: typeof i.templateName === "string" ? i.templateName : null,
        makerSpec: typeof i.makerSpec === "string" ? i.makerSpec : undefined,
        makerName: typeof i.makerName === "string" ? i.makerName : undefined,
        reuse: { paragraph: reuse.paragraph, prompt: reuse.prompt, refs: reuse.refs },
        from: { runId: view.id, take, no },
      }),
      1,
    );
  };

  // DG9: the meta prompt's own words (what the bar's text box shows until he edits it)
  const templateText = templateSystemOf(settings, own).system;
  // DG9: the references the picked model takes (its cap less the outfit's place), never more than the field's own cap
  const refCap = Math.max(1, Math.min(DESCRIBE_MAX_REFS, maker.max - (places.some((p) => clothing[p.url]) ? 1 : 0)));

  // DG12: the meta prompts kept out of the menu (never deleted: "not display")
  const [hidden, setHiddenList] = useState<string[]>([]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void fetch("/api/studio/describe/meta-hidden", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((a: { ids?: string[] } | null) => live && a?.ids && setHiddenList(a.ids))
      .catch(() => {});
    return () => { live = false; };
  }, [on]);
  /** keep one out of the menu (hide) or bring it back; the list is saved for the account */
  const setHidden = (id: string, hide: boolean) => {
    const next = hide ? [...hidden.filter((x) => x !== id), id] : hidden.filter((x) => x !== id);
    setHiddenList(next);
    void fetch("/api/studio/describe/meta-hidden", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: next }) })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); })
      .catch(() => toast({ kind: "err", title: "Not saved", detail: "The menu change did not save: try again." }));
  };

  /** DG14 (the owner, 12-11: "when I click on edit it should show all the templates … I should be able to edit the
   *  template, I should be able to just create a new template"): one of his templates saved — `id` = that one changed
   *  in place (its other fields, e.g. a Prompt-tool template's needs and examples, sent back as they are), none = a new
   *  one. → its id, or why not. */
  const saveTemplate = async (t: { id?: string; name: string; text: string }): Promise<{ id: string } | { error: string }> => {
    const name = t.name.trim();
    const text = t.text.trim();
    if (!name) return { error: "Give it a name first" };
    if (!text) return { error: "The template is empty" };
    let body: Record<string, unknown> = { name, text, line: "Describe & generate · meta prompt" };
    if (t.id) {
      const list = (await fetch("/api/studio/helper-templates", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { templates?: Record<string, unknown>[] } | null;
      const row = list?.templates?.find((x) => x.id === t.id);
      if (!row) return { error: "That template is gone: save it as a new one" };
      body = { id: t.id, name, text, line: row.line, writes: row.writes, needs: row.needs, examples: row.examples };
    }
    const r = await fetch("/api/studio/helper-templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const a = (await r?.json().catch(() => null)) as { template?: { id?: string; name?: string }; error?: string } | null;
    const id = a?.template?.id;
    if (!r?.ok || !id) return { error: a?.error ?? "Not saved: try again" };
    forgetOwn();
    setOwn((o) => [...o.filter((x) => x.id !== id), { id, name: a.template?.name ?? name, text }]);
    return { id };
  };

  return {
    templateText, refCap, saveTemplate, hidden, setHidden,
    settings, setSettings, own, maker, llms, readerUsd, qualities, places, refs, putRef, removeRef, clothing, clothingFor, setClothingFor, putClothing, removeClothing,
    price: Math.max(1, places.length) * describePressUsd(tries, readerUsd, makerUsd(maker, settings.quality)),
    tries: places.length * Math.max(1, tries),
    blocked, generate, again,
  };
}
