// MCP tools · notes (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes) — the posting hand-off and the "why":
//   mark_sent     the "sent" mark on finished jobs (Daniel: "we can have like a 'what got sent' tag so we can track good
//                 generations always") — History's chip + Sent filter, list_jobs {sent}, get_job's `sent`
//   set_job_note  why a job was made, kept on it (the designer's "Why" fold in History; get_job's `notes`)
// The same cores as the session routes (src/lib/jobNotesServer.ts markSent / setJobNote — POST /api/history/sent and
// /api/history/note), on the service-role client scoped to ctx.userId; the shapes are src/lib/jobNotes.ts. Free
// edits: no cap, no slot, and (like the manage edits) not stopped by the Agent switch. The mark's / note's author is
// this connection: by "agent", name = the token's name.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { NOTE_MAX } from "@/lib/jobNotes";
import { markSent, NOTE_IN_FLIGHT_WORDS, SENT_MAX_IDS, setJobNote } from "@/lib/jobNotesServer";
import { answer } from "@/lib/mcp/tools/read";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";

export const NOTES_TOOL_NAMES = ["mark_sent", "set_job_note"] as const;

/** The `note` input of the paid tools (generate_video, upscale_video, generate_carousel; run_model has its own, the
 *  same words): kept on the row as params.note beside the guard's stamp (jobNotes.ts noteParams). `more` = a
 *  sentence for one tool. */
export const noteInput = (more = "") =>
  z
    .string()
    .max(NOTE_MAX)
    .optional()
    .describe(
      `Why you are making this job, in a few words — kept on the job: the owner reads it in History's Why line, get_job shows it as notes.note. ` +
        `e.g. "Adam: redo c-014 with the gym top". Not sent to the model.${more ? ` ${more}` : ""} ≤ ${NOTE_MAX.toLocaleString("en-US")} characters.`,
    );

const uuid = (what: string) =>
  z.string().regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/, `${what} must be a UUID`);

export const NOTES_SHAPES = {
  mark_sent: {
    generation_ids: z
      .array(uuid("each generation id"))
      .min(1)
      .max(SENT_MAX_IDS)
      .describe(
        `The jobs to mark, 1–${SENT_MAX_IDS}: \`id\` from list_jobs / get_job (a carousel's slides: their ids from get_carousel). ` +
          "Each must be a job of this account; only finished (done) jobs take the mark.",
      ),
    sent: z
      .boolean()
      .default(true)
      .describe("true (default) = mark them sent; false = remove the mark (e.g. it was marked by mistake, or the post was pulled)."),
  },
  set_job_note: {
    generation_id: uuid("generation_id").describe("The job: `id` from list_jobs / get_job, or the id a generate tool answered."),
    note: z
      .string()
      .max(NOTE_MAX)
      .describe(
        `Why this job was made, in a few words the owner will read in History (≤ ${NOTE_MAX.toLocaleString("en-US")} characters), ` +
          'e.g. "Adam: redo c-014 with the gym top, keep her hands". "" removes the note.',
      ),
  },
} as const;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function registerNotes(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "mark_sent",
    {
      title: "Mark jobs sent",
      description:
        "Mark finished jobs as SENT — handed off for posting — so the owner can always see which generations went out: History shows a " +
        '"sent" chip on them and a Sent filter, and get_job / list_jobs answer `sent` {at, by, name} (by "agent" = a connection like this ' +
        'one, name = its name; by "user" = the owner in the app). Only done jobs take the mark; queued, running or failed ones come back in ' +
        "`skipped`. A job already sent keeps its first mark (`unchanged`). sent: false removes the mark. Free — nothing is generated. " +
        "list_jobs {sent: true} lists what went out.",
      inputSchema: NOTES_SHAPES.mark_sent,
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (args) =>
      answer("mark_sent", async () => {
        const sent = args.sent !== false;
        const r = await markSent(ctx.admin, ctx.userId, { ids: args.generation_ids, sent, by: "agent", name: ctx.tokenName, strict: true });
        if (r.missing.length) {
          throw new McpRefusal(
            `Nothing was marked: ${plural(r.missing.length, "id is", "ids are")} not a job in this account (${r.missing.join(", ")}). ` +
              "list_jobs gives the job ids.",
          );
        }
        const line = [
          r.updated.length ? `${sent ? "Marked" : "Unmarked"} ${plural(r.updated.length, "job")}${sent ? " sent" : ""}.` : null,
          r.unchanged.length ? `${plural(r.unchanged.length, "job")} ${sent ? "already sent" : "not sent"} — left as ${r.unchanged.length === 1 ? "it was" : "they were"}.` : null,
          r.skipped.length ? `${plural(r.skipped.length, "job")} skipped: not finished (${r.skipped.map((s) => s.status).join(", ")}) — only done jobs can be sent.` : null,
        ].filter(Boolean);
        return {
          sent,
          updated: r.updated,
          unchanged: r.unchanged,
          skipped: r.skipped,
          ...(sent && r.updated.length ? { mark: r.mark } : {}),
          line: line.join(" ") || "Nothing to change.",
        };
      }),
  );

  server.registerTool(
    "set_job_note",
    {
      title: "Set a job's note",
      description:
        "Keep on a job WHY it was made (or a short word about it) — the owner reads it in History's \"Why\" line, and get_job / list_jobs answer " +
        "it in `notes` {note, by, name, pairs}. Works on a done or failed job; a job still queued or running is refused (when it finishes its " +
        "details are written over, so the note could be lost) — set it once it ends, or give `note` when you start the job (generate_video, " +
        `upscale_video, generate_carousel and run_model take one). ≤ ${NOTE_MAX.toLocaleString("en-US")} characters; "" removes the note. Free.`,
      inputSchema: NOTES_SHAPES.set_job_note,
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (args) =>
      answer("set_job_note", async () => {
        const r = await setJobNote(ctx.admin, ctx.userId, { id: args.generation_id, note: args.note, by: "agent", name: ctx.tokenName });
        if (!r.ok) throw new McpRefusal(r.status === 409 ? `Not saved: ${NOTE_IN_FLIGHT_WORDS}` : `Not saved: ${r.error} (list_jobs gives the job ids.)`);
        return { id: r.id, note: r.note, line: r.note ? "Saved — History shows it in the job's Why line." : "The note was removed." };
      }),
  );
}
