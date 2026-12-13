// OP9 (ii) prod parity (2026-12-12), READ ONLY: for every person with a session, public.shell_seed's answer against today's
// reads of the (app) layout (src/lib/shell/shellSeed.ts), row for row and after the shaping.
//   npx tsx scripts/shell-seed-parity.mts   the function's BODY from the SQL file, inline. When the function is applied,
//   its stored body (pg_proc.prosrc) must equal the file's, or the run fails. Inline always: the read-only role the script
//   runs as cannot EXECUTE the function (EXECUTE is service_role's only, on purpose: 42501).
// Env: SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF (the Management API; every statement is sent read_only). Prints counts
// and short ids only — never a name, a key or a URL. Exit 1 on any difference.
// "Today's reads" are the REST reads as PostgREST runs them: coalesce(json_agg(t), '[]') over the same select list, filters,
// order and limit, in the same steps (the profile → the account → the rest → the unknown seats' names).

import { readFileSync } from "node:fs";
import type { ShellSeedRows } from "../src/lib/shell/shellSeed";

const REF = process.env.SUPABASE_PROJECT_REF ?? "";
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN ?? "";
if (!REF || !TOKEN) {
  console.log("needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF in the env");
  process.exit(2);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const lit = (id: string) => {
  if (!UUID.test(id)) throw new Error("not a uuid");
  return `'${id}'::uuid`;
};
async function sql<T = Record<string, unknown>>(query: string): Promise<T[]> {
  for (let i = 0; ; i++) {
    const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ query, read_only: true }),
    });
    if (r.status === 429 && i < 5) {
      await new Promise((res) => setTimeout(res, 1000 * (i + 1)));
      continue;
    }
    if (!r.ok) throw new Error(`the query answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return (await r.json()) as T[];
  }
}
/** PostgREST's answer to a GET: the rows of `inner` as one json array */
const rest = (inner: string) => `(select coalesce(json_agg(t), '[]'::json) from (${inner}) t)`;

console.error = () => {}; // the shaping's own fallbacks log; the counts below say what matters
// production's storage host (the brand's default is the old one), so the still is shaped as www shapes it
process.env.CLOUDFLARE_R2_PUBLIC_URL ??= "https://storage.ascensuslab.com";
const S = await import("../src/lib/shell/shellSeed");
const { keyStatesOfRows } = await import("../src/lib/providerKeyStore");
const { teamSeedOf, teamSeedOfRows, seatsOfRows, namesOfRows } = await import("../src/lib/teamStore");
const { agencyAccountId, agencySeatOf } = await import("../src/lib/voice/ownerGate");
const AG = agencyAccountId();

const file = readFileSync(new URL("../supabase/2026-12-12-op9-shell-seed.sql", import.meta.url), "utf8");
const body = file.slice(file.indexOf("as $$") + 5, file.indexOf("$$;"));
const inlineOf = (person: string) => body.replace(/\bp_person\b/g, lit(person)).replace(/\bp_agency\b/g, lit(AG));

const [{ present }] = await sql<{ present: boolean }>("select to_regprocedure('public.shell_seed(uuid,uuid)') is not null as present");
if (present) {
  const [{ src }] = await sql<{ src: string }>("select prosrc as src from pg_proc where oid = to_regprocedure('public.shell_seed(uuid,uuid)')");
  const same = src.replace(/\s+/g, " ").trim() === body.replace(/\s+/g, " ").trim();
  console.log(`applied: yes; its body ${same ? "=" : "DIFFERS FROM"} the file's (run inline: the read-only role cannot execute it)`);
  if (!same) process.exitCode = 1;
} else console.log("applied: no — running the file's body inline (read only)");

const persons = (await sql<{ id: string }>("select distinct user_id::text as id from auth.sessions order by 1")).map((r) => r.id).filter((id) => UUID.test(id));
console.log(`persons with a session: ${persons.length}`);

const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v);
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const short = (id: string) => id.slice(0, 8);
const diffs: string[] = [];
const tally = { rows: 0, shaped: 0, withTeam: 0, withKeys: 0, withStill: 0, withSeat: 0, namesRead: 0 };

