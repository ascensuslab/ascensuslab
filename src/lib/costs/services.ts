// Settings › Costs (SR4, 2026-12-15 — docs/SETTINGS.md "Costs"): the services the app pays for, as STATIC FACTS. Read by the
// server only (src/lib/costs/overviewServer.ts → GET /api/account/costs-overview); the browser sees what the route answers.
// Bartolic, 2026-12-15: "for owners i want the settings to currently display current cost in settings too like all the
// subscriptions that are being used too and like all the api keys that are used in the app".
//
// Every fact comes from the running-cost audit of 2026-12-14 (read-only, a point in time) unless its comment says otherwise,
// and carries its date (`asOf`) — the page shows "as of 14 Dec" beside it, never as a live number. A value nobody knows is
// "—" (`plan: null`, `price: { kind: "unknown" }`), never a guess. Updating a price = ONE edit here (+ `asOf`).
//
// `live` names the free read the server makes for the "Now" column (overviewServer.ts): Atlas Cloud and OpenRouter on the
// account's ACTIVE key (the same reads as Settings › API keys), ElevenLabs on ELEVENLABS_API_KEY (lib/dubbing/subscription.ts),
// WaveSpeed on WAVESPEED_API_KEY (GET /api/v3/balance). null = no free read (RunPod's key reads no balance — PROVIDER_KEYS.md;
// the rest have no key on the server) → "—".
// `billingUrl` = the vendor's public billing / dashboard page: a static https URL, no account id, no token.

export const COSTS_AS_OF = "2026-12-14";

export type LiveRead = "atlas" | "openrouter" | "elevenlabs" | "wavespeed";

/** monthly = a plan's fee (counted in "Subscriptions a month"); usage = a metered bill, ≈ a month at the recent pace (shown,
 *  not counted); free; payg = pay as you go; prepaid = a balance topped up ahead; unknown = "—". */
export type ServicePrice =
  | { kind: "monthly"; usd: number; approx?: true; plus?: "usage" }
  | { kind: "usage"; usd: number }
  | { kind: "free" }
  | { kind: "payg" }
  | { kind: "prepaid" }
  | { kind: "unknown" };

export type ServiceFact = {
  id: string;
  name: string;
  /** the plan's name; null = not known ("—") */
  plan: string | null;
  price: ServicePrice;
  /** what the app uses it for, in a few words */
  purpose: string;
  /** one short fact under the price (null = none) */
  note: string | null;
  billingUrl: string;
  live: LiveRead | null;
  asOf: string;
};

