# 2026-11-27 · TR3 · every delete recoverable, Undo, only owners delete for good

Bartolic: "we wanna allow everyone a lot of access but it cant hurt what we can built … a popup comes for some time on screen
to recover and only the owners can actually finalize the deletion".

- The 30-day purge is off: the Trash keeps everything until an owner presses **Delete forever** (owners only, server-checked:
  `POST /api/trash/purge`). Files are never deleted.
- Studio templates and presets go to the Trash (they were hard-deleted).
- An **Undo** toast (10 s) after every delete: characters, references, Library pictures, Saved folders and saves, templates,
  presets, Feed outputs. Deletes made together share one toast.
- SQL: `supabase/2026-11-27-trash-owner-final.sql` (trash_delete takes workflow_presets; `purge-trash` unscheduled). Apply it
  BEFORE this release deploys.
- Not covered: Trending Hub deletes (Adam's feed's own data).
- Gates: tsc 0 · lint 0 errors · goldens: library-ui 162/162 and workflows-routes 237/237 (repinned: the copy, `trash` in the
  DELETE answer), team 301/302 (EM4 fails on main too), feed-ui, history-ui, saved, shell-ui, models-page, mcp, mcp-saved,
  mcp-notes, wardrobe-links, references, workflows-presets green; mcp-manage has the same 14 failures as main.
