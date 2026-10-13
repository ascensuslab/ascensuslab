// POST /api/agent/threads/:id/open — picking a conversation (Daniel 2026-10-13: "start a new conversation too"): it
// becomes the current thread (open; every other is archived — one open thread per user). → { thread, turns, before }
import { openThread } from "@/lib/agent/store";
import { AgentInputError } from "@/lib/agent/context";
import { json, paramId, threadAnswer, withUser } from "../../../_lib";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (userId, admin) => {
    const t = await openThread(admin, userId, await paramId(ctx));
    if (!t) throw new AgentInputError("No such thread.", 404);
    return json(await threadAnswer(admin, t));
  });
}
