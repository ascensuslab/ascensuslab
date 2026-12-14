import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { requireActiveUser } from "@/lib/apiRoute";
import { definition } from "@/lib/qwen21/definition";
import { QWEN21_ENGINE } from "@/lib/studio/qwen21Engine";
import { systemWorkflow } from "@/lib/workflows/system";

// The Studio's Qwen 2.1 engine (Q21, 2026-12-14): one press = one run of the system workflow "qwen21-swap" per photo in
// the bar (Gemini 3.8 Flash writes the swap prompt on OpenRouter, then the Qwen 2.1 BFS worker on the account's RunPod).
//   POST { inputs, id?, note?, characterId?, dryRun?, studio?, stopAfter? } -> { id, status, workflow, steps, ... }

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return runSystemRoute(req, systemWorkflow(definition), QWEN21_ENGINE, { requireUser: async () => user });
}
