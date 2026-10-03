// The MCP route's HTTP plumbing (src/app/api/mcp/[token]/route.ts), apart so scripts/mcp-golden.mts drives the
// same code: STATELESS Streamable HTTP — every POST gets a fresh McpServer and a fresh transport (no session id,
// JSON answers instead of an SSE stream: nothing lingers on a Vercel function), closed once the answer is built.
// GET (the optional server→client SSE stream) and DELETE (ending a session) have nothing to do here → 405,
// which the SDK client takes as "no stream".
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

/** A JSON-RPC error answer with no id (the request could not be read as one). */
export function jsonRpcError(status: number, code: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export const mcpMethodNotAllowed = (): Response =>
  jsonRpcError(405, -32000, "Method not allowed: this MCP server is stateless — send JSON-RPC by POST.", { Allow: "POST" });

/** One POST through `server` (built for this request only). An unexpected throw → 500 JSON-RPC -32603 with
 *  plain words (onError sees the error; nothing of it reaches the client). The server is closed after. */
export async function serveMcpPost(req: Request, server: McpServer, onError?: (err: unknown) => void): Promise<Response> {
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    return await transport.handleRequest(req);
  } catch (err) {
    onError?.(err);
    return jsonRpcError(500, -32603, "Internal error — the request could not be handled.");
  } finally {
    // the JSON answer is complete once handleRequest resolved: closing frees the server and the transport
    await server.close().catch(() => {});
  }
}
