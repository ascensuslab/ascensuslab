// Saved — the routes' shared answers. SERVER-ONLY.
import { NextResponse } from "next/server";
import { failed } from "@/lib/apiRoute";
import { SAVED_ERR } from "@/lib/saved/model";
import { SavedMissingError, SavedRefusal } from "@/lib/saved/store";
import { TrashMissingError } from "@/lib/saved/trash";

/** a refusal → its status + words; a table missing → 503 { error, setup: true } (the tab: "Saved is being set up"); a
*  picture named without the pictures migration → the same 503 with SAVED_ERR.picturesMissing */
export function savedFail(err: unknown): NextResponse {
  if (err instanceof SavedMissingError) return NextResponse.json({ error: err.message || SAVED_ERR.missing, setup: true }, { status: 503 });
  if (err instanceof SavedRefusal) return NextResponse.json({ error: err.message }, { status: err.status });
  return failed(err);
}

export const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

/** the Trash routes' failure — the migration missing → 503 { error, setup: true } (nothing written); else as savedFail */
export function trashFail(err: unknown): NextResponse {
  if (err instanceof TrashMissingError) return NextResponse.json({ error: err.message, setup: true }, { status: 503 });
  return failed(err);
}
