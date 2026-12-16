"use client";

// Krea 2 i2i composer block & footer in the Image Studio (K2, 2026-12-06).
//   Krea2Block: Bulk photo drop zone (SWAP_PLACE) + active character's LoRA chain summary + optional manual prompt box.
//   Krea2Foot:  Settings (Describe model, Manual prompt toggle, Denoise/Steps/CFG/MP, Extra chained HF LoRAs),
//               Stop before generating, Tries (1..4), Generate button with estimated price.

import { useState } from "react";
import { useFold } from "../useFold";
import Link from "next/link";
import type { CharacterWithAssets } from "@/lib/characters";
import { Icon, Seg } from "@/components/blueprints/bits";
import { KREA2_DEFAULTS, KREA2_LIMITS } from "@/lib/krea2/constants";
import {
  KREA2_DEFAULT_STRENGTH,
  KREA2_KNOWN_LORAS,
  KREA2_MAX_LORAS,
  KREA2_STRENGTH_MAX,
  KREA2_STRENGTH_MIN,
  blobToResolveUrl,
  loraLabelOf,
  validateKrea2LoraUrl,
} from "@/lib/krea2/loras";
import { KREA2_READER_DEFAULT, KREA2_READER_NAME } from "@/lib/krea2/template";
import { PICTURE_READERS, readerNameOf } from "@/lib/llm-models";
import { SWAP_BULK_MAX, countOf, generateWords, usd } from "@/lib/studio/characterSwap";
import { TRIES, type StudioPic } from "@/lib/studio/play";
import { SWAP_PLACE } from "@/lib/studio/source";
import { SlotsPanel, type SlotGroup } from "../composer/PicsPanel";
import { placeSlots } from "../swap/SwapPics";
import { TickBox } from "../swapVideo/SwapVideoBar";
import type { useKrea2Press } from "./useKrea2Press";
import PriceTip from "../composer/PriceTip";

export type Krea2Api = ReturnType<typeof useKrea2Press>;

