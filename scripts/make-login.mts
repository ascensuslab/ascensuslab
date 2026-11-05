// EM3 (2026-11-05 — docs/TEAM.md "Making a login"): a login made INTERNALLY. Daniel, 2026-11-05: "ok can we instead make
// accounts internally for now and then we can only add team as team once they already exists".
//   npm run login:make -- --email <email> --name "<name>"
// → teamStore.makeLogin: the login (confirmed; a FIRST password; user_metadata { display_name, first_password: true }), the
// profile (a username, their OWN personal account, credits 0) and the email "Your <brand> login" (the login + the first
// password + Sign in → <NEXT_PUBLIC_APP_URL>/login); their first sign-in emails them a link to choose their own (EM2). A team
// seat comes later, from the Members box ("Add to the team" — a login that already exists). Fable runs it, on Daniel's word.
// Prints ONE line on stdout — "login made: <email> → <username> (<id>) — the email is on its way" — and exits 0; a refusal
// (a login with that email exists, email not set up / not sent, a bad email or name) → its words on stderr, exit 1; bad
// arguments → the usage on stderr, exit 2; --help → the usage, exit 0. The libraries' own log lines (mail: …, undo: …) go to
// stderr. The first password never reaches this file (makeLogin answers { id, username }) and is never printed.
// Settings: reads .env.local itself — KEY=value lines, the value up to an inline ` #` comment (a quoted value whole; a space
// inside a value is kept — the brand name), # comments and blank lines skipped; a name already in the environment wins (so NEXT_PUBLIC_APP_URL can point
// the button at a dev server — set MAIL_FROM then too: a dev server's apex is localhost). Needs NEXT_PUBLIC_SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_APP_URL and RESEND_API_KEY (MAIL_FROM optional). Values are never printed. The env is
// in place BEFORE lib/teamStore (lib/brand, lib/mail read it) is imported — a dynamic import after the load.
// The golden (team:golden M) imports this module and calls main() with a fake io; run directly, main() runs once.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const ENV_FILE = resolve(ROOT, ".env.local");
/** what the script reads (RESEND_API_KEY is lib/mail's — makeLogin answers 503 in words without it) */
export const NEEDED = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_APP_URL"] as const;

export const USAGE = [
  'usage: npm run login:make -- --email <email> --name "<name>"',
  "  Makes the login for <email> (confirmed; a personal account) and emails the person \"Your <brand> login\": the login",
  "  and a first password, and Sign in. Their first sign-in emails them a link to choose their own. A team seat comes",
  "  later, from the Members box (\"Add to the team\"). Fable runs it, on Daniel's word (docs/TEAM.md \"Making a login\").",
  "  Reads .env.local (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_APP_URL, RESEND_API_KEY; MAIL_FROM",
  "  optional — a name already in the environment wins). Prints one line; never a value.",
].join("\n");

export type Args = { help: true } | { help: false; email: string; name: string } | { error: string };
/** the arguments: --email <email> --name <name> (both needed), or --help / -h */
export function readArgs(argv: readonly string[]): Args {
  if (argv.includes("--help") || argv.includes("-h")) return { help: true };
  let email = "";
  let name = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a !== "--email" && a !== "--name") return { error: `unknown argument: ${a}` };
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) return { error: `${a} needs a value` };
    if (a === "--email") email = v;
    else name = v;
    i++;
  }
  if (!email.trim()) return { error: "--email is missing" };
  if (!name.trim()) return { error: "--name is missing" };
  return { help: false, email, name };
}

/** .env.local's text → { NAME: value }: KEY=value lines (an `export ` before it taken), the value up to an inline ` #` comment
 *  (dotenv's rule — a value may carry a space, NEXT_PUBLIC_BRAND_NAME="Ascensus Lab" unquoted) or a quoted value whole;
 *  # comments, blank lines and anything else skipped */
export function envFrom(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const raw = m[2].trim();
    const quoted = /^(["'])(.*?)\1/.exec(raw);
    // dotenv's rule: an unquoted value runs to an inline ` #` comment (or the end), trimmed — "Ascensus Lab" survives its space
    out[m[1]] = quoted ? quoted[2] : raw.startsWith("#") ? "" : raw.split(/\s+#/)[0].trim();
  }
  return out;
}

/** the file's settings into `env` — a name already set there wins, an empty value is skipped. → the names set (never a value) */
export function loadEnv(text: string, env: Record<string, string | undefined>): string[] {
  const set: string[] = [];
  for (const [k, v] of Object.entries(envFrom(text))) {
    if (!v || (env[k] ?? "").trim()) continue;
    env[k] = v;
    set.push(k);
  }
  return set;
}

/** where the script reads and writes — the real one, or the golden's fakes */
export type MainIo = {
  out: (line: string) => void;
  err: (line: string) => void;
  /** .env.local's text (null = no file) */
  envText: () => string | null;
  /** where the settings go (process.env — lib/brand and lib/mail read it) */
  env: Record<string, string | undefined>;
  /** the service-role client */
  client: (url: string, key: string) => SupabaseClient;
};
const realIo = (): MainIo => ({
  out: (line) => void process.stdout.write(`${line}\n`),
  err: (line) => void process.stderr.write(`${line}\n`),
  envText: () => (existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : null),
  env: process.env,
  client: (url, key) => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
});

/** the script: the arguments, the settings, makeLogin → the exit code */
export async function main(argv: readonly string[], io: MainIo = realIo()): Promise<number> {
  const args = readArgs(argv);
  if ("error" in args) {
    io.err(`make-login: ${args.error}`);
    io.err(USAGE);
    return 2;
  }
  if (args.help) {
    io.out(USAGE);
    return 0;
  }
  const text = io.envText();
  if (text !== null) loadEnv(text, io.env);
  const val = (k: (typeof NEEDED)[number]) => (io.env[k] ?? "").trim();
  const missing = NEEDED.filter((k) => !val(k));
  if (missing.length) {
    io.err(`make-login: needs ${missing.join(", ")} (.env.local or the environment)`);
    return 1;
  }
  // the libraries' own log lines (mail: …, undo: …) go to stderr — stdout carries the one line
  const keep = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  const toErr = (...a: unknown[]) => io.err(a.map(String).join(" "));
  console.log = console.info = console.warn = console.error = toErr;
  try {
    const { makeLogin, TeamRefusal } = await import("@/lib/teamStore");
    try {
      const admin = io.client(val("NEXT_PUBLIC_SUPABASE_URL"), val("SUPABASE_SERVICE_ROLE_KEY"));
      const { id, username } = await makeLogin(admin, { email: args.email, displayName: args.name }, val("NEXT_PUBLIC_APP_URL"));
      io.out(`login made: ${args.email.trim().toLowerCase()} → ${username ?? "no username"} (${id}) — the email is on its way`);
      return 0;
    } catch (e) {
      io.err(e instanceof TeamRefusal ? e.message : `make-login: ${e instanceof Error ? e.message : String(e)}`);
      return 1;
    }
  } finally {
    Object.assign(console, keep);
  }
}

// run directly (npm run login:make): main once, the output flushed, the exit code; imported (the golden): nothing runs
const isMain = (() => {
  try {
    return !!process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) {
  const code = await main(process.argv.slice(2));
  await Promise.all([process.stdout, process.stderr].map((s) => new Promise<void>((done) => s.write("", () => done()))));
  process.exit(code);
}
