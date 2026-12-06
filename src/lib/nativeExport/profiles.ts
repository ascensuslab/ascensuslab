// NE1 (2026-12-05) — NATIVE EXPORT profiles, parameter tables, and option validation.
// PURE (client-safe, no Node I/O): imported by both the Send dialog UI and the Trigger.dev worker.

export type NativeExportDeviceKey = "iphone17promax" | "iphone17pro" | "iphone16promax" | "iphone16pro";
export type NativeExportCountryKey = "us" | "fr" | "es" | "uk" | "de" | "it" | "nl" | "pt" | "any";
export type NativeExportPlatformKey =
  | "original"
  | "instagram-reel"
  | "tiktok"
  | "facebook-reel"
  | "snapchat"
  | "youtube-1080p"
  | "x-twitter"
  | "youtube-4k";

export type NativeExportSettings = {
  country: NativeExportCountryKey;
  /** City slug (e.g. "paris", "new-york") or null for auto/random in the selected country */
  city: string | null;
  device: NativeExportDeviceKey;
  platform: NativeExportPlatformKey;
  /** Two-pass enhanced video pipeline (video only; images always use standard export) */
  advanced: boolean;
  /** Temporal blend pass inside enhanced video mode (default true) */
  selfOverlay: boolean;
  /** Strip audio track on video export */
  removeAudio: boolean;
};

/** Request payload option on POST /api/ct-export */
export type NativeExportRequest = NativeExportSettings & {
  enabled: boolean;
};

export const DEFAULT_NATIVE_EXPORT_SETTINGS: Readonly<NativeExportSettings> = Object.freeze({
  country: "us",
  city: null,
  device: "iphone17promax",
  platform: "original",
  advanced: false,
  selfOverlay: true,
  removeAudio: false,
});

export type DeviceProfile = {
  key: NativeExportDeviceKey;
  model: string;
  lensInfo: string;
  software: readonly string[];
  makernote: "iphone17pro" | "iphone16pro";
};

const LENS_17 = "6.764999866 16.890625 1.779999971 2.798828125";
const LENS_16 = "2.220000029 15.65999985 1.779999971 2.8";

export const NATIVE_EXPORT_DEVICES: Readonly<Record<NativeExportDeviceKey, DeviceProfile>> = Object.freeze({
  iphone17promax: {
    key: "iphone17promax",
    model: "iPhone 17 Pro Max",
    lensInfo: LENS_17,
    software: ["26.0", "26.3", "26.4.1"],
    makernote: "iphone17pro",
  },
  iphone17pro: {
    key: "iphone17pro",
    model: "iPhone 17 Pro",
    lensInfo: LENS_17,
    software: ["26.0", "26.3"],
    makernote: "iphone17pro",
  },
  iphone16promax: {
    key: "iphone16promax",
    model: "iPhone 16 Pro Max",
    lensInfo: LENS_16,
    software: ["26.0", "26.2", "26.4.1"],
    makernote: "iphone16pro",
  },
  iphone16pro: {
    key: "iphone16pro",
    model: "iPhone 16 Pro",
    lensInfo: LENS_16,
    software: ["26.0", "26.2"],
    makernote: "iphone16pro",
  },
});

export const NATIVE_EXPORT_DEVICE_LIST: readonly DeviceProfile[] = [
  NATIVE_EXPORT_DEVICES.iphone17promax,
  NATIVE_EXPORT_DEVICES.iphone17pro,
  NATIVE_EXPORT_DEVICES.iphone16promax,
  NATIVE_EXPORT_DEVICES.iphone16pro,
];

export type CityProfile = {
  slug: string;
  name: string;
  lat: number;
  lon: number;
  tz: string;
  altMin: number;
  altMax: number;
};

export type CountryProfile = {
  key: Exclude<NativeExportCountryKey, "any">;
  name: string;
  cities: readonly CityProfile[];
};

export const citySlug = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, "-");

const city = (name: string, lat: number, lon: number, tz: string, altMin: number, altMax: number): CityProfile => ({
  slug: citySlug(name),
  name,
  lat,
  lon,
  tz,
  altMin,
  altMax,
});

