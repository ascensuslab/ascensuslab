"use client";

// Face detailer: an optional second masked KSampler pass over the detected
// face, with its OWN LoRA/prompt/params (can differ from the main pass —
// that's the point). Rides i2i only (server contract) — the tab stays
// visible in t2i with a gate note, per the redesign mapping.

import { useStudio } from "@/components/studio/useStudioState";
import { Group } from "@/components/studio/Inspector";
import { Check, Hint, Input, Label, ParamRow, Seg, Select } from "@/components/ui/fields";
import { Banner } from "@/components/ui/feedback";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS } from "@/lib/options";

export default function DetailerTab() {
  const s = useStudio();
  const gated = s.gen.imgMode !== "i2i";

  return (
    <>
      {gated && (
        <div className="rs-group">
          <Banner>
            the face pass rides image → image only — switch Compose to i2i (and add a source) to
            arm it
          </Banner>
        </div>
      )}
      <Group title="Face detailer" tag={s.dt.on && !gated ? "on" : undefined}>
        <Check on={s.dt.on} onChange={(v) => s.setDt({ on: v })}>
          run a face pass on the result
        </Check>
      </Group>

      {s.dt.on && (
        <>
          <Group title="Face prompt">
            <Input
              value={s.dt.prompt}
              onChange={(e) => s.setDt({ prompt: e.target.value })}
              placeholder="empty = the main prompt"
            />
          </Group>

          <Group title="Detailer LoRA">
            <Seg
              options={[
                { value: "same", label: "same as gen" },
                { value: "custom", label: "different" },
                { value: "none", label: "none" },
              ] as const}
              value={s.dt.loraMode}
              onChange={(v) => s.setDt({ loraMode: v })}
            />
            {s.dt.loraMode === "custom" && (
              <div className="rs-sub">
                <Label>LoRA URL (Hugging Face)</Label>
                <Input
                  className="rs-mono"
                  value={s.dt.loraUrl}
                  onChange={(e) => s.setDt({ loraUrl: e.target.value })}
                  placeholder="https://huggingface.co/…/….safetensors"
                />
                {s.templates.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <Label>quick-fill from template</Label>
                    <Select
                      value=""
                      onChange={(e) => {
                        const t = s.templates.find((x) => x.id === e.target.value);
                        if (t) s.setDt({ loraUrl: t.hf_url, loraStrength: Number(t.strength) || 1 });
                      }}
                    >
                      <option value="">pick…</option>
                      {s.templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <ParamRow label="Strength" value={s.dt.loraStrength} min={0} max={2} step={0.05} onChange={(v) => s.setDt({ loraStrength: v })} />
              </div>
            )}
            {s.dt.loraMode === "same" && (
              <Hint>reuses the generation&apos;s character LoRA{s.customLora ? "" : " — none set yet (Engine · character)"}</Hint>
            )}
          </Group>

          <Group title="Face pass params">
            <ParamRow label="Steps" value={s.dt.steps} min={1} max={30} onChange={(v) => s.setDt({ steps: Math.round(v) })} />
            <ParamRow label="CFG" value={s.dt.cfg} min={0} max={30} step={0.1} onChange={(v) => s.setDt({ cfg: v })} />
            <ParamRow label="Denoise" value={s.dt.denoise} min={0} max={1} step={0.01} onChange={(v) => s.setDt({ denoise: v })} />
            <div className="rs-two" style={{ marginTop: 8 }}>
              <div>
                <Label>Sampler</Label>
                <Select value={s.dt.sampler} onChange={(e) => s.setDt({ sampler: e.target.value })}>
                  {KSAMPLER_SAMPLERS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Scheduler</Label>
                <Select value={s.dt.scheduler} onChange={(e) => s.setDt({ scheduler: e.target.value })}>
                  {KSAMPLER_SCHEDULERS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </Select>
              </div>
            </div>
            <div style={{ marginTop: 8 }}>
              <Label>Seed (−1 = random)</Label>
              <Input
                className="rs-mono"
                value={String(s.dt.seed)}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) s.setDt({ seed: Math.trunc(n) });
                  else if (e.target.value === "-" || e.target.value === "") s.setDt({ seed: -1 });
                }}
              />
            </div>
          </Group>

          <Group title="Mask & crop">
            <ParamRow label="Expand px" value={s.dt.expand} min={0} max={128} onChange={(v) => s.setDt({ expand: Math.round(v) })} />
            <ParamRow label="Blur px" value={s.dt.blur} min={0} max={128} onChange={(v) => s.setDt({ blur: Math.round(v) })} />
            <ParamRow label="Face MP" value={s.dt.mp} min={0.25} max={4} step={0.05} onChange={(v) => s.setDt({ mp: v })} />
          </Group>
        </>
      )}
    </>
  );
}
