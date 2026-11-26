"use client";

// The character's settings behind "…": a 380 px panel on the popup glass under the "…", scrolling inside; Esc and a
// click outside close it. The name saves on blur, Woman / Man at once, the defaults for her videos 600 ms after the last
// change (one PATCH after another), "Saving…" / "Saved · 21:40" / why not. Delete asks first (her references go, her
// videos stay without a character, files stay in storage).
// The "Body" group — her saved look (characters.settings.body, src/lib/bodyLook.ts): Body sizes (Use sizes / Picture
// only), the four size selects (the port contract's words; off while Picture only) and the five standard lines; saved
// with the other defaults (600 ms), prefilled wherever a run starts with her. No look saved = Picture only (the group
// shows BODY_DEFAULTS until the first change writes one).
// Not here on purpose: the default outfit (characters.default_outfit_id stays dormant for the Studio, the routes and the
// MCP — docs/TO_IMPLEMENT.md) and the thumbnail (her avatar is slot 01's original; characters.avatar_url is only its
// fallback, still read and written by the routes and the MCP).

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { CHARACTER_NAME_MAX, LOOK_LINE_MAX, deleteCharacter, updateCharacter, type CharacterPatch, type CharacterWithAssets } from "@/lib/characters";
import { BODY_DEFAULTS, BODY_SIZE_MODES, BODY_SWITCHES, BODY_WORDS_UI, bodySizesOf, type BodyLook } from "@/lib/bodyLook";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import { WAN_SCALES, type WanGender, type WanRatio, type WanResolution } from "@/lib/wan/types";
import { GenderSeg } from "./Characters";
import { CH_COPY } from "./characterModel";
import { errText } from "./characterUi";

/** The sheet's words. */
export const SET_COPY = {
  name: "Name",
  gender: "Gender",
  defaults: (pos: string) => `Defaults for ${pos} videos`,
  notes: "Notes",
  notesSub: "read by Gemini",
  notesHint: "e.g. She has no tattoos and wears no jewellery.",
  extra: "Extra instruction",
  extraHint: "e.g. change from day to night",
  resolution: "Resolution",
  ratio: "Ratio",
  describe: "Add a short description of what happens",
  saving: "Saving…",
  saved: (hhmm: string) => `Saved · ${hhmm}`,
  del: "Delete character…",
  look: "For the blueprints' prompts",
  hair: "Hair",
  hairHint: "e.g. long wavy dark-brown hair",
  tattoos: "Tattoos",
  tattoosHint: "e.g. a floral sleeve on her left arm (empty = none)",
} as const;

/** `body` null = no look saved (shown as BODY_DEFAULTS; written only once it is changed) */
type Defaults = { notes: string; extra: string; resolution: WanResolution; ratio: WanRatio; describe: boolean; body: BodyLook | null; hair: string; tattoos: string };
const toDefaults = (c: CharacterWithAssets): Defaults => ({
  notes: c.notes ?? "",
  extra: c.extra ?? "",
  resolution: c.settings?.resolution ?? "480p",
  ratio: c.settings?.ratio ?? "adaptive",
  describe: c.settings?.describe === true,
  body: c.settings?.body ?? null,
  hair: c.settings?.hair ?? "",
  tattoos: c.settings?.tattoos ?? "",
});
const sameDefaults = (a: Defaults, b: Defaults) =>
  a.notes === b.notes && a.extra === b.extra && a.resolution === b.resolution && a.ratio === b.ratio && a.describe === b.describe &&
  a.hair === b.hair && a.tattoos === b.tattoos &&
  JSON.stringify(a.body) === JSON.stringify(b.body);
/** the size mode's label: "Use sizes" / "Picture only" */
const modeLabel = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);
const SAVE_DELAY_MS = 600;
const pron = (g: WanGender) => (g === "man" ? { her: "him", Her: "His", pos: "his" } : { her: "her", Her: "Her", pos: "her" });
const hhmm = (iso: string | null | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "";
};

