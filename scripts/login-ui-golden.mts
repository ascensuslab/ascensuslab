// Login UI golden (slice U7, 2026-10-12 — design/handoff-agent-2026-10-12/CHANGES.md §3 "Copy" + the phone package's
// CHANGES §4 "Sign in": no string new): offline, no browser. AuthView rendered to a string (react-dom/server) per view,
// and the pure rules of the flow (src/components/auth/authCopy.ts):
//   A  signin — the title / sub, the labels + placeholders, the two buttons, "or", the switch line; two <form>s (Enter
//      in Email = the link, Enter in Password = the password); the wordmark; the splash = the production still, no mosaic
//   B  sent — the tile, "Check your email", the body with the address in ink + the link validity, "Send it again" /
//      "Sent" while it cools, "Use a password"
//   C  invite — the code (mono), Email, Password + "· optional, you can always use a link", "Create account", the switch
//   D  the error lines — under their field, in the one class (--m-red), aria-invalid + described-by; the wrong-password
//      line's "Use a link instead"; the busy look (the text dims, inputs readOnly, no spinner glyph)
//   E  authErrorLine per service code; errorField per path; landingError (?error=link · deactivated · error_code ·
//      #hash); safeNext; viewFromParam; /signup → /login?view=invite (+ the invite code kept)
//   F  every render: no host name, no "$", no spinner / percentage
//   npm run login:ui-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`login golden is offline: fetch ${url}`);
}) as typeof fetch;

const copy = await import("@/components/auth/authCopy");
const ViewMod = await import("@/components/auth/AuthView");
const SignupMod = await import("@/app/signup/page");

type AnyComp = (props: never) => ReactElement | null;
const comp = (m: unknown): AnyComp => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as AnyComp;
};
const AuthView = comp(ViewMod);
const fnOf = <T,>(m: unknown): T => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as T;
};
const SignupPage = fnOf<(p: { searchParams: Promise<Record<string, string>> }) => Promise<void>>(SignupMod);

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const count = (html: string, needle: string) => html.split(needle).length - 1;
const text = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const RENDERS: { name: string; html: string }[] = [];
const BASE = { email: "", password: "", code: "", invitePassword: "", sentTo: "", errors: {}, busy: null, cooling: false };
const render = (name: string, props: Record<string, unknown>): string => {
  const html = renderToStaticMarkup(h(AuthView as never, { ...BASE, ...props } as never));
  RENDERS.push({ name, html });
  return html;
};
/** the visible strings of the column, in order (the leaf texts) */
const leaves = (html: string) => {
  const col = html.slice(html.indexOf('class="hl-auth-col"'));
  return [...col.matchAll(/>([^<>]+)</g)].map((m) => text(m[1]).trim()).filter(Boolean);
};
const E = copy.AUTH_ERRORS;

// ── A · signin ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const html = render("signin", { view: "signin" });
  check("signin: the strings, in order", leaves(html), [
    "Sign in", "Invite only.", "Email", "Email me a sign-in link", "or", "Password", "Sign in with password",
    "Have an invite?", "Create your account",
  ]);
  check("signin: placeholders", [...html.matchAll(/placeholder="([^"]+)"/g)].map((m) => m[1]), ["you@example.com", "Password"]);
  check("signin: two forms, each with its own submit", [count(html, "<form"), count(html, 'type="submit"')], [2, 2]);
  check("signin: the link form holds Email + the primary, the password form Password + the secondary", (() => {
    const forms = [...html.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/g)].map((m) => text(m[1].replace(/<input[^>]*name="(\w+)"[^>]*>/g, "[$1]")));
    return forms;
  })(), ["Email[email]Email me a sign-in link", "[username]Password[password]Sign in with password"]);
  check("signin: forms are noValidate (our lines, not the browser's bubbles) + method post (no credentials in a URL before hydration)", [count(html.toLowerCase(), 'novalidate=""'), count(html, 'method="post"')], [2, 2]);
  check("signin: the password form carries the account's name, hidden (password managers)", /<input(?=[^>]*name="username")(?=[^>]*autoComplete="username")(?=[^>]*readOnly="")(?=[^>]*hidden="")[^>]*>/.test(html), true);
  check("signin: autocomplete username + current-password", [html.includes('autoComplete="username"') || html.includes('autocomplete="username"'), /autocomplete="current-password"/i.test(html)], [true, true]);
  check("signin: the wordmark (desktop + phone placements), not a link", [count(html, ">Realstagram<"), /<a[\s>]/.test(html)], [2, false]);
  check("signin: the splash is the production still, one picture, no mosaic", [count(html, "<img"), count(html, 'src="/brand/auth-wall.webp"'), html.includes("aria-hidden")], [1, 1, true]);
  check("signin: the ambient blurs the same still", html.includes('class="hl-amb"') && html.includes("url(/brand/auth-wall.webp)"), true);
  check("signin: a <main>, one h1", [count(html, "<main"), count(html, "<h1")], [1, 1]);
}

