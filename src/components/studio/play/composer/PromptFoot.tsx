"use client";

// EP1 (2026-12-13, docs/changes/2026-12-13-engine-prompt-ep1.md — the owner: "the prompt in Custom Engine is very
// different … from what we're doing with just pure raw models … the prompt actually has the mechanic to track the
// references … look how the templates are … a separate button for the templates … the design and UI/UX should not be
// that different"): the Studio's pinned foot, ONE component for a plain model and for the engines that write a prompt
// (Motion control, Seedance creative):
//   the grab bar (SL1c, the prompt's height) · the Template button as wide as the bar (an engine may put its own button
//   beside it: Write, Reset) · the prompt with tag chips (TagPrompt: @img1 / @vid1 / @aud1 = the tiles' tags, the @ menu,
//   a red chip for a tag no tile answers) · a line under it when there is one · Settings, folded (the model's own rows
//   from its Atlas schema) · why Generate can't go · Tries (or the engine's model) and Generate with its price.
// What differs between them is only what they pass in.

import type { ReactNode, RefObject } from "react";
import { Icon } from "@/components/blueprints/bits";
import { SeedSetting, Setting } from "@/components/playground/InputsPanel";
import type { FieldValue } from "@/components/models/modelsView";
import type { Panel } from "@/components/playground/modelPageView";
import { isShapeField, type StudioTemplate, type StudioTemplateRef, type StudioValue, type TemplateKind } from "@/lib/studio/play";
import { durationParts, moreLineOf, pictureSteps, placeOf, settingsLayout } from "@/lib/studio/settingsLayout";
import type { SentPic } from "../shared";
import ShapePicker from "../ShapePicker";
import TemplatePicker, { type TagCharacter } from "../TemplatePicker";
import { useFold } from "../useFold";
import type { PromptGrow } from "../usePromptGrow";
import type { SentView } from "@/lib/studio/sentView";
import type { PriceLine } from "@/lib/studio/priceLines";
import PriceTip from "./PriceTip";
import SentPop from "./SentPop";
import TagPrompt, { type TagRef } from "./TagPrompt";
import { DurationPick, PicturesStep } from "./LayoutRows";

/** what the page hands every foot alike (the plain model's and the engines'), spread into PromptFoot's props */
export type FootShared = {
  /** the grab bar's state (one per Studio and person: the same height for a plain model and an engine): the foot's own
   *  element, whether a chosen height shows, its style, the bar's props */
  footRef: PromptGrow["ref"];
  grown: PromptGrow["grown"];
  growStyle: PromptGrow["style"];
  growHandle: PromptGrow["handle"];
  templates: {
    list: StudioTemplate[] | null;
    save: (t: { id?: string; name: string; prompt: string; characters?: string[]; engines?: string[]; kind?: TemplateKind; rewrite?: boolean }) => Promise<StudioTemplate>;
    remove: (id: string) => Promise<void>;
  };
  characters: readonly TagCharacter[];
  characterId: string | null;
  kind: TemplateKind;
  phone: boolean;
  /** the page's handle on the prompt's last keys (its press hands them over before Generate) */
  flushRef: RefObject<(() => void) | null>;
  /** the @ menu's "+ Add a picture": the right side's last source */
  onAddPicture: () => void;
  /** Generate (through the page's press: the box's last keys first) */
  onGenerate: () => void;
  /** EP2: a reference in the Inputs popup opens the Lightbox over the popup's list */
  onOpenRef: (list: readonly SentPic[], url: string) => void;
};

/** the folded Settings: a model's rows (its Atlas schema), the Seed last */
export type FootSettings = {
  panel: Panel | null;
  /** every row's value as shown */
  values: Record<string, FieldValue>;
  /** a shape row's hand-set value (undefined = its default) */
  shapes: Record<string, StudioValue | undefined>;
  /** the folded line ("480p · 9:16 · …") */
  line: string;
  /** picture 1's size for "Like picture 1" (null: none; undefined: still reading) */
  first: { w: number; h: number } | null | undefined;
  /** no "Like picture 1" (an engine: no picture of the bar is picture 1) */
  noPicture?: boolean;
  kind: "image" | "video";
  onValue: (name: string, v: FieldValue) => void;
  /** the open rows' name for screen readers */
  label?: string;
  /** CS3: the sizes Shape's Like picture 1 picks among (Character swap: Seedream's 2K tier) */
  likeFrom?: <O extends { value: string | number }>(opts: readonly O[]) => O[];
  /** PL1: Like picture 1's size picked under it (Pose control on Seedream: 2K · 1.5K · 1K) */
  likeSize?: { value: string; options: readonly string[]; onPick: (v: string) => void };
  /** PL2: the model's own sizes and names in the Shape row (Pose control on Seedream: 4K · 2K · 1.5K · 1K) */
  ownSizes?: { options: readonly { value: string | number; label: string }[]; nameOf: (value: string | number) => string };
};

