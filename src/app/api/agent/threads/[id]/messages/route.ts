// The thread's messages (Hairline A3, brief §3; docs/AGENT.md "Routes"):
//   GET  ?before=<seq>          → { thread, turns, before } — a page of turns, oldest first (before = the older page's cursor)
//   POST {text, ask?, attachments?} | {compact: true} → an SSE stream of one turn: events turn · text (deltas) · tool {name, status, summary, ms} ·
//                                  review {id, kind, number} · usage · cost {usd} · note {text, tone} · done {reason} ·
//                                  error {message} (in words). Node runtime, maxDuration 300 (the turn stops itself at 280 s).
// The browser leaving closes the stream and stops the turn (what streamed is kept).
import type { NextRequest } from "next/server";
import { readThread } from "@/lib/agent/store";
import { AgentInputError, readMessage } from "@/lib/agent/context";
import { AttachmentError, readAttachments } from "@/lib/agent/attachments";
import { runTurn, type AgentEvent } from "@/lib/agent/loop";
import { json, paramId, threadAnswer, withUser } from "../../../_lib";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (userId, admin) => {
    const t = await readThread(admin, userId, await paramId(ctx));
    if (!t) throw new AgentInputError("No such thread.", 404);
    const before = Number(req.nextUrl.searchParams.get("before"));
    return json(await threadAnswer(admin, t, Number.isFinite(before) && before > 0 ? before : null));
  });
}

const enc = new TextEncoder();
const frame = (e: AgentEvent) => enc.encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (userId, admin) => {
    const t = await readThread(admin, userId, await paramId(ctx));
    if (!t) throw new AgentInputError("No such thread.", 404);
    if (t.status !== "open") throw new AgentInputError("This thread is archived.", 409);
    const body = (await req.json().catch(() => null)) as { text?: unknown; ask?: unknown; attachments?: unknown; compact?: unknown } | null;
    // {compact: true} = "Compact now": no text of the owner's, the thread folded into a summary
    const compact = body?.compact === true;
    const text = compact ? "" : readMessage(body?.text);
    // the files are on our storage already (the browser uploaded them first); each must be the user's own
    let attachments;
    try {
      attachments = compact ? [] : readAttachments(body?.attachments, userId);
    } catch (e) {
      if (e instanceof AttachmentError) throw new AgentInputError(e.message);
      throw e;
    }
    const ask = typeof body?.ask === "string" && body.ask.trim() ? body.ask.trim().slice(0, 300) : null;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let open = true;
        const emit = (e: AgentEvent) => {
          if (!open) return;
          try {
            controller.enqueue(frame(e));
          } catch {
            open = false;
          }
        };
        try {
          await runTurn({ admin, userId, thread: t, text, ask, attachments, compact, signal: req.signal, emit });
        } catch (e) {
          console.error(`agent stream: ${e instanceof Error ? e.message : String(e)}`);
          emit({ type: "error", message: "Something went wrong on the agent's side — send again." });
        } finally {
          open = false;
          try {
            controller.close();
          } catch {
            /* the browser already left */
          }
        }
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  });
}
