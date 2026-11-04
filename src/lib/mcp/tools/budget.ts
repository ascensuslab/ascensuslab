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

/** One Wan video's quote on the account's ACTIVE key (no key, no answer → null). Never throws. */
async function wanQuote(ctx: McpCtx, resolution: string, seconds: number): Promise<{ usd: number; discount: number | null } | null> {
  try {
    const { getActiveAtlasKey } = await import("@/lib/atlasKeyStore");
    const k = await getActiveAtlasKey(ctx.admin, ctx.userId);
    if (!k) return null;
    const { cachedQuote } = await import("@/lib/models/quote");
    const q = await cachedQuote(k.key, { model: "alibaba/wan-3.0-prime/reference-to-video", resolution, duration: seconds }, { keyId: k.id });
    return q && q.usd > 0 ? { usd: q.usd, discount: q.discount } : null;
  } catch {
    return null;
  }
}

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
      title: "Wan 3.0 Prime price",
      description:
        "What one Wan 3.0 Prime video costs at a resolution and length on the account's active key: quoted on that key (quoted: true, " +
        "with the account's discount), else the model's listed unit price per second (quoted: false). Free.",
      inputSchema: {
        resolution: z.enum(["480p", "720p", "1080p"]).describe("output resolution"),
        seconds: z.number().int().min(2).max(30).describe("output length in seconds (2–30)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ resolution, seconds }) => {
      // QP1 (2026-10-21): the provider's quote on the account's active key (free, cached 60 s); none → the table's figure
      const q = await wanQuote(ctx, resolution, seconds);
      return answer(
        q
          ? { resolution, seconds, usdPerSecond: round4(q.usd / seconds), usd: round4(q.usd), quoted: true, ...(q.discount !== null ? { discount: q.discount } : {}) }
          : { resolution, seconds, usdPerSecond: WAN_USD_PER_SECOND[resolution], usd: round4(estWanUsd(seconds, resolution)), quoted: false },
      );
    },
  );
}
