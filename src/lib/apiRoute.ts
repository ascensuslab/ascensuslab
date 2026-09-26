import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireDevMode } from "@/lib/devModeServer";

// The session routes' shared scaffolding (2026-09-26 cleanup, slice 3). Small,
// explicit pieces — every route still spells out its own order of checks:
//
//   const user = await requireUser();
//   if (!user) return unauthorized();
//
//   const { user, response } = await requireDevModeUser();   // the image routes
//   if (response) return response;
//
//   } catch (err) {
//     return failed(err);
//   }
//
// Not for webhooks/* (signature / token auth) or cron/* (CRON_SECRET).

/** The signed-in user from the session cookie, or null. */
export async function requireUser(): Promise<User | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

/** The 401 every session route answers without a user (the middleware answers the same). */
export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "not signed in" }, { status: 401 });
}

/** An error's message: the Error's own, else String(err). */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The { error } answer, 500 unless a status is given. Pass a string to add a
 * route-specific hint: failed(errorMessage(err) + " — run …sql first").
 */
export function failed(err: unknown, status = 500): NextResponse {
  return NextResponse.json({ error: errorMessage(err) }, { status });
}

/**
 * requireUser + the dev-mode gate (src/lib/devModeServer.ts stays its source),
 * in the order the image routes use: 401 no user, then requireDevMode's 403
 * (dev mode off) or 500 (migration missing).
 */
export async function requireDevModeUser(): Promise<
  { user: User; response: null } | { user: null; response: NextResponse }
> {
  const user = await requireUser();
  if (!user) return { user: null, response: unauthorized() };
  const gate = await requireDevMode(user);
  if (gate) return { user: null, response: gate };
  return { user, response: null };
}
