"use client";
// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the HappyWan swap's inputs in the bar, in the Studio's
// own pieces — the reel and her pictures in Character swap's panel (SlotsPanel: a tile per picture HappyWan gets, ↶ puts
// hers back), the foot as Seedance creative's (Settings folded = HappyWan's own rows from its Atlas schema, the reason
// Generate is blocked, Generate with its price). Only the bar is the engine's: its tries are the Studio's own.
// HFD4: her 360° videos (her page's) lead her plain list when she has them — a video tile like the reel's, no tag.

import { Icon, Menu } from "@/components/blueprints/bits";
import { SeedSetting, Setting } from "@/components/playground/InputsPanel";
import { isShapeField } from "@/lib/studio/play";
import { settingsLineOf } from "@/lib/studio/settingsLine";
import { HW_CONTROLS, HW_MAX_PICS, HW_PROMPT_MAX, HW_REF_KEYS, HW_SCENE_TOKEN, hwControlOf, hwHasScene, hwIsDepth, hwMaxSecondsOf, outfitWordsOf } from "@/lib/happywan/model";
import { HW_WORDS, hwControlPreview } from "@/lib/studio/happywanEngine";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import ShapePicker from "../ShapePicker";
import { useFold } from "../useFold";
import { money } from "../shared";
import type { HwApi, HwPickKey } from "./useHappyWan";

/** the reel's bar place (its first 10 s drive the movement) */
export const HW_REEL_PLACE = "hw-reel";
/** her pictures: one aimed place, a spot per tile ("hw-pics#face"; "hw-pics#extra" = one more of her) */
export const HW_PICS_PLACE = "hw-pics";
export const hwSpot = (k: HwPickKey) => `${HW_PICS_PLACE}#${k}`;
export const hwSpotOf = (at: string | null | undefined): HwPickKey | null => {
  const k = at?.startsWith(`${HW_PICS_PLACE}#`) ? at.slice(HW_PICS_PLACE.length + 1) : "";
  return k === "extra" || (HW_REF_KEYS as readonly string[]).includes(k) ? (k as HwPickKey) : null;
};

const SOURCE = "Trending, Saved and your tries on the right: drag one in, or press + on it";

