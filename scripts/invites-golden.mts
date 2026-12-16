// SR2 — the invites golden (2026-12-15 — docs/TEAM.md "Invites (SR2, 2026-12-15)"; docs/changes/2026-12-15-settings-team-sr2.md).
// Offline, free, NO network (every fetch throws), no database: the session, the service-role client, the auth admin, the
// cookie sign-in and the mail transport are fakes injected through apiRoute.setSessionDeps, loginLookup.setLoginDeps and
// mail.setMailDeps. The database is an in-memory PostgREST-ish client that APPLIES what it is told (insert / update /
// upsert / delete, the filters eq · neq · is · not · in · gt · gte · lt · lte, order · limit · range) and keeps the
// table's unique keys (account_invites: token_hash, the open (account_id, email) index; account_members: (account_id,
// member_user_id); profiles: username) — 23505 as Postgres answers it; a table can be made missing (PGRST205) or a column
// (PGRST204). Nothing here reaches a real project.
//   A  the token: 32 random bytes base64url (43 characters), its sha256 (hex) is what the row keeps; the link carries the
//      token, the database / the answers / the log lines never do
//   B  the states: inviteStateOf (open · expired · accepted · cancelled), daysLeftOf, inviteLineOf, listInvites (open +
//      expired only, newest first, the inviter's seat name), readInvitePatch
//   C  POST /api/account/invites: the row (the address folded, the cap by role, invited_by the PERSON, 7 days), ONE email
//      (the join link, no password); the 409s — already on the team (code member) · already invited (code invited + the id,
//      an expired one too) · the open index's race; a removed seat and another team's invite are no conflict; after a cancel
//      the address can be invited again; no sending key → 503 first (nothing read); a failed send → 502 + the row deleted;
//      bad input → 400 in words
//   D  resend (a new link — the old one stops — 7 more days, sent once more; a failed send puts the old link back) · Copy
//      invite link (a new link, no email; the answer is the URL once) · change (role / cap; an owner never capped) · cancel
//      (the link stops; again → 409); another team's invite → 409 notOpen
//   E  the members rules: role (owner ↔ manager, the cap written; the same role → nothing; your own → 400; the team's self
//      row → 400; not a live seat → 404), the last owner (before the write and the race after it — put back), Remove
//      (removed_at + removed_by, the profile back to personal, Removed's "by"), Add back (the old role and cap, no invite;
//      not removed → 409), Send password reset (the auth service's recovery email, the owner never sees a password), the cap
//   F  the join page + the accept: a NEW login (the username rule, the password rule, the username free and shadowing no
//      login → claim → createUser (confirmed) → the profile (the team, credits 0) → the seat → signed in; the link used
//      after; any step failing → undone in order and the invite released) and an EXISTING login (the password checked by
//      signing in first; wrong → 401, nothing written; 429 / 503; the seat — a removed one back, a live one left — and the
//      profile acting for the team); expired 410 · cancelled / replaced 404 · used 409; two tabs at once → one wins; the
//      team's own login → 404; one Activity line; JoinView's five states; joinCheckOf / joinErrorsOf
//   G  the email has no password: every email the invites send (create, resend) — no password, no "Login:", the join link
//      only; the accept sends none
//   H  the table missing: GET → { invites: [], notSetUp: true }; every write → 503 "Invites are not set up yet." (setup);
//      the join page → invalid; the accept → 404; nothing sent. account_members.removed_by missing → Remove / the list / Add
//      back without it
//   I  the wiring: the public paths (POST /api/invites/accept, /join/<token>, the hub's skip), the Activity words of every
//      new route, the routes' log lines (ids only), the migration file (the header, the APPLIED line, one transaction,
//      idempotent, RLS on and no policy, the unique keys), package.json
//   npm run invites:golden        exit 0 = all passed; otherwise the failures, exit 1

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SupabaseClient } from "@supabase/supabase-js";

type Obj = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the invites golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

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
    console.log(`FAIL  ${name}`);
    if (got !== undefined) console.log(`      got ${JSON.stringify(got)?.slice(0, 900)}`);
  }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const section = (s: string) => console.log(`· ${s}`);
// tsx loads a .tsx module as CommonJS: a default import is then the whole module
const pick = <T,>(m: unknown, k: string): T => {
  const o = m as Obj;
  return (o[k] ?? (o.default as Obj | undefined)?.[k]) as T;
};
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");

// ── the people ──
const TEAM = "55555555-5555-4555-8555-555555555555";
const DANIEL = "11111111-1111-4111-8111-111111111111";
const ADAM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MIA = "22222222-2222-4222-8222-222222222222";
const GONE = "99999999-9999-4999-8999-999999999999";
const EVA = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const OTHER_TEAM = "66666666-6666-4666-8666-666666666666";
const NEW_ID = "77777777-7777-4777-8777-777777777777";
const KEY = "re_invites_golden_not_a_key";
const APP = "https://www.ascensuslab.com";

// ── the in-memory database ──
type Row = Obj;
type Err = { code?: string; message: string };
type Filter = [string, string, unknown];
type Op = { table: string; op: "select" | "insert" | "update" | "upsert" | "delete"; filters: Filter[]; payload?: unknown; cols?: string; returning: boolean };
type Unique = { cols: string[]; where?: (r: Row) => boolean };
const UNIQUE: Record<string, Unique[]> = {
  account_invites: [{ cols: ["id"] }, { cols: ["token_hash"] }, { cols: ["account_id", "email"], where: (r) => r.accepted_at == null && r.cancelled_at == null }],
  account_members: [{ cols: ["account_id", "member_user_id"] }],
  profiles: [{ cols: ["id"] }, { cols: ["username"], where: (r) => r.username != null }],
};
const same = (a: unknown, b: unknown) => a === b || (a != null && b != null && String(a) === String(b));
const cmp = (a: unknown, b: unknown): number => {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const ta = typeof a === "string" ? Date.parse(a) : NaN;
  const tb = typeof b === "string" ? Date.parse(b) : NaN;
  if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb;
  return String(a ?? "").localeCompare(String(b ?? ""));
};
function matches(r: Row, fs: Filter[]): boolean {
  return fs.every(([k, c, v]) => {
    const x = r[c];
    if (k === "eq") return same(x, v);
    if (k === "neq") return !same(x, v);
    if (k === "is") return v === null ? x == null : x === v;
    if (k === "notis") return v === null ? x != null : x !== v;
    if (k === "in") return (v as unknown[]).some((y) => same(x, y));
    if (k === "gt") return x != null && cmp(x, v) > 0;
    if (k === "gte") return x != null && cmp(x, v) >= 0;
    if (k === "lt") return x != null && cmp(x, v) < 0;
    if (k === "lte") return x != null && cmp(x, v) <= 0;
    return true;
  });
}
let idSeq = 0;
const nextId = () => `44444444-4444-4444-8444-${String(++idSeq).padStart(12, "0")}`;

type DbOpts = {
  missing?: string[];
  missingCols?: Record<string, string[]>;
  /** runs before an op: an error → the op answers it (nothing applied); it may also change the tables (a race) */
  before?: (op: Op, t: Record<string, Row[]>) => Err | null | void;
};
function makeDb(seed: Record<string, Row[]>, opts: DbOpts = {}) {
  const t: Record<string, Row[]> = Object.fromEntries(Object.entries(seed).map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));
  const log: Op[] = [];
  const project = (r: Row, cols?: string): Row => {
    if (!cols || cols.trim() === "*") return { ...r };
    const names = cols.split(",").map((c) => c.trim()).filter(Boolean);
    if (!names.every((c) => /^[a-z_][a-z0-9_]*$/.test(c))) return { ...r };
    return Object.fromEntries(names.map((c) => [c, r[c] ?? null]));
  };
  const violates = (table: string, rows: Row[], cand: Row, self?: Row): Unique | null => {
    for (const u of UNIQUE[table] ?? []) {
      if (u.where && !u.where(cand)) continue;
      if (u.cols.some((c) => cand[c] == null)) continue;
      if (rows.some((o) => o !== self && (!u.where || u.where(o)) && u.cols.every((c) => same(o[c], cand[c])))) return u;
    }
    return null;
  };
  const dup = (table: string, u: Unique): Err => ({ code: "23505", message: `duplicate key value violates unique constraint "${table}_${u.cols.join("_")}_key"` });
  const colMissing = (op: Op): string | null => {
    const gone = opts.missingCols?.[op.table] ?? [];
    if (!gone.length) return null;
    const named = [
      ...(op.cols ?? "").split(",").map((c) => c.trim()),
      ...op.filters.map((f) => f[1]),
      ...(op.payload ? (Array.isArray(op.payload) ? op.payload : [op.payload]).flatMap((p) => Object.keys(p as Obj)) : []),
    ];
    return gone.find((c) => named.includes(c)) ?? null;
  };
  const exec = (op: Op): { data: unknown; error: Err | null } => {
    log.push(op);
    if (opts.missing?.includes(op.table)) return { data: null, error: { code: "PGRST205", message: `Could not find the table 'public.${op.table}' in the schema cache` } };
    const mc = colMissing(op);
    if (mc) return { data: null, error: { code: "PGRST204", message: `Could not find the '${mc}' column of '${op.table}' in the schema cache` } };
    const bad = opts.before?.(op, t);
    if (bad) return { data: null, error: bad };
    const rows = (t[op.table] ??= []);
    if (op.op === "select") {
      let out = rows.filter((r) => matches(r, op.filters));
      const ord = (op as Any).order as [string, boolean][] | undefined;
      for (const [c, asc] of [...(ord ?? [])].reverse()) out = [...out].sort((a, b) => (asc ? 1 : -1) * cmp(a[c], b[c]));
      const range = (op as Any).range as [number, number] | undefined;
      if (range) out = out.slice(range[0], range[1] + 1);
      const limit = (op as Any).limit as number | undefined;
      if (limit !== undefined) out = out.slice(0, limit);
      return { data: out.map((r) => project(r, op.cols)), error: null };
    }
    if (op.op === "insert") {
      const items = (Array.isArray(op.payload) ? op.payload : [op.payload]) as Row[];
      const made: Row[] = [];
      for (const p of items) {
        const r: Row = { ...p };
        if (op.table === "account_invites") {
          r.id ??= nextId();
          for (const c of ["accepted_at", "accepted_by", "cancelled_at", "cancelled_by"]) r[c] ??= null;
        }
        const u = violates(op.table, [...rows, ...made], r);
        if (u) return { data: null, error: dup(op.table, u) };
        made.push(r);
      }
      rows.push(...made);
      return { data: op.returning ? made.map((r) => project(r, op.cols)) : null, error: null };
    }
    if (op.op === "upsert") {
      const items = (Array.isArray(op.payload) ? op.payload : [op.payload]) as Row[];
      const on = (((op as Any).onConflict as string | undefined) ?? "id").split(",").map((c) => c.trim());
      const out: Row[] = [];
      for (const p of items) {
        const hit = rows.find((o) => on.every((c) => same(o[c], p[c])));
        if (hit) {
          const next = { ...hit, ...p };
          const u = violates(op.table, rows, next, hit);
          if (u) return { data: null, error: dup(op.table, u) };
          Object.assign(hit, p);
          out.push(hit);
        } else {
          const r = { ...p };
          const u = violates(op.table, rows, r);
          if (u) return { data: null, error: dup(op.table, u) };
          rows.push(r);
          out.push(r);
        }
      }
      return { data: op.returning ? out.map((r) => project(r, op.cols)) : null, error: null };
    }
    if (op.op === "update") {
      const hit = rows.filter((r) => matches(r, op.filters));
      for (const r of hit) {
        const u = violates(op.table, rows, { ...r, ...(op.payload as Obj) }, r);
        if (u) return { data: null, error: dup(op.table, u) };
      }
      for (const r of hit) Object.assign(r, op.payload as Obj);
      return { data: op.returning ? hit.map((r) => project(r, op.cols)) : null, error: null };
    }
    // delete
    const keep = rows.filter((r) => !matches(r, op.filters));
    const gone = rows.filter((r) => matches(r, op.filters));
    t[op.table] = keep;
    return { data: op.returning ? gone.map((r) => project(r, op.cols)) : null, error: null };
  };
  const from = (table: string) => {
    const op: Op & Obj = { table, op: "select", filters: [], returning: false };
    let done: Promise<{ data: unknown; error: Err | null }> | null = null;
    const run = () => (done ??= Promise.resolve().then(() => exec(op)));
    const api: Any = {
      select: (c?: string) => {
        if (op.op === "select") op.cols = c ?? "*";
        else {
          op.returning = true;
          op.cols = c ?? "*";
        }
        return api;
      },
      insert: (p: unknown) => ((op.op = "insert"), (op.payload = p), api),
      update: (p: unknown) => ((op.op = "update"), (op.payload = p), api),
      upsert: (p: unknown, o?: { onConflict?: string }) => ((op.op = "upsert"), (op.payload = p), (op.onConflict = o?.onConflict), api),
      delete: () => ((op.op = "delete"), api),
      eq: (c: string, v: unknown) => (op.filters.push(["eq", c, v]), api),
      neq: (c: string, v: unknown) => (op.filters.push(["neq", c, v]), api),
      is: (c: string, v: unknown) => (op.filters.push(["is", c, v]), api),
      not: (c: string, o: string, v: unknown) => (op.filters.push([o === "is" ? "notis" : `not${o}`, c, v]), api),
      in: (c: string, v: unknown[]) => (op.filters.push(["in", c, v]), api),
      gt: (c: string, v: unknown) => (op.filters.push(["gt", c, v]), api),
      gte: (c: string, v: unknown) => (op.filters.push(["gte", c, v]), api),
      lt: (c: string, v: unknown) => (op.filters.push(["lt", c, v]), api),
      lte: (c: string, v: unknown) => (op.filters.push(["lte", c, v]), api),
      order: (c: string, o?: { ascending?: boolean }) => (((op.order as [string, boolean][] | undefined) ?? (op.order = [])) as [string, boolean][]).push([c, o?.ascending !== false]) && api,
      limit: (n: number) => ((op.limit = n), api),
      range: (a: number, b: number) => ((op.range = [a, b]), api),
      maybeSingle: () =>
        run().then((r) => {
          if (r.error) return { data: null, error: r.error };
          const list = (r.data as Row[] | null) ?? [];
          return list.length > 1 ? { data: null, error: { code: "PGRST116", message: "more than one row" } } : { data: list[0] ?? null, error: null };
        }),
      single: () =>
        run().then((r) => {
          if (r.error) return { data: null, error: r.error };
          const list = (r.data as Row[] | null) ?? [];
          return list.length === 1 ? { data: list[0], error: null } : { data: null, error: { code: "PGRST116", message: "not one row" } };
        }),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run().then(res, rej),
    };
    return api;
  };
  return { t, log, from };
}

