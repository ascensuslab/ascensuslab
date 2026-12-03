"use client";

// Describe & generate's bar (DG1, 2026-12-03), in Character swap's look (composer/PicsPanel SlotsPanel; the foot's rows):
//   The originals       Character swap's place (BK1): a drop or + ADDS; several = one run each, marked Bulk
//   References          DG2 (the owner: "there should be like 2 drop fields one for images we wanna describe and generate
//                       with bulk and then one for model references, we dont need the model references to be present"):
//                       a plain drop field like a model's, empty until he fills it — a drag let go over it, or + on a
//                       Library picture or one of Her photos; numbered in order = Seedream's Image 1, 2 …; × takes one out
//   The foot            Instructions = the template Neon is told (the helper templates; Templates edits them), Settings
//                       folded (Quality, Shape), Stop before generating, Tries, Generate with the press's price

import { PICTURE_READER_NAME } from "@/lib/llm-models";
import { useState } from "react";
import { Icon, Seg } from "@/components/blueprints/bits";
import { TRIES, type StudioPic } from "@/lib/studio/play";
import { SWAP_BULK_MAX, countOf, generateWords, usd } from "@/lib/studio/characterSwap";
import { DESCRIBE_MAX_REFS } from "@/lib/describeGenerate/definition";
import { pickTemplate } from "@/lib/studio/describeEngine";
import { SWAP_PLACE } from "@/lib/studio/source";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import { placeSlots } from "../swap/SwapPics";
import { SizeSettings } from "../swap/SwapBar";
import { TickBox } from "../swapVideo/SwapVideoBar";
import { NeonTemplateMenu } from "../tools/TemplateMenu";
import TemplatesDialog from "../tools/TemplatesDialog";
import type { HelperApi } from "../tools/useHelper";
import type { useDescribePress } from "./useDescribePress";

export type DescribeApi = ReturnType<typeof useDescribePress>;

/** DG2: the references field's bar place (aimed: a drag let go over the field lands there) */
export const DESCRIBE_REFS_PLACE = "describe-refs";
/** DG4: the clothing slots' bar place; each slot is the spot "describe-clothing#<the picture's url>" */
export const DESCRIBE_CLOTHING_PLACE = "describe-clothing";
export const clothingSpot = (of: string) => `${DESCRIBE_CLOTHING_PLACE}#${of}`;
export const clothingOfSpot = (at: string | null | undefined): string | null => (at?.startsWith(`${DESCRIBE_CLOTHING_PLACE}#`) ? at.slice(DESCRIBE_CLOTHING_PLACE.length + 1) : null);