export function HwBlock({ c, hasHer, reelReady, incoming, aim, onAdd, onHerPhotos, onLibrary, onPickHer, onOpen }: {
  c: HwApi;
  hasHer: boolean;
  /** a drag the reel's place takes is on */
  reelReady: boolean;
  /** a reel on its way into the place */
  incoming: number;
  /** the aimed spot a drag is over ("hw-pics#face") */
  aim: string | null;
  /** a click on the empty reel: the right side's last source */
  onAdd: () => void;
  /** Her photos on the right (her pictures) */
  onHerPhotos: () => void;
  /** the Library on the right (the outfit) */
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
    if (k === "outfit") onLibrary();
    else onHerPhotos();
  };

  // ── the reel ──
  const reel = c.reel;
  const reelSlots: PicSlot[] = reel
    ? [{
        key: `reel:${reel.url}`,
        pic: { url: reel.url, kind: "video", label: "The reel", from: "" },
        tag: "",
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
    tag: "",
    seconds: c.videoSecondsOf(v.url),
    onClick: () => onOpen(v.url),
    clickLabel: `${c.vtagOf(v.url)} — see it bigger`,
    empty: "",
    onRemove: () => c.dropVideo(v.url),
    onBack: null,
  }));
  const hers = HW_REF_KEYS.flatMap((k): PicSlot[] => {
    const url = c.refs[k];
    if (!url) return [];
    const words = k === "outfit" ? outfitWordsOf(c.settings.outfitLabel) : "";
    return [{
      key: `her:${k}`,
      pic: { url, kind: "image", label: c.tagOf(url) || "Her", from: "" },
      tag: "",
      onClick: () => onOpen(url),
      clickLabel: `${c.tagOf(url)}${words ? ` · ${words}` : ""} — see it bigger. Drop another picture on it to replace it`,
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
    tag: "",
    onClick: () => onOpen(url),
    clickLabel: `${c.tagOf(url)} — see it bigger`,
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
          clickLabel: picking ? "Press + on a picture on the right, or click here to stop" : "Add a picture: drop one here, or click, then + on the right (a Library picture is her outfit)",
          empty: picking ? "Pick on the right" : "Drop more pictures",
          onRemove: null,
          // taken out one of her suggested pictures: ↶ puts them back
          onBack: c.removedOwn ? c.restoreOwn : null,
          backLabel: "Put her suggested pictures back",
          add: !picking,
          on: picking,
          place: hwSpot("extra"),
          over: over === "extra",
        }];

  const groups: SlotGroup[] = [
    { key: "reel", title: "Reel", note: HW_WORDS.reelNote(c.settings.control), place: HW_REEL_PLACE, slots: reelSlots },
    { key: "her", title: "References", note: null, slots: [...vids, ...hers, ...more, ...addMore] },
  ];
  return (
    <>
      <SlotsPanel label="The reel and her pictures" groups={groups} ready={reelReady} className="cp-sc hw-sc" />
      <HwPrompt c={c} />
    </>
  );
}

/** HFD2: the prompt HappyWan gets — the engine's for what is in the bar until it is typed over; Reset = the engine's */
function HwPrompt({ c }: { c: HwApi }) {
  const depth = hwHasScene(c.settings.control);
  const status = c.ownPrompt ? "yours · edit it freely" : `written from her ${c.videos.length ? "videos" : "pictures"} · edit it freely`;
  return (
    <section className="bp-sec hv" aria-label="The prompt">
      <div className="hv-head">
        <span className="hv-t">
          <span className="t">The prompt</span>
          <span className="s">{status}</span>
        </span>
        {c.ownPrompt ? (
          <button type="button" className="bp-hbtn" onClick={c.resetPrompt} title="Put the engine's prompt back (written from the pictures in the bar)">
            {Icon.undo(12)}
            Reset
          </button>
        ) : null}
      </div>
      <div className="rv-text">
        <textarea
          className="rv-ta sc-prompt"
          value={c.prompt}
          maxLength={HW_PROMPT_MAX}
          aria-label="The HappyWan prompt"
          spellCheck={false}
          onChange={(e) => c.setPrompt(e.target.value)}
        />
      </div>
      <div className="bp-note">
        @Image1, @Image2 … = the pictures above, left to right ({HW_MAX_PICS} at most); @Video1 = what Control makes of the reel{c.videos.length ? `; @Video2${c.videos.length > 1 ? `–@Video${c.videos.length + 1}` : ""} = the videos above` : ""}.
        {depth ? ` ${HW_SCENE_TOKEN} = where Gemini's description of the reel's place and light goes at Generate (take it out to skip it).` : ""}
      </div>
    </section>
  );
}

/** HW2: what drives her movement — the Studio's dropdown (a status = its tag), open to more options. HFD5 (the owner 12-13
 *  06:08Z: "it should show the previews … the original video and then the … method beside it … a small preview"): each
 *  option's clip — one Isa reel (the round-3 test's, Trending 7450) beside what the control makes of it; None = the reel */
// (with its clip the option's hover words would cover the list: the clip shows it, the words go)
const CONTROL_OPTIONS = HW_CONTROLS.map((x) => {
  const preview = hwControlPreview(x.key);
  return { value: x.key, label: x.label, note: x.tag, ...(preview ? { preview } : { tip: { name: x.label, say: x.says } }) };
});

export function HwFoot({ c, phone, onGenerate }: { c: HwApi; phone: boolean; onGenerate: () => void }) {
  return (
    <div className="bp-foot st-foot st-s3 cs-foot dg-foot" aria-label="Settings and Generate">
      <div className="cs-setr">
        <span className="l">Control</span>
        <Menu label="What drives her movement" value={c.settings.control} options={CONTROL_OPTIONS} onPick={(v) => c.setSettings((s) => ({ ...s, control: hwControlOf(v) }))} />
      </div>
      <HwSets c={c} phone={phone} />
      {c.blocked ? <div className="dg-why" role="status">{c.blocked}</div> : null}
      <div className="st-gen">
        <span className="st-tries">
          <span className="l">HappyWan</span>
        </span>
        <span className="sp" />
        <button
          type="button"
          className="bp-gen"
          onClick={onGenerate}
          disabled={!!c.blocked}
          title={c.blocked ?? `${c.usd !== null ? `≈ ${money(c.usd)}` : "The price"}: HappyWan on your Atlas key (it bills the ${c.seconds ?? ""} s it watches and the video's${c.videos.length ? `, and her videos' ${c.videoSeconds !== null ? `${Math.round(c.videoSeconds)} s` : "seconds"}` : ""})${c.settings.control === "skeleton" ? " + SAM 3" : hwIsDepth(c.settings.control) ? " + the depth map (the app's WaveSpeed key) + the scene description (your OpenRouter key)" : c.settings.control === "clay" ? " + the 3D previs (Wan 3.0 480p, the app's WaveSpeed key) + the scene description (your OpenRouter key)" : ""}`}
        >
          {Icon.spark(14)}
          Generate
          {c.usd !== null ? <span className="pr">≈ {money(c.usd)}</span> : null}
          <span className="k">⌘↵</span>
        </button>
      </div>
    </div>
  );
}

/** Settings, folded: HappyWan's own rows (its Atlas schema), as a plain video model shows them */
function HwSets({ c, phone }: { c: HwApi; phone: boolean }) {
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
        <div className="pg-settings cp-sets st-setsopen" aria-label="HappyWan settings">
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
