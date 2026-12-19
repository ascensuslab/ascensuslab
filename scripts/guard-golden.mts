// Golden: the atomic money guard (Hairline E3, 2026-10-12 — supabase/phase-aw-spend-guard.sql, src/lib/mcp/guard.ts).
// Offline (no network, no database): the database function is stood in by a fake `rpc` that does what claim_spend does —
// SERIALISED (a promise chain = the advisory lock), counting the open claims — so the guard's side is checked against the
// same contract the SQL keeps. The SQL itself is exercised against the real database in the slice's live check (two
// parallel claims on a $0-cap token); here its price constants are pinned against src/lib/pricing.ts.
//   A  the SQL's constants = pricing.ts (USD_PER_GPU_SECOND, the swap points and clamp, the claim TTL)
//   B  two concurrent claims, one wins: the slot (max_in_flight 1) and the cap ($0.10, two × $0.06) — the loser's words
//      are the best-effort check's sentences, word for word
//   C  the claim on the stamp (params.via.claim), releaseClaims / releasing close every claim (also on a refusal)
//   D  claimRefusal / readClaimAnswer / isSlotRefusal; the fallback (no rpc · PGRST202 → the best-effort path; another
//      error → refused, nothing sent)
//   E  claimForWorkflowStep + withClaim (the engine's paid starts)
//   F  AO3 (2026-12-18): a token counts ITS OWN jobs in flight (countInFlight's token filter; the SQL's
//      guard_in_flight_token, claim_spend's one changed line) — the account's other jobs never block it
//   G  AO4 (2026-12-18): run spends only with the confirm code of a dry run of the SAME request (confirm.ts) — no code,
//      another request, another token or an old code is refused before anything is written; get_run's stall line;
//      AO4c the original (named, the engine's own, or "none") is part of the yes — none named = no code, refused
//   H  AO5 (2026-12-19): the Content Tracker send (appTracker.ts) asks the same way — its dry run's code stands for the
//      files, her, her model, the Native Export settings and replace; a run's code never sends and the reverse; the
//      files a saved output stands for (a Qwen 2.1 row: its graded picture only); Native Export on by default over her
//      saved settings; what a send does with each file from its Content Tracker state
//   npm run guard:golden
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const guard = await import("@/lib/mcp/guard");
const pricing = await import("@/lib/pricing");
const { McpRefusal } = await import("@/lib/mcp/types");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fails.push(name);
    console.log(`FAIL  ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
  }
}
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const UID = "11111111-1111-4111-8111-111111111111";
const TOK = "22222222-2222-4222-8222-222222222222";

// ── A. the SQL's constants = pricing.ts ──────────────────────────────────────────────────────────────────────────────
{
  const sql = readFileSync(join(ROOT, "supabase/phase-aw-spend-guard.sql"), "utf8");
  const perGpu = pricing.gpuUsd(1);
  check("A the SQL's GPU rate = pricing.ts gpuUsd(1) (0.00044 /s), used for both swap and the fallback branch",
    (sql.match(/\* 0\.00044/g) ?? []).length === 2 && Math.abs(perGpu - 0.00044) < 1e-12, perGpu);
  const p = pricing.SWAP_USD_PER_IMAGE;
  check("A the SQL's swap points = SWAP_USD_PER_IMAGE (40 → 0.043, 60 → 0.054, 80 → 0.064)",
    p[40] === 0.043 && p[60] === 0.054 && p[80] === 0.064 && sql.includes("0.043 + (least(80, greatest(20, p_steps)) - 40) * (0.054 - 0.043) / 20") &&
      sql.includes("0.054 + (least(80, greatest(20, p_steps)) - 60) * (0.064 - 0.054) / 20"));
  check("A the SQL's clamp = SWAP_EST_STEPS (20–80)", pricing.SWAP_EST_STEPS.min === 20 && pricing.SWAP_EST_STEPS.max === 80 && sql.includes("least(80, greatest(20, p_steps))"));
  // the same arithmetic in both: estSwapUsd at a few points vs the SQL's formula written out
  const sqlSwap = (steps: number, batch: number) => {
    if (batch <= 0) return 0;
    const s = Math.min(80, Math.max(20, steps));
    const per = s <= 60 ? 0.043 + ((s - 40) * (0.054 - 0.043)) / 20 : 0.054 + ((s - 60) * (0.064 - 0.054)) / 20;
    return Math.max(0, per) * batch;
  };
  const pts: [number, number][] = [[20, 1], [40, 1], [50, 2], [60, 1], [70, 3], [80, 1], [100, 1], [80, 0]];
  check("A estSwapUsd = the SQL's guard_est_swap_usd at 20 / 40 / 50×2 / 60 / 70×3 / 80 / 100 (clamped) / batch 0",
    pts.every(([s, b]) => Math.abs(pricing.estSwapUsd(s, b) - sqlSwap(s, b)) < 1e-12), pts.map(([s, b]) => [pricing.estSwapUsd(s, b), sqlSwap(s, b)]));
  check("A the claim's TTL: the SQL's 6 minutes = CLAIM_TTL_MS, longer than the MCP request (300 s)",
    sql.includes("ts + interval '6 minutes'") && guard.CLAIM_TTL_MS === 6 * 60_000 && guard.CLAIM_TTL_MS > 300_000);
  check("A the functions are the service role's only (anon / authenticated revoked)",
    /revoke all on function public\.claim_spend\(uuid, uuid, numeric, int\) from public, anon, authenticated/.test(sql) &&
      /grant execute on function public\.claim_spend\(uuid, uuid, numeric, int\) to service_role/.test(sql) &&
      /revoke all on function public\.release_spend\(uuid, uuid\) from public, anon, authenticated/.test(sql));
}

// ── the fake database: claim_spend's contract, serialised ────────────────────────────────────────────────────────────
type Claim = { id: string; usd: number; jobs: number; released: boolean; covered: boolean };
function fakeDb(o: { cap: number | null; max: number | null; paused?: boolean; spent?: number; flying?: number; delayMs?: number }) {
  const claims: Claim[] = [];
  const calls: { fn: string; args: Any }[] = [];
  let lock: Promise<unknown> = Promise.resolve();
  let n = 0;
  const open = () => claims.filter((c) => !c.released && !c.covered);
  const db: Any = {
    claims,
    calls,
    rpc(fn: string, args: Any) {
      calls.push({ fn, args });
      if (fn === "release_spend") {
        const c = claims.find((x) => x.id === args.p_claim);
        const released = !!c && !c.released;
        if (c) c.released = true;
        return Promise.resolve({ data: { released }, error: null });
      }
      // claim_spend: one at a time (the advisory lock), the read AFTER the wait
      const run = lock.then(async () => {
        await new Promise((r) => setTimeout(r, o.delayMs ?? 5));
        const spent = Math.round(((o.spent ?? 0) + open().reduce((t, c) => t + c.usd, 0)) * 1e6) / 1e6;
        const flying = (o.flying ?? 0) + open().reduce((t, c) => t + c.jobs, 0);
        const facts = { cap_usd: o.cap, spent_usd: spent, cap_left_usd: o.cap === null ? null : Math.max(0, o.cap - spent), in_flight: flying, max_in_flight: o.max };
        const delta = Math.max(0, args.p_in_flight_delta ?? 0);
        if (o.paused) return { ...facts, ok: false, reason: "paused" };
        if (delta > 0 && o.max !== null && flying + delta > o.max) return { ...facts, ok: false, reason: "in_flight" };
        if (o.cap !== null && spent + args.p_usd > o.cap + 1e-9) return { ...facts, ok: false, reason: "cap" };
        const id = `c1a1c1a1-0000-4000-8000-${String(++n).padStart(12, "0")}`;
        claims.push({ id, usd: args.p_usd, jobs: delta, released: false, covered: false });
        // PostgREST answers a long numeric as a string — readClaimAnswer reads both
        return { ok: true, reason: null, claim_id: id, cap_usd: o.cap, spent_usd: String(spent + args.p_usd), cap_left_usd: o.cap === null ? null : o.cap - spent - args.p_usd, in_flight: flying + delta, max_in_flight: o.max };
      });
      lock = run.catch(() => {});
      return run.then((data) => ({ data, error: null }));
    },
    // the early slot read (countInFlight) and the fallback's spend read: an empty account
    from() {
      const q: Any = {
        select: () => q, eq: () => q, in: () => q, gte: () => q, is: () => q, gt: () => q, not: () => q, order: () => q, range: () => q,
        then: (ok: Any) => Promise.resolve({ data: [], count: 0, error: null }).then(ok),
      };
      return q;
    },
  };
  return db;
}
const tokenOf = (o: { cap: number | null; max: number | null; paused?: boolean }) => ({
  userId: UID, tokenId: TOK, tokenName: "golden", capUsd: o.cap, maxInFlight: o.max, paused: !!o.paused,
});
const settle = async (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof McpRefusal ? `REFUSED ${e.message}` : `ERROR ${e}`));

// ── B. two concurrent claims, one wins ───────────────────────────────────────────────────────────────────────────────
{
  const db = fakeDb({ cap: 0, max: 1 }); // a $0-cap token (the live check's shape), one job at a time, $0 calls
  const g1 = guard.createGuard(db, tokenOf({ cap: 0, max: 1 }));
  const g2 = guard.createGuard(db, tokenOf({ cap: 0, max: 1 }));
  const go = (g: Any) => settle((async () => { await g.assertSlot(); await g.assertCanSpend(0, "video"); })());
  const [a, b] = await Promise.all([go(g1), go(g2)]);
  const words = [a, b].find((x) => x !== "ok");
  check("B two parallel claims for the one slot ($0-cap token, max_in_flight 1): exactly one wins", [a, b].filter((x) => x === "ok").length === 1, [a, b]);
  check("B the loser gets slotRefusal's sentence word for word (nothing sent)",
    words === `REFUSED ${guard.slotRefusal({ maxInFlight: 1, inFlight: 1, paused: false })}`, words);
  check("B one claim recorded, holding the one job", db.claims.length === 1 && db.claims[0].jobs === 1, db.claims);
}
{
  const db = fakeDb({ cap: 0.1, max: null });
  const gs = [0, 1].map(() => guard.createGuard(db, tokenOf({ cap: 0.1, max: null })));
  const [a, b] = await Promise.all(gs.map((g) => settle(g.assertCanSpend(0.06, "video"))));
  const words = [a, b].find((x) => x !== "ok");
  check("B two parallel $0.06 calls under a $0.10 cap: exactly one wins (the old read-then-act let both through)", [a, b].filter((x) => x === "ok").length === 1, [a, b]);
  check("B the loser gets spendRefusal's sentence with the winner's claim counted ($0.06 committed)",
    words === `REFUSED ${guard.spendRefusal({ capUsd: 0.1, spentTodayUsd: 0.06, paused: false }, 0.06, "video")}`, words);
}
{
  // ten racing for three slots
  const db = fakeDb({ cap: null, max: 3, delayMs: 1 });
  const res = await Promise.all(Array.from({ length: 10 }, () => {
    const g = guard.createGuard(db, tokenOf({ cap: null, max: 3 }));
    return settle((async () => { await g.assertSlot(); await g.assertCanSpend(0.01, "image"); })());
  }));
  check("B ten parallel calls for three slots → exactly three win", res.filter((x) => x === "ok").length === 3 && db.claims.length === 3, res.filter((x) => x === "ok").length);
}

// ── C. the claim on the stamp; release ──────────────────────────────────────────────────────────────────────────────
{
  const db = fakeDb({ cap: 1, max: 2 });
  const g = guard.createGuard(db, tokenOf({ cap: 1, max: 2 }));
  check("C before any claim the stamp has no claim", !("claim" in g.stamp().via));
  await g.assertSlot();
  await g.assertCanSpend(0.2, "video");
  const id = db.claims[0].id;
  const st = g.stamp();
  check("C after the claim: stamp().via.claim = the claim id (the row the tool writes next covers it)", st.via.claim === id && st.via.token === TOK, st);
  check("C the slot asked by assertSlot rides on the claim (delta 1); a call without assertSlot claims none",
    db.calls[0].args.p_in_flight_delta === 1 && db.calls[0].args.p_usd === 0.2, db.calls[0]);
  await g.assertCanSpend(0.01, "prompt");
  check("C the next claim (no assertSlot) takes no slot", db.calls.at(-1).args.p_in_flight_delta === 0 && guard.openClaims(g).length === 2);
  await guard.releaseClaims(g);
  check("C releaseClaims closes every open claim of this guard (release_spend each), none left", db.claims.every((c: Claim) => c.released) && guard.openClaims(g).length === 0 &&
    db.calls.filter((c: Any) => c.fn === "release_spend").length === 2);
  // the releasing wrapper: closed when the call ends, a refusal included
  const db2 = fakeDb({ cap: 1, max: 2 });
  const g2 = guard.createGuard(db2, tokenOf({ cap: 1, max: 2 }));
  const answerFn = async (_tool: string, work: () => Promise<Any>) => { try { return { ok: await work() }; } catch (e) { return { refused: String((e as Error).message) }; } };
  const paid = guard.releasing(g2, answerFn);
  const r = await paid("generate_video", async () => {
    await g2.assertSlot();
    await g2.assertCanSpend(0.3, "video");
    throw new McpRefusal("Not sent: the analysis failed");
  });
  check("C releasing: a tool that stopped after its claim frees the slot at once (released when the call ends, a refusal included)",
    (r as Any).refused === "Not sent: the analysis failed" && db2.claims.length === 1 && db2.claims[0].released, { r, claims: db2.claims });
}

// ── D. the words, the reads, the fallback ───────────────────────────────────────────────────────────────────────────
{
  const base = { cap_usd: 2, spent_usd: 1.9, cap_left_usd: 0.1, in_flight: 2, max_in_flight: 2 };
  check("D claimRefusal: paused → the switched-off words", guard.claimRefusal({ ...base, ok: false, reason: "paused" }, 0.3, "video")?.startsWith("The agent is switched off") === true);
  check("D claimRefusal: in_flight → slotRefusal's words", guard.claimRefusal({ ...base, ok: false, reason: "in_flight" }, 0.3, "video") === guard.slotRefusal({ maxInFlight: 2, inFlight: 2, paused: false }));
  check("D claimRefusal: cap → spendRefusal's words", guard.claimRefusal({ ...base, ok: false, reason: "cap" }, 0.3, "video") === guard.spendRefusal({ capUsd: 2, spentTodayUsd: 1.9, paused: false }, 0.3, "video"));
  check("D claimRefusal: no_token → revoked words; ok → null", /no longer valid/.test(guard.claimRefusal({ ...base, ok: false, reason: "no_token" }, 0, "x") ?? "") &&
    guard.claimRefusal({ ...base, ok: true, reason: null }, 0, "x") === null);
  const a = guard.readClaimAnswer({ ok: true, reason: null, claim_id: "x", cap_usd: "0.100000", spent_usd: "0.060000", cap_left_usd: null, in_flight: 1, max_in_flight: null });
  check("D readClaimAnswer: numeric strings → numbers, nulls kept", a.ok && a.cap_usd === 0.1 && a.spent_usd === 0.06 && a.cap_left_usd === null && a.max_in_flight === null && a.claim_id === "x", a);
  check("D isSlotRefusal: the slot sentences yes, the cap / switch no",
    guard.isSlotRefusal(guard.slotRefusal({ maxInFlight: 2, inFlight: 2, paused: false })!) && guard.isSlotRefusal(guard.slotRefusal({ maxInFlight: 0, inFlight: 0, paused: false })!) &&
      !guard.isSlotRefusal(guard.spendRefusal({ capUsd: 1, spentTodayUsd: 1, paused: false }, 0.1, "x")!) && !guard.isSlotRefusal("The agent is switched off (Settings › Claude connector › Safety) — …"));

  const warn = console.warn;
  const warned: string[] = [];
  console.warn = (m: string) => warned.push(String(m));
  try {
    // no rpc (a golden's fake): the best-effort path, the old words
    const noRpc: Any = fakeDb({ cap: 0.1, max: null });
    delete noRpc.rpc;
    const g = guard.createGuard(noRpc, tokenOf({ cap: 0.1, max: null }));
    const r1 = await settle(g.assertCanSpend(0.06, "video"));
    const r2 = await settle(g.assertCanSpend(0.2, "video"));
    check("D no rpc → the best-effort check (the old read-then-act): $0.06 passes, $0.20 refused with the old words", r1 === "ok" &&
      r2 === `REFUSED ${guard.spendRefusal({ capUsd: 0.1, spentTodayUsd: 0, paused: false }, 0.2, "video")}`, [r1, r2]);
    check("D the fallback is logged once per process, naming the migration", warned.length === 1 && /phase-aw-spend-guard\.sql/.test(warned[0]), warned);
    // the function missing (PGRST202) → the same fallback; another error → refused, nothing sent
    const missing: Any = fakeDb({ cap: null, max: null });
    missing.rpc = async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function public.claim_spend" } });
    check("D the function missing (PGRST202) → the best-effort path, no refusal", (await settle(guard.createGuard(missing, tokenOf({ cap: null, max: null })).assertCanSpend(1, "video"))) === "ok");
    const down: Any = fakeDb({ cap: null, max: null });
    down.rpc = async () => ({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } });
    const r3 = await settle(guard.createGuard(down, tokenOf({ cap: null, max: null })).assertCanSpend(1, "video"));
    check("D another database error → refused, nothing sent (fails closed)", r3 === "REFUSED The budget could not be checked (canceling statement due to statement timeout), so nothing was sent.", r3);
  } finally {
    console.warn = warn;
  }
  // paused / a bad estimate: decided before any call
  const db = fakeDb({ cap: null, max: null });
  const gp = guard.createGuard(db, tokenOf({ cap: null, max: null, paused: true }));
  const rp = await settle(gp.assertCanSpend(0.1, "video"));
  const gb = guard.createGuard(db, tokenOf({ cap: null, max: null }));
  const rb = await settle(gb.assertCanSpend(Number.NaN, "video"));
  check("D paused / an unpriceable estimate → refused before any database call", /switched off/.test(rp) && rb === "REFUSED Could not price this video, so nothing was sent." && db.calls.length === 0, [rp, rb]);
}

// ── E. the engine's paid starts ─────────────────────────────────────────────────────────────────────────────────────
{
  const WF = { runId: "r", stepId: "s", key: "edit", attempt: 1 };
  const VIA = { token: TOK, tokenName: "golden", at: "2026-10-12T00:00:00.000Z" };
  const none = await guard.claimForWorkflowStep(fakeDb({ cap: null, max: 0 }), UID, { workflow: WF }, 0.1, "model run");
  check("E a run no token made (no via) → no claim, the start goes on", none.ok && none.claimId === null);
  const noWf = await guard.claimForWorkflowStep(fakeDb({ cap: null, max: 0 }), UID, { via: VIA }, 0.1, "model run");
  check("E the MCP's own run_model (via, no workflow stamp — its tool already claimed) → no second claim", noWf.ok && noWf.claimId === null);
  const full = await guard.claimForWorkflowStep(fakeDb({ cap: null, max: 1, flying: 1 }), UID, { via: VIA, workflow: WF }, 0.1, "model run");
  check("E a workflow step, the slot full → defer with slotRefusal's words", !full.ok && full.defer === true && full.error === guard.slotRefusal({ maxInFlight: 1, inFlight: 1, paused: false }), full);
  const cap = await guard.claimForWorkflowStep(fakeDb({ cap: 0.05, max: null }), UID, { via: VIA, workflow: WF }, 0.1, "model run");
  check("E a workflow step over the cap → fail (no defer) with the cap words", !cap.ok && cap.defer === false && /^Today's cap for this token is \$0\.05/.test(cap.error), cap);
  const db = fakeDb({ cap: 1, max: 3 });
  const ok = await guard.claimForWorkflowStep(db, UID, { via: VIA, workflow: WF }, 0.1, "model run");
  check("E a workflow step with room → a claim of one job + the estimate", ok.ok && typeof ok.claimId === "string" && db.calls[0].args.p_in_flight_delta === 1 && db.calls[0].args.p_usd === 0.1, ok);
  const revoked: Any = fakeDb({ cap: null, max: null });
  revoked.rpc = async () => ({ data: { ok: false, reason: "no_token", cap_usd: null, spent_usd: 0, cap_left_usd: null, in_flight: 0, max_in_flight: null }, error: null });
  const rv = await guard.claimForWorkflowStep(revoked, UID, { via: VIA, workflow: WF }, 0.1, "model run");
  check("E a token revoked since the run began (a rotate) → no claim, the run goes on (the switch is `paused`)", rv.ok && rv.claimId === null);
  const broken: Any = fakeDb({ cap: null, max: null });
  broken.rpc = async () => ({ data: null, error: { code: "08006", message: "connection failure" } });
  const br = await guard.claimForWorkflowStep(broken, UID, { via: VIA, workflow: WF }, 0.1, "model run");
  check("E the budget unreadable → defer (the step tries again; nothing sent)", !br.ok && br.defer === true && /could not be checked/.test(br.error), br);
  const wc = guard.withClaim({ via: VIA, workflow: WF, note: "n" }, "c1");
  check("E withClaim: the claim on via, everything else kept; no claim / no via → unchanged",
    (wc as Any).via.claim === "c1" && (wc as Any).via.token === TOK && (wc as Any).note === "n" &&
      guard.withClaim({ workflow: WF }, "c1")?.via === undefined && (guard.withClaim({ via: VIA }, null) as Any).via.claim === undefined);
}

// ── F. a token counts its own jobs in flight (AO3) ──────────────────────────────────────────────────────────────────
{
  const seen: string[][] = [];
  const counting = (rows: number, slides: unknown[]): Any => ({
    from() {
      const filters: string[] = [];
      seen.push(filters);
      const q: Any = {
        select: () => q, in: () => q, gte: () => q, range: () => q,
        eq: (col: string, v: unknown) => { filters.push(`${col}=${v}`); return q; },
        then: (ok: Any) => Promise.resolve({ data: slides, count: rows, error: null }).then(ok),
      };
      return q;
    },
  });
  const n = await guard.countInFlight(counting(3, [{ cid: "a" }, { cid: "a" }]), UID, new Date(), TOK);
  const byToken = seen.length === 2 && seen.every((f) => f.includes(`params->via->>token=${TOK}`) && f.includes(`user_id=${UID}`));
  check("F countInFlight with a token: both reads keep to the token's own rows (params.via.token), the carousel dedupe kept", byToken && n === 2, { n, seen });
  seen.length = 0;
  await guard.countInFlight(counting(1, []), UID, new Date());
  check("F countInFlight without a token: the account's count (the Connectors panel's whole-account line)", seen.length === 2 && seen.every((f) => !f.some((x) => x.startsWith("params->via->>token"))), seen);
  const ao3 = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "supabase", "phase-ao3-token-in-flight.sql"), "utf8");
  check("F the SQL: guard_in_flight_token counts the token's generations (via.token) and its own open claims",
    /create or replace function public\.guard_in_flight_token\(p_user uuid, p_token uuid, p_now timestamptz\)/.test(ao3) &&
      /g\.params -> 'via' ->> 'token' = p_token::text/.test(ao3) && /c\.token_id = p_token/.test(ao3));
  check("F the SQL: claim_spend counts with guard_in_flight_token, never the account's guard_in_flight",
    /flying := public\.guard_in_flight_token\(p_user, p_token, ts\);/.test(ao3) && !/flying := public\.guard_in_flight\(/.test(ao3));
  check("F the SQL: for Daniel to review and run, the function the service role's only",
    /FOR DANIEL TO REVIEW AND RUN/.test(ao3) && /revoke all on function public\.guard_in_flight_token\(uuid, uuid, timestamptz\) from public, anon, authenticated/.test(ao3));
}

// ── G. the person's yes: the dry run's confirm code (AO4) ─────────────────────────────────────────────────────────────
{
  const C = await import("@/lib/mcp/confirm");
  const scope = { tokenId: TOK, userId: UID };
  const req = { engine: "alibaba/happywan/reference-to-video", inputs: { prompt: "p", duration: 14, resolution: "480p", reference_images: ["https://a/1.jpg", "https://a/2.jpg"] }, characterId: "c1", tries: 1 };
  const t0 = Date.parse("2026-12-18T07:00:00Z");
  const code = C.confirmCodeOf(scope, req, t0);
  check("G a dry run's code confirms the same request (keys in any order) within the hour", C.checkConfirm(scope, { tries: 1, characterId: "c1", inputs: { resolution: "480p", reference_images: ["https://a/1.jpg", "https://a/2.jpg"], duration: 14, prompt: "p" }, engine: req.engine }, code, t0 + 59 * 60_000).ok === true);
  const why = (r: { ok: boolean; why?: string }) => (r.ok ? "ok" : r.why);
  check("G no code → missing; an empty code → missing", [why(C.checkConfirm(scope, req, undefined, t0)), why(C.checkConfirm(scope, req, "  ", t0))].join() === "missing,missing");
  check("G a changed request → changed: the prompt, a setting, the files' order, her, the tries, the engine", [
    { ...req, inputs: { ...req.inputs, prompt: "q" } },
    { ...req, inputs: { ...req.inputs, resolution: "720p" } },
    { ...req, inputs: { ...req.inputs, reference_images: ["https://a/2.jpg", "https://a/1.jpg"] } },
    { ...req, characterId: "c2" },
    { ...req, tries: 2 },
    { ...req, engine: "bytedance/seedance-v2.5/reference-to-video" },
  ].every((r) => why(C.checkConfirm(scope, r, code, t0)) === "changed"));
  check("G another token's or account's code → changed; a made-up code → changed", [why(C.checkConfirm({ ...scope, tokenId: UID }, req, code, t0)), why(C.checkConfirm({ ...scope, userId: TOK }, req, code, t0)), why(C.checkConfirm(scope, req, "mj1x2k.000000000000000000000000", t0)), why(C.checkConfirm(scope, req, "yes", t0))].join() === "changed,changed,changed,changed");
  check(`G a code older than ${C.CONFIRM_TTL_MIN} min → expired`, why(C.checkConfirm(scope, req, code, t0 + (C.CONFIRM_TTL_MIN * 60 + 5) * 1000)) === "expired");
  const words = ["missing", "changed", "expired"].map((w) => C.confirmRefusal(w as "missing"));
  check("G the refusals tell the agent to dry run, show the person, wait for the yes; nothing was run", words.every((w) => /dry_run: true/.test(w) && /wait for their yes/.test(w) && /confirm = the dry run's code/.test(w) && w.endsWith("Nothing was run.")));
  const run = readFileSync(join(ROOT, "src", "lib", "mcp", "appRun.ts"), "utf8");
  check("G run checks the code before it starts anything (the check sits before the first start call)", run.indexOf("checkConfirm(scope, asked, a.confirm)") > 0 && run.indexOf("checkConfirm(scope, asked, a.confirm)") < run.indexOf("p.start({ ...p.body, id: randomUUID() }"));
  check("G AO4c: the original is part of the yes — another original (or none for one) → changed", why(C.checkConfirm(scope, { ...req, source: "https://a/reel.mp4" }, C.confirmCodeOf(scope, { ...req, source: "https://a/other.mp4" }, t0), t0)) === "changed" && why(C.checkConfirm(scope, { ...req, source: "none" }, C.confirmCodeOf(scope, { ...req, source: "https://a/reel.mp4" }, t0), t0)) === "changed");
  const { stalledOf, STALL_S, originalOfPrepared, NO_ORIGINAL } = await import("@/lib/mcp/appRun");
  check("G AO4c: the original = the source named, else the engine's own (Qwen 2.1's place, the cut-out's picture), else none", [
    originalOfPrepared({ engine: "m", told: { source: "https://s/reel.mp4" }, body: { inputs: { reference_videos: ["https://s/depth.mp4"] } } }),
    originalOfPrepared({ engine: "custom:qwen21", told: {}, body: { inputs: { place: "https://s/photo.jpg" } } }),
    originalOfPrepared({ engine: "tool:cutout", told: {}, body: { inputs: { image: "https://s/pic.png" } } }),
    originalOfPrepared({ engine: "alibaba/happywan/reference-to-video", told: {}, body: { inputs: { reference_videos: ["https://s/depth.mp4"] } } }),
  ].join() === "https://s/reel.mp4,https://s/photo.jpg,https://s/pic.png,");
  check("G AO4c: no original → the run is refused and the dry run gives no code (the words name source and \"none\")", /source = what this remakes/.test(NO_ORIGINAL) && /source: "none"/.test(NO_ORIGINAL) &&
    run.indexOf("if (!original && !p.told?.none) throw new McpRefusal(") > 0 && run.indexOf("if (!original && !p.told?.none) throw new McpRefusal(") < run.indexOf("checkConfirm(scope, asked, a.confirm)") &&
    /missing\.length \|\| \(!original && !p\.told\?\.none\) \? \{\} : \{ confirm: confirmCodeOf/.test(run));
  const at = "2026-12-18T06:49:35.073Z";
  const n = Date.parse(at);
  check("G get_run: queued and never started past the stall line → stalled; before it, running or started → not", !!stalledOf({ status: "queued", createdAt: at, startedAt: null }, n + (STALL_S + 1) * 1000) &&
    stalledOf({ status: "queued", createdAt: at, startedAt: null }, n + 30_000) === null &&
    stalledOf({ status: "running", createdAt: at, startedAt: at }, n + 600_000) === null &&
    stalledOf({ status: "queued", createdAt: at, startedAt: at }, n + 600_000) === null);
}

// ── H. the Content Tracker send: the person's yes, the files, Native Export (AO5) ──────────────────────────────────────
{
  const C = await import("@/lib/mcp/confirm");
  const T = await import("@/lib/mcp/appTracker");
  const scope = { tokenId: TOK, userId: UID };
  const t0 = Date.parse("2026-12-19T15:00:00Z");
  const why = (r: { ok: boolean; why?: string }) => (r.ok ? "ok" : r.why);
  const ne = { country: "us", city: null, device: "iphone17pro", platform: "original", advanced: false, selfOverlay: true, removeAudio: false, enabled: true };
  const send = { action: "content-tracker" as const, items: ["a:0", "b:0"], characterId: null, nativeExport: ne, replace: false, ctModel: null };
  const code = C.confirmCodeOf(scope, send, t0);
  check("H a send's code confirms the same send within the hour", why(C.checkConfirm(scope, { ...send, nativeExport: { ...ne } }, code, t0 + 30 * 60_000)) === "ok");
  check("H a changed send → changed: a file more / fewer / in another order, her, Native Export off or another phone, replace, her model", [
    { ...send, items: ["a:0", "b:0", "c:0"] },
    { ...send, items: ["a:0"] },
    { ...send, items: ["b:0", "a:0"] },
    { ...send, characterId: "c1" },
    { ...send, nativeExport: { ...ne, enabled: false } },
    { ...send, nativeExport: { ...ne, device: "iphone17promax" } },
    { ...send, replace: true },
    { ...send, ctModel: "Elena" },
  ].every((r) => why(C.checkConfirm(scope, r, code, t0)) === "changed"));
  const runReq = { engine: "content-tracker", inputs: send.items, characterId: null, tries: 1 };
  check("H a run's code never sends, a send's code never runs", why(C.checkConfirm(scope, send, C.confirmCodeOf(scope, runReq, t0), t0)) === "changed" && why(C.checkConfirm(scope, runReq, code, t0)) === "changed");
  const words = (["missing", "changed", "expired"] as const).map((w) => T.CT_TOOL_WORDS.confirm(w));
  check("H the refusals tell the agent to dry run, show the person, wait for the yes; nothing was sent", words.every((w) => /dry_run: true/.test(w) && /wait for their yes/.test(w) && /confirm = the dry run's code/.test(w) && w.endsWith("Nothing was sent.")));
  const src = readFileSync(join(ROOT, "src", "lib", "mcp", "appTracker.ts"), "utf8");
  const checkAt = src.indexOf("checkConfirm(scope, plan.request, a.confirm)");
  check("H the send checks the code before it writes her model or sends anything", checkAt > 0 && checkAt < src.indexOf("await setCtModel(") && checkAt < src.indexOf("enqueueNativeExport: enqueueCtNativeExport"));
  check("H the dry run gives a code only when every file's model is known", /\.\.\.\(ready \? \{ confirm: confirmCodeOf\(scope, plan\.request\)/.test(src) && /const ready = plan\.sendable\.length > 0 && modelProblems\.length === 0;/.test(src));

  const S = "https://storage.ascensuslab.com";
  const qwen = { id: "q1", provider_job_id: null, status: "completed", prompt: null, mode: "swap", params: { swapOutputs: [{ prefix: "output", url: `${S}/swaps/q1/output_0.png` }, { prefix: "raw", url: `${S}/swaps/q1/raw_0.png` }] }, image_urls: [`${S}/swaps/q1/output_0.png`, `${S}/swaps/q1/raw_0.png`], error: null, created_at: "2026-12-19T00:00:00Z" };
  const nano = { id: "n1", provider_job_id: null, status: "completed", prompt: "p", mode: "model", params: {}, image_urls: [`${S}/a/n1.png`, `${S}/a/n1b.png`], error: null, created_at: "2026-12-19T00:00:00Z" };
  check("H a saved Qwen 2.1 row stands for its graded picture only (not the raw decode); another row for every file", JSON.stringify(T.shownFilesOf(qwen)) === JSON.stringify([{ url: `${S}/swaps/q1/output_0.png`, index: 0 }]) && T.shownFilesOf(nano).map((f) => f.index).join() === "0,1");
  check("H files are named by id, id#n (1-based) or URL; anything else is refused in words", [T.readFileRef("401DA942-43B7-4EC8-8BC3-85D07F34CE3E"), T.readFileRef("401da942-43b7-4ec8-8bc3-85d07f34ce3e#2"), T.readFileRef(`${S}/a/n1.png#x`), T.readFileRef("elena.png")].map((r) => JSON.stringify(r)).join("|") ===
    [`{"ref":"401DA942-43B7-4EC8-8BC3-85D07F34CE3E","row":"401da942-43b7-4ec8-8bc3-85d07f34ce3e","n":null}`, `{"ref":"401da942-43b7-4ec8-8bc3-85d07f34ce3e#2","row":"401da942-43b7-4ec8-8bc3-85d07f34ce3e","n":2}`, `{"ref":"${S}/a/n1.png#x","url":"${S}/a/n1.png"}`, `{"ref":"elena.png","bad":true}`].join("|"));
  const pk = (g: string, i: number) => ({ target: { generation_id: g, media_index: i }, url: `${S}/${g}/${i}`, id: g });
  check("H one per file, first kept", T.uniquePicked([pk("a", 0), pk("a", 1), pk("a", 0)]).map((p) => p.target.media_index).join() === "0,1");

  const saved = { country: "fr" as const, city: "paris", device: "iphone17pro" as const, platform: "original" as const, advanced: false, selfOverlay: true, removeAudio: false };
  const on = T.nativeExportOf(null, undefined);
  check("H Native Export is ON by default, with the app's defaults when she has none saved", "ok" in on && on.ok.enabled === true && on.ok.device === "iphone17promax" && on.ok.country === "us" && on.ok.city === null && on.ok.platform === "original");
  const hers = T.nativeExportOf(saved, undefined);
  check("H her saved settings are the start; a field asked changes only that field", "ok" in hers && hers.ok.enabled && hers.ok.city === "paris" && hers.ok.device === "iphone17pro" &&
    (((r) => "ok" in r && r.ok.device === "iphone16pro" && r.ok.city === "paris")(T.nativeExportOf(saved, { device: "iphone16pro" }))));
  check("H another country without a city → a random city of it; with its city → that city; a city of another country → refused", ((r) => "ok" in r && r.ok.country === "us" && r.ok.city === null)(T.nativeExportOf(saved, { country: "us" })) &&
    ((r) => "ok" in r && r.ok.city === "los-angeles")(T.nativeExportOf(saved, { country: "us", city: "Los Angeles" })) && "error" in T.nativeExportOf(saved, { city: "Los Angeles" }));
  check("H enabled: false → off (the files as they are)", ((r) => "ok" in r && r.ok.enabled === false)(T.nativeExportOf(saved, { enabled: false })) && /^Off/.test(T.nativeExportWords({ ...saved, enabled: false }, false)));
  check("H the words name the phone, the place, the size; videos their pass and sound", T.nativeExportWords({ ...saved, enabled: true }, false).startsWith("On: iPhone 17 Pro · Paris, France · Original size.") &&
    /videos: enhanced \(two passes\), sound removed/.test(T.nativeExportWords({ ...saved, advanced: true, removeAudio: true, enabled: true }, true)) && /a random city, United States/.test(T.nativeExportWords({ ...saved, country: "us", city: null, enabled: true }, false)));
  check("H what a send does with a file: never seen / failed → sent; in it → already (replace: without Native Export → replaced); queued / running → on its way", [
    T.trackerPlaceOf(undefined, false), T.trackerPlaceOf({ state: "failed" }, false), T.trackerPlaceOf({ state: "done", nativeExport: false }, false), T.trackerPlaceOf({ state: "done", nativeExport: false }, true),
    T.trackerPlaceOf({ state: "done", nativeExport: true }, true), T.trackerPlaceOf({ state: "queued" }, false), T.trackerPlaceOf({ state: "done", nativeExport: false, nativePending: "running" }, true),
  ].join() === "new,new,in,replace,in,on its way,on its way");
  check("H a file that can't go says why in the app's words (her model: the Content Tracker's models listed)", T.whyNotOf({ labId: "x", ok: false, reason: "not_saved" }, (i) => i) === "Not saved yet: save it in her folder first." &&
    /The Content Tracker's models: Elena, Aria \(ct_model\)\.$/.test(T.whyNotOf({ labId: "x", ok: false, error: "model_not_found", models: ["Elena", "Aria"] }, (i) => i)));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
