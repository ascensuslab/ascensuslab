"use client";

// NE1 (2026-12-05) — Native Export settings panel inside the "Send to the Content Tracker?" dialog.
// Default ON with a toggle; Country, City, Device up front; Publish Target, Enhanced Video, Temporal Blend,
// and Remove Audio under an expandable "More settings" section.
// CTM1 (2026-12-13): every choice on the app's own dropdown (bits.tsx Menu as a form field), never a native select; the rest of
// the settings behind one disclosure row that says what differs from the defaults while it is closed.

import { useId, useState } from "react";
import { Icon, Menu, type MenuOption } from "@/components/blueprints/bits";
import {
  NATIVE_EXPORT_COUNTRY_LIST,
  NATIVE_EXPORT_DEVICE_LIST,
  NATIVE_EXPORT_PLATFORM_LIST,
  citiesForCountry,
  type NativeExportCountryKey,
  type NativeExportDeviceKey,
  type NativeExportPlatformKey,
  type NativeExportRequest,
  type PlatformProfile,
} from "@/lib/nativeExport/profiles";

export type NativeExportFieldsProps = {
  value: NativeExportRequest;
  hasVideo: boolean;
  rememberedFor?: string | null;
  onChange: (next: NativeExportRequest) => void;
};

/** a publish target as the menu says it: its name, its size beside it ("Instagram Reel" · "1080×1920") */
export function platformOption(p: PlatformProfile): MenuOption {
  if (!p.size) return { value: p.key, label: p.label };
  const size = p.size.join("×");
  return { value: p.key, label: p.label.replace(` (${size})`, ""), note: size };
}

const COUNTRIES: MenuOption[] = NATIVE_EXPORT_COUNTRY_LIST.map((c) => ({ value: c.key, label: c.name }));
const DEVICES: MenuOption[] = NATIVE_EXPORT_DEVICE_LIST.map((d) => ({ value: d.key, label: d.model }));
const PLATFORMS: MenuOption[] = NATIVE_EXPORT_PLATFORM_LIST.map(platformOption);

/** what More settings holds that is not a default, for its closed row ("" = nothing) */
export function moreSummary(v: NativeExportRequest): string {
  return [
    v.platform !== "original" ? PLATFORMS.find((p) => p.value === v.platform)?.label : null,
    v.advanced ? "Enhanced video" : null,
    v.advanced && !v.selfOverlay ? "No blend" : null,
    v.removeAudio ? "No audio" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** a label over the app's dropdown, as wide as its column */
function Field({ label, hook, value, options, onPick }: { label: string; hook: string; value: string; options: MenuOption[]; onPick: (v: string) => void }) {
  const id = useId();
  return (
    <div className="ct-ne-field">
      <span id={`${id}-l`}>{label}</span>
      <Menu label={label} value={value} options={options} onPick={onPick} wide field={{ id: `${id}-b`, labelledBy: `${id}-l`, data: { "data-ct-ne": hook } }} />
    </div>
  );
}

/** a setting that is on or off: its words, the switch at the row's end */
function Tick({ label, hook, on, onChange, sub }: { label: string; hook: string; on: boolean; onChange: (on: boolean) => void; sub?: boolean }) {
  return (
    <label className={`ct-ne-check${sub ? " sub" : ""}`}>
      <span>{label}</span>
      <input type="checkbox" role="switch" className="ct-ne-switch" checked={on} onChange={(e) => onChange(e.target.checked)} data-ct-ne={hook} />
    </label>
  );
}

export function NativeExportFields({ value, hasVideo, rememberedFor, onChange }: NativeExportFieldsProps) {
  const [moreOpen, setMoreOpen] = useState(
    () => value.platform !== "original" || value.advanced || value.removeAudio,
  );
  const moreId = useId();
  const cities = citiesForCountry(value.country);
  const city = cities.some((c) => c.slug === value.city) ? (value.city ?? "") : "";
  const summary = moreOpen ? "" : moreSummary(value);
  const videosOnly = hasVideo ? "" : " (videos only)";

  const setCountry = (country: NativeExportCountryKey) => {
    const allowed = citiesForCountry(country);
    const keepCity = value.city && allowed.some((c) => c.slug === value.city) ? value.city : null;
    onChange({ ...value, country, city: keepCity });
  };

  return (
    <div className="ct-ne" data-ct-native-export>
      <label className="ct-ne-head">
        <span className="ct-ne-title">
          <span className="ct-ne-name">Native Export</span>
          <span className="ct-ne-sub">
            {value.enabled
              ? rememberedFor
                ? `Saved for ${rememberedFor}`
                : "iPhone camera profile & region metadata"
              : "Off — sends original files as-is"}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="ct-ne-switch"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
          aria-label="Enable Native Export"
        />
      </label>

      {value.enabled && (
        <div className="ct-ne-body">
          <div className="ct-ne-grid">
            <Field label="Country" hook="country" value={value.country} options={COUNTRIES} onPick={(v) => setCountry(v as NativeExportCountryKey)} />
            <Field
              label="City"
              hook="city"
              value={city}
              options={[{ value: "", label: "Auto (random)" }, ...cities.map((c) => ({ value: c.slug, label: c.name }))]}
              onPick={(v) => onChange({ ...value, city: v || null })}
            />
          </div>
          <Field label="Device" hook="device" value={value.device} options={DEVICES} onPick={(v) => onChange({ ...value, device: v as NativeExportDeviceKey })} />

          <button type="button" className="ct-ne-more-btn" aria-expanded={moreOpen} aria-controls={moreOpen ? moreId : undefined} onClick={() => setMoreOpen((v) => !v)} data-ct-ne="more">
            <span>More settings</span>
            {summary && <span className="sum">{summary}</span>}
            {Icon.chevron(12)}
          </button>

          {moreOpen && (
            <div className="ct-ne-more" id={moreId}>
              <Field label="Publish target" hook="platform" value={value.platform} options={PLATFORMS} onPick={(v) => onChange({ ...value, platform: v as NativeExportPlatformKey })} />
              <div className="ct-ne-checks">
                <Tick label={`Enhanced video export${videosOnly}`} hook="advanced" on={value.advanced} onChange={(advanced) => onChange({ ...value, advanced })} />
                {value.advanced && <Tick sub label="Temporal blend pass" hook="selfOverlay" on={value.selfOverlay} onChange={(selfOverlay) => onChange({ ...value, selfOverlay })} />}
                <Tick label={`Remove audio${videosOnly}`} hook="removeAudio" on={value.removeAudio} onChange={(removeAudio) => onChange({ ...value, removeAudio })} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
