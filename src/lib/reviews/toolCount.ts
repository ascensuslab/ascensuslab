// The MCP server's tool count, as the Connect button says it ("Claude · Connected · 78 tools" — round 7 CHANGES §4
// "Connect button": the count comes from the server). SERVER ONLY: the real registration (buildServer) listed once per
// process over the SDK's in-memory transport (its public tools/list), on a stub context nothing is called on.
import type { SupabaseClient } from "@supabase/supabase-js";
import { BRAND } from "@/lib/brand";

let cached: Promise<number> | null = null;

export function mcpToolCount(): Promise<number> {
  cached ??= (async () => {
    const [{ buildServer }, { Client }, { InMemoryTransport }] = await Promise.all([
      import("@/lib/mcp/server"),
      import("@modelcontextprotocol/sdk/client/index.js"),
      import("@modelcontextprotocol/sdk/inMemory.js"),
    ]);
    const refuse = async () => {
      throw new Error("tool count: nothing is called");
    };
    const server = buildServer({
      userId: "00000000-0000-0000-0000-000000000000",
      tokenId: "count",
      tokenName: "count",
      admin: {} as SupabaseClient,
      guard: { assertCanSpend: refuse, assertSlot: refuse, stamp: () => ({ via: { token: "count", tokenName: "count", at: "" } }), budget: refuse },
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: `${BRAND.slug}-tool-count`, version: "0" });
    await client.connect(b);
    const n = (await client.listTools()).tools.length;
    await client.close();
    await server.close();
    return n;
  })().catch((e) => {
    cached = null;
    throw e;
  });
  return cached;
}