export const NATIVE_EXPORT_COUNTRIES: Readonly<Record<Exclude<NativeExportCountryKey, "any">, CountryProfile>> = Object.freeze({
  us: {
    key: "us",
    name: "United States",
    cities: [
      city("Houston", 29.7604, -95.3698, "America/Chicago", 10, 30),
      city("Austin", 30.2672, -97.7431, "America/Chicago", 120, 220),
      city("Chicago", 41.8781, -87.6298, "America/Chicago", 170, 200),
      city("Detroit", 42.3314, -83.0458, "America/Detroit", 170, 200),
      city("New York", 40.7128, -74.006, "America/New_York", 10, 90),
      city("Phoenix", 33.4484, -112.074, "America/Phoenix", 330, 380),
      city("San Francisco", 37.7749, -122.4194, "America/Los_Angeles", 15, 90),
      city("Los Angeles", 34.0522, -118.2437, "America/Los_Angeles", 25, 120),
      city("San Jose", 37.3382, -121.8863, "America/Los_Angeles", 20, 60),
      city("Seattle", 47.6062, -122.3321, "America/Los_Angeles", 30, 160),
    ],
  },
  fr: {
    key: "fr",
    name: "France",
    cities: [
      city("Paris", 48.8566, 2.3522, "Europe/Paris", 30, 60),
      city("Marseille", 43.2965, 5.3698, "Europe/Paris", 5, 60),
      city("Lyon", 45.764, 4.8357, "Europe/Paris", 160, 200),
      city("Nice", 43.7102, 7.262, "Europe/Paris", 5, 50),
      city("Bordeaux", 44.8378, -0.5792, "Europe/Paris", 5, 20),
      city("Toulouse", 43.6047, 1.4442, "Europe/Paris", 140, 160),
    ],
  },
  es: {
    key: "es",
    name: "Spain",
    cities: [
      city("Madrid", 40.4168, -3.7038, "Europe/Madrid", 600, 680),
      city("Barcelona", 41.3874, 2.1686, "Europe/Madrid", 5, 90),
      city("Valencia", 39.4699, -0.3763, "Europe/Madrid", 5, 20),
      city("Seville", 37.3891, -5.9845, "Europe/Madrid", 5, 30),
      city("Malaga", 36.7213, -4.4214, "Europe/Madrid", 5, 40),
      city("Palma", 39.5696, 2.6502, "Europe/Madrid", 5, 30),
    ],
  },
  uk: {
    key: "uk",
    name: "United Kingdom",
    cities: [
      city("London", 51.5074, -0.1278, "Europe/London", 10, 40),
      city("Manchester", 53.4808, -2.2426, "Europe/London", 35, 60),
      city("Edinburgh", 55.9533, -3.1883, "Europe/London", 40, 100),
      city("Birmingham", 52.4862, -1.8904, "Europe/London", 100, 150),
    ],
  },
  de: {
    key: "de",
    name: "Germany",
    cities: [
      city("Berlin", 52.52, 13.405, "Europe/Berlin", 30, 60),
      city("Munich", 48.1351, 11.582, "Europe/Berlin", 500, 530),
      city("Hamburg", 53.5511, 9.9937, "Europe/Berlin", 5, 25),
      city("Cologne", 50.9375, 6.9603, "Europe/Berlin", 40, 60),
      city("Frankfurt", 50.1109, 8.6821, "Europe/Berlin", 90, 120),
    ],
  },
  it: {
    key: "it",
    name: "Italy",
    cities: [
      city("Rome", 41.9028, 12.4964, "Europe/Rome", 20, 60),
      city("Milan", 45.4642, 9.19, "Europe/Rome", 110, 130),
      city("Naples", 40.8518, 14.2681, "Europe/Rome", 5, 50),
      city("Florence", 43.7696, 11.2558, "Europe/Rome", 40, 60),
      city("Venice", 45.4408, 12.3155, "Europe/Rome", 1, 5),
    ],
  },
  nl: {
    key: "nl",
    name: "Netherlands",
    cities: [
      city("Amsterdam", 52.3676, 4.9041, "Europe/Amsterdam", -2, 5),
      city("Rotterdam", 51.9244, 4.4777, "Europe/Amsterdam", -1, 5),
      city("The Hague", 52.0705, 4.3007, "Europe/Amsterdam", 1, 5),
      city("Utrecht", 52.0907, 5.1214, "Europe/Amsterdam", 2, 10),
    ],
  },
  pt: {
    key: "pt",
    name: "Portugal",
    cities: [
      city("Lisbon", 38.7223, -9.1393, "Europe/Lisbon", 10, 100),
      city("Porto", 41.1579, -8.6291, "Europe/Lisbon", 50, 100),
      city("Faro", 37.0194, -7.9322, "Europe/Lisbon", 5, 20),
    ],
  },
});

export const NATIVE_EXPORT_COUNTRY_LIST: readonly { key: NativeExportCountryKey; name: string }[] = [
  { key: "us", name: "United States" },
  { key: "fr", name: "France" },
  { key: "es", name: "Spain" },
  { key: "uk", name: "United Kingdom" },
  { key: "de", name: "Germany" },
  { key: "it", name: "Italy" },
  { key: "nl", name: "Netherlands" },
  { key: "pt", name: "Portugal" },
  { key: "any", name: "Any region" },
];