export function DescribeBlock({ d, ready, refsOver, clothingOver, incoming, onAdd, onAddRefs, onAddClothing, onOpen, onRemove, onFrame }: {
  d: DescribeApi;
  /** a drag the originals' place takes is on */
  ready: boolean;
  /** a drag is over the references field */
  refsOver: boolean;
  /** DG4: the picture whose clothing slot a drag is over */
  clothingOver: string | null;
  /** DG4: a click on an empty clothing slot: the Library on the right, the next + lands in it */
  onAddClothing: () => void;
  /** originals on their way into the place */
  incoming: number;
  onAdd: () => void;
  /** a click on the empty references tile: Her photos on the right */
  onAddRefs: () => void;
  onOpen: (url: string) => void;
  onRemove: (url: string) => void;
  onFrame: (pic: StudioPic) => (() => void) | null;
}) {
  const items = d.places;
  const bulk = items.length > 1;
  const full = d.refs.length >= DESCRIBE_MAX_REFS;
  const refs: PicSlot[] = [
    ...d.refs.map((r, i): PicSlot => ({
      key: `ref:${r.url}`,
      pic: { url: r.url, kind: "image", label: r.label, from: "" },
      // DG5 (the owner: "remove the little tags … slide 1 … face front, body sheet … useless"): no tags; the order is the Seedream order
      tag: "",
      onClick: () => onOpen(r.url),
      clickLabel: `${r.label}: Image ${i + 1} for Seedream — see it bigger`,
      empty: "",
      onRemove: () => d.removeRef(r.url),
      onBack: null,
    })),
    {
      key: "ref:more",
      pic: null,
      tag: "",
      onClick: onAddRefs,
      clickLabel: full ? `At most ${DESCRIBE_MAX_REFS} references` : "The Library and Her photos on the right: drag one here, or press + on it",
      empty: full ? "The most at once" : "Drop references here, or add",
      count: `${d.refs.length} of ${DESCRIBE_MAX_REFS}`,
      onRemove: null,
      onBack: null,
      add: true,
      place: DESCRIBE_REFS_PLACE,
      over: refsOver,
    },
  ];
  // DG4: under each picture its clothing slot (optional: empty = the picture's own outfit, as before)
  const originals = placeSlots({ video: false, items, incoming, seconds: () => null, max: SWAP_BULK_MAX, what: "original", onAdd, onOpen, onRemove, onFrame }).map((slot) => {
    const of = slot.pic && slot.key === `place:${slot.pic.url}` ? slot.pic.url : null;
    if (!of) return slot;
    // DG5: no "Slide 1/4" / "Original" tag (a frame's Frame tag stays: it is the button that picks another frame)
    const bare = slot.onTag ? slot : { ...slot, tag: "" };
    const c = d.clothing[of];
    const picking = d.clothingFor === of;
    const under: PicSlot = c
      ? { key: `cloth:${of}`, pic: { url: c.url, kind: "image", label: c.label, from: "" }, tag: "", onClick: () => onOpen(c.url), clickLabel: `${c.label}: she wears it in this picture — see it bigger`, empty: "", onRemove: () => d.removeClothing(of), onBack: null, place: clothingSpot(of), over: clothingOver === of }
      : {
          key: `cloth:${of}`,
          pic: null,
          tag: "",
          onClick: () => (picking ? d.setClothingFor(null) : (d.setClothingFor(of), onAddClothing())),
          clickLabel: picking ? "Press + on a picture on the right (Library, Saved …) — or click here to stop" : "The outfit she wears in this picture (optional): drop one here, or click, then + on the right",
          empty: picking ? "Pick on the right" : "Clothing",
          count: picking ? "click to stop" : "optional",
          onRemove: null,
          onBack: null,
          add: !picking,
          on: picking,
          place: clothingSpot(of),
          over: clothingOver === of,
        };
    return { ...bare, under };
  });
  const groups: SlotGroup[] = [
    {
      key: "originals",
      title: bulk ? `To describe · ${countOf(items.length, "picture")}` : "To describe",
      bulk,
      note: bulk ? "one run each · clothing optional per picture" : "DeepSeek describes it · Seedream never sees it · clothing optional",
      place: SWAP_PLACE,
      slots: originals,
    },
    {
      key: "refs",
      title: "References",
      note: d.refs.length ? `sent to Seedream in this order${bulk ? " for every picture" : ""}` : "from the Library or Her photos",
      place: DESCRIBE_REFS_PLACE,
      slots: refs,
    },
  ];
  return <SlotsPanel label={`The pictures to describe (${countOf(items.length, "picture")}), and the references`} groups={groups} ready={ready} />;
}

export function DescribeFoot({ d, tries, onTries, helper, herName, onGenerate }: {
  d: DescribeApi;
  tries: number;
  onTries: (n: number) => void;
  /** the Templates dialog (the helper templates: Neon's instructions) */
  helper: HelperApi | null;
  herName: string | null;
  onGenerate: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const s = d.settings;
  return (
    <div className="bp-foot st-foot st-s3 cs-foot dg-foot" aria-label="Instructions, settings, tries and Generate">
      <div className="cs-match dg-tpl" title={`What ${PICTURE_READER_NAME} is told when it describes the original`}>
        <span className="l">Instructions</span>
        <NeonTemplateMenu pickOnly value={s.template.name} onPick={(t) => d.setSettings((x) => pickTemplate(x, t ? { id: t.id, name: t.name } : null))} />
        {helper ? (
          <button type="button" className="bp-hbtn" onClick={() => setEditing(true)} title="See, edit or add the instructions DeepSeek is told">
            Templates
          </button>
        ) : null}
      </div>
      {/* DG5: its own row (beside the template it pushed Templates past the bar's edge) */}
      <TickBox on={s.neonRefs} onChange={(v) => d.setSettings((x) => ({ ...x, neonRefs: v }))} label="DeepSeek sees the references" />
      <SizeSettings value={s} qualities={d.qualities} onChange={(v) => d.setSettings((x) => ({ ...x, ...v }))} />
      <TickBox on={s.stop} onChange={(v) => d.setSettings((x) => ({ ...x, stop: v }))} label="Stop before generating" />
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">Tries</span>
          <Seg label="Tries per press" value={String(tries)} options={TRIES.map((n) => ({ value: String(n), label: String(n) }))} onPick={(x) => onTries(Number(x))} />
        </span>
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!d.blocked || !!d.sending} title={d.blocked ?? `≈ ${usd(d.price)} on your Atlas and OpenRouter keys for ${countOf(d.tries, "try", "tries")}${s.stop ? " — each stops before Seedream for a look" : ""}`}>
          {Icon.spark(14)}
          {generateWords(d.sending, d.tries)}
          <span className="pr">≈ {usd(d.price)}</span>
          <span className="k">⌘↵</span>
        </button>
      </div>
      {editing && helper ? <TemplatesDialog h={helper} onClose={() => setEditing(false)} lookName={herName ?? "Her"} /> : null}
    </div>
  );
}
