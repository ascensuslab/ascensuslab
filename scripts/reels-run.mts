// The reel launcher (RL1, 2026-11-30 — Bartolic: "with just one click i can get 100 reels"): one reel run per reel,
// all made and woken at once, so every reel is its own Trigger.dev task and every step runs on the worker, OpenRouter
// and Atlas (nothing on the machine that runs this: it writes the rows and sends the wakes). The operator's click until
// the Reels page has its button. Service role: it writes for the account named, as the run route would.
//   npx tsx scripts/reels-run.mts --user <uuid> --face <url|file> --expressions <url|file> --body <url|file>,<url|file>
//        [--character <uuid>] [--look <file.json>] [--resolution 480p|720p] [--takes 2] [--review | --stop-after <step>]
//        [--batch [--concurrency 8]] [--reels-file <file>] [--go] <reel url> …
// Without --go: a dry run — the values checked, the estimate, the account's keys; nothing is written or uploaded.
// With --go: a picture given as a file is put on our storage first (uploads/<user>/reel-refs/<sha8>-<name>: the same
// bytes, the same key), then each run is made (createRun) and woken (wakeRun → the worker's task). --review makes the
// runs pause after the motion script (approve the source; REEL_GATES) instead of running through; --stop-after <step>
// pauses each run after that step instead (e.g. `cutout`: everything up to Bria's cut-out, nothing of Wan), and the
// estimate counts only the steps up to it. --batch makes ONE batch run with a child per reel (≤ 100), `concurrency` at a
// time (≤ 8; the batch admits the next as one ends or pauses), instead of one run per reel. --reels-file: one reel URL
// per line (blank lines and # comments skipped), added to those on the command line.
// Settings: .env.local, then .env.fable (a name already in the environment wins); TRIGGER_SECRET_KEY_PROD, when set,
// stands for TRIGGER_SECRET_KEY, so the wakes reach the production worker. Values are never printed.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, extname, resolve } from "node:path";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

/** one value as dotenv reads it: quoted = what is inside the quotes; unquoted = up to an inline " # comment", trimmed */
export function envValue(raw: string): string {
  const v = raw.trim();
  const q = /^(['"])(.*?)\1/.exec(v);
  if (q) return q[2];
  return v.replace(/\s+#.*$/, "").trim();
}

function loadEnv(file: string): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = envValue(m[2]);
  }
}

type Args = { flags: Record<string, string | true>; reels: string[] };
function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | true> = {};
  const reels: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--go" || a === "--review" || a === "--batch") flags[a.slice(2)] = true;
    else if (a.startsWith("--")) flags[a.slice(2)] = argv[++i] ?? "";
    else reels.push(a);
  }
  return { flags, reels };
}

