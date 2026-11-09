// EM2 (2026-11-05 — docs/TEAM.md "Emails (EM1, EM2)"): the app's OWN emails — the ONE place in src that names the mail
// service. SERVER ONLY. The rule: Supabase Auth sends the TOKEN emails (recovery, magic link, confirmation, email change —
// its templates over Resend's SMTP, Fable's config); the app sends exactly three of its own, through Resend's HTTP API from
// here: "your login + first password", "you're on the team" and (EM4, 2026-11-09) "you're invited" — a login made for a team
// seat (mailTemplates.ts writes them; teamStore.makeLogin / addByEmail send them). No mail package — one fetch.
//   mailReady()                 the sending key is set (RESEND_API_KEY — server env, a sending-only key; never NEXT_PUBLIC_)
//   sendMail({ to, subject, html, text })   POST https://api.resend.com/emails → { id }; a non-2xx answer, a network error or
//                               the 10 s timeout → MailError (the status — 0 without one — and Resend's own message; never
//                               the key, never what we sent)
//   mailFrom()                  MAIL_FROM when set, else <brand name> <noreply@<the app's apex>> (a dev server's apex is
//                               "localhost" — set MAIL_FROM there)
//   setMailDeps(fake | null)    the goldens: a fake key + fetch (null = the real ones)
// The logs: "mail: <subject> → <to> (<id>)" on success; the status and the message on failure. Never a body, never a password.
import { BRAND } from "@/lib/brand";

const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

/** a send that did not go: `status` = Resend's HTTP status (0 = no answer — the network, the timeout) */
export class MailError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "MailError";
  }
}

/** one email as the app hands it over */
export type Mail = { to: string; subject: string; html: string; text: string };

/** the goldens' stand-ins: the key (null = not set) and the fetch */
export type MailDeps = { key: string | null; fetch: typeof fetch };
let deps: MailDeps | null = null;
/** the goldens: a fake key + fetch (null = the real ones — the env and the global fetch) */
export function setMailDeps(f: MailDeps | null): void {
  deps = f;
}

/** the sending key (the first token — a .env line may carry a comment after it), or null */
function sendingKey(): string | null {
  if (deps) return deps.key && deps.key.trim() ? deps.key.trim() : null;
  const v = (process.env.RESEND_API_KEY ?? "").trim().split(/\s+/)[0] ?? "";
  return v ? v : null;
}

/** the key is set — else the server log names the env (the route answers 503 TEAM_COPY.mailNotSetUp) */
export function mailReady(): boolean {
  if (sendingKey()) return true;
  console.error("mail: RESEND_API_KEY missing");
  return false;
}

/** BRAND.appUrl's host without a leading "www." (what appOrigins does) — "ascensuslab.com" */
function apexHost(): string {
  try {
    return new URL(BRAND.appUrl).hostname.replace(/^www\./i, "");
  } catch {
    return BRAND.appUrl.replace(/^[a-z]+:\/\//i, "").split(/[/:]/)[0].replace(/^www\./i, "");
  }
}

/** the sender: MAIL_FROM when set, else <brand name> <noreply@<apex>> */
export function mailFrom(): string {
  const set = (process.env.MAIL_FROM ?? "").trim();
  if (set) return set;
  // Resend's documented shape is `Name <email>` — the name bare (no quotes; "<>" and quotes stripped from it)
  return `${BRAND.name.replace(/[<>"\\\r\n]/g, "").trim()} <noreply@${apexHost()}>`;
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

/** Resend's own words from an error answer ({ message } / { error }), else the status line — cut short */
async function resendWords(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { message?: unknown; error?: unknown } | null;
  const m = typeof body?.message === "string" ? body.message : typeof body?.error === "string" ? body.error : "";
  return oneLine(m || res.statusText || "no answer").slice(0, 300);
}

/** the request itself: one POST, the key as a Bearer token, a 10 s timeout */
async function post(key: string, mail: Mail & { from: string }): Promise<{ id: string }> {
  const doFetch = deps?.fetch ?? fetch;
  let res: Response;
  try {
    res = await doFetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: mail.from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new MailError(0, timedOut ? `no answer in ${TIMEOUT_MS / 1000} s` : oneLine(e instanceof Error ? e.message : String(e)).slice(0, 300));
  }
  if (!res.ok) throw new MailError(res.status, await resendWords(res));
  const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
  // a 2xx is a sent email: never refused here for a missing id (that would undo a send that went)
  return { id: typeof body?.id === "string" ? body.id : "" };
}

/** Sends one email → Resend's id. Throws MailError (no key → status 0, "not set up"). */
export async function sendMail(mail: Mail): Promise<{ id: string }> {
  const subject = oneLine(mail.subject);
  const to = oneLine(mail.to);
  const key = sendingKey();
  try {
    if (!key) throw new MailError(0, "the sending key is not set");
    const out = await post(key, { from: mailFrom(), to, subject, html: mail.html, text: mail.text });
    console.info(`mail: ${subject} → ${to} (${out.id || "no id"})`);
    return out;
  } catch (e) {
    const err = e instanceof MailError ? e : new MailError(0, oneLine(e instanceof Error ? e.message : String(e)).slice(0, 300));
    console.error(`mail: ${subject} → ${to} not sent: ${err.status || "no answer"} ${err.message}`);
    throw err;
  }
}