export type PlatformProfile = {
  key: NativeExportPlatformKey;
  label: string;
  size: readonly [number, number] | null;
};

export const NATIVE_EXPORT_PLATFORMS: Readonly<Record<NativeExportPlatformKey, PlatformProfile>> = Object.freeze({
  original: { key: "original", label: "Original size", size: null },
  "instagram-reel": { key: "instagram-reel", label: "Instagram Reel (1080×1920)", size: [1080, 1920] },
  tiktok: { key: "tiktok", label: "TikTok (1080×1920)", size: [1080, 1920] },
  "facebook-reel": { key: "facebook-reel", label: "Facebook Reel (1080×1920)", size: [1080, 1920] },
  snapchat: { key: "snapchat", label: "Snapchat (1080×1920)", size: [1080, 1920] },
  "youtube-1080p": { key: "youtube-1080p", label: "YouTube 1080p (1920×1080)", size: [1920, 1080] },
  "x-twitter": { key: "x-twitter", label: "X / Twitter (1920×1080)", size: [1920, 1080] },
  "youtube-4k": { key: "youtube-4k", label: "YouTube 4K (3840×2160)", size: [3840, 2160] },
});

export const NATIVE_EXPORT_PLATFORM_LIST: readonly PlatformProfile[] = [
  NATIVE_EXPORT_PLATFORMS.original,
  NATIVE_EXPORT_PLATFORMS["instagram-reel"],
  NATIVE_EXPORT_PLATFORMS.tiktok,
  NATIVE_EXPORT_PLATFORMS["facebook-reel"],
  NATIVE_EXPORT_PLATFORMS.snapchat,
  NATIVE_EXPORT_PLATFORMS["youtube-1080p"],
  NATIVE_EXPORT_PLATFORMS["x-twitter"],
  NATIVE_EXPORT_PLATFORMS["youtube-4k"],
];

/** Cities available for a country key ("any" returns every city across all countries). */
export function citiesForCountry(country: NativeExportCountryKey): readonly CityProfile[] {
  if (country === "any") {
    return Object.values(NATIVE_EXPORT_COUNTRIES).flatMap((c) => c.cities);
  }
  return NATIVE_EXPORT_COUNTRIES[country]?.cities ?? NATIVE_EXPORT_COUNTRIES.us.cities;
}

export const FIXED_EXIF: Readonly<Record<string, string | number>> = Object.freeze({
  Make: "Apple",
  Orientation: "Horizontal (normal)",
  XResolution: 72,
  YResolution: 72,
  ResolutionUnit: "inches",
  YCbCrPositioning: "Centered",
  ExifVersion: "0232",
  FlashpixVersion: "0100",
  ColorSpace: "Uncalibrated",
  ComponentsConfiguration: "Y, Cb, Cr, -",
  ExposureProgram: "Program AE",
  MeteringMode: "Multi-segment",
  "EXIF:Flash": "Off, Did not fire",
  SensingMethod: "One-chip color area",
  SceneType: "Directly photographed",
  ExposureMode: "Auto",
  WhiteBalance: "Auto",
  SceneCaptureType: "Standard",
  ExposureCompensation: 0,
  FNumber: 1.8,
  ApertureValue: 1.8,
  FocalLength: 6.8,
  FocalLengthIn35mmFormat: 24,
  LensMake: "Apple",
  CompositeImage: "General Composite Image",
});

/** NE2 (2026-12-06) — ffmpeg threads for every VIDEO command (decoder, filters, encoder). "-threads 0" let ffmpeg/x264 size
 *  their thread pools (and the frame buffers each thread holds) from the HOST's core count, which a Trigger.dev container
 *  sees in full: the real Wan clip peaked at ~974 MB with 32 visible cores vs ~300 MB with 2 → killed on a 0.5 GB machine.
 *  A fixed count keeps memory independent of the host. Photos (NE1b) keep their command unchanged. */
export const NATIVE_EXPORT_FFMPEG_THREADS = 2;

export const NATIVE_EXPORT_RANGES = Object.freeze({
  coordJitter: 0.02,
  exposureTime: [1 / 3600, 1 / 13] as const,
  iso: [25, 1850] as const,
  brightness: [0.4, 9.6] as const,
  gpsSpeed: [0.2, 5.0] as const,
  gpsDirection: [0.0, 360.0] as const,
  gpsHposError: [3, 12] as const,
  captureAgeDays: 30,
  videoBitrateK: [7000, 8000] as const,
  videoTrimHead: [0.05, 0.09] as const,
  videoAtempo: [0.98, 1.04] as const,
  videoVolume: [0.98, 1.03] as const,
  locationAccuracy: [3.0, 15.0] as const,
  rotateDeg: [-0.28, 0.28] as const,
  cropScale: [0.994, 0.998] as const,
  cropScaleChance: 0.7,
  vignette: [0.065, 0.135] as const,
  noise: [3.6, 4.7] as const,
  unsharp: [0.62, 1.0] as const,
  lensK1: [0.004, 0.0056] as const,
  lensK2: [0.003, 0.0041] as const,
  edgeCrop: [0.005, 0.015] as const,
  jpegQuality: 2,
});

