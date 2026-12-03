"use client";

// Describe & generate's presses (DG1, 2026-12-03): Generate = one run per original in the bar (bulk, as Character
// swap's BK1; the bar's place and its drop contract are Character swap's own — the same `swap-picture` place), each at its
// own size ("the picture's shape" is each original's), with her picked references and the picked instructions; Generate
// again = a new run of one take that reuses what the try it came from already paid for (Neon's words or the prompt).

import { useMemo, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { BUILTINS, BUILTIN_IDS, fillTemplate, lookWords } from "@/lib/studio/helper";
import { swapPlaces, swapQualitiesOf, swapSize, type SwapQuality, type SwapReuse } from "@/lib/studio/characterSwap";
import {
  DESCRIBE_ENGINE, describeBlocked, describeBody, describePressUsd, describeSettingsValue, herRefOptions, readDescribeSettings, refLabel, refsInUse, toggleRef,
  type DescribeSettings, type HerRef,
} from "@/lib/studio/describeEngine";
import { readStudioStamp, type StudioDraft, type StudioPic } from "@/lib/studio/play";
import type { RunView } from "@/lib/workflows/types";
import { toast } from "@/components/ui/feedback";
import type { StudioTry } from "../useStudioRuns";
import { startSwap } from "../swap/useSwapViews";
import { useSeedreamSizes } from "../swap/useSwapPress";
import { loadHelperTemplates } from "../tools/useHelper";

/** the instructions as sent: the template's text (the account's copy when it has one), her look in its slot */
async function instructionsOf(id: string, look: string): Promise<string> {
  const list = await loadHelperTemplates().catch(() => null);
  const t = list?.find((x) => x.id === id) ?? list?.find((x) => x.id === BUILTIN_IDS.describe) ?? BUILTINS.find((x) => x.id === BUILTIN_IDS.describe)!;
  return fillTemplate(t.text, { look, note: "" });
}

export function useDescribePress({ on, draft, setDraft, character, sizeOf, add, drop, select }: {
  on: boolean;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  character: CharacterWithAssets | null;
  sizeOf: (url: string) => { w: number; h: number } | null | undefined;
  add: (t: StudioTry) => void;
  drop: (id: string) => void;
  select: (key: string) => void;
}) {
  const options = useSeedreamSizes(on);
  const [sending, setSending] = useState<{ done: number; of: number } | null>(null);
  const settings = readDescribeSettings(draft?.settings[DESCRIBE_ENGINE]);
  const setSettings = (f: (s: DescribeSettings) => DescribeSettings) =>
    setDraft((d) => ({ ...d, settings: { ...d.settings, [DESCRIBE_ENGINE]: describeSettingsValue(f(readDescribeSettings(d.settings[DESCRIBE_ENGINE]))) } }));
  const qualities: SwapQuality[] = useMemo(() => (options?.length ? swapQualitiesOf(options) : ["1K", "2K", "4K"]), [options]);
  const pics = draft?.pictures;
  const places = useMemo(() => (pics ? swapPlaces({ pictures: pics }) : []), [pics]);

  // her references: every picture of hers (to pick from), and the ones in use, in order
  const choices = useMemo(() => herRefOptions(character), [character]);
  const picked = refsInUse(settings, character);
  const refs: HerRef[] = picked.map((url) => ({ url, label: refLabel(url, choices) }));
  /** one of hers on or off (the first change makes the bar's pick hers, from her defaults) */
  const toggle = (url: string) =>
    character && setSettings((s) => ({ ...s, refs: toggleRef(refsInUse(s, character), url), refsFor: character.id }));
  /** her defaults back */
  const reset = () => setSettings((s) => ({ ...s, refs: [], refsFor: null }));
  const custom = !!character && settings.refsFor === character.id;

  const sized = places.map((place) => ({ place, size: options ? swapSize(options, settings, sizeOf(place.url) ?? null) : null }));
  const tries = draft?.tries ?? 1;
  const reading = options === null || (settings.shape === "picture" && places.some((p) => sizeOf(p.url) === undefined));
  const unsized = sized.findIndex((x) => !x.size);
  const blocked =
    describeBlocked(places[0] ?? null, draft?.characterId ?? null, picked) ??
    (reading ? "Reading the sizes…" : unsized >= 0 ? `Seedream has no ${settings.quality} size in that shape${places.length > 1 ? ` (picture ${unsized + 1})` : ""}` : null);

  /** one run on its way: false = refused (no run was made: its try goes, and the rest of the press stops there) */
  const send = async (body: ReturnType<typeof describeBody>, takes: number): Promise<boolean> => {
    add({ id: body.id, at: Date.now(), model: DESCRIBE_ENGINE, template: null, original: null, takes });
    select(`${body.id}#1`);
    const no = await startSwap(body as unknown as Record<string, unknown>, "/api/studio/describe");
    if (!no) return true;
    if (!no.made) drop(body.id);
    toast({ kind: "err", title: "Not sent", detail: no.why });
    return no.made;
  };

  const generate = async () => {
    if (!draft || sending) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    const system = await instructionsOf(settings.template.id, lookWords(character?.settings?.look));
    const bodies = sized.map((x) =>
      describeBody({ id: crypto.randomUUID(), place: x.place, characterId: draft.characterId!, refs, system, template: settings.template, size: x.size!, tries, settings }),
    );
    setSending({ done: 0, of: bodies.length });
    try {
      for (const [i, body] of bodies.entries()) {
        if (!(await send(body, tries))) break;
        setSending({ done: i + 1, of: bodies.length });
      }
    } finally {
      setSending(null);
    }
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
    if (!pic || !cid || typeof i.size !== "string" || !urls.length) return toast({ kind: "err", title: "Not sent", detail: "That try does not hold what was sent." });
    const s = readDescribeSettings(st?.settings);
    await send(
      describeBody({
        id: crypto.randomUUID(),
        place: pic,
        characterId: cid,
        refs: urls.map((url, k) => ({ url, label: labels[k] ?? refLabel(url, choices) })),
        system: typeof i.system === "string" ? i.system : "",
        ask: typeof i.ask === "string" ? i.ask : undefined,
        template: { id: s.template.id, name: typeof i.templateName === "string" && i.templateName ? i.templateName : s.template.name },
        size: i.size,
        tries: 1,
        settings: { quality: s.quality, shape: s.shape, stop: false },
        reuse: { paragraph: reuse.paragraph, prompt: reuse.prompt, refs: reuse.refs },
        from: { runId: view.id, take, no },
      }),
      1,
    );
  };

  return {
    settings, setSettings, qualities, places, refs, choices, custom, toggle, reset,
    price: Math.max(1, places.length) * describePressUsd(tries),
    tries: places.length * Math.max(1, tries),
    blocked, sending, generate, again,
  };
}
