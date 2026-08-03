"use client";

// Faceswap, rs-native and FLAT (feedback round 1): target image (the shared
// source slot), character (template quick-fill → lora/strength/trigger, all
// per-run editable), extra LoRAs, then every editable worker parameter in
// always-open groups via RsParamSurface. Same submit body as before.

import { useStudio } from "@/components/studio/useStudioState";
import { Group } from "@/components/studio/Inspector";
import SourceDrop from "@/components/studio/SourceDrop";
import RsParamSurface from "@/components/studio/RsParamSurface";
import { Input, Label, NumInput, ParamRow, Select } from "@/components/ui/fields";
import { Chip } from "@/components/ui/chips";
import { FACESWAP_EDITABLE } from "@/lib/faceswap";
import { LORAS } from "@/lib/options";
import { prettyLora } from "@/components/studio/useStudioState";

const MAX_EXTRA_LORAS = 6;
const CUSTOM = "__custom__";

const GROUP_ORDER = ["", "sampler", "mask", "detect", "resize", "composite"];
const GROUP_LABELS: Record<string, string> = {
  "": "Prompt & seed",
  sampler: "Sampler (denoise = swap strength)",
  mask: "Mask",
  detect: "Face detection",
  resize: "Resize",
  composite: "Composite",
};

export default function FaceswapTab() {
  const s = useStudio();
  const patchExtra = (id: string, next: Partial<(typeof s.fswExtras)[number]>) =>
    s.setFswExtras(s.fswExtras.map((e) => (e.id === id ? { ...e, ...next } : e)));

  return (
    <>
      <Group title="Target image" tag={s.img?.value ? "set" : undefined}>
        <SourceDrop label="target image (the face gets swapped in)" />
      </Group>

      <Group title="Character" tag={s.fswChar.lora ? "lora set" : undefined}>
        {s.templates.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            <Label>quick-fill from template</Label>
            <Select
              value={s.fswChar.charId ?? ""}
              onChange={(e) => {
                const c = s.templates.find((x) => x.id === e.target.value);
                if (c)
                  s.setFswChar({
                    lora: c.hf_url,
                    strength: Number(c.strength) || 1,
                    trigger: c.trigger,
                    charId: c.id,
                  });
                else s.setFswChar({ lora: "", strength: 1, trigger: "", charId: null });
              }}
            >
              <option value="">— fill from a template (or paste a LoRA below) —</option>
              {s.templates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <Label>Character LoRA (HF URL — empty = none)</Label>
        <Input
          className="rs-mono"
          placeholder="https://huggingface.co/…/resolve/…/lora.safetensors"
          value={s.fswChar.lora}
          onChange={(e) => s.setFswChar({ ...s.fswChar, lora: e.target.value, charId: null })}
        />
        <div style={{ marginTop: 6 }}>
          <ParamRow
            label="Strength"
            value={s.fswChar.strength}
            min={0}
            max={2}
            step={0.05}
            onChange={(v) => s.setFswChar({ ...s.fswChar, strength: v })}
          />
        </div>
        <div style={{ marginTop: 6 }}>
          <Label>Trigger word</Label>
          <Input
            placeholder="e.g. ariaof"
            value={s.fswChar.trigger}
            onChange={(e) => s.setFswChar({ ...s.fswChar, trigger: e.target.value, charId: null })}
          />
        </div>
      </Group>

      <Group
        title="Extra LoRAs"
        tag={s.fswExtras.length ? `${s.fswExtras.length}` : undefined}
      >
        {s.fswExtras.map((e) => {
          const isCustom = !(LORAS as readonly string[]).includes(e.name);
          return (
            <div
              key={e.id}
              style={{ display: "grid", gridTemplateColumns: "1fr 64px 24px", gap: 6, alignItems: "center", marginBottom: 6 }}
            >
              {isCustom ? (
                <Input
                  className="rs-mono"
                  placeholder="https://huggingface.co/…/lora.safetensors"
                  value={e.name}
                  onChange={(ev) => patchExtra(e.id, { name: ev.target.value })}
                />
              ) : (
                <Select
                  value={e.name}
                  onChange={(ev) =>
                    patchExtra(e.id, { name: ev.target.value === CUSTOM ? "" : ev.target.value })
                  }
                >
                  {LORAS.map((name) => (
                    <option key={name} value={name}>
                      {prettyLora(name)}
                    </option>
                  ))}
                  <option value={CUSTOM}>custom HF URL…</option>
                </Select>
              )}
              <NumInput value={e.strength} onValue={(v) => patchExtra(e.id, { strength: v })} min={0} max={2} step={0.05} />
              <button
                type="button"
                className="rs-chip"
                title="remove"
                onClick={() => s.setFswExtras(s.fswExtras.filter((x) => x.id !== e.id))}
              >
                ×
              </button>
            </div>
          );
        })}
        {s.fswExtras.length < MAX_EXTRA_LORAS && (
          <Chip
            outline
            onClick={() =>
              s.setFswExtras([
                ...s.fswExtras,
                { id: crypto.randomUUID(), name: LORAS[0], strength: 1 },
              ])
            }
          >
            + add
          </Chip>
        )}
      </Group>

      <RsParamSurface
        spec={FACESWAP_EDITABLE}
        overrides={s.fswOverrides}
        onOverrides={s.setFswOverrides}
        groupOrder={GROUP_ORDER}
        groupLabels={GROUP_LABELS}
      />
    </>
  );
}
