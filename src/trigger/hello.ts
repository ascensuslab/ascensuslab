/**
 * The smoke test for the Trigger.dev wiring (slice T0); the real task, the workflow-run worker, lands in E5
 * (docs/HAIRLINE_PLAN.md).
 *
 * Trigger.dev's golden rules, kept in every file under src/trigger/:
 * - import from "@trigger.dev/sdk" only, never "@trigger.dev/sdk/v3";
 * - export every task (an unexported task is not registered);
 * - use the built-in fetch;
 * - never wrap `wait.*` or `triggerAndWait` in `Promise.all`.
 */
import { task } from "@trigger.dev/sdk";

export const hello = task({
  id: "hello",
  run: async (payload: { name?: string }) => {
    const message = `Hello, ${payload.name?.trim() || "world"}`;
    return { message, at: new Date().toISOString() };
  },
});
