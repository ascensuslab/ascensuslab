// EM2 (2026-11-05 — docs/TEAM.md "Emails (EM1 … EM4)"): the app's own emails, written. PURE (no env, no I/O — the team golden
// renders them): each → { subject, html, text }. The look is the Supabase templates' (Fable's, EM1): the app icon, the
// letterspaced wordmark, a title, one or two sentences, a near-black button, the footer; inline styles; a 480 px card on the
// warm ground #f3efeb; text #1b1917 / #4a4540 / #7a746e. Every value is HTML-escaped (a name "<b>x" comes out as text).
//   accessEmail   a new login with no team: "You have access" — the login and the FIRST password, the Sign in button; the
//                 person chooses their own password through the link Supabase sends on their first sign-in
//   teamEmail     a login that already signs in: "You're on the team" — the team's name, the login, no password; the
//                 Forgot link
//   inviteEmail   EM4 (2026-11-09 — Daniel: "even if they dont have an account they should be able to just add email and they
//                 will recieve an email invitation to the team and in the email they will get a password"): a login made FOR
//                 a team seat: "You're invited" — who added them, the team, the login and the FIRST password, Sign in
// The team's name equal to the brand's (trimmed, case-blind) → the sentence drops " on <brand>" (no "Ascensus Lab on
// Ascensus Lab") — teamEmail and inviteEmail alike.
// mail.ts sends them (teamStore.makeLogin the first — `npm run login:make`; teamStore.addByEmail the second for a login that
// exists and the third for an address with no login yet).

/** what the templates need of the brand (BRAND: the name, the app's final host) */
export type MailBrand = { name: string; appUrl: string };
export type Written = { subject: string; html: string; text: string };

/** text → HTML (the five characters) */
export const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** a subject is one line */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
const noSlash = (s: string) => s.replace(/\/+$/, "");
/** "www.ascensuslab.com" — the footer's link text */
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url.replace(/^[a-z]+:\/\//i, "").split("/")[0];
  }
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

/** the card around a body (the recovery template's frame, byte for byte where it is the same) */
function frame(brand: MailBrand, title: string, body: string): string {
  const app = escapeHtml(noSlash(brand.appUrl));
  const name = escapeHtml(brand.name);
  return [
    `<!doctype html><html><body style="margin:0;padding:0;background:#f3efeb">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3efeb;padding:40px 16px"><tr><td align="center">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e6e0da;border-radius:14px">`,
    `<tr><td style="padding:36px 36px 28px;font-family:${FONT};color:#1b1917;text-align:center">`,
    `<img src="${app}/brand/app-icon.png" width="40" height="40" alt="" style="display:block;border-radius:10px;margin:0 auto 14px"><div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#7a746e;margin-bottom:22px">${name}</div>`,
    `<h1 style="margin:0 0 10px;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-0.01em">${escapeHtml(title)}</h1>`,
    body,
    `</td></tr></table>`,
    `<p style="margin:18px 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:#9a938c">${name} &middot; <a href="${app}" style="color:#9a938c;text-decoration:none">${escapeHtml(hostOf(brand.appUrl))}</a></p>`,
    `</td></tr></table></body></html>`,
  ].join("\n");
}

const para = (html: string, last = false) => `<p style="margin:0 0 ${last ? 26 : 18}px;font-size:15px;line-height:23px;color:#4a4540">${html}</p>`;
const button = (label: string, href: string) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:#1b1917;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;line-height:20px;padding:12px 22px;border-radius:10px">${escapeHtml(label)}</a>`;
const small = (html: string) => `<p style="margin:18px 0 0;font-size:13px;line-height:20px;color:#7a746e">${html}</p>`;

/** the two-row block: Login · First password (monospace, selectable, 15 px, letter-spaced) */
function credentials(email: string, password: string): string {
  const label = `padding:10px 14px;font-size:12px;line-height:18px;color:#7a746e;text-align:left;white-space:nowrap;vertical-align:middle`;
  const value = `padding:10px 14px;font-family:${MONO};font-size:15px;line-height:20px;letter-spacing:0.06em;color:#1b1917;text-align:left;word-break:break-all;-webkit-user-select:all;user-select:all;vertical-align:middle`;
  return [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;background:#f7f4f1;border:1px solid #e6e0da;border-radius:10px">`,
    `<tr><td style="${label};border-bottom:1px solid #e6e0da"><b style="font-weight:600;color:#4a4540">Login</b></td><td style="${value};border-bottom:1px solid #e6e0da">${escapeHtml(email)}</td></tr>`,
    `<tr><td style="${label}"><b style="font-weight:600;color:#4a4540">First password</b></td><td style="${value}">${escapeHtml(password)}</td></tr>`,
    `</table>`,
  ].join("\n");
}

