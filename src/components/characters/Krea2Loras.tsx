"use client";

// The character page's "Krea 2 LoRAs" section (K2, 2026-12-06): her trigger word and ordered chain of
// Hugging Face /resolve/.../*.safetensors LoRAs, stored in characters.settings.krea2.
// Mirrors HerLook.tsx: saves `krea2` alone (preserving body, look, ct_model, and video defaults).

import { useMemo, useState } from "react";
import { updateCharacter, type CharacterWithAssets } from "@/lib/characters";
import {
  KREA2_DEFAULT_STRENGTH,
  KREA2_KNOWN_LORAS,
  KREA2_MAX_LORAS,
  KREA2_STRENGTH_MAX,
  KREA2_STRENGTH_MIN,
  blobToResolveUrl,
  checkKrea2Config,
  loraLabelOf,
  readKrea2Config,
  validateKrea2LoraUrl,
} from "@/lib/krea2/loras";
import { readStoredLook } from "@/lib/characterSwap/look";
import { krea2CharacterTraits } from "@/lib/krea2/template";
import { toast } from "@/components/ui/feedback";

type LoraDraft = { url: string; strength: string };
type Draft = { trigger: string; details: string; loras: LoraDraft[] };

const toDraft = (c: CharacterWithAssets): Draft => {
  const cfg = readKrea2Config(c.settings?.krea2);
  return {
    trigger: cfg?.trigger ?? "",
    details: cfg?.details ?? "",
    loras: (cfg?.loras ?? []).map((l) => ({ url: l.url, strength: String(l.strength) })),
  };
};

const sameDraft = (a: Draft, b: Draft): boolean =>
  a.trigger.trim() === b.trigger.trim() &&
  a.details.trim() === b.details.trim() &&
  a.loras.length === b.loras.length &&
  a.loras.every((x, i) => x.url.trim() === b.loras[i].url.trim() && Number(x.strength) === Number(b.loras[i].strength));

