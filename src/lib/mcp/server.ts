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
