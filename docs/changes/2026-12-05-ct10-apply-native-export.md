# CT10 · Apply Native Export to a file already in the Content Tracker (2026-12-05)

A picture or video sent to the Content Tracker WITHOUT Native Export (Daniel's step that rewrites the file with iPhone
camera metadata) can now be re-exported WITH it later: the CT card keeps its place and marks, only its file is replaced.
The CT card links to `https://www.ascensuslab.com/o/<labId>?ne=1`. Daniel's engine, worker, task and the Native Export
form are untouched; nothing new is sent in the import body (the worker imports the Native Export file under the same
labId and the CT, seeing a `/ct-native-exports/` url on a live non-Native card, answers 202 `replace:true`).

**Contract read from the CT** (`model.ts` `statusResultsOf`): a status item may carry `nativeExport: true | false`
(absent / null = unknown, an older card) and `replaceError: "<code>"` (the replace failed, the card is intact).

**The send** (`useCtSend` `send(targets, { replace: true })`): a `done` card whose `nativeExport !== true` is no longer
"already there"; the question is « Apply Native Export? » (« The file of this card in {model}'s Content Tracker is
replaced by the Native Export version. The card keeps its place and its marks. »), Native Export shown ON; turned off →
toast « Native Export is off », nothing sent. The body gains `replace: true`; `readExportBody` refuses it without
`native_export.enabled` (a dry check ignores it). `exportOutputs`' native pre-check (`nativeSkipOf`) then lets a done,
not-Native card through to the Trigger.dev task (queued / running still skipped, a done Native card answers already).
Without `replace` the send is unchanged.

**While it runs**: between the enqueue and the worker's import the CT still says `done` (not Native). `statusOfOutputs`
therefore also looks up the worker's runs (the same single `pendingNativeStatus` call as for unseen files) for done cards
with `nativeExport !== true` and no `replaceError`, and adds the Lab-only `nativePending: queued | running | failed`
(its `state` stays `done`: the marks and the ordinary watch are unchanged). `useCtStatus` polls such a card like a moving
one; `mergeCtState` never carries `nativePending` / `replaceError` over from an older answer.

**After**: the watch (`watchSent(..., { replace: true })`, `replaceOutcomeOf`): `nativeExport: true` → « Native Export
applied — the Content Tracker card now has the new file. »; `replaceError`, a failed worker run, a gone card, or still
not Native after the grace (2 polls, ~8 s, nothing pending — e.g. a CT that does not replace) → « Couldn't apply Native
Export. The card is unchanged. » + Retry.

**The page** `/o/<labId>?ne=1` (`open.ts` `openModeOf`; no query = CT9's redirect): `CtApplyNative` — the preview, the
file's CT name, the character, the CT rows (model, added by, added, Native Export applied / not applied / unknown), one
button (`ctApplyViewOf`): Apply Native Export · Send to Content Tracker (not in the CT) · « Already exported with Native
Export. » (disabled) · « Working… » (disabled) · not connected → a short message. Links: « Open in the Content Tracker »
(the CT's `openUrl`) and « See how it was generated » (`/o/<labId>`). Characters are read server-side under RLS.

Golden: `npm run ct:golden` section (s) — 177 → 197 checks. No schema change, no env.

Not verified in a browser, against the real CT, or on production. Extra cost: a status read holding done non-Native
cards (and no unseen file) now makes the Trigger.dev runs lookup it did only for unseen files.
