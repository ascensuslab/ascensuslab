// SR4 (2026-12-15 — docs/SETTINGS.md "Costs"; docs/changes/2026-12-15-settings-costs-sr4.md): Settings › Costs, offline.
// Free, NO network (every fetch is a fixture or throws), no database (the session and the service-role client are fakes
// through apiRoute.setSessionDeps), nothing written anywhere. The live reads can only be proven on fixtures here: the
// container cannot reach api.atlascloud.ai / openrouter.ai / api.elevenlabs.io / api.wavespeed.ai.
//   A  the key inventory (lib/costs/appKeys.ts): every env name the code reads (src/ + trigger.config.ts — process.env.X,
//      env.X, env["X"], a destructured process.env, an *ENV_NAMES list) is NEXT_PUBLIC_*, a listed secret (APP_KEYS) or a
//      listed setting (APP_SETTINGS) — a new secret nobody listed FAILS (planted); a setting never looks like a secret; no
//      stale or duplicate row; the brief's names are there; each row says the service, what it does, where it is set; the
//      deploy Action's runtime secrets read by the app are listed as GitHub secrets
//   B  presence only: keysPresence answers set / missing from fake values and none of a value (not its last four) is in
//      the answer; whitespace = missing; the modules never cut, hash or log a value
//   C  the static facts (lib/costs/services.ts): dated 2026-12-14, the audit's numbers, the words of the Price column, the
//      plans' sum ("Subscriptions a month"), unknowns "—", static https billing pages without ids or tokens
//   D  the live reads on fixture answers: Atlas (the account's active key, decrypted on the server: "$2,626 left" · the key's
//      name ····last4), OpenRouter ("$x left" / "$y used"), ElevenLabs ("130,423 of 307,080 used" · left · resets),
//      WaveSpeed (GET /api/v3/balance → "$50.25 left"); refusals and odd answers → "Could not read" in words; no key → "—";
//      every request a GET
//   E  the timeout: 3 s per read (a read that never answers → "did not answer in 3 s"), the reads in parallel, a throw's
//      text never passed on, the missing ATLAS_KEY_SECRET in words; the cache (5 minutes, 1 after a failed reading, one set
//      of reads for concurrent requests)
//   F  the route GET /api/account/costs-overview through the real session gate: 401 without a session, a MANAGER seat 403
//      in words (nothing read), an owner 200 { month, services, keys, at } — no env value, no provider key, no ciphertext in
//      the answer or the logs; private, no-store
//   G  the frame (Costs is an owner's section, last; a manager's #costs → Account; a manager keeps the /credits row) and the
//      view (CostsSectionView: the head + Open full costs, the four tiles, the services table, the keys table + the line to
//      #keys, the tags, the error / loading words); the month number = the Costs page's own (costLedger + costsView); the CSS
//      (tokens only, tabular figures, the phone's 2 tiles per row and 44 px targets)
//   npm run costs-overview:golden        exit 0 = all passed; otherwise the failures, exit 1

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

type Obj = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Req = { url: string; method: string; headers: Record<string, string>; body: unknown };
const requests: Req[] = [];
type Fixture = (r: Req) => Response | Promise<Response> | null;
let fixture: Fixture = () => null;
globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : String((input as { url?: unknown }).url ?? input);
  const headers: Record<string, string> = {};
  new Headers(init?.headers ?? {}).forEach((v, k) => (headers[k] = v));
  const r: Req = { url, method: (init?.method ?? "GET").toUpperCase(), headers, body: init?.body ?? null };
  requests.push(r);
  const answer = await fixture(r);
  if (!answer) throw new Error(`the costs golden tried the network: ${url.slice(0, 80)}`);
  return answer;
}) as typeof fetch;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
const fails: string[] = [];
function check(name: string, cond: boolean, got?: unknown) {
  if (cond) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fails.push(name);
    console.log(`FAIL  ${name}${got === undefined ? "" : `\n      got ${String(JSON.stringify(got)).slice(0, 900)}`}`);
  }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const section = (s: string) => console.log(`· ${s}`);
// tsx loads a .tsx module as CommonJS: a default import is then the whole module
const pick = <T,>(m: unknown, k: string): T => {
  const o = m as Obj;
  return (o[k] ?? (o.default as Obj | undefined)?.[k]) as T;
};

const AK = await import("@/lib/costs/appKeys");
const SV = await import("@/lib/costs/services");
const OV = await import("@/lib/costs/overview");
const OS = await import("@/lib/costs/overviewServer");

