// POST /api/agent/threads {fresh?: true} — the owner's current thread (the open one; a new one when there is none, or
// always new with fresh = "New conversation": the open one is archived, every row kept) with its newest page of turns
// (Hairline A3, brief §3; docs/AGENT.md "Routes").   → { thread: {id, title, running}, turns, before }
// GET /api/agent/threads?all=1 — "Conversations": { threads: [{id, title, status, created_at, last_message_at, current}] }
import type { NextRequest } from "next/server";
import { currentThread, listThreads } from "@/lib/agent/store";
import { json, threadAnswer, withUser } from "../_lib";

export const dynamic = "force-dynamic";

export async function GET() {
  return withUser(async (userId, admin) => json({ threads: await listThreads(admin, userId) }));
}

export async function POST(req: NextRequest) {
  return withUser(async (userId, admin) => {
    const body = (await req.json().catch(() => null)) as { fresh?: unknown } | null;
    const t = await currentThread(admin, userId, body?.fresh === true);
    return json(await threadAnswer(admin, t));
  });
}
