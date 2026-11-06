"use client";

// The character's settings behind "…" (Hairline U5, 2026-10-12 — brief U5 §2: "The side panel's remaining settings
// (gender, default outfit, notes / extra / defaults, delete) move into a "…" menu → a sheet on the popup glass, same
// logic; the default outfit is shown there as one Library-pick field (the designer's open point)"). Not drawn: the
// layout is U5's (NOTES) — a 380 px panel on the popup glass under the "…", scrolling inside; Esc and a click outside
// close it.
// Same logic as the old side panel (as built 2026-10-07): the name saves on blur, Woman / Man and the thumbnail at
// once, the defaults for her videos 600 ms after the last change (one PATCH after another), "Saving…" / "Saved · 21:40"
// / why not; the default outfit = the Library (openLibrary, "Picking an outfit for {name}", None = no default outfit);
// Delete asks first (her references go, her videos stay without a character, files stay in storage).
// V1 (2026-10-14, the one-call Video): a "Body" group — her saved look (characters.settings.body, src/lib/bodyLook.ts):
// Body sizes (Use sizes / Picture only), the four size selects (the port contract's words; off while Picture only)
// and the five standard lines; saved with the other defaults (600 ms), prefilled wherever a run starts with her. No
// look saved = Picture only (the group shows BODY_DEFAULTS until the first change writes one).
// LB6 (2026-11-06 — opus5-changes/2026-11-06-library-cuts-lb6/BRIEF.md; Daniel: "I don't know what Default is. We need to remove the
// default … function"): the Default outfit row (the Library pick, its clear, the PATCH of default_outfit_id) is gone, nothing in its
// place; the column and its readers outside this sheet (the Studio, the routes, the MCP) stay — dormant (docs/TO_IMPLEMENT.md).
// K2 (2026-11-06 — opus5-changes/2026-11-06-krea2/k2-lora/BRIEF.md; Daniel: "only the character LoRAs that are available"): ONE row
// "LoRA" under Gender — her Krea 2 LoRA by name (src/lib/krea2Loras.ts — the worker image's baked set): a select over None + the
// names (saves on change; a new pick takes that LoRA's own trigger), then — once one is picked — a small strength (placeholder 1)
// and a small trigger word (placeholder = the LoRA's) that save on blur. A refusal toasts (the page's idiom). No explainer line
// (SR6). OWNERS only (the keys' rule — useTeam().role): a member sees the row read-only when one is set, nothing when none.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { confirm as confirmDialog } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import {
  CHARACTER_NAME_MAX,
  characterAvatar,
  deleteCharacter,
  updateCharacter,
  type CharacterPatch,
  type CharacterWithAssets,
} from "@/lib/characters";
import { BODY_DEFAULTS, BODY_SIZE_MODES, BODY_SWITCHES, BODY_WORDS_UI, bodySizesOf, type BodyLook } from "@/lib/bodyLook";
import { KREA2_LORAS, KREA2_LORA_WORDS, krea2LoraOf } from "@/lib/krea2Loras";
import { TEAM_COPY } from "@/lib/team";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useTeam } from "@/lib/useTeam";
import { uploadFile } from "@/lib/uploadClient";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import { WAN_SCALES, type WanGender, type WanRatio, type WanResolution } from "@/lib/wan/types";
import { GenderSeg } from "./Characters";
import { CH_COPY } from "./characterModel";
import { errText } from "./characterUi";

/** The sheet's words (not drawn — the old side panel's, kept). */
export const SET_COPY = {
  name: "Name",
  thumbnail: "Thumbnail",
  thumbnailHint: "Shown on cards and in the bar. Not a reference — Wan never sees it.",
  thumbnailClear: "Back to the face picture",
  gender: "Gender",
  lora: "LoRA",
  loraNone: "None",
  loraStrength: "LoRA strength",
  loraTrigger: "trigger word",
  loraRefused: "The LoRA could not be saved",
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
} as const;

