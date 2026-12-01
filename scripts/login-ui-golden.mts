// Login UI golden (slice U7, 2026-10-12 — design/handoff-agent-2026-10-12/CHANGES.md §3 "Copy" + the phone package's
// CHANGES §4 "Sign in": no string new): offline, no browser. AuthView rendered to a string (react-dom/server) per view,
// and the pure rules of the flow (src/components/auth/authCopy.ts):
//   A  signin — the labels + placeholders, one "Sign in" button; ONE <form> (Enter in either field signs in; Daniel
//      2026-10-13: email + password only, no sign-in link); EM1: "Forgot your password?" (a text button, not a submit), NO
//      "Create your account" switch. AU1 (2026-11-08 — the sign-in screens as the inside, the mono field): no title / sub
//      (the mark large is the one h1, named by the brand); the forgot link after the form, the column's last row; the
//      strip's wordmark once; no picture (U7's splash / BM1's lockup gone) — the field is the chevron itself, blurred
//   C  EM1 forgot (/login?view=forgot) — the title / sub, one Email field, "Send the link", the neutral line once sent
//      (role status), the way back to Sign in; no password field; U7's invite-code view is gone (no code field anywhere)
//   D  the error lines — under their field, in the one class (--m-red), aria-invalid + described-by; the busy look
//      (the text dims, inputs readOnly, no spinner glyph)
//   E  authErrorLine per service code; errorField per path; landingError (?error=link · deactivated · error_code ·
//      #hash); safeNext; viewFromParam (forgot; U7's invite → signin); /signup → /login (an old invite code dropped);
//      EM1: newPasswordLine, welcomeNameOf, landingNextOf, hashLanding, strayLandingOf
//   G  EM1 /welcome (the name prefilled, Password + Repeat, Save and continue, Later) · /reset (New password + Repeat, the
//      login named) · /auth/confirm (the title alone); the pages' sources (signed-in pages, the callback's fragment hand-off).
//      EM2 (2026-11-05): firstSignInNext (first_password === true → /welcome?sent=1, else the Feed); /welcome with `sent`
//      (the sub names the address); the sign-in handler asks for the "choose your password" email + clears the flag on the
//      first sign-in only (a source check)
//   F  every render: no host name, no "$", no spinner / percentage. AU1: every render the same chrome — the field (the
//      chevron), the veil, the strip, the mark large, no <img>, no url(; one h1 per view; auth.css's design values (the
//      field's tokens light + dark, the strip, the underline row's ink focus, the phone's bottom-anchored stack)
//   L  LG1 (2026-11-05 — sign in by name): lib/auth resolveLoginEmailWith (an email as is; a username found → its email; not
//      found → the client-domain fallback; case folded; trimmed; not a username's shape → the fallback, no lookup); the page's
//      requests (the source: POST /api/auth/sign-in { login, password } and /api/auth/forgot { login } — same-origin JSON; no
//      signInWithPassword in AuthPage, no client-side resolver; a 401 → the wrong-login line under the password); the words
//      ("Login", "you@example.com or your name", "Wrong login or password.", "Enter your email or name.")
//   npm run login:ui-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`login golden is offline: fetch ${url}`);
}) as typeof fetch;

const copy = await import("@/components/auth/authCopy");
const ViewMod = await import("@/components/auth/AuthView");
const { MARK_PATH } = await import("@/components/shell/BrandMark");
const SignupMod = await import("@/app/signup/page");

