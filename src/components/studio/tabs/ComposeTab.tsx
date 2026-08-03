"use client";

// Compose: the simple path. Mode (t2i/i2i), prompt (+ trigger/features hint),
// negative, the i2i source + describe helpers, and output size.

import { useStudio } from "@/components/studio/useStudioState";
import { Group } from "@/components/studio/Inspector";
import SourceDrop from "@/components/studio/SourceDrop";
import { Check, Hint, Input, Label, ParamRow, Seg, Textarea } from "@/components/ui/fields";
import Button from "@/components/ui/Button";
import { Chip } from "@/components/ui/chips";
import { MAX_MP, RATIOS } from "@/lib/dims";

export default function ComposeTab() {
  const s = useStudio();
  const i2i = s.gen.imgMode === "i2i";
  const ratio = RATIOS[s.gen.ratioIdx];
  const isSquare = ratio.w === ratio.h;

  return (
    <>
      <Group title="Mode">
        <Seg
          options={[
            { value: "t2i", label: "text → image" },
            { value: "i2i", label: "image → image" },
          ] as const}
          value={s.gen.imgMode}
          onChange={(m) => {
            // i2i feeds a source latent → denoise < 1; t2i wants full denoise.
            s.setGen({ imgMode: m, denoise: m === "t2i" ? 1 : 0.85 });
          }}
        />
      </Group>

      {i2i && (
        <Group title="Source image" tag={s.img?.value ? "set" : undefined}>
          <SourceDrop label="source image" />
          {s.img?.value && (
            <>
              <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                <Button variant="ghost" size="sm" disabled={s.describing} onClick={s.describeToPrompt} title="Grok-describe the source into the prompt box for review">
                  {s.describing ? "describing…" : "Describe → prompt"}
                </Button>
                <Button variant="ghost" size="sm" disabled={s.describing || !s.canQueue} onClick={s.describeAndGenerate} title="describe, then generate immediately">
                  Describe + Generate
                </Button>
              </div>
              <Hint>
                describe uses the template&apos;s trigger prefix + features (Engine · character)
              </Hint>
            </>
          )}
        </Group>
      )}

      <Group title="Prompt">
        <Textarea
          value={s.gen.prompt}
          onChange={(e) => s.setGen({ prompt: e.target.value })}
          placeholder="what to generate…"
        />
        {(s.describePrefix || s.describeFeatures) && (
          <Hint>
            trigger: <b>{s.describePrefix.replace(/,\s*$/, "") || "—"}</b>
            {s.describeFeatures && ` · features set (${s.describeFeatures.length} chars)`}
          </Hint>
        )}
        <div style={{ marginTop: 8 }}>
          <Label>Negative prompt</Label>
          <Input
            value={s.gen.negativePrompt}
            onChange={(e) => s.setGen({ negativePrompt: e.target.value })}
            placeholder="ignored at CFG ≤ 1"
          />
        </div>
      </Group>

      <Group title="Size" tag={`${s.dims.width}×${s.dims.height}`}>
        <ParamRow
          label="Megapixels"
          value={s.gen.mp}
          min={0.25}
          max={MAX_MP}
          step={0.05}
          onChange={(v) => s.setGen({ mp: v })}
        />
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
          {RATIOS.map((r, i) => (
            <Chip
              key={r.label}
              outline
              on={s.gen.ratioIdx === i}
              onClick={() => s.setGen({ ratioIdx: i })}
              disabled={i2i && s.gen.preserveRatio && !!s.img}
            >
              {r.label}
            </Chip>
          ))}
          {!isSquare && (
            <Chip
              outline
              onClick={() => s.setGen({ portrait: !s.gen.portrait })}
              disabled={i2i && s.gen.preserveRatio && !!s.img}
              title="flip orientation"
            >
              {s.gen.portrait ? "portrait" : "landscape"}
            </Chip>
          )}
        </div>
        {i2i && (
          <div style={{ marginTop: 8 }}>
            <Check on={s.gen.preserveRatio} onChange={(v) => s.setGen({ preserveRatio: v })}>
              preserve source ratio
            </Check>
          </div>
        )}
        <Hint>
          {s.dims.width}×{s.dims.height} · {s.actualMp} MP
        </Hint>
      </Group>
    </>
  );
}
