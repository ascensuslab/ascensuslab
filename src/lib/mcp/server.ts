// The Realstagram MCP server (opus5-changes/2026-10-02-mcp/PLAN.md): one McpServer per request (stateless,
// src/app/api/mcp/[token]/route.ts), its instructions = MCP_INSTRUCTIONS (Daniel's two fixed sentences — kept verbatim in R1), and every
// tool group registered against the request's McpCtx. Each group lives in its own file and exports
// register<Group>(server, ctx) — budget (auth slice), read / trending / prompt (read slice), act (act slice),
// manage (2026-10-03: edit / delete the wardrobe and the characters), atlas (2026-10-03: see / add / name /
// switch / remove the Atlas keys), carousel (2026-10-05: the Studio's carousels and Bulk › Carousels).
// models (2026-10-06, docs/MODELS.md: any model of the catalog — list_models / model_info / run_model; 52 tools).
// notes (2026-10-06, docs/MCP.md "Sent + notes": mark_sent / set_job_note; 54 tools).
// workflows (2026-10-07, docs/WORKFLOWS.md §4 ED: list / get / validate / save / export / import a workflow, run it,
// follow / cancel / continue a run, presets; 69 tools; + delete_workflow / restore_workflow — the system library,
// RAW S5 2026-10-07: 71 tools).
// reviews (Hairline A1, 2026-10-12, docs/REVIEWS.md: present_review / get_review / list_reviews / close_review; 78 tools).
// export (Hairline E3, 2026-10-12: export_zip) + trending's list_agency_names (E4) — 80 tools; + list_account_types (AT1, 2026-10-16) — 81.
// saved (SV1, 2026-10-19, docs/SAVED.md: the owner's Saved folders — list_saved_folders · list_saved · save_items · unsave_items ·
// move_saved · create_saved_folder · rename_saved_folder · delete_saved_folder) — 89.
// + the Feed's Trash in the saved group (AR5, 2026-10-24, docs/SAVED.md "Trash (AR5)": list_feed · feed_trash · feed_restore) — 92.
// WD1 part 6 (2026-11-06 — src/lib/accountEvents.ts; docs/TEAM.md "Who did it"): the MCP's ONE choke point of the account's event
// log — logToolCalls wraps registerTool before the groups register: every tool that does not declare itself read-only
// (annotations.readOnlyHint) logs one row per call (the token's account and person, the tool's name, the uuid-shaped values
// of its arguments, 200 / 400 a refusal / 500 it threw), after the answer; the answer is the tool's own, untouched. The
// groups mix reads and writes, so the annotation decides, never the group.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BRAND } from "@/lib/brand";
import { registerBudget } from "@/lib/mcp/tools/budget";
import { registerRead } from "@/lib/mcp/tools/read";
import { registerTrending } from "@/lib/mcp/tools/trending";
import { registerPrompt } from "@/lib/mcp/tools/prompt";
import { registerAct } from "@/lib/mcp/tools/act";
import { registerManage } from "@/lib/mcp/tools/manage";
import { registerAtlas } from "@/lib/mcp/tools/atlas";
import { registerCarousel } from "@/lib/mcp/tools/carousel";
import { registerModels } from "@/lib/mcp/tools/models";
import { registerNotes } from "@/lib/mcp/tools/notes";
import { registerWorkflows } from "@/lib/mcp/tools/workflows";
import { registerReviews } from "@/lib/mcp/tools/reviews";
import { registerExport } from "@/lib/mcp/tools/export";
import { registerSaved } from "@/lib/mcp/tools/saved";
import { MCP_INSTRUCTIONS, type McpCtx } from "@/lib/mcp/types";
import { mcpEventOf, recordEvent } from "@/lib/accountEvents";

/** the server's name a client shows (BR1: the brand's slug — Realstagram: "realstagram") */
export const MCP_SERVER_NAME = BRAND.slug;
export const MCP_SERVER_VERSION = "1.0.0";

/** One server per request (the HTTP route). R1 (2026-10-15): the `background` option the in-app agent passed (its turn
 *  streamed for minutes, so `after()` would have waited) went with the agent — the tools' after-the-answer work runs in
 *  next/server `after()`, as it always did for the HTTP route. */
export function buildServer(ctx: McpCtx): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { instructions: MCP_INSTRUCTIONS },
  );
  logToolCalls(server, ctx);
  registerBudget(server, ctx);
  registerRead(server, ctx);
  registerTrending(server, ctx);
  registerPrompt(server, ctx);
  registerAct(server, ctx);
  registerManage(server, ctx);
  registerAtlas(server, ctx);
  registerCarousel(server, ctx);
  registerModels(server, ctx);
  registerNotes(server, ctx);
  registerWorkflows(server, ctx);
  registerReviews(server, ctx);
  registerExport(server, ctx); // Hairline E3: export_zip
  registerSaved(server, ctx); // SV1: the Saved folders
  return server;
}

type ToolCb = (...args: unknown[]) => unknown;
type Register = (name: string, config: { inputSchema?: unknown; annotations?: { readOnlyHint?: unknown } } & Record<string, unknown>, cb: ToolCb) => unknown;
/** WD1: the event log's MCP choke point (see the header) — wraps `server.registerTool` once, so every tool registered after it
 *  that is not read-only by its annotations notes its calls. A tool with an input schema gets (args, extra): the ids come from
 *  `args` alone (never `extra`); the answer is returned as the tool gave it. */
export function logToolCalls(server: McpServer, ctx: Pick<McpCtx, "userId" | "actorId" | "admin">): void {
  const target = server as unknown as { registerTool: Register };
  const register = target.registerTool.bind(server) as Register;
  target.registerTool = (name, config, cb) => {
    if (config?.annotations?.readOnlyHint === true || typeof cb !== "function") return register(name, config, cb);
    const note = (args: unknown, status: number) => recordEvent(() => ctx.admin, mcpEventOf(name, ctx.userId, ctx.actorId ?? null, args, status));
    const hasInput = config?.inputSchema !== undefined;
    const wrapped: ToolCb = async (...args) => {
      try {
        const res = await cb(...args);
        note(hasInput ? args[0] : undefined, (res as { isError?: unknown } | null)?.isError === true ? 400 : 200);
        return res;
      } catch (err) {
        note(hasInput ? args[0] : undefined, 500);
        throw err;
      }
    };
    return register(name, config, wrapped);
  };
}

