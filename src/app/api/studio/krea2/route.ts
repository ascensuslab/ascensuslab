import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { requireActiveUser } from "@/lib/apiRoute";
import { definition } from "@/lib/krea2/definition";
import { KREA2_ENGINE } from "@/lib/studio/krea2Engine";
import { systemWorkflow } from "@/lib/workflows/system";

// The Studio's Krea 2 i2i custom engine (K2, 2026-12-06): one press = one run of the system workflow
// "krea2-i2i" per original photo in the bar (OpenRouter Qwen3.8 Flash off-GPU -> RunPod RTX 5090).
//   POST { inputs, id?, note?, characterId?, dryRun?, studio?, stopAfter? } -> { id, status, workflow, steps, ... }

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return runSystemRoute(req, systemWorkflow(definition), KREA2_ENGINE, { requireUser: async () => user });
}