export default function Krea2Loras({
  c,
  phone,
  onSaved,
}: {
  c: CharacterWithAssets;
  phone: boolean;
  onSaved: (next: CharacterWithAssets) => void;
}) {
  const base = useMemo(() => toDraft(c), [c]);
  const [draft, setDraft] = useState<Draft>(base);
  const [saving, setSaving] = useState(false);
  const [seen, setSeen] = useState<Draft>(base);
  if (seen !== base) {
    setSeen(base);
    if (sameDraft(draft, seen)) setDraft(base);
  }
  const dirty = !sameDraft(draft, base);
  const savedCfg = useMemo(() => readKrea2Config(c.settings?.krea2), [c.settings?.krea2]);
  const inheritedTraits = useMemo(() => krea2CharacterTraits(readStoredLook(c.settings?.look), null), [c.settings?.look]);

  const setLora = (i: number, patch: Partial<LoraDraft>) =>
    setDraft((d) => ({ ...d, loras: d.loras.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));

  const removeLora = (i: number) =>
    setDraft((d) => ({ ...d, loras: d.loras.filter((_, k) => k !== i) }));

  const moveLora = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const j = i + dir;
      if (j < 0 || j >= d.loras.length) return d;
      const next = [...d.loras];
      [next[i], next[j]] = [next[j], next[i]];
      return { ...d, loras: next };
    });

  const addEmptyLora = () => {
    if (draft.loras.length >= KREA2_MAX_LORAS) return;
    setDraft((d) => ({ ...d, loras: [...d.loras, { url: "", strength: String(KREA2_DEFAULT_STRENGTH) }] }));
  };

  const addPreset = (presetId: string) => {
    const preset = KREA2_KNOWN_LORAS.find((p) => p.id === presetId);
    if (!preset || draft.loras.length >= KREA2_MAX_LORAS) return;
    setDraft((d) => ({
      ...d,
      trigger: d.trigger.trim() ? d.trigger : preset.trigger,
      loras: [...d.loras, { url: preset.url, strength: String(KREA2_DEFAULT_STRENGTH) }],
    }));
  };

  const save = async () => {
    const nonEmpty = draft.loras
      .filter((l) => l.url.trim())
      .map((l) => ({ url: l.url.trim(), strength: l.strength.trim() === "" ? KREA2_DEFAULT_STRENGTH : Number(l.strength) }));
    const checked = checkKrea2Config({ trigger: draft.trigger.trim(), details: draft.details.trim(), loras: nonEmpty });
    if (!checked.ok) return toast({ kind: "err", title: "Not saved", detail: checked.error });
    setSaving(true);
    try {
      const s = c.settings ?? {};
      const next = await updateCharacter(c.id, {
        settings: {
          ...(s.resolution ? { resolution: s.resolution } : {}),
          ...(s.ratio ? { ratio: s.ratio } : {}),
          ...(s.describe !== undefined ? { describe: s.describe } : {}),
          krea2: checked.config,
        },
      });
      onSaved(next);
      toast({
        kind: "ok",
        title: checked.config ? "Krea 2 LoRAs saved" : "Krea 2 LoRAs cleared",
        detail: checked.config
          ? `${checked.config.loras.length} LoRA${checked.config.loras.length === 1 ? "" : "s"} ready for Studio → Custom → Krea 2.`
          : "No Krea 2 LoRAs set for this character.",
      });
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  const summary = savedCfg?.loras.length
    ? `${savedCfg.loras.map((l) => `${loraLabelOf(l.url)} (${l.strength})`).join(" → ")}${savedCfg.trigger ? ` · trigger "${savedCfg.trigger}"` : ""}`
    : "None set yet — add a Hugging Face /resolve/ .safetensors LoRA to run her in Studio → Krea 2";

  return (
    <section className="ch-sec ch-krea2" aria-label="Krea 2 LoRAs" data-testid="character-krea2">
      <div className="ch-sech">
        <span className="t">Krea 2 LoRAs</span>
        <span className="s">{summary}</span>
        <span className="sp" />
        {dirty ? (
          <>
            <button type="button" className="ch-libadd" disabled={saving} onClick={() => setDraft(base)}>
              Put it back
            </button>
            <button type="button" className="ch-libadd on" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save"}
            </button>
          </>
        ) : null}
      </div>

      <div className={phone ? "ch-k2-top one" : "ch-k2-top"}>
        <label className="ch-lookf ch-k2-trig">
          <span className="l">
            Trigger word <span className="faint">prepended to the Krea 2 prompt</span>
          </span>
          <input
            type="text"
            className="ch-field"
            value={draft.trigger}
            placeholder="e.g. aria, or elena,"
            spellCheck={false}
            onChange={(e) => setDraft((d) => ({ ...d, trigger: e.target.value }))}
          />
        </label>

        <div className="ch-k2-preset">
          <span className="l">
            Quick add <span className="faint">from krea2-final</span>
          </span>
          <div className="ch-k2-pbar">
            <select
              className="ch-field ch-k2-sel"
              aria-label="Add a preset Krea 2 LoRA"
              value=""
              disabled={draft.loras.length >= KREA2_MAX_LORAS}
              onChange={(e) => {
                if (e.target.value) addPreset(e.target.value);
              }}
            >
              <option value="">Pick a known checkpoint…</option>
              {KREA2_KNOWN_LORAS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.trigger})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ch-libadd"
              disabled={draft.loras.length >= KREA2_MAX_LORAS}
              onClick={addEmptyLora}
            >
              + Custom HF link
            </button>
          </div>
        </div>
      </div>

      <label className="ch-lookf" style={{ marginTop: 10 }}>
        <span className="l">
          Character details <span className="faint">mandatory traits injected into Krea 2&apos;s Qwen3.8 Flash metaprompt (overrides Image 1&apos;s person)</span>
        </span>
        <textarea
          className="ch-field ta"
          rows={2}
          value={draft.details}
          placeholder="e.g. huge, very large full natural breasts, narrow waist, curvy hips"
          onChange={(e) => setDraft((d) => ({ ...d, details: e.target.value }))}
        />
        {inheritedTraits.length > 0 ? (
          <span className="faint" style={{ fontSize: 11.5, marginTop: 2 }}>
            Also auto-included from Her look: {inheritedTraits.join(" · ")}
          </span>
        ) : null}
      </label>

      {draft.loras.length > 0 ? (
        <div className="ch-k2-list">
          {draft.loras.map((l, i) => {
            const trimmed = l.url.trim();
            const check = trimmed ? validateKrea2LoraUrl(trimmed) : null;
            const fixUrl = trimmed && check && !check.ok ? blobToResolveUrl(trimmed) : null;
            return (
              <div key={i} className="ch-k2-row">
                <span className="ch-k2-idx">#{i + 1}</span>
                <div className="ch-k2-urlwrap">
                  <input
                    type="url"
                    className={`ch-field ch-k2-url${check && !check.ok ? " bad" : ""}`}
                    value={l.url}
                    placeholder="https://huggingface.co/<owner>/<repo>/resolve/main/<file>.safetensors"
                    spellCheck={false}
                    onChange={(e) => setLora(i, { url: e.target.value })}
                  />
                  {check && !check.ok ? (
                    <span className="ch-k2-err">
                      {check.error}
                      {fixUrl ? (
                        <>
                          {" "}
                          <button type="button" className="ch-k2-fix" onClick={() => setLora(i, { url: fixUrl })}>
                            Convert to /resolve/
                          </button>
                        </>
                      ) : null}
                    </span>
                  ) : trimmed ? (
                    <span className="ch-k2-ok">{loraLabelOf(trimmed)}</span>
                  ) : null}
                </div>
                <label className="ch-k2-str" title="LoRA strength (-5 to 5)">
                  <span className="faint">Str</span>
                  <input
                    type="number"
                    className="ch-field"
                    min={KREA2_STRENGTH_MIN}
                    max={KREA2_STRENGTH_MAX}
                    step={0.05}
                    value={l.strength}
                    onChange={(e) => setLora(i, { strength: e.target.value })}
                  />
                </label>
                <div className="ch-k2-acts">
                  {draft.loras.length > 1 ? (
                    <>
                      <button type="button" className="ch-k2-btn" disabled={i === 0} title="Move up" onClick={() => moveLora(i, -1)}>
                        ↑
                      </button>
                      <button
                        type="button"
                        className="ch-k2-btn"
                        disabled={i === draft.loras.length - 1}
                        title="Move down"
                        onClick={() => moveLora(i, 1)}
                      >
                        ↓
                      </button>
                    </>
                  ) : null}
                  <button type="button" className="ch-k2-btn rm" title="Remove LoRA" onClick={() => removeLora(i)}>
                    ×
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="ch-k2-empty">
          No LoRAs configured yet. Pick a checkpoint above or click <b>+ Custom HF link</b> to paste any Hugging Face{" "}
          <code>/resolve/…/*.safetensors</code> URL. Multiple LoRAs chain in order.
        </p>
      )}
    </section>
  );
}
