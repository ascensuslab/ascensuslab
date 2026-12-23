// MK1 (2026-12-21) — a character's MARKET: the country her content is made for (Bartolic: "valentine is french and
// elena in american, so just add flag to characters and a argument for country"). Stored as characters.settings.market
// (absent / null = not set); shown as her flag on the Characters card, her page's header and its switcher.
// PURE (client-safe). The countries are the Native Export's (nativeExport/profiles.ts): ONE country list in the app, so
// a market is always a country her Content Tracker files can be placed in. Her Native Export settings
// (settings.native_export, the Send dialog's remembered choice) stay their own: a market changes nothing there.

import { NATIVE_EXPORT_COUNTRIES, type NativeExportCountryKey } from "@/lib/nativeExport/profiles";

/** a market = one of the Native Export's countries ("us", "fr", …; never "any") */
export type MarketKey = Exclude<NativeExportCountryKey, "any">;

/** every market, in the Native Export's order (the picker's rows) */
export const MARKETS: readonly { key: MarketKey; name: string }[] = Object.values(NATIVE_EXPORT_COUNTRIES).map((c) => ({ key: c.key, name: c.name }));

const KEYS: ReadonlySet<string> = new Set(MARKETS.map((m) => m.key));

export const isMarket = (v: unknown): v is MarketKey => typeof v === "string" && KEYS.has(v);

/** "France" — "" for no market */
export const marketName = (key: MarketKey | null | undefined): string => (key && NATIVE_EXPORT_COUNTRIES[key]?.name) || "";

/** her market from a character's settings (anything; a stored value that is not a market reads as none) */
export function marketOf(settings: unknown): MarketKey | null {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
  const v = (settings as Record<string, unknown>).market;
  return isMarket(v) ? v : null;
}

/** the words the page shows */
export const MARKET_COPY = {
  label: "Market",
  none: "none yet",
  pick: "Pick her market",
  clear: "No market",
  tip: (name: string) => `Her market: ${name}`,
  failed: "Her market could not be saved",
} as const;