const footerText = (brand: MailBrand) => `—\n${brand.name} · ${hostOf(brand.appUrl)}`;

/** EM4: " on <brand>" after the team's name — "" when the two names are the same (trimmed, case-blind) */
const onBrand = (teamName: string, brand: MailBrand): string => (teamName.trim().toLowerCase() === brand.name.trim().toLowerCase() ? "" : ` on ${brand.name}`);
/** the team's name in a sentence, bold */
const teamBold = (teamName: string) => `<b style="font-weight:600;color:#1b1917">${escapeHtml(teamName)}</b>`;

/** the "your login + first password" email — a login made for the person (EM3: teamStore.makeLogin, run internally) */
export function accessEmail(p: { brand: MailBrand; name: string; email: string; password: string; loginUrl: string }): Written {
  const title = "You have access";
  const html = frame(
    p.brand,
    title,
    [
      para(`Hi ${escapeHtml(p.name)}, ${escapeHtml(p.brand.name)} is ready for you. Sign in with:`),
      credentials(p.email, p.password),
      button("Sign in", p.loginUrl),
      small("After your first sign-in we email you a link to choose your own password."),
    ].join("\n"),
  );
  const text = [
    title,
    "",
    `Hi ${p.name}, ${p.brand.name} is ready for you. Sign in with:`,
    "",
    `Login: ${p.email}`,
    `First password: ${p.password}`,
    "",
    `Sign in: ${p.loginUrl}`,
    "",
    "After your first sign-in we email you a link to choose your own password.",
    "",
    footerText(p.brand),
  ].join("\n");
  return { subject: oneLine(`Your ${p.brand.name} login`), html, text };
}

/** the "you're on the team" email — a login that already exists got a seat (teamStore.addByEmail — the box); no password */
export function teamEmail(p: { brand: MailBrand; name: string; email: string; teamName: string; loginUrl: string; forgotUrl: string }): Written {
  const title = "You're on the team";
  const html = frame(
    p.brand,
    title,
    [
      para(
        `Hi ${escapeHtml(p.name)}, you were added to ${teamBold(p.teamName)}${escapeHtml(onBrand(p.teamName, p.brand))}. ` +
          `Sign in with your login <b style="font-weight:600;color:#1b1917">${escapeHtml(p.email)}</b> and your password &mdash; the team is in your account menu.`,
        true,
      ),
      button("Sign in", p.loginUrl),
      small(`Forgot your password? <a href="${escapeHtml(p.forgotUrl)}" style="color:#7a746e">${escapeHtml(p.forgotUrl)}</a>`),
    ].join("\n"),
  );
  const text = [
    title,
    "",
    `Hi ${p.name}, you were added to ${p.teamName}${onBrand(p.teamName, p.brand)}. Sign in with your login ${p.email} and your password — the team is in your account menu.`,
    "",
    `Sign in: ${p.loginUrl}`,
    "",
    `Forgot your password? ${p.forgotUrl}`,
    "",
    footerText(p.brand),
  ].join("\n");
  return { subject: oneLine(`You're on ${p.teamName}`), html, text };
}

/** EM4 — the invitation: a login made for a team seat (teamStore.addByEmail, an address with no login yet — the Members
 *  box). `by` = who added them (the inviter's name; "" → "you were added to"). The login and the FIRST password, Sign in. */
export function inviteEmail(p: { brand: MailBrand; name: string; email: string; password: string; teamName: string; by?: string | null; loginUrl: string }): Written {
  const title = "You're invited";
  // the seat names are often lower-case ("daniel", "admin") — the sentence gets a capital: "Daniel added you to …"
  const raw = (p.by ?? "").trim();
  const by = raw.charAt(0).toUpperCase() + raw.slice(1);
  const lead = by ? `${by} added you to` : "you were added to";
  const on = onBrand(p.teamName, p.brand);
  const html = frame(
    p.brand,
    title,
    [
      para(`Hi ${escapeHtml(p.name)}, ${escapeHtml(lead)} ${teamBold(p.teamName)}${escapeHtml(on)}. Sign in with:`),
      credentials(p.email, p.password),
      button("Sign in", p.loginUrl),
      small("After your first sign-in we email you a link to choose your own password."),
    ].join("\n"),
  );
  const text = [
    title,
    "",
    `Hi ${p.name}, ${lead} ${p.teamName}${on}. Sign in with:`,
    "",
    `Login: ${p.email}`,
    `First password: ${p.password}`,
    "",
    `Sign in: ${p.loginUrl}`,
    "",
    "After your first sign-in we email you a link to choose your own password.",
    "",
    footerText(p.brand),
  ].join("\n");
  return { subject: oneLine(`You're invited to ${p.teamName}`), html, text };
}
