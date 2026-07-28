"use client";

import { FACESWAP_EDITABLE } from "@/lib/faceswap";
import ParamSurface from "@/components/ParamSurface";

// The faceswap tab's controls (Phase N). Full surface by request: every
// editable worker parameter is shown via the shared ParamSurface; character
// selection mirrors the i2i describe panel (saved characters fill the fields,
// everything stays per-run editable).

export type FaceswapCharacter = {
  lora: string; // HF .safetensors URL ("" = no character LoRA)
  strength: number;
  trigger: string;
  charId: string | null; // selected saved character, null = manual
};

type SavedCharacter = {
  id: string;
  name: string;
  hf_url: string;
  trigger: string;
  strength: number;
};

type Props = {
  characters: SavedCharacter[];
  char: FaceswapCharacter;
  onChar: (next: FaceswapCharacter) => void;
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

export default function FaceswapPanel({ characters, char, onChar, overrides, onOverrides }: Props) {
  return (
    <>
      <div className="field describe-panel">
        <label>Character</label>
        {characters.length > 0 && (
          <select
            value={char.charId ?? ""}
            onChange={(e) => {
              const c = characters.find((x) => x.id === e.target.value);
              if (c) {
                onChar({ lora: c.hf_url, strength: Number(c.strength) || 1, trigger: c.trigger, charId: c.id });
              } else {
                onChar({ lora: "", strength: 1, trigger: "", charId: null });
              }
            }}
          >
            <option value="">— pick a character (or paste a LoRA below) —</option>
            {characters.map((c) => (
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
