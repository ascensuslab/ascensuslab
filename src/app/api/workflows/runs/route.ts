import type { NextRequest } from "next/server";
import { listRunsRoute } from "@/app/api/workflows/_lib/handlers";

// Workflows — the user's runs (docs/WORKFLOWS.md §4 EF, 2026-10-07; the handler: ../_lib/handlers.ts).
//   GET ?status=running,queued &limit=20 (1–100) → { runs: [{ id, status, workflow { ref, id, slug, name, version },
//       itemCount, presetId, counts, cost, error, note, source, characterId, stopAfter, createdAt, startedAt,
//       finishedAt, updatedAt }], count } — newest first, a batch once · 400 an unknown status
//   GET ?open=1 [&ids=<run id>,…] (FQ1, 2026-10-25) → the Feed's queued cards in words: { runs: [{ id, parent, itemIndex,
//       root, status, createdAt, characterId, prepare, still, states, linked, error }], defs: { <root>: { name, ref,
//       video, steps: [{ key, label, paid }] } }, skip } — the open runs a card stands for (+ the asked ids whatever their
//       status); src/lib/workflows/openRuns.ts · 400 more than 100 ids

export async function GET(req: NextRequest) {
  return listRunsRoute(req);
}
