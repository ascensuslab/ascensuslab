// NE1 (2026-12-05) — Per-export profile synthesis: capture time, region coordinates, and correlated camera exposure.
// PURE (no Node I/O; uses standard Intl.DateTimeFormat for IANA timezone resolution).

import {
  NATIVE_EXPORT_COUNTRIES,
  NATIVE_EXPORT_DEVICES,
  NATIVE_EXPORT_RANGES,
  citiesForCountry,
  citySlug,
  type NativeExportCountryKey,
  type NativeExportDeviceKey,
} from "./profiles";

export type RandomFn = () => number;

export function randUniform(lo: number, hi: number, rng: RandomFn = Math.random): number {
  return lo + rng() * (hi - lo);
}

export function randInt(lo: number, hi: number, rng: RandomFn = Math.random): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function randChoice<T>(list: readonly T[], rng: RandomFn = Math.random): T {
  return list[Math.floor(rng() * list.length)];
}

export type SynthesizedDevice = {
  key: NativeExportDeviceKey;
  model: string;
  lensInfo: string;
  lensModel: string;
  software: string;
  makernote: "iphone17pro" | "iphone16pro";
};

export type SynthesizedLocation = {
  city: string;
  lat: number;
  lon: number;
  alt: number;
  tz: string;
  speed: number;
  imgDirection: number;
  destBearing: number;
  hposError: number;
};

export type SynthesizedTime = {
  /** YYYY:MM:DD HH:MM:SS in the city's local timezone */
  localExif: string;
  /** YYYY-MM-DDTHH:MM:SS±HHMM for com.apple.quicktime.creationdate */
  localQuickTime: string;
  /** YYYY-MM-DDTHH:MM:SSZ for QuickTime creation_time */
  utcIso: string;
  /** HH:MM:SS in UTC for GPSTimeStamp */
  utcTimeExif: string;
  /** YYYY:MM:DD in UTC for GPSDateStamp */
  utcDateExif: string;
  /** ±HH:MM for OffsetTime* */
  offset: string;
  /** ±HHMM */
  offsetCompact: string;
  /** 3-digit millisecond string 000–999 */
  subsec: string;
  /** UTC epoch seconds for filesystem mtime alignment */
  utcEpochSec: number;
};

export type SynthesizedExposure = {
  exposureTime: number;
  shutterSpeed: number;
  iso: number;
  brightness: number;
};

export type SynthesizedIdentity = {
  device: SynthesizedDevice;
  loc: SynthesizedLocation;
  time: SynthesizedTime;
  exposure: SynthesizedExposure;
  locationShort: string;
  locationIso6709: string;
  locationAccuracy: string;
};

export function pickDevice(deviceKey: NativeExportDeviceKey = "iphone17promax", rng: RandomFn = Math.random): SynthesizedDevice {
  const dev = NATIVE_EXPORT_DEVICES[deviceKey] ?? NATIVE_EXPORT_DEVICES.iphone17promax;
  const software = randChoice(dev.software, rng);
  return {
    key: dev.key,
    model: dev.model,
    lensInfo: dev.lensInfo,
    lensModel: `${dev.model} back triple camera 6.765mm f/1.78`,
    software,
    makernote: dev.makernote,
  };
}

export function pickLocation(
  country: NativeExportCountryKey = "us",
  city: string | null = null,
  rng: RandomFn = Math.random,
): SynthesizedLocation {
  let pool = country === "any" ? citiesForCountry("any") : (NATIVE_EXPORT_COUNTRIES[country]?.cities ?? NATIVE_EXPORT_COUNTRIES.us.cities);
  if (city) {
    const wanted = citySlug(city);
    const filtered = pool.filter((c) => c.slug === wanted);
    if (filtered.length > 0) pool = filtered;
  }
  const picked = randChoice(pool, rng);
  const jitter = NATIVE_EXPORT_RANGES.coordJitter;
  return {
    city: picked.name,
    lat: picked.lat + randUniform(-jitter, jitter, rng),
    lon: picked.lon + randUniform(-jitter, jitter, rng),
    alt: randInt(picked.altMin, picked.altMax, rng),
    tz: picked.tz,
    speed: Number(randUniform(NATIVE_EXPORT_RANGES.gpsSpeed[0], NATIVE_EXPORT_RANGES.gpsSpeed[1], rng).toFixed(2)),
    imgDirection: Number(randUniform(NATIVE_EXPORT_RANGES.gpsDirection[0], NATIVE_EXPORT_RANGES.gpsDirection[1], rng).toFixed(2)),
    destBearing: Number(randUniform(NATIVE_EXPORT_RANGES.gpsDirection[0], NATIVE_EXPORT_RANGES.gpsDirection[1], rng).toFixed(2)),
    hposError: randInt(NATIVE_EXPORT_RANGES.gpsHposError[0], NATIVE_EXPORT_RANGES.gpsHposError[1], rng),
  };
}

