"use client";

// Engine: the full parameter surface — never hidden, one click away.
// Param table (design's 3-col rows), sampler/scheduler, seed, the character
// block (custom LoRA + trigger + features that templates capture), the baked
// LoRA chain, and the sigma chart.

import { useState } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import { Group } from "@/components/studio/Inspector";
import { Hint, Input, Label, NumInput, ParamRow, Select, Textarea } from "@/components/ui/fields";
import Button from "@/components/ui/Button";
import { Chip } from "@/components/ui/chips";
import SigmaChart from "@/components/SigmaChart";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS, LORAS } from "@/lib/options";
import { prettyLora } from "@/components/studio/useStudioState";

export default function EngineTab() {
  const s = useStudio();
  const [showSigmas, setShowSigmas] = useState(false);

  return (
    <>
      <Group title="Params">
        <ParamRow label="Steps" value={s.gen.steps} min={1} max={30} onChange={(v) => s.setGen({ steps: Math.round(v) })} />
        <ParamRow label="CFG" value={s.gen.cfg} min={0} max={30} step={0.1} onChange={(v) => s.setGen({ cfg: v })} />
        <ParamRow label="Denoise" value={s.gen.denoise} min={0} max={1} step={0.01} onChange={(v) => s.setGen({ denoise: v })} />
        <ParamRow label="Turbo LoRA" value={s.gen.turboLoraStrength} min={0} max={1.5} step={0.05} onChange={(v) => s.setGen({ turboLoraStrength: v })} />
        <div className="rs-two" style={{ marginTop: 8 }}>
          <div>
            <Label>Sampler</Label>
            <Select value={s.gen.sampler} onChange={(e) => s.setGen({ sampler: e.target.value })}>
              {KSAMPLER_SAMPLERS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Scheduler</Label>
            <Select value={s.gen.scheduler} onChange={(e) => s.setGen({ scheduler: e.target.value })}>
              {KSAMPLER_SCHEDULERS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "flex-end", marginTop: 8 }}>
          <div style={{ flex: 1 }}>
            <Label>Seed</Label>
            <Input
              className="rs-mono"
              value={String(s.gen.seed)}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) s.setGen({ seed: Math.trunc(n) });
                else if (e.target.value === "-" || e.target.value === "") s.setGen({ seed: -1 });
              }}
            />
          </div>
          <Button variant="ghost" size="sm" onClick={() => s.setGen({ seed: -1 })} title="-1 = random each run">
            ↻ Random
          </Button>
        </div>
      </Group>

      <Group title="Character" tag={s.customLora ? "lora set" : undefined}>
        <Label>Custom LoRA (Hugging Face URL)</Label>
        <Input
          className="rs-mono"
          value={s.customLora}
          onChange={(e) => s.setCustomLora(e.target.value)}
          placeholder="https://huggingface.co/…/….safetensors"
        />
        <div style={{ marginTop: 6 }}>
          <ParamRow label="Strength" value={s.customLoraStrength} min={0} max={2} step={0.05} onChange={s.setCustomLoraStrength} />
        </div>
        <div style={{ marginTop: 8 }}>
          <Label>Trigger prefix</Label>
          <Input value={s.describePrefix} onChange={(e) => s.setDescribePrefix(e.target.value)} placeholder="aria, " />
        </div>
        <div style={{ marginTop: 8 }}>
          <Label>Features (describe + bulk captions)</Label>
          <Textarea
            value={s.describeFeatures}
            onChange={(e) => s.setDescribeFeatures(e.target.value)}
            placeholder="hair, body, distinguishing features…"
          />
        </div>
        <Hint>
          these four fields are what the template chip quick-fills — save the whole recipe from the
          top bar
        </Hint>
      </Group>

      <Group title="LoRA chain" tag={s.loras.length ? `${s.loras.length}` : undefined}>
        {s.loras.map((l) => (
          <div key={l.id} style={{ display: "grid", gridTemplateColumns: "1fr 64px 24px", gap: 6, alignItems: "center", marginBottom: 6 }}>
            <Select value={l.name} onChange={(e) => s.updateLora(l.id, { name: e.target.value })}>
              {LORAS.map((name) => (
                <option key={name} value={name}>
                  {prettyLora(name)}
                </option>
              ))}
            </Select>
            <NumInput value={l.strength} onValue={(v) => s.updateLora(l.id, { strength: v })} min={0} max={2} step={0.05} />
            <button
              type="button"
              className="rs-chip"
              title="remove"
              onClick={() => s.removeLora(l.id)}
            >
              ×
            </button>
          </div>
        ))}
        <div style={{ display: "flex", gap: 6 }}>
          <Chip outline onClick={s.addLora}>
            + add
          </Chip>
          <Chip outline onClick={s.applyTestStack} title="dev preset: realism/bypass/NSFW/hina">
            test stack
          </Chip>
        </div>
      </Group>

      <Group title="Sigmas">
        <Chip outline on={showSigmas} onClick={() => setShowSigmas((v) => !v)}>
          {showSigmas ? "hide curve" : `show curve · ${s.gen.scheduler} × ${s.gen.steps}`}
        </Chip>
        {showSigmas && (
          <div style={{ marginTop: 8 }}>
            <SigmaChart scheduler={s.gen.scheduler} steps={s.gen.steps} />
          </div>
        )}
      </Group>
    </>
  );
}
