// The app's own emails (docs/TEAM.md "Emails"). PURE (no env, no I/O — the team golden renders them): each →
// { subject, html, text }. The look matches the Supabase auth templates: the app icon, the letterspaced wordmark, a
// title, one or two sentences, a near-black button, the footer; inline styles; a 480 px card on the warm ground
// #f3efeb; text #1b1917 / #4a4540 / #7a746e. Every value is HTML-escaped (a name "<b>x" comes out as text).
//   accessEmail   a new login with no team: "You have access" — the login and the FIRST password, the Sign in button; the
//                 person chooses their own password through the link Supabase sends on their first sign-in
//   joinEmail     an invite to a team (SR2, 2026-12-15): "You're invited to <team>" — who invited them and as what, a black
//                 "Join the team" button → <APP_URL>/join/<token>, the link's last day. NO password, no login: the join page
//                 asks for them (a new login) or for the person's own password (a login that exists)
// mail.ts sends them (teamStore.makeLogin the first — `npm run login:make`; inviteStore the second — Settings › Team's
// Invite, Resend).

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

/** the "your login + first password" email — a login made for the person (teamStore.makeLogin, run internally) */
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

/** the invitation to a team (inviteStore — Settings › Team's Invite and Resend): who invited them and as what; the black
 *  "Join the team" button → the join link; the day it stops. `by` = the inviter's name ("" / null → "you were added …"),
 *  a lower-case seat name gets a capital. No password and no login anywhere in it. */
export function joinEmail(p: { brand: MailBrand; name: string; teamName: string; by?: string | null; role: "owner" | "manager"; joinUrl: string; until: string }): Written {
  const team = oneLine(p.teamName);
  const title = `You're invited to ${team}`;
  // the seat names are often lower-case ("daniel", "admin") — the sentence gets a capital: "Daniel added you to …"
  const raw = (p.by ?? "").trim();
  const by = raw.charAt(0).toUpperCase() + raw.slice(1);
  const as = p.role === "owner" ? "an owner" : "a manager";
  const sentence = `Hi ${p.name}, ${by ? `${by} added you` : "you were added"} to the team as ${as}.`;
  const last = `The link works once, until ${p.until}. Not expecting this? Ignore the email.`;
  const html = frame(p.brand, title, [para(escapeHtml(sentence), true), button("Join the team", p.joinUrl), small(escapeHtml(last))].join("\n"));
  const text = [title, "", sentence, "", `Join the team: ${p.joinUrl}`, "", last, "", footerText(p.brand)].join("\n");
  const subject = oneLine(`${by ? `${by} invited you` : "You're invited"} to ${team}`);
  return { subject, html, text };
}