/** `body` null = no look saved (shown as BODY_DEFAULTS; written only once it is changed) */
type Defaults = { notes: string; extra: string; resolution: WanResolution; ratio: WanRatio; describe: boolean; body: BodyLook | null };
const toDefaults = (c: CharacterWithAssets): Defaults => ({
  notes: c.notes ?? "",
  extra: c.extra ?? "",
  resolution: c.settings?.resolution ?? "480p",
  ratio: c.settings?.ratio ?? "adaptive",
  describe: c.settings?.describe === true,
  body: c.settings?.body ?? null,
});
const sameDefaults = (a: Defaults, b: Defaults) =>
  a.notes === b.notes && a.extra === b.extra && a.resolution === b.resolution && a.ratio === b.ratio && a.describe === b.describe &&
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
  /** the Library changed (a removed picture may have been the default outfit) — LB6: no longer called (the Default outfit row and its
   *  Library pick are gone); kept for the frame's call */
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
  const [avatarUp, setAvatarUp] = useState<string | null>(null);
  // K2: her LoRA's strength / trigger while typed (null = the stored value shown); an owner only edits the row
  const [strengthDraft, setStrengthDraft] = useState<string | null>(null);
  const [triggerDraft, setTriggerDraft] = useState<string | null>(null);
  const member = useTeam().role === "member";
  const panel = useRef<HTMLDivElement>(null);
  const putDraft = (d: Defaults | null) => {
    draftRef.current = d;
    setDraftState(d);
  };

  /** `refusedTitle` (K2's LoRA row): a refusal toasts under that title (the page's idiom) instead of sitting in the save line */
  async function patch(p: CharacterPatch, refusedTitle?: string): Promise<boolean> {
    const cur = cRef.current;
    setSave((s) => ({ ...s, saving: s.saving + 1 }));
    try {
      onSaved(await updateCharacter(cur.id, p));
      setSave((s) => ({ saving: s.saving - 1, error: null, at: new Date().toISOString() }));
      return true;
    } catch (e) {
      const error = errText(e);
      setSave((s) => ({ ...s, saving: s.saving - 1, error: refusedTitle ? s.error : error }));
      if (refusedTitle) toast({ title: refusedTitle, detail: error });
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
        settings: { resolution: d.resolution, ratio: d.ratio, describe: d.describe, ...(d.body ? { body: d.body } : {}) },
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

  // K2: her LoRA — a pick saves at once (its own trigger; the strength kept), None clears all three; strength / trigger on blur
  async function pickLora(name: string) {
    const cur = cRef.current;
    if (name === (cur.lora_name ?? "")) return;
    setStrengthDraft(null);
    setTriggerDraft(null);
    await patch({ lora: name ? { name, strength: cur.lora_strength } : null }, SET_COPY.loraRefused);
  }
  async function saveStrength() {
    if (strengthDraft === null) return;
    const t = strengthDraft.trim().replace(",", ".");
    setStrengthDraft(null);
    const cur = cRef.current;
    if (!cur.lora_name) return;
    const strength = t ? Number(t) : null;
    if (strength !== null && !Number.isFinite(strength)) {
      toast({ title: SET_COPY.loraRefused, detail: KREA2_LORA_WORDS.badStrength });
      return;
    }
    if ((strength ?? 1) === (cur.lora_strength ?? 1)) return; // unchanged (blank = 1)
    await patch({ lora: { name: cur.lora_name, strength, trigger: cur.lora_trigger } }, SET_COPY.loraRefused);
  }
  async function saveTrigger() {
    if (triggerDraft === null) return;
    const t = triggerDraft.trim();
    setTriggerDraft(null);
    const cur = cRef.current;
    const own = krea2LoraOf(cur.lora_name)?.trigger ?? "";
    if (!cur.lora_name || (t || own) === (cur.lora_trigger || own)) return; // unchanged (blank = the LoRA's own)
    await patch({ lora: { name: cur.lora_name, strength: cur.lora_strength, trigger: t || null } }, SET_COPY.loraRefused);
  }

  async function setAvatarFile(files: File[]) {
    const file = files.find((f) => f.type.startsWith("image/"));
    if (!file || avatarUp) return;
    const preview = URL.createObjectURL(file);
    setAvatarUp(preview);
    try {
      const url = await uploadFile(file, { scope: { kind: "refs", characterId: cRef.current.id } });
      await patch({ avatar_url: url });
    } catch (e) {
      toast({ title: "Upload failed", detail: `${file.name}: ${errText(e)}` });
    } finally {
      setAvatarUp(null);
      URL.revokeObjectURL(preview);
    }
  }

  async function remove() {
    const cur = cRef.current;
    const p = pron(cur.gender);
    const ok = await confirmDialog({
      title: `Delete ${cur.name}?`,
      body: `${p.Her} references go with ${p.her}. ${p.Her} videos stay, without a character. Files stay in storage.`,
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
  const avatar = characterAvatar(c);
  const p = pron(c.gender);
  // K2: her LoRA as stored (a name the image no longer has is still shown, as its id)
  const lora = krea2LoraOf(c.lora_name);
  const loraName = c.lora_name ?? "";
  const showLora = !member || !!c.lora_name;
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
          <span className="l">{SET_COPY.thumbnail}</span>
          <div className="thumbrow">
            <label className="thumb" htmlFor="ch-set-avatar" title={SET_COPY.thumbnail}>
              {avatarUp ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUp} alt="" className="up" />
              ) : avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(avatar, 200)} alt="" onError={thumbFallback} />
              ) : (
                <span className="none">{c.name.slice(0, 1).toUpperCase()}</span>
              )}
            </label>
            <span className="hint">{SET_COPY.thumbnailHint}</span>
            {c.avatar_url && (
              <button type="button" className="ch-link" onClick={() => void patch({ avatar_url: null })}>
                {SET_COPY.thumbnailClear}
              </button>
            )}
            <input
              id="ch-set-avatar"
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length) void setAvatarFile(files);
              }}
            />
          </div>
        </div>

        <div className="fld">
          <span className="l">{SET_COPY.gender}</span>
          <GenderSeg value={c.gender} onChange={(gender) => void patch({ gender })} />
        </div>

        {showLora && (
          <label className="fld" data-testid="character-lora" data-lora={loraName || "none"} title={member ? TEAM_COPY.loraOwnerOnly : undefined}>
            <span className="l">{SET_COPY.lora}</span>
            <span className="lora">
              <select className="ch-field sel" aria-label="LoRA" value={loraName} disabled={member} onChange={(e) => void pickLora(e.target.value)}>
                <option value="">{SET_COPY.loraNone}</option>
                {KREA2_LORAS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
                {c.lora_name && !lora && <option value={c.lora_name}>{c.lora_name}</option>}
              </select>
              {c.lora_name && (
                <>
                  <input
                    className="ch-field str tnum"
                    aria-label={SET_COPY.loraStrength}
                    inputMode="decimal"
                    placeholder="1"
                    value={strengthDraft ?? (c.lora_strength === null ? "" : String(c.lora_strength))}
                    disabled={member}
                    onChange={(e) => setStrengthDraft(e.target.value)}
                    onBlur={() => void saveStrength()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                  <input
                    className="ch-field trg"
                    aria-label={SET_COPY.loraTrigger}
                    placeholder={lora?.trigger ?? ""}
                    value={triggerDraft ?? c.lora_trigger ?? ""}
                    maxLength={200}
                    disabled={member}
                    onChange={(e) => setTriggerDraft(e.target.value)}
                    onBlur={() => void saveTrigger()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                </>
              )}
            </span>
          </label>
        )}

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
