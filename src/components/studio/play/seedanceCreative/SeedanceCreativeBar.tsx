"use client";
// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): Seedance creative's inputs in the bar, in the
// Studio's own pieces — the clip, her references and the labelled pictures in Character swap's panel (SlotsPanel: each
// picture's @Image tag as Neon and Seedance name it, a name under a product / prop / scene), the prompt in Her voice's
// block (the text box; Appeal and Physics as the Studio's Menu rows; Write = Neon), the foot as Describe & generate's
// (Settings folded = Seedance 2.5's own rows from its Atlas schema, the reason Generate is blocked, Generate with its
// price). Only the bar is the engine's: its tries are the Studio's own.

import { Icon, Menu } from "@/components/blueprints/bits";
import { RangeControl, SeedSetting, Setting } from "@/components/playground/InputsPanel";
import { tipAttrs } from "@/components/ui/HoverTips";
import { isShapeField } from "@/lib/studio/play";
import { settingsLineOf } from "@/lib/studio/settingsLine";
import { APPEAL_PRESETS, PHYSICS_PRESETS, SC_LIMITS, SC_MAX_IMAGES } from "@/lib/seedanceCreative/model";
import { APPEAL_NAMES, PHYSICS_NAMES, SC_HER_KEYS, SC_WORDS, type ScItem } from "@/lib/studio/seedanceCreative";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import ShapePicker from "../ShapePicker";
import { useFold } from "../useFold";
import { money } from "../shared";
import { ROLE_NAMES, type ScApi, type ScPickFor } from "./useSeedanceCreative";

/** the clip's bar place (a reel: Neon watches it) */
export const SC_CLIP_PLACE = "sc-clip";
/** her four, her extras and the labelled pictures: one aimed place, a spot per tile ("sc-pics#face", "sc-pics#product") */
export const SC_PICS_PLACE = "sc-pics";
export const scSpot = (k: ScPickFor) => `${SC_PICS_PLACE}#${k}`;
export const scSpotOf = (at: string | null | undefined): ScPickFor | null => (at?.startsWith(`${SC_PICS_PLACE}#`) ? (at.slice(SC_PICS_PLACE.length + 1) as ScPickFor) : null);

