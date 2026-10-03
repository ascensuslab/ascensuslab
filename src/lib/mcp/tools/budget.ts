// MCP tools (slice auth): get_budget (the guard's figures) and wan_price (what a Wan video would cost).
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { WAN_USD_PER_SECOND, estWanUsd } from "@/lib/pricing";
import { utcDayStart } from "@/lib/mcp/guard";
import type { McpCtx } from "@/lib/mcp/types";

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
const answer = (obj: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(obj) }],
  structuredContent: obj,
});

export function registerBudget(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "get_budget",
    {
      title: "Today's budget",
      description:
        "This token's daily USD cap, what its jobs have spent or committed since 00:00 UTC, what is left, the jobs in " +
        "flight (all of the account's, the Studio's included) against the token's limit, and whether it is paused. " +
        "Every generate tool is refused when it would pass the cap or the limit.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const b = await ctx.guard.budget();
      return answer({
        token: ctx.tokenName,
        capUsd: b.capUsd,
        spentTodayUsd: round4(b.spentTodayUsd),
        leftUsd: b.capUsd === null ? null : round4(Math.max(0, b.capUsd - b.spentTodayUsd)),
        inFlight: b.inFlight,
        maxInFlight: b.maxInFlight,
        slotsLeft: b.maxInFlight === null ? null : Math.max(0, b.maxInFlight - b.inFlight),
        paused: b.paused,
        dayStartUtc: utcDayStart(new Date()),
      });
    },
  );

  server.registerTool(
    "wan_price",
    {
      title: "Wan 3.0 price",
      description:
        "What one Wan 3.0 video costs at a resolution and length (Atlas's unit price per second of output, billed to the " +
        "account's active Atlas key). The same figure the guard checks against the cap.",
      inputSchema: {
        resolution: z.enum(["480p", "720p", "1080p"]).describe("output resolution"),
        seconds: z.number().int().min(2).max(30).describe("output length in seconds (2–30)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ resolution, seconds }) =>
      answer({
        resolution,
        seconds,
        usdPerSecond: WAN_USD_PER_SECOND[resolution],
        usd: round4(estWanUsd(seconds, resolution)),
      }),
  );
}