const pad2 = (n: number): string => String(Math.trunc(Math.abs(n))).padStart(2, "0");

/** Resolve IANA timezone wall clock & UTC offset at `date` using standard Intl.DateTimeFormat. */
export function resolveTimeInZone(date: Date, tzName: string): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
  offset: string;
} {
  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tzName,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    const y = Number(parts.year);
    const mo = Number(parts.month);
    const d = Number(parts.day);
    const h = Number(parts.hour === "24" ? "0" : parts.hour);
    const mi = Number(parts.minute);
    const s = Number(parts.second);
    // Compute signed UTC offset in minutes by comparing local wall-clock treated as UTC vs actual UTC
    const asUtcMs = Date.UTC(y, mo - 1, d, h, mi, s);
    const actualSecMs = Math.floor(date.getTime() / 1000) * 1000;
    const offsetMin = Math.round((asUtcMs - actualSecMs) / 60_000);
    const sign = offsetMin >= 0 ? "+" : "-";
    const absMin = Math.abs(offsetMin);
    const offset = `${sign}${pad2(Math.floor(absMin / 60))}:${pad2(absMin % 60)}`;
    return {
      year: String(y).padStart(4, "0"),
      month: pad2(mo),
      day: pad2(d),
      hour: pad2(h),
      minute: pad2(mi),
      second: pad2(s),
      offset,
    };
  } catch {
    return {
      year: String(date.getUTCFullYear()).padStart(4, "0"),
      month: pad2(date.getUTCMonth() + 1),
      day: pad2(date.getUTCDate()),
      hour: pad2(date.getUTCHours()),
      minute: pad2(date.getUTCMinutes()),
      second: pad2(date.getUTCSeconds()),
      offset: "+00:00",
    };
  }
}

export function pickTime(tzName: string, rng: RandomFn = Math.random, nowMs: number = Date.now()): SynthesizedTime {
  const ageSec = randUniform(0, NATIVE_EXPORT_RANGES.captureAgeDays * 86_400, rng);
  const utc = new Date(nowMs - ageSec * 1000);
  const local = resolveTimeInZone(utc, tzName);
  const offsetCompact = local.offset.replace(":", "");
  const utcY = String(utc.getUTCFullYear()).padStart(4, "0");
  const utcMo = pad2(utc.getUTCMonth() + 1);
  const utcD = pad2(utc.getUTCDate());
  const utcH = pad2(utc.getUTCHours());
  const utcMi = pad2(utc.getUTCMinutes());
  const utcS = pad2(utc.getUTCSeconds());

  return {
    localExif: `${local.year}:${local.month}:${local.day} ${local.hour}:${local.minute}:${local.second}`,
    localQuickTime: `${local.year}-${local.month}-${local.day}T${local.hour}:${local.minute}:${local.second}${offsetCompact}`,
    utcIso: `${utcY}-${utcMo}-${utcD}T${utcH}:${utcMi}:${utcS}Z`,
    utcTimeExif: `${utcH}:${utcMi}:${utcS}`,
    utcDateExif: `${utcY}:${utcMo}:${utcD}`,
    offset: local.offset,
    offsetCompact,
    subsec: String(randInt(0, 999, rng)).padStart(3, "0"),
    utcEpochSec: Math.floor(utc.getTime() / 1000),
  };
}

