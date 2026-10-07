import type { NextRequest } from "next/server";
import { deleteWorkflowRoute, getWorkflowRoute, patchWorkflowRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — one workflow (docs/WORKFLOWS.md §4 EF, 2026-10-07; the handlers: ../_lib/handlers.ts). [id] =
// builtin:<slug> (URL-encoded or not), a saved workflow's id, or its slug.
//   GET    → { ref, id, slug, name, version, readOnly, definition, steps, order, estimate, problems } (a system one:
//          + hidden, note) · 404
//   PATCH  { definition } → a new version { id, ref, slug, name, version, saved } · 400 with the errors · 404 · 409 a
//          save racing another; a system one (builtin:<slug>) → copy-on-edit: 201 { id, ref, slug, name, version 1,
//          saved: "copy", copiedFrom, note } — a new workflow of the user's (the system library, SL 2026-10-07)
//   DELETE → archived { id, archived } · 404; a system one → hidden for this user { ref, hidden: true, name, note }
//          (POST ./restore shows it again)

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  return getWorkflowRoute(req, ctx);
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  return patchWorkflowRoute(req, ctx);
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return deleteWorkflowRoute(req, ctx);
}
