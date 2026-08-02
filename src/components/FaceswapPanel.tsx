"use client";

import { FACESWAP_EDITABLE } from "@/lib/faceswap";
import { LORAS } from "@/lib/options";
import ParamSurface from "@/components/ParamSurface";

// The faceswap tab's controls (Phase N; Phase B retired characters). Full
// surface by request: every editable worker parameter is shown via the shared
// ParamSurface; a TEMPLATE quick-fill mirrors the i2i describe panel (fills
// LoRA/strength/trigger, everything stays per-run editable).

export type FaceswapCharacter = {
  lora: string; // HF .safetensors URL ("" = no character LoRA)
  strength: number;
  trigger: string;
  charId: string | null; // selected template id, null = manual
};

// Extra LoRAs chained between turbo and the character (worker supports any
// count). name = a baked krea/ LoRA or a custom HF URL.
export type FswExtraLora = {
  id: string;
  name: string;
  strength: number;
};

const MAX_EXTRA_LORAS = 6;
const CUSTOM = "__custom__";

type TemplateOption = {
  id: string;
  name: string;
  hf_url: string;
  trigger: string;
  strength: number;
};

type Props = {
  templates: TemplateOption[];
  char: FaceswapCharacter;
  onChar: (next: FaceswapCharacter) => void;
  extras: FswExtraLora[];
  onExtras: (next: FswExtraLora[]) => void;
  overrides: Record<string, unknown>;
  onOverrides: (next: Record<string, unknown>) => void;
};

const GROUP_ORDER = ["", "sampler", "mask", "detect", "resize", "composite"];
const GROUP_LABELS: Record<string, string> = {
  "": "Prompt & seed",
  sampler: "Sampler (denoise = swap strength)",
  mask: "Mask",
  detect: "Face detection",
  resize: "Resize",
  composite: "Composite",
};

export default function FaceswapPanel({
  templates,
  char,
  onChar,
  extras,
  onExtras,
  overrides,
  onOverrides,
}: Props) {
  const patchExtra = (id: string, next: Partial<FswExtraLora>) =>
    onExtras(extras.map((e) => (e.id === id ? { ...e, ...next } : e)));

  return (
    <>
      <div className="field describe-panel">
        <label>Character</label>
        {templates.length > 0 && (
          <select
            value={char.charId ?? ""}
            onChange={(e) => {
              const c = templates.find((x) => x.id === e.target.value);
              if (c) {
                onChar({ lora: c.hf_url, strength: Number(c.strength) || 1, trigger: c.trigger, charId: c.id });
              } else {
                onChar({ lora: "", strength: 1, trigger: "", charId: null });
              }
            }}
          >
            <option value="">— fill from a template (or paste a LoRA below) —</option>
            {templates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <div className="url-row">
          <input
            type="text"
            placeholder="huggingface.co/…/resolve/…/lora.safetensors (empty = no character LoRA)"
            value={char.lora}
            onChange={(e) => onChar({ ...char, lora: e.target.value, charId: null })}
          />
          <input
            type="number"
            step={0.05}
            value={char.strength}
            title="character LoRA strength"
            onChange={(e) => onChar({ ...char, strength: Number(e.target.value) })}
          />
        </div>
        <div className="url-row">
          <input
            type="text"
            placeholder="trigger word (e.g. ariaof)"
            value={char.trigger}
            onChange={(e) => onChar({ ...char, trigger: e.target.value, charId: null })}
          />
        </div>
      </div>

      <div className="field">
        <label>
          Extra LoRAs
          <span className="dims-readout">chained before the character</span>
        </label>
        {extras.map((e) => {
          const isCustom = !(LORAS as readonly string[]).includes(e.name);
          return (
            <div className="url-row" key={e.id}>
              <select
                value={isCustom ? CUSTOM : e.name}
                onChange={(ev) =>
                  patchExtra(e.id, { name: ev.target.value === CUSTOM ? "" : ev.target.value })
                }
              >
                {LORAS.map((name) => (
                  <option key={name} value={name}>
                    {name.replace(/^krea\//, "").replace(/\.safetensors$/, "")}
                  </option>
                ))}
                <option value={CUSTOM}>custom HF URL…</option>
              </select>
              {isCustom && (
                <input
                  type="text"
                  placeholder="huggingface.co/…/resolve/…/lora.safetensors"
                  value={e.name}
                  onChange={(ev) => patchExtra(e.id, { name: ev.target.value })}
                />
              )}
              <input
                type="number"
                step={0.05}
                value={e.strength}
                title="LoRA strength"
                onChange={(ev) => patchExtra(e.id, { strength: Number(ev.target.value) })}
              />
              <button
                type="button"
                className="add-lora"
                onClick={() => onExtras(extras.filter((x) => x.id !== e.id))}
              >
                ×
              </button>
            </div>
          );
        })}
        {extras.length < MAX_EXTRA_LORAS && (
          <button
            type="button"
            className="add-lora"
            onClick={() =>
              onExtras([
                ...extras,
                { id: crypto.randomUUID(), name: LORAS[0], strength: 1 },
              ])
            }
          >
            + Add LoRA
          </button>
        )}
      </div>

      <ParamSurface
        spec={FACESWAP_EDITABLE}
        overrides={overrides}
        onOverrides={onOverrides}
        groupOrder={GROUP_ORDER}
        groupLabels={GROUP_LABELS}
      />
    </>
  );
}
