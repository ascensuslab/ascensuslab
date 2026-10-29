// The brand (BR1, 2026-10-29 — Daniel: Realstagram's code is copied once into the agency's own repository and becomes
// "Ascensus Lab", a separate product on separate accounts; Realstagram itself stays Realstagram). THE one place the
// product's name and hosts are spelled: every reader in src/ takes them from here. Each value comes from a NEXT_PUBLIC_
// env with Realstagram's value as the default — no env set = Realstagram, byte for byte. A blank env counts as unset.
// Server + client safe (no Node-only import): Next inlines the NEXT_PUBLIC_ reads at build time, so the browser and the
// server read the same values. docs/BRAND.md has every setting, what is NOT one, and "Making a copy".

const pick = (v: string | undefined, d: string): string => (v && v.trim() ? v.trim() : d);
const noSlash = (v: string): string => v.replace(/\/+$/, "");

/** Realstagram's slug — also the LEGACY spelling a copy keeps accepting: model ids "realstagram/…" and workflow export
 *  files with app "realstagram" made before the copy (isOwnModelId, isOwnExportApp). */
export const LEGACY_SLUG = "realstagram";

export const BRAND = {
  /** the product's name: the page title, the wordmark, the strip's logo, the MCP's instructions, the order line */
  name: pick(process.env.NEXT_PUBLIC_BRAND_NAME, "Realstagram"),
  /** lower-case, no spaces: the MCP server's name, the model-id prefix, the export file's `app`, the bucket defaults */
  slug: pick(process.env.NEXT_PUBLIC_BRAND_SLUG, LEGACY_SLUG).toLowerCase(),
  /** the FINAL host (www — the apex redirects to it), no trailing slash */
  appUrl: noSlash(pick(process.env.NEXT_PUBLIC_APP_URL, "https://www.realstagram.ai")),
  /** the public storage host (the R2 bucket's custom domain — a subdomain of the app's domain), no trailing slash */
  storageUrl: noSlash(pick(process.env.NEXT_PUBLIC_STORAGE_URL, "https://storage.realstagram.ai")),
  /** the synthetic domain username-only accounts sign in on: <username>@<domain> (lib/auth.ts, create_client) */
  clientEmailDomain: pick(process.env.NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN, "clients.realstagram.ai").toLowerCase(),
} as const;

/** The app's own origins: appUrl's and the apex (appUrl with a leading "www." removed), de-duplicated — the cross-site
 *  rule's production pair (lib/crossSite.ts APP_ORIGINS). Realstagram: www.realstagram.ai and realstagram.ai. */
export function appOrigins(): string[] {
  let origin = BRAND.appUrl;
  try {
    origin = new URL(BRAND.appUrl).origin;
  } catch {
    // a malformed value is taken as written
  }
  return [...new Set([origin, origin.replace(/^(https?:\/\/)www\./i, "$1")])];
}

/** the product token in the Atlas User-Agent (lib/atlas.ts ATLAS_UA — "…(KHTML, like Gecko) Realstagram/1.0"; a name with
 *  spaces loses them: a product token has none) */
export const userAgent = `${BRAND.name.replace(/\s+/g, "")}/1.0`;

/** "<slug>/" — the prefix the provider's own models carry where the product shows / hands out their ids */
export const ownModelPrefix = (): string => `${BRAND.slug}/`;
/** The rest of an own-model id after its prefix — the brand's "<slug>/" or the legacy "realstagram/" — else null. */
export function ownModelRest(id: string): string | null {
  for (const p of [ownModelPrefix(), `${LEGACY_SLUG}/`]) if (id.startsWith(p)) return id.slice(p.length);
  return null;
}
/** an id under the brand's prefix or the legacy one (both spellings run) */
export const isOwnModelId = (id: string): boolean => ownModelRest(id) !== null;

/** a workflow export file's `app` an import takes: the brand's slug, or the legacy "realstagram" */
export const isOwnExportApp = (app: unknown): boolean => app === BRAND.slug || app === LEGACY_SLUG;

/** The storage base the own-file checks and the server's URL builders use, no trailing slash: CLOUDFLARE_R2_PUBLIC_URL
 *  when set (server only — the browser has no such env and takes BRAND.storageUrl), else BRAND.storageUrl. A deployment
 *  that sets CLOUDFLARE_R2_PUBLIC_URL sets NEXT_PUBLIC_STORAGE_URL to the same value, or the browser's checks and the
 *  server's disagree (docs/BRAND.md). lib/r2.ts R2_PUBLIC is this. */
export const storageBase = (): string => (process.env.CLOUDFLARE_R2_PUBLIC_URL ?? BRAND.storageUrl).replace(/\/+$/, "");
