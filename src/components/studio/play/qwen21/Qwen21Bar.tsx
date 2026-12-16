"use client";

// Qwen 2.1 in the Image Studio's bar (Q21, 2026-12-14).
//   Qwen21Block: the photos to put her into (the Character swap place, several at once) and her pictures that go with
//                them — her face, body and expressions for Qwen 2.1, a click opens one big (they change on her page).
//                Q21o (2026-12-15): under each photo its outfit slot, Pose control's (PC2) — optional: empty = she keeps
//                the photo's clothes.
//   Qwen21Foot:  Settings (Steps), Stop before generating, Tries, Generate with its price.

import type { CharacterWithAssets } from "@/lib/characters";
import { Icon, Seg } from "@/components/blueprints/bits";
import { QWEN21_STEP_CHOICES } from "@/lib/qwen21/constants";
import { SWAP_BULK_MAX, countOf, generateWords, usd } from "@/lib/studio/characterSwap";
import { TRIES, type StudioPic } from "@/lib/studio/play";
import { QWEN21_ROLE_NAMES, QWEN21_WRITER_NAME, type Qwen21Steps } from "@/lib/studio/qwen21Engine";
import { SWAP_PLACE } from "@/lib/studio/source";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import { outfitSlot, placeSlots, type SwapOutfitSlots } from "../swap/SwapPics";
import { TickBox } from "../swapVideo/SwapVideoBar";
import { useFold } from "../useFold";
import type { useQwen21Press } from "./useQwen21Press";
import PriceTip from "../composer/PriceTip";

export type Qwen21Api = ReturnType<typeof useQwen21Press>;

export function Qwen21Block({
  q,
  character,
  ready,
  incoming,
  onAdd,
  onOpen,
  onRemove,
  onFrame,
  outfit,
}: {
  q: Qwen21Api;
  character: CharacterWithAssets | null;
  ready: boolean;
  incoming: number;
  onAdd: () => void;
  onOpen: (url: string) => void;
  onRemove: (url: string) => void;
  onFrame: (pic: StudioPic) => (() => void) | null;
  /** Q21o: the outfit slot under each photo (none = no slots: no character yet) */
  outfit: SwapOutfitSlots | null;
}) {
  const items = q.places;
  const bulk = items.length > 1;
  const slots = placeSlots({ video: false, items, incoming, seconds: () => null, max: SWAP_BULK_MAX, what: "photo", onAdd, onOpen, onRemove, onFrame }).map((slot) =>
    outfit && slot.pic && slot.key === `place:${slot.pic.url}` ? { ...slot, under: outfitSlot(outfit, slot.pic.url) } : slot,
  );
  const hers: PicSlot[] = q.herPics.map((p) => ({
    key: `her:${p.role}`,
    pic: { url: p.asset.url, kind: "image", label: QWEN21_ROLE_NAMES[p.role], from: character?.name ?? "" },
    tag: "",
    onClick: () => onOpen(p.asset.url),
    clickLabel: `${QWEN21_ROLE_NAMES[p.role]} — see it bigger`,
    empty: "",
    onRemove: null,
    onBack: null,
  }));
  const groups: SlotGroup[] = [
    { key: "photos", title: bulk ? `Photos · ${countOf(items.length, "photo")}` : "Photo", bulk, place: SWAP_PLACE, slots },
    ...(hers.length ? [{ key: "her", title: character ? `${character.name}'s pictures` : "Her pictures", slots: hers }] : []),
  ];
  return <SlotsPanel label={`Photos (${countOf(items.length, "photo")})`} groups={groups} ready={ready} />;
}

export function Qwen21Foot({ q, tries, onTries, onGenerate }: { q: Qwen21Api; tries: number; onTries: (n: number) => void; onGenerate: () => void }) {
  const s = q.settings;
  const [open, toggleOpen] = useFold("settings");
  return (
    <div className="bp-foot st-foot st-s3 cs-foot" aria-label="Qwen 2.1 settings, tries and Generate">
      <div className={`st-sets${open ? " open" : ""}`}>
        <button type="button" className="st-setsbtn" aria-expanded={open} onClick={toggleOpen}>
          <span className="l">Settings</span>
          <span className="c">{`${QWEN21_WRITER_NAME} · ${s.steps} steps`}</span>
          <span className="ch">{Icon.chevron(12)}</span>
        </button>
        {open ? (
          <div className="cs-sets">
            <div className="cs-setr">
              <span className="l">Steps</span>
              <Seg
                label="Qwen 2.1 steps"
                value={String(s.steps)}
                options={QWEN21_STEP_CHOICES.map((n) => ({ value: String(n), label: String(n) }))}
                onPick={(x) => q.setSettings((v) => ({ ...v, steps: Number(x) as Qwen21Steps }))}
              />
            </div>
          </div>
        ) : null}
      </div>
      <TickBox on={s.stop} onChange={(v) => q.setSettings((x) => ({ ...x, stop: v }))} label="Stop before generating" />
      {/* the reason in plain view, never only a grey button (DG9) */}
      {q.blocked ? <div className="dg-why" role="status">{q.blocked}</div> : null}
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">Tries</span>
          <Seg label="Tries per press" value={String(tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => onTries(Number(x))} />
        </span>
        <span className="sp" />
        {/* PB1 · the price step by step on hover */}
        <PriceTip lines={q.blocked ? null : q.priceLines} price={`≈ ${usd(q.price)}`}>
          <button
            type="button"
            className="bp-gen"
            onClick={onGenerate}
            disabled={!!q.blocked}
            title={q.blocked ?? undefined}
          >
            {Icon.spark(14)}
            {generateWords(q.tries)}
            <span className="pr">≈ {usd(q.price)}</span>
            <span className="k">⌘↵</span>
          </button>
        </PriceTip>
      </div>
    </div>
  );
}
