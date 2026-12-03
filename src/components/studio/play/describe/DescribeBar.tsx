"use client";

// Describe & generate's bar (DG1, 2026-12-03), in Character swap's look (composer/PicsPanel SlotsPanel; the foot's rows):
//   The original(s)     Character swap's place (BK1): a drop or + ADDS; several = one run each, marked Bulk
//   Her references      every picture of hers; a tap puts it in or takes it out (the owner: "these references, we should
//                       have freedom on which to pick"); the picked ones come first, ringed and numbered — Seedream's
//                       Image 1, 2 … in that order; "Her defaults" puts the a192 set back (face front, Bodies sheet,
//                       Expressions or Faces sheet)
//   The foot            Instructions = the template Neon is told (the helper templates; Templates edits them), Settings
//                       folded (Quality, Shape), Stop before generating, Tries, Generate with the press's price

import { useState } from "react";
import { Icon, Seg } from "@/components/blueprints/bits";
import { TRIES, type StudioPic } from "@/lib/studio/play";
import { SWAP_BULK_MAX, countOf, generateWords, usd } from "@/lib/studio/characterSwap";
import { DESCRIBE_MAX_REFS } from "@/lib/describeGenerate/definition";
import { DESCRIBE_TEMPLATE_DEFAULT } from "@/lib/studio/describeEngine";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import { placeSlots } from "../swap/SwapPics";
import { SizeSettings } from "../swap/SwapBar";
import { TickBox } from "../swapVideo/SwapVideoBar";
import { NeonTemplateMenu } from "../tools/TemplateMenu";
import TemplatesDialog from "../tools/TemplatesDialog";
import type { HelperApi } from "../tools/useHelper";
import type { useDescribePress } from "./useDescribePress";

export type DescribeApi = ReturnType<typeof useDescribePress>;

export function DescribeBlock({ d, herName, hasHer, ready, incoming, onAdd, onOpen, onRemove, onFrame, onPickHer }: {
  d: DescribeApi;
  herName: string | null;
  hasHer: boolean;
  /** a drag the place takes is on */
  ready: boolean;
  /** originals on their way into the place */
  incoming: number;
  onAdd: () => void;
  onOpen: (url: string) => void;
  onRemove: (url: string) => void;
  onFrame: (pic: StudioPic) => (() => void) | null;
  onPickHer: () => void;
}) {
  const items = d.places;
  const bulk = items.length > 1;
  const pickedAt = new Map(d.refs.map((r, i) => [r.url, i + 1] as const));
  const full = d.refs.length >= DESCRIBE_MAX_REFS;
  // the picked first (in their order: Image 1, 2 …), then the rest of hers
  const order = [...d.refs.map((r) => d.choices.find((c) => c.url === r.url) ?? r), ...d.choices.filter((c) => !pickedAt.has(c.url))];
  const hers: PicSlot[] = !hasHer
    ? [{ key: "ref:pick", pic: null, tag: "", onClick: onPickHer, clickLabel: "Pick her", empty: "Pick her", onRemove: null, onBack: null }]
    : !order.length
      ? [{ key: "ref:none", pic: null, tag: "", onClick: null, clickLabel: "She has no pictures yet (Characters)", empty: "No pictures yet", onRemove: null, onBack: null }]
      : order.map((r): PicSlot => {
          const n = pickedAt.get(r.url);
          return {
            key: `ref:${r.url}`,
            pic: { url: r.url, kind: "image", label: r.label, from: "" },
            tag: n ? `${n} · ${r.label}` : "",
            onClick: n || !full ? () => d.toggle(r.url) : null,
            clickLabel: n ? `${r.label}: Image ${n} for Seedream — tap to leave it out` : full ? `At most ${DESCRIBE_MAX_REFS} references` : `${r.label} — tap to send it`,
            empty: "",
            onRemove: n ? () => d.toggle(r.url) : null,
            onBack: null,
            on: !!n,
          };
        });
  if (hasHer && d.custom) hers.push({ key: "ref:defaults", pic: null, tag: "", onClick: d.reset, clickLabel: "Her default references back: face front, Bodies sheet, Expressions", empty: "Her defaults", onRemove: null, onBack: null });
  const groups: SlotGroup[] = [
    {
      key: "originals",
      title: bulk ? countOf(items.length, "original") : "The original to describe",
      bulk,
      note: bulk ? "one run each" : "Neon describes it; Seedream never sees it",
      slots: placeSlots({ video: false, items, incoming, seconds: () => null, max: SWAP_BULK_MAX, what: "original", onAdd, onOpen, onRemove, onFrame }),
    },
    {
      key: "her",
      title: herName ? `${herName}'s references` : "Her references",
      note: hasHer ? `${d.refs.length} picked · sent in this order${bulk ? " to every run" : ""}` : null,
      slots: hers,
    },
  ];
  return <SlotsPanel label={`The originals to describe (${countOf(items.length, "original")}), and her references`} groups={groups} ready={ready} />;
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
      <div className="cs-match dg-tpl">
        <span className="l">Instructions</span>
        <NeonTemplateMenu pickOnly value={s.template.name} onPick={(t) => d.setSettings((x) => ({ ...x, template: t ? { id: t.id, name: t.name } : DESCRIBE_TEMPLATE_DEFAULT }))} />
        {helper ? (
          <button type="button" className="bp-hbtn" onClick={() => setEditing(true)} title="See, edit or add the instructions Neon is told">
            Templates
          </button>
        ) : null}
        <span className="h">What Gemini 4 Neon is told when it describes the original</span>
      </div>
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
