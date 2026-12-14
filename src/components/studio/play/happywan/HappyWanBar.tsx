"use client";
// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the HappyWan swap's inputs in the bar, in the Studio's
// own pieces — the reel and her pictures in Character swap's panel (SlotsPanel: a tile per picture HappyWan gets, ↶ puts
// hers back), the foot as Seedance creative's (Settings folded = HappyWan's own rows from its Atlas schema, the reason
// Generate is blocked, Generate with its price). Only the bar is the engine's: its tries are the Studio's own.
// HFD4: her videos lead her plain list — a video tile like the reel's (HFD8: no longer added by default; a draft's own).
// EP1 (2026-12-13, docs/changes/2026-12-13-engine-prompt-ep1.md): every tile wears its prompt tag as a plain model's
// (the reel vid1, her videos vid2 …, her pictures img1 …), the Control row sits under the references, and the foot IS
// the plain model's (composer/PromptFoot): the Template button, the prompt with tag chips, Settings, Generate.
// ET2 (2026-12-13, the owner: "control needs to be more visible … above the template", then "there should not be a need
// to write the prompt in motion control … so then theres just no need to see the prompt"): the foot is Control on top
// with the Scene description tick beside it for the grey drivers (his card pick 10:11Z), Settings, Generate — no
// Template button, no prompt box (the Inputs popup beside Generate shows the prompt the run sends).
// OF1 (2026-12-14, docs/changes/2026-12-14-motion-picture-jobs-of1.md, the owner: "her references and outfits … outfits
// only come from the outfit reference"): an Outfits group after her references — up to 3 outfit pictures, a Library
// outfit lands there by itself, anything else only when dropped there; her list never gives her clothes.
// OF3 (2026-12-14, the owner: "add props like sometimes we will want to change the bike"; "something like in seedance
// creative where we can add extras to the prompt as user notes"): a Props group after the outfits (up to 3, a Library Props
// picture lands there by itself) and the Notes box under the pictures (Seedance creative's), said as written in the prompt.
// MP1 (2026-12-14, the owner: "make sure i can select which one i want in motion control"): the foot's model is a pick —
// HappyWan (the default) or HappyWan Prime ("Faster"), the Studio's dropdown on a Model row under Control (the foot's
// "HappyWan" beside Generate goes: the row names it).

import { Menu } from "@/components/blueprints/bits";
import { settingsLineOf } from "@/lib/studio/settingsLine";
import { appTagOf } from "@/lib/studio/tags";
import { HelpTip } from "@/components/playground/SettingHelp";
import { HW_CONTROLS, HW_MODELS, HW_NOTES_MAX, HW_OUTFITS_MAX, HW_PROPS_MAX, HW_REF_KEYS, hwControlOf, hwHasScene, hwInRateOf, hwIsDepth, hwMaxSecondsOf, hwModelName, hwModelOf, hwModelTip, outfitWordsOf } from "@/lib/happywan/model";
import { HW_WORDS, hwControlPreview, hwSceneOn } from "@/lib/studio/happywanEngine";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import PromptFoot, { type FootShared } from "../composer/PromptFoot";
import { money } from "../shared";
import { TickBox } from "../swapVideo/SwapVideoBar";
import type { HwApi, HwPickKey } from "./useHappyWan";

/** the reel's bar place (its first 10 s drive the movement) */
export const HW_REEL_PLACE = "hw-reel";
/** her pictures: one aimed place, a spot per tile ("hw-pics#face"; "hw-pics#extra" = one more of her; "hw-pics#outfit" =
 *  one more outfit; "hw-pics#prop" = one more prop) */
export const HW_PICS_PLACE = "hw-pics";
export const hwSpot = (k: HwPickKey) => `${HW_PICS_PLACE}#${k}`;
export const hwSpotOf = (at: string | null | undefined): HwPickKey | null => {
  const k = at?.startsWith(`${HW_PICS_PLACE}#`) ? at.slice(HW_PICS_PLACE.length + 1) : "";
  return k === "extra" || k === "outfit" || k === "prop" || (HW_REF_KEYS as readonly string[]).includes(k) ? (k as HwPickKey) : null;
};

const SOURCE = "Trending, Saved and your tries on the right: drag one in, or press + on it";

/** HW2: what drives her movement — the Studio's dropdown (a status = its tag), open to more options. HFD5 (the owner 12-13
 *  06:08Z: "it should show the previews … the original video and then the … method beside it … a small preview"): each
 *  option's clip — one Isa reel (the round-3 test's, Trending 7450) beside what the control makes of it; None = the reel */
