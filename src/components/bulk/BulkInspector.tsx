"use client";

// Bulk inspector: Compose (character summary · prompt guidance override ·
// size · run knobs) + Engine (per-batch overrides seeded by the template —
// untouched fields inherit; Phase V).

import { useBulk, MAX_REPEATS, type BulkInspTab } from "@/components/bulk/useBulkStaging";
import { BulkCarouselTab } from "@/components/bulk/BulkCarouselTab";
import { Group } from "@/components/studio/Inspector";
import Tabs from "@/components/ui/Tabs";
import { Chip } from "@/components/ui/chips";
import { Hint, Input, Label, ParamRow, Select, Seg, Textarea } from "@/components/ui/fields";
import { MAX_MP, RATIOS } from "@/lib/dims";
import { BULK_DEFAULT_DENOISE } from "@/lib/bulk-defaults";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS } from "@/lib/options";
import { VIDEO_PRESETS, VIDEO_FPS } from "@/lib/video-presets";
import { SKY_MAX_SECONDS } from "@/lib/video-submit";

function ComposeTab() {
  const s = useBulk();
  const t = s.selectedTemplate;
  const effSteps = s.ov.steps ?? t?.steps;
  const effCfg = s.ov.cfg ?? t?.cfg;
  const effSampler = s.ov.sampler ?? t?.sampler;

  return (
    <>
      <Group title="Character" tag={t ? "from template" : undefined}>
        {t ? (
          <>
            <div className="rs-tplsum">
              <span className="m">
                <span className="nm">{t.name}</span>
                <span className="mt">
                  {t.trigger} · {t.hf_url.split("/").pop()} ×{Number(t.strength)} · turbo ×
                  {Number(t.turbo_lora_strength)}
                </span>
              </span>
            </div>
            <Hint>Change it in the top-bar chip — it quick-fills every field below.</Hint>
          </>
        ) : (
          <Hint>
            Pick a template in the top-bar chip. A template is a character plus its tuned
            settings — bulk runs from it.
          </Hint>
        )}
      </Group>

      <Group title="Prompt" tag={s.features.trim() ? "overridden" : undefined}>
        <Label>Caption guidance — overrides the template for this batch only</Label>
        <Textarea
          value={s.features}
          placeholder={t?.features || "character features for the captioner…"}
          rows={3}
          onChange={(e) => s.setFeatures(e.target.value)}
        />
        <Hint>
          {t?.trigger ? (
            <>
              prefix <span className="rs-mono">{t.trigger}</span> ·{" "}
            </>
          ) : null}
          Grok captions each source with this guidance; empty inherits the template&apos;s
          features.
        </Hint>
      </Group>

      <Group title="Size">
        <ParamRow label="Megapixels" value={s.mp} min={0.25} max={MAX_MP} step={0.05} onChange={s.setMp} />
        <div style={{ marginTop: 8 }}>
          <Label>Aspect ratio</Label>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {RATIOS.map((r, i) => (
              <Chip
                key={r.label}
                outline
                on={s.aspect === "3:4" && s.ratioIdx === i}
                onClick={() => {
                  s.setAspect("3:4");
                  s.setRatioIdx(i);
                }}
              >
                {r.label}
              </Chip>
            ))}
            <Chip
              outline
              on={s.aspect === "source"}
              title="every image keeps its own aspect ratio at the target megapixels"
              onClick={() => s.setAspect("source")}
            >
              source
            </Chip>
          </div>
        </div>
        {s.aspect === "3:4" && (
          <div style={{ marginTop: 8 }}>
            <Label>Orientation</Label>
            <Seg
              options={[
                { value: "portrait" as const, label: "portrait" },
                { value: "landscape" as const, label: "landscape" },
              ]}
              value={s.portrait ? "portrait" : "landscape"}
              onChange={(v) => s.setPortrait(v === "portrait")}
            />
          </div>
        )}
        <div className="rs-derived">
          {s.aspect === "source"
            ? `→ source aspect · ~${s.mp.toFixed(2)} MP`
            : `→ ${s.fixedDims.width} × ${s.fixedDims.height} · ${s.mp.toFixed(2)} MP`}
        </div>
      </Group>

      <Group title="Run">
        <ParamRow label="Denoise" value={s.denoise} min={0.05} max={1} step={0.01} onChange={s.setDenoise} />
        <Hint>
          {s.denoise === BULK_DEFAULT_DENOISE ? (
            <>
              <b>calibrated</b> · how far each image moves from its source — higher = more the
              character, less the original
            </>
          ) : (
            "how far each image moves from its source — higher = more the character, less the original"
          )}
        </Hint>
        <div style={{ marginTop: 8 }}>
          <Label>Repeats per source</Label>
          <div className="rs-count">
            <button type="button" disabled={s.repeats <= 1} onClick={() => s.setRepeats(s.repeats - 1)}>
              −
            </button>
            <span className="v">{s.repeats}</span>
            <button
              type="button"
              disabled={s.repeats >= MAX_REPEATS}
              onClick={() => s.setRepeats(s.repeats + 1)}
            >
              +
            </button>
            <span className="lbl">each repeat is an independent submit with a fresh seed</span>
          </div>
        </div>
      </Group>

      {t && (
        <Group
          title="Engine"
          tag={
            changedCount(s.ov) > 0
              ? `${changedCount(s.ov)} overridden`
              : effSteps != null
                ? `${effSteps} · ${effCfg} · ${effSampler}`
                : undefined
          }
        >
          <Hint>
            Inherited from the template. Open the Engine tab to override for this batch only.
          </Hint>
        </Group>
      )}
    </>
  );
}

