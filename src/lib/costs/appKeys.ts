// Settings › Costs › "Keys the app uses" (SR4, 2026-12-15 — docs/SETTINGS.md "Costs"): THE inventory of every server-side
// SECRET the app (Vercel) and the worker (Trigger.dev, src/trigger + the src/lib it bundles) read — the name, the service,
// what it does in plain words, where it is set. Server only (overviewServer.ts); the browser sees the route's rows.
//
// The page shows, per name, whether it is SET in this deployment. `keysPresence` tests presence ONLY —
// `Boolean(env[name]?.trim())`: a value is never returned, logged, hashed or cut (not even its last four).
//
// The account's own provider keys (Atlas Cloud, OpenRouter, RunPod — docs/PROVIDER_KEYS.md) are NOT env: they are stored
// encrypted per account and listed in Settings › API keys.
//
// `APP_SETTINGS` lists the other names the code reads — public (NEXT_PUBLIC_*) names aside — that are not secrets (addresses,
// ids, paths, model names, flags). scripts/costs-overview-golden.mts reads every env name in src/ + trigger.config.ts and
// FAILS on one that is in neither list: a new secret is listed here (or named a setting) the day it is added.

export type KeyPlace = "Vercel" | "GitHub secret (deploy)" | "Trigger.dev";

export type AppKey = { name: string; service: string; purpose: string; where: readonly KeyPlace[] };

const V: KeyPlace = "Vercel";
const GH: KeyPlace = "GitHub secret (deploy)";
const T: KeyPlace = "Trigger.dev";

export const APP_KEYS: readonly AppKey[] = [
  { name: "SUPABASE_SERVICE_ROLE_KEY", service: "Supabase", purpose: "Reads and writes the database on the server", where: [V, T] },
  { name: "ATLAS_KEY_SECRET", service: "Ascensus Lab", purpose: "Locks the saved API keys; signs the worker's voice steps", where: [V, T] },
  { name: "CLOUDFLARE_R2_ACCESS_KEY_ID", service: "Cloudflare R2", purpose: "Stores and reads the pictures and videos", where: [V, T] },
  { name: "CLOUDFLARE_R2_SECRET_ACCESS_KEY", service: "Cloudflare R2", purpose: "Stores and reads the pictures and videos", where: [V, T] },
  { name: "TRIGGER_SECRET_KEY", service: "Trigger.dev", purpose: "Starts the worker's runs", where: [V] },
  { name: "WORKFLOWS_TICK_SECRET", service: "Ascensus Lab", purpose: "Lets the database's minute clock move waiting runs", where: [V] },
  { name: "CRON_SECRET", service: "Vercel cron", purpose: "Lets the nightly jobs in (the backup, the reconcile)", where: [V] },
  { name: "RUNPOD_WEBHOOK_TOKEN", service: "RunPod", purpose: "Checks the face swap's finished-job calls", where: [V, T] },
  { name: "ELEVENLABS_API_KEY", service: "ElevenLabs", purpose: "Dubbing, Her voice, ElevenLabs Lip Sync V1, voice credits", where: [GH] },
  { name: "CLAUDE_GATEWAY_URL", service: "Claude gateway", purpose: "Where the voice lines are rewritten", where: [GH] },
  { name: "CLAUDE_GATEWAY_TOKEN", service: "Claude gateway", purpose: "Signs in to the voice rewrite", where: [GH] },
  { name: "LLM_API_KEY", service: "OpenRouter", purpose: "The voice rewrite when the gateway is off", where: [V] },
  { name: "WAVESPEED_API_KEY", service: "WaveSpeed", purpose: "Lip-sync and the depth map", where: [V] },
  { name: "RESEND_API_KEY", service: "Resend", purpose: "Sends the app's emails", where: [V] },
  { name: "GITHUB_SYNC_TOKEN", service: "GitHub", purpose: "Starts the models sync (adds new models)", where: [V] },
  { name: "TRENDING_API_KEY", service: "Agency CRM", purpose: "Reads Adam's agency feed (Trending)", where: [V, T] },
  { name: "TRENDING_WEBHOOK_SECRET", service: "Agency CRM", purpose: "Checks the feed's webhook calls", where: [V] },
  { name: "CT_EXPORT_API_KEY", service: "Agency CRM", purpose: "Sends to the Content Tracker", where: [V, T] },
  { name: "NOWPAYMENTS_API_KEY", service: "NOWPayments", purpose: "Crypto top-ups (switched off)", where: [V] },
  { name: "NOWPAYMENTS_IPN_SECRET", service: "NOWPayments", purpose: "Checks the top-up calls (switched off)", where: [V] },
];

/** The names the code reads that are NOT secrets (and not NEXT_PUBLIC_*): never shown, listed so the inventory is whole. */
export const APP_SETTINGS: readonly string[] = [
  // addresses and ids
  "APP_URL", "ATLAS_WEBHOOK_BASE_URL", "CLOUDFLARE_R2_PUBLIC_URL", "R2_ENDPOINT", "R2_BUCKET", "R2_BACKUP_BUCKET", "TRENDING_API_URL",
  "ELEVENLABS_BASE_URL", "ELEVENLABS_MENU_COLLECTION_ID", "ELEVENLABS_MENU_COLLECTION_NAME", "LLM_BASE_URL", "AGENCY_TEAM_ACCOUNT_ID",
  "TRIGGER_PROJECT_REF", "LEGACY_APP_HOSTS", "MAIL_FROM", "RV_PREVIEW_EMAILS",
  // models and limits
  "CATEGORY_MODEL", "SPOKEN_MODEL_PRIMARY", "SPOKEN_MODEL_BACKUP", "VOICE_NOTE_MODEL", "VOICE_DAILY_LINES", "TRENDING_MAX_COPY_BYTES",
  // switches
  "PAYMENTS_ENABLED", "TRENDING_SOURCE", "VOICE_STORE", "FX_GOLDEN_RECORD",
  // paths (the worker's image)
  "VOICE_STORE_DIR", "FFMPEG_PATH", "FFPROBE_PATH", "EXIFTOOL_PATH", "POSE_PYTHON", "HAPPYWAN_DRIVER_PY",
  // the platform's own
  "NODE_ENV", "VERCEL", "VERCEL_ENV", "VERCEL_REGION",
];

export type KeyPresence = { name: string; service: string; purpose: string; where: string; set: boolean };

/** Each secret's row with `set` = present in this deployment's env. Presence ONLY: nothing of a value leaves this function. */
export function keysPresence(env: Readonly<Record<string, string | undefined>> = process.env, list: readonly AppKey[] = APP_KEYS): KeyPresence[] {
  return list.map((k) => ({ name: k.name, service: k.service, purpose: k.purpose, where: k.where.join(" · "), set: Boolean(env[k.name]?.trim()) }));
}
