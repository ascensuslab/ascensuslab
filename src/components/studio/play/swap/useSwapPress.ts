"use client";

// Character swap's presses (CSW1): Generate (one run, its tries as one swap step per try) and Swap again (a new try of
// one take that reuses what the try it came from already paid for). Seedream's own size options (its schema, read once)
// give the size the settings ask for; the price is the press's (≈, since Neon is in it). CSW6: her look (the character's
// settings.look) goes with the press; none = Aria's, which the try then says.

import { useEffect, useMemo, useState } from "react";
import { readModelInfo } from "@/lib/models/readInfo";
import { SWAP_MODEL } from "@/lib/characterSwap/definition";
import {
  CHARACTER_SWAP, herThree, readSwapSettings, swapBlocked, swapBody, swapPlace, swapPressUsd, swapQualitiesOf, swapSize,
  type HerThree, type SwapQuality, type SwapReuse,
} from "@/lib/studio/characterSwap";
import type { StudioDraft, StudioPic } from "@/lib/studio/play";
import { readStudioStamp } from "@/lib/studio/play";
import type { CharacterWithAssets } from "@/lib/characters";
import { readStoredLook } from "@/lib/characterSwap/look";
import { runMatch } from "@/lib/studio/characterSwap";
import type { RunView } from "@/lib/workflows/types";
import { toast } from "@/components/ui/feedback";
import type { StudioTry } from "../useStudioRuns";
import { startSwap } from "./useSwapViews";

type Opt = { value: string | number; label: string };

export function useSwapPress({ on, draft, character, herSwap, placeSize, add, drop, select }: {
  on: boolean;
  draft: StudioDraft | null;
  character: CharacterWithAssets | null;
  /** CSW2: her pictures replaced for this bar only (picked in Her photos), over the character's own */
  herSwap?: Partial<HerThree>;
  /** the picture's size (undefined = still reading, null = none) */
  placeSize: { w: number; h: number } | null | undefined;
  add: (t: StudioTry) => void;
  /** a refused press's try goes again (no run was made) */
  drop: (id: string) => void;
  select: (key: string) => void;
}) {
  const [options, setOptions] = useState<Opt[] | null>(null);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (!on || options) return;
    let live = true;
    readModelInfo(SWAP_MODEL)
      .then((a) => live && setOptions((a?.model?.fields.find((f) => f.name === "size")?.options ?? []) as Opt[]))
      .catch(() => live && setOptions([]));
    return () => {
      live = false;
    };
  }, [on, options]);

  const settings = readSwapSettings(draft?.settings[CHARACTER_SWAP]);
  const qualities: SwapQuality[] = useMemo(() => (options?.length ? swapQualitiesOf(options) : ["1K", "2K", "4K"]), [options]);
  const place = draft ? swapPlace(draft) : null;
  const her = useMemo(() => ({ ...herThree(character), ...herSwap }), [character, herSwap]);
  const size = options ? swapSize(options, settings, placeSize ?? null) : null;
  const tries = draft?.tries ?? 1;
  const blocked =
    swapBlocked(place, draft?.characterId ?? null, her, character?.name ?? null) ??
    (options === null || (settings.shape === "picture" && placeSize === undefined) ? "Reading the sizes…" : !size ? `Seedream has no ${settings.quality} size in that shape` : null);

  const send = async (body: ReturnType<typeof swapBody>, takes: number) => {
    add({ id: body.id, at: Date.now(), model: CHARACTER_SWAP, template: null, original: null, takes });
    select(`${body.id}#1`);
    const no = await startSwap(body as unknown as Record<string, unknown>);
    if (!no) return;
    if (!no.made) drop(body.id);
    toast({ kind: "err", title: "Not sent", detail: no.why });
  };

  const generate = async () => {
    if (!draft || sending) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    setSending(true);
    try {
      const look = readStoredLook(character?.settings?.look);
      await send(swapBody({ id: crypto.randomUUID(), place: place!, characterId: draft.characterId!, her, size: size!, tries, settings, look }), tries);
    } finally {
      setSending(false);
    }
  };

  /** a new try from a try's run, one take, with what it reuses */
  const swapAgain = async (view: RunView, take: number, no: number, reuse: SwapReuse) => {
    const st = readStudioStamp(view.studio);
    const i = view.inputs;
    const placeUrl = typeof i.place === "string" ? i.place : null;
    const pic: StudioPic | null = placeUrl ? (st?.pictures[0] ?? { url: placeUrl, kind: "image", label: "", from: "" }) : null;
    const body = (Array.isArray(i.bodyRefs) ? i.bodyRefs : []) as string[];
    const cid = typeof i.characterId === "string" ? i.characterId : (st?.characterId ?? null);
    if (!pic || !cid || typeof i.size !== "string" || typeof i.face !== "string") return toast({ kind: "err", title: "Not sent", detail: "That try does not hold what was sent." });
    await send(
      swapBody({
        id: crypto.randomUUID(),
        place: pic,
        characterId: cid,
        her: { face: i.face, bust: body[0] ?? null, body: body[1] ?? null },
        size: i.size,
        tries: 1,
        // the run's own match (a run of version 1 had none: Pose)
        settings: { ...readSwapSettings(st?.settings), match: runMatch(i) },
        look: readStoredLook(i.look),
        reuse,
        from: { runId: view.id, take, no },
      }),
      1,
    );
  };

  return { settings, qualities, place, her, size, price: swapPressUsd(tries, settings.match), blocked, sending, generate, swapAgain };
}