// ── the env names the code reads ──
function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.(ts|tsx|mts|cts|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}
/** every env name a source text reads */
function envNamesOf(text: string): Set<string> {
  const names = new Set<string>();
  const add = (re: RegExp) => {
    for (const m of text.matchAll(re)) names.add(m[1]);
  };
  add(/process\.env\.([A-Z][A-Z0-9_]*)/g);
  add(/\benv\.([A-Z][A-Z0-9_]{2,})\b/g);
  add(/\benv\[\s*["'`]([A-Z][A-Z0-9_]+)["'`]\s*\]/g);
  for (const m of text.matchAll(/\{([^}]*)\}\s*=\s*process\.env\b/g)) for (const n of m[1].split(",")) { const k = n.split(":")[0].trim(); if (/^[A-Z][A-Z0-9_]+$/.test(k)) names.add(k); }
  for (const m of text.matchAll(/ENV_NAMES[^=]*=\s*\[([^\]]*)\]/g)) for (const q of m[1].matchAll(/["'`]([A-Z][A-Z0-9_]+)["'`]/g)) names.add(q[1]);
  return names;
}
const SECRET_LIKE = /(KEY|SECRET|TOKEN|PASS|PASSWORD|PRIVATE|CREDENTIAL)/;
/** the inventory against a set of read names: what nobody listed, a setting that looks like a secret, a public name listed
 *  as a key, a listed key the code no longer reads */
function inventoryGaps(read: Set<string>, keys = AK.APP_KEYS.map((k) => k.name), settings = [...AK.APP_SETTINGS]) {
  const listed = new Set([...keys, ...settings]);
  return {
    unlisted: [...read].filter((n) => !n.startsWith("NEXT_PUBLIC_") && !listed.has(n)).sort(),
    secretAsSetting: settings.filter((n) => SECRET_LIKE.test(n)),
    publicListed: [...keys, ...settings].filter((n) => n.startsWith("NEXT_PUBLIC_")),
    stale: keys.filter((n) => !read.has(n)),
    dupes: [...keys, ...settings].filter((n, i, a) => a.indexOf(n) !== i),
  };
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("A the key inventory");
{
  const files = [...filesUnder(join(ROOT, "src")), join(ROOT, "trigger.config.ts")];
  const read = new Set<string>();
  for (const f of files) for (const n of envNamesOf(readFileSync(f, "utf8"))) read.add(n);
  const g = inventoryGaps(read);
  check(`A every env name the code reads (${read.size}, in ${files.length} files) is NEXT_PUBLIC_*, a listed secret or a listed setting`, g.unlisted.length === 0, g.unlisted);
  // the rule itself, planted: a new secret the list does not know FAILS — whatever the way it is read
  const planted = envNamesOf(`const a = process.env.NEW_VENDOR_TOKEN; const b = env.OTHER_API_KEY; const c = env["THIRD_SECRET"];\nconst { FOURTH_PASSWORD } = process.env;\nexport const X_ENV_NAMES = ["FIFTH_KEY"] as const;`);
  const pg = inventoryGaps(new Set([...read, ...planted]));
  check("A planted: process.env.X, env.X, env[\"X\"], a destructured process.env and an *ENV_NAMES list are all read — and FAIL while unlisted",
    eq(pg.unlisted, ["FIFTH_KEY", "FOURTH_PASSWORD", "NEW_VENDOR_TOKEN", "OTHER_API_KEY", "THIRD_SECRET"]), pg.unlisted);
  check("A a setting never looks like a secret (KEY / SECRET / TOKEN / PASSWORD …); planted: a *_TOKEN named a setting is caught",
    g.secretAsSetting.length === 0 && eq(inventoryGaps(read, AK.APP_KEYS.map((k) => k.name), [...AK.APP_SETTINGS, "SNEAKY_TOKEN"]).secretAsSetting, ["SNEAKY_TOKEN"]), g.secretAsSetting);
  check("A no NEXT_PUBLIC_* name in either list (public values are not secrets); no duplicate; no listed key the code no longer reads",
    g.publicListed.length === 0 && g.dupes.length === 0 && g.stale.length === 0, { publicListed: g.publicListed, dupes: g.dupes, stale: g.stale });
  const names = AK.APP_KEYS.map((k) => k.name);
  const brief = ["ELEVENLABS_API_KEY", "WAVESPEED_API_KEY", "RESEND_API_KEY", "GITHUB_SYNC_TOKEN", "TRIGGER_SECRET_KEY", "CLOUDFLARE_R2_ACCESS_KEY_ID", "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
    "SUPABASE_SERVICE_ROLE_KEY", "CLAUDE_GATEWAY_URL", "CLAUDE_GATEWAY_TOKEN", "NOWPAYMENTS_API_KEY", "NOWPAYMENTS_IPN_SECRET", "TRENDING_API_KEY", "TRENDING_WEBHOOK_SECRET", "CRON_SECRET",
    "ATLAS_KEY_SECRET", "RUNPOD_WEBHOOK_TOKEN", "WORKFLOWS_TICK_SECRET", "CT_EXPORT_API_KEY", "LLM_API_KEY"];
  check("A the brief's secrets are all listed (ElevenLabs, WaveSpeed, Resend, the GitHub sync, Trigger, R2, the service role, the Claude gateway, NOWPayments, the agency feed, cron, the key cipher, RunPod's webhook, the tick …)",
    brief.every((n) => names.includes(n)), brief.filter((n) => !names.includes(n)));
  // every name the code reads that LOOKS like a secret is a listed key (never only a "setting")
  const looksSecret = [...read].filter((n) => !n.startsWith("NEXT_PUBLIC_") && SECRET_LIKE.test(n));
  check("A every non-public name the code reads that looks like a secret is in APP_KEYS", looksSecret.every((n) => names.includes(n)), looksSecret.filter((n) => !names.includes(n)));
  const places = new Set(["Vercel", "GitHub secret (deploy)", "Trigger.dev"]);
  check("A each key row: the service, what it does in plain words (≤ 60 characters), where it is set (Vercel · GitHub secret (deploy) · Trigger.dev)",
    AK.APP_KEYS.every((k) => k.service.length > 1 && k.purpose.length > 4 && k.purpose.length <= 60 && k.where.length > 0 && k.where.every((w) => places.has(w))),
    AK.APP_KEYS.filter((k) => !(k.purpose.length > 4 && k.purpose.length <= 60 && k.where.length > 0)));
  // the deploy Action hands some secrets to the deployment as RUNTIME env (--env): each one the app reads is listed, as a
  // GitHub secret when it is a key
  const deploy = src(".github/workflows/deploy.yml");
  const passed = [...new Set([...deploy.matchAll(/^\s+([A-Z][A-Z0-9_]+): \$\{\{ secrets\.\1 \}\}/gm)].map((m) => m[1]))].filter((n) => read.has(n));
  check("A the deploy Action's runtime secrets the app reads (ELEVENLABS_API_KEY, the Claude gateway …) are listed — the keys as \"GitHub secret (deploy)\"",
    passed.length >= 3 && passed.every((n) => (names.includes(n) ? AK.APP_KEYS.find((k) => k.name === n)!.where.includes("GitHub secret (deploy)") : AK.APP_SETTINGS.includes(n))), passed);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("B presence only");
{
  const env: Record<string, string> = {};
  const vals: string[] = [];
  AK.APP_KEYS.forEach((k, i) => {
    const v = `golden-${k.name.toLowerCase()}-value-${(i * 7919).toString(36)}Zq${i}x`;
    env[k.name] = v;
    vals.push(v);
  });
  delete env.WAVESPEED_API_KEY;
  env.RESEND_API_KEY = "   ";
  const rows = AK.keysPresence(env);
  const text = JSON.stringify(rows);
  check("B keysPresence: set where a value is present, missing where none (WAVESPEED_API_KEY) or only spaces (RESEND_API_KEY)",
    rows.length === AK.APP_KEYS.length && rows.filter((r) => !r.set).map((r) => r.name).sort().join() === "RESEND_API_KEY,WAVESPEED_API_KEY", rows.filter((r) => !r.set));
  check("B the rows carry exactly name · service · purpose · where · set — none of a value, not its last four, not its first",
    rows.every((r) => eq(Object.keys(r), ["name", "service", "purpose", "where", "set"])) && vals.every((v) => !text.includes(v) && !text.includes(v.slice(-4)) && !text.includes(v.slice(0, 12))));
  const mods = ["src/lib/costs/appKeys.ts", "src/lib/costs/overviewServer.ts", "src/lib/costs/overview.ts", "src/app/api/account/costs-overview/route.ts"].map((p) => src(p).replace(/^\s*\/\/.*$/gm, ""));
  check("B the modules never log, hash or cut an env value: no console.*, no createHash / crypto, no .slice / substring on env; presence is Boolean(env[name]?.trim())",
    mods.every((m) => !/console\./.test(m) && !/createHash|node:crypto/.test(m) && !/env\[[^\]]+\][^;\n]*\.(slice|substring|substr)\(/.test(m)) &&
      /set: Boolean\(env\[k\.name\]\?\.trim\(\)\)/.test(mods[0]));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("C the static facts");
{
  const S = SV.SERVICES;
  const by = (id: string) => S.find((s) => s.id === id)!;
  check("C every service is dated 2026-12-14 (asOf) and says what it is for", S.length === 12 && S.every((s) => s.asOf === "2026-12-14" && s.purpose.length > 3) && SV.COSTS_AS_OF === "2026-12-14");
  check("C the billing links: static https pages, no account id (no long digit / hex run), no token or key in them",
    S.every((s) => /^https:\/\/[a-z0-9.-]+\.[a-z]+(\/|$|\?)/.test(s.billingUrl) && !/[0-9a-f]{12,}/i.test(s.billingUrl) && !/token|api[_-]?key|secret|key=/i.test(s.billingUrl)), S.map((s) => s.billingUrl));
  const P = SV.priceText;
  check("C the Price column's words: \"$25 a month\" · \"≈ $8 a month\" · \"$20 a month + usage\" · \"≈ $11.41 a month\" · Free · Pay as you go · Prepaid · \"—\"",
    eq([P({ kind: "monthly", usd: 25 }), P({ kind: "monthly", usd: 8, approx: true }), P({ kind: "monthly", usd: 20, plus: "usage" }), P({ kind: "usage", usd: 11.41 }), P({ kind: "free" }), P({ kind: "payg" }), P({ kind: "prepaid" }), P({ kind: "unknown" })],
      ["$25 a month", "≈ $8 a month", "$20 a month + usage", "≈ $11.41 a month", "Free", "Pay as you go", "Prepaid", "—"]));
  check("C the audit's facts: Supabase Pro $25 · Vercel Pro $20 + usage · Trigger.dev ≈ $11.41 (plan \"—\") · R2 ≈ $16 (≈ 1,078 GB) · domains ≈ $8 · GitHub Free (2,000 minutes, out on 15 Dec)",
    P(by("supabase").price) === "$25 a month" && by("supabase").plan === "Pro" && P(by("vercel").price) === "$20 a month + usage" && by("vercel").plan === "Pro" &&
      by("trigger").plan === null && P(by("trigger").price) === "≈ $11.41 a month" && P(by("r2").price) === "≈ $16 a month" && /1,078 GB/.test(by("r2").note ?? "") &&
      P(by("domains").price) === "≈ $8 a month" && by("github").plan === "Free" && P(by("github").price) === "Free" && /2,000 Actions minutes/.test(by("github").note ?? "") && /15 Dec/.test(by("github").note ?? ""));
  check("C the metered ones: Atlas Cloud prepaid (≈ $920 a month lately, live) · OpenRouter prepaid (live) · RunPod pay as you go (no read) · WaveSpeed pay as you go (live) · ElevenLabs (live) · Resend all \"—\"",
    P(by("atlas").price) === "Prepaid" && by("atlas").live === "atlas" && /\$920/.test(by("atlas").note ?? "") && P(by("openrouter").price) === "Prepaid" && by("openrouter").live === "openrouter" &&
      P(by("runpod").price) === "Pay as you go" && by("runpod").live === null && P(by("wavespeed").price) === "Pay as you go" && by("wavespeed").live === "wavespeed" &&
      by("elevenlabs").live === "elevenlabs" && by("resend").plan === null && P(by("resend").price) === "—");
  check("C \"Subscriptions a month\" = the plans' fees (Supabase 25 + Vercel 20 + ElevenLabs 22 + domains ≈ 8 = ≈ $75; the metered bills shown, not counted)",
    eq(SV.subscriptionsOf(), { usd: 75, count: 4, approx: true }), SV.subscriptionsOf());
  check("C \"as of 14 Dec\"", OV.asOfText("2026-12-14") === "as of 14 Dec" && OV.asOfText("2027-01-02") === "as of 2 Jan" && OV.asOfText("nope") === "");
}

// ── the fake database + session (the route's gate and the account's keys) ──
type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>) {
  const log: { table: string; ops: [string, unknown[]][] }[] = [];
  const answerOf = (l: (typeof log)[number], single: boolean) => {
    let rows = [...(tables[l.table] ?? [])];
    for (const [op, a] of l.ops) {
      if (op === "eq" || op === "is") rows = rows.filter((r) => r[String(a[0])] === a[1]);
      if (op === "in") rows = rows.filter((r) => (a[1] as unknown[]).includes(r[String(a[0])]));
    }
    return { data: single ? (rows[0] ?? null) : rows, error: null };
  };
  const builder = (l: (typeof log)[number]): unknown =>
    new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === "then") return (res: (v: unknown) => void, rej: (e: unknown) => void) => Promise.resolve(answerOf(l, false)).then(res, rej);
          if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(answerOf(l, true));
          return (...a: unknown[]) => {
            l.ops.push([String(prop), a]);
            return builder(l);
          };
        },
      },
    );
  return {
    log,
    db: {
      from(table: string) {
        const l = { table, ops: [] as [string, unknown[]][] };
        log.push(l);
        return builder(l);
      },
    },
  };
}
const OWNER = "11111111-1111-4111-8111-111111111111";
const MGR = "22222222-2222-4222-8222-222222222222";
process.env.ATLAS_KEY_SECRET = "golden-cipher-secret-0123456789abcdefXYZW";
const SB = await import("@/lib/secretBox");
const ATLAS_PLAIN = "atlas-golden-plain-key-q7Ur";
const OR_PLAIN = "sk-or-golden-plain-key-Hk2p";
const keyRows = (): Row[] => [
  { id: "a0000000-0000-4000-8000-000000000001", user_id: OWNER, provider: "atlas", name: "Main", key_last4: "7Q2m", active: true, deleted_at: null, extra: {}, created_at: "2026-11-01T00:00:00Z", key_ciphertext: SB.encryptKey(ATLAS_PLAIN) },
  { id: "a0000000-0000-4000-8000-000000000002", user_id: OWNER, provider: "openrouter", name: "LLM", key_last4: "9c2e", active: true, deleted_at: null, extra: {}, created_at: "2026-11-01T00:00:00Z", key_ciphertext: SB.encryptKey(OR_PLAIN) },
];
const KEY_ROWS = keyRows();
const tables = (): Record<string, Row[]> => ({
  profiles: [
    { id: OWNER, is_active: true, username: "daniel", account_id: OWNER },
    { id: MGR, is_active: true, username: "mia", account_id: OWNER },
  ],
  account_members: [{ account_id: OWNER, member_user_id: MGR, role: "manager", display_name: "Mia K.", removed_at: null }],
  account_file_owners: [],
  provider_keys: KEY_ROWS,
});
const RESET = Date.UTC(2027, 0, 2) / 1000;
const FIX = {
  atlas: { object: "balance", available: { value: "2626.40", currency: "usd" }, cash: { value: "2600.00", currency: "usd" }, frozen: { value: "0", currency: "usd" } },
  openrouter: { data: { label: "LLM", usage: 3.84, limit: null, limit_remaining: null, is_free_tier: false } },
  elevenlabs: { character_count: 130423, character_limit: 307080, next_character_count_reset_unix: RESET },
  wavespeed: { code: 200, message: "success", data: { balance: 50.25 } },
};
/** the vendors' answers, by URL (each checks the key it was sent) */
const vendorFixture = (over: Partial<Record<keyof typeof FIX, (r: Req) => Response | null>> = {}): Fixture => (r) => {
  if (r.url === "https://api.atlascloud.ai/public/v1/balance") return over.atlas?.(r) ?? (r.headers.authorization === `Bearer ${ATLAS_PLAIN}` ? json(200, FIX.atlas) : json(401, {}));
  if (r.url === "https://openrouter.ai/api/v1/key") return over.openrouter?.(r) ?? (r.headers.authorization === `Bearer ${OR_PLAIN}` ? json(200, FIX.openrouter) : json(401, {}));
  if (r.url === "https://api.elevenlabs.io/v1/user/subscription") return over.elevenlabs?.(r) ?? (r.headers["xi-api-key"] ? json(200, FIX.elevenlabs) : json(401, {}));
  if (r.url === "https://api.wavespeed.ai/api/v3/balance") return over.wavespeed?.(r) ?? (r.headers.authorization?.startsWith("Bearer ") ? json(200, FIX.wavespeed) : json(401, {}));
  return null;
};
const EL = await import("@/lib/dubbing/subscription");
const ENV_ON = { ELEVENLABS_API_KEY: "el-golden-key-Mn4b", WAVESPEED_API_KEY: "ws-golden-key-Pt8d" };

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("D the live reads on fixtures");
{
  const m = fakeDb(tables());
  const reads = OS.realReads({ env: ENV_ON, db: () => m.db as never });
  fixture = vendorFixture();
  requests.length = 0;
  EL.forgetElCredits();
  const [a, o, e, w] = await Promise.all([reads.atlas(OWNER), reads.openrouter(OWNER), reads.elevenlabs(OWNER), reads.wavespeed(OWNER)]);
  check("D Atlas: the account's ACTIVE key, decrypted on the server and sent as the bearer → \"$2,626 left\" · \"Main ····7Q2m\"",
    eq(a, { state: "ok", text: "$2,626 left", sub: "Main ····7Q2m", usd: 2626.4 }), a);
  check("D OpenRouter without a cap → \"$3.84 used\" · \"LLM ····9c2e\" (the keys section's words)", eq(o, { state: "ok", text: "$3.84 used", sub: "LLM ····9c2e", usd: null }), o);
  check("D ElevenLabs → \"130,423 of 307,080 used\" · \"176,657 left · resets 2 Jan\"", eq(e, { state: "ok", text: "130,423 of 307,080 used", sub: "176,657 left · resets 2 Jan", usd: null }), e);
  check("D WaveSpeed: GET https://api.wavespeed.ai/api/v3/balance with the app's key → \"$50.25 left\"",
    eq(w, { state: "ok", text: "$50.25 left", sub: null, usd: 50.25 }) && requests.some((r) => r.url === OS.WAVESPEED_BALANCE_URL && r.headers.authorization === `Bearer ${ENV_ON.WAVESPEED_API_KEY}`), w);
  check("D every vendor request is a GET with no body (balance / usage reads only — never a paid call); four hosts, one request each",
    requests.length === 4 && requests.every((r) => r.method === "GET" && r.body === null) && eq(requests.map((r) => new URL(r.url).host).sort(), ["api.atlascloud.ai", "api.elevenlabs.io", "api.wavespeed.ai", "openrouter.ai"]), requests.map((r) => [r.method, r.url]));
  // a cap, refusals and odd answers
  check("D OpenRouter under a cap → \"$16.16 left\"; refused → failed \"the key was refused\"; no answer → \"no answer\"",
    eq(OV.openrouterNow({ name: "LLM", last4: "9c2e" }, { ok: true, usage: 3.84, limit: 20, limitRemaining: 16.16 }), { state: "ok", text: "$16.16 left", sub: "LLM ····9c2e", usd: 16.16 }) &&
      eq(OV.openrouterNow({ name: "x", last4: "1234" }, { ok: false, error: "the key was refused", status: 401 }), { state: "failed", error: "the key was refused" }) &&
      eq(OV.openrouterNow({ name: "x", last4: "1234" }, { ok: false, error: "x", status: 0 }), { state: "failed", error: "no answer" }));
  fixture = vendorFixture({ atlas: () => json(401, { error: "nope" }), elevenlabs: () => json(500, {}), wavespeed: () => json(403, {}), openrouter: () => new Response("<html>", { status: 200 }) });
  EL.forgetElCredits();
  const [a2, o2, e2, w2] = await Promise.all([reads.atlas(OWNER), reads.openrouter(OWNER), reads.elevenlabs(OWNER), reads.wavespeed(OWNER)]);
  check("D refusals → \"Could not read\" in words: Atlas 401 \"the key was refused\", OpenRouter's non-JSON, ElevenLabs 500, WaveSpeed 403",
    eq(a2, { state: "failed", error: "the key was refused" }) && o2.state === "failed" && eq(e2, { state: "failed", error: "no answer we could read" }) && eq(w2, { state: "failed", error: "the key was refused" }), [a2, o2, e2, w2]);
  check("D WaveSpeed's answer shapes: a string balance \"12.5\" → \"$12.50 left\"; no balance → \"no balance in the answer\"; 500 → \"WaveSpeed answered 500\"",
    eq(OV.wavespeedNow(true, { status: 200, body: { code: 200, data: { balance: "12.5" } } }), { state: "ok", text: "$12.50 left", sub: null, usd: 12.5 }) &&
      eq(OV.wavespeedNow(true, { status: 200, body: { code: 200, data: {} } }), { state: "failed", error: "no balance in the answer" }) &&
      eq(OV.wavespeedNow(true, { status: 500, body: null }), { state: "failed", error: "WaveSpeed answered 500" }));
  // nothing to read with → "—", and nothing is asked
  requests.length = 0;
  const none = OS.realReads({ env: {}, db: () => fakeDb({ ...tables(), provider_keys: [] }).db as never });
  const nn = await Promise.all([none.atlas(OWNER), none.openrouter(OWNER), none.elevenlabs(OWNER), none.wavespeed(OWNER)]);
  check("D no key → \"—\" (none) and no request: no Atlas / OpenRouter key on the account, no ELEVENLABS_API_KEY, no WAVESPEED_API_KEY",
    nn.every((n) => n.state === "none") && requests.length === 0 && eq(nn.map((n) => (n.state === "none" ? n.why : "")), ["No Atlas Cloud key on this account", "No OpenRouter key on this account", "ELEVENLABS_API_KEY is not set", "WAVESPEED_API_KEY is not set"]), nn);
  check("D ElevenLabs without a reset date → just what is left", eq(OV.elevenlabsNow(true, { used: 10, limit: 100, resetUnix: null }), { state: "ok", text: "10 of 100 used", sub: "90 left", usd: null }));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("E the timeout, the parallel reads, the cache");
{
  check("E every live read's budget is 3 s; a reading is kept 5 minutes, 1 minute when one failed",
    OV.LIVE_READ_TIMEOUT_MS === 3000 && OV.OVERVIEW_TTL_MS === 300_000 && OV.OVERVIEW_FAILED_TTL_MS === 60_000);
  const t0 = Date.now();
  const slow = await OV.withTimeout(() => new Promise<never>(() => {}));
  const took = Date.now() - t0;
  check("E a read that never answers → \"Could not read\" · \"did not answer in 3 s\", after 3 s (not before, not long after)",
    eq(slow, { state: "failed", error: "did not answer in 3 s" }) && took >= 2900 && took < 4500, { slow, took });
  const thrown = await OV.withTimeout(async () => {
    throw new Error("raw details with golden-secret-value inside");
  });
  check("E a read that throws → \"the read failed\" (the error's own text is never passed on)", eq(thrown, { state: "failed", error: "the read failed" }), thrown);
  const KS = await import("@/lib/secretBox");
  const delay = (ms: number, n: Awaited<ReturnType<typeof OV.withTimeout>>) => () => new Promise<typeof n>((r) => setTimeout(() => r(n), ms));
  const ok = (t: string) => ({ state: "ok" as const, text: t, sub: null, usd: null });
  const reads = {
    atlas: delay(150, ok("A")),
    openrouter: async () => {
      throw new KS.ProviderKeyConfigError(KS.KEY_SECRET_MISSING);
    },
    elevenlabs: delay(150, ok("E")),
    wavespeed: () => new Promise<never>(() => {}),
  };
  const t1 = Date.now();
  const rows = await OS.readServices(OWNER, reads as never, { timeoutMs: 400 });
  const took1 = Date.now() - t1;
  const nowOf = (id: string) => rows.find((r) => r.id === id)!.now;
  check("E the reads run in PARALLEL (two of 150 ms + a stuck one with a 400 ms budget → ≈ 400 ms in all); the stuck one fails, the rest answer",
    took1 < 700 && eq(nowOf("atlas"), ok("A")) && eq(nowOf("elevenlabs"), ok("E")) && nowOf("wavespeed").state === "failed", { took1, rows: rows.map((r) => [r.id, r.now]) });
  check("E a missing ATLAS_KEY_SECRET (the saved keys cannot be read) says so; a service with no read is \"—\" (RunPod: its key reads no balance)",
    eq(nowOf("openrouter"), { state: "failed", error: "the saved keys cannot be read on this server (ATLAS_KEY_SECRET)" }) && eq(nowOf("runpod"), { state: "none", why: "RunPod's key reads no balance" }) && nowOf("supabase").state === "none");
  check("E a row: id · name · plan · price (the words) · monthlyUsd (the plans' only) · purpose · note · billingUrl · asOf · now",
    eq(Object.keys(rows[0]), ["id", "name", "plan", "price", "monthlyUsd", "purpose", "note", "billingUrl", "asOf", "now"]) && rows.find((r) => r.id === "supabase")!.monthlyUsd === 25 && rows.find((r) => r.id === "r2")!.monthlyUsd === null);
  // the cache
  OS.forgetCostsOverview();
  let n = 0;
  const counting = (fail = false) => {
    const r = async () => {
      n++;
      return fail ? ({ state: "failed", error: "x" } as const) : ok("1");
    };
    return { atlas: r, openrouter: r, elevenlabs: r, wavespeed: r };
  };
  let clock = 1_000_000;
  const o1 = await OS.costsOverviewFor(OWNER, { reads: counting(), env: {}, now: () => clock });
  clock += 4 * 60_000;
  await OS.costsOverviewFor(OWNER, { reads: counting(), env: {}, now: () => clock });
  const after4 = n;
  clock += 61_000;
  await OS.costsOverviewFor(OWNER, { reads: counting(), env: {}, now: () => clock });
  check("E kept per account for 5 minutes: four reads, none again at 4 min, read again past 5", after4 === 4 && n === 8 && o1.at === new Date(1_000_000).toISOString(), { after4, n });
  OS.forgetCostsOverview();
  n = 0;
  await OS.costsOverviewFor(OWNER, { reads: counting(true), env: {}, now: () => clock });
  clock += 61_000;
  await OS.costsOverviewFor(OWNER, { reads: counting(true), env: {}, now: () => clock });
  check("E a reading that failed is kept a minute only (read again after 61 s)", n === 8, n);
  OS.forgetCostsOverview();
  n = 0;
  const slowCount = { ...counting(), atlas: async () => (n++, await new Promise((r) => setTimeout(r, 50)), ok("1")) };
  await Promise.all([OS.costsOverviewFor(OWNER, { reads: slowCount as never, env: {} }), OS.costsOverviewFor(OWNER, { reads: slowCount as never, env: {} })]);
  check("E two requests at once share ONE set of reads", n === 4, n);
  const other = await OS.costsOverviewFor(MGR, { reads: counting(), env: {} });
  check("E another account has its own readings", n === 8 && other.services.length === 12, n);
  OS.forgetCostsOverview();
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("F the route");
{
  const AR = await import("@/lib/apiRoute");
  const R = await import("@/app/api/account/costs-overview/route");
  const GET = pick<() => Promise<Response>>(R, "GET");
  // every secret set to a value of its own (the cipher's stays the one the stored keys were locked with)
  const values: string[] = [];
  for (const [i, k] of AK.APP_KEYS.entries()) {
    if (k.name === "ATLAS_KEY_SECRET") continue;
    process.env[k.name] = `golden-env-${k.name}-${(i * 104729).toString(36)}Wq${i}`;
    values.push(process.env[k.name]!);
  }
  delete process.env.RESEND_API_KEY;
  delete process.env.ELEVENLABS_BASE_URL;
  values.push(process.env.ATLAS_KEY_SECRET!, ATLAS_PLAIN, OR_PLAIN, ...KEY_ROWS.map((r) => String(r.key_ciphertext)));
  const logged: string[] = [];
  const realLog = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  const capture = () => {
    for (const k of ["log", "error", "warn", "info"] as const) console[k] = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  };
  const release = () => Object.assign(console, realLog);
  const as = (sub: string | null) => {
    const m = fakeDb(tables());
    AR.setSessionDeps({ claims: async () => (sub ? { sub, email: `${sub.slice(0, 4)}@example.test` } : null), admin: () => m.db as never });
    return m;
  };
  fixture = vendorFixture();
  OS.forgetCostsOverview();
  EL.forgetElCredits();

  as(null);
  const r401 = await GET();
  check("F no session → 401", r401.status === 401);

  requests.length = 0;
  const mm = as(MGR);
  const r403 = await GET();
  const b403 = await r403.json();
  check("F a MANAGER seat → 403 \"Only owners see the costs.\" — no key read, no vendor asked", r403.status === 403 && eq(b403, { error: "Only owners see the costs." }) && requests.length === 0 && !mm.log.some((l) => l.table === "provider_keys"), { status: r403.status, b403 });

  requests.length = 0;
  capture();
  const m = as(OWNER);
  const r = await GET();
  const raw = await r.text();
  release();
  const body = JSON.parse(raw) as Any;
  check("F an owner → 200 { month, services, keys, at }; private, no-store", r.status === 200 && eq(Object.keys(body), ["month", "services", "keys", "at"]) && r.headers.get("cache-control") === "private, no-store", { status: r.status, keys: Object.keys(body) });
  check("F the month: the plans' sum, dated", eq(body.month, { subscriptionsUsd: 75, subscriptionCount: 4, approx: true, asOf: "2026-12-14" }), body.month);
  const svc = (id: string) => body.services.find((s: Any) => s.id === id);
  check("F the live column through the route: Atlas \"$2,626 left\" on the account's key (read with the session's service-role client), OpenRouter \"$3.84 used\", ElevenLabs, WaveSpeed; RunPod \"—\"",
    svc("atlas").now.text === "$2,626 left" && svc("openrouter").now.text === "$3.84 used" && svc("elevenlabs").now.text === "130,423 of 307,080 used" && svc("wavespeed").now.text === "$50.25 left" &&
      svc("runpod").now.state === "none" && m.log.filter((l) => l.table === "provider_keys").length === 2, body.services.map((s: Any) => [s.id, s.now]));
  check("F the keys: one row per secret, exactly { name, service, purpose, where, set }; set as this deployment has them (RESEND_API_KEY missing)",
    body.keys.length === AK.APP_KEYS.length && body.keys.every((k: Any) => eq(Object.keys(k), ["name", "service", "purpose", "where", "set"])) &&
      body.keys.filter((k: Any) => !k.set).map((k: Any) => k.name).join() === "RESEND_API_KEY", body.keys.filter((k: Any) => !k.set));
  const leaks = values.filter((v) => raw.includes(v) || raw.includes(v.slice(-6)) || logged.some((l) => l.includes(v)));
  check(`F NO value in the answer or the logs: none of the ${values.length} env values (not their last six), not the account's plain keys, not a ciphertext`, leaks.length === 0 && !/golden-env-|golden-plain-key|golden-cipher|v1:/.test(raw), leaks.map((v) => v.slice(0, 18)));
  check("F the route asked the vendors with GETs only (four: Atlas, OpenRouter, ElevenLabs, WaveSpeed)", requests.length === 4 && requests.every((q) => q.method === "GET" && q.body === null), requests.map((q) => [q.method, q.url]));
  const rs = src("src/app/api/account/costs-overview/route.ts");
  check("F the route opens with requireActiveUser, then the owner rule (isManagerActor → 403), then the overview; GET its only method; a failure answers words, never the error's text",
    /const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;\n  if \(isManagerActor\(user\)\) return NextResponse\.json\(\{ error: COSTS_SECTION_COPY\.ownerOnly \}, \{ status: 403 \}\);/.test(rs) &&
      !/export async function (POST|PATCH|PUT|DELETE)/.test(rs) && /catch \{/.test(rs) && !/errorMessage|failed\(/.test(rs) && Object.keys(R).filter((k) => k !== "default").join() === "GET");
  AR.setSessionDeps(null);
  OS.forgetCostsOverview();
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("G the frame, the view, the month's number, the styles");
{
  type Comp = (p: Any) => ReactElement | null;
  const SP = await import("@/components/settings/SettingsPage");
  const sectionsFor = pick<(seat: Any) => string[]>(SP, "sectionsFor");
  const sectionOf = pick<(hash: string, seat: Any) => string | null>(SP, "sectionOf");
  const S = pick<Any[]>(SP, "SETTINGS_SECTIONS");
  const ownerTeam = { role: "owner", mode: true };
  const ownerSolo = { role: "owner", mode: false };
  const manager = { role: "manager", mode: true };
  check("G Costs is an OWNER's section, LAST (#costs) — in a team and in a personal account; a manager has none",
    S.at(-1).id === "costs" && eq(S.at(-1).hashes, ["costs"]) && S.at(-1).owner === true && !S.at(-1).team &&
      sectionsFor(ownerTeam).at(-1) === "costs" && sectionsFor(ownerSolo).at(-1) === "costs" && !sectionsFor(manager).includes("costs"));
  check("G #costs opens Costs for an owner; a manager's #costs opens Account", sectionOf("#costs", ownerTeam) === "costs" && sectionOf("#costs", ownerSolo) === "costs" && sectionOf("#costs", manager) === "account");
  const UT = await import("@/lib/useTeam");
  const TeamProvider = pick<Comp>(UT, "TeamProvider");
  const Frame = pick<Comp>(SP, "default");
  const seed = (role: string): Any => ({ mode: true, role, account: { id: OWNER, name: "Ascensus Lab" }, actor: { id: role === "owner" ? OWNER : MGR, name: "x" }, people: [{ id: OWNER, name: "Daniel" }], workspaces: { personal: { id: OWNER, name: "x" }, teams: [], current: OWNER } });
  const fo = renderToStaticMarkup(h(TeamProvider, { team: seed("owner") }, h(Frame, {})));
  const fm = renderToStaticMarkup(h(TeamProvider, { team: seed("manager") }, h(Frame, {})));
  const rowsOf = (html: string) => [...html.matchAll(/data-settings-row="(\w+)"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*data-settings-row="(\w+)"/g)].map((x) => `${x[1] ?? x[4]}=${x[2] ?? x[3]}`);
  check("G the sidebar: an owner's last row Costs → /settings#costs (the section; no /credits row); a manager's last row Costs → /credits (as before)",
    rowsOf(fo).at(-1) === "costs=/settings#costs" && !/href="\/credits"/.test(fo) && rowsOf(fm).at(-1) === "costs=/credits" && rowsOf(fm).length === 4, { fo: rowsOf(fo), fm: rowsOf(fm) });
  const sp = src("src/components/settings/SettingsPage.tsx");
  check("G the frame mounts CostsSection for #costs (once)", /if \(id === "costs"\) return <CostsSection \/>;/.test(sp) && (sp.match(/<CostsSection \/>/g) ?? []).length === 1);

  // the view on the route's own answer (the server's overview → JSON → readOverview)
  const CS = await import("@/components/settings/costs/CostsSection");
  const View = pick<Comp>(CS, "CostsSectionView");
  const monthSpendOf = pick<(l: Any[], now: number) => { usd: number; text: string; label: string }>(CS, "monthSpendOf");
  OS.forgetCostsOverview();
  const ok = (t: string, sub: string | null = null, usd: number | null = null) => ({ state: "ok" as const, text: t, sub, usd });
  const server = await OS.costsOverviewFor(OWNER, {
    env: { SUPABASE_SERVICE_ROLE_KEY: "x", ATLAS_KEY_SECRET: "y" },
    reads: { atlas: async () => ok("$2,626 left", "Main ····7Q2m", 2626.4), openrouter: async () => ({ state: "failed", error: "no answer" }), elevenlabs: async () => ok("130,423 of 307,080 used", "176,657 left · resets 2 Jan"), wavespeed: async () => ({ state: "none", why: "WAVESPEED_API_KEY is not set" }) },
  });
  OS.forgetCostsOverview();
  const overview = OV.readOverview(JSON.parse(JSON.stringify(server)));
  check("G readOverview reads the route's answer back whole; a wrong shape → null", eq(overview, server) && OV.readOverview({ month: {} }) === null && OV.readOverview(null) === null);
  const html = renderToStaticMarkup(h(View, { overview, error: null, spend: { usd: 123.45, text: "$123.45", label: "December so far" } }));
  check("G the head: \"Costs\" + a QUIET \"Open full costs\" → /credits; no black main action anywhere in the section",
    /<h1 class="sx-title">Costs<\/h1>/.test(html) && /<a class="se-btn" data-costs-open-full="true" href="\/credits">Open full costs<\/a>/.test(html) && !/se-btn pri/.test(html), html.slice(0, 500));
  const tile = (id: string) => (html.match(new RegExp(`<div class="sx-panel cx-tile" data-costs-tile="${id}">([^]*?)</div>`)) ?? [])[1] ?? "";
  check("G the four tiles: Spent in the app this month $123.45 · December so far; Subscriptions a month ≈ $75.00 · 4 plans · as of 14 Dec; Atlas balance $2,626 left · Main ····7Q2m · live; OpenRouter — + Could not read",
    /Spent in the app this month<\/span><span class="cx-val se-num">\$123\.45<\/span><span class="cx-tsub">December so far</.test(tile("spent")) &&
      /Subscriptions a month<\/span><span class="cx-val se-num">≈ \$75\.00<\/span><span class="cx-tsub">4 plans · as of 14 Dec</.test(tile("subscriptions")) &&
      /Atlas balance<\/span><span class="cx-now" data-costs-now="ok"><span class="cx-val se-num">\$2,626 left<\/span><\/span><span class="cx-tsub">Main ····7Q2m · live</.test(tile("atlas")) &&
      /data-costs-now="failed"[^>]*><span class="cx-val se-mute">—<\/span><span class="se-tag amber">Could not read<\/span>/.test(tile("openrouter")), [tile("spent"), tile("subscriptions"), tile("atlas"), tile("openrouter")]);
  const svcRows = [...html.matchAll(/data-costs-service="(\w+)"/g)].map((x) => x[1]);
  check("G Subscriptions and services: a table (role=table, the header row Service · Plan · Price · What it's for · Now), one row per service in services.ts's order",
    eq(svcRows, SV.SERVICES.map((s) => s.id)) && /role="table" aria-label="Subscriptions and services"/.test(html) &&
      /<span role="columnheader">Service<\/span><span role="columnheader">Plan<\/span><span role="columnheader">Price<\/span><span role="columnheader">What it&#x27;s for<\/span><span role="columnheader">Now<\/span>/.test(html) &&
      /Plans and prices as of 14 Dec · Now is live/.test(html), svcRows);
  const row = (id: string) => (html.match(new RegExp(`data-costs-service="${id}">([^]*?)</div>`)) ?? [])[1] ?? "";
  check("G a service row: the name, the plan (\"—\" when unknown), the price + its fact, what it's for, Now (ok · \"—\" · Could not read), a quiet Billing link (a new tab, noopener)",
    /<b>Vercel<\/b>/.test(row("vercel")) && /\$20 a month \+ usage<\/span><span class="se-sub">Usage inside the \$20 credit so far/.test(row("vercel")) &&
      /<span class="c-plan" role="cell"><span class="se-mute">—<\/span><\/span>/.test(row("trigger")) && /data-costs-now="none" title="RunPod&#x27;s key reads no balance">—</.test(row("runpod")) &&
      /130,423 of 307,080 used<\/span><span class="se-sub">176,657 left · resets 2 Jan</.test(row("elevenlabs")) && /data-costs-now="failed" title="no answer"><span class="se-tag amber">Could not read<\/span><span class="se-mute">no answer</.test(row("openrouter")) &&
      /<a class="se-btn sm" href="https:\/\/supabase\.com\/dashboard\/org\/_\/billing" target="_blank" rel="noopener noreferrer" aria-label="Supabase billing \(opens a new tab\)" data-costs-billing="supabase"><span>Billing<\/span>/.test(row("supabase")),
    [row("vercel"), row("runpod"), row("openrouter")]);
  const keyRow = (n: string) => (html.match(new RegExp(`data-costs-key="${n}" data-costs-key-set="(true|false)">([^]*?)</div>`)) ?? []);
  check("G Keys the app uses: the line to API keys (#keys), then one row per secret — the name in mono, the service + where, what it does, Set (green) / Missing (amber); the count + \"N missing\"",
    /Atlas Cloud, OpenRouter and RunPod keys live in <a class="cx-link" data-costs-keys-link="true" href="\/settings#keys">API keys<\/a>\./.test(html) &&
      keyRow("SUPABASE_SERVICE_ROLE_KEY")[1] === "true" && /<span class="c-kname se-mono" role="cell" title="SUPABASE_SERVICE_ROLE_KEY">SUPABASE_SERVICE_ROLE_KEY<\/span>/.test(keyRow("SUPABASE_SERVICE_ROLE_KEY")[2] ?? "") &&
      /<span class="se-tag green">Set<\/span>/.test(keyRow("SUPABASE_SERVICE_ROLE_KEY")[2] ?? "") && keyRow("RESEND_API_KEY")[1] === "false" && /<span class="se-tag amber">Missing<\/span>/.test(keyRow("RESEND_API_KEY")[2] ?? "") &&
      /<span class="se-sub">Vercel · Trigger\.dev<\/span>/.test(keyRow("SUPABASE_SERVICE_ROLE_KEY")[2] ?? "") && new RegExp(`<h2 class="sx-gtitle">Keys the app uses</h2><span class="sx-count">${AK.APP_KEYS.length}</span><span class="sx-sp"></span><span class="cx-meta">${AK.APP_KEYS.length - 2} missing</span>`).test(html),
    keyRow("RESEND_API_KEY"));
  const loading = renderToStaticMarkup(h(View, { overview: null, error: null, spend: null }));
  const failed = renderToStaticMarkup(h(View, { overview: null, error: "Only owners see the costs.", spend: null }));
  check("G before the answer: the tiles read \"—\" + Loading…, no tables; a refused read → its words (role=alert), no tables",
    /data-costs-tile="spent">[^]*?<span class="cx-val se-num se-mute">—<\/span><span class="cx-tsub">Loading…</.test(loading) && /<p class="sx-note">Loading…<\/p>/.test(loading) && !/data-costs-services/.test(loading) &&
      /<p class="se-bad" role="alert" data-costs-error="true">Only owners see the costs\.<\/p>/.test(failed) && !/data-costs-keys=/.test(failed));
  // the month's number IS the Costs page's: its ledger and its rule
  const CM = await import("@/components/costs/costsModel");
  const now = new Date(2026, 11, 15, 12).getTime();
  const r0 = (id: string, at: Date, keyUsd: number, appUsd: number): Any => ({ id, at: at.toISOString(), keyUsd, appUsd, workflow: "w", workflowRef: null, characterId: null, character: null, avatar: null, thumb: null, group: id, video: true, wan: null });
  const ledger = [r0("a", new Date(2026, 11, 14, 10), 100, 2.5), r0("b", new Date(2026, 11, 2, 10), 20.95, 0), r0("c", new Date(2026, 10, 30, 10), 500, 0)];
  const ms = monthSpendOf(ledger, now);
  check("G \"Spent in the app this month\" = costsView(ledger, \"month\").total — the Costs page's Month number ($123.45 here; November's row left out); nothing spent → \"$0\"",
    ms.usd === CM.costsView(ledger, "month", now, null).total && ms.text === "$123.45" && ms.label === "December so far" && monthSpendOf([], now).text === "$0", ms);
  const cs = src("src/components/settings/costs/CostsSection.tsx");
  const cn = src("src/components/costs/CostsNext.tsx");
  const cl = src("src/components/costs/costLedger.ts");
  // MERGE REPIN (2026-12-15, SR3 + SR4): the row rule lives in the pure src/lib/costLedger.ts (SR3 — the Activity export counts with it
  // too); the hook (SR4's move) maps every row through its costRowOf
  const lcl = src("src/lib/costLedger.ts");
  check("G ONE money rule: the section reads the Costs page's ledger (costLedger.useCostLedger) and its rule (costsView … \"month\"); CostsNext imports the same hook and no longer has its own",
    /import \{ useCostLedger \} from "@\/components\/costs\/costLedger";/.test(cs) && /const v = costsView\(ledger, "month", now, null\);/.test(cs) && /const ledger = useCostLedger\(\);/.test(cs) &&
      /import \{ useCostLedger \} from "@\/components\/costs\/costLedger";/.test(cn) && !/function useCostLedger/.test(cn) && /export function useCostLedger\(\): CostRow\[\] \| null \{/.test(cl) &&
      /gens\.map\(\(g\) => costRowOf\(g, runs\.get\(ledgerRunIdOf\(g\)\), idx\)\)/.test(cl) && /from "@\/lib\/costLedger";/.test(cl) &&
      /const keyUsd = upscaleOf\(row\) \? \(upscaleUsdOf\(row\) \?\? 0\) : isWanRow\(row\) \? wanAtlasUsd\(row\) : 0;/.test(lcl));
  check("G the section reads GET /api/account/costs-overview (once, on open) and never a vendor itself", /fetch\("\/api\/account\/costs-overview", \{ cache: "no-store" \}\)/.test(cs) && !/atlascloud|openrouter\.ai|elevenlabs\.io|wavespeed\.ai/.test(cs));
  // the styles
  const css = src("src/components/settings/costs/costs-section.css");
  const tokens = new Set([...src("src/app/hairline.css").matchAll(/(--[a-z0-9-]+)\s*:/g)].map((x) => x[1]));
  const used = [...new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((x) => x[1]))];
  check("G costs-section.css: tokens only (no hex, no rgb), every var() a hairline.css token; hairlines not borders; no pill (no 999 / 50% radius)",
    !/#[0-9a-f]{3,8}\b/i.test(css.replace(/\/\*[^]*?\*\//g, "")) && !/rgba?\(/.test(css) && used.every((t) => tokens.has(t)) && !/(^|[;{\s])border\s*:/.test(css) && !/border-radius:\s*(999|50%)/.test(css), used.filter((t) => !tokens.has(t)));
  check("G tabular figures on the tiles; the phone: the tiles 2 per row, the table rows stacked (the name over its reading, no header row), 44 px targets",
    /\.cx-val\{[^}]*font-variant-numeric:tabular-nums/.test(css) && /\.se-page\.phone \.cx-tiles\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css) &&
      /\.se-page\.phone \.cx-tr\.cx-th\{display:none\}/.test(css) && /grid-template-areas:"name bill" "now bill" "price bill"/.test(css) && /grid-template-areas:"name set" "what what"/.test(css) &&
      /min-height:44px/.test(css) && /\.se-page\.phone \.se-btn[^{]*\{height:44px\}/.test(src("src/components/settings/settings.css")));
  check("G the route's page loads costs-section.css", /import "@\/components\/settings\/costs\/costs-section\.css";/.test(src("src/app/(app)/settings/page.tsx")));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
process.exit(0);
