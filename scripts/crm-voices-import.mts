// CV1 (2026-12-20, docs/changes/2026-12-20-crm-shared-voices.md): ONE-TIME import of Lab's old voice lines ("Make her
// say", RV1) into the CRM's shared marketing history — POST https://ascensusagency.com/api/v1/voices/marketing/import,
// ≤ 25 items per call, idempotent by lab_id (a re-run answers "exists" and copies nothing). Nothing in Lab is changed or
// deleted: the old index.json documents and MP3s stay where they are.
//
//   npx tsx scripts/crm-voices-import.mts                 DRY RUN (the default): reads R2 + Supabase, prints the counts
//                                                         and what would be sent; no call to the CRM's import
//   npx tsx scripts/crm-voices-import.mts --check-audio   … and HEADs every MP3 in the public bucket (read-only)
//   npx tsx scripts/crm-voices-import.mts --send          sends the batches (needs CRM_LAB_VOICES_KEY; run ONCE, on the
//                                                         owners' word, after the CRM side is live)
// Reads: the private bucket's generations/<owner>/voice/index.json (R2_BACKUP_BUCKET), the characters' agency_names and
// the people's emails (service role). Env from the environment, else .env.local (no value is printed).
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { listKeys, headR2, R2_BACKUP_BUCKET } = await import("@/lib/r2");
const { R2VoiceStore } = await import("@/lib/voice/r2Store");
const { createAdminClient } = await import("@/lib/supabase/server");
const { batches, ownerOfIndexKey, planImport, IMPORT_AUDIO_BASE } = await import("@/lib/crmVoices/importPlan");
const { crmVoicesCall, crmVoicesKey } = await import("@/lib/crmVoices/server");
const { voiceFileKey } = await import("@/lib/voice/keys");

const send = process.argv.includes("--send");
const checkAudio = process.argv.includes("--check-audio");
const verbose = process.argv.includes("--verbose");
console.log(`crm-voices-import · ${send ? "SEND" : "dry run"}${checkAudio ? " · checking the MP3s" : ""}`);

// 1. every account's history document
const keys = (await listKeys(R2_BACKUP_BUCKET(), "generations/")).filter((k) => ownerOfIndexKey(k));
const store = new R2VoiceStore();
const docs: { owner: string; index: unknown }[] = [];
for (const k of keys) docs.push({ owner: ownerOfIndexKey(k)!, index: await store.getJson<unknown>(k, { strict: true }) });

// 2. their characters and people
const admin = createAdminClient();
const owners = docs.map((d) => d.owner);
const chars = new Map<string, Map<string, string[]>>();
if (owners.length) {
  const { data, error } = await admin.from("characters").select("id, user_id, agency_names").in("user_id", owners);
  if (error) throw new Error(`characters: ${error.message}`);
  for (const r of (data ?? []) as { id: string; user_id: string; agency_names: string[] | null }[]) {
    const m = chars.get(r.user_id) ?? new Map<string, string[]>();
    m.set(r.id, r.agency_names ?? []);
    chars.set(r.user_id, m);
  }
}
const actors = new Set<string>();
for (const d of docs) for (const l of Array.isArray(d.index) ? (d.index as { by?: unknown }[]) : []) if (typeof l?.by === "string") actors.add(l.by);
const people = new Map<string, { email: string | null; name: string | null }>();
for (const id of actors) {
  const { data } = await admin.auth.admin.getUserById(id);
  const u = data?.user;
  const meta = (u?.user_metadata ?? {}) as Record<string, unknown>;
  people.set(id, { email: u?.email ?? null, name: typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null });
}

// 3. the CRM's models (a read; only when the key is set) — picks the right agency name when she carries several
let crmVoices: Map<string, Set<string>> | undefined;
if (crmVoicesKey()) {
  const r = await crmVoicesCall({ method: "GET", path: "", timeoutMs: 15_000 });
  if (r.status === 200 && Array.isArray(r.body.models)) {
    crmVoices = new Map((r.body.models as { model: string; voices?: { voice_id: string }[] }[]).map((m) => [m.model, new Set((m.voices ?? []).map((v) => v.voice_id))]));
  } else console.log(`the CRM's models not read (HTTP ${r.status}: ${String(r.body.error ?? "")}) — her first agency name is used`);
}

// 4. the plan
const items: ReturnType<typeof planImport>["items"] = [];
const skipped: ReturnType<typeof planImport>["skipped"] = [];
let lines = 0;
for (const d of docs) {
  const p = planImport({ owner: d.owner, index: d.index, characters: chars.get(d.owner) ?? new Map(), people, crmVoices, audioBase: IMPORT_AUDIO_BASE });
  lines += p.lines;
  items.push(...p.items);
  skipped.push(...p.skipped);
  console.log(`  account ${d.owner.slice(0, 8)}…: ${p.lines} lines → ${p.items.length} to import, ${p.skipped.length} left out`);
}
const by = <T,>(xs: T[], f: (x: T) => string) => xs.reduce<Record<string, number>>((a, x) => ((a[f(x)] = (a[f(x)] ?? 0) + 1), a), {});
console.log(`accounts with a history: ${docs.length} · lines: ${lines} · to import: ${items.length} · left out: ${skipped.length}`);
console.log(`  by model: ${JSON.stringify(by(items, (i) => i.model))} · by kind: ${JSON.stringify(by(items, (i) => i.kind))}`);
if (skipped.length) console.log(`  left out: ${JSON.stringify(by(skipped, (s) => s.why))}`);
if (verbose) for (const i of items) console.log(`  ${i.lab_id} ${i.kind} ${i.model} ${i.created_at} ${i.text.slice(0, 60)}`);

if (checkAudio) {
  let missing = 0;
  for (const d of docs) {
    for (const i of items.filter((x) => x.audio_url.includes(`/generations/${d.owner}/`))) {
      if (!(await headR2(voiceFileKey(d.owner, i.lab_id)))) {
        missing++;
        console.log(`  missing MP3: ${i.lab_id}`);
      }
    }
  }
  console.log(`MP3s checked: ${items.length}, missing: ${missing}`);
}

if (!send) {
  console.log(`dry run: nothing sent (${batches(items).length} calls of ≤ 25 would go). Re-run with --send to import.`);
  process.exit(0);
}
if (!crmVoicesKey()) {
  console.error("CRM_LAB_VOICES_KEY is not set: nothing sent.");
  process.exit(1);
}
const total = { added: 0, exists: 0, unsafe: 0, failed: 0 };
for (const [n, b] of batches(items).entries()) {
  const r = await crmVoicesCall({ method: "POST", path: "/import", body: { items: b }, timeoutMs: 120_000 });
  if (r.status !== 200) {
    console.error(`call ${n + 1}: HTTP ${r.status} ${String(r.body.error ?? "")} — stopped (a re-run picks up where it left: lab_id is the key)`);
    process.exit(1);
  }
  for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += Number(r.body[k] ?? 0);
  for (const x of (r.body.results ?? []) as { lab_id: string; status: string; error?: string }[]) if (x.status === "failed" || x.status === "unsafe") console.log(`  ${x.lab_id}: ${x.status}${x.error ? ` — ${x.error}` : ""}`);
  console.log(`call ${n + 1}/${batches(items).length}: ${JSON.stringify(total)}`);
}
console.log(`done: ${JSON.stringify(total)}`);