export default function CharacterSettings({ c, onSaved, onClose }: {
  c: CharacterWithAssets;
  /** a write answered with the whole character */
  onSaved: (next: CharacterWithAssets) => void;
  onClose: () => void;
  /** not called (the sheet has no Library pick any more); kept for the frame's call */
  onReload?: () => void;
}) {
  const router = useRouter();
  const cRef = useRef(c);
  useEffect(() => {
    cRef.current = c;
  }, [c]);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [draft, setDraftState] = useState<Defaults | null>(null);
  const draftRef = useRef<Defaults | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const [save, setSave] = useState<{ saving: number; error: string | null; at: string | null }>({ saving: 0, error: null, at: null });
  const panel = useRef<HTMLDivElement>(null);
  const putDraft = (d: Defaults | null) => {
    draftRef.current = d;
    setDraftState(d);
  };

  async function patch(p: CharacterPatch): Promise<boolean> {
    const cur = cRef.current;
    setSave((s) => ({ ...s, saving: s.saving + 1 }));
    try {
      onSaved(await updateCharacter(cur.id, p));
      setSave((s) => ({ saving: s.saving - 1, error: null, at: new Date().toISOString() }));
      return true;
    } catch (e) {
      const error = errText(e);
      setSave((s) => ({ ...s, saving: s.saving - 1, error }));
      return false;
    }
  }
  const patchRef = useRef(patch);
  useEffect(() => {
    patchRef.current = patch;
  });

  const saveDefaults = useCallback(() => {
    chain.current = chain.current.then(async () => {
      const d = draftRef.current;
      const cur = cRef.current;
      if (!d) return;
      if (sameDefaults(d, toDefaults(cur))) {
        if (draftRef.current === d) putDraft(null);
        return;
      }
      const ok = await patchRef.current({
        notes: d.notes,
        extra: d.extra,
        // the look only once there is one (absent = the stored one stays — the server keeps it)
        settings: { resolution: d.resolution, ratio: d.ratio, describe: d.describe, hair: d.hair, tattoos: d.tattoos, ...(d.body ? { body: d.body } : {}) },
      });
      if (ok && draftRef.current === d) putDraft(null);
    });
  }, []);

  function edit(p: Partial<Defaults>) {
    putDraft({ ...(draftRef.current ?? toDefaults(cRef.current)), ...p });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      saveDefaults();
    }, SAVE_DELAY_MS);
  }
  // closing with a change still waiting: save it now
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      saveDefaults();
    },
    [saveDefaults],
  );

  // Esc and a click outside close it (a Library or a confirm above it owns its own clicks)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".lib-root, .rs-modal-ov")) return;
      onClose();
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t || panel.current?.contains(t) || t.closest(".lib-root, .rs-modal-ov, [data-settings-toggle]")) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  async function saveName() {
    if (nameDraft === null) return;
    const name = nameDraft.trim();
    setNameDraft(null);
    if (!name || name === cRef.current.name) return;
    await patch({ name });
  }

  async function remove() {
    const cur = cRef.current;
    const p = pron(cur.gender);
    const ok = await confirmDialog({
      title: `Delete ${cur.name}?`,
      body: `${p.Her} references go with ${p.her} to the Trash (Media › Trash) — restore ${p.her} there within 30 days. ${p.Her} videos stay.`,
      confirmLabel: "Delete",
      cancelLabel: "Keep",
      danger: true,
    });
    if (!ok) return;
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    try {
      await deleteCharacter(cur.id);
      router.push("/characters");
    } catch (e) {
      toast({ title: "The character could not be deleted", detail: errText(e) });
    }
  }

  const shown = draft ?? toDefaults(c);
  const body = shown.body ?? BODY_DEFAULTS;
  const editBody = (p: Partial<BodyLook>) => edit({ body: { ...body, ...p } });
  const pictureOnly = body.sizes === "picture only";
  const p = pron(c.gender);
  const saveLine =
    save.saving > 0 ? SET_COPY.saving : save.error ? save.error : SET_COPY.saved(hhmm(save.at ?? c.updated_at));

  return (
    <div className="ch-set hl-pop" ref={panel} role="dialog" aria-label={CH_COPY.settings} data-testid="character-settings">
      <div className="scroll">
        <label className="fld">
          <span className="l">{SET_COPY.name}</span>
          <input
            className="ch-field"
            aria-label="name"
            value={nameDraft ?? c.name}
            maxLength={CHARACTER_NAME_MAX}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => void saveName()}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </label>

        <div className="fld">
          <span className="l">{SET_COPY.gender}</span>
          <GenderSeg value={c.gender} onChange={(gender) => void patch({ gender })} />
        </div>

        <div className="fld">
          <span className="l">{SET_COPY.defaults(p.pos)}</span>
          <label className="sub">
            <span>
              {SET_COPY.notes} <span className="faint">{SET_COPY.notesSub}</span>
            </span>
            <textarea className="ch-field ta" value={shown.notes} placeholder={SET_COPY.notesHint} onChange={(e) => edit({ notes: e.target.value })} />
          </label>
          <label className="sub">
            <span>{SET_COPY.extra}</span>
            <textarea className="ch-field ta" value={shown.extra} placeholder={SET_COPY.extraHint} onChange={(e) => edit({ extra: e.target.value })} />
          </label>
          <div className="pair">
            <div className="sub">
              <span>{SET_COPY.resolution}</span>
              <div className="ch-seg" role="radiogroup" aria-label="resolution">
                {WAN_RESOLUTIONS.map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={shown.resolution === r} className={shown.resolution === r ? "on" : undefined} onClick={() => edit({ resolution: r })}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <label className="sub">
              <span>{SET_COPY.ratio}</span>
              <select className="ch-field sel" value={shown.ratio} onChange={(e) => edit({ ratio: e.target.value as WanRatio })}>
                {WAN_RATIOS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={shown.describe} onChange={() => edit({ describe: !shown.describe })} />
            {SET_COPY.describe}
          </label>
        </div>

        <div className="fld" data-testid="character-body">
          <span className="l">{BODY_WORDS_UI.group}</span>
          <div className="sub">
            <span>{BODY_WORDS_UI.sizes}</span>
            <div className="ch-seg" role="radiogroup" aria-label="body sizes">
              {BODY_SIZE_MODES.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={body.sizes === m} className={body.sizes === m ? "on" : undefined} onClick={() => editBody({ sizes: m })}>
                  {modeLabel(m)}
                </button>
              ))}
            </div>
            <span className="hint">{BODY_WORDS_UI.sizesHint}</span>
          </div>
          <div className="quad">
            {WAN_SCALES.map((scale) => (
              <label key={scale} className={pictureOnly ? "sub off" : "sub"}>
                <span>{BODY_WORDS_UI[scale]}</span>
                <select className="ch-field sel" aria-label={scale} value={body[scale]} disabled={pictureOnly} onChange={(e) => editBody({ [scale]: e.target.value } as Partial<BodyLook>)}>
                  {bodySizesOf(scale).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {BODY_SWITCHES.map((k) => (
            <label key={k} className="check">
              <input type="checkbox" checked={body[k]} onChange={() => editBody({ [k]: !body[k] } as Partial<BodyLook>)} />
              {BODY_WORDS_UI[k]}
            </label>
          ))}
        </div>

        <div className="fld" data-testid="character-look">
          <span className="l">{SET_COPY.look}</span>
          <label className="sub">
            <span>{SET_COPY.hair}</span>
            <input className="ch-field" value={shown.hair} maxLength={LOOK_LINE_MAX} placeholder={SET_COPY.hairHint} onChange={(e) => edit({ hair: e.target.value })} />
          </label>
          <label className="sub">
            <span>{SET_COPY.tattoos}</span>
            <input className="ch-field" value={shown.tattoos} maxLength={LOOK_LINE_MAX} placeholder={SET_COPY.tattoosHint} onChange={(e) => edit({ tattoos: e.target.value })} />
          </label>
        </div>
      </div>
      <div className="foot">
        <span className={save.error ? "save bad" : "save tnum"} title={save.error ?? undefined}>
          {saveLine}
        </span>
        <span className="sp" />
        <button type="button" className="ch-link bad" onClick={() => void remove()}>
          {SET_COPY.del}
        </button>
      </div>
    </div>
  );
}
