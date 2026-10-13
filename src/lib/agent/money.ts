// Money from the in-app agent (Hairline A3, brief §3 "Money"): the agent NEVER starts a paid run without an approved
// Plan review. The system prompt says so and THIS module enforces it, server-side, before the MCP tool is called:
//   - a paid tool (PAID_TOOLS) is refused unless the call carries `approved_by: { review_id, item_key }` naming a Plan
//     review of this user that Daniel queued (status queued | done — pressing Queue is the yes; "an unanswered paid
//     question is not a yes", HAIRLINE §5.2) whose item `item_key` he approved (or that went with the queued run), and
//     each approved item carries ONE paid call per turn;
//   - `dry_run: true` on a tool whose schema HAS dry_run is free and passes (prices, never spends);
//   - every other tool (listings, reviews, saves, notes, the memory) passes.
// `approved_by` is an argument the RUNNER adds to the paid tools' schemas (the MCP server never sees it — it is
// stripped before client.callTool), so the MCP tools stay exactly as Claude over MCP knows them. PURE apart from the
// review reader the caller passes (scripts/agent-core-golden.mts drives it with a fake).

/** The tools that spend (each claims the guard's cap: assertCanSpend in src/lib/mcp/tools/*). */
export const PAID_TOOLS: ReadonlySet<string> = new Set([
  "generate_video",
  "generate_image",
  "upscale_video",
  "run_model",
  "run_workflow",
  "run_preset",
  "continue_run",
  "generate_carousel",
  "carousel_again",
  "retry_carousel_slide",
  "create_carousel_batch",
  "run_carousel_batch",
]);

export type Approval = { review_id: string; item_key: string };

/** The JSON schema of the argument the runner adds to every paid tool. */
export const APPROVED_BY_SCHEMA = {
  type: "object",
  description:
    "Required for a paid call from the in-app agent: the Plan review the user QUEUED and the key of the item he approved " +
    "that this call is for. Without it (or with a review that is not queued, or an item not approved) the call is refused. " +
    "Not needed with dry_run: true.",
  properties: {
    review_id: { type: "string", description: "the Plan review's id (uuid)" },
    item_key: { type: "string", description: "the approved item's key in that review" },
  },
  required: ["review_id", "item_key"],
  additionalProperties: false,
} as const;

/** The review fields the check reads. */
export type ReviewForApproval = {
  id: string;
  kind: string;
  status: string;
  items: readonly { key?: unknown }[];
  decisions: { items?: Record<string, { decision?: unknown } | undefined>; queued_keys?: readonly string[] } | null;
};

export const MONEY_WORDS = {
  needsPlan: (tool: string) =>
    `Not run: ${tool} spends money, and the in-app agent starts nothing paid without a Plan the user approved. ` +
    "Present a Plan review (present_review kind \"plan\") and wait for the user to press Queue — the app starts the run " +
    "itself. Nothing was sent.",
  badShape: "Not run: approved_by needs { review_id, item_key }. Nothing was sent.",
  noReview: "Not run: approved_by names no review of this user. Nothing was sent.",
  notPlan: (kind: string) => `Not run: approved_by must be a Plan review (that one is a ${kind} review). Nothing was sent.`,
  notQueued: (status: string) =>
    `Not run: that Plan is ${status} — only a Plan the user queued counts as a yes (an unanswered paid question is not a yes). Nothing was sent.`,
  noItem: (key: string) => `Not run: the Plan has no item "${key}". Nothing was sent.`,
  notApproved: (key: string) => `Not run: the user did not approve item "${key}" in that Plan. Nothing was sent.`,
  usedOnce: (key: string) => `Not run: item "${key}" of that Plan already carried a paid call this turn. Nothing was sent.`,
} as const;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Splits the runner's argument off a call's input: what goes to the MCP tool, and the approval (if any). */
export function splitApproval(input: unknown): { args: Record<string, unknown>; approval: unknown } {
  const obj = isObj(input) ? input : {};
  const { approved_by, ...args } = obj;
  return { args, approval: approved_by };
}

/** Whether a call of `tool` with `args` is paid: a paid tool, not a dry run (dry_run counts only when the tool's schema
 *  has it — an unknown property is dropped by the MCP server's validation, so it would not stop a real run). */
export function isPaidCall(tool: string, args: Record<string, unknown>, hasDryRun: boolean): boolean {
  if (!PAID_TOOLS.has(tool)) return false;
  return !(hasDryRun && args.dry_run === true);
}

/** The words refusing a paid call, or null = allowed. `used` = the "review:item" keys already spent this turn (the caller
 *  adds the key on success). */
export async function approvalRefusal(
  tool: string,
  approval: unknown,
  readReview: (id: string) => Promise<ReviewForApproval | null>,
  used: ReadonlySet<string>,
): Promise<{ words: string } | { key: string }> {
  if (approval === undefined || approval === null) return { words: MONEY_WORDS.needsPlan(tool) };
  if (!isObj(approval) || typeof approval.review_id !== "string" || typeof approval.item_key !== "string") {
    return { words: MONEY_WORDS.badShape };
  }
  const id = approval.review_id.trim().toLowerCase();
  const itemKey = approval.item_key.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return { words: MONEY_WORDS.noReview };
  const r = await readReview(id);
  if (!r) return { words: MONEY_WORDS.noReview };
  if (r.kind !== "plan") return { words: MONEY_WORDS.notPlan(r.kind) };
  if (r.status !== "queued" && r.status !== "done") return { words: MONEY_WORDS.notQueued(r.status) };
  if (!r.items.some((it) => it.key === itemKey)) return { words: MONEY_WORDS.noItem(itemKey) };
  const d = r.decisions?.items?.[itemKey]?.decision;
  const queued = r.decisions?.queued_keys ?? [];
  if (d !== "approved" && !queued.includes(itemKey)) return { words: MONEY_WORDS.notApproved(itemKey) };
  const key = `${r.id}:${itemKey}`;
  if (used.has(key)) return { words: MONEY_WORDS.usedOnce(itemKey) };
  return { key };
}
