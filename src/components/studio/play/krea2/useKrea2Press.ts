"use client";

// Krea 2 i2i presses in the Studio (K2, 2026-12-06):
//   - Generate: one run per photo in the bar (bulk, same SWAP_PLACE as Character swap / Describe & generate),
//     each using the character's predefined Krea 2 LoRA chain + trigger (from characters.settings.krea2)
//     plus any per-run extra chained LoRAs and denoise/steps/cfg/megapixels overrides in Settings.
//   - Again: re-runs one take reusing the prompt / paragraph from an existing try.

import { useMemo } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { readKrea2Config, type Krea2Lora } from "@/lib/krea2/loras";
import { KREA2_READER_DEFAULT, KREA2_READER_USD, krea2CharacterTraits } from "@/lib/krea2/template";
import { pressLook, readStoredLook } from "@/lib/characterSwap/look";
import { swapPlaces, type SwapReuse } from "@/lib/studio/characterSwap";
import {
  KREA2_ENGINE,
  effectiveKrea2Loras,
  krea2Blocked,
  krea2Body,
  krea2MissingKey,
  krea2CharRefOf,
  krea2PressUsd,
  krea2PriceLines,
  krea2SettingsValue,
  readKrea2Settings,
  type Krea2Settings,
} from "@/lib/studio/krea2Engine";
import { readerUsdOf } from "@/lib/studio/describeEngine";
import { readerNameOf } from "@/lib/llm-models";
import { readStudioStamp, type StudioDraft, type StudioPic } from "@/lib/studio/play";
import type { RunView } from "@/lib/workflows/types";
import { toast } from "@/components/ui/feedback";
import { openProviderKeyDialog, useKeyMeta } from "@/components/shell/KeyMeta";
import type { NewTry } from "../useStudioRuns";
import { startSwap } from "../swap/useSwapViews";

export function useKrea2Press({
  on,
  draft,
  character,
  setDraft,
  add,
  drop,
  select,
}: {
  on: boolean;
  draft: StudioDraft | null;
  character: CharacterWithAssets | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  add: (t: NewTry) => void;
  drop: (id: string) => void;
  select: (key: string) => void;
}) {
  void on;
  const rawSettings = draft?.settings[KREA2_ENGINE];
  const settings = useMemo(() => readKrea2Settings(rawSettings), [rawSettings]);
  const setSettings = (f: (s: Krea2Settings) => Krea2Settings) =>
    setDraft((d) => ({
      ...d,
      settings: {
        ...d.settings,
        [KREA2_ENGINE]: krea2SettingsValue(f(readKrea2Settings(d.settings[KREA2_ENGINE]))),
      },
    }));

  const pics = draft?.pictures;
  const places = useMemo(() => (pics ? swapPlaces({ pictures: pics }) : []), [pics]);
  const charCfg = useMemo(() => readKrea2Config(character?.settings?.krea2), [character?.settings?.krea2]);
  // HD1: her description alone (or none: switched off on her page); Krea 2's old details box only seeds it (descriptionOf)
  const charLook = useMemo(() => pressLook(readStoredLook(character?.settings?.look), "krea2", charCfg?.details), [character?.settings?.look, charCfg?.details]);
  const charTraits = useMemo(() => krea2CharacterTraits(charLook, null), [charLook]);
  const charRef = useMemo(() => krea2CharRefOf(character), [character]);
  const loras = useMemo(() => effectiveKrea2Loras(charCfg, settings), [charCfg, settings]);
  // TR1 (2026-12-17, Bartolic: "remove tries … if we wanna just click generate twice, we will click generate twice"): a
  // press makes one take per run — a second picture is a second press
  const readerUsd = settings.reader ? readerUsdOf(settings.reader) : KREA2_READER_USD;
  const { states: keyStates } = useKeyMeta();
  const blocked = krea2Blocked(places[0] ?? null, character, settings, keyStates);

  const send = async (body: ReturnType<typeof krea2Body>, takes: number): Promise<boolean> => {
    // ST-5: the key test before anything is added or sent (an Again press skips `blocked`)
    const noKey = krea2MissingKey(keyStates);
    if (noKey) {
      openProviderKeyDialog(noKey.provider);
      toast({ kind: "err", title: "Not sent", detail: noKey.words });
      return false;
    }
    add({ id: body.id, model: KREA2_ENGINE, template: null, original: null, takes });
    select(`${body.id}#1`);
    const no = await startSwap(body as unknown as Record<string, unknown>, "/api/studio/krea2");
    if (!no) return true;
    if (!no.made) drop(body.id);
    toast({ kind: "err", title: "Not sent", detail: no.why });
    return no.made;
  };

  const generate = async () => {
    if (!draft || !character) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    const trigger = charCfg?.trigger ?? "";
    const bodies = places.map((place) =>
      krea2Body({
        id: crypto.randomUUID(),
        place,
        characterId: character.id,
        charRef,
        trigger,
        look: charLook,
        details: null,
        loras,
        tries: 1,
        settings,
      }),
    );
    for (const body of bodies) if (!(await send(body, 1))) break;
  };

  const again = async (view: RunView, take: number, no: number, reuse: SwapReuse) => {
    const st = readStudioStamp(view.studio);
    const i = view.inputs;
    const placeUrl = typeof i.place === "string" ? i.place : null;
    const pic: StudioPic | null = placeUrl ? (st?.pictures[0] ?? { url: placeUrl, kind: "image", label: "", from: "" }) : null;
    const cid = typeof i.characterId === "string" ? i.characterId : (st?.characterId ?? null);
    if (!pic || !cid) return toast({ kind: "err", title: "Not sent", detail: "That try does not hold what was sent." });
    const s = readKrea2Settings(st?.settings);
    const savedLoras: Krea2Lora[] = Array.isArray(i.loras)
      ? i.loras.flatMap((x) => {
          if (!x || typeof x !== "object") return [];
          const o = x as Record<string, unknown>;
          return typeof o.url === "string" && o.url
            ? [{ url: o.url, strength: typeof o.strength === "number" ? o.strength : 1 }]
            : [];
        })
      : loras;
    const refUrl = typeof i.charRef === "string" && i.charRef ? { url: i.charRef, label: "Her ref" } : charRef;
    const trigger = typeof i.trigger === "string" ? i.trigger : (charCfg?.trigger ?? "");
    await send(
      krea2Body({
        id: crypto.randomUUID(),
        place: pic,
        characterId: cid,
        charRef: refUrl,
        trigger,
        look: charLook,
        details: null,
        loras: savedLoras,
        tries: 1,
        settings: {
          ...s,
          stop: false,
          useManualPrompt: false,
          reader: typeof i.reader === "string" && i.reader !== KREA2_READER_DEFAULT ? i.reader : s.reader,
        },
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
    charCfg,
    charTraits,
    charRef,
    loras,
    price: Math.max(1, places.length) * krea2PressUsd(1, settings.steps, !settings.useManualPrompt, readerUsd),
    // PB1: the price step by step (Generate's hover)
    priceLines: krea2PriceLines({ pictures: places.length, tries: 1, steps: settings.steps, autoPrompt: !settings.useManualPrompt, readerUsd, readerName: settings.reader ? readerNameOf(settings.reader) : undefined }),
    tries: places.length,
    blocked,
    generate,
    again,
  };
}
