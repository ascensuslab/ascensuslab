// POST /api/agent/threads/:id/stop — the owner's Stop (Hairline A3, brief §3): marks the running turn; the turn reads the
// mark within 1.5 s (it may run on another instance) and aborts the request in flight. → { stopping: boolean }
import { readThread, requestStop } from "@/lib/agent/store";
import { AgentInputError } from "@/lib/agent/context";
import { json, paramId, withUser } from "../../../_lib";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (userId, admin) => {
    const id = await paramId(ctx);
    if (!(await readThread(admin, userId, id))) throw new AgentInputError("No such thread.", 404);
    return json({ stopping: await requestStop(admin, userId, id) });
  });
}
