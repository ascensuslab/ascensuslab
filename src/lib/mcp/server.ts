// The Realstagram MCP server (opus5-changes/2026-10-02-mcp/PLAN.md): one McpServer per request (stateless,
// src/app/api/mcp/[token]/route.ts), its instructions = MCP_INSTRUCTIONS (two fixed sentences), and every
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
// export (Hairline E3, 2026-10-12: export_zip) + trending's list_agency_names (E4) — 80 tools.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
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
import { MCP_INSTRUCTIONS, type McpCtx } from "@/lib/mcp/types";

export const MCP_SERVER_NAME = "realstagram";
export const MCP_SERVER_VERSION = "1.0.0";

/** `background`: how a tool's after-the-answer work runs. Absent = next/server `after()` (the HTTP MCP route: the work
 *  starts once the answer is sent). The in-app agent passes its own runner (the turn streams for minutes — `after()`
 *  would hold a batch copy / carousel batch at 0 until the turn ends; Daniel saw "stuck at 0 of 26", 2026-10-13). */
export type BuildServerOptions = { background?: (work: () => Promise<unknown>) => void };
export function buildServer(ctx: McpCtx, opts: BuildServerOptions = {}): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { instructions: MCP_INSTRUCTIONS },
  );
  registerBudget(server, ctx);
  registerRead(server, ctx);
  registerTrending(server, ctx, opts.background ? { background: opts.background } : {});
  registerPrompt(server, ctx);
  registerAct(server, ctx);
  registerManage(server, ctx);
  registerAtlas(server, ctx);
  registerCarousel(server, ctx, opts.background ? { background: opts.background } : {});
  registerModels(server, ctx);
  registerNotes(server, ctx);
  registerWorkflows(server, ctx);
  registerReviews(server, ctx);
  registerExport(server, ctx); // Hairline E3: export_zip
  return server;
}