export const SERVICES: readonly ServiceFact[] = [
  // audit 2026-12-14: Supabase Pro, $25 a month; the Micro compute add-on is covered by the plan's compute credit
  { id: "supabase", name: "Supabase", plan: "Pro", price: { kind: "monthly", usd: 25 }, purpose: "Database and sign-in", note: "Micro compute inside its credit", billingUrl: "https://supabase.com/dashboard/org/_/billing", live: null, asOf: COSTS_AS_OF },
  // audit 2026-12-14: Vercel Pro, $20 a month + usage; the period starts on the 4th; usage so far inside the included $20
  // credit (≈ $1.51 a day at list prices)
  { id: "vercel", name: "Vercel", plan: "Pro", price: { kind: "monthly", usd: 20, plus: "usage" }, purpose: "Hosts the app", note: "Usage inside the $20 credit so far · ≈ $1.51 a day", billingUrl: "https://vercel.com/dashboard", live: null, asOf: COSTS_AS_OF },
  // the plan from lib/dubbing/price.ts (DUB_CREDIT_USD: "Creator, 121,000 credits a month for $22", ElevenLabs › Subscription,
  // read 2026-12-12); the audit of 2026-12-14 lists it as a subscription. Its usage is live (lib/dubbing/subscription.ts).
  { id: "elevenlabs", name: "ElevenLabs", plan: "Creator", price: { kind: "monthly", usd: 22 }, purpose: "Dubbing, Her voice and ElevenLabs Lip Sync V1", note: null, billingUrl: "https://elevenlabs.io/app/subscription", live: "elevenlabs", asOf: COSTS_AS_OF },
  // audit 2026-12-14: the domains (ascensuslab.com, ascensusapp.com, realstagram.ai on Cloudflare Registrar) ≈ $8 a month
  { id: "domains", name: "Domains", plan: "Cloudflare Registrar", price: { kind: "monthly", usd: 8, approx: true }, purpose: "The app's web addresses", note: null, billingUrl: "https://dash.cloudflare.com/?to=/:account/domains", live: null, asOf: COSTS_AS_OF },
  // audit 2026-12-14: the organisation is on GitHub Free — Actions 2,000 minutes a month; December's limit was hit on
  // 2026-12-15 (deploys don't start until a budget is added or 1 January)
  { id: "github", name: "GitHub", plan: "Free", price: { kind: "free" }, purpose: "The code and the deploys", note: "2,000 Actions minutes a month · December's ran out 15 Dec", billingUrl: "https://github.com/organizations/ascensuslab/settings/billing", live: null, asOf: COSTS_AS_OF },
  // audit 2026-12-14: compute ≈ $11.41 over the last 30 days; the plan is not readable by the API ("—")
  { id: "trigger", name: "Trigger.dev", plan: null, price: { kind: "usage", usd: 11.41 }, purpose: "The worker that runs workflow steps", note: "Compute, the last 30 days", billingUrl: "https://cloud.trigger.dev", live: null, asOf: COSTS_AS_OF },
  // audit 2026-12-14: R2 ≈ 1,078 GB stored ≈ $16 a month
  { id: "r2", name: "Cloudflare R2", plan: "Pay for storage", price: { kind: "usage", usd: 16 }, purpose: "Stores every picture and video", note: "≈ 1,078 GB stored", billingUrl: "https://dash.cloudflare.com/?to=/:account/r2/overview", live: null, asOf: COSTS_AS_OF },
  // audit 2026-12-14: prepaid per key — the video and picture models, the biggest cost (≈ $920 a month at the recent pace)
  { id: "atlas", name: "Atlas Cloud", plan: "Account keys", price: { kind: "prepaid" }, purpose: "Video and picture models", note: "≈ $920 a month at the recent pace", billingUrl: "https://www.atlascloud.ai/console/billing", live: "atlas", asOf: COSTS_AS_OF },
  // audit 2026-12-14: prepaid (the LLM steps)
  { id: "openrouter", name: "OpenRouter", plan: "Account keys", price: { kind: "prepaid" }, purpose: "The LLM steps", note: null, billingUrl: "https://openrouter.ai/settings/credits", live: "openrouter", asOf: COSTS_AS_OF },
  // audit 2026-12-14: pay as you go (one face-swap endpoint); its key reads no balance (docs/PROVIDER_KEYS.md) → "—"
  { id: "runpod", name: "RunPod", plan: "Account keys", price: { kind: "payg" }, purpose: "The face swap (one endpoint)", note: null, billingUrl: "https://www.runpod.io/console/user/billing", live: null, asOf: COSTS_AS_OF },
  // audit 2026-12-14: pay as you go (lip-sync, the depth map) on the app's own key; the balance is a free GET
  { id: "wavespeed", name: "WaveSpeed", plan: "The app's key", price: { kind: "payg" }, purpose: "Lip-sync and the depth map", note: null, billingUrl: "https://wavespeed.ai/top-up", live: "wavespeed", asOf: COSTS_AS_OF },
  // audit 2026-12-14: the emails — the plan is not known ("—")
  { id: "resend", name: "Resend", plan: null, price: { kind: "unknown" }, purpose: "The app's emails", note: null, billingUrl: "https://resend.com/settings/billing", live: null, asOf: COSTS_AS_OF },
];

const whole = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

/** the Price column: "$25 a month" · "≈ $8 a month" · "$20 a month + usage" · "≈ $16 a month" (usage) · "Free" ·
 *  "Pay as you go" · "Prepaid" · "—" */
export function priceText(p: ServicePrice): string {
  switch (p.kind) {
    case "monthly":
      return `${p.approx ? "≈ " : ""}${whole(p.usd)} a month${p.plus ? " + usage" : ""}`;
    case "usage":
      return `≈ ${whole(p.usd)} a month`;
    case "free":
      return "Free";
    case "payg":
      return "Pay as you go";
    case "prepaid":
      return "Prepaid";
    default:
      return "—";
  }
}

/** "Subscriptions a month": the plans' monthly fees (kind monthly) — the metered bills are shown, not counted */
export function subscriptionsOf(list: readonly ServiceFact[] = SERVICES): { usd: number; count: number; approx: boolean } {
  const plans = list.filter((s) => s.price.kind === "monthly");
  const usd = plans.reduce((sum, s) => sum + (s.price.kind === "monthly" ? s.price.usd : 0), 0);
  return { usd: Math.round(usd * 100) / 100, count: plans.length, approx: plans.some((s) => s.price.kind === "monthly" && !!s.price.approx) };
}
