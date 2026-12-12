// OP9 shell reads golden (2026-12-12): the (app) layout's reads (src/lib/shell/shellSeed.ts) never throw and are
// bounded, so a read that fails or hangs gives the shell its fallbacks in time instead of holding the page for good.
// The layout reads the profile and runs the kill switch first, then the rest, all before the first byte. There is no
// Suspense boundary: #341 had one, and React 19.2 held its reveal until 300 ms after the first frame.
// Every Supabase call goes through a fake fetch: ok / deactivated / throw / 500 / hang.

import { readFileSync } from "node:fs";

let pass = 0;
let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
  }
};

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://shellseedgolden00000.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "golden-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "golden-service";
const quiet = console.error;
console.error = () => {}; // the readers log their fallbacks; the checks say what matters

const ME = "aaaaaaaa-0000-4000-8000-0000000000e1";
let mode: "ok" | "deactivated" | "throw" | "500" | "hang" = "ok";
const asked: string[] = [];
// PostgREST's eq. filters on the columns a row carries (the agency seat read asks for another account: no row)
const eqRows = (u: URL, list: Record<string, unknown>[]) => list.filter((r) => [...u.searchParams.entries()].every(([k, v]) => !(k in r) || !v.startsWith("eq.") || String(r[k]) === v.slice(3)));
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  asked.push(u.pathname);
  if (mode === "throw") throw new TypeError("fetch failed");
  if (mode === "hang") return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
  if (mode === "500") return new Response(JSON.stringify({ message: "boom", code: "XX000" }), { status: 500, headers: { "content-type": "application/json" } });
  const h = new Headers(init?.headers);
  const one = (h.get("accept") ?? "").includes("vnd.pgrst.object");
  const table = u.pathname.replace("/rest/v1/", "");
  const rows: unknown[] =
    table === "profiles" ? [{ username: "Golden Name", is_active: mode !== "deactivated", account_id: ME }]
    : table === "provider_keys" ? [{ id: "k1", name: "Golden key", key_last4: "4242", active: true, created_at: "2026-12-01T00:00:00Z", deleted_at: null, extra: null, provider: "atlas" }]
    : table === "account_members" ? eqRows(u, [{ account_id: ME, member_user_id: ME, display_name: "Golden Team", role: "owner", removed_at: null, added_at: "2026-12-01T00:00:00Z", daily_cap_usd: null }])
    : [];
  return new Response(JSON.stringify(one ? (rows[0] ?? null) : rows), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

const S = await import("../src/lib/shell/shellSeed");
const { NO_PROVIDER_KEYS } = await import("../src/lib/providerKeys");
const actor = { accountId: ME, userId: ME, display: "Golden Name", email: "golden@example.com", role: "owner" as const };

// every awaited read is capped at 5 s (over SHELL_READ_MS: a failing fetch is retried by postgrest-js, so the throw case
// ends at the 3 s deadline), so one with no deadline (or a lost answer) turns red here instead of hanging
const capped = <T,>(p: Promise<T>): Promise<T | "stuck"> => new Promise((resolve) => {
  const t = setTimeout(() => resolve("stuck"), 5000);
  p.then((v) => (clearTimeout(t), resolve(v)), () => (clearTimeout(t), resolve("rejected" as T)));
});
const timed = async <T,>(p: Promise<T>) => { const t = Date.now(); const v = await capped(p); return { v, ms: Date.now() - t }; };

// within(): a value, a rejection → the fallback, no answer → the fallback at the deadline, a late answer ignored
{
  const late = new Promise<string>((r) => setTimeout(() => r("late"), 80));
  check("within: a value / a rejection → the fallback at once / no answer → the fallback at the deadline", [
    await capped(S.within(Promise.resolve("v"), 50, "fb", "t")),
    await timed(S.within(Promise.reject(new Error("x")), 1000, "fb", "t")).then((r) => (r.ms < 500 ? r.v : `fb only at ${r.ms} ms`)),
    await capped(S.within(late, 20, "fb", "t")),
  ], ["v", "fb", "fb"]);
  check("the deadline is 3 s", S.SHELL_READ_MS, 3000);
}

// ok: the real values
mode = "ok";
{
  const p = await S.readShellProfile(ME);
  const [keys, ambient, team, rv] = await S.readShellRest(actor);
  check("ok: the profile (name, account, not deactivated)", [p.name, p.accountId, p.deactivated, p.teamReady], ["Golden Name", ME, false, true]);
  check("ok: the key states carry the key, the team its name; no still; RV off", [JSON.stringify(keys).includes("Golden key"), team.account.name, ambient, rv], [true, "Golden Team", null, false]);
}
mode = "deactivated";
check("deactivated: the profile says so", (await S.readShellProfile(ME)).deactivated, true);

// every failure → the fallbacks, never a throw
for (const m of ["throw", "500"] as const) {
  mode = m;
  const p = await capped(S.readShellProfile(ME));
  const rest = await capped(S.readShellRest(actor));
  check(`${m}: the profile falls back (no name, fails open, own account)`, typeof p === "string" ? p : [p.name, p.deactivated, p.accountId], [null, false, ME]);
  check(`${m}: the rest fall back (no keys, no still, the solo seed, RV off, no seat)`, rest, [NO_PROVIDER_KEYS, null, S.teamFallback(ME, { id: ME, name: "Golden Name", role: "owner" }), false, false]);
}

// a hang → the fallbacks at the deadline (bounded: the page cannot sit on the empty fallback after the head left)
mode = "hang";
{
  const p = await timed(S.readShellProfile(ME, 60));
  const r = await timed(S.readShellRest(actor, 60));
  check("hang: the profile gives its fallback at the deadline", [p.v, p.ms >= 55 && p.ms < 1000], [S.profileFallback(ME), true]);
  check("hang: the rest give theirs at the deadline, together", [r.v, r.ms >= 55 && r.ms < 1000], [[NO_PROVIDER_KEYS, null, S.teamFallback(ME, { id: ME, name: "Golden Name", role: "owner" }), false, false], true]);
}
mode = "ok";

// wiring: the (app) layout — claims, the no-user redirect, the kill switch, then the rest; NO Suspense boundary (React
// 19.2 holds a streamed boundary's reveal until 300 ms after the first frame: the top bar painted ~0.25 s later)
{
  const lay = readFileSync("src/app/(app)/layout.tsx", "utf8");
  const at = (s: string) => lay.indexOf(s);
  const order = [
    'await supabase.auth.getClaims(undefined, claimsOptions())',
    'if (!userId) redirect("/login");',
    // OP9 (ii): the one call first (shell_seed), else the profile read (shell-seed-one golden: the same values both ways)
    "const one = await readShellOne(userId);",
    "const profile = one?.profile ?? (await readShellProfile(userId));",
    'if (profile.deactivated) redirect("/login?error=deactivated");',
    "<AppData userId={userId} email={email} profile={profile} rows={one?.rows ?? null}>",
    "async function AppData(",
    "await Promise.all([rows ? shellRestOf(rows, who) : readShellRest(who), viewingAsManager()]);",
    "<AppShell ",
  ].map(at);
  check("wiring: claims → no-user 307 → the one call, else the profile → the deactivated 307 → AppData's values (the rows', else the reads) → AppShell, in that order", order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), true);
  check("wiring: no Suspense boundary in the layout, one AppShell, the profile read once and outside AppData, no other read", [
    /Suspense/.test(lay.replace(/^\s*\/\/.*$/gm, "")) ? 1 : 0, lay.split("<AppShell ").length - 1, lay.split("readShellProfile(").length - 1,
    lay.slice(at("async function AppData(")).includes("readShellProfile"), /createAdminClient|\.from\(/.test(lay),
  ], [0, 1, 1, false, false]);
}

console.error = quiet;
console.log(`shell-seed golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
