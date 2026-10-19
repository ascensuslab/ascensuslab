// Saved — the routes' shared answers (slice SV1, 2026-10-19). SERVER-ONLY.
import { NextResponse } from "next/server";
import { failed } from "@/lib/apiRoute";
import { SAVED_ERR } from "@/lib/saved/model";
import { SavedMissingError, SavedRefusal } from "@/lib/saved/store";

/** a refusal → its status + words; the tables missing → 503 { error, setup: true } (the tab: "Saved is being set up") */
export function savedFail(err: unknown): NextResponse {
  if (err instanceof SavedMissingError) return NextResponse.json({ error: SAVED_ERR.missing, setup: true }, { status: 503 });
  if (err instanceof SavedRefusal) return NextResponse.json({ error: err.message }, { status: err.status });
  return failed(err);
}

export const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