const SOURCE = "Trending, Saved and your tries on the right: drag one in, or press + on it";
const NAME_HINT: Readonly<Record<ScItem["role"], string>> = { extra: "What it shows", product: "Product name", prop: "What it is", scene: "The place" };
const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export function ScBlock({ c, herName, hasHer, clipReady, incoming, aim, onAdd, onHerPhotos, onLibrary, onPickHer, onOpen }: {
  c: ScApi;
  herName: string | null;
  hasHer: boolean;
  /** a drag the clip's place takes is on */
  clipReady: boolean;
  /** a clip on its way into the place */
  incoming: number;
  /** the aimed spot a drag is over ("sc-pics#face") */
  aim: string | null;
  /** a click on the empty clip: the right side's last source */
  onAdd: () => void;
  /** Her photos on the right (her four, more of her) */
  onHerPhotos: () => void;
  /** the Library on the right (an outfit, a product, a prop, a scene) */
  onLibrary: () => void;
  /** no character picked: a click on her places asks for her */
  onPickHer: () => void;
  onOpen: (url: string) => void;
}) {
  const s = c.settings;
  const set = (p: Partial<typeof s>) => c.setSettings((x) => ({ ...x, ...p }));
  const over = scSpotOf(aim);
  /** a click on an empty place (or one of her four): the next + on the right lands there; a second click stops */
  const pick = (k: ScPickFor) => {
    if (c.pickFor === k) return c.setPickFor(null);
    c.setPickFor(k);
    if (k === "outfit" || k === "product" || k === "prop" || k === "scene") onLibrary();
    else onHerPhotos();
  };
  const picking = (k: ScPickFor) => c.pickFor === k;

  // ── the clip ──
  const clip = c.clip;
  const clipSlots: PicSlot[] = clip
    ? [{
        key: `clip:${clip.url}`,
        pic: { url: clip.url, kind: "video", label: "The clip", from: "" },
        // the group says Clip: the tile keeps its length alone (whole on a phone)
        tag: "",
        seconds: clip.seconds,
        onClick: () => onOpen(clip.url),
        clickLabel: "The clip Neon watches — see it bigger",
        empty: "",
        onRemove: () => c.setClip(null),
        onBack: null,
      }]
    : incoming
      ? [{ key: "clip:incoming", pic: null, tag: "", onClick: null, clickLabel: "Bringing the clip over", empty: "Bringing it over…", onRemove: null, onBack: null, busy: true }]
      : [{ key: "clip:more", pic: null, tag: "", onClick: onAdd, clickLabel: SOURCE, empty: "Drop the clip", count: `at most ${c.clipMax} s`, onRemove: null, onBack: null, add: true, drop: true }];

  // ── her references: ONE plain list (HFD3, the owner 12-13: "it should just be references … whats added by default is
  //    recommended"): her suggested ones, the ones added, one plain place that adds — no place says what is expected ──
  const hers = SC_HER_KEYS.flatMap((k): PicSlot[] => {
    const url = c.her[k];
    if (!url) return [];
    return [{
      key: `her:${k}`,
      pic: { url, kind: "image", label: c.tagOf(url) || "Her", from: "" },
      tag: c.tagOf(url),
      onClick: () => onOpen(url),
      clickLabel: `${c.tagOf(url) ? `${c.tagOf(url)} — ` : ""}see it bigger. Drop another picture on it to replace it`,
      empty: "",
      onRemove: () => c.setHer(k, null),
      onBack: c.picked(k) && !!c.own[k] && c.own[k] !== url ? () => c.setHer(k, undefined) : null,
      backLabel: "Put her suggested picture back",
      place: scSpot(k),
      over: over === k,
    }];
  });
  const itemSlot = (i: ScItem): PicSlot => ({
    key: `${i.role}:${i.url}`,
    pic: { url: i.url, kind: "image", label: i.label || ROLE_NAMES[i.role], from: "" },
    tag: c.tagOf(i.url),
    onClick: () => onOpen(i.url),
    clickLabel: `${i.label || ROLE_NAMES[i.role]} — see it bigger`,
    empty: "",
    onRemove: () => c.removeItem(i.url, i.role),
    onBack: null,
    name: { value: i.label, placeholder: NAME_HINT[i.role], label: `${ROLE_NAMES[i.role]}: what Neon is told it is`, max: SC_LIMITS.label, onChange: (v) => c.nameItem(i.url, i.role, v) },
  });
  const addSlot = (k: ScItem["role"]): PicSlot => ({
    key: `add:${k}`,
    pic: null,
    tag: "",
    onClick: k === "extra" && !hasHer ? onPickHer : () => pick(k),
    clickLabel: picking(k) ? "Press + on a picture on the right, or click here to stop" : `Add ${k === "extra" ? "a picture of her" : `a ${ROLE_NAMES[k].toLowerCase()}`}: drop one here, or click, then + on the right`,
    empty: picking(k) ? "Pick on the right" : ROLE_NAMES[k],
    onRemove: null,
    onBack: null,
    add: !picking(k),
    on: picking(k),
    place: scSpot(k),
    over: over === k,
  });
  // HFD3: her one plain add place (no character: pick her; one of her suggested taken out: ↶ puts them back)
  const herAdd: PicSlot = !hasHer
    ? { key: "her:pick", pic: null, tag: "", onClick: onPickHer, clickLabel: "Pick her: her suggested pictures come in", empty: "Pick her", onRemove: null, onBack: null, add: true }
    : { ...addSlot("extra"), empty: picking("extra") ? "Pick on the right" : "Drop more pictures", onBack: c.removedOwn ? c.restoreOwn : null, backLabel: "Put her suggested pictures back" };
  const extras = c.items.filter((i) => i.role === "extra");
  const things = c.items.filter((i) => i.role !== "extra");
  const full = c.images >= SC_MAX_IMAGES;

  const groups: SlotGroup[] = [
    { key: "clip", title: "Clip", note: SC_WORDS.clipNote, place: SC_CLIP_PLACE, slots: clipSlots },
    { key: "her", title: herName ? `${herName}'s references` : "References", note: null, slots: [...hers, ...extras.map(itemSlot), ...(full ? [] : [herAdd])] },
    {
      key: "things",
      title: "Products, props, scene",
      note: `${c.images} of ${SC_MAX_IMAGES} pictures in all`,
      slots: [...things.map(itemSlot), ...(full ? [] : (["product", "prop", "scene"] as const).map(addSlot))],
    },
  ];

  const writeLabel = s.prompt.trim() ? "Write again" : "Write";
  const status = c.writing ? "Neon is watching the clip…" : s.prompt.trim() ? `${words(s.prompt)} words · edit it freely` : "Neon watches the clip and writes it";
  return (
    <>
      <SlotsPanel label="The clip Neon watches, her references and the labelled pictures" groups={groups} ready={clipReady} className="cp-sc" />
      <section className="bp-sec hv" aria-label="The prompt">
        <div className="hv-head">
          <span className="hv-t">
            <span className="t">The prompt</span>
            <span className="s">{status}</span>
          </span>
          <button type="button" className="bp-hbtn" onClick={() => void c.write()} disabled={!!c.writeWhy} title={c.writeWhy ?? `Gemini 4 Neon watches the clip and sees the pictures · ≈ ${money(c.writeUsd)} on your OpenRouter key`}>
            {Icon.spark(12)}
            {c.writing ? "Writing" : writeLabel}
            {!c.writing ? <span className="tnum">≈ {money(c.writeUsd)}</span> : null}
          </button>
        </div>
        <div className="cs-sets sc-sets">
          <div className="cs-setr">
            <span className="l">Appeal</span>
            <Menu label="Appeal" value={s.appeal} options={APPEAL_PRESETS.map((p) => ({ value: p, label: APPEAL_NAMES[p] }))} onPick={(p) => set({ appeal: p as typeof s.appeal })} />
          </div>
          <div className="cs-setr">
            <span className="l">Physics</span>
            <Menu label="Physics" value={s.physics} options={PHYSICS_PRESETS.map((p) => ({ value: p, label: PHYSICS_NAMES[p] }))} onPick={(p) => set({ physics: p as typeof s.physics })} />
          </div>
          {c.length && c.lengthField ? (
            <div className="cs-setr sc-len">
              <span className="l">Length</span>
              <RangeControl f={c.lengthField} label="Length" value={c.length.seconds ?? undefined} auto={c.length.auto ?? undefined} onValue={(v) => c.setParam("duration", v)} />
            </div>
          ) : null}
          {c.condensed ? (
            <div className="sc-lenwarn">
              <span className="sc-lentag" tabIndex={0} aria-label={`${c.condensed.text}. ${c.condensed.say}`} {...tipAttrs({ name: c.condensed.name, say: c.condensed.say })}>
                {c.condensed.text}
              </span>
            </div>
          ) : null}
        </div>
        <div className="rv-text">
          <textarea
            className="rv-ta hv-ta"
            value={s.note}
            maxLength={SC_LIMITS.note}
            placeholder="Anything Neon should know (optional)"
            aria-label="Anything Neon should know"
            onChange={(e) => set({ note: e.target.value.slice(0, SC_LIMITS.note) })}
          />
        </div>
        <div className="rv-text">
          <textarea
            className="rv-ta sc-prompt"
            value={s.prompt}
            placeholder={c.writing ? "Neon is writing…" : "Neon writes the prompt here, or type your own"}
            aria-label="The Seedance prompt"
            readOnly={c.writing}
            onChange={(e) => set({ prompt: e.target.value })}
          />
        </div>
        {c.missing ? <div className="bp-note" role="status">{c.missing}</div> : null}
      </section>
    </>
  );
}

