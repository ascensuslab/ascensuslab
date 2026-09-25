"use client";

// Bulk inspector: Compose (character summary · prompt guidance override ·
// size · run knobs) + Engine (per-batch overrides seeded by the template —
// untouched fields inherit; Phase V). In clips mode (Wan 3.0) a single Wan
// tab instead: the character (its default pictures, read-only), the outfit and
// the background (two WardrobePickRows over the account's wardrobe library —
// "Wardrobe (2026-09-25b)"), notes / extra / describe, the batch-wide Gemini
// toggle, the video settings and the Atlas key (docs/CHARACTERS_BULK_WAN.md
// §8.5).

import Link from "next/link";
import { useBulk, MAX_REPEATS, WAN_ANALYSIS_EST_USD, type BulkInspTab } from "@/components/bulk/useBulkStaging";
import { BulkCarouselTab } from "@/components/bulk/BulkCarouselTab";
import { isMigrationError } from "@/components/characters/characterUi";
import { Group } from "@/components/studio/Inspector";
import { WanSlot } from "@/components/studio/WanSlot";
import AtlasKeyPanel from "@/components/ui/AtlasKeyPanel";
import Tabs from "@/components/ui/Tabs";
import { WardrobePickRow } from "@/components/ui/WardrobeFinder";
import { Chip } from "@/components/ui/chips";
import { Check, Hint, Input, Label, ParamRow, Select, Seg, Textarea } from "@/components/ui/fields";
import { MAX_MP, RATIOS } from "@/lib/dims";
import { BULK_DEFAULT_DENOISE } from "@/lib/bulk-defaults";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS } from "@/lib/options";
import { defaultAsset, type CharacterAsset } from "@/lib/characters";
import { WAN_USD_PER_SECOND, fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanRatio } from "@/lib/wan/types";
import { useDevMode } from "@/lib/useDevMode";

