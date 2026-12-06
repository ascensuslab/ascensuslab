# CT8 · The relay's own key, a clear refusal, and "Open in the Content Tracker" (2026-12-05)

The agency's CRM relays the Lab's calls to its Content Tracker. Three changes on the Lab's side.

1. **The relay's own key.** `ctCaller` (crm.ts) sends `Authorization: Bearer <CT_EXPORT_API_KEY>` when that env is set
   (non-empty after trim), else `TRENDING_API_KEY` as before (`ctKeyOf`); the base stays `TRENDING_API_URL`.
   `ctConfigured` follows the same rule. Server-only, never logged. Documented in `.env.local.example` and `SETUP.md`.
   To switch: put the relay's key in `CT_EXPORT_API_KEY` on the deploy; unset, nothing changes.
2. **A clear failure when the agency's side is at fault.** The CRM now answers `502 { ok: false, error: "relay_refused" }`
   when the Content Tracker refuses the CRM's own signature. New error word `relay_refused`: "The agency's relay was
   refused by the Content Tracker: the agency has to fix it." It is read first wherever a CRM answer is read:
   `importResultOf` (export; like `ct_unreachable`, the rest of the batch is answered the same without calling),
   `statusOfOutputs` (`crmErrorOf`), the model list (`ctModelsAnswer` → `GET /api/ct-export/models`, `setCtModel`, and
   the export's "no model by her names" list). Any other 502 stays `ct_unreachable`. `ct_refused` (a 401 / 403 from the
   CRM) now reads "The agency's CRM refused the Lab's key."
3. **Open the file in the Content Tracker.** The CT's `openUrl` is kept (`ctOpenUrlOf`) only when it parses as a URL with
   protocol `https:` (≤ 2000 chars; anything else dropped), on a `done` status item and on an `already` import answer
   whose state is `done`. The send's answers and the polls carry it on the page-wide state bus; `mergeCtState` drops it
   from an entry no longer `done`. The mark's details (`CtDetailsPop`) show "Open in the Content Tracker" under a done
   file's rows: a real link (`target="_blank" rel="noopener noreferrer"`, the pop's `.ct-lbbtn` style), hover:
   "Opens this file in the agency's Content Tracker, in a new tab." Files with different links are never folded into one
   block. No link (an older CT) → nothing new shows.

Golden: `npm run ct:golden` section (p) — 136 → 157 checks. Not verified in a browser (the link's look and focus ring).
