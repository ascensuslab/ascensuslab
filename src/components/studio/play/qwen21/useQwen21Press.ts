"use client";

// Qwen 2.1 presses in the Studio (Q21, 2026-12-14):
//   - Generate: one run per photo in the bar (the same place as Character swap / Krea 2), her pictures for Qwen 2.1 by id.
//   - Again: one take of a try once more, reusing its written prompt (or the finished prompt).

import { useMemo } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { swapPlaces, type SwapReuse } from "@/lib/studio/characterSwap";
import {
  QWEN21_ENGINE,
  qwen21Blocked,
  qwen21Body,
  qwen21MissingKey,
  qwen21PicsOf,
  qwen21PressUsd,
  qwen21SettingsValue,
  readQwen21Settings,
  type Qwen21Pic,
  type Qwen21Settings,
} from "@/lib/studio/qwen21Engine";
import { readStudioStamp, type StudioDraft, type StudioPic } from "@/lib/studio/play";
import type { RunView } from "@/lib/workflows/types";
import { toast } from "@/components/ui/feedback";
import { openProviderKeyDialog, useKeyMeta } from "@/components/shell/KeyMeta";
import type { NewTry } from "../useStudioRuns";
import { startSwap } from "../swap/useSwapViews";

const ROUTE = "/api/studio/qwen21";

export function useQwen21Press({
  draft,
  character,
  setDraft,
  add,
  drop,
  select,
}: {
  draft: StudioDraft | null;
  character: CharacterWithAssets | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  add: (t: NewTry) => void;
  drop: (id: string) => void;
  select: (key: string) => void;
}) {
  const rawSettings = draft?.settings[QWEN21_ENGINE];
  const settings = useMemo(() => readQwen21Settings(rawSettings), [rawSettings]);
  const setSettings = (f: (s: Qwen21Settings) => Qwen21Settings) =>
    setDraft((d) => ({ ...d, settings: { ...d.settings, [QWEN21_ENGINE]: qwen21SettingsValue(f(readQwen21Settings(d.settings[QWEN21_ENGINE]))) } }));

  const pics = draft?.pictures;
  const places = useMemo(() => (pics ? swapPlaces({ pictures: pics }) : []), [pics]);
  const herPics = useMemo(() => qwen21PicsOf(character), [character]);
  const tries = draft?.tries ?? 1;
  const { states: keyStates } = useKeyMeta();
  const blocked = qwen21Blocked(places[0] ?? null, character, keyStates);

  const send = async (body: ReturnType<typeof qwen21Body>, takes: number): Promise<boolean> => {
    // ST-5: the key test before anything is added or sent (an Again press skips `blocked`)
    const noKey = qwen21MissingKey(keyStates);
    if (noKey) {
      openProviderKeyDialog(noKey.provider);
      toast({ kind: "err", title: "Not sent", detail: noKey.words });
      return false;
    }
    add({ id: body.id, model: QWEN21_ENGINE, template: null, original: null, takes });
    select(`${body.id}#1`);
    const no = await startSwap(body as unknown as Record<string, unknown>, ROUTE);
    if (!no) return true;
    if (!no.made) drop(body.id);
    toast({ kind: "err", title: "Not sent", detail: no.why });
    return no.made;
  };

  const generate = async () => {
    if (!draft || !character) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    const bodies = places.map((place) => qwen21Body({ id: crypto.randomUUID(), place, characterId: character.id, pics: herPics, tries, settings }));
    for (const body of bodies) if (!(await send(body, tries))) break;
  };

  const again = async (view: RunView, take: number, no: number, reuse: SwapReuse) => {
    const st = readStudioStamp(view.studio);
    const i = view.inputs;
    const placeUrl = typeof i.place === "string" ? i.place : null;
    const pic: StudioPic | null = placeUrl ? (st?.pictures[0] ?? { url: placeUrl, kind: "image", label: "", from: "" }) : null;
    const cid = typeof i.characterId === "string" ? i.characterId : (st?.characterId ?? null);
    if (!pic || !cid) return toast({ kind: "err", title: "Not sent", detail: "That try does not hold what was sent." });
    // the try's own pictures (by id), else hers today
    const sent = i.refAssets && typeof i.refAssets === "object" && !Array.isArray(i.refAssets) ? (i.refAssets as Record<string, unknown>) : null;
    const sentPics: Qwen21Pic[] = sent
      ? (["face", "body", "expressions"] as const).flatMap((role) => (typeof sent[role] === "string" ? [{ role, asset: { id: sent[role] as string, url: "" } }] : []))
      : [];
    await send(
      qwen21Body({
        id: crypto.randomUUID(),
        place: pic,
        characterId: cid,
        pics: sentPics.length ? sentPics : herPics,
        tries: 1,
        settings: { ...readQwen21Settings(st?.settings), stop: false },
        reuse: { paragraph: reuse.paragraph, prompt: reuse.prompt },
        from: { runId: view.id, take, no },
      }),
      1,
    );
  };

  return {
    settings,
    setSettings,
    places,
    herPics,
    price: Math.max(1, places.length) * qwen21PressUsd(tries, settings.steps),
    tries: places.length * Math.max(1, tries),
    blocked,
    generate,
    again,
  };
}