export function Krea2Block({
  k,
  character,
  ready,
  incoming,
  onAdd,
  onOpen,
  onRemove,
  onFrame,
}: {
  k: Krea2Api;
  character: CharacterWithAssets | null;
  ready: boolean;
  incoming: number;
  onAdd: () => void;
  onOpen: (url: string) => void;
  onRemove: (url: string) => void;
  onFrame: (pic: StudioPic) => (() => void) | null;
}) {
  const items = k.places;
  const bulk = items.length > 1;
  const slots = placeSlots({
    video: false,
    items,
    incoming,
    seconds: () => null,
    max: SWAP_BULK_MAX,
    what: "photo",
    onAdd,
    onOpen,
    onRemove,
    onFrame,
  }).map((slot) => (slot.onTag ? slot : { ...slot, tag: "" }));

  const groups: SlotGroup[] = [
    {
      key: "originals",
      title: bulk ? `Photos to recreate · ${countOf(items.length, "picture")}` : "Photo to recreate",
      bulk,
      note: k.settings.useManualPrompt
        ? "manual prompt · skips OpenRouter"
        : `${k.settings.reader ? readerNameOf(k.settings.reader) : KREA2_READER_NAME} writes the prompt off-GPU · RTX 5090 runs Krea 2 i2i`,
      place: SWAP_PLACE,
      slots,
    },
  ];

  const charLoras = k.charCfg?.loras ?? [];
  const extraCount = k.settings.extraLoras.length;

  return (
    <>
      <SlotsPanel label={`Photos to recreate (${countOf(items.length, "picture")})`} groups={groups} ready={ready} />
      <div className="k2-bar-meta" style={{ padding: "8px 12px", borderRadius: 10, background: "var(--m-glass-2)", boxShadow: "inset 0 0 0 1px var(--m-edge)", fontSize: 12, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <b style={{ fontWeight: 600 }}>LoRA stack</b>
          {character ? (
            charLoras.length > 0 ? (
              <span style={{ color: "var(--m-ink-2)" }}>
                {charLoras.map((l) => `${loraLabelOf(l.url)} (${k.settings.charStrength ?? l.strength})`).join(" → ")}
                {extraCount > 0 ? ` + ${extraCount} extra` : ""}
                {k.charCfg?.trigger ? ` · trigger "${k.charCfg.trigger}"` : ""}
              </span>
            ) : (
              <span style={{ color: "var(--m-err, #e55)" }}>
                No LoRA set on {character.name}
                {extraCount > 0 ? ` (using ${extraCount} extra LoRA${extraCount === 1 ? "" : "s"} from Settings)` : ""}
              </span>
            )
          ) : (
            <span style={{ color: "var(--m-mute)" }}>Pick a character to load her predefined LoRA</span>
          )}
          <span style={{ flex: 1 }} />
          {character ? (
            <Link href={`/characters/${character.id}`} style={{ color: "var(--m-ink-2)", textDecoration: "underline", fontSize: 11.5 }}>
              Edit LoRAs
            </Link>
          ) : null}
        </div>
        {!k.settings.useManualPrompt && character ? (
          <div style={{ color: "var(--m-mute)", fontSize: 11.5, display: "flex", flexDirection: "column", gap: 2 }}>
            <div>
              Prompt ref: {k.charRef ? k.charRef.label : "none (add a body photo on her Character page for hair/figure matching)"}
            </div>
            {k.charTraits.length > 0 ? (
              <div>
                Prompt details: {k.charTraits.join(" · ")}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {k.settings.useManualPrompt ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={{ fontSize: 11.5, color: "var(--m-ink-2)" }}>
            Manual prompt {k.charCfg?.trigger ? `(start with "${k.charCfg.trigger}")` : ""}
          </label>
          <textarea
            className="ch-field ta"
            rows={4}
            placeholder={`${k.charCfg?.trigger ? `${k.charCfg.trigger} ` : ""}candid unedited phone photo of a young woman...`}
            value={k.settings.manualPrompt}
            onChange={(e) => k.setSettings((s) => ({ ...s, manualPrompt: e.target.value }))}
            style={{ width: "100%", borderRadius: 10, padding: "8px 10px", fontSize: 12.5 }}
          />
        </div>
      ) : null}
    </>
  );
}

export function Krea2Foot({
  k,
  tries,
  onTries,
  onGenerate,
}: {
  k: Krea2Api;
  tries: number;
  onTries: (n: number) => void;
  onGenerate: () => void;
}) {
  const s = k.settings;
  const [open, toggleOpen] = useFold("settings");
  const [newUrl, setNewUrl] = useState("");
  const [newStr, setNewStr] = useState(String(KREA2_DEFAULT_STRENGTH));

  const newCheck = newUrl.trim() ? validateKrea2LoraUrl(newUrl.trim()) : null;
  const fixUrl = newUrl.trim() && newCheck && !newCheck.ok ? blobToResolveUrl(newUrl.trim()) : null;
  const totalLoras = k.loras.length;

  const addExtra = (url: string, strength: number) => {
    const v = validateKrea2LoraUrl(url);
    if (!v.ok || totalLoras >= KREA2_MAX_LORAS) return;
    k.setSettings((x) => ({ ...x, extraLoras: [...x.extraLoras, { url: v.url, strength }] }));
  };

  const removeExtra = (idx: number) =>
    k.setSettings((x) => ({ ...x, extraLoras: x.extraLoras.filter((_, i) => i !== idx) }));

  const readerLabel = s.reader ? readerNameOf(s.reader) : KREA2_READER_NAME;
  const summaryParts = [
    s.useManualPrompt ? "Manual prompt" : readerLabel,
    `denoise ${s.denoise}`,
    `${s.steps} steps`,
    ...(s.extraLoras.length ? [`+${s.extraLoras.length} LoRA`] : []),
  ];

  return (
    <div className="bp-foot st-foot st-s3 cs-foot" aria-label="Krea 2 settings, tries and Generate">
      <div className="st-sets">
        <button type="button" className="bp-fold" aria-expanded={open} onClick={toggleOpen}>
          <span className="k">Settings</span>
          <span className="v">{summaryParts.join(" · ")}</span>
          <span className="ch">{Icon.chevron(11)}</span>
        </button>

        {open ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12, color: "var(--m-ink-2)" }}>Prompting</span>
              <Seg
                label="Prompt mode"
                value={s.useManualPrompt ? "manual" : "auto"}
                options={[
                  { value: "auto", label: "Auto (Qwen3.8 Flash)" },
                  { value: "manual", label: "Manual" },
                ]}
                onPick={(v) => k.setSettings((x) => ({ ...x, useManualPrompt: v === "manual" }))}
              />
            </div>

            {!s.useManualPrompt ? (
              <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12 }}>
                <span style={{ color: "var(--m-ink-2)" }}>Describe model</span>
                <select
                  value={s.reader || KREA2_READER_DEFAULT}
                  onChange={(e) =>
                    k.setSettings((x) => ({ ...x, reader: e.target.value === KREA2_READER_DEFAULT ? "" : e.target.value }))
                  }
                  style={{
                    backgroundColor: "var(--m-solid)",
                    color: "var(--m-ink)",
                    border: "1px solid var(--m-edge)",
                    borderRadius: 7,
                    padding: "4px 8px",
                    fontSize: 12,
                  }}
                >
                  {PICTURE_READERS.map((r) => (
                    <option key={r.id} value={r.id} style={{ backgroundColor: "var(--m-solid)", color: "var(--m-ink)" }}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11 }}>
                <span style={{ color: "var(--m-mute)" }}>Denoise</span>
                <input
                  type="number"
                  min={KREA2_LIMITS.denoise.min}
                  max={KREA2_LIMITS.denoise.max}
                  step={0.01}
                  value={s.denoise}
                  onChange={(e) => k.setSettings((x) => ({ ...x, denoise: Number(e.target.value) || KREA2_DEFAULTS.denoise }))}
                  className="ch-field"
                  style={{ padding: "4px 6px", fontSize: 12 }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11 }}>
                <span style={{ color: "var(--m-mute)" }}>Steps</span>
                <input
                  type="number"
                  min={KREA2_LIMITS.steps.min}
                  max={KREA2_LIMITS.steps.max}
                  step={1}
                  value={s.steps}
                  onChange={(e) => k.setSettings((x) => ({ ...x, steps: Math.round(Number(e.target.value)) || KREA2_DEFAULTS.steps }))}
                  className="ch-field"
                  style={{ padding: "4px 6px", fontSize: 12 }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11 }}>
                <span style={{ color: "var(--m-mute)" }}>CFG</span>
                <input
                  type="number"
                  min={KREA2_LIMITS.cfg.min}
                  max={KREA2_LIMITS.cfg.max}
                  step={0.1}
                  value={s.cfg}
                  onChange={(e) => k.setSettings((x) => ({ ...x, cfg: Number(e.target.value) || KREA2_DEFAULTS.cfg }))}
                  className="ch-field"
                  style={{ padding: "4px 6px", fontSize: 12 }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11 }}>
                <span style={{ color: "var(--m-mute)" }}>Size MP</span>
                <input
                  type="number"
                  min={KREA2_LIMITS.megapixels.min}
                  max={KREA2_LIMITS.megapixels.max}
                  step={0.1}
                  value={s.megapixels}
                  onChange={(e) => k.setSettings((x) => ({ ...x, megapixels: Number(e.target.value) || KREA2_DEFAULTS.megapixels }))}
                  className="ch-field"
                  style={{ padding: "4px 6px", fontSize: 12 }}
                />
              </label>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid var(--m-edge)", paddingTop: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5 }}>
                <span style={{ color: "var(--m-ink-2)" }}>Extra chained LoRAs (this run)</span>
                <select
                  value=""
                  disabled={totalLoras >= KREA2_MAX_LORAS}
                  onChange={(e) => {
                    const p = KREA2_KNOWN_LORAS.find((x) => x.id === e.target.value);
                    if (p) addExtra(p.url, 0.5);
                  }}
                  style={{
                    backgroundColor: "var(--m-solid)",
                    color: "var(--m-ink)",
                    border: "1px solid var(--m-edge)",
                    borderRadius: 6,
                    padding: "2px 6px",
                    fontSize: 11,
                  }}
                >
                  <option value="">+ Preset…</option>
                  {KREA2_KNOWN_LORAS.map((p) => (
                    <option key={p.id} value={p.id} style={{ backgroundColor: "var(--m-solid)", color: "var(--m-ink)" }}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {s.extraLoras.map((l, idx) => (
                <div key={idx} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5 }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={l.url}>
                    {loraLabelOf(l.url)}
                  </span>
                  <input
                    type="number"
                    min={KREA2_STRENGTH_MIN}
                    max={KREA2_STRENGTH_MAX}
                    step={0.05}
                    value={l.strength}
                    onChange={(e) =>
                      k.setSettings((x) => ({
                        ...x,
                        extraLoras: x.extraLoras.map((item, j) => (j === idx ? { ...item, strength: Number(e.target.value) || 0 } : item)),
                      }))
                    }
                    className="ch-field"
                    style={{ width: 62, padding: "2px 5px", fontSize: 11.5, textAlign: "right" }}
                  />
                  <button type="button" className="bp-hbtn" onClick={() => removeExtra(idx)} title="Remove">
                    ×
                  </button>
                </div>
              ))}

              {totalLoras < KREA2_MAX_LORAS ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type="url"
                      className="ch-field"
                      placeholder="https://huggingface.co/.../resolve/.../*.safetensors"
                      value={newUrl}
                      onChange={(e) => setNewUrl(e.target.value)}
                      style={{ flex: 1, minWidth: 0, padding: "4px 7px", fontSize: 11.5 }}
                    />
                    <input
                      type="number"
                      min={KREA2_STRENGTH_MIN}
                      max={KREA2_STRENGTH_MAX}
                      step={0.05}
                      value={newStr}
                      onChange={(e) => setNewStr(e.target.value)}
                      className="ch-field"
                      style={{ width: 58, padding: "4px 5px", fontSize: 11.5, textAlign: "right" }}
                    />
                    <button
                      type="button"
                      className="bp-hbtn"
                      disabled={!newCheck?.ok}
                      onClick={() => {
                        if (!newCheck?.ok) return;
                        addExtra(newCheck.url, Number(newStr) || KREA2_DEFAULT_STRENGTH);
                        setNewUrl("");
                        setNewStr(String(KREA2_DEFAULT_STRENGTH));
                      }}
                    >
                      Add
                    </button>
                  </div>
                  {newCheck && !newCheck.ok ? (
                    <span style={{ fontSize: 11, color: "var(--m-err, #e55)" }}>
                      {newCheck.error}
                      {fixUrl ? (
                        <>
                          {" "}
                          <button
                            type="button"
                            onClick={() => setNewUrl(fixUrl)}
                            style={{ border: 0, background: "transparent", color: "var(--m-ink)", textDecoration: "underline", cursor: "pointer", padding: 0, font: "inherit" }}
                          >
                            Convert to /resolve/
                          </button>
                        </>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {!s.useManualPrompt ? (
        <TickBox on={s.stop} onChange={(v) => k.setSettings((x) => ({ ...x, stop: v }))} label="Stop before generating" />
      ) : null}

      <div className="st-gen">
        <span className="st-tries">
          <span className="l">Tries</span>
          <Seg
            label="Tries per press"
            value={String(tries)}
            options={TRIES.map((n) => ({ value: String(n), label: String(n) }))}
            onPick={(x) => onTries(Number(x))}
          />
        </span>
        <span className="sp" />
        {/* PB1 · the price step by step on hover */}
        <PriceTip lines={k.blocked ? null : k.priceLines} price={`≈ ${usd(k.price)}`}>
          <button
            type="button"
            className="bp-gen"
            onClick={onGenerate}
            disabled={!!k.blocked}
            title={k.blocked ?? undefined}
          >
            {Icon.spark(14)}
            {generateWords(k.tries)}
            <span className="pr">≈ {usd(k.price)}</span>
            <span className="k">⌘↵</span>
          </button>
        </PriceTip>
      </div>
    </div>
  );
}
