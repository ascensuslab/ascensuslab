"use client";

// NE1 (2026-12-05) — Native Export settings panel inside the "Send to the Content Tracker?" dialog.
// Default ON with a toggle; Country, City, Device up front; Publish Target, Enhanced Video, Temporal Blend,
// and Remove Audio under an expandable "More settings" section.

import { useState } from "react";
import {
  NATIVE_EXPORT_COUNTRY_LIST,
  NATIVE_EXPORT_DEVICE_LIST,
  NATIVE_EXPORT_PLATFORM_LIST,
  citiesForCountry,
  type NativeExportCountryKey,
  type NativeExportDeviceKey,
  type NativeExportPlatformKey,
  type NativeExportRequest,
} from "@/lib/nativeExport/profiles";

export type NativeExportFieldsProps = {
  value: NativeExportRequest;
  hasVideo: boolean;
  rememberedFor?: string | null;
  onChange: (next: NativeExportRequest) => void;
};

export function NativeExportFields({ value, hasVideo, rememberedFor, onChange }: NativeExportFieldsProps) {
  const [moreOpen, setMoreOpen] = useState(
    () => value.platform !== "original" || value.advanced || value.removeAudio,
  );
  const cities = citiesForCountry(value.country);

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
          className="ct-ne-switch"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
          aria-label="Enable Native Export"
        />
      </label>

      {value.enabled && (
        <div className="ct-ne-body">
          <div className="ct-ne-grid">
            <label className="ct-ne-field">
              <span>Country</span>
              <select
                value={value.country}
                onChange={(e) => setCountry(e.target.value as NativeExportCountryKey)}
                data-ct-ne="country"
              >
                {NATIVE_EXPORT_COUNTRY_LIST.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="ct-ne-field">
              <span>City</span>
              <select
                value={value.city ?? ""}
                onChange={(e) => onChange({ ...value, city: e.target.value || null })}
                data-ct-ne="city"
              >
                <option value="">Auto (random)</option>
                {cities.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="ct-ne-field">
            <span>Device</span>
            <select
              value={value.device}
              onChange={(e) => onChange({ ...value, device: e.target.value as NativeExportDeviceKey })}
              data-ct-ne="device"
            >
              {NATIVE_EXPORT_DEVICE_LIST.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.model}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="ct-ne-more-btn"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
            data-ct-ne="more"
          >
            <span className="ct-ne-caret" aria-hidden="true">
              {moreOpen ? "▾" : "▸"}
            </span>
            <span>More settings</span>
          </button>

          {moreOpen && (
            <div className="ct-ne-more">
              <label className="ct-ne-field">
                <span>Publish target</span>
                <select
                  value={value.platform}
                  onChange={(e) => onChange({ ...value, platform: e.target.value as NativeExportPlatformKey })}
                  data-ct-ne="platform"
                >
                  {NATIVE_EXPORT_PLATFORM_LIST.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ct-ne-check">
                <input
                  type="checkbox"
                  checked={value.advanced}
                  onChange={(e) => onChange({ ...value, advanced: e.target.checked })}
                  data-ct-ne="advanced"
                />
                <span>
                  Enhanced video export{hasVideo ? "" : " (videos only)"}
                </span>
              </label>

              {value.advanced && (
                <label className="ct-ne-check ct-ne-subcheck">
                  <input
                    type="checkbox"
                    checked={value.selfOverlay}
                    onChange={(e) => onChange({ ...value, selfOverlay: e.target.checked })}
                    data-ct-ne="selfOverlay"
                  />
                  <span>Temporal blend pass</span>
                </label>
              )}

              <label className="ct-ne-check">
                <input
                  type="checkbox"
                  checked={value.removeAudio}
                  onChange={(e) => onChange({ ...value, removeAudio: e.target.checked })}
                  data-ct-ne="removeAudio"
                />
                <span>Remove audio{hasVideo ? "" : " (videos only)"}</span>
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
