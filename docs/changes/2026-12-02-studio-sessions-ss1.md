# SS1 · Sessions for the Studio's tries (2026-12-02)

**Asked (the owner, 12-02 01:22Z):** "sessions … a clean slate whenever you start to work, so you don't have to look at
all the past bullshit … like chats in an LLM chatbot, you can delete them anytime and it won't do anything … multiple
session tabs … just your tries … a way to stay organized, nothing else." And: Your tries "slightly, slightly bigger".

**Built**
- Your tries' header carries the sessions as tabs (`session/SessionTabs.tsx`): a tap opens one, **+** starts a new one
  (an empty strip), a double-click renames, **×** deletes (not on the last one). The open session is kept per browser
  and account; the newest otherwise.
- One set of sessions per Studio (Image, Video): each Studio's strip is its own already.
- A session is a row in `workflow_presets` (`workflow_slug` "studio:session", `values.studio`, the first one
  `values.earlier`) — no migration, like the prompt templates. `/api/studio/sessions` GET / POST / PATCH / DELETE
  (`lib/studio/sessions.ts`). A Studio's first list makes its "Session 1", which also holds every try from before
  sessions (no stamp).
- A try belongs to the session open when it was sent: every Studio run's `params.studio.session` (stamped in one place
  per way out — `withSession` in `lib/workflows/client.ts` runWorkflow / runDefinition, `startSwap`, `startVideoSwap`);
  Keyframe's and Draw's browser tries carry `session`. The strip reads one session's runs (`useStudioRuns`, the
  PostgREST filter per session; Show older pages within it). Try numbers count within the session.
- Deleting a session deletes that row only: no run, no picture — everything stays in History / All generations.
- The strip 172 → 196 high.

**Not done:** moving a try between sessions; sessions in History.