// (with its clip the option's hover words would cover the list: the clip shows it, the words go). OF2 (the owner 12-14
// 05:55Z: "add a star to depth map plus face and skeleton"): a starred one carries ★ after its name, as her ★ pictures do
const CONTROL_OPTIONS = HW_CONTROLS.map((x) => {
  const preview = hwControlPreview(x.key);
  const label = x.star ? `${x.label} ★` : x.label;
  return { value: x.key, label, note: x.tag, ...(preview ? { preview } : { tip: { name: label, say: x.says } }) };
});

/** MP1: which HappyWan the press calls — the Studio's dropdown, a tag on the faster one, what each is (and HappyWan's part
 *  of a 10 s reel at 480p) on hover */
const MODEL_OPTIONS = HW_MODELS.map((m) => ({ value: m.id, label: m.name, note: m.tag, tip: hwModelTip(m.id, money) }));

export function HwBlock({ c, hasHer, reelReady, incoming, incomingMore, aim, onAdd, onHerPhotos, onLibrary, onPickHer, onOpen }: {
  c: HwApi;
  hasHer: boolean;
  /** a drag the reel's place takes is on */
  reelReady: boolean;
  /** a reel on its way into the place */
  incoming: number;
  /** DZ1: pictures on their way into "any other picture" (one more of her): shown on her add place */
  incomingMore: number;
  /** the aimed spot a drag is over ("hw-pics#face") */
  aim: string | null;
  /** a click on the empty reel: the right side's last source */
  onAdd: () => void;
  /** Her photos on the right (her pictures) */
  onHerPhotos: () => void;
  /** the Library on the right (the outfits, the props) */
  onLibrary: () => void;
  /** no character picked: a click on her places asks for her */
  onPickHer: () => void;
  onOpen: (url: string) => void;
}) {
  const over = hwSpotOf(aim);
  /** a click on one of her empty places: the next + on the right lands there; a second click stops */
  const pick = (k: HwPickKey) => {
    if (c.pickFor === k) return c.setPickFor(null);
    c.setPickFor(k);
    if (k === "outfit" || k === "prop") onLibrary();
    else onHerPhotos();
  };

  // ── the reel ──
  const reel = c.reel;
  const reelSlots: PicSlot[] = reel
    ? [{
        key: `reel:${reel.url}`,
        pic: { url: reel.url, kind: "video", label: "The reel", from: "" },
        // EP1: what Control makes of it is the prompt's @vid1
        tag: "vid1",
        seconds: reel.seconds,
        onClick: () => onOpen(reel.url),
        clickLabel: "The reel whose movement she follows — see it bigger",
        empty: "",
        onRemove: () => c.setReel(null),
        onBack: null,
      }]
    : incoming
      ? [{ key: "reel:incoming", pic: null, tag: "", onClick: null, clickLabel: "Bringing the reel over", empty: "Bringing it over…", onRemove: null, onBack: null, busy: true }]
      : [{ key: "reel:more", pic: null, tag: "", onClick: onAdd, clickLabel: SOURCE, empty: "Drop the reel", count: `first ${hwMaxSecondsOf(c.settings.control)} s`, onRemove: null, onBack: null, add: true, drop: true }];

  // ── her pictures: ONE plain list (HFD3, the owner 12-13: "it should just be references … whats added by default is
  //    recommended"): her suggested ones as the engine added them, then the ones added, then one plain place that adds.
  //    No place says what is expected; a filled one opens the Lightbox, a drop on it replaces it, × takes it out ──
  // HFD4: her 360° videos first (@Video2 …): a click opens the Lightbox, × takes one out (↶ on the add place puts them back)
  const vids = c.videos.map((v): PicSlot => ({
    key: `vid:${v.url}`,
    pic: { url: v.url, kind: "video", label: c.vtagOf(v.url) || "Her", from: "" },
    tag: appTagOf(c.vtagOf(v.url)),
    seconds: c.videoSecondsOf(v.url),
    onClick: () => onOpen(v.url),
    clickLabel: `${appTagOf(c.vtagOf(v.url))} — see it bigger`,
    empty: "",
    onRemove: () => c.dropVideo(v.url),
    onBack: null,
  }));
  const hers = HW_REF_KEYS.flatMap((k): PicSlot[] => {
    const url = c.refs[k];
    if (!url) return [];
    return [{
      key: `her:${k}`,
      pic: { url, kind: "image", label: c.tagOf(url) || "Her", from: "" },
      tag: appTagOf(c.tagOf(url)),
      onClick: () => onOpen(url),
      clickLabel: `${appTagOf(c.tagOf(url))} — see it bigger. Drop another picture on it to replace it`,
      empty: "",
      onRemove: () => c.setHer(k, null),
      onBack: c.picked(k) && !!c.own[k] && c.own[k] !== url ? () => c.setHer(k, undefined) : null,
      backLabel: "Put her suggested picture back",
      place: hwSpot(k),
      over: over === k,
    }];
  });
  const more = c.extras.map((url): PicSlot => ({
    key: `extra:${url}`,
    pic: { url, kind: "image", label: c.tagOf(url) || "Her", from: "" },
    tag: appTagOf(c.tagOf(url)),
    onClick: () => onOpen(url),
    clickLabel: `${appTagOf(c.tagOf(url))} — see it bigger`,
    empty: "",
    onRemove: () => c.setExtra(url, false),
    onBack: null,
  }));
  const picking = c.pickFor === "extra";
  const addMore: PicSlot[] = !hasHer
    ? [{ key: "her:pick", pic: null, tag: "", onClick: onPickHer, clickLabel: "Pick her: her suggested pictures come in", empty: "Pick her", onRemove: null, onBack: null, add: true }]
    : c.extrasFull
      ? []
      : [{
          key: "her:add",
          pic: null,
          tag: "",
          onClick: () => pick("extra"),
          clickLabel: picking ? "Press + on a picture on the right, or click here to stop" : "Add a picture of her: drop one here, or click, then + on the right (her clothes come only from Outfits)",
          empty: picking ? "Pick on the right" : "Drop more pictures",
          onRemove: null,
          // taken out one of her suggested pictures: ↶ puts them back
          onBack: c.removedOwn ? c.restoreOwn : null,
          backLabel: "Put her suggested pictures back",
          add: !picking,
          on: picking,
          place: hwSpot("extra"),
          over: over === "extra",
          bringing: incomingMore,
        }];

  // ── OF1: the outfits — her clothes come only from here (a click opens the Lightbox, × takes one out) ──
  const outfits = c.outfitPicks.map((o): PicSlot => {
    const words = outfitWordsOf(o.label);
    return {
      key: `outfit:${o.url}`,
      pic: { url: o.url, kind: "image", label: c.tagOf(o.url) || "Outfit", from: "" },
      tag: appTagOf(c.tagOf(o.url)),
      onClick: () => onOpen(o.url),
      clickLabel: `${appTagOf(c.tagOf(o.url))}${words ? ` · ${words}` : ""} — see it bigger`,
      empty: "",
      onRemove: () => c.setOutfit(o.url, false),
      onBack: null,
    };
  });
  const pickingOutfit = c.pickFor === "outfit";
  const addOutfit: PicSlot[] = !hasHer || c.outfitsFull
    ? []
    : [{
        key: "outfit:add",
        pic: null,
        tag: "",
        onClick: () => pick("outfit"),
        clickLabel: pickingOutfit ? "Press + on an outfit on the right, or click here to stop" : `Add an outfit: drop one here, or click, then + on the right (up to ${HW_OUTFITS_MAX}; worn together)`,
        empty: pickingOutfit ? "Pick on the right" : "Drop outfits",
        onRemove: null,
        onBack: null,
        add: !pickingOutfit,
        on: pickingOutfit,
        place: hwSpot("outfit"),
        over: over === "outfit",
      }];

  // ── OF3: the props — objects in the scene; Gemini says what each replaces in the reel (a click opens the Lightbox) ──
  const props = c.propPicks.map((o): PicSlot => {
    const words = outfitWordsOf(o.label);
    return {
      key: `prop:${o.url}`,
      pic: { url: o.url, kind: "image", label: c.tagOf(o.url) || "Prop", from: "" },
      tag: appTagOf(c.tagOf(o.url)),
      onClick: () => onOpen(o.url),
      clickLabel: `${appTagOf(c.tagOf(o.url))}${words ? ` · ${words}` : ""} — see it bigger`,
      empty: "",
      onRemove: () => c.setProp(o.url, false),
      onBack: null,
    };
  });
  const pickingProp = c.pickFor === "prop";
  const addProp: PicSlot[] = !hasHer || c.propsFull
    ? []
    : [{
        key: "prop:add",
        pic: null,
        tag: "",
        onClick: () => pick("prop"),
        clickLabel: pickingProp ? "Press + on a picture on the right, or click here to stop" : `Add a prop: drop one here, or click, then + on the right (up to ${HW_PROPS_MAX}; it takes the place of the same kind of object in the reel)`,
        empty: pickingProp ? "Pick on the right" : "Drop props",
        onRemove: null,
        onBack: null,
        add: !pickingProp,
        on: pickingProp,
        place: hwSpot("prop"),
        over: over === "prop",
      }];

  const groups: SlotGroup[] = [
    { key: "reel", title: "Reel", note: HW_WORDS.reelNote(c.settings.control), place: HW_REEL_PLACE, slots: reelSlots },
    { key: "her", title: "References", note: null, slots: [...vids, ...hers, ...more, ...addMore] },
    ...(hasHer ? [{ key: "outfits", title: "Outfits", note: null, slots: [...outfits, ...addOutfit] }] : []),
    ...(hasHer ? [{ key: "props", title: "Props", note: null, slots: [...props, ...addProp] }] : []),
  ];
  return (
    <>
      <SlotsPanel label="The reel and her pictures" groups={groups} ready={reelReady} className="cp-sc hw-sc" />
      {/* OF3: the Notes box (Seedance creative's): its words go into the prompt's NOTES line as written */}
      <section className="bp-sec hv hw-notes" aria-label="Notes for the prompt">
        <div className="rv-text">
          <textarea
            className="rv-ta hv-ta"
            value={c.settings.note}
            maxLength={HW_NOTES_MAX}
            placeholder="Anything to add to the prompt (optional)"
            aria-label="Anything to add to the prompt"
            onChange={(e) => c.setSettings((s) => ({ ...s, note: e.target.value.slice(0, HW_NOTES_MAX) }))}
          />
        </div>
      </section>
    </>
  );
}