type AnyComp = (props: never) => ReactElement | null;
const comp = (m: unknown): AnyComp => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as AnyComp;
};
const AuthView = comp(ViewMod);
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
const PasswordView = named<AnyComp>(ViewMod, "PasswordView");
const ConfirmView = named<AnyComp>(ViewMod, "ConfirmView");
const fnOf = <T,>(m: unknown): T => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as T;
};
const SignupPage = fnOf<() => void>(SignupMod);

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
const BASE = { email: "", password: "", errors: {}, busy: null };
const render = (name: string, props: Record<string, unknown>): string => {
  const html = renderToStaticMarkup(h(AuthView as never, { ...BASE, ...props } as never));
  RENDERS.push({ name, html });
  return html;
};
const PW_BASE = { email: "mia@example.com", name: "", password: "", repeat: "", errors: {}, busy: false };
const renderPw = (name: string, props: Record<string, unknown>): string => {
  const html = renderToStaticMarkup(h(PasswordView as never, { ...PW_BASE, ...props } as never));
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
  // EM1 REPIN: U7's "Have an invite? · Create your account" switch is gone; "Forgot your password?" sits under Password
  // LG1 REPIN (2026-11-05): the first field is the LOGIN — "Login", "you@example.com or your name" (was "Email", "you@example.com")
  // AU1 REPIN (2026-11-08 — say less): no title, no "Invite only." (the mark is the title); "Forgot your password?" after Sign in
  // (was ["Sign in", "Invite only.", "Login", "Password", "Forgot your password?", "Sign in"])
  check("signin: the strings, in order", leaves(html), ["Login", "Password", "Sign in", "Forgot your password?"]);
  check("signin: placeholders", [...html.matchAll(/placeholder="([^"]+)"/g)].map((m) => m[1]), ["you@example.com or your name", "Password"]);
  check("signin: one form, one submit, no link button, no divider", [count(html, "<form"), count(html, 'type="submit"'), /sign-in link|hl-auth-or/.test(html)], [1, 1, false]);
  // AU1 REPIN: the forgot link left the form (was "Login[email]Password[password]Forgot your password?Sign in")
  check("signin: the form holds Login, Password, then Sign in", (() => {
    const forms = [...html.matchAll(/<form[^>]*>([\s\S]*?)<\/form>/g)].map((m) => text(m[1].replace(/<input[^>]*name="(\w+)"[^>]*>/g, "[$1]")));
    return forms;
  })(), ["Login[email]Password[password]Sign in"]); // LG1 REPIN: "Login"
  // AU1 REPIN: the forgot link is the column's last row, after the form (was inside the password field's block, after its input)
  check("signin (EM1, AU1): the forgot link is a text button (type button, not a submit) right after the form, the column's last row; the password's block is its label + input",
    /<div class="hl-auth-fw"><label class="hl-auth-f"><span class="l">Password<\/span><input[^>]*name="password"[^>]*\/><\/label><\/div><button type="submit" class="hl-auth-btn pri">Sign in<\/button><\/form><button type="button" class="hl-auth-lk" data-auth-forgot="true">Forgot your password\?<\/button><\/div>/.test(html), true);
  check("signin (EM1): no Create your account, no invite code, no switch line", [/Create your account|Have an invite|invite code/i.test(text(html)), html.includes("hl-auth-sw"), /name="code"/.test(html)], [false, false, false]);
  check("signin: the form is noValidate (our lines, not the browser's bubbles) + method post (no credentials in a URL before hydration)", [count(html.toLowerCase(), 'novalidate=""'), count(html, 'method="post"')], [1, 1]);
  check("signin: autocomplete username + current-password", [/autocomplete="username"/i.test(html), /autocomplete="current-password"/i.test(html)], [true, true]);
  const W = copy.AUTH_COPY.wordmark;
  // AU1 REPIN: the wordmark once, in the strip (was twice — the desktop panel's + the phone band's placements; the count of
  // ">name<" stays 2 by accident: the strip's + the large mark's <title>, so the check names both now)
  check("signin: the wordmark once, in the strip (a <header>: the mark 20 + the name), not a link; the large mark carries the name as its title", [
    count(html, `<span>${W}</span>`),
    new RegExp(`<header class="hl-auth-strip"><div class="hl-auth-mark"><svg width="20" height="20" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${MARK_PATH}"></path></svg><span>${W}</span></div></header>`).test(html),
    count(html, `<title>${W}</title>`), /<a[\s>]/.test(html),
  ], [1, true, 1, false]);
  // AU1 REPIN: no picture (was: the splash = the agency lockup /brand/auth-wall.webp as one <img> + the ambient blurring it)
  check("signin (AU1): no picture — no <img>, no auth-wall, no url(, no background-image", [count(html, "<img"), html.includes("auth-wall"), /url\(/.test(html), /background-image/i.test(html)], [0, false, false, false]);
  check("signin (AU1): the field is the chevron itself (MARK_PATH), decorative, then the veil — before the strip and <main>",
    html.startsWith(`<div class="hl-auth" data-view="signin"><div class="hl-auth-amb" aria-hidden="true"><svg width="900" height="900" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="${MARK_PATH}"></path></svg></div><div class="hl-auth-veil" aria-hidden="true"></div><header class="hl-auth-strip">`), true);
  check("signin: a <main>, one h1", [count(html, "<main"), count(html, "<h1")], [1, 1]);
  check("signin (AU1): the one h1 is the mark large (76, role img, titled by the brand) at the top of the stack, then the column; no title block, no \"Invite only.\"", [
    new RegExp(`<main class="hl-auth-page"><div class="hl-auth-in"><div class="hl-auth-stack"><h1 class="hl-auth-logo"><svg width="76" height="76" viewBox="0 0 32 32" fill="currentColor" role="img"><title>${W}</title><path fill-rule="evenodd" d="${MARK_PATH}"></path></svg></h1><div class="hl-auth-col"><form`).test(html),
    html.includes("hl-auth-t"), text(html).includes("Invite only."), text(html).includes(copy.AUTH_COPY.signin.title + copy.AUTH_COPY.signin.sub),
  ], [true, false, false, false]);
}

// ── C · forgot (EM1) ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  const html = render("forgot", { view: "forgot", email: "mia@example.com" });
  // LG1 REPIN: the field is the login ("Login"), as on sign in
  check("forgot: the strings, in order", leaves(html), ["Forgot your password?", "We email you a link to set a new one.", "Login", "Send the link", "Remembered it?", "Sign in"]);
  check("forgot: one form, one Email field (the address typed on sign in kept), one submit, no password field",
    [count(html, "<form"), count(html, "<input"), /<input type="email"[^>]*name="email" value="mia@example.com"\/>/.test(html), count(html, 'type="submit"'), /type="password"/.test(html)], [1, 1, true, 1, false]);
  check("forgot: autocomplete username (a username resolves as sign in does)", /autocomplete="username"/i.test(html), true);
  check("forgot: no line before it is sent", [/data-auth-sent/.test(html), count(html, 'role="status"')], [false, 0]);
  const sent = render("forgot sent", { view: "forgot", email: "mia@example.com", sent: true });
  check("forgot sent: the neutral line under the field (role status, not an error)", text(sent.match(/<p class="hl-auth-ok" role="status" data-auth-sent="true">([\s\S]*?)<\/p>/)?.[1] ?? ""), "If that login has a mailbox, the email is on its way.");
  check("forgot sent: the line sits in the field's block, before the button; no error line", (() => {
    const f = sent.match(/<form[^>]*>([\s\S]*?)<\/form>/)?.[1] ?? "";
    return f.indexOf('name="email"') < f.indexOf("data-auth-sent") && f.indexOf("data-auth-sent") < f.indexOf('type="submit"') && !sent.includes("hl-auth-err");
  })(), true);
  // LG1 REPIN: emailLabel "Login", emailPlaceholder "you@example.com or your name" (were "Email", "you@example.com")
  check("forgot: the copy (EM1)", copy.AUTH_COPY.forgot, {
    title: "Forgot your password?", sub: "We email you a link to set a new one.", emailLabel: "Login", emailPlaceholder: "you@example.com or your name",
    button: "Send the link", sent: "If that login has a mailbox, the email is on its way.", switchText: "Remembered it?", switchButton: "Sign in",
  });
  // AU1: signin.title / signin.sub stay as constants (no longer rendered — the sign-in view has no title)
  check("U7's invite-code words are gone (invite.*, the switch, inviteInvalid / emailTaken / needCode); \"Invite only.\" stays as signin.sub (a constant, not rendered since AU1)",
    [Object.keys(copy.AUTH_COPY), Object.keys(copy.AUTH_COPY.signin), "inviteInvalid" in copy.AUTH_ERRORS, "emailTaken" in copy.AUTH_ERRORS, "needCode" in copy.AUTH_ERRORS, copy.AUTH_COPY.signin.sub],
    [["wordmark", "signin", "forgot", "welcome", "reset", "confirm"], ["title", "sub", "emailLabel", "emailPlaceholder", "passwordLabel", "passwordPlaceholder", "button", "forgot"], false, false, false, "Invite only."]);
}

// ── D · the error lines + busy ───────────────────────────────────────────────────────────────────────────────────────
{
  const wrong = render("signin wrong password", { view: "signin", errors: { password: E.wrongPassword } });
  // LG1 REPIN: "Wrong login or password." (was "Wrong email or password.") — the field takes a name or an email
  check("wrong password: the line under Password, nothing else on it", text(wrong.match(/<p class="hl-auth-err" id="hl-auth-err-password"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), "Wrong login or password.");
  check("wrong password: the input aria-invalid + described-by", /<input(?=[^>]*name="password")(?=[^>]*aria-invalid="true")(?=[^>]*aria-describedby="hl-auth-err-password")[^>]*>/.test(wrong), true);
  check("wrong password: the line sits after its field, before the button", (() => {
    const f = wrong.match(/<form[^>]*>([\s\S]*?)<\/form>/)?.[1] ?? "";
    return f.indexOf(`name="password"`) < f.indexOf(`id="hl-auth-err-password"`) && f.indexOf(`id="hl-auth-err-password"`) < f.indexOf(`type="submit"`);
  })(), true);
  const only = render("signin invite only", { view: "signin", errors: { email: E.inviteOnly } });
  check("no account: \"Invite only.\" under Email", text(only.match(/id="hl-auth-err-email"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), "Invite only.");
  const exp = render("signin expired link", { view: "signin", errors: { email: E.linkExpired } });
  check("expired link (an admin-sent one): its line under Email", text(exp.match(/id="hl-auth-err-email"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), E.linkExpired);
  // EM1 REPIN: the invite view's three lines (code / email taken / its password) → the forgot view's and the new password's
  const fbad = render("forgot bad email", { view: "forgot", errors: { email: E.badEmail } });
  check("forgot: a bad address under its Email", text(fbad.match(/id="hl-auth-err-email"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), E.badEmail);
  const ftoo = render("forgot too many", { view: "forgot", errors: { email: E.tooMany } });
  check("forgot: the rate limit under its Email", text(ftoo.match(/id="hl-auth-err-email"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), E.tooMany);
  const short = renderPw("reset short password", { mode: "reset", errors: { newPassword: E.shortPassword } });
  check("short password: under the new password", text(short.match(/id="hl-auth-err-newPassword"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), "Use at least 6 characters.");
  check("one error line per render, role alert", [wrong, only, exp, fbad, ftoo, short].map((x) => [count(x, 'class="hl-auth-err"'), count(x, 'role="alert"')]), Array(6).fill([1, 1]));
  // EM1 REPIN: inviteInvalid / emailTaken / needCode gone with U7's invite view; linkExpired no longer says "with your password"
  // (an invited person has none yet — a new link is the way back); four lines for /welcome and /reset
  // LG1 REPIN: wrongPassword "Wrong login or password.", needEmail "Enter your email or name." (the login field takes either)
  check("the error strings (the slice's wording, NOTES.md; 2026-10-13 without the link; EM1; LG1)", E, {
    wrongPassword: "Wrong login or password.",
    inviteOnly: "Invite only.",
    linkExpired: "That link has expired or was already used. Sign in, or ask for a new link.",
    deactivated: "This account is deactivated — ask your admin to restore it.",
    needEmail: "Enter your email or name.",
    badEmail: "Enter a valid email.",
    needPassword: "Enter your password.",
    shortPassword: "Use at least 6 characters.",
    tooMany: "Too many tries. Wait a minute, then try again.",
    offline: "Could not reach the server. Try again.",
    needName: "Enter your name.",
    badName: "Your name is 1–40 characters.",
    mismatch: "The two passwords differ.",
    samePassword: "Use a password different from the old one.",
  });
  const busy = render("signin busy", { view: "signin", busy: "password", email: "a@b.co" });
  check("busy: the Sign in button dims (.busy, aria-busy), the same text", [/class="hl-auth-btn pri busy"[^>]*aria-busy="true"[^>]*>Sign in</.test(busy)], [true]);
  // EM1 REPIN: the second control is the forgot link now (was the switch button)
  check("busy: every input readOnly, every other control aria-disabled", [count(busy.toLowerCase(), "readonly"), count(busy, "<input"), count(busy, 'aria-disabled="true"'), count(busy, "<button")], [2, 2, 2, 2]);
  const idle = render("signin idle", { view: "signin" });
  check("idle: nothing locked", [count(idle.toLowerCase(), "readonly"), count(idle, "aria-disabled"), count(idle, "aria-busy")], [0, 0, 0]);
  const fbusy = render("forgot busy", { view: "forgot", busy: "forgot" });
  check("busy forgot: Send the link dims, its one input locked, the way back aria-disabled", [/class="hl-auth-btn pri busy"[^>]*aria-busy="true"[^>]*>Send the link</.test(fbusy), count(fbusy.toLowerCase(), "readonly"), count(fbusy, 'aria-disabled="true"')], [true, 1, 2]);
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
    L({ code: "same_password", message: "New password should be different from the old password." }),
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
    E.wrongPassword, E.wrongPassword, E.inviteOnly, E.inviteOnly, E.inviteOnly, E.samePassword,
    E.badEmail, E.badEmail, E.shortPassword, E.tooMany, E.tooMany, E.tooMany, E.tooMany, E.linkExpired, E.linkExpired, E.offline,
    "A true sentence from the service.", E.offline,
  ]);
  const F = copy.errorField;
  // EM1 REPIN: the invite path → forgot / welcome / reset
  check("errorField per path", [
    F("password", E.wrongPassword), F("password", E.needPassword), F("password", E.tooMany), F("password", E.inviteOnly),
    F("forgot", E.badEmail), F("forgot", E.tooMany),
    F("welcome", E.needName), F("welcome", E.badName), F("welcome", E.shortPassword), F("welcome", E.mismatch), F("welcome", E.offline),
    F("reset", E.needPassword), F("reset", E.mismatch), F("reset", E.samePassword),
  ], ["password", "password", "email", "email", "email", "email", "name", "name", "newPassword", "repeatPassword", "newPassword", "newPassword", "repeatPassword", "newPassword"]);
  const land = (q: string, hash = "") => copy.landingError(new URLSearchParams(q), hash);
  check("landingError", [
    land(""), land("error=link"), land("error=auth"), land("error=deactivated"),
    land("error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"),
    land("", "#error=access_denied&error_code=otp_expired"), land("view=invite"),
  ], [null, E.linkExpired, E.linkExpired, E.deactivated, E.linkExpired, E.linkExpired, null]);
  check("safeNext: same-site paths only, default the Feed", [
    copy.safeNext(null), copy.safeNext(""), copy.safeNext("/feed"), copy.safeNext("/runs/abc?x=1"), copy.safeNext("//evil.example"),
    copy.safeNext("https://evil.example"), copy.safeNext("/\\evil.example"), copy.safeNext("feed"),
  ], ["/trending", "/trending", "/feed", "/runs/abc?x=1", "/trending", "/trending", "/trending", "/trending"]);
  // EM1 REPIN: U7's ?view=invite is gone (→ signin); ?view=forgot is the recovery email
  check("viewFromParam: signin unless forgot (an old ?view=invite → signin)", ["forgot", "invite", "signin", "sent", null, "x"].map((v) => copy.viewFromParam(v)), ["forgot", "signin", "signin", "signin", "signin", "signin"]);
  check("looksLikeEmail", ["a@b.co", " daniel@clients.realstagram.ai ", "daniel", "a@b", "a b@c.de", ""].map((v) => copy.looksLikeEmail(v)), [true, true, false, false, false, false]);
  const redirectOf = () => {
    try { SignupPage(); return "no redirect"; }
    catch (e) { const d = String((e as { digest?: string }).digest ?? e); return d.split(";")[2] ?? d; }
  };
  // EM1 REPIN: /signup → /login, an old invite link's code dropped (U7's invite view is gone)
  check("/signup → /login (U7's invite view gone)", redirectOf(), "/login");

  // EM1: the new rules
  check("newPasswordLine: empty, short, the two differ, fine", [copy.newPasswordLine("", ""), copy.newPasswordLine("12345", "12345"), copy.newPasswordLine("secret1", "secret2"), copy.newPasswordLine("secret1", "secret1")],
    [E.needPassword, E.shortPassword, E.mismatch, null]);
  check("welcomeNameOf: folded; empty / over 40 → the line", [copy.welcomeNameOf("  Mia   K. "), copy.welcomeNameOf("  "), copy.welcomeNameOf("x".repeat(41)), copy.welcomeNameOf("x".repeat(40))],
    [{ name: "Mia K." }, { line: E.needName }, { line: E.badName }, { name: "x".repeat(40) }]);
  check("landingNextOf: invite → /welcome, recovery → /reset, anything else → the Feed", ["invite", "recovery", "magiclink", "signup", null].map((t) => copy.landingNextOf(t)), ["/welcome", "/reset", "/trending", "/trending", "/trending"]);
  const HL = copy.hashLanding;
  const tok = "#access_token=AT&expires_at=1&expires_in=3600&refresh_token=RT&token_type=bearer";
  check("hashLanding: the tokens + next from the query (same-site only); none → by the link's type; an error / no tokens → /login?error=link", [
    HL(`${tok}&type=invite`, "/welcome"), HL(`${tok}&type=invite`, null), HL(`${tok}&type=recovery`, ""), HL(`${tok}&type=magiclink`, "/feed"), HL(`${tok}&type=invite`, "//evil.example"),
    HL("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid", "/welcome"), HL("", "/welcome"), HL("#access_token=AT", "/feed"),
  ], [
    { tokens: { access_token: "AT", refresh_token: "RT" }, next: "/welcome" }, { tokens: { access_token: "AT", refresh_token: "RT" }, next: "/welcome" },
    { tokens: { access_token: "AT", refresh_token: "RT" }, next: "/reset" }, { tokens: { access_token: "AT", refresh_token: "RT" }, next: "/feed" },
    { tokens: { access_token: "AT", refresh_token: "RT" }, next: "/trending" },
    { go: "/login?error=link" }, { go: "/login?error=link" }, { go: "/login?error=link" },
  ]);
  check("strayLandingOf: a #fragment session on /login → /auth/confirm with it; an error fragment or none → null",
    [copy.strayLandingOf(`${tok}&type=invite`), copy.strayLandingOf("#error=access_denied"), copy.strayLandingOf("")], [`/auth/confirm${tok}&type=invite`, null, null]);
}

// ── G · EM1: /welcome · /reset · /auth/confirm ───────────────────────────────────────────────────────────────────────
{
  const w = renderPw("welcome", { mode: "welcome", name: "Mia K." });
  check("welcome: the strings, in order (the title names the brand)", leaves(w), ["Welcome to Realstagram", "Set a password to sign in with next time.", "Your name", "Password", "Repeat the password", "Save and continue", "Later"]);
  check("welcome: the name prefilled; two new-password inputs; the login for the password manager (hidden, readOnly)", [
    /<input type="text"[^>]*autoComplete="name"[^>]*name="name" value="Mia K\."\/>/.test(w), count(w, 'autoComplete="new-password"'),
    /<input type="email" autoComplete="username" readOnly="" hidden="" name="username" value="mia@example.com"\/>/.test(w),
  ], [true, 2, true]);
  check("welcome: one form, one submit (Save and continue), Later a secondary button outside it", [count(w, "<form"), count(w, 'type="submit"'), /<\/form><button type="button" class="hl-auth-btn sec" data-auth-later="true">Later<\/button>/.test(w)], [1, 1, true]);
  const wb = renderPw("welcome busy", { mode: "welcome", name: "Mia", busy: true });
  check("welcome busy: Save dims, every input readOnly (+ the hidden login), Later aria-disabled", [/class="hl-auth-btn pri create busy"[^>]*aria-busy="true"/.test(wb), count(wb.toLowerCase(), "readonly"), /aria-disabled="true" data-auth-later/.test(wb)], [true, 4, true]);
  const we = renderPw("welcome errors", { mode: "welcome", errors: { name: E.needName } });
  check("welcome: the name's line under the name", text(we.match(/id="hl-auth-err-name"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), E.needName);
  const rm = renderPw("welcome mismatch", { mode: "welcome", name: "Mia", errors: { repeatPassword: E.mismatch } });
  check("welcome: the two passwords differ → the line under Repeat", text(rm.match(/id="hl-auth-err-repeatPassword"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ""), E.mismatch);
  const r = renderPw("reset", { mode: "reset" });
  check("reset: the strings, in order (the login named; no name field, no Later)", leaves(r), ["Set a new password", "For mia@example.com.", "New password", "Repeat the password", "Save the password"]);
  check("reset: no name field, no Later; one submit", [/name="name"/.test(r), /data-auth-later/.test(r), count(r, 'type="submit"')], [false, false, 1]);
  check("reset without a login: the plain sub", leaves(renderPw("reset no email", { mode: "reset", email: "" }))[1], "For this login.");
  const c = renderToStaticMarkup(h(ConfirmView as never, {} as never));
  RENDERS.push({ name: "confirm", html: c });
  // AU1 REPIN: the chrome is the strip's wordmark once (was 2 — the desktop + phone placements) + the mark large, decorative
  // (the title is the h1)
  check("confirm: the title alone (no form, no button), the chrome", [leaves(c), count(c, "<form"), count(c, "<button"), count(c, 'class="hl-auth-mark"'), count(c, '<div class="hl-auth-logo" aria-hidden="true">'), count(c, "<h1")],
    [["Signing you in", "One moment."], 0, 0, 1, 1, 1]);

  const { readFileSync, existsSync } = await import("node:fs");
  const ROOT = new URL("..", import.meta.url).pathname;
  const src = (p: string) => readFileSync(ROOT + p, "utf8");
  check("the pages: /welcome and /reset are signed-in pages outside the app shell (PasswordPage, a session or /login); /auth/confirm public (AuthConfirm)", [
    // EM2 REPIN (2026-11-05): + sent (/welcome?sent=1 — the first sign-in with a first password)
    /<PasswordPage mode="welcome" email=\{who\.email\} name=\{who\.name\} sent=\{sent\} \/>/.test(src("src/app/welcome/page.tsx")) && /if \(!who\) redirect\("\/login"\);/.test(src("src/app/welcome/page.tsx")) &&
      /const sent = \(await searchParams\)\.sent === "1";/.test(src("src/app/welcome/page.tsx")),
    /<PasswordPage mode="reset" email=\{who\.email\} \/>/.test(src("src/app/reset/page.tsx")) && /if \(!who\) redirect\("\/login"\);/.test(src("src/app/reset/page.tsx")),
    /<AuthConfirm \/>/.test(src("src/app/auth/confirm/page.tsx")),
    existsSync(ROOT + "src/app/(app)/welcome") || existsSync(ROOT + "src/app/(app)/reset"),
  ], [true, true, true, false]);
  const pp = src("src/components/auth/PasswordPage.tsx");
  check("PasswordPage: updateUser({ password, data: { display_name } }) on /welcome, ({ password }) on /reset; then the Feed",
    /createClient\(\)\.auth\.updateUser\(displayName \? \{ password, data: \{ display_name: displayName \} \} : \{ password \}\)/.test(pp) && /router\.push\(HOME_HREF\);/.test(pp), true);
  const ap = src("src/components/auth/AuthPage.tsx");
  // LG1 REPIN (2026-11-05): Forgot posts { login } to POST /api/auth/forgot (the server resolves the login and asks Supabase);
  // the browser's own resetPasswordForEmail stays only in the first sign-in's branch (EM2 — below)
  const reset = ap.slice(ap.indexOf("function sendReset()"), ap.indexOf("return (", ap.indexOf("function sendReset()")));
  check("AuthPage: Forgot posts { login } to /api/auth/forgot (no browser resetPasswordForEmail there), then the neutral line; no /auth/invite, no create()",
    /await postAuth<ForgotAnswer>\("\/api\/auth\/forgot", \{ login \}\);\n      setSent\(true\);/.test(reset) && !/resetPasswordForEmail|createClient\(\)/.test(reset) &&
      !/fetch\("\/auth\/invite"|function create\(/.test(ap), true);
  const cb = src("src/app/auth/callback/route.ts");
  check("the callback: code / token_hash as before (a failure → /login?error=link); an error in the query → /login?error=link; neither → /auth/confirm?next= (the #fragment rides along)",
    /if \(!error\) return NextResponse\.redirect\(`\$\{base\}\$\{next\}`\);\n    return NextResponse\.redirect\(`\$\{base\}\/login\?error=link`\);/.test(cb) &&
      /if \(searchParams\.get\("error"\) \|\| searchParams\.get\("error_code"\)\) return NextResponse\.redirect\(`\$\{base\}\/login\?error=link`\);/.test(cb) &&
      /return NextResponse\.redirect\(`\$\{base\}\/auth\/confirm\?next=\$\{encodeURIComponent\(next\)\}`\);/.test(cb), true);
  const ac = src("src/components/auth/AuthConfirm.tsx");
  check("AuthConfirm: hashLanding, the fragment out of the address bar BEFORE setSession, once per page",
    /hashLanding\(window\.location\.hash/.test(ac) && ac.indexOf("history.replaceState") < ac.indexOf(".auth.setSession(") && /if \(ran\.current\) return;/.test(ac), true);
  check("U7's /auth/invite route is gone", existsSync(ROOT + "src/app/auth/invite/route.ts"), false);

  // ── EM2 (2026-11-05): the first sign-in with a first password ──
  const FS = copy.firstSignInNext;
  check("firstSignInNext: user_metadata.first_password === true → /welcome?sent=1; false / missing / a string / no user → the Feed", [
    FS({ user_metadata: { first_password: true } }), FS({ user_metadata: { first_password: false } }), FS({ user_metadata: {} }), FS({ user_metadata: { first_password: "true" } }),
    FS({ user_metadata: null }), FS({}), FS(null), FS(undefined),
  ], ["/welcome?sent=1", "/trending", "/trending", "/trending", "/trending", "/trending", "/trending", "/trending"]);
  check("the WELCOME_SENT constant", copy.WELCOME_SENT, "/welcome?sent=1");
  const ws = renderPw("welcome sent", { mode: "welcome", name: "Nina", sent: true, email: "nina@example.com" });
  check("welcome sent: the sub names the address — \"We emailed <email> a link to choose your own password. You can also set it right here.\"; the title, the name, the fields, Later as before",
    leaves(ws), ["Welcome to Realstagram", "We emailed nina@example.com a link to choose your own password. You can also set it right here.", "Your name", "Password", "Repeat the password", "Save and continue", "Later"]);
  check("welcome sent: the words (authCopy.welcome.sentSub)", copy.AUTH_COPY.welcome.sentSub("a@b.co"), "We emailed a@b.co a link to choose your own password. You can also set it right here.");
  check("welcome without sent (the old links): the sub as before", leaves(renderPw("welcome not sent", { mode: "welcome", name: "Nina", sent: false }))[1], "Set a password to sign in with next time.");
  check("PasswordPage passes sent through to the view", /sent = false \}: \{ mode: "welcome" \| "reset"; email: string; name\?: string; sent\?: boolean \}/.test(pp) && /sent=\{sent\}/.test(pp), true);
  const sign = ap.slice(ap.indexOf("function passwordSignIn()"), ap.indexOf("function sendReset()"));
  const firstBlock = sign.slice(sign.indexOf("if (next === WELCOME_SENT) {"), sign.indexOf("router.push(next);"));
  // LG1 REPIN (2026-11-05): the sign-in is the server's (POST /api/auth/sign-in answers { ok, email, first } — `first` is
  // firstSignInNext on the server); the EM2 branch as before, on the address the route answered
  check("AuthPage: after POST /api/auth/sign-in, `first` (the route's firstSignInNext); ONLY on the first sign-in: resetPasswordForEmail(to, → the callback → /reset) then updateUser({ data: { first_password: false } }) — each best effort (caught, console.warn); then router.push(next)", [
    /const \{ email: to, first \} = await postAuth<SignInAnswer>\("\/api\/auth\/sign-in", \{ login, password \}\);\n      const next = first \? WELCOME_SENT : HOME_HREF;\n      if \(next === WELCOME_SENT\) \{/.test(sign),
    /\.resetPasswordForEmail\(to, \{ redirectTo: `\$\{window\.location\.origin\}\/auth\/callback\?next=\/reset` \}\)/.test(firstBlock),
    /\.updateUser\(\{ data: \{ first_password: false \} \}\)/.test(firstBlock),
    firstBlock.indexOf(".resetPasswordForEmail(") < firstBlock.indexOf(".updateUser("),
    (firstBlock.match(/\.catch\(/g) ?? []).length === 2 && (firstBlock.match(/console\.warn\(/g) ?? []).length >= 2 && !/throw/.test(firstBlock),
    (sign.match(/resetPasswordForEmail\(/g) ?? []).length === 1 && (sign.match(/updateUser\(/g) ?? []).length === 1,
    sign.indexOf("router.push(next);") > sign.indexOf("if (next === WELCOME_SENT) {"),
  ], [true, true, true, true, true, true, true]);
}

// ── L · LG1 (2026-11-05): sign in by name — the server resolves; the page posts ─────────────────────────────────────────
{
  const AU = await import("@/lib/auth");
  const D = AU.CLIENT_EMAIL_DOMAIN;
  // the lookup: profiles.username → that person's auth email (lib/loginLookup.usernameEmail on the server) — a fake here
  const PEOPLE: Record<string, string> = { daniel: "daniel.bartolic@gmail.example", andrei: "andrei.k@gmail.example", rhein: "rhein@gmail.example" };
  const asked: string[] = [];
  const lookup = async (name: string) => {
    asked.push(name);
    return PEOPLE[name] ?? null;
  };
  const R = (v: string) => AU.resolveLoginEmailWith(v, lookup);
  const got = [await R("andrei"), await R("ANDREI"), await R("  rhein  "), await R("Mia@Example.com"), await R("  zoe@gmail.example "), await R("admin"), await R("Poctest")];
  check("L resolveLoginEmailWith: a username found → its person's email (case folded, trimmed); an email as typed (trimmed, its case kept); not found → <name>@<client domain> (the synthetic logins)",
    got, ["andrei.k@gmail.example", "andrei.k@gmail.example", "rhein@gmail.example", "Mia@Example.com", "zoe@gmail.example", `admin@${D}`, `poctest@${D}`]);
  check("L the lookup is asked the folded name, never for an email", asked, ["andrei", "andrei", "rhein", "admin", "poctest"]);
  asked.length = 0;
  const odd = [await R("a b"), await R("x"), await R("Ünï"), await R("")];
  check("L not a username's shape (a space, one letter, accents, empty) → the fallback, the lookup never asked", [odd, asked], [[`a b@${D}`, `x@${D}`, `ünï@${D}`, `@${D}`], []]);
  check("L the old resolveLoginEmail stays for its readers (the brand golden)", [AU.resolveLoginEmail("Alice"), AU.resolveLoginEmail(" a@b.co ")], [`alice@${D}`, "a@b.co"]);

  const { readFileSync } = await import("node:fs");
  const ROOT = new URL("..", import.meta.url).pathname;
  const ap = readFileSync(ROOT + "src/components/auth/AuthPage.tsx", "utf8");
  const code = ap.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
  const sign = ap.slice(ap.indexOf("function passwordSignIn()"), ap.indexOf("function sendReset()"));
  const post = ap.slice(ap.indexOf("async function postAuth<T>("), ap.indexOf("export default function AuthPage"));
  check("L the page's requests: sign in → POST /api/auth/sign-in { login, password }, Forgot → POST /api/auth/forgot { login }; same-origin JSON (credentials, no-store)", [
    /postAuth<SignInAnswer>\("\/api\/auth\/sign-in", \{ login, password \}\)/.test(sign),
    /postAuth<ForgotAnswer>\("\/api\/auth\/forgot", \{ login \}\)/.test(ap),
    /method: "POST",\n    credentials: "same-origin",\n    cache: "no-store",\n    headers: \{ "Content-Type": "application\/json" \},\n    body: JSON\.stringify\(body\),/.test(post),
  ], [true, true, true]);
  check("L AuthPage never signs in from the browser and resolves nothing itself: no signInWithPassword, no addressOf / resolveLoginEmail / USERNAME_RE / looksLikeEmail; the client checks only that the login is not empty",
    [/signInWithPassword/.test(code), /addressOf|resolveLoginEmail|USERNAME_RE|looksLikeEmail|@\/lib\/auth"/.test(code),
      (ap.match(/const login = email\.trim\(\);\n    if \(!login\) return setErrors\(\{ email: AUTH_ERRORS\.needEmail \}\);/g) ?? []).length, /AUTH_ERRORS\.badEmail/.test(code)],
    [false, false, 2, false]);
  check("L a route's refusal → RouteFailure (its status, its words; a 401 → code invalid_credentials) → authErrorLine",
    /throw new RouteFailure\(res\.status, res\.status === 401 \? "invalid_credentials" : null, typeof data\?\.error === "string" \? data\.error : ""\);/.test(post) && /class RouteFailure extends Error/.test(ap), true);
  const L = copy.authErrorLine;
  const F = copy.errorField;
  const wrong = L({ status: 401, code: "invalid_credentials", message: "Wrong login or password." });
  check("L the routes' answers as lines: 401 → \"Wrong login or password.\" under Password; 429 → Too many tries; 503 / no answer → Could not reach the server; 400 → the route's words; a network failure → offline", [
    wrong, F("password", wrong), L({ status: 429, code: null, message: E.tooMany }), L({ status: 503, code: null, message: E.offline }), L({ status: 500, code: null, message: "" }),
    L({ status: 400, code: null, message: E.needEmail }), F("password", E.needEmail), L(new TypeError("Failed to fetch")), F("forgot", L({ status: 429, code: null, message: E.tooMany })),
  ], ["Wrong login or password.", "password", E.tooMany, E.offline, E.offline, "Enter your email or name.", "email", E.offline, "email"]);
  const nm = render("signin by name", { view: "signin", email: "andrei" });
  check("L signin: a name typed stays in the Login field (type email + noValidate: the browser never refuses it), username autocomplete",
    /<input type="email"[^>]*autoComplete="username"[^>]*name="email" value="andrei"\/>/.test(nm) && /<span class="l">Login<\/span>/.test(nm), true);
  const fn = render("forgot by name", { view: "forgot", email: "andrei", sent: true });
  check("L forgot: the Login field takes a name too; the neutral line as for an address", [/name="email" value="andrei"/.test(fn), text(fn.match(/data-auth-sent="true">([\s\S]*?)<\/p>/)?.[1] ?? "")],
    [true, "If that login has a mailbox, the email is on its way."]);
  check("L the answers' types live in authCopy (the routes and the page share them)", [/export type SignInAnswer = \{ ok: true; email: string; first: boolean \};/.test(readFileSync(ROOT + "src/components/auth/authCopy.ts", "utf8")),
    /export type ForgotAnswer = \{ ok: true \};/.test(readFileSync(ROOT + "src/components/auth/authCopy.ts", "utf8"))], [true, true]);
}

// ── F · every render ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  check("no host name in any string", RENDERS.filter((r) => /atlas|openrouter|runpod|supabase/i.test(text(r.html))).map((r) => r.name), []);
  check("no price, no percentage, no spinner glyph", RENDERS.filter((r) => /\$|%|…|⟳|spinner/i.test(text(r.html))).map((r) => r.name), []);

  // ── AU1 (2026-11-08): the same chrome on every view, no picture anywhere ──
  check("AU1 every render: no <img>, no url( (the auth pages request no image)", RENDERS.filter((r) => /<img|url\(|auth-wall/i.test(r.html)).map((r) => r.name), []);
  check("AU1 every render: the field once (the chevron), the veil once, the strip once, the stack once with the mark large first, one <main>, one h1",
    RENDERS.filter((r) => ![
      count(r.html, '<div class="hl-auth-amb" aria-hidden="true"><svg width="900" height="900"'), count(r.html, '<div class="hl-auth-veil"'), count(r.html, '<header class="hl-auth-strip">'),
      count(r.html, '<div class="hl-auth-stack"><h1 class="hl-auth-logo">') + count(r.html, '<div class="hl-auth-stack"><div class="hl-auth-logo" aria-hidden="true">'), count(r.html, "<main"), count(r.html, "<h1"),
    ].every((n) => n === 1)).map((r) => r.name), []);
  check("AU1 the mark large is the h1 on sign in only; every other view has its title as the h1 and the mark as decoration",
    RENDERS.map((r) => [r.name, r.html.includes('<h1 class="hl-auth-logo">')]).filter(([n, isH1]) => isH1 !== /^signin/.test(String(n))).map(([n]) => n), []);
  check("AU1 every input is an underline row (the label wraps the small caps + the input; no other field markup)",
    RENDERS.filter((r) => count(r.html, "<input") - count(r.html, 'hidden=""') !== count(r.html, '<label class="hl-auth-f"><span class="l">')).map((r) => r.name), []);

  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/components/auth/auth.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const flat = css.replace(/\s+/g, " ");
  const phone = flat.slice(flat.indexOf("@media (max-width:700px)"));
  check("AU1 auth.css: the field — the paper + one radial of its grey, the chevron blurred (70) at min(70vw, 780px), lifted 56 %; light and dark from tokens (paper #f6f6f9 / #0b0b0f, glow .165 / .3, veil .28 / .18 — dark on html[data-theme]); no url(", [
    /\.hl-auth\{--au-paper:#f6f6f9;--au-mono:rgba\(0,0,0,\.055\);--au-glow:\.165;--au-veil:rgba\(246,246,249,\.28\)\}/.test(flat),
    /html\[data-theme="dark"\] \.hl-auth\{--au-paper:#0b0b0f;--au-mono:rgba\(255,255,255,\.07\);--au-glow:\.3;--au-veil:rgba\(10,10,14,\.18\)\}/.test(flat),
    /\.hl-auth-amb\{[^}]*background:var\(--au-paper\) radial-gradient\(70% 80% at 30% 20%,var\(--au-mono\),transparent 72%\)/.test(flat),
    /\.hl-auth-amb svg\{[^}]*width:min\(70vw,780px\);[^}]*transform:translate\(-50%,-56%\);[^}]*color:var\(--m-ink\);opacity:var\(--au-glow\);filter:blur\(70px\)/.test(flat),
    /\.hl-auth-veil\{[^}]*background:var\(--au-veil\)/.test(flat), /url\(/.test(flat),
  ], [true, true, true, true, true, false]);
  check("AU1 auth.css: the strip (48 + the notch's inset, --m-glass, blur 30 saturate 1.8 — -webkit- first, the hairline under it); the row's line --m-edge-2 → --m-ink on focus (no ring); the button 40 radius 6 13 px 600", [
    /\.hl-auth-strip\{[^}]*height:calc\(48px \+ env\(safe-area-inset-top\)\);[^}]*background:var\(--m-glass\);-webkit-backdrop-filter:blur\(30px\) saturate\(1\.8\);backdrop-filter:blur\(30px\) saturate\(1\.8\); box-shadow:inset 0 -1px 0 var\(--m-edge\)\}/.test(flat),
    /\.hl-auth-f\{[^}]*padding-bottom:10px;border-bottom:1px solid var\(--m-edge-2\)/.test(flat), /\.hl-auth-f:focus-within\{border-bottom-color:var\(--m-ink\)\}/.test(flat),
    /\.hl-auth-f input\{[^}]*background:transparent;box-shadow:none;[^}]*outline:none\}/.test(flat),
    /\.hl-auth-btn\{[^}]*width:100%;height:40px;[^}]*border-radius:6px;[^}]*font-size:13px;font-weight:600/.test(flat),
  ], [true, true, true, true, true]);
  check("AU1 auth.css ≤ 700 px: the stack bottom-anchored (margin-top auto) max(36 px, the home indicator's inset) up, 20 px in; the glow at 34 % / 120vw; <main> scrolls (the keyboard)", [
    /\.hl-auth-in\{padding:calc\(72px \+ env\(safe-area-inset-top\)\) max\(20px,env\(safe-area-inset-right\)\) max\(36px,env\(safe-area-inset-bottom\)\) max\(20px,env\(safe-area-inset-left\)\)\}/.test(phone),
    /\.hl-auth-stack\{width:100%;margin:auto 0 0;transform:none;gap:36px\}/.test(phone), /\.hl-auth-amb svg\{top:34%;width:120vw\}/.test(phone),
    /\.hl-auth-logo svg\{width:64px;height:64px\}/.test(phone), /\.hl-auth-f input\{height:22px;font-size:18px\}/.test(phone), /\.hl-auth-btn\{height:48px;font-size:15px\}/.test(phone),
    /\.hl-auth-page\{position:absolute;inset:0;z-index:1;margin:0;overflow-y:auto;/.test(flat), /\.hl-auth-in\{min-height:100%;/.test(flat),
  ], [true, true, true, true, true, true, true, true]);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