// ── the auth service (auth.admin + the cookie client's sign-in + the anon client's recovery email) ──
type User = { id: string; email: string; password: string };
type Call = { fn: string; args: unknown[] };
function makeWorld(o: {
  seed?: Record<string, Row[]>;
  users?: User[];
  db?: DbOpts;
  mailKey?: string | null;
  mailStatus?: number;
  signIn?: "ok" | "limit" | "down" | "throws";
  /** the auth.users trigger makes the profile row (id only) — off: the accept inserts it */
  trigger?: boolean;
  create?: { error?: Err & { status?: number } };
  reset?: "ok" | "limit" | "refuse";
} = {}) {
  const db = makeDb(o.seed ?? seed(), o.db);
  const users: User[] = (o.users ?? USERS).map((u) => ({ ...u }));
  const calls: Call[] = [];
  const sent: Obj[] = [];
  const auth = {
    admin: {
      listUsers: async ({ page = 1, perPage = 50 }: { page?: number; perPage?: number } = {}) => {
        calls.push({ fn: "listUsers", args: [page] });
        return { data: { users: users.slice((page - 1) * perPage, page * perPage).map((u) => ({ id: u.id, email: u.email })) }, error: null };
      },
      createUser: async (attrs: Obj) => {
        calls.push({ fn: "createUser", args: [{ ...attrs, password: attrs.password ? "<the password>" : attrs.password }] });
        if (o.create?.error) return { data: { user: null }, error: o.create.error };
        const email = String(attrs.email).toLowerCase();
        if (users.some((u) => u.email.toLowerCase() === email)) return { data: { user: null }, error: { status: 422, code: "email_exists", message: "A user with this email address has already been registered" } };
        if (attrs.password === "password123") return { data: { user: null }, error: { status: 422, code: "weak_password", message: "Password is known to be weak and easy to guess" } };
        const id = NEW_ID;
        users.push({ id, email, password: String(attrs.password) });
        if (o.trigger !== false) (db.t.profiles ??= []).push({ id, username: null, account_id: id, is_active: true, credits: 0 });
        return { data: { user: { id, email } }, error: null };
      },
      deleteUser: async (id: string) => {
        calls.push({ fn: "deleteUser", args: [id] });
        const i = users.findIndex((u) => u.id === id);
        if (i >= 0) users.splice(i, 1);
        return { data: { user: null }, error: null };
      },
      getUserById: async (id: string) => {
        calls.push({ fn: "getUserById", args: [id] });
        const u = users.find((x) => x.id === id);
        return u ? { data: { user: { id: u.id, email: u.email } }, error: null } : { data: { user: null }, error: { status: 404, message: "User not found" } };
      },
    },
  };
  const client = { from: db.from, auth, rpc: async () => ({ data: null, error: { code: "PGRST202", message: "no function" } }) } as unknown as SupabaseClient;
  const cookieAuth = {
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      calls.push({ fn: "signIn", args: [email] });
      if (o.signIn === "throws") throw new TypeError("fetch failed");
      if (o.signIn === "limit") return { data: { user: null, session: null }, error: { name: "AuthApiError", status: 429, code: "over_request_rate_limit", message: "Request rate limit reached" } };
      if (o.signIn === "down") return { data: { user: null, session: null }, error: { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" } };
      const u = users.find((x) => x.email.toLowerCase() === email.toLowerCase());
      if (!u || u.password !== password) return { data: { user: null, session: null }, error: { name: "AuthApiError", status: 400, code: "invalid_credentials", message: "Invalid login credentials" } };
      return { data: { user: { id: u.id, email: u.email }, session: { access_token: "t" } }, error: null };
    },
  };
  const anonAuth = {
    resetPasswordForEmail: async (email: string, opt?: { redirectTo?: string }) => {
      calls.push({ fn: "reset", args: [email, opt?.redirectTo] });
      if (o.reset === "limit") return { data: null, error: { name: "AuthApiError", status: 429, code: "over_email_send_rate_limit", message: "For security purposes, you can only request this after 42 seconds." } };
      if (o.reset === "refuse") return { data: null, error: { name: "AuthApiError", status: 400, code: "email_address_invalid", message: `Email address "${email}" is invalid` } };
      return { data: {}, error: null };
    },
  };
  ML.setMailDeps({
    key: "mailKey" in o ? (o.mailKey ?? null) : KEY,
    fetch: (async (url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "null")) as Obj;
      sent.push({ url: String(url), ...body });
      const status = o.mailStatus ?? 200;
      const answer = status < 300 ? { id: `em_${sent.length}` } : { statusCode: status, name: "validation_error", message: "Invalid `to` field." };
      return new Response(JSON.stringify(answer), { status, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
  });
  LL.setLoginDeps({ admin: () => client, cookieAuth: async () => cookieAuth as Any, anonAuth: () => anonAuth as Any });
  let sub: string | null = DANIEL;
  const as = (who: string | null) => {
    sub = who;
    AR.setSessionDeps({ claims: async () => (sub ? { sub, email: "x@clients.example.com" } : null), admin: () => client, op: () => currentOp });
  };
  as(DANIEL);
  return { db, client, users, calls, sent, as };
}
let currentOp: string | null = null;

const seat = (account: string, id: string, role: string, name: string, more: Obj = {}): Row => ({
  account_id: account, member_user_id: id, role, display_name: name, daily_cap_usd: 25, added_by: null, added_at: "2026-11-04T10:00:00Z", removed_at: null, removed_by: null, ...more,
});
function seed(): Record<string, Row[]> {
  return {
    profiles: [
      { id: TEAM, is_active: true, username: "team", account_id: TEAM },
      { id: DANIEL, is_active: true, username: "daniel", account_id: TEAM },
      { id: ADAM, is_active: true, username: "adam", account_id: TEAM },
      { id: MIA, is_active: true, username: "mia", account_id: TEAM },
      { id: GONE, is_active: true, username: "gone", account_id: GONE },
      { id: EVA, is_active: true, username: "eva", account_id: EVA },
      { id: OTHER_TEAM, is_active: true, username: "crew", account_id: OTHER_TEAM },
    ],
    account_members: [
      seat(TEAM, TEAM, "owner", "Ascensus Lab"),
      seat(TEAM, DANIEL, "owner", "Daniel"),
      seat(TEAM, ADAM, "owner", "adam"),
      seat(TEAM, MIA, "manager", "Mia K.", { daily_cap_usd: 40 }),
      seat(TEAM, GONE, "manager", "Gone", { removed_at: "2026-11-12T10:00:00Z", removed_by: DANIEL, daily_cap_usd: 100 }),
      seat(OTHER_TEAM, OTHER_TEAM, "owner", "Crew"),
      seat(EVA, EVA, "owner", "Eva"),
    ],
    account_invites: [],
  };
}
const USERS: User[] = [
  { id: TEAM, email: "team@clients.ascensuslab.com", password: "team-pw" },
  { id: DANIEL, email: "daniel@ascensuslab.com", password: "daniel-pw" },
  { id: ADAM, email: "adam@ascensuslab.com", password: "adam-pw" },
  { id: MIA, email: "mia@ascensuslab.com", password: "mia-pw" },
  { id: GONE, email: "gone@gmail.example", password: "gone-pw" },
  { id: EVA, email: "eva@gmail.example", password: "eva-right" },
];

/** a call with the server's log lines caught */
async function caught<T>(fn: () => Promise<T>): Promise<{ out: T; logs: string[] }> {
  const lines: string[] = [];
  const keep = { info: console.info, warn: console.warn, error: console.error };
  console.info = console.warn = console.error = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
  try {
    return { out: await fn(), logs: lines };
  } finally {
    Object.assign(console, keep);
  }
}
const ALL_LOGS: string[] = [];

const AR = await import("@/lib/apiRoute");
const LL = await import("@/lib/loginLookup");
const ML = await import("@/lib/mail");
const EV = await import("@/lib/accountEvents");
const IV = await import("@/lib/invites");
const IS = await import("@/lib/inviteStore");
const TS = await import("@/lib/teamStore");
const T = await import("@/lib/team");
const { BRAND } = await import("@/lib/brand");
const { AUTH_ERRORS } = await import("@/components/auth/authCopy");
const { ACCOUNT_COPY } = await import("@/lib/accountProfile");
const { CLIENT_EMAIL_DOMAIN } = await import("@/lib/auth");
const { NextRequest } = await import("next/server");
const RI = await import("@/app/api/account/invites/route");
const RIR = await import("@/app/api/account/invites/resend/route");
const RIL = await import("@/app/api/account/invites/link/route");
const RM = await import("@/app/api/account/members/route");
const RR = await import("@/app/api/account/members/role/route");
const RS = await import("@/app/api/account/members/restore/route");
const RX = await import("@/app/api/account/members/reset/route");
const AC = await import("@/app/api/invites/accept/route");
const I = IV.INVITE_COPY;
const TC = T.TEAM_COPY;

const appUrlWas = process.env.APP_URL;
process.env.APP_URL = `${APP}/`;
const events: Obj[] = [];
const runs: Promise<void>[] = [];
EV.setEventDeps({ write: (r) => void events.push(r as unknown as Obj), schedule: (w) => void runs.push(w()) });

type Res = { status: number; body: Any; logs: string[] };
async function call(handler: (r: Any) => Promise<Response>, path: string, method: string, body?: unknown): Promise<Res> {
  currentOp = `${method} ${path}`;
  const { out, logs } = await caught(async () => {
    const req = new NextRequest(`http://localhost${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
    const res = await handler(req);
    return { status: res.status, body: (await res.json().catch(() => null)) as Any };
  });
  await Promise.all(runs.splice(0));
  ALL_LOGS.push(...logs);
  currentOp = null;
  return { ...out, logs };
}
const get = async (handler: () => Promise<Response>, path: string): Promise<Res> => {
  currentOp = `GET ${path}`;
  const { out, logs } = await caught(async () => {
    const res = await handler();
    return { status: res.status, body: (await res.json().catch(() => null)) as Any };
  });
  ALL_LOGS.push(...logs);
  currentOp = null;
  return { ...out, logs };
};
const invite = (body: Obj) => call(RI.POST, "/api/account/invites", "POST", body);
const accept = (body: Obj) => call(AC.POST, "/api/invites/accept", "POST", body);
const writes = (w: { db: { log: Op[] } }) => w.db.log.filter((q) => q.op !== "select");
const tokenOf = (mail: Obj | undefined): string => {
  const m = /\/join\/([A-Za-z0-9_-]{43})\b/.exec(String(mail?.text ?? ""));
  return m ? m[1] : "";
};
const DAY = 24 * 3600 * 1000;

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("A the token");
{
  const draws = Array.from({ length: 200 }, () => IS.newInviteToken());
  check("A newInviteToken: 200 draws, each 43 characters of base64url (INVITE_TOKEN_RE — 32 random bytes, no padding), all distinct",
    draws.every((d) => IV.INVITE_TOKEN_RE.test(d) && d.length === 43) && new Set(draws).size === 200 && !IV.INVITE_TOKEN_RE.test("a".repeat(42)) && !IV.INVITE_TOKEN_RE.test(`${"a".repeat(42)}=`) &&
      /randomBytes\(32\)\.toString\("base64url"\)/.test(src("src/lib/inviteStore.ts")));
  check("A inviteTokenHash: the sha256 of the token, hex (64) — the same token the same hash, two tokens two",
    IS.inviteTokenHash(draws[0]) === sha(draws[0]) && /^[0-9a-f]{64}$/.test(IS.inviteTokenHash(draws[0])) && IS.inviteTokenHash(draws[0]) !== IS.inviteTokenHash(draws[1]));
  check("A joinUrlOf: <app>/join/<token> (trailing slashes dropped); joinPath", IS.joinUrlOf("https://x.example///", "abc") === "https://x.example/join/abc" && IV.joinPath("t") === "/join/t");
  const w = makeWorld();
  const r = await invite({ email: "Nina@Example.com", display_name: "Nina", role: "manager" });
  const token = tokenOf(w.sent[0]);
  const row = w.db.t.account_invites[0];
  check("A an invite: the email's link carries a token; the row keeps ONLY its sha256 — the token is in no table, no answer, no log line",
    r.status === 200 && IV.INVITE_TOKEN_RE.test(token) && row?.token_hash === sha(token) && !JSON.stringify(w.db.t).includes(token) && !JSON.stringify(r.body).includes(token) &&
      !r.logs.some((l) => l.includes(token) || l.includes(sha(token))), { status: r.status, row, logs: r.logs });
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("B the states");
{
  const now = new Date("2026-12-15T12:00:00Z");
  const S = IV.inviteStateOf;
  check("B inviteStateOf: cancelled · accepted first; then open while expires_at is ahead; at or after it (or not a date) expired",
    S({ cancelled_at: "x", expires_at: "2027-01-01T00:00:00Z" }, now) === "cancelled" && S({ accepted_at: "x", expires_at: "2027-01-01T00:00:00Z" }, now) === "accepted" &&
      S({ expires_at: "2026-12-15T12:00:01Z" }, now) === "open" && S({ expires_at: "2026-12-15T12:00:00Z" }, now) === "expired" && S({ expires_at: "nope" }, now) === "expired" && S({}, now) === "expired");
  check("B daysLeftOf: rounded up, 0 once passed (7 days → 7; 6 days 2 h → 7; 30 min → 1; past → 0)",
    IV.daysLeftOf(new Date(now.getTime() + 7 * DAY).toISOString(), now) === 7 && IV.daysLeftOf(new Date(now.getTime() + 6 * DAY + 2 * 3600e3).toISOString(), now) === 7 &&
      IV.daysLeftOf(new Date(now.getTime() + 1800e3).toISOString(), now) === 1 && IV.daysLeftOf("2026-12-01T00:00:00Z", now) === 0);
  const inv = { state: "open" as const, sentAt: "2026-12-15T09:00:00Z", expiresAt: "2026-12-22T09:00:00Z", invitedBy: { id: DANIEL, name: "daniel" } };
  check("B inviteLineOf: \"Sent by you · 15 Dec · 7 days left\"; another inviter by name; none known → \"someone\"; expired → the tag + \"Sent by …\"",
    eq(IV.inviteLineOf(inv, DANIEL, now), { expired: false, text: "Sent by you · 15 Dec · 7 days left" }) && IV.inviteLineOf(inv, ADAM, now).text.startsWith("Sent by Daniel · 15 Dec") &&
      IV.inviteLineOf({ ...inv, invitedBy: null }, ADAM, now).text.startsWith("Sent by someone") && eq(IV.inviteLineOf({ ...inv, state: "expired" }, DANIEL, now), { expired: true, text: "Sent by you · 15 Dec" }));
  const base = { account_id: TEAM, role: "manager", daily_cap_usd: 25, invited_by: ADAM, send_count: 1, accepted_at: null, accepted_by: null, cancelled_at: null, cancelled_by: null };
  const rows = [
    { ...base, id: "i-open", email: "a@x.co", display_name: "A", token_hash: "1".repeat(64), created_at: "2026-12-14T00:00:00Z", last_sent_at: "2026-12-14T00:00:00Z", expires_at: "2026-12-21T00:00:00Z" },
    { ...base, id: "i-exp", email: "b@x.co", display_name: "B", role: "owner", daily_cap_usd: null, token_hash: "2".repeat(64), created_at: "2026-12-01T00:00:00Z", last_sent_at: "2026-12-01T00:00:00Z", expires_at: "2026-12-08T00:00:00Z" },
    { ...base, id: "i-acc", email: "c@x.co", display_name: "C", token_hash: "3".repeat(64), created_at: "2026-12-13T00:00:00Z", last_sent_at: "2026-12-13T00:00:00Z", expires_at: "2026-12-20T00:00:00Z", accepted_at: "2026-12-13T05:00:00Z" },
    { ...base, id: "i-can", email: "d@x.co", display_name: "D", token_hash: "4".repeat(64), created_at: "2026-12-12T00:00:00Z", last_sent_at: "2026-12-12T00:00:00Z", expires_at: "2026-12-19T00:00:00Z", cancelled_at: "2026-12-12T05:00:00Z" },
    { ...base, id: "i-new", email: "e@x.co", display_name: "E", daily_cap_usd: null, token_hash: "5".repeat(64), created_at: "2026-12-15T00:00:00Z", last_sent_at: "2026-12-15T00:00:00Z", expires_at: "2026-12-22T00:00:00Z", invited_by: null },
    { ...base, id: "i-else", account_id: OTHER_TEAM, email: "f@x.co", display_name: "F", token_hash: "6".repeat(64), created_at: "2026-12-15T01:00:00Z", last_sent_at: "2026-12-15T01:00:00Z", expires_at: "2026-12-22T00:00:00Z" },
  ];
  const w = makeWorld({ seed: { ...seed(), account_invites: rows } });
  const list = await IS.listInvites(w.client, TEAM, now);
  check("B listInvites: the team's open AND expired invites only (never an accepted / a cancelled one, never another team's), newest first",
    eq(list.invites.map((x) => [x.id, x.state]), [["i-new", "open"], ["i-open", "open"], ["i-exp", "expired"]]) && !("notSetUp" in list), list);
  check("B … each with the inviter's seat name (null when not known), an owner's cap null, a manager's cap (none stored → the default $25), sentAt / expiresAt / sendCount",
    eq(list.invites.find((x) => x.id === "i-open")?.invitedBy, { id: ADAM, name: "adam" }) && list.invites.find((x) => x.id === "i-new")?.invitedBy === null &&
      list.invites.find((x) => x.id === "i-exp")?.dailyCapUsd === null && list.invites.find((x) => x.id === "i-new")?.dailyCapUsd === 25 &&
      eq(Object.keys(list.invites[0]), ["id", "email", "name", "role", "dailyCapUsd", "state", "sentAt", "expiresAt", "sendCount", "invitedBy"]), list.invites);
  const P = IV.readInvitePatch;
  check("B readInvitePatch: { id, role?, daily_cap_usd?, display_name? } — no id → \"Which invite? (id)\"; a bad role / cap / name → the words; nothing to change → the role's words",
    eq(P({ id: INV(1), role: "owner" }), { ok: { id: INV(1), role: "owner" } }) && eq(P({ id: INV(1).toUpperCase(), daily_cap_usd: "12.5" }), { ok: { id: INV(1), dailyCapUsd: 12.5 } }) &&
      eq(P({ role: "owner" }), { error: I.which }) && eq(P({ id: INV(1), role: "boss" }), { error: TC.badRole }) && eq(P({ id: INV(1), daily_cap_usd: -1 }), { error: TC.badCap }) &&
      eq(P({ id: INV(1), display_name: " " }), { error: TC.badName }) && eq(P({ id: INV(1) }), { error: TC.badRole }));
}
function INV(n: number) {
  return `44444444-4444-4444-8444-${String(n).padStart(12, "0")}`;
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("C POST /api/account/invites — the row, the email, the 409s");
{
  let w = makeWorld();
  const before = Date.now();
  let r = await invite({ email: "  Nina.Novak@Example.COM ", display_name: " Nina   Novak ", role: "manager", daily_cap_usd: "12.5" });
  const row = w.db.t.account_invites[0] ?? {};
  check("C an invite → 200 { invites } with the new one waiting (open, sent by the person, sendCount 1)",
    r.status === 200 && r.body?.invites?.length === 1 && r.body.invites[0].state === "open" && r.body.invites[0].email === "nina.novak@example.com" && eq(r.body.invites[0].invitedBy, { id: DANIEL, name: "Daniel" }) &&
      r.body.invites[0].sendCount === 1, r.body);
  check("C the row: the address trimmed + lower-cased, the name folded, the role, the manager's cap, invited_by = the PERSON (not the team), sent once, 7 days to the second, nothing accepted or cancelled",
    row.account_id === TEAM && row.email === "nina.novak@example.com" && row.display_name === "Nina Novak" && row.role === "manager" && row.daily_cap_usd === 12.5 && row.invited_by === DANIEL &&
      row.send_count === 1 && Date.parse(String(row.expires_at)) - Date.parse(String(row.created_at)) === 7 * DAY && row.created_at === row.last_sent_at && Date.parse(String(row.created_at)) >= before - 1000 &&
      row.accepted_at === null && row.cancelled_at === null, row);
  const m0 = w.sent[0] ?? {};
  const token = tokenOf(m0);
  check("C ONE email — to the address, \"Daniel invited you to <team>\", the join link <APP_URL>/join/<token> (html button + text), the day it works until; no password",
    w.sent.length === 1 && eq(m0.to, ["nina.novak@example.com"]) && m0.subject === `Daniel invited you to Ascensus Lab` && String(m0.html).includes(`href="${APP}/join/${token}"`) &&
      String(m0.text).includes(`Join the team: ${APP}/join/${token}`) && String(m0.text).includes(`until ${IV.dayMonth(String(row.expires_at))}.`) && !/password/i.test(String(m0.html) + String(m0.text)), m0.text);
  check("C the log line names ids only — never the address or the token", r.logs.some((l) => l.startsWith(`invites: ${DANIEL} invited `)) && !r.logs.some((l) => /@|nina/i.test(l)), r.logs);
  check("C Activity: the gate wrote ONE row for the team by the person — \"POST /api/account/invites\" (\"Invited someone to the team\")",
    events.some((e) => e.account_id === TEAM && e.actor_id === DANIEL && e.action === "POST /api/account/invites") && T.TEAM_COPY && (await import("@/lib/activityWords")).APP_WORDS["POST /api/account/invites"] === "Invited someone to the team", events);
  const owner = await invite({ email: "olga@example.com", display_name: "Olga", role: "owner", daily_cap_usd: 50 });
  const def = await invite({ email: "max@example.com", display_name: "Max" });
  const orow = w.db.t.account_invites.find((x) => x.email === "olga@example.com");
  const mrow = w.db.t.account_invites.find((x) => x.email === "max@example.com");
  check("C an owner invite: no cap (null — owners are never capped, a cap sent is dropped); no role → a manager with the default $25",
    owner.status === 200 && orow?.role === "owner" && orow?.daily_cap_usd === null && def.status === 200 && mrow?.role === "manager" && mrow?.daily_cap_usd === 25, { orow, mrow });

  // the 409s
  const n = writes(w).length;
  const sentN = w.sent.length;
  r = await invite({ email: "MIA@ascensuslab.com", display_name: "Mia", role: "manager" });
  check("C already on the team (a login with that address holds a live seat) → 409 { code: \"member\", \"Mia K. is already on the team.\" }; nothing written, nothing sent",
    r.status === 409 && eq(r.body, { error: "Mia K. is already on the team.", code: "member" }) && writes(w).length === n && w.sent.length === sentN, r.body);
  r = await invite({ email: "nina.novak@example.com", display_name: "Nina again", role: "owner" });
  const ninaId = String(row.id);
  check("C already invited (waiting) → 409 { code: \"invited\", id, \"Nina Novak is already invited (sent <day>).\" } — the dialog offers Resend; nothing written, nothing sent",
    r.status === 409 && eq(r.body, { error: `Nina Novak is already invited (sent ${IV.dayMonth(String(row.last_sent_at))}).`, code: "invited", id: ninaId }) && writes(w).length === n && w.sent.length === sentN, r.body);
  row.expires_at = new Date(Date.now() - DAY).toISOString();
  r = await invite({ email: "nina.novak@example.com", display_name: "Nina", role: "manager" });
  check("C … an EXPIRED invite still counts (the owner resends it): 409 invited with its id", r.status === 409 && r.body?.code === "invited" && r.body?.id === ninaId, r.body);
  r = await invite({ email: "gone@gmail.example", display_name: "Gone", role: "manager" });
  check("C a REMOVED seat's address is no conflict — invited like anyone (Add back is the other way)", r.status === 200 && w.db.t.account_invites.some((x) => x.email === "gone@gmail.example"), r.body);
  w.db.t.account_invites.push({ ...w.db.t.account_invites[0], id: INV(900), account_id: OTHER_TEAM, email: "zed@example.com", token_hash: "9".repeat(64), expires_at: new Date(Date.now() + DAY).toISOString() });
  r = await invite({ email: "zed@example.com", display_name: "Zed" });
  check("C another team's waiting invite to the same address is no conflict (the rule is per team)", r.status === 200 && w.db.t.account_invites.filter((x) => x.email === "zed@example.com").length === 2, r.body);
  const zed = w.db.t.account_invites.find((x) => x.email === "zed@example.com" && x.account_id === TEAM);
  await call(RI.DELETE, "/api/account/invites", "DELETE", { id: zed?.id });
  r = await invite({ email: "zed@example.com", display_name: "Zed" });
  check("C after a cancel the address can be invited again (the open index skips a cancelled row): a NEW row, the cancelled one kept",
    r.status === 200 && w.db.t.account_invites.filter((x) => x.email === "zed@example.com" && x.account_id === TEAM).length === 2 &&
      w.db.t.account_invites.filter((x) => x.email === "zed@example.com" && x.account_id === TEAM && x.cancelled_at == null).length === 1, r.body);

  // the open index's race: the read saw none, the insert hits the unique index
  w = makeWorld({
    db: {
      before: (op, t) => {
        if (op.table === "account_invites" && op.op === "insert") t.account_invites.push({ ...(op.payload as Obj), id: INV(777), token_hash: "7".repeat(64) });
      },
    },
  });
  r = await invite({ email: "race@example.com", display_name: "Race" });
  check("C the race (another tab's invite lands between the read and the insert): the open index says 23505 → 409 invited with THAT invite's id; nothing sent",
    r.status === 409 && r.body?.code === "invited" && r.body?.id === INV(777) && w.sent.length === 0 && w.db.t.account_invites.length === 1, r.body);

  // no sending key → 503 first
  w = makeWorld({ mailKey: null });
  r = await invite({ email: "nina@example.com", display_name: "Nina" });
  check("C no sending key → 503 \"Email is not set up on this server.\" FIRST — no login listed, nothing read or written",
    r.status === 503 && r.body?.error === TC.mailNotSetUp && w.calls.filter((c) => c.fn === "listUsers").length === 0 && !w.db.log.some((q) => q.table === "account_invites"), r.body);
  // a failed send → 502 + the row deleted
  w = makeWorld({ mailStatus: 422 });
  r = await invite({ email: "nina@example.com", display_name: "Nina" });
  check("C the email fails (422) → 502 \"The email was not sent — nothing was changed. Try again.\"; the row is deleted (no invite waits); the log: the id + the status, no address",
    r.status === 502 && r.body?.error === TC.mailFailed && w.db.t.account_invites.length === 0 && writes(w).map((q) => q.op).join() === "insert,delete" &&
      r.logs.some((l) => /invites: invite [0-9a-f-]+'s email did not go \(status 422\)/.test(l)) && !r.logs.some((l) => l.includes("nina@example.com")), { body: r.body, logs: r.logs });
  // bad input
  w = makeWorld();
  const bads = [
    await invite({ email: "nina", display_name: "Nina" }), await invite({ email: "nina@example.com", display_name: "  " }), await invite({ email: "nina@example.com", display_name: "x".repeat(41) }),
    await invite({ email: "nina@example.com", display_name: "Nina", role: "boss" }), await invite({ email: "nina@example.com", display_name: "Nina", daily_cap_usd: "lots" }),
  ];
  check("C bad input → 400 in words (the email, the name 1–40, the role, the cap), nothing read or written, nothing sent",
    eq(bads.map((b) => [b.status, b.body?.error]), [[400, TC.badEmail], [400, TC.badName], [400, TC.badName], [400, TC.badRole], [400, TC.badCap]]) && writes(w).length === 0 && w.sent.length === 0,
    bads.map((b) => [b.status, b.body?.error]));
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("D resend · copy link · change · cancel");
{
  let w = makeWorld();
  await invite({ email: "nina@example.com", display_name: "Nina", role: "manager" });
  const row = w.db.t.account_invites[0];
  const id = String(row.id);
  const t1 = tokenOf(w.sent[0]);
  row.expires_at = new Date(Date.now() - 3600e3).toISOString();
  row.last_sent_at = row.created_at = new Date(Date.now() - 8 * DAY).toISOString();
  let r = await call(RIR.POST, "/api/account/invites/resend", "POST", { id });
  const t2 = tokenOf(w.sent[1]);
  check("D Resend (an EXPIRED invite): 200, a NEW link in a second email (another token), 7 days from now, sent twice, last_sent_at now; the list shows it open",
    r.status === 200 && w.sent.length === 2 && !!t2 && t2 !== t1 && row.token_hash === sha(t2) && row.send_count === 2 && Math.abs(Date.parse(String(row.expires_at)) - Date.now() - 7 * DAY) < 5000 &&
      Math.abs(Date.parse(String(row.last_sent_at)) - Date.now()) < 5000 && r.body?.invites?.[0]?.state === "open" && r.body?.invites?.[0]?.sendCount === 2, { status: r.status, row });
  check("D … the OLD link stops: the join page reads it invalid, the new one new",
    (await IS.joinStateOf(w.client, t1)).kind === "invalid" && (await IS.joinStateOf(w.client, t2)).kind === "new");
  check("D … Activity \"POST /api/account/invites/resend\" (\"Resent an invite\"); the log names ids only",
    events.some((e) => e.action === "POST /api/account/invites/resend" && e.actor_id === DANIEL) && r.logs.some((l) => l === `invites: ${DANIEL} resent ${id} on ${TEAM}`), r.logs);
  // a failed resend → the old link back
  w = makeWorld();
  await invite({ email: "nina@example.com", display_name: "Nina" });
  const keep = { ...w.db.t.account_invites[0] };
  const t0 = tokenOf(w.sent[0]);
  ML.setMailDeps({ key: KEY, fetch: (async () => new Response(JSON.stringify({ statusCode: 500, message: "down" }), { status: 500 })) as typeof fetch });
  r = await call(RIR.POST, "/api/account/invites/resend", "POST", { id: keep.id });
  const now0 = w.db.t.account_invites[0];
  check("D a resend whose email fails → 502 mailFailed; the OLD link, expiry, sent time and count put back (the link in the first email still works)",
    r.status === 502 && r.body?.error === TC.mailFailed && now0.token_hash === keep.token_hash && now0.expires_at === keep.expires_at && now0.send_count === 1 && now0.last_sent_at === keep.last_sent_at &&
      (await IS.joinStateOf(w.client, t0)).kind === "new", { body: r.body, now0 });
  // copy invite link
  w = makeWorld();
  await invite({ email: "nina@example.com", display_name: "Nina" });
  const lrow = w.db.t.account_invites[0];
  const tl = tokenOf(w.sent[0]);
  r = await call(RIL.POST, "/api/account/invites/link", "POST", { id: lrow.id });
  const tNew = /\/join\/([A-Za-z0-9_-]{43})$/.exec(String(r.body?.url ?? ""))?.[1] ?? "";
  check("D Copy invite link: 200 { url } — <APP_URL>/join/<a new token>, NO email; the old link stops, 7 days from now; the token in no log line",
    r.status === 200 && eq(Object.keys(r.body ?? {}), ["url"]) && String(r.body.url).startsWith(`${APP}/join/`) && IV.INVITE_TOKEN_RE.test(tNew) && tNew !== tl && lrow.token_hash === sha(tNew) &&
      w.sent.length === 1 && (await IS.joinStateOf(w.client, tl)).kind === "invalid" && !r.logs.some((l) => l.includes(tNew)) && events.some((e) => e.action === "POST /api/account/invites/link"), { body: r.body, logs: r.logs });
  // change
  r = await call(RI.PATCH, "/api/account/invites", "PATCH", { id: lrow.id, role: "owner" });
  check("D Change role or cap: → owner — the cap goes (null); 200 with the list", r.status === 200 && lrow.role === "owner" && lrow.daily_cap_usd === null && r.body?.invites?.[0]?.dailyCapUsd === null, lrow);
  r = await call(RI.PATCH, "/api/account/invites", "PATCH", { id: lrow.id, role: "manager", daily_cap_usd: 60 });
  const r2 = await call(RI.PATCH, "/api/account/invites", "PATCH", { id: lrow.id, role: "manager" });
  check("D … → a manager at $60; then the same again → 200, nothing written", r.status === 200 && lrow.role === "manager" && lrow.daily_cap_usd === 60 && r2.status === 200 &&
    writes(w).filter((q) => q.op === "update").length === 3, { lrow, n: writes(w).length });
  // cancel
  const tc = tNew;
  r = await call(RI.DELETE, "/api/account/invites", "DELETE", { id: lrow.id });
  check("D Cancel: 200, the row kept with cancelled_at + cancelled_by (the person), gone from the list; the link reads invalid; Activity \"DELETE /api/account/invites\"",
    r.status === 200 && !!lrow.cancelled_at && lrow.cancelled_by === DANIEL && r.body?.invites?.length === 0 && (await IS.joinStateOf(w.client, tc)).kind === "invalid" &&
      events.some((e) => e.action === "DELETE /api/account/invites"), { lrow, body: r.body });
  const again = [
    await call(RI.DELETE, "/api/account/invites", "DELETE", { id: lrow.id }), await call(RIR.POST, "/api/account/invites/resend", "POST", { id: lrow.id }),
    await call(RIL.POST, "/api/account/invites/link", "POST", { id: lrow.id }), await call(RI.PATCH, "/api/account/invites", "PATCH", { id: lrow.id, role: "owner" }),
  ];
  check("D a cancelled invite: cancel / resend / link / change again → 409 \"That invite is no longer waiting.\"", again.every((x) => x.status === 409 && x.body?.error === I.notOpen), again.map((x) => [x.status, x.body]));
  w = makeWorld({ seed: { ...seed(), account_invites: [{ id: INV(5), account_id: OTHER_TEAM, email: "q@x.co", display_name: "Q", role: "manager", daily_cap_usd: 25, token_hash: "8".repeat(64), invited_by: OTHER_TEAM, created_at: "2026-12-15T00:00:00Z", last_sent_at: "2026-12-15T00:00:00Z", send_count: 1, expires_at: "2027-12-22T00:00:00Z", accepted_at: null, accepted_by: null, cancelled_at: null, cancelled_by: null }] } });
  const foreign = [
    await call(RI.DELETE, "/api/account/invites", "DELETE", { id: INV(5) }), await call(RIR.POST, "/api/account/invites/resend", "POST", { id: INV(5) }),
    await call(RIL.POST, "/api/account/invites/link", "POST", { id: INV(5) }), await call(RI.PATCH, "/api/account/invites", "PATCH", { id: INV(5), role: "owner" }),
  ];
  check("D another team's invite → 409 notOpen on every write, nothing changed, nothing sent", foreign.every((x) => x.status === 409 && x.body?.error === I.notOpen) && w.db.t.account_invites[0].cancelled_at === null &&
    w.db.t.account_invites[0].token_hash === "8".repeat(64) && w.sent.length === 0, foreign.map((x) => x.status));
  const noId = [await call(RI.DELETE, "/api/account/invites", "DELETE", {}), await call(RIR.POST, "/api/account/invites/resend", "POST", { id: "x" }), await call(RIL.POST, "/api/account/invites/link", "POST", {})];
  check("D no id → 400 \"Which invite? (id)\"", noId.every((x) => x.status === 400 && x.body?.error === I.which), noId.map((x) => [x.status, x.body]));
  w = makeWorld({ mailKey: null });
  r = await call(RIR.POST, "/api/account/invites/resend", "POST", { id: INV(1) });
  check("D resend with no sending key → 503 first, nothing read", r.status === 503 && r.body?.error === TC.mailNotSetUp && !w.db.log.some((q) => q.table === "account_invites"), r.body);
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("E the members rules — role, the last owner, yourself, Remove, Add back, the reset, the cap");
{
  let w = makeWorld();
  const role = (id: string, r: string) => call(RR.PATCH, "/api/account/members/role", "PATCH", { id, role: r });
  const seatOf = (id: string, acc = TEAM) => w.db.t.account_members.find((x) => x.account_id === acc && x.member_user_id === id) ?? {};
  let r = await role(MIA, "owner");
  check("E role: Mia (a manager) → owner — 200 { members }; the seat's role owner (the column's cap written, owners are never capped); Mia shows uncapped; Activity \"PATCH /api/account/members/role\"",
    r.status === 200 && seatOf(MIA).role === "owner" && seatOf(MIA).daily_cap_usd === 25 && r.body?.members?.find((m: Any) => m.id === MIA)?.dailyCapUsd === null &&
      events.some((e) => e.action === "PATCH /api/account/members/role" && e.actor_id === DANIEL) && r.logs.includes(`members: ${DANIEL} made ${MIA} owner on ${TEAM}`), { body: r.body?.members, logs: r.logs });
  r = await role(MIA, "manager");
  check("E role: back to a manager — the default cap $25", r.status === 200 && seatOf(MIA).role === "manager" && seatOf(MIA).daily_cap_usd === 25 && r.body?.members?.find((m: Any) => m.id === MIA)?.dailyCapUsd === 25);
  const n = writes(w).length;
  r = await role(MIA, "manager");
  check("E role: the same role → 200, nothing written", r.status === 200 && writes(w).length === n);
  const self = await role(DANIEL, "manager");
  const teamRow = await role(TEAM, "manager");
  const gone = await role(GONE, "owner");
  const nobody = await role("12345678-1234-4234-8234-123456789012", "owner");
  check("E role: your own → 400 \"You cannot change your own role.\"; the team's self row → 400 teamRowFixed; a removed seat / nobody → 404 notMember; nothing written",
    self.status === 400 && self.body?.error === TC.notYourRole && teamRow.status === 400 && teamRow.body?.error === TC.teamRowFixed && gone.status === 404 && gone.body?.error === TC.notMember &&
      nobody.status === 404 && writes(w).length === n, [self, teamRow, gone, nobody].map((x) => [x.status, x.body?.error]));
  // the last owner — the store (the route can never reach it: the actor is an owner and cannot change themself)
  const solo = seed();
  solo.account_members = solo.account_members.map((m) => (m.member_user_id === ADAM ? { ...m, role: "manager" } : m));
  w = makeWorld({ seed: solo });
  const lo = await TS.setMemberRole(w.client, TEAM, DANIEL, "manager").then(() => null, (e: unknown) => e);
  const lr = await TS.removeMember(w.client, TEAM, DANIEL, ADAM).then(() => null, (e: unknown) => e);
  check("E the last owner: Daniel the team's ONLY owner person — made a manager / removed → 400 \"The team needs at least one owner.\" before any write (the team's self row is not a person)",
    lo instanceof TS.TeamRefusal && lo.status === 400 && lo.message === TC.lastOwner && lr instanceof TS.TeamRefusal && lr.message === TC.lastOwner && writes(w).length === 0, { lo: String(lo), lr: String(lr) });
  // the race: two owners demote each other at once — the count read after the write finds none → put back
  let raced = false;
  w = makeWorld({
    db: {
      before: (op, t) => {
        if (!raced && op.table === "account_members" && op.op === "update" && (op.payload as Obj).role === "manager") {
          raced = true;
          const d = t.account_members.find((x) => x.member_user_id === DANIEL);
          if (d) d.role = "manager"; // the other request (Adam demoting Daniel) landed first
        }
      },
    },
  });
  const race = await TS.setMemberRole(w.client, TEAM, ADAM, "manager").then(() => null, (e: unknown) => e);
  check("E the race: Daniel demotes Adam while Adam demotes Daniel — after the write no owner is left → Adam's role put back (owner) and 400 lastOwner",
    race instanceof TS.TeamRefusal && race.message === TC.lastOwner && w.db.t.account_members.find((x) => x.member_user_id === ADAM)?.role === "owner", { race: String(race), seats: w.db.t.account_members.map((x) => [x.member_user_id, x.role]) });
  raced = false;
  w = makeWorld({
    db: {
      before: (op, t) => {
        if (!raced && op.table === "account_members" && op.op === "update" && "removed_at" in (op.payload as Obj) && (op.payload as Obj).removed_at) {
          raced = true;
          const d = t.account_members.find((x) => x.member_user_id === DANIEL);
          if (d) d.removed_at = new Date().toISOString();
        }
      },
    },
  });
  const raceR = await TS.removeMember(w.client, TEAM, ADAM, DANIEL).then(() => null, (e: unknown) => e);
  check("E … the same for two owners removing each other: the seat put back (removed_at null), 400 lastOwner, the profile untouched",
    raceR instanceof TS.TeamRefusal && raceR.message === TC.lastOwner && w.db.t.account_members.find((x) => x.member_user_id === ADAM)?.removed_at === null &&
      w.db.t.profiles.find((p) => p.id === ADAM)?.account_id === TEAM, String(raceR));
  // Remove → Removed → Add back
  w = makeWorld();
  const del = (id: string) => call(RM.DELETE, "/api/account/members", "DELETE", { id });
  r = await del(MIA);
  const mia = w.db.t.account_members.find((x) => x.member_user_id === MIA) ?? {};
  check("E Remove: 200; the seat's removed_at + removed_by = the PERSON who removed; her profile back to her personal account; the members answer lists her removed \"by Daniel\"; Activity \"DELETE /api/account/members\"",
    r.status === 200 && !!mia.removed_at && mia.removed_by === DANIEL && w.db.t.profiles.find((p) => p.id === MIA)?.account_id === MIA &&
      eq(r.body?.members?.find((m: Any) => m.id === MIA)?.removedBy, { id: DANIEL, name: "Daniel" }) && events.some((e) => e.action === "DELETE /api/account/members"), { mia, body: r.body?.members });
  w.as(MIA);
  const miaNow = await AR.requireActiveUser();
  w.as(DANIEL);
  check("E … her next request acts for her personal account (the team's access ended at once); what she made is not touched (no other table written)",
    !!miaNow.user && miaNow.user.id === MIA && writes(w).every((q) => ["account_members", "profiles", "account_events"].includes(q.table)), { user: miaNow.user?.id });
  check("E you cannot remove yourself (400) nor the team's self row (400 teamRowFixed)", (await del(DANIEL)).body?.error === TC.notYourself && (await del(TEAM)).body?.error === TC.teamRowFixed);
  const restore = (id: string) => call(RS.POST, "/api/account/members/restore", "POST", { id });
  r = await restore(MIA);
  const back = w.db.t.account_members.find((x) => x.member_user_id === MIA) ?? {};
  check("E Add back: 200; the SAME seat live again — her role and her $40 cap as they were, removed_at / removed_by cleared; no invite made, nothing sent; Activity \"POST /api/account/members/restore\"",
    r.status === 200 && back.removed_at === null && back.removed_by === null && back.role === "manager" && back.daily_cap_usd === 40 && w.db.t.account_invites.length === 0 && w.sent.length === 0 &&
      r.body?.members?.find((m: Any) => m.id === MIA)?.dailyCapUsd === 40 && events.some((e) => e.action === "POST /api/account/members/restore"), back);
  const notGone = await restore(MIA);
  const nobodyR = await restore("12345678-1234-4234-8234-123456789012");
  check("E Add back on a live seat → 409 \"That person was not removed.\"; nobody → 404", notGone.status === 409 && notGone.body?.error === TC.notRemoved && nobodyR.status === 404, [notGone.body, nobodyR.body]);
  r = await restore(GONE);
  check("E Add back an older removal (before removed_by): its role and $100 cap back", r.status === 200 && w.db.t.account_members.find((x) => x.member_user_id === GONE)?.removed_at === null &&
    r.body?.members?.find((m: Any) => m.id === GONE)?.dailyCapUsd === 100);
  // the reset
  const reset = (id: string) => call(RX.POST, "/api/account/members/reset", "POST", { id });
  r = await reset(MIA);
  check("E Send password reset: 200 { ok: true }; the auth service emails Mia's OWN login the recovery link (<APP_URL>/auth/callback?next=/reset); the owner never sees or sets a password; the log names ids only",
    r.status === 200 && eq(r.body, { ok: true }) && eq(w.calls.filter((c) => c.fn === "reset").map((c) => c.args), [["mia@ascensuslab.com", `${APP}/auth/callback?next=/reset`]]) &&
      !r.logs.some((l) => l.includes("mia@")) && events.some((e) => e.action === "POST /api/account/members/reset"), { body: r.body, calls: w.calls.filter((c) => c.fn === "reset"), logs: r.logs });
  await del(ADAM);
  const rGone = await reset(ADAM);
  check("E … a removed seat → 404 notMember, no email asked", rGone.status === 404 && rGone.body?.error === TC.notMember && w.calls.filter((c) => c.fn === "reset").length === 1, rGone.body);
  w = makeWorld({ reset: "limit" });
  const rl = await reset(MIA);
  w = makeWorld({ reset: "refuse" });
  const rf = await reset(MIA);
  check("E … the service's rate limit → 429 \"Too many tries…\"; another refusal → 502 \"The reset email was not sent. Try again.\"", rl.status === 429 && rl.body?.error === AUTH_ERRORS.tooMany && rf.status === 502 && rf.body?.error === TC.resetFailed, [rl.body, rf.body]);
  check("E … the refusal's log line: its code only — the service's words repeat the address, the line does not",
    rf.logs.some((l) => l.includes("email_address_invalid")) && !rf.logs.some((l) => l.includes("mia@")) && !JSON.stringify(rf.body).includes("mia@"), rf.logs);
  // the cap
  w = makeWorld();
  r = await call(RM.PATCH, "/api/account/members", "PATCH", { id: MIA, daily_cap_usd: 100 });
  const capOwner = await call(RM.PATCH, "/api/account/members", "PATCH", { id: ADAM, daily_cap_usd: 5 });
  check("E the cap: a manager's → 200, written ($100), Activity \"PATCH /api/account/members\"; an owner's → 400 (owners are never capped)",
    r.status === 200 && w.db.t.account_members.find((x) => x.member_user_id === MIA)?.daily_cap_usd === 100 && events.some((e) => e.action === "PATCH /api/account/members") &&
      capOwner.status === 400 && capOwner.body?.error === TC.ownerFixed, [r.status, capOwner.body]);
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("F the join page + the accept");
{
  const JV = await import("@/components/auth/JoinView");
  const View = pick<(p: Any) => ReactElement>(JV, "JoinView");
  const view = (state: Any, more: Obj = {}) => renderToStaticMarkup(h(View, { state, username: "", password: "", repeat: "", errors: {}, busy: false, ...more }));
  // ── a NEW login ──
  let w = makeWorld();
  await invite({ email: "nina@example.com", display_name: "Nina Novak", role: "manager", daily_cap_usd: 30 });
  let token = tokenOf(w.sent[0]);
  const row = w.db.t.account_invites[0];
  const st = await IS.joinStateOf(w.client, token);
  check("F the join page (no login with the address): { kind: new, the team's name, the inviter, the role, the address, a free username suggested }; nothing written",
    eq(st, { kind: "new", team: "Ascensus Lab", inviter: "Daniel", role: "manager", email: "nina@example.com", username: "nina.novak" }) && writes(w).length === 1, st);
  const vNew = view(st, { username: "nina.novak" });
  check("F JoinView new: \"Join Ascensus Lab\" · \"Daniel invited you as a manager.\" · Email (read only) · Username · Password · Repeat password · \"Join the team\"; no password value",
    /data-join="new"/.test(vNew) && vNew.includes("<h1>Join Ascensus Lab</h1><span>Daniel invited you as a manager.</span>") && /<span class="l">Email<\/span><input type="email"[^>]*readOnly="" name="email" value="nina@example\.com"\/>/.test(vNew) &&
      /<span class="l">Username<\/span><input type="text"[^>]*name="username" value="nina\.novak"\/>/.test(vNew) && /<span class="l">Password<\/span><input type="password"[^>]*name="password" value=""\/>/.test(vNew) &&
      /<span class="l">Repeat password<\/span><input type="password"[^>]*name="repeat" value=""\/>/.test(vNew) && /<button type="submit" class="hl-auth-btn pri">Join the team<\/button>/.test(vNew) &&
      ["Email", "Username", "Password", "Repeat password"].map((l) => vNew.indexOf(`<span class="l">${l}</span>`)).every((i, k, a) => i > 0 && (k === 0 || i > a[k - 1])), vNew.slice(vNew.indexOf("data-join"), vNew.indexOf("data-join") + 1500));
  const n0 = writes(w).length;
  const bads = [
    await accept({ token, username: "N!", password: "secret1", repeat: "secret1" }),
    await accept({ token, username: "nina", password: "abc", repeat: "abc" }),
    await accept({ token, username: "nina", password: "secret1", repeat: "secret2" }),
    await accept({ token, username: "mia", password: "secret1", repeat: "secret1" }),
    await accept({ token, password: "secret1" }),
  ];
  check("F accept (new): a bad username / a short password / two that differ / a username a profile holds / none → 400 · 400 · 400 · 409 · 400 in words; nothing written, the invite still open",
    eq(bads.map((b) => [b.status, b.body?.error]), [[400, ACCOUNT_COPY.badUsername], [400, AUTH_ERRORS.shortPassword], [400, AUTH_ERRORS.mismatch], [409, ACCOUNT_COPY.taken], [400, ACCOUNT_COPY.needUsername]]) &&
      writes(w).length === n0 && row.accepted_at === null && !w.calls.some((c) => c.fn === "createUser"), bads.map((b) => [b.status, b.body?.error]));
  w.users.push({ id: "shadow", email: `shadow@${CLIENT_EMAIL_DOMAIN.toLowerCase()}`, password: "x" });
  const shadow = await accept({ token, username: "shadow", password: "secret1", repeat: "secret1" });
  check("F accept (new): a username that is another login's synthetic address (<name>@<client domain>) → 409 taken, nothing made", shadow.status === 409 && shadow.body?.error === ACCOUNT_COPY.taken && !w.calls.some((c) => c.fn === "createUser"), shadow.body);
  const weak = await accept({ token, username: "nina", password: "password123", repeat: "password123" });
  check("F accept (new): the auth service calls the password weak → 400 \"That password is too easy to guess. Pick another.\"; the invite released (still open), nothing else written",
    weak.status === 400 && weak.body?.error === I.weakPassword && row.accepted_at === null && w.db.t.account_members.every((x) => x.member_user_id !== NEW_ID), weak.body);
  events.length = 0;
  let r = await accept({ token, username: " Nina ", password: "secret-pw", repeat: "secret-pw" });
  const made = w.calls.filter((c) => c.fn === "createUser");
  check("F accept (new) → 200 { ok: true, next: \"/trending\" }: createUser ONCE (the invite's address, confirmed — the link came to it, the name in user_metadata)",
    r.status === 200 && eq(r.body, { ok: true, next: "/trending" }) && made.length === 2 && eq(made[1].args[0], { email: "nina@example.com", password: "<the password>", email_confirm: true, user_metadata: { display_name: "Nina Novak" } }), { body: r.body, made });
  const prof = w.db.t.profiles.find((p) => p.id === NEW_ID) ?? {};
  const nseat = w.db.t.account_members.find((x) => x.member_user_id === NEW_ID) ?? {};
  check("F … the profile: the username (trimmed, lower-cased), acting for THE TEAM, credits 0; the seat: the invite's role, name, $30 cap, added_by the inviter; the invite accepted (at + by)",
    prof.username === "nina" && prof.account_id === TEAM && prof.credits === 0 && nseat.account_id === TEAM && nseat.role === "manager" && nseat.display_name === "Nina Novak" && nseat.daily_cap_usd === 30 &&
      nseat.added_by === DANIEL && nseat.removed_at === null && !!row.accepted_at && row.accepted_by === NEW_ID, { prof, nseat, row });
  check("F … signed in on the cookie client (the session lands on this answer); ONE Activity line on the team by the person (\"Joined the team\"); the log line: ids only",
    w.calls.filter((c) => c.fn === "signIn").length === 1 && eq(events.map((e) => [e.account_id, e.actor_id, e.action]), [[TEAM, NEW_ID, "POST /api/invites/accept"]]) &&
      (await import("@/lib/activityWords")).APP_WORDS["POST /api/invites/accept"] === "Joined the team" && eq(r.logs, [`invites: ${NEW_ID} joined ${TEAM} (new)`]), { events, logs: r.logs });
  const again = await accept({ token, username: "nina2", password: "secret-pw", repeat: "secret-pw" });
  check("F the link works ONCE: again → 409 \"This invite was already used.\"; the join page says used", again.status === 409 && again.body?.error === I.used && (await IS.joinStateOf(w.client, token)).kind === "used", again.body);
  // the cookie sign-in fails after the login was made → joined, sent to /login
  w = makeWorld({ signIn: "down" });
  await invite({ email: "nina@example.com", display_name: "Nina" });
  r = await accept({ token: tokenOf(w.sent[0]), username: "nina", password: "secret-pw", repeat: "secret-pw" });
  check("F accept (new) whose sign-in does not go through → still joined (the seat, the invite used), 200 next \"/login\"",
    r.status === 200 && eq(r.body, { ok: true, next: "/login" }) && w.db.t.account_members.some((x) => x.member_user_id === NEW_ID && x.account_id === TEAM) && !!w.db.t.account_invites[0].accepted_at, r.body);
  // no auth trigger → the profile inserted
  w = makeWorld({ trigger: false });
  await invite({ email: "nina@example.com", display_name: "Nina" });
  r = await accept({ token: tokenOf(w.sent[0]), username: "nina", password: "secret-pw", repeat: "secret-pw" });
  check("F accept (new) with no profile row from the trigger → the profile INSERTED (id, username, the team, credits 0)",
    r.status === 200 && eq(w.db.t.profiles.find((p) => p.id === NEW_ID), { id: NEW_ID, username: "nina", account_id: TEAM, credits: 0 }), w.db.t.profiles.find((p) => p.id === NEW_ID));
  // a login made meanwhile
  w = makeWorld({ create: { error: { status: 422, code: "email_exists", message: "A user with this email address has already been registered" } } });
  await invite({ email: "nina@example.com", display_name: "Nina" });
  token = tokenOf(w.sent[0]);
  r = await accept({ token, username: "nina", password: "secret-pw", repeat: "secret-pw" });
  check("F accept (new): the address got a login meanwhile → 409 \"That email has a login now. Reload …\"; the invite released, nothing written",
    r.status === 409 && r.body?.error === I.loginNow && w.db.t.account_invites[0].accepted_at === null && !w.db.t.account_members.some((x) => x.member_user_id === NEW_ID), r.body);
  // a step after createUser fails → undone in order
  w = makeWorld({ db: { before: (op) => (op.table === "account_members" && op.op === "upsert" ? { code: "XX000", message: "the database went away" } : null) } });
  await invite({ email: "nina@example.com", display_name: "Nina" });
  token = tokenOf(w.sent[0]);
  r = await accept({ token, username: "nina", password: "secret-pw", repeat: "secret-pw" });
  const undo = writes(w).filter((q) => q.table !== "account_events").map((q) => [q.table, q.op]);
  check("F accept (new): the seat write fails → 500; undone IN ORDER — the profile row, the login (deleteUser), the invite released; nobody signed in",
    r.status === 500 && !w.db.t.profiles.some((p) => p.id === NEW_ID) && w.calls.some((c) => c.fn === "deleteUser" && c.args[0] === NEW_ID) && !w.users.some((u) => u.id === NEW_ID) &&
      w.db.t.account_invites[0].accepted_at === null && !w.calls.some((c) => c.fn === "signIn") &&
      eq(undo.slice(-5), [["account_invites", "update"], ["profiles", "update"], ["account_members", "upsert"], ["profiles", "delete"], ["account_invites", "update"]]) &&
      (await IS.joinStateOf(w.client, token)).kind === "new", { status: r.status, undo });

  // ── an EXISTING login ──
  w = makeWorld();
  await invite({ email: "Eva@Gmail.example", display_name: "Eva", role: "owner" });
  token = tokenOf(w.sent[0]);
  const ex = await IS.joinStateOf(w.client, token);
  check("F the join page (a login with the address): { kind: existing, team, inviter, role owner, the address }", eq(ex, { kind: "existing", team: "Ascensus Lab", inviter: "Daniel", role: "owner", email: "eva@gmail.example" }), ex);
  const vEx = view(ex);
  check("F JoinView existing: \"Join Ascensus Lab\" · \"Daniel invited eva@gmail.example as an owner.\" · Password · \"Sign in and join\" · Forgot password (→ /login?view=forgot); the address only as the hidden login field",
    /data-join="existing"/.test(vEx) && vEx.includes("<h1>Join Ascensus Lab</h1><span>Daniel invited eva@gmail.example as an owner.</span>") && /<span class="l">Password<\/span><input type="password"[^>]*name="password" value=""\/>/.test(vEx) && /<button type="submit" class="hl-auth-btn pri">Sign in and join<\/button>/.test(vEx) &&
      /<a class="hl-auth-lk" href="\/login\?view=forgot" data-join-forgot="true">Forgot password<\/a>/.test(vEx) && /<input type="email" autoComplete="username" readOnly="" hidden="" name="email" value="eva@gmail\.example"\/>/.test(vEx) &&
      !/name="username"|name="repeat"/.test(vEx) && !/<span class="l">Email<\/span>/.test(vEx), vEx.slice(vEx.indexOf("data-join"), vEx.indexOf("data-join") + 1400));
  const n1 = writes(w).length;
  const wrong = await accept({ token, password: "nope" });
  check("F accept (existing): a wrong password → 401 \"Wrong password.\"; nothing written, the invite open, no login made",
    wrong.status === 401 && wrong.body?.error === I.wrongPassword && writes(w).length === n1 && w.db.t.account_invites[0].accepted_at === null && !w.calls.some((c) => c.fn === "createUser"), wrong.body);
  const withName = await accept({ token, username: "eva2", password: "eva-right" });
  check("F accept (existing): a username sent (the page was opened before the login existed) → 409 loginNow", withName.status === 409 && withName.body?.error === I.loginNow);
  events.length = 0;
  r = await accept({ token, password: "eva-right" });
  const eseat = w.db.t.account_members.find((x) => x.account_id === TEAM && x.member_user_id === EVA) ?? {};
  check("F accept (existing) → 200 next \"/trending\": signed in FIRST (the password checked), then the seat — the invite's role owner, name, added_by; her profile acts for the team; the invite accepted by her; no login made",
    r.status === 200 && eq(r.body, { ok: true, next: "/trending" }) && eseat.role === "owner" && eseat.display_name === "Eva" && eseat.added_by === DANIEL && eseat.removed_at === null &&
      w.db.t.profiles.find((p) => p.id === EVA)?.account_id === TEAM && w.db.t.account_invites[0].accepted_by === EVA && w.calls.filter((c) => c.fn === "createUser").length === 0 &&
      eq(events.map((e) => [e.account_id, e.actor_id, e.action]), [[TEAM, EVA, "POST /api/invites/accept"]]) && eq(r.logs, [`invites: ${EVA} joined ${TEAM} (existing)`]), { body: r.body, eseat, logs: r.logs });
  w.as(EVA);
  const evaNow = await AR.requireActiveUser();
  w.as(DANIEL);
  check("F … her next request acts for the team as an owner", evaNow.user?.id === TEAM && evaNow.user?.actorId === EVA && evaNow.user?.role === "owner", evaNow.user);
  // a removed seat comes back; a live seat is left as it is
  w = makeWorld();
  await invite({ email: "gone@gmail.example", display_name: "Gone again", role: "owner" });
  r = await accept({ token: tokenOf(w.sent[0]), password: "gone-pw" });
  const gseat = w.db.t.account_members.find((x) => x.account_id === TEAM && x.member_user_id === GONE) ?? {};
  check("F accept (existing) by a REMOVED person: the same seat back (removed_at null) with the invite's role and name", r.status === 200 && gseat.removed_at === null && gseat.role === "owner" && gseat.display_name === "Gone again" &&
    w.db.t.account_members.filter((x) => x.member_user_id === GONE && x.account_id === TEAM).length === 1, gseat);
  w = makeWorld();
  await invite({ email: "gone@gmail.example", display_name: "Gone again", role: "owner" });
  const live = w.db.t.account_members.find((x) => x.member_user_id === GONE) ?? {};
  live.removed_at = null; // added back meanwhile (Add back)
  r = await accept({ token: tokenOf(w.sent[0]), password: "gone-pw" });
  check("F … by someone ALREADY live again (added back meanwhile): the seat left as it is (manager, $100), the invite used", r.status === 200 && live.role === "manager" && live.daily_cap_usd === 100 && !!w.db.t.account_invites[0].accepted_at, live);
  w = makeWorld({ signIn: "limit" });
  await invite({ email: "eva@gmail.example", display_name: "Eva" });
  const lim = await accept({ token: tokenOf(w.sent[0]), password: "eva-right" });
  w = makeWorld({ signIn: "down" });
  await invite({ email: "eva@gmail.example", display_name: "Eva" });
  const down = await accept({ token: tokenOf(w.sent[0]), password: "eva-right" });
  w = makeWorld({ signIn: "throws" });
  await invite({ email: "eva@gmail.example", display_name: "Eva" });
  const thrown = await accept({ token: tokenOf(w.sent[0]), password: "eva-right" });
  check("F accept (existing): the auth service's rate limit → 429; not reached → 503 (an answer or a throw); the invite still open",
    lim.status === 429 && lim.body?.error === AUTH_ERRORS.tooMany && down.status === 503 && down.body?.error === AUTH_ERRORS.offline && thrown.status === 503 && w.db.t.account_invites[0].accepted_at === null, [lim.body, down.body, thrown.body]);
  // the profile write fails → the seat and the invite put back
  w = makeWorld({ db: { before: (op) => (op.table === "profiles" && op.op === "update" ? { code: "XX000", message: "the database went away" } : null) } });
  await invite({ email: "eva@gmail.example", display_name: "Eva" });
  token = tokenOf(w.sent[0]);
  r = await accept({ token, password: "eva-right" });
  check("F accept (existing): the profile write fails → 500; the seat deleted (none before), the invite released — the link still works",
    r.status === 500 && !w.db.t.account_members.some((x) => x.account_id === TEAM && x.member_user_id === EVA) && w.db.t.account_invites[0].accepted_at === null && (await IS.joinStateOf(w.client, token)).kind === "existing", r.body);
  // the team's own login: its self row is a live seat (POST refuses it); a row that names it anyway is refused at the accept
  w = makeWorld();
  const selfInv = await invite({ email: "team@clients.ascensuslab.com", display_name: "Team" });
  const selfTok = IS.newInviteToken();
  w.db.t.account_invites.push({ id: INV(600), account_id: TEAM, email: "team@clients.ascensuslab.com", display_name: "Team", role: "owner", daily_cap_usd: null, token_hash: sha(selfTok), invited_by: DANIEL,
    created_at: new Date().toISOString(), last_sent_at: new Date().toISOString(), send_count: 1, expires_at: new Date(Date.now() + DAY).toISOString(), accepted_at: null, accepted_by: null, cancelled_at: null, cancelled_by: null });
  r = await accept({ token: selfTok, password: "team-pw" });
  check("F the team's own login: POST → 409 member (its self row is a live seat); a row naming it anyway → the accept 404 invalid, nothing written",
    selfInv.status === 409 && selfInv.body?.code === "member" && r.status === 404 && r.body?.error === I.invalid && !w.db.t.account_invites[0].accepted_at && !w.calls.some((c) => c.fn === "signIn"), [selfInv.body, r.body]);

  // ── the links that do not work ──
  w = makeWorld();
  await invite({ email: "nina@example.com", display_name: "Nina" });
  token = tokenOf(w.sent[0]);
  w.db.t.account_invites[0].expires_at = new Date(Date.now() - 1000).toISOString();
  const exp = await accept({ token, username: "nina", password: "secret-pw", repeat: "secret-pw" });
  const expSt = await IS.joinStateOf(w.client, token);
  check("F an EXPIRED link → 410 \"This invite has expired. Ask the team's owner to send you a new one.\"; the page: expired + the inviter's name; nothing made",
    exp.status === 410 && exp.body?.error === I.expired(null) && eq(expSt, { kind: "expired", inviter: "Daniel" }) && !w.calls.some((c) => c.fn === "createUser"), [exp.body, expSt]);
  const vExp = view(expSt);
  check("F JoinView expired: \"This invite has expired\" · \"Ask Daniel to send you a new one.\" (no form)", vExp.includes("<h1>This invite has expired</h1><span>Ask Daniel to send you a new one.</span>") && !/<form/.test(vExp), vExp.slice(0, 600));
  const never = await accept({ token: "A".repeat(43), password: "x" });
  const shape = await accept({ token: "../../etc", password: "x" });
  check("F a token never made / not a token's shape → 404 \"This invite is no longer valid.\" (the same words); the page: invalid", never.status === 404 && never.body?.error === I.invalid && shape.status === 404 &&
    (await IS.joinStateOf(w.client, "A".repeat(43))).kind === "invalid" && (await IS.joinStateOf(w.client, "short")).kind === "invalid");
  const vInv = view({ kind: "invalid" });
  const vUsed = view({ kind: "used" });
  const vOff = view({ kind: "offline" });
  check("F JoinView invalid · used · offline: the words + Sign in (used: the black button); no form",
    vInv.includes("<h1>This invite is no longer valid.</h1>") && /href="\/login">Sign in</.test(vInv) && vUsed.includes("<h1>This invite was already used.</h1>") && /class="hl-auth-btn pri" href="\/login"/.test(vUsed) &&
      vOff.includes(`<h1>${AUTH_ERRORS.offline}</h1>`) && ![vInv, vUsed, vOff].some((x) => /<form/.test(x)));
  // two tabs at once: the claim is a compare-and-swap
  let first = true;
  w = makeWorld({
    db: {
      before: (op, t) => {
        if (first && op.table === "account_invites" && op.op === "update" && (op.payload as Obj).accepted_at) {
          first = false;
          t.account_invites[0].accepted_at = new Date().toISOString(); // the other tab won
          t.account_invites[0].accepted_by = "someone";
        }
      },
    },
  });
  await invite({ email: "nina@example.com", display_name: "Nina" });
  r = await accept({ token: tokenOf(w.sent[0]), username: "nina", password: "secret-pw", repeat: "secret-pw" });
  check("F two tabs at once: the claim only stamps an OPEN invite — the loser → 409 used, no login made, no seat", r.status === 409 && r.body?.error === I.used && !w.calls.some((c) => c.fn === "createUser") &&
    !w.db.t.account_members.some((x) => x.member_user_id === NEW_ID), r.body);
  const JE = pick<(s: number, e: string) => Obj>(JV, "joinErrorsOf");
  const JC = pick<(k: string, v: Obj) => Obj | null>(JV, "joinCheckOf");
  check("F the page's words under their field: 401 / the password rules → Password; the two differ → Repeat; the username's → Username; else the form",
    eq(JE(401, I.wrongPassword), { password: I.wrongPassword }) && eq(JE(400, I.weakPassword), { password: I.weakPassword }) && eq(JE(400, AUTH_ERRORS.mismatch), { repeat: AUTH_ERRORS.mismatch }) &&
      eq(JE(409, ACCOUNT_COPY.taken), { username: ACCOUNT_COPY.taken }) && eq(JE(409, I.loginNow), { form: I.loginNow }));
  check("F the page's checks before the round trip: new — the username, the password ≥ 6, the two alike; existing — a password only",
    eq(JC("new", { username: "N!", password: "secret1", repeat: "secret1" }), { username: ACCOUNT_COPY.badUsername }) && eq(JC("new", { username: "nina", password: "abc", repeat: "abc" }), { password: AUTH_ERRORS.shortPassword }) &&
      eq(JC("new", { username: "nina", password: "secret1", repeat: "x" }), { repeat: AUTH_ERRORS.mismatch }) && JC("new", { username: "nina", password: "secret1", repeat: "secret1" }) === null &&
      eq(JC("existing", { username: "", password: "", repeat: "" }), { password: AUTH_ERRORS.needPassword }) && JC("existing", { username: "", password: "x", repeat: "" }) === null);
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("G the email has no password");
{
  const w = makeWorld();
  await invite({ email: "nina@example.com", display_name: "Nina", role: "manager" });
  await invite({ email: "olga@example.com", display_name: "Olga", role: "owner" });
  await call(RIR.POST, "/api/account/invites/resend", "POST", { id: w.db.t.account_invites[0].id });
  const sentBefore = w.sent.length;
  await accept({ token: tokenOf(w.sent[2]), username: "nina", password: "s3cret-pw", repeat: "s3cret-pw" });
  const bodies = w.sent.map((m) => `${m.subject}\n${m.html}\n${m.text}`);
  check("G every invitation (two invites + a resend): no password, no \"Login:\", no first-password pattern — the join link and the day it works until",
    w.sent.length === 3 && bodies.every((b) => !/password|Login:|\b[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}\b/i.test(b) && /\/join\/[A-Za-z0-9_-]{43}/.test(b) && /The link works once, until /.test(b)), bodies.map((b) => b.slice(0, 120)));
  check("G the accept sends no email (the password the person chose goes to the auth service only) and no log line holds it",
    w.sent.length === sentBefore && !ALL_LOGS.some((l) => l.includes("s3cret-pw") || l.includes("secret-pw")));
  const MT = await import("@/lib/mailTemplates");
  const j = MT.joinEmail({ brand: { name: BRAND.name, appUrl: APP }, name: "Nina", teamName: "Ascensus Lab", by: "daniel", role: "owner", joinUrl: `${APP}/join/T`, until: "22 Dec" });
  check("G joinEmail: \"Hi Nina, Daniel added you to the team as an owner.\", Join the team → the link, \"The link works once, until 22 Dec.\" — and its source never names a password",
    j.text.includes("Hi Nina, Daniel added you to the team as an owner.") && j.html.includes(`href="${APP}/join/T"`) && j.text.includes("The link works once, until 22 Dec.") &&
      !/password/i.test(src("src/lib/mailTemplates.ts").slice(src("src/lib/mailTemplates.ts").indexOf("export function joinEmail"))));
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("H the table missing");
{
  let w = makeWorld({ db: { missing: ["account_invites"] } });
  const list = await get(RI.GET, "/api/account/invites");
  check("H GET /api/account/invites → 200 { invites: [], notSetUp: true } (the section shows \"Invites are not set up yet.\")", list.status === 200 && eq(list.body, { invites: [], notSetUp: true }), list.body);
  const ws = [
    await invite({ email: "nina@example.com", display_name: "Nina" }), await call(RIR.POST, "/api/account/invites/resend", "POST", { id: INV(1) }),
    await call(RIL.POST, "/api/account/invites/link", "POST", { id: INV(1) }), await call(RI.PATCH, "/api/account/invites", "PATCH", { id: INV(1), role: "owner" }),
    await call(RI.DELETE, "/api/account/invites", "DELETE", { id: INV(1) }),
  ];
  check("H every invite write → 503 { error: \"Invites are not set up yet.\", setup: true }; nothing sent",
    ws.every((x) => x.status === 503 && eq(x.body, { error: "Invites are not set up yet.", setup: true })) && w.sent.length === 0, ws.map((x) => [x.status, x.body]));
  const js = await IS.joinStateOf(w.client, "A".repeat(43));
  const ac = await accept({ token: "A".repeat(43), password: "x" });
  check("H the join page → invalid; the accept → 404 invalid; no login made", js.kind === "invalid" && ac.status === 404 && ac.body?.error === I.invalid && !w.calls.some((c) => c.fn === "createUser"), [js, ac.body]);
  // removed_by missing (the file not applied): Remove / the list / Add back without it
  w = makeWorld({ db: { missingCols: { account_members: ["removed_by"] } } });
  const rem = await call(RM.DELETE, "/api/account/members", "DELETE", { id: MIA });
  const mia = w.db.t.account_members.find((x) => x.member_user_id === MIA) ?? {};
  const res = await call(RS.POST, "/api/account/members/restore", "POST", { id: MIA });
  const stamps = writes(w).filter((q) => q.table === "account_members" && q.op === "update").map((q) => Object.keys(q.payload as Obj).join());
  check("H account_members.removed_by missing: Remove tries removed_at + removed_by, then writes removed_at alone (and moves the profile); the list reads without the column (removedBy null); Add back the same",
    rem.status === 200 && rem.body?.members?.find((m: Any) => m.id === MIA)?.removedBy === null && eq(stamps, ["removed_at,removed_by", "removed_at", "removed_at,removed_by", "removed_at"]) &&
      w.db.t.profiles.find((p) => p.id === MIA)?.account_id === MIA && res.status === 200 && mia.removed_at === null && !("removed_by" in mia && mia.removed_by !== null), { stamps, rem: rem.body?.members, res: res.body, mia });
  const TSV = await import("@/components/settings/team/TeamSection");
  const View = pick<(p: Any) => ReactElement>(TSV, "TeamSectionView");
  const html = renderToStaticMarkup(h(View, { meId: DANIEL, phone: false, members: [], invites: [], notSetUp: null, invitesNotSetUp: true, error: null, query: "", removedOpen: false, busy: null, now: new Date() }));
  check("H the Team section: \"Invites are not set up yet.\" in place of Waiting to join, Invite off", html.includes(">Invites are not set up yet.</p>") && /disabled="" data-team-invite/.test(html));
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("I the wiring");
{
  const CS = await import("@/lib/crossSite");
  check("I POST /api/invites/accept is a PUBLIC /api path (no session yet — the token is the key), not a machine path; its neighbours are not",
    CS.isPublicApiPath("/api/invites/accept") && !CS.isMachineApiPath("/api/invites/accept") && !CS.isPublicApiPath("/api/invites") && !CS.isPublicApiPath("/api/invites/accept/x") && !CS.isPublicApiPath("/api/account/invites"));
  const mw = src("src/middleware.ts");
  check("I the middleware lets /join/<token> through without a session (isPublic); the hub's auto-link skips it", /pathname\.startsWith\("\/join\/"\) \|\|/.test(mw) && /"\/join\/"/.test(src("src/lib/trending/hubAuto.ts")));
  const W = (await import("@/lib/activityWords")).APP_WORDS;
  const words: [string, string][] = [
    ["PATCH /api/account/members", "Changed a member's cap"],
    ["DELETE /api/account/members", "Removed a member"],
    ["PATCH /api/account/members/role", "Changed a member's role"],
    ["POST /api/account/members/restore", "Added a member back"],
    ["POST /api/account/members/reset", "Sent a member a password reset"],
    ["POST /api/account/invites", "Invited someone to the team"],
    ["PATCH /api/account/invites", "Changed an invite"],
    ["DELETE /api/account/invites", "Cancelled an invite"],
    ["POST /api/account/invites/resend", "Resent an invite"],
    ["POST /api/account/invites/link", "Made a new invite link"],
    ["POST /api/invites/accept", "Joined the team"],
  ];
  const off = words.filter(([a, wd]) => W[a] !== wd).map(([a]) => [a, W[a]]);
  check("I Activity: every invite, role change, cap change, removal, Add back, reset and join has its words", off.length === 0, off);
  const routeFiles = ["src/app/api/account/invites/route.ts", "src/app/api/account/invites/resend/route.ts", "src/app/api/account/invites/link/route.ts", "src/app/api/invites/accept/route.ts",
    "src/app/api/account/members/route.ts", "src/app/api/account/members/role/route.ts", "src/app/api/account/members/restore/route.ts", "src/app/api/account/members/reset/route.ts", "src/lib/inviteStore.ts"];
  const leaky = routeFiles.flatMap((f) => [...src(f).matchAll(/console\.(?:log|info|warn|error)\(([\s\S]*?)\);\n/g)].map((m) => [f, [...m[1].matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]).join(" ")]).filter(([, x]) => /token|hash|password|email|\bto\b|username|url/i.test(x)));
  check("I no log line in the invite and members routes or inviteStore interpolates the token, its hash, a password, an address, a username or a link", leaky.length === 0, leaky);
  check("I every log line this run printed: no token, no address of an invited person, no password",
    ALL_LOGS.length > 10 && !ALL_LOGS.some((l) => /[A-Za-z0-9_-]{43}/.test(l.replace(/[0-9a-f-]{36}/g, "")) || /nina|olga|eva@|mia@|zed@|race@|max@/i.test(l) || /secret-pw|eva-right|password123/.test(l)), ALL_LOGS.filter((l) => /@/.test(l)).slice(0, 5));
  const sql = src(IV.INVITES_MIGRATION_FILE);
  const body = sql.replace(/^--.*$/gm, "");
  // APPLY REPIN (2026-12-16): applied on Bartolic's "Apply it" — the header carries the APPLIED line now
  check("I the migration: the review header; the APPLIED line (2026-12-16, on Bartolic's word, after the backup); ONE transaction; idempotent (if not exists)",
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN") && /^-- APPLIED 2026-12-16 03:42Z on the Pro project ufjvirqpzggpmxshkssd, on Bartolic's "Apply it"/m.test(sql) && !/^-- NOT APPLIED/m.test(sql) && (body.match(/^begin;$/gm) ?? []).length === 1 && (body.match(/^commit;$/gm) ?? []).length === 1 &&
      /create table if not exists public\.account_invites/.test(body) && /create unique index if not exists account_invites_open_key/.test(body) && /add column if not exists removed_by uuid/.test(body) && !/drop /i.test(body));
  check("I the migration: the token's HASH only (64 hex, unique), one open invite per (team, email) — a partial unique index; RLS on, NO policy, anon / authenticated revoked; never both accepted and cancelled",
    /token_hash     text not null unique check \(token_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/.test(body) && !/\btoken\s+text/.test(body) &&
      /on public\.account_invites \(account_id, email\)\n  where accepted_at is null and cancelled_at is null;/.test(body) && /alter table public\.account_invites enable row level security;/.test(body) &&
      !/create policy/i.test(body) && /revoke all on public\.account_invites from anon, authenticated;/.test(body) && /check \(accepted_at is null or cancelled_at is null\)/.test(body) &&
      /check \(email = lower\(btrim\(email\)\)/.test(body));
  check("I package.json: npm run invites:golden", /"invites:golden": "tsx scripts\/invites-golden\.mts"/.test(src("package.json")));
}

AR.setSessionDeps(null);
LL.setLoginDeps(null);
ML.setMailDeps(null);
EV.setEventDeps(null);
if (appUrlWas === undefined) delete process.env.APP_URL;
else process.env.APP_URL = appUrlWas;

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  - ${f}`);
  process.exit(1);
}
