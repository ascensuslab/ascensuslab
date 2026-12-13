# 2026-12-13 · OP9 (v) · Two more pins for the real 307s (no code change)

The audit's read of #375 found two plants that stayed green. Both are now pinned:

- **The rewrite carries the request** (`mw-hops`, 24). A session the middleware has just refreshed (an expired access
  token plus a refresh token) still has `/o/<labId>` rewritten to `/go`. The route gets the NEW session in its cookie
  header (`x-middleware-override-headers` names `cookie`, and `x-middleware-request-cookie` holds the new token), and
  the answer sets the same token. With `NextResponse.rewrite(url)` and no `{ request }`, the route would read the old,
  expired session. That plant is now red.
- **A carousel's slides are read without the archived ones** (`redirect-routes`, 24). This is openTargetOf's
  `.is("archived_at", null)` on the slides read, an old filter moved with the code. The fixture is a carousel whose first
  slide is in the Trash: it opens on History's entry, the second slide's id, with the item where History shows it. An
  archived slide itself is not found. Without the filter, the answer names the archived slide's id. That plant is now
  red.