/** EP1: the foot — the plain model's (composer/PromptFoot). ET2: Control + Scene description on top, HappyWan's own
 *  Settings, Generate with its price and the Inputs popup; no Template button, no prompt box */
export function HwFoot({ c, shared }: { c: HwApi; shared: FootShared }) {
  return (
    <PromptFoot
      {...shared}
      top={
        <>
        <div className="cp-top hw-ctl" role="group" aria-label="What drives her movement">
          <span className="l">Control</span>
          <Menu wide label="What drives her movement" value={c.settings.control} options={CONTROL_OPTIONS} onPick={(v) => c.setSettings((s) => ({ ...s, control: hwControlOf(v) }))} />
          {hwHasScene(c.settings.control) ? (
            <span className="cp-scene">
              <TickBox on={!c.settings.noScene} onChange={(v) => c.setSettings((s) => ({ ...s, noScene: !v }))} label="Scene description" />
              <HelpTip head="Scene description" text={HW_WORDS.sceneTip} className="cp-q" label="What the Scene description does" tipClass="cs-info-tip">
                ?
              </HelpTip>
            </span>
          ) : null}
        </div>
        {/* MP1: which HappyWan makes the video — a row like Control's (beside Generate it pushed Generate out of a 480 px bar) */}
        <div className="cp-top hw-ctl" role="group" aria-label="Which HappyWan makes the video">
          <span className="l">Model</span>
          <Menu wide label="Which HappyWan makes the video" value={c.settings.model} options={MODEL_OPTIONS} onPick={(v) => c.setSettings((s) => ({ ...s, model: hwModelOf(v) }))} />
        </div>
        </>
      }
      settings={{ panel: c.panel, values: c.formValues, shapes: c.set, line: c.panel ? settingsLineOf(c.panel.settings, c.formValues, c.sent.settings) : "", first: null, noPicture: true, kind: "video", onValue: c.setParam, label: `${hwModelName(c.settings.model)} settings` }}
      blocked={c.blocked}
      left={null}
      gen={{
        disabled: !!c.blocked,
        title: c.blocked ?? `${c.usd !== null ? `≈ ${money(c.usd)}` : "The price"}: ${hwModelName(c.settings.model)} on your Atlas key (it bills the ${c.seconds ?? ""} s it watches${hwInRateOf(c.settings.model) < 1 ? ` at ${Math.round(hwInRateOf(c.settings.model) * 100)} %` : ""} and the video's${c.videos.length ? `, and her videos' ${c.videoSeconds !== null ? `${Math.round(c.videoSeconds)} s` : "seconds"}` : ""})${c.settings.control === "skeleton" ? " + SAM 3" : hwIsDepth(c.settings.control) ? " + the depth map (the app's WaveSpeed key)" : c.settings.control === "clay" ? " + the 3D previs (Wan 3.0 480p on your Atlas key)" : ""}${hwSceneOn(c.settings) ? " + the scene description (your OpenRouter key)" : ""}`,
        price: c.usd !== null ? `≈ ${money(c.usd)}` : null,
      }}
      sent={c.sentView}
    />
  );
}
