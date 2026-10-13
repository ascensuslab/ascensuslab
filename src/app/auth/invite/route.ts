import { NextResponse } from "next/server";
import { looksLikeEmail, MIN_PASSWORD } from "@/components/auth/authCopy";

// POST /auth/invite { code, email, password? } — "Create account" (slice U7, 2026-10-12; CHANGES §3 "Behaviour":
// the account is created, then a sign-in link is emailed — the browser sends the link once this answers 200).
// Public: /auth/* is outside the middleware's sign-in gate.
//
// THE INVITE STORE DOES NOT EXIST YET (rule 7 — a schema change; opus5-changes/2026-10-12-hairline/u7/NOTES.md "Stop"):
// there is no table of invite codes, and the auth service has sign-ups off (disable_signup: true). Until Daniel picks
// the store, every code is answered as not valid — which is true: no code has ever been issued. With the store, this
// route claims the code atomically (unused → used by this email), creates the account with the service role
// (auth.admin.createUser, email confirmed, the password if one was given) and answers 200; an existing account → 409
// { error: "email_exists" }.
//   200 { ok: true } · 400 { error: "invite" } (not valid or used) · 409 { error: "email_exists" } · 422 { error: "validation_failed" }

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { code?: unknown; email?: unknown; password?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!code || !looksLikeEmail(email) || (password && password.length < MIN_PASSWORD)) {
    return NextResponse.json({ error: "validation_failed", message: "email" }, { status: 422 });
  }
  return NextResponse.json({ error: "invite" }, { status: 400 });
}