// ── B · sent ─────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const html = render("sent", { view: "sent", sentTo: "daniel@clients.realstagram.ai", cooling: false });
  check("sent: the strings, in order", leaves(html), [
    "Check your email", "We sent a sign-in link to", "daniel@clients.realstagram.ai", ". It works for 60 minutes.", "Send it again", "Use a password",
  ]);
  check("sent: the body sentence verbatim", text(html.match(/<p class="hl-auth-body">([\s\S]*?)<\/p>/)?.[1] ?? ""), "We sent a sign-in link to daniel@clients.realstagram.ai. It works for 60 minutes.");
  check("sent: the address in ink", html.includes('<span class="to">daniel@clients.realstagram.ai</span>'), true);
  check("sent: the link validity = LINK_MINUTES", [copy.LINK_MINUTES, copy.AUTH_COPY.sent.bodyAfter], [60, ". It works for 60 minutes."]);
  check("sent: the envelope tile", [count(html, 'class="hl-auth-tile"'), html.includes("M3.5 6h17v12h-17z")], [1, true]);
  check("sent: no form, two buttons in a row", [count(html, "<form"), count(html.slice(html.indexOf("hl-auth-row")), "<button")], [0, 2]);
  const cool = render("sent cooling", { view: "sent", sentTo: "a@b.co", cooling: true });
  check("sent: cooling → \"Sent\", the button aria-disabled", [leaves(cool).includes("Sent"), leaves(cool).includes("Send it again"), /aria-disabled="true"[^>]*>Sent</.test(cool)], [true, false, true]);
  check("sent: the cooldown is 30 s", copy.RESEND_COOLDOWN_S, 30);
}

// ── C · invite ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const html = render("invite", { view: "invite" });
  check("invite: the strings, in order", leaves(html), [
    "Create your account", "You need an invite code.", "Invite code", "Email", "Password", "· optional, you can always use a link",
    "Create account", "Already have an account?", "Sign in",
  ]);
  check("invite: the password label's hint in its own span", html.includes('<span class="h"> <!-- -->· optional, you can always use a link</span>') || html.includes('<span class="h"> · optional, you can always use a link</span>'), true);
  check("invite: placeholders", [...html.matchAll(/placeholder="([^"]+)"/g)].map((m) => m[1]), ["From your invite email", "you@example.com", "Password"]);
  check("invite: the code input is mono", /<input type="text"(?=[^>]*class="mono")(?=[^>]*name="code")[^>]*>/.test(html), true);
  check("invite: one form, Create account is its submit (margin-top 4: .create)", [count(html, "<form"), /type="submit" class="hl-auth-btn pri create"/.test(html)], [1, true]);
  check("invite: autocomplete email + new-password", [/autocomplete="email"/i.test(html), /autocomplete="new-password"/i.test(html)], [true, true]);
}