export function pickExposure(rng: RandomFn = Math.random): SynthesizedExposure {
  const [loB, hiB] = NATIVE_EXPORT_RANGES.brightness;
  const brightness = randUniform(loB, hiB, rng);
  const t = (brightness - loB) / (hiB - loB);

  const [loE, hiE] = NATIVE_EXPORT_RANGES.exposureTime;
  let exposure = Math.exp(Math.log(hiE) + t * (Math.log(loE) - Math.log(hiE)));
  exposure *= randUniform(0.85, 1.15, rng);
  exposure = Math.min(Math.max(exposure, loE), hiE);

  const [loI, hiI] = NATIVE_EXPORT_RANGES.iso;
  let iso = Math.exp(Math.log(hiI) + t * (Math.log(loI) - Math.log(hiI)));
  iso = Math.trunc(Math.min(Math.max(iso * randUniform(0.8, 1.25, rng), loI), hiI));

  return {
    exposureTime: exposure,
    shutterSpeed: exposure * randUniform(0.995, 1.005, rng),
    iso,
    brightness: Number(brightness.toFixed(2)),
  };
}

export function pickSubjectArea(width: number, height: number, rng: RandomFn = Math.random): string {
  const wMin = Math.max(1, Math.trunc(width * 0.15));
  const wMax = Math.max(wMin, Math.trunc(width * 0.45));
  const hMin = Math.max(1, Math.trunc(height * 0.12));
  const hMax = Math.max(hMin, Math.trunc(height * 0.35));
  const w = randInt(wMin, wMax, rng);
  const h = randInt(hMin, hMax, rng);
  const cxLo = Math.trunc(w / 2);
  const cxHi = Math.max(cxLo + 1, width - Math.trunc(w / 2));
  const cyLo = Math.trunc(h / 2);
  const cyHi = Math.max(cyLo + 1, height - Math.trunc(h / 2));
  const cx = randInt(cxLo, cxHi, rng);
  const cy = randInt(cyLo, cyHi, rng);
  return `${cx} ${cy} ${w} ${h}`;
}

/** Format an unpadded QuickTime ISO 6709 location string, e.g. `+40.7864-73.9696+37.000/`.
 *  CRITICAL: never zero-pad degrees — exiftool drops longitude/altitude if padded. */
export function formatIso6709(lat: number, lon: number, alt?: number | null): string {
  const sLat = `${lat >= 0 ? "+" : ""}${lat.toFixed(4)}`;
  const sLon = `${lon >= 0 ? "+" : ""}${lon.toFixed(4)}`;
  let out = `${sLat}${sLon}`;
  if (alt !== undefined && alt !== null) {
    out += `${alt >= 0 ? "+" : ""}${alt.toFixed(3)}`;
  }
  return `${out}/`;
}

export function synthesizeIdentity(
  opts: { country?: NativeExportCountryKey; city?: string | null; device?: NativeExportDeviceKey } = {},
  rng: RandomFn = Math.random,
  nowMs: number = Date.now(),
): SynthesizedIdentity {
  const device = pickDevice(opts.device ?? "iphone17promax", rng);
  const loc = pickLocation(opts.country ?? "us", opts.city ?? null, rng);
  const time = pickTime(loc.tz, rng, nowMs);
  const exposure = pickExposure(rng);
  const [accLo, accHi] = NATIVE_EXPORT_RANGES.locationAccuracy;
  return {
    device,
    loc,
    time,
    exposure,
    locationShort: formatIso6709(loc.lat, loc.lon),
    locationIso6709: formatIso6709(loc.lat, loc.lon, loc.alt),
    locationAccuracy: randUniform(accLo, accHi, rng).toFixed(6),
  };
}

/** Generate an iPhone Camera Roll filename (`IMG_XXXX.jpeg` or `IMG_XXXX.mov`). */
export function nextImgFilename(kind: "image" | "video", rng: RandomFn = Math.random): string {
  const num = randInt(1200, 8600, rng);
  return `IMG_${num}.${kind === "video" ? "mov" : "jpeg"}`;
}