function changedCount(ov: {
  steps: number | null;
  cfg: number | null;
  sampler: string | null;
  scheduler: string | null;
  turbo: number | null;
}): number {
  return [ov.steps, ov.cfg, ov.sampler, ov.scheduler, ov.turbo].filter((v) => v != null).length;
}

// Addendum 05 rule: an override is NEVER silent — a changed row shows a dot,
// full-ink label, ink-bordered input, and "template n · revert" underneath.
function OvParam({
  label,
  tplValue,
  value,
  ov,
  min,
  max,
  step,
  onChange,
  onRevert,
}: {
  label: string;
  tplValue: number;
  value: number;
  ov: boolean;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  onRevert: () => void;
}) {
  return (
    <div className={ov ? "rs-ovrow" : undefined}>
      <ParamRow label={label} value={value} min={min} max={max} step={step} onChange={onChange} />
      {ov && (
        <div className="rs-ovrevert">
          <span>template {tplValue}</span>
          <button type="button" onClick={onRevert}>
            revert
          </button>
        </div>
      )}
    </div>
  );
}

function EngineTab() {
  const s = useBulk();
  const t = s.selectedTemplate;
  if (!t) {
    return <Hint>Pick a template first — engine overrides start from its tuned values.</Hint>;
  }
  const changed = [s.ov.steps, s.ov.cfg, s.ov.sampler, s.ov.scheduler, s.ov.turbo].filter(
    (v) => v != null,
  ).length;
  const resetAll = () =>
    s.setOv({ steps: null, cfg: null, sampler: null, scheduler: null, turbo: null });
  return (
    <>
      {changed > 0 && (
        <div className="rs-ovhead">
          <span>
            {changed} parameter{changed === 1 ? "" : "s"} overridden
          </span>
          <Chip outline onClick={resetAll}>
            reset all
          </Chip>
        </div>
      )}
      <Group title="Sampling" tag={changed > 0 ? undefined : "template"}>
        <OvParam
          label="Steps"
          tplValue={t.steps}
          value={s.ov.steps ?? t.steps}
          ov={s.ov.steps != null}
          min={1}
          max={30}
          step={1}
          onChange={(v) => s.setOv({ ...s.ov, steps: Math.round(v) })}
          onRevert={() => s.setOv({ ...s.ov, steps: null })}
        />
        <OvParam
          label="CFG"
          tplValue={Number(t.cfg)}
          value={s.ov.cfg ?? Number(t.cfg)}
          ov={s.ov.cfg != null}
          min={0}
          max={30}
          step={0.1}
          onChange={(v) => s.setOv({ ...s.ov, cfg: v })}
          onRevert={() => s.setOv({ ...s.ov, cfg: null })}
        />
        <OvParam
          label="Turbo LoRA"
          tplValue={Number(t.turbo_lora_strength)}
          value={s.ov.turbo ?? Number(t.turbo_lora_strength)}
          ov={s.ov.turbo != null}
          min={0}
          max={1.5}
          step={0.05}
          onChange={(v) => s.setOv({ ...s.ov, turbo: v })}
          onRevert={() => s.setOv({ ...s.ov, turbo: null })}
        />
        <div className="rs-two" style={{ marginTop: 8 }}>
          <div>
            <Label>{s.ov.sampler != null ? "● Sampler" : "Sampler"}</Label>
            <Select
              value={s.ov.sampler ?? t.sampler}
              style={s.ov.sampler != null ? { borderColor: "var(--rs-text)" } : undefined}
              onChange={(e) => s.setOv({ ...s.ov, sampler: e.target.value })}
            >
              {KSAMPLER_SAMPLERS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Select>
            {s.ov.sampler != null && (
              <div className="rs-ovrevert" style={{ marginLeft: 0 }}>
                <span>template {t.sampler}</span>
                <button type="button" onClick={() => s.setOv({ ...s.ov, sampler: null })}>
                  revert
                </button>
              </div>
            )}
          </div>
          <div>
            <Label>{s.ov.scheduler != null ? "● Scheduler" : "Scheduler"}</Label>
            <Select
              value={s.ov.scheduler ?? t.scheduler}
              style={s.ov.scheduler != null ? { borderColor: "var(--rs-text)" } : undefined}
              onChange={(e) => s.setOv({ ...s.ov, scheduler: e.target.value })}
            >
              {KSAMPLER_SCHEDULERS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Select>
            {s.ov.scheduler != null && (
              <div className="rs-ovrevert" style={{ marginLeft: 0 }}>
                <span>template {t.scheduler}</span>
                <button type="button" onClick={() => s.setOv({ ...s.ov, scheduler: null })}>
                  revert
                </button>
              </div>
            )}
          </div>
        </div>
        <Hint>
          Applies to this batch only — the template itself is untouched. LoRA and trigger{" "}
          <b>come from the template — not overridable</b>.
        </Hint>
      </Group>
    </>
  );
}

// Videos mode (Phase Z6): SKY pair batches. Resolution/fps are PER PAIR (set
// on each row; this panel only holds the defaults new pairs start from) — the
// WAN character LoRA and the seconds cap are the only true batch-globals.
function VideoComposeTab() {
  const s = useBulk();
  const wanTemplates = s.templates.filter((t) => t.wan_hf_url?.trim());
  return (
    <>
      <Group title="Defaults for new pairs">
        <Label>Resolution</Label>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {VIDEO_PRESETS.map((r, i) => (
            <Chip
              key={r.label}
              outline
              on={s.vp.defPresetIdx === i}
              onClick={() => s.setVp({ defPresetIdx: i })}
            >
              {r.label}
            </Chip>
          ))}
        </div>
        <div style={{ marginTop: 8 }}>
          <Label>Frame rate</Label>
          <div style={{ display: "flex", gap: 4 }}>
            {VIDEO_FPS.map((f) => (
              <Chip key={f} outline on={s.vp.defFps === f} onClick={() => s.setVp({ defFps: f })}>
                {f}→{f * 2} fps
              </Chip>
            ))}
          </div>
        </div>
        <Hint>
          Each pair carries its own resolution + fps (set them on the rows) — these are just
          what NEW pairs start with.
        </Hint>
        {s.pairs.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <Chip outline onClick={s.applyDefaultsToAllPairs}>
              Apply to all {s.pairs.length} pair{s.pairs.length === 1 ? "" : "s"}
            </Chip>
          </div>
        )}
      </Group>

      <Group title="Duration">
        <ParamRow
          label="Cap seconds"
          value={s.vp.capSeconds}
          min={1}
          max={SKY_MAX_SECONDS}
          step={1}
          onChange={(v) => s.setVp({ capSeconds: Math.round(v) })}
        />
        <Hint>each video runs to its own clip length, never past this cap</Hint>
      </Group>

      <Group title="Character WAN LoRA" tag={s.vp.wanUrl.trim() ? "on" : undefined}>
        {wanTemplates.length > 0 && (
          <>
            <Label>Quick-fill from template</Label>
            <Select
              value=""
              onChange={(e) => {
                const t = s.templates.find((x) => x.id === e.target.value);
                if (t?.wan_hf_url) {
                  s.setVp({
                    wanUrl: t.wan_hf_url,
                    wanStrength: Number(t.wan_strength) || 1,
                  });
                }
              }}
            >
              <option value="">pick a template…</option>
              {wanTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </>
        )}
        <div style={{ marginTop: wanTemplates.length > 0 ? 8 : 0 }}>
          <Label>Public HF .safetensors URL</Label>
          <Input
            value={s.vp.wanUrl}
            placeholder="https://huggingface.co/…/resolve/main/….safetensors"
            onChange={(e) => s.setVp({ wanUrl: e.target.value })}
          />
        </div>
        {s.vp.wanUrl.trim() && (
          <div style={{ marginTop: 8 }}>
            <ParamRow
              label="Strength"
              value={s.vp.wanStrength}
              min={0}
              max={3}
              step={0.05}
              onChange={(v) => s.setVp({ wanStrength: v })}
            />
          </div>
        )}
        <Hint>applies to the WHOLE batch — a WAN-video LoRA, not the image one; empty = off</Hint>
      </Group>

      <Group
        title="Source identity"
        tag={s.vp.poseStrength !== 1 || s.vp.poseEnd !== 1 ? "tweaked" : "advanced"}
      >
        <ParamRow
          label="Pose strength"
          value={s.vp.poseStrength}
          min={0.2}
          max={1.5}
          step={0.05}
          onChange={(v) => s.setVp({ poseStrength: v })}
        />
        <ParamRow
          label="Pose end"
          value={s.vp.poseEnd}
          min={0.2}
          max={1}
          step={0.05}
          onChange={(v) => s.setVp({ poseEnd: v })}
        />
        <Hint>
          batch-global — how much each driving person bleeds into their result.
          <b> Pose end</b> &lt; 1 stops source guidance before the fine-detail
          steps (try 0.7); <b>pose strength</b> scales the whole signal. 1 / 1 =
          the tuned default.
        </Hint>
      </Group>

      <Group title="This batch">
        <div className="rs-derived">
          → {s.pairs.length} video{s.pairs.length === 1 ? "" : "s"} ×{" "}
          {s.videoCost.toLocaleString()} cr · no captions — prompts are per pair, optional
        </div>
      </Group>
    </>
  );
}

export default function BulkInspector() {
  const s = useBulk();
  // Videos (pairs) mode: SKY batches have no template/engine/carousel surface —
  // the inspector collapses to a single Compose tab with the video settings.
  if (s.srcMode === "pairs") {
    return (
      <>
        <Tabs tabs={[{ id: "compose", label: "Compose" }]} active="compose" onSelect={() => {}} />
        <div className="rs-insp-body">
          <VideoComposeTab />
        </div>
      </>
    );
  }
  // A live batch owns the whole footer, so the Carousel tab hides — and if it
  // was active when the batch started, the view clamps back to Compose.
  const tab: BulkInspTab = s.activeBatchId && s.inspTab === "carousel" ? "compose" : s.inspTab;
  const tabs: { id: BulkInspTab; label: string }[] = [
    { id: "compose", label: "Compose" },
    { id: "engine", label: "Engine" },
    ...(s.activeBatchId ? [] : [{ id: "carousel" as const, label: "Carousel" }]),
  ];
  return (
    <>
      <Tabs tabs={tabs} active={tab} onSelect={s.setInspTab} />
      <div className="rs-insp-body">
        {tab === "compose" ? <ComposeTab /> : tab === "engine" ? <EngineTab /> : <BulkCarouselTab />}
      </div>
    </>
  );
}
