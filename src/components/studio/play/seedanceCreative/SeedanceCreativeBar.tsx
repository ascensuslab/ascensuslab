"use client";
// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): Seedance creative's inputs in the bar, in the
// Studio's own pieces — the clip, her references and the labelled pictures in Character swap's panel (SlotsPanel: each
// picture's @Image tag as Neon and Seedance name it, a name under a product / prop / scene), the prompt in Her voice's
// block (the text box; Appeal and Physics as the Studio's Menu rows; Write = Neon), the foot as Describe & generate's
// (Settings folded = Seedance 2.5's own rows from its Atlas schema, the reason Generate is blocked, Generate with its
// price). Only the bar is the engine's: its tries are the Studio's own.
// EP1 (2026-12-13, docs/changes/2026-12-13-engine-prompt-ep1.md): every picture's tile wears its prompt tag as a plain
// model's (img1 …), Appeal / Physics / Length and the note to Neon sit under the pictures, and the foot IS the plain
// model's (composer/PromptFoot).
// ET2 (2026-12-13, the owner: "seedance prompt is fully written with neon right so we just have to add stuff that neon
// needs to take into consideration and the style"): a ? beside Appeal and Physics says what each option asks of Neon;
// no Template button, no prompt box, no Write — Generate is one run (Neon writes, his checker, Seedance), its price both.

import { Menu } from "@/components/blueprints/bits";
import { RangeControl } from "@/components/playground/InputsPanel";
import { tipAttrs } from "@/components/ui/HoverTips";
import { HelpTip } from "@/components/playground/SettingHelp";
import { settingsLineOf } from "@/lib/studio/settingsLine";
import { appTagOf } from "@/lib/studio/tags";
import { APPEAL_PRESETS, PHYSICS_PRESETS, SC_LIMITS, SC_MAX_IMAGES } from "@/lib/seedanceCreative/model";
import { APPEAL_NAMES, APPEAL_SAYS, PHYSICS_NAMES, PHYSICS_SAYS, SC_HER_KEYS, SC_WORDS, type ScItem } from "@/lib/studio/seedanceCreative";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import PromptFoot, { type FootShared } from "../composer/PromptFoot";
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

export function ScBlock({ c, hasHer, clipReady, incoming, incomingMore, aim, onAdd, onHerPhotos, onLibrary, onPickHer, onOpen }: {
  c: ScApi;
  hasHer: boolean;
  /** a drag the clip's place takes is on */
  clipReady: boolean;
  /** a clip on its way into the place */
  incoming: number;
  /** DZ1: pictures on their way into "any other picture": shown on the place they land in (the clicked one, else a product) */
  incomingMore: number;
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
      tag: appTagOf(c.tagOf(url)),
      onClick: () => onOpen(url),
      clickLabel: `${c.tagOf(url) ? `${appTagOf(c.tagOf(url))} — ` : ""}see it bigger. Drop another picture on it to replace it`,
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
    tag: appTagOf(c.tagOf(i.url)),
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
    { key: "her", title: "References", note: null, slots: [...hers, ...extras.map(itemSlot), ...(full ? [] : [herAdd])] },
    {
      key: "things",
      title: "Products, props, scene",
      note: `${c.images} of ${SC_MAX_IMAGES} pictures in all`,
      slots: [...things.map(itemSlot), ...(full ? [] : (["product", "prop", "scene"] as const).map(addSlot))],
    },
  ];

  // DZ1: "any other picture" on its way waits on the tile it lands on (useSeedanceCreative put: the clicked place, else a product)
  const moreTo = scSpot(c.pickFor ?? "product");
  const shown = incomingMore ? groups.map((g) => ({ ...g, slots: g.slots.map((x) => (x.place === moreTo ? { ...x, bringing: incomingMore } : x)) })) : groups;

  return (
    <>
      <SlotsPanel label="The clip Neon watches, her references and the labelled pictures" groups={shown} ready={clipReady} className="cp-sc" />
      {/* EP1 · the engine's own inputs under its pictures: what Neon writes from (the prompt, Settings and Generate are the
          Studio's foot) */}
      <section className="bp-sec hv" aria-label="What Neon writes from">
        <div className="cs-sets sc-sets">
          <div className="cs-setr">
            <span className="l">Appeal</span>
            <Menu label="Appeal" value={s.appeal} options={APPEAL_PRESETS.map((p) => ({ value: p, label: APPEAL_NAMES[p] }))} onPick={(p) => set({ appeal: p as typeof s.appeal })} />
            <PresetsTip head="Appeal" names={APPEAL_NAMES} says={APPEAL_SAYS} />
          </div>
          <div className="cs-setr">
            <span className="l">Physics</span>
            <Menu label="Physics" value={s.physics} options={PHYSICS_PRESETS.map((p) => ({ value: p, label: PHYSICS_NAMES[p] }))} onPick={(p) => set({ physics: p as typeof s.physics })} />
            <PresetsTip head="Physics" names={PHYSICS_NAMES} says={PHYSICS_SAYS} />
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
      </section>
    </>
  );
}

/** ET2: the ? beside Appeal / Physics — what each option asks of Neon, a line each (hover, focus or a tap) */
function PresetsTip<K extends string>({ head, names, says }: { head: string; names: Readonly<Record<K, string>>; says: Readonly<Record<K, string>> }) {
  return (
    <HelpTip
      head={head}
      text={
        <>
          {(Object.keys(says) as K[]).map((k) => (
            <span key={k}>
              <b>{names[k]}</b> · {says[k]}
            </span>
          ))}
        </>
      }
      className="cp-q"
      label={`What each ${head} option does`}
      tipClass="cs-info-tip"
    >
      ?
    </HelpTip>
  );
}

/** EP1: the foot — the plain model's (composer/PromptFoot). ET2: Seedance 2.5's own Settings and Generate (Neon writes
 *  the prompt in the run, then Seedance makes the video); no Template button, no prompt box, no Write */
export function ScFoot({ c, shared }: { c: ScApi; shared: FootShared }) {
  const parts = c.writeUsd !== null && c.videoUsd !== null ? ` (Gemini 4 Neon writes the prompt ≈ ${money(c.writeUsd)} on your OpenRouter key, then Seedance 2.5 ≈ ${money(c.videoUsd)} on your Atlas key)` : " (Gemini 4 Neon on your OpenRouter key, then Seedance 2.5 on your Atlas key)";
  return (
    <PromptFoot
      {...shared}
      settings={{ panel: c.panel, values: c.formValues, shapes: c.set, line: c.panel ? settingsLineOf(c.panel.settings, c.formValues, c.sent.settings) : "", first: null, noPicture: true, kind: "video", onValue: c.setParam, label: "Seedance 2.5 settings" }}
      blocked={c.blocked}
      left={<span className="l">Seedance 2.5</span>}
      gen={{
        disabled: !!c.blocked,
        title: c.blocked ?? `${c.usd !== null ? `≈ ${money(c.usd)}` : "The price"}${parts} · img1–img${c.images} only, never the clip`,
        price: c.usd !== null ? `≈ ${money(c.usd)}` : null,
      }}
      sent={c.sentView}
    />
  );
}