// ── D · the error lines + busy ───────────────────────────────────────────────────────────────────────────────────────
{
  const wrong = render("signin wrong password", { view: "signin", errors: { password: E.wrongPassword } });
  check("wrong password: the line under Password, + \"Use a link instead\"", text(wrong.match(/<p class="hl-auth-err" id="hl-auth-err-password"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), "Wrong email or password.Use a link instead");
  check("wrong password: the input aria-invalid + described-by", /<input(?=[^>]*name="password")(?=[^>]*aria-invalid="true")(?=[^>]*aria-describedby="hl-auth-err-password")[^>]*>/.test(wrong), true);
  check("wrong password: the line sits in the password form, after its field", (() => {
    const f = [...wrong.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/g)][1]?.[1] ?? "";
    return f.indexOf(`name="password"`) < f.indexOf(`id="hl-auth-err-password"`) && f.indexOf(`id="hl-auth-err-password"`) < f.indexOf(`type="submit"`);
  })(), true);
  const only = render("signin invite only", { view: "signin", errors: { email: E.inviteOnly } });
  check("no account: \"Invite only.\" under Email", text(only.match(/id="hl-auth-err-email"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), "Invite only.");
  const exp = render("signin expired link", { view: "signin", errors: { email: E.linkExpired } });
  check("expired link: its line under Email", text(exp.match(/id="hl-auth-err-email"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), E.linkExpired);
  const inv = render("invite invalid", { view: "invite", errors: { code: E.inviteInvalid } });
  check("invalid invite: under Invite code", text(inv.match(/id="hl-auth-err-code"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), E.inviteInvalid);
  const taken = render("invite taken", { view: "invite", errors: { inviteEmail: E.emailTaken } });
  check("email registered: under the invite's Email", text(taken.match(/id="hl-auth-err-inviteEmail"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), E.emailTaken);
  const sentErr = render("sent too many", { view: "sent", sentTo: "a@b.co", errors: { sent: E.tooMany } });
  check("sent: a resend failure under the buttons", sentErr.indexOf("hl-auth-row") < sentErr.indexOf("hl-auth-err-sent"), true);
  check("one error line per render, role alert", [wrong, only, exp, inv, taken, sentErr].map((x) => [count(x, 'class="hl-auth-err"'), count(x, 'role="alert"')]), Array(6).fill([1, 1]));
  check("the error strings (the slice's wording, NOTES.md)", E, {
    wrongPassword: "Wrong email or password.",
    useLink: "Use a link instead",
    inviteOnly: "Invite only.",
    inviteInvalid: "That invite code is not valid or was already used.",
    emailTaken: "That email already has an account. Sign in instead.",
    linkExpired: "That link has expired or was already used. Send a new one.",
    deactivated: "This account is deactivated — ask your admin to restore it.",
    needEmail: "Enter your email.",
    badEmail: "Enter a valid email.",
    needPassword: "Enter your password.",
    needCode: "Enter your invite code.",
    shortPassword: "Use at least 6 characters, or leave it empty and use a link.",
    tooMany: "Too many tries. Wait a minute, then try again.",
    offline: "Could not reach the server. Try again.",
  });
  const busy = render("signin busy link", { view: "signin", busy: "link", email: "a@b.co" });
  check("busy: the link button dims (.busy, aria-busy), the same text", [/class="hl-auth-btn pri busy"[^>]*aria-busy="true"[^>]*>Email me a sign-in link</.test(busy)], [true]);
  check("busy: every input readOnly, every other control aria-disabled", [count(busy.toLowerCase(), "readonly"), count(busy, "<input"), count(busy, 'aria-disabled="true"'), count(busy, "<button")], [3, 3, 3, 3]);
  const idle = render("signin idle", { view: "signin" });
  check("idle: nothing locked (the hidden username is always readOnly)", [count(idle.toLowerCase(), "readonly"), count(idle, "aria-disabled"), count(idle, "aria-busy")], [1, 0, 0]);
  const ibusy = render("invite busy", { view: "invite", busy: "invite" });
  check("busy invite: Create account dims, 3 inputs locked", [/class="hl-auth-btn pri create busy"/.test(ibusy), count(ibusy.toLowerCase(), "readonly")], [true, 3]);
}

// ── E · the rules ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const L = copy.authErrorLine;
  check("authErrorLine per code", [
    L({ code: "invalid_credentials", message: "Invalid login credentials" }),
    L({ message: "Invalid login credentials" }),
    L({ code: "otp_disabled", message: "Signups not allowed for otp" }),
    L({ code: "signup_disabled" }),
    L({ code: "user_not_found" }),
    L({ code: "email_exists" }),
    L({ code: "user_already_exists" }),
    L({ code: "invite" }),
    L({ code: "email_address_invalid" }),
    L({ code: "validation_failed", message: "email" }),
    L({ code: "weak_password" }),
    L({ code: "over_email_send_rate_limit" }),
    L({ code: "over_request_rate_limit" }),
    L({ message: "For security purposes, you can only request this after 42 seconds." }),
    L({ status: 429 }),
    L({ code: "otp_expired" }),
    L({ code: "flow_state_expired" }),
    L({ message: "Failed to fetch" }),
    L({ code: "something_new", message: "A true sentence from the service." }),
    L({}),
  ], [
    E.wrongPassword, E.wrongPassword, E.inviteOnly, E.inviteOnly, E.inviteOnly, E.emailTaken, E.emailTaken, E.inviteInvalid,
    E.badEmail, E.badEmail, E.shortPassword, E.tooMany, E.tooMany, E.tooMany, E.tooMany, E.linkExpired, E.linkExpired, E.offline,
    "A true sentence from the service.", E.offline,
  ]);
  const F = copy.errorField;
  check("errorField per path", [
    F("password", E.wrongPassword), F("password", E.needPassword), F("password", E.tooMany), F("link", E.inviteOnly),
    F("invite", E.inviteInvalid), F("invite", E.emailTaken), F("invite", E.shortPassword), F("invite", E.offline), F("resend", E.tooMany),
  ], ["password", "password", "email", "email", "code", "inviteEmail", "invitePassword", "inviteEmail", "sent"]);
  const land = (q: string, hash = "") => copy.landingError(new URLSearchParams(q), hash);
  check("landingError", [
    land(""), land("error=link"), land("error=auth"), land("error=deactivated"),
    land("error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"),
    land("", "#error=access_denied&error_code=otp_expired"), land("view=invite"),
  ], [null, E.linkExpired, E.linkExpired, E.deactivated, E.linkExpired, E.linkExpired, null]);
  check("safeNext: same-site paths only, default the Feed", [
    copy.safeNext(null), copy.safeNext(""), copy.safeNext("/feed"), copy.safeNext("/runs/abc?x=1"), copy.safeNext("//evil.example"),
    copy.safeNext("https://evil.example"), copy.safeNext("/\\evil.example"), copy.safeNext("feed"),
  ], ["/feed", "/feed", "/feed", "/runs/abc?x=1", "/feed", "/feed", "/feed", "/feed"]);
  check("viewFromParam: signin unless invite; never sent", ["invite", "signin", "sent", null, "x"].map((v) => copy.viewFromParam(v)), ["invite", "signin", "signin", "signin", "signin"]);
  check("looksLikeEmail", ["a@b.co", " daniel@clients.realstagram.ai ", "daniel", "a@b", "a b@c.de", ""].map((v) => copy.looksLikeEmail(v)), [true, true, false, false, false, false]);
  const redirectOf = async (sp: Record<string, string>) => {
    try { await SignupPage({ searchParams: Promise.resolve(sp) }); return "no redirect"; }
    catch (e) { const d = String((e as { digest?: string }).digest ?? e); return d.split(";")[2] ?? d; }
  };
  check("/signup → /login?view=invite (an invite code kept)", [await redirectOf({}), await redirectOf({ invite: "AB-12" }), await redirectOf({ code: "X Y" })], [
    "/login?view=invite", "/login?view=invite&invite=AB-12", "/login?view=invite&invite=X%20Y",
  ]);
}

// ── F · every render ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  check("no host name in any string", RENDERS.filter((r) => /atlas|openrouter|runpod|supabase/i.test(text(r.html))).map((r) => r.name), []);
  check("no price, no percentage, no spinner glyph", RENDERS.filter((r) => /\$|%|…|⟳|spinner/i.test(text(r.html))).map((r) => r.name), []);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