/** ST6: the open Settings' rows split — Quality (a choice, not a size) on top, always in sight; the rest scroll. LY1:
 *  every model's rows in one layout (lib/studio/settingsLayout) — Quality · Shape · Resolution · Pictures · Duration ·
 *  Sound, a model's other everyday rows, then the rare ones under More settings */
function pinnedRows(rows: Panel["settings"]): { pinned: Panel["settings"]; rest: Panel["settings"]; more: Panel["settings"] } {
  const { main, more } = settingsLayout(rows);
  const pin = (r: Panel["settings"][number]) => placeOf(r.field) === "quality" && !isShapeField(r.field) && (r.control === "seg" || r.control === "menu");
  return { pinned: main.filter(pin), rest: main.filter((r) => !pin(r)), more };
}

export default function PromptFoot({ footRef, grown, growStyle, growHandle, templates, characters, characterId, kind, phone, flushRef, onAddPicture, onGenerate, onOpenRef, template, top, side, prompt, under, settings, blocked, left, gen, sent }: FootShared & {
  /** the Template button: the picked one, the family its templates are tagged for, a pick (ET2: none for an engine that
   *  writes its own prompt — Motion control, Seedance creative) */
  template?: { value: StudioTemplateRef | null; engine: string; onPick: (t: StudioTemplate | null, keepPrompt?: boolean) => void };
  /** ET2: the engine's own rows on top (Motion control's Control + Scene description) */
  top?: ReactNode;
  /** an engine's own button beside the Template button (Write, Reset) */
  side?: ReactNode;
  /** the prompt box (ET2: none for an engine that writes its own prompt; the Inputs popup still shows what is sent) */
  prompt?: { value: string; onChange: (v: string) => void; refs: readonly TagRef[]; placeholder: string; marked?: string | null; onUndo?: () => boolean; readOnly?: boolean };
  /** a line under the prompt (what it names that is missing, a note) */
  under?: ReactNode;
  settings: FootSettings;
  /** why Generate can't go (null: it can) */
  blocked?: string | null;
  /** left of Generate: the engine's model (null: nothing) */
  left: ReactNode;
  /** CS3 `label`: Generate's words when a press makes several tries ("Generate 6"; default "Generate"). PB1 `lines`: the
   *  price step by step, shown on hovering Generate (its `title` then only says why it can't go) */
  gen: { disabled: boolean; title: string; price: string | null; label?: string; lines?: readonly PriceLine[] | null };
  /** EP2: what this Generate sends the model (the Inputs popup beside it); null = not read yet */
  sent: SentView | null;
}) {
  const [open, toggle] = useFold("settings");
  // LY1: the rare rows and the Seed, folded (closed to start; kept as left, like Settings)
  const [moreOpen, toggleMore] = useFold("more-settings");
  const s = settings;
  const rows = !!s.panel && (s.panel.settings.length > 0 || !!s.panel.seed);
  const { pinned, rest, more } = pinnedRows(s.panel?.settings ?? []);
  const seed = s.panel?.seed ?? null;
  const hasMore = more.length > 0 || !!seed;
  /** one open row, drawn the layout's way */
  const rowOf = (row: Panel["settings"][number]) => {
    const name = row.field.name;
    if (isShapeField(row.field)) {
      return (
        <div key={name} className="pg-row block" data-field={name}>
          <span className="l">Shape</span>
          <ShapePicker field={row.field} value={s.shapes[name]} first={s.first} noPicture={s.noPicture} kind={s.kind} start slots likeFrom={s.likeFrom} likeSize={s.likeSize} ownSizes={s.ownSizes} onPick={(v) => s.onValue(name, v)} />
        </div>
      );
    }
    const place = placeOf(row.field);
    if (place === "pictures") {
      const steps = pictureSteps(row);
      if (steps.length > 1) return <PicturesStep key={name} row={row} value={s.values[name]} steps={steps} onValue={(v) => s.onValue(name, v)} />;
    }
    if (place === "duration") {
      const parts = durationParts(row);
      if (parts) return <DurationPick key={name} row={row} parts={parts} onValue={(v) => s.onValue(name, v)} />;
    }
    return <Setting key={name} row={row} value={s.values[name]} phone={phone} onValue={(v) => s.onValue(name, v)} />;
  };
  // ET2: no box, no height to drag (an engine's foot is as tall as its rows)
  const grows = !!prompt && grown;
  return (
    <div ref={footRef} className={`bp-foot st-foot st-s3${grows ? " grown" : ""}${prompt ? "" : " cp-nobox"}`} style={prompt ? growStyle : undefined} aria-label={prompt ? "Prompt, settings and Generate" : "Settings and Generate"}>
      {prompt && growHandle ? (
        <div className="st-s3grip" role="separator" aria-orientation="horizontal" aria-label="Resize the prompt" title="Drag to resize the prompt · double-click for the default" tabIndex={0} {...growHandle}>
          <span aria-hidden />
        </div>
      ) : null}
      {top}
      {/* CSW3 · the Template menu as wide as the bar (EP1: an engine's own button at its right end) */}
      {template && prompt ? (
        <div className={`st-sthd cp-tplrow${side ? " with-side" : ""}`}>
          <TemplatePicker
            list={templates.list}
            value={template.value}
            prompt={prompt.value}
            characters={characters}
            characterId={characterId}
            kind={kind}
            engine={template.engine}
            onPick={template.onPick}
            onSave={templates.save}
            onRemove={templates.remove}
          />
          {side ? <span className="cp-tplside">{side}</span> : null}
        </div>
      ) : null}
      {prompt ? (
        <TagPrompt
          value={prompt.value}
          onChange={prompt.onChange}
          refs={prompt.refs}
          placeholder={prompt.placeholder}
          onAddPicture={onAddPicture}
          marked={prompt.marked}
          onUndo={prompt.onUndo}
          flushRef={flushRef}
          readOnly={prompt.readOnly}
        />
      ) : null}
      {under}
      {rows ? (
        <button type="button" className="st-setsbtn" aria-expanded={open} onClick={toggle} title={open ? "Hide the settings" : "Show the settings"}>
          <span className="l">Settings</span>
          <span className="c">{s.line}</span>
          <span className="ch">{Icon.chevron(12)}</span>
        </button>
      ) : null}
      {/* ST6 · Quality first and outside the rows' scroll: it never scrolls out of sight (Adam's GPT tries went out at
          medium with the row scrolled away) */}
      {open && pinned.length ? (
        <div className="pg-settings cp-sets st-setspin">
          {pinned.map((row) => (
            <Setting key={row.field.name} row={row} value={s.values[row.field.name]} phone={phone} onValue={(v) => s.onValue(row.field.name, v)} />
          ))}
        </div>
      ) : null}
      {open && rows && s.panel && (rest.length || hasMore) ? (
        <div className="pg-settings cp-sets st-setsopen" aria-label={s.label ?? "Settings"}>
          {rest.map(rowOf)}
          {/* LY1 · the rare rows (Format, Background, Thinking, Moderation …) and the Seed, folded under one line */}
          {hasMore ? (
            <button type="button" className="ly-morebtn" aria-expanded={moreOpen} onClick={toggleMore} title={moreOpen ? "Hide the other settings" : "Show the other settings"}>
              <span className="ch" aria-hidden>
                {Icon.chevron(12)}
              </span>
              <span className="l">More settings</span>
              <span className="c">{moreLineOf(more) || (seed ? "Seed" : "")}</span>
            </button>
          ) : null}
          {hasMore && moreOpen ? (
            <>
              {more.map(rowOf)}
              {seed ? <SeedSetting field={seed} value={s.values[seed.name]} phone={phone} onValue={(v) => s.onValue(seed.name, v)} /> : null}
            </>
          ) : null}
        </div>
      ) : null}
      {blocked ? <div className="dg-why" role="status">{blocked}</div> : null}
      <div className="st-gen">
        <span className="st-tries">{left}</span>
        <span className="sp" />
        {/* EP2 · what goes to the model, on one popup (never in the way: Generate stays one press) */}
        <SentPop view={sent} price={gen.price} onOpen={onOpenRef} />
        {/* PB1 · the price step by step on hover (no native title over it while it can show) */}
        <PriceTip lines={gen.disabled || phone ? null : gen.lines} price={gen.price}>
          <button type="button" className="bp-gen" onClick={onGenerate} disabled={gen.disabled} title={gen.lines?.length && !gen.disabled && !phone ? undefined : gen.title}>
            {Icon.spark(14)}
            {gen.label ?? "Generate"}
            {gen.price !== null ? <span className="pr">{gen.price}</span> : null}
            <span className="k">⌘↵</span>
          </button>
        </PriceTip>
      </div>
    </div>
  );
}