function WanTab() {
  const s = useBulk();
  const w = s.wan;
  const c = w.character;
  const f = w.form;
  const face = c ? defaultAsset(c, "face") : null;
  const body = c ? defaultAsset(c, "body") : null;
  const expressions = c ? defaultAsset(c, "expressions") : null;
  const pic = (a: CharacterAsset | null) => (a ? { url: a.url, name: a.name ?? undefined } : null);
  const noCharacters = !!w.charactersError || (w.charactersLoaded && w.characters.length === 0);
  // before a migration is applied the routes answer "run supabase/…" — the tab says so (as the
  // Characters pages do) instead of "no characters yet"
  const charactersMigration = w.charactersError && isMigrationError(w.charactersError) ? w.charactersError : null;
  // the outfit a batch wears: the pick, else the character's default (w.outfit undefined)
  const outfit = w.outfit === undefined ? (c?.default_outfit ?? null) : w.outfit;
  const outfitTag = w.outfit === undefined ? (outfit ? "default" : "clip's clothes") : w.outfit ? "picked" : "clip's clothes";
  const wardrobeError = w.wardrobeError && w.wardrobeError !== w.charactersError ? w.wardrobeError : null;
  const d = f.settings.duration;

  return (
    <>
      <Group
        title="Character"
        tag={c ? (face ? c.gender : "no face") : undefined}
        tagBad={!!c && !face}
      >
        <div className="rs-bwchar">
          <Select
            aria-label="Character"
            value={c?.id ?? ""}
            onChange={(e) => w.pickCharacter(e.target.value || null)}
          >
            <option value="">{w.charactersLoaded ? "— pick a character —" : "loading characters…"}</option>
            {w.characters.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          {/* a new tab: the staged clips live only in this page */}
          <Link className="rs-btn quiet sm" href="/characters" target="_blank" rel="noopener">
            Manage characters…
          </Link>
        </div>
        {charactersMigration ? (
          <Hint bad>Characters needs its database tables: {charactersMigration} in the Supabase SQL editor.</Hint>
        ) : (
          noCharacters && (
            <Hint>
              no characters yet — create one in{" "}
              <Link href="/characters" target="_blank" rel="noopener">
                Characters
              </Link>
              ; it opens in a new tab and shows up here when you come back.
            </Hint>
          )
        )}
        {c ? (
          <>
            <div className="rs-wslots" style={{ marginTop: 8 }}>
              <WanSlot
                title="Face"
                hint="none yet — add one in Characters · required"
                meta={face ? face.name || "default face" : undefined}
                slot={pic(face)}
                bad={!face}
              />
              <WanSlot title="Body" hint="none · optional" meta={body?.name ?? undefined} slot={pic(body)} />
              <WanSlot
                title="Expression sheet"
                hint="none · optional"
                meta={expressions?.name ?? undefined}
                slot={pic(expressions)}
              />
            </div>
            <Hint>
              The character&apos;s default pictures, the same for every clip. Change them in Characters.
            </Hint>
          </>
        ) : (
          !noCharacters && <Hint>Every clip becomes a video of this one character.</Hint>
        )}
      </Group>

      {c && (
        <Group title="Wardrobe">
          <div className="rs-bwrows">
            <WardrobePickRow
              label="Outfit"
              kind="outfit"
              item={outfit}
              tag={outfitTag}
              noneLabel="No outfit"
              onPick={w.setOutfit}
              onDefault={w.outfit !== undefined ? () => w.setOutfit(undefined) : undefined}
              onChange={() => void w.refreshWardrobe()}
            />
            <WardrobePickRow
              label="Background"
              kind="background"
              item={w.background}
              noneLabel="Clip's background"
              onPick={w.setBackground}
              onChange={() => void w.refreshWardrobe()}
            />
          </div>
          {wardrobeError &&
            (isMigrationError(wardrobeError) ? (
              <Hint bad>The wardrobe needs its database table: {wardrobeError} in the Supabase SQL editor.</Hint>
            ) : (
              <Hint bad>Your wardrobe could not be read: {wardrobeError}</Hint>
            ))}
          <Hint>
            Every clip wears this outfit: {c.name}&apos;s default unless you choose another; with none, the clips keep
            their own clothes. A background replaces the clips&apos; own only when you pick one.
          </Hint>
        </Group>
      )}

      <Group title="Notes for Gemini">
        <Textarea
          className="rs-wtext"
          value={f.notes}
          rows={3}
          placeholder="e.g. Replace the woman in the clip with her. Remove the necklace."
          onChange={(e) => w.setNotes(e.target.value)}
        />
        <Hint>
          For every clip: who to replace, and anything to change, add or remove. Gemini reads it with each
          clip and writes the changes into that clip&apos;s prompt. A clip&apos;s own notes (override) win.
        </Hint>
      </Group>

      <Group title="Extra instruction">
        <Textarea
          className="rs-wtext"
          value={f.extra}
          rows={2}
          placeholder="e.g. change from day to night"
          onChange={(e) => w.setExtra(e.target.value)}
        />
        <Hint>
          Optional. Goes at the very end of every prompt word for word, without Gemini. Words inside {"{ }"}{" "}
          are spoken aloud by Wan.
        </Hint>
      </Group>

      <Group title="Gemini" tag={f.analyze ? "on" : "off"}>
        <Check on={f.analyze} onChange={w.setAnalyze}>
          Analyze every clip with Gemini
        </Check>
        <Hint>
          ≈ {fmtUsdFlat(WAN_ANALYSIS_EST_USD)} per clip, app spend; turns your notes into prompt changes.
          {f.analyze ? "" : " Off: every prompt is built without looking at the clips — your notes are not used."}
        </Hint>
        <div className="rs-wgap">
          <Check on={f.describe} onChange={w.setDescribe}>
            Add Gemini&apos;s description of each clip to its prompt
          </Check>
        </div>
        {!f.analyze && f.describe && <Hint>The description needs the analysis — it is skipped while that is off.</Hint>}
      </Group>

      <Group title="Video" tag={`${d === "auto" ? "auto" : `${d} s`} · ${f.settings.resolution}`}>
        <Label>Resolution</Label>
        <Seg
          options={WAN_RESOLUTIONS.map((r) => ({ value: r, label: r }))}
          value={f.settings.resolution}
          onChange={(resolution) => w.setSettings({ resolution })}
        />
        <Hint>
          Per second of video: {WAN_RESOLUTIONS.map((r) => `${r} ${fmtUsd(WAN_USD_PER_SECOND[r])}`).join(" · ")}
        </Hint>
        <div className="rs-two" style={{ marginTop: 8 }}>
          <div>
            <Label>Length, s</Label>
            <Input
              className="rs-mono"
              inputMode="numeric"
              aria-label="Length in seconds"
              value={typeof d === "number" ? String(d) : ""}
              placeholder="auto (per clip)"
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 3);
                w.setSettings({ duration: v ? Number(v) : "auto" });
              }}
            />
          </div>
          <div>
            <Label>Ratio</Label>
            <Select
              aria-label="Ratio"
              value={f.settings.ratio}
              onChange={(e) => w.setSettings({ ratio: e.target.value as WanRatio })}
            >
              {WAN_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <Hint>
          Auto length = each clip&apos;s own length, capped so the clip and the video stay within 30 s together.
          Adaptive ratio follows each clip. Atlas bills the videos to your own key; the sound comes from the clip.
        </Hint>
      </Group>

      <div className="rs-group">
        <AtlasKeyPanel meta={w.keyMeta} onChange={w.setKeyMeta} product="video" />
      </div>
    </>
  );
}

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
          The caption model describes each source with this guidance; empty inherits the
          template&apos;s features.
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

export default function BulkInspector() {
  const s = useBulk();
  // Without dev mode Bulk is clips only (the store pins srcMode) — no
  // Compose / Engine / Carousel tabs either way.
  const { images } = useDevMode();
  // Clips mode: one Wan tab (no Compose / Engine / Carousel — none of them
  // applies to a Wan batch).
  if (s.srcMode === "clips" || !images) {
    return (
      <>
        <Tabs tabs={[{ id: "wan" as const, label: "Wan" }]} active="wan" onSelect={() => {}} />
        <div className="rs-insp-body">
          <WanTab />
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
