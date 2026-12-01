import type { NextRequest } from "next/server";
import { runSystemRoute } from "@/app/api/workflows/_lib/handlers";
import { requireActiveUser } from "@/lib/apiRoute";
import { definition } from "@/lib/characterSwap/definition";
import { CHARACTER_SWAP } from "@/lib/studio/characterSwap";
import { systemWorkflow } from "@/lib/workflows/system";

// The Studio's Character swap (CSW1, 2026-12-01): one press = one run of the system workflow "Character swap"
// (src/lib/characterSwap/definition.ts, its recipe src/lib/recipes/characterSwap.ts) through THE ORDER of the run route
// (handlers.ts runSystemRoute: values checked, estimate quoted on the user's keys, 428 when Atlas or OpenRouter has
// none, the run created and its task woken). Swap again is the same POST with the steps it reuses as inputs. Session auth.
//   POST { inputs, id?, note?, characterId?, dryRun?, studio? } → { id, status, workflow, steps, counts, estimate, woken }

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  // the session gate every /api/studio route opens with; the run route then works for this user
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  return runSystemRoute(req, systemWorkflow(definition), CHARACTER_SWAP, { requireUser: async () => user });
}
