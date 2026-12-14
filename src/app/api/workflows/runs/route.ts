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
//   GET ?views=1&ids=<run id>,… → { views: { <id>: RunView } } (the Studio's tries; a live run gets one look first) ·
//       &saved=1 (SV-seed, 2026-12-14: a views hook's FIRST read only) → + saved: { rows: {file → row}, marks: {row →
//       folders} } — the Saved tags of the rows the done runs wrote, one read by run id with the session client
//       (lib/saved/rowsOfFiles.ts) beside the runs read ·
//       Server-Timing: gate, runs, steps, saved, tick, view, json, bytes

export async function GET(req: NextRequest) {
  return listRunsRoute(req);
}
