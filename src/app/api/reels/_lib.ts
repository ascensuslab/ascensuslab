// The Reels page's routes, shared bits (RP1, 2026-11-30): the session gate, a JSON body, the answer for a ReelsError.
import { NextResponse } from "next/server";
import { failed } from "@/lib/apiRoute";
import { ReelsError } from "@/lib/reels/server";

export const NO_STORE = { "Cache-Control": "no-store" };
export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function bodyOf(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const v: unknown = await req.json();
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function reelsFail(err: unknown): Response {
  if (err instanceof ReelsError) return json({ error: err.message }, err.status);
  return failed(err);
}