for (const person of persons) {
  const P = lit(person);
  const fnCall = `(${inlineOf(person)})`;
  // the function (or its body), and today's step 1 (readProfile), in one statement
  const [a] = await sql<{ fn: ShellSeedRows; profile: Record<string, unknown>[] }>(
    `select ${fnCall} as fn, ${rest(`select username, is_active, account_id from public.profiles where id = ${P}`)} as profile`,
  );
  const fn = a.fn;
  const todayProfileRow = (a.profile[0] ?? null) as Record<string, unknown> | null;
  const pT = S.profileOfRow(todayProfileRow, person);
  const acc = lit(pT.accountId);
  // today's step 2 (readKeyStates, readAmbient, readTeam's two reads, agencyOwnerSeat) for the account the profile gave
  const [b] = await sql<{ keys: never[]; ambient: { image_urls: unknown }[]; members: never[]; seats: never[]; agency: never[] }>(`select
    ${rest(`select id, name, key_last4, active, created_at, deleted_at, extra, provider from public.provider_keys where user_id = ${acc} order by created_at asc`)} as keys,
    ${rest(`select image_urls from public.generations where user_id = ${acc} and status = 'completed' and image_urls is not null order by created_at desc limit 10`)} as ambient,
    ${rest(`select member_user_id, role, display_name, daily_cap_usd, added_at, removed_at from public.account_members where account_id = ${acc} order by added_at asc limit 500`)} as members,
    ${rest(`select account_id, role, removed_at from public.account_members where member_user_id = ${P} and removed_at is null limit 50`)} as seats,
    ${rest(`select role, removed_at from public.account_members where account_id = ${lit(AG)} and member_user_id = ${P}`)} as agency`);
  // today's step 3 (accountNamesOf): only for the seats the members rows did not name
  const seatsT = seatsOfRows(b.seats, person);
  const namesRows: Record<string, unknown>[] = [];
  const namesOf = async (ids: string[]) => {
    tally.namesRead++;
    const [c] = await sql<{ names: Record<string, unknown>[] }>(`select ${rest(`select account_id, member_user_id, display_name from public.account_members where member_user_id in (${ids.map(lit).join(", ")})`)} as names`);
    namesRows.push(...c.names);
    return namesOfRows(c.names);
  };
  const display = pT.name ?? "";
  const actor = { id: person, name: display, role: (pT.accountId === person ? "owner" : "manager") as "owner" | "manager" };
  const teamT = await teamSeedOf(b.members, seatsT, namesOf, pT.accountId, actor).catch(() => "threw");

  // row for row
  const rowParts: [string, unknown, unknown][] = [
    ["profile", fn.profile, todayProfileRow],
    ["keys", fn.keys, b.keys],
    ["ambient", fn.ambient, b.ambient],
    ["members", fn.members, b.members],
    ["seats", fn.seats, b.seats],
    ["agency_seat", fn.agency_seat, b.agency[0] ?? null],
    // the function sends the self rows of every seat account; today reads the unknown ones (and keeps only self rows)
    ["names", fn.names.filter((n) => namesRows.some((r) => r.member_user_id === n.member_user_id)), namesRows.filter((r) => r.member_user_id === r.account_id)],
  ];
  for (const [part, x, y] of rowParts) {
    if (same(x, y)) tally.rows++;
    else diffs.push(`${short(person)} rows ${part}`);
  }
  // after the shaping (what the layout hands AppShell)
  const pF = S.profileOfRow(fn.profile, person);
  const teamF = await teamSeedOfRows(fn.members, fn.seats, fn.names, pF.accountId, actor);
  const shaped: [string, unknown, unknown][] = [
    ["profile", pF, pT],
    ["key states", keyStatesOfRows(fn.keys), keyStatesOfRows(b.keys)],
    ["ambient still", S.ambientOfRows(fn.ambient), S.ambientOfRows(b.ambient)],
    ["team seed", teamF, teamT],
    ["agency seat", agencySeatOf(person, fn.agency_seat), agencySeatOf(person, b.agency[0] ?? null)],
  ];
  for (const [part, x, y] of shaped) {
    if (same(x, y)) tally.shaped++;
    else diffs.push(`${short(person)} shaped ${part}`);
  }
  if (b.members.length > 1) tally.withTeam++;
  if (b.keys.length) tally.withKeys++;
  if (S.ambientOfRows(b.ambient)) tally.withStill++;
  if (agencySeatOf(person, b.agency[0] ?? null)) tally.withSeat++;
}

console.log(`row parts equal: ${tally.rows}/${persons.length * 7} · shaped values equal: ${tally.shaped}/${persons.length * 5}`);
console.log(`coverage: ${tally.withTeam} in a team · ${tally.withKeys} with keys · ${tally.withStill} with a still · ${tally.withSeat} with the agency seat · ${tally.namesRead} names reads`);
if (diffs.length) {
  console.log(`DIFFERENCES (${diffs.length}):\n  ${diffs.join("\n  ")}`);
  process.exitCode = 1;
} else console.log("parity: every person, every part — the same");