async function main(): Promise<void> {
  const root = resolve(import.meta.dirname, "..");
  loadEnv(resolve(root, ".env.local"));
  loadEnv(resolve(root, ".env.fable"));
  if (process.env.TRIGGER_SECRET_KEY_PROD) process.env.TRIGGER_SECRET_KEY = process.env.TRIGGER_SECRET_KEY_PROD;

  const { flags, reels } = parseArgs(process.argv.slice(2));
  if (typeof flags["reels-file"] === "string") {
    for (const line of readFileSync(resolve(flags["reels-file"] as string), "utf8").split("\n")) {
      const v = line.replace(/#.*$/, "").trim();
      if (v) reels.push(v);
    }
  }
  const go = flags.go === true;
  const str = (k: string) => (typeof flags[k] === "string" ? (flags[k] as string).trim() : "");
  const userId = str("user").toLowerCase();
  if (!UUID.test(userId)) throw new Error("--user is the account's id (a UUID).");
  const characterId = str("character").toLowerCase() || null;
  if (characterId && !UUID.test(characterId)) throw new Error("--character is a UUID.");
  if (!reels.length) throw new Error("Name at least one reel (its URL on our storage).");

  // the modules after the settings (some read them as they load)
  const [{ createAdminClient }, { putBytesToR2, R2_PUBLIC }, { reelWorkflow }, { REEL_GATES }, { presetValuesFor }, { estimateRun }, { registry }, { createRun }, { wakeRun, wakeTaken, workerReady, runMachine }, { missingProviderKey }, { providersOfRun }, { WORKFLOW_LIMITS }] = await Promise.all([
    import("@/lib/supabase/server"), import("@/lib/r2"), import("@/lib/reels/workflow"), import("@/lib/reels/definition"),
    import("@/lib/workflows/presets"), import("@/lib/workflows/estimate"), import("@/lib/workflows/nodes"), import("@/lib/workflows/store"),
    import("@/lib/workflows/worker"), import("@/lib/providerKeyStore"), import("@/lib/providers"), import("@/lib/workflows/types"),
  ]);
  const wf = reelWorkflow();
  const def = wf.definition;
  const admin = createAdminClient();

  // a picture: a URL as it is, a file put on our storage (on --go; the dry run checks the values with the URL it will get)
  const picture = async (v: string, what: string): Promise<string> => {
    if (/^https:\/\//.test(v)) return v;
    const path = resolve(v);
    const type = TYPES[extname(path).toLowerCase()];
    if (!existsSync(path) || !type) throw new Error(`${what}: "${v}" is neither a URL nor a .png / .jpg / .webp file.`);
    const bytes = readFileSync(path);
    const name = basename(path).replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80);
    const key = `uploads/${userId}/reel-refs/${createHash("sha256").update(bytes).digest("hex").slice(0, 8)}-${name}`;
    if (!go) {
      console.log(`  would upload ${name} → ${key}`);
      return `${R2_PUBLIC()}/${key}`;
    }
    return (await putBytesToR2(key, bytes, type)).url;
  };
  const face = await picture(str("face"), "--face");
  const expressions = await picture(str("expressions"), "--expressions");
  const bodyRefs = await Promise.all(str("body").split(",").map((s) => s.trim()).filter(Boolean).map((b, i) => picture(b, `--body ${i + 1}`)));
  const look = str("look") ? JSON.parse(readFileSync(resolve(str("look")), "utf8")) : undefined;

  const shared = {
    face, expressions, bodyRefs,
    resolution: str("resolution") || "480p",
    takes: str("takes") ? Number(str("takes")) : 2,
    ...(characterId ? { characterId } : {}),
    ...(look ? { look } : {}),
  };
  const stopAfter = str("stop-after") || (flags.review === true ? REEL_GATES.source : null);
  if (stopAfter && !def.steps.some((s) => s.key === stopAfter)) throw new Error(`--stop-after: no step "${stopAfter}" (the steps: ${def.steps.map((s) => s.key).join(", ")}).`);
  const batch = flags.batch === true;
  const concurrency = Math.max(1, Math.min(WORKFLOW_LIMITS.maxConcurrency, Math.round(Number(str("concurrency") || WORKFLOW_LIMITS.maxConcurrency))));
  if (batch && reels.length > WORKFLOW_LIMITS.maxItems) throw new Error(`--batch takes at most ${WORKFLOW_LIMITS.maxItems} reels; this is ${reels.length}.`);
  const missing = await missingProviderKey(admin, userId, providersOfRun(def.steps, shared, []));
  console.log(`reel workflow v${wf.version} · ${reels.length} reel(s)${batch ? ` in one batch, ${concurrency} at a time` : ""} · ${shared.resolution} · ${shared.takes} take(s) · ${stopAfter ? `pauses after ${stopAfter}` : "one click"}`);
  console.log(`keys: ${missing.length ? `MISSING ${missing.join(", ")}` : "the account has every provider's key"}`);
  if (go && missing.length) throw new Error("Not run: the account is missing a provider key.");
  if (go && !workerReady()) throw new Error("Not run: no TRIGGER_SECRET_KEY (the worker cannot be woken).");

  if (batch) {
    const items: Record<string, unknown>[] = [];
    const itemMeta: { label: string; keys: string[] }[] = [];
    for (const clip of reels) {
      const pv = presetValuesFor(def, { ...shared, clip }, { mode: "run" });
      if (!pv.ok) {
        console.log(`✗ ${clip}: ${pv.errors.map((e) => `${e.path}: ${e.message}`).join("; ")} (left out)`);
        continue;
      }
      items.push({ clip: pv.values.clip });
      itemMeta.push({ label: reelLabel(clip), keys: ["clip"] });
    }
    if (!items.length) throw new Error("No reel passed the checks.");
    const base = presetValuesFor(def, { ...shared, clip: items[0].clip }, { mode: "run" });
    if (!base.ok) throw new Error("the shared values did not pass the checks");
    const inputs = Object.fromEntries(Object.entries(base.values).filter(([k]) => k !== "clip"));
    const est = upTo(estimateRun(def, inputs, items, registry), def.steps.map((s) => s.key), stopAfter);
    console.log(`${items.length} reel(s) in the batch — up to $${est.usd.toFixed(2)}${stopAfter ? ` (the steps up to ${stopAfter})` : ""}${go ? "" : " (dry run)"}`);
    if (!go) return;
    const run = await createRun(admin, {
      userId, workflow: wf, inputs, items, itemMeta, concurrency, characterId,
      params: { source: "reels", note: `reels · ${items.length} · ${stopAfter ? `until ${stopAfter}` : "one click"}`, characterId },
      stopAfter, estimate: est,
    });
    const woke = await wakeRun(run.id, userId, null, runMachine(run.params));
    console.log(`✓ batch run ${run.id} — ${items.length} reels, ${concurrency} at a time${wakeTaken(woke) ? "" : " (the wake failed: the minute tick takes it)"}`);
    return;
  }

  let total = 0;
  for (const clip of reels) {
    const pv = presetValuesFor(def, { ...shared, clip }, { mode: "run" });
    if (!pv.ok) {
      console.log(`✗ ${clip}: ${pv.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
      continue;
    }
    const est = upTo(estimateRun(def, pv.values, [], registry), def.steps.map((s) => s.key), stopAfter);
    total += est.usd;
    if (!go) {
      console.log(`· ${clip} — up to $${est.usd.toFixed(2)} (dry run)`);
      continue;
    }
    const run = await createRun(admin, {
      userId, workflow: wf, inputs: pv.values, characterId,
      params: { source: "reels", note: `reel ${basename(new URL(clip).pathname)}`, characterId },
      stopAfter, estimate: est,
    });
    const woke = await wakeRun(run.id, userId, null, runMachine(run.params));
    console.log(`✓ ${clip} → run ${run.id} — up to $${est.usd.toFixed(2)}${wakeTaken(woke) ? "" : " (the wake failed: the minute tick takes it)"}`);
  }
  console.log(`${go ? "started" : "would start"}: up to $${total.toFixed(2)} in all`);
}

/** a reel's label: its post id and account, from our storage path (trends/profiles/<network>_<handle>/<id>.mp4) */
export function reelLabel(url: string): string {
  const m = /\/trends\/profiles\/(instagram|tiktok)_([^/]+)\/([^/.]+)\.[a-z0-9]+$/i.exec(url);
  return m ? `${m[3]} · @${m[2]}` : basename(url).replace(/\.[a-z0-9]+$/i, "").slice(0, 80);
}

/** the estimate counted only up to `stopAfter` (the steps after it never run before the run is continued). Pure. */
export function upTo<E extends { usd: number; llmUsd: number; paidUsd: number; steps: { key: string; usd: number; kind: string }[]; text: string }>(est: E, order: string[], stopAfter: string | null): E {
  if (!stopAfter) return est;
  const cut = order.indexOf(stopAfter);
  if (cut < 0) return est;
  const keep = new Set(order.slice(0, cut + 1));
  const steps = est.steps.filter((s) => keep.has(s.key));
  const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
  const usd = r6(steps.reduce((a, s) => a + s.usd, 0));
  const llmUsd = r6(steps.filter((s) => s.kind === "llm").reduce((a, s) => a + s.usd, 0));
  return { ...est, steps, usd, llmUsd, paidUsd: r6(usd - llmUsd), text: `up to $${usd.toFixed(2)} (until ${stopAfter})` };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
