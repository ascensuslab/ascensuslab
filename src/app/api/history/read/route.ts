import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createClient } from "@/lib/supabase/server";
import { fetchBatchList } from "@/components/history/batchAggs";
import { HISTORY_K_MAX, PAGE, readBarRows, readK, readTrashedIdsOf, readWorkflowRuns } from "@/lib/history/read";

// History's full read in one same-origin request (OP11, 2026-12-08; lib/history/read.ts — the readers the browser itself
// uses, with the server's SESSION client: row security decides, as in the browser; never the service role). The account
// comes from the session alone.
//   GET ?k=<1|2|4|…|64>[&trash=1]  → { wf, bar, batches, trashed? }   (k = the page scale: Show older doubles it)
//   any other query key, or k not a power of two up to HISTORY_K_MAX → 400 (the browser then reads itself)
//   Server-Timing: gate, runs, bar, batches, trash, json (ms) + bytes (the body's size, in the dur field)
// The body is streamed (a function's buffered body is capped at 4.5 MB); never cached.

const NO_STORE = { "Cache-Control": "no-store" };
const STREAM_PART = 256 * 1024;
const ASKED = new Set(["k", "trash"]);

const timed = async <T,>(t: Record<string, number>, name: string, p: () => Promise<T>): Promise<T> => {
  const t0 = performance.now();
  try {
    return await p();
  } finally {
    t[name] = performance.now() - t0;
  }
};

export async function GET(req: NextRequest) {
  try {
    const t0 = performance.now();
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const t: Record<string, number> = { gate: performance.now() - t0 };
    const sp = req.nextUrl.searchParams;
    const k = readK(sp.get("k"));
    const extra = [...sp.keys()].filter((key) => !ASKED.has(key));
    const trashRaw = sp.get("trash");
    if (k === null || extra.length || (trashRaw !== null && trashRaw !== "1")) {
      return NextResponse.json({ error: `Ask ?k= (a power of two up to ${HISTORY_K_MAX}) and, optionally, &trash=1 — nothing else.` }, { status: 400, headers: NO_STORE });
    }
    const sb = await createClient();
    const [wf, bar, list, trashed] = await Promise.all([
      timed(t, "runs", () => readWorkflowRuns(sb, PAGE.runs * k)),
      timed(t, "bar", () => readBarRows(sb, PAGE.bar * k)),
      timed(t, "batches", () => fetchBatchList(sb, PAGE.batches * k)),
      // the Trash chip's ids: a failed read = none (as the browser's own read of them)
      trashRaw === "1" ? timed(t, "trash", () => readTrashedIdsOf(sb, user.id).catch(() => [] as string[])) : Promise.resolve(null),
    ]);
    const j0 = performance.now();
    const text = JSON.stringify({ wf, bar, batches: { list, more: list.length >= PAGE.batches * k }, ...(trashed ? { trashed } : {}) });
    const bytes = new TextEncoder().encode(text);
    t.json = performance.now() - j0;
    const timing = [...Object.entries(t).map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`), `bytes;dur=${bytes.byteLength}`].join(", ");
    let at = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (at >= bytes.byteLength) return c.close();
        c.enqueue(bytes.subarray(at, at + STREAM_PART));
        at += STREAM_PART;
      },
    });
    return new Response(body, { status: 200, headers: { ...NO_STORE, "Content-Type": "application/json; charset=utf-8", "Server-Timing": timing } });
  } catch (err) {
    return failed(err);
  }
}
