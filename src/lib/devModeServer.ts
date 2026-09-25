import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";

// Dev mode (2026-09-25c, docs: the plan "Dev mode: images off in production").
// The Krea image features are switched off for everyone; an account gets them
// back only when BOTH hold:
//   1. its email is on the allowlist (server-only — this file is never imported
//      by client code; the browser learns `allowed` from /api/account/dev-mode),
//   2. its profiles.dev_mode column is true (phase-ae-dev-mode.sql).
// The image routes call requireDevMode(user) right after their 401 check.

export const DEV_MODE_DEFAULT_ACCOUNTS = [
  "admin@clients.realstagram.ai",
  "daniel@clients.realstagram.ai",
];

export const DEV_MODE_OFF_MESSAGE = "Images are switched off — dev mode only.";
export const DEV_MODE_MIGRATION = "run supabase/phase-ae-dev-mode.sql";

// 42703 = raw Postgres "column does not exist" (what a select naming it gets);
// PGRST204 = PostgREST's schema cache has no such column (what a write gets).
const MISSING_COLUMN = new Set(["42703", "PGRST204"]);

export class DevModeDbError extends Error {
  constructor(message = DEV_MODE_MIGRATION) {
    super(message);
    this.name = "DevModeDbError";
  }
}

/** The allowlist: DEV_MODE_ACCOUNTS (comma-separated) when set, else the built-in two. */
export function devModeAccounts(): string[] {
  const raw = process.env.DEV_MODE_ACCOUNTS;
  const list = raw && raw.trim() ? raw.split(",") : DEV_MODE_DEFAULT_ACCOUNTS;
  return list.map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function devAllowed(email: string | null | undefined): boolean {
  const e = (email ?? "").trim().toLowerCase();
  return !!e && devModeAccounts().includes(e);
}

export function isMissingDevModeColumn(err: { code?: string } | null | undefined): boolean {
  return !!err?.code && MISSING_COLUMN.has(err.code);
}

/**
 * profiles.dev_mode for this user. Fails CLOSED: any read error or a missing
 * row reads as false. The one exception is the missing column — that throws
 * DevModeDbError so the migration is loud, not a silent "off".
 */
export async function readDevMode(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("profiles")
    .select("dev_mode")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    if (isMissingDevModeColumn(error)) throw new DevModeDbError();
    console.error("dev mode lookup failed (reading as off):", error.message);
    return false;
  }
  return (data as { dev_mode?: unknown } | null)?.dev_mode === true;
}

/** Allowlisted AND the column is on. Throws DevModeDbError before the migration. */
export async function devModeOn(user: { id: string; email?: string | null }): Promise<boolean> {
  if (!devAllowed(user.email)) return false;
  return readDevMode(createAdminClient(), user.id);
}

/**
 * The gate for the image routes: null = go on; otherwise the response to return
 * (403 dev mode off, 500 migration missing). Call it right after the 401 check.
 */
export async function requireDevMode(user: {
  id: string;
  email?: string | null;
}): Promise<NextResponse | null> {
  try {
    if (await devModeOn(user)) return null;
  } catch (e) {
    if (e instanceof DevModeDbError) {
      return NextResponse.json({ error: e.message }, { status: 500 });
    }
    // Any other surprise fails closed too.
    console.error("dev mode gate failed (refusing):", e instanceof Error ? e.message : e);
  }
  return NextResponse.json({ error: DEV_MODE_OFF_MESSAGE }, { status: 403 });
}