export const VIDEO_KEYS_FIXED: Readonly<Record<string, string>> = Object.freeze({
  "com.apple.quicktime.make": "Apple",
  "com.apple.quicktime.full-frame-rate-playback-intent": "1",
});
export const VIDEO_HANDLERS = Object.freeze({ v: "Core Media Video", a: "Core Media Audio" });
export const VIDEO_BRAND = "qt  ";

const COUNTRY_KEYS = new Set<string>(NATIVE_EXPORT_COUNTRY_LIST.map((c) => c.key));
const DEVICE_KEYS = new Set<string>(Object.keys(NATIVE_EXPORT_DEVICES));
const PLATFORM_KEYS = new Set<string>(Object.keys(NATIVE_EXPORT_PLATFORMS));

const asRec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Normalize a stored or incoming settings object (unknown/invalid values fall back to defaults). */
export function normalizeNativeExportSettings(raw: unknown): NativeExportSettings {
  const o = asRec(raw);
  const cRaw = typeof o.country === "string" ? o.country.trim().toLowerCase() : "";
  const country: NativeExportCountryKey = COUNTRY_KEYS.has(cRaw) ? (cRaw as NativeExportCountryKey) : DEFAULT_NATIVE_EXPORT_SETTINGS.country;

  const dRaw = typeof o.device === "string" ? o.device.trim().toLowerCase().replace(/[\s-]+/g, "") : "";
  const device: NativeExportDeviceKey = DEVICE_KEYS.has(dRaw) ? (dRaw as NativeExportDeviceKey) : DEFAULT_NATIVE_EXPORT_SETTINGS.device;

  const pRaw = typeof o.platform === "string" ? o.platform.trim().toLowerCase() : "";
  const platform: NativeExportPlatformKey = PLATFORM_KEYS.has(pRaw) ? (pRaw as NativeExportPlatformKey) : DEFAULT_NATIVE_EXPORT_SETTINGS.platform;

  let cityVal: string | null = null;
  if (typeof o.city === "string" && o.city.trim()) {
    const slug = citySlug(o.city);
    const allowed = citiesForCountry(country);
    if (allowed.some((c) => c.slug === slug)) cityVal = slug;
  }

  return {
    country,
    city: cityVal,
    device,
    platform,
    advanced: o.advanced === true,
    selfOverlay: o.selfOverlay === undefined ? true : o.selfOverlay !== false,
    removeAudio: o.removeAudio === true,
  };
}

/** Read a character's saved Native Export settings from characters.settings.native_export (null if unset). */
export function nativeExportOfSettings(settings: unknown): NativeExportSettings | null {
  const o = asRec(settings);
  if (!o.native_export || typeof o.native_export !== "object" || Array.isArray(o.native_export)) return null;
  return normalizeNativeExportSettings(o.native_export);
}

/** Validate `native_export` on POST /api/ct-export. Absent = disabled (backwards-compatible with callers that omit it). */
export function readNativeExportRequest(raw: unknown): { ok: NativeExportRequest | null } | { error: string } {
  if (raw === undefined || raw === null) return { ok: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "native_export must be an object." };
  const o = raw as Record<string, unknown>;
  if (o.enabled === false) return { ok: { ...normalizeNativeExportSettings(o), enabled: false } };
  if (o.country !== undefined) {
    const c = typeof o.country === "string" ? o.country.trim().toLowerCase() : "";
    if (!COUNTRY_KEYS.has(c)) return { error: `Unknown native_export country: ${String(o.country)}.` };
  }
  if (o.device !== undefined) {
    const d = typeof o.device === "string" ? o.device.trim().toLowerCase().replace(/[\s-]+/g, "") : "";
    if (!DEVICE_KEYS.has(d)) return { error: `Unknown native_export device: ${String(o.device)}.` };
  }
  if (o.platform !== undefined) {
    const p = typeof o.platform === "string" ? o.platform.trim().toLowerCase() : "";
    if (!PLATFORM_KEYS.has(p)) return { error: `Unknown native_export platform: ${String(o.platform)}.` };
  }
  const normalized = normalizeNativeExportSettings(o);
  if (typeof o.city === "string" && o.city.trim() && normalized.city === null) {
    return { error: `Unknown city "${o.city}" for region "${normalized.country}".` };
  }
  return { ok: { ...normalized, enabled: true } };
}