export function ScFoot({ c, phone, onGenerate }: { c: ScApi; phone: boolean; onGenerate: () => void }) {
  return (
    <div className="bp-foot st-foot st-s3 cs-foot dg-foot" aria-label="Settings and Generate">
      <ScSets c={c} phone={phone} />
      {c.blocked ? <div className="dg-why" role="status">{c.blocked}</div> : null}
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">Seedance 2.5</span>
        </span>
        <span className="sp" />
        <button type="button" className="bp-gen" onClick={onGenerate} disabled={!!c.blocked} title={c.blocked ?? `${c.usd !== null ? `≈ ${money(c.usd)}` : "The price"} on your Atlas key · @Image1–${c.images} only, never the clip`}>
          {Icon.spark(14)}
          Generate
          {c.usd !== null ? <span className="pr">≈ {money(c.usd)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}

/** Settings, folded: Seedance 2.5's own rows (its Atlas schema), as a plain video model shows them */
function ScSets({ c, phone }: { c: ScApi; phone: boolean }) {
  const [open, toggleOpen] = useFold("settings");
  const panel = c.panel;
  if (!panel || (!panel.settings.length && !panel.seed)) return null;
  return (
    <div className={`st-sets${open ? " open" : ""}`}>
      <button type="button" className="st-setsbtn" aria-expanded={open} onClick={toggleOpen}>
        <span className="l">Settings</span>
        <span className="c">{settingsLineOf(panel.settings, c.formValues, c.sent.settings)}</span>
        <span className="ch">{Icon.chevron(12)}</span>
      </button>
      {open ? (
        <div className="pg-settings cp-sets st-setsopen" aria-label="Seedance 2.5 settings">
          {panel.settings.map((row) =>
            isShapeField(row.field) ? (
              <div key={row.field.name} className="pg-row block" data-field={row.field.name}>
                <span className="l">Shape</span>
                <ShapePicker field={row.field} value={c.set[row.field.name]} first={null} noPicture kind="video" start onPick={(v) => c.setParam(row.field.name, v)} />
              </div>
            ) : (
              <Setting key={row.field.name} row={row} value={c.formValues[row.field.name]} phone={phone} onValue={(v) => c.setParam(row.field.name, v)} />
            ),
          )}
          {panel.seed ? <SeedSetting field={panel.seed} value={c.formValues[panel.seed.name]} phone={phone} onValue={(v) => c.setParam(panel.seed!.name, v)} /> : null}
        </div>
      ) : null}
    </div>
  );
}
