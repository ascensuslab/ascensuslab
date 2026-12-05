# CT7 · Export audit fixes (2026-12-05)

The audit of "Send to Content Tracker" (CT1–CT6) found eleven faults. What changed, and why.

1. **The gate is the account's, not only the person's.** `user.id` is the ACCOUNT whose content goes; the gate read only the
   person's e-mail, so a manager with an ordinary e-mail on a CLIENT account passed it (the agency's model list, `ct_model`,
   a client's content in the agency's Content Tracker). `ctAccountGate` (server.ts) now also refuses when the account
   OWNER's e-mail is a client e-mail — one `auth.admin.getUserById` for a member, none for an owner acting for themself. The
   lookup failing → 503 `lab_error` (fails closed, never taken for "not connected").
   **CT7b: the owner check is diagnostic only.** In production it refused every member of the agency's own account (403
   `not_connected`, cause unknown); it now never refuses nor 503s, and `GET /api/ct-export/models` reports `owner_check`
   (`ok` / `owner_missing` / `owner_client` / `unchecked`). It will be enforced again once production's answer is known.
   **CT7c: an account allow-list replaces the owner e-mail check.** Production's `owner_check` answered `owner_client` for
   the agency's own team: the agency's account owner has an address on the brand's client domain, so no e-mail can tell an
   agency account from a client one. The lookup (`ownerEmailOf`) and `owner_check` are gone. Instead, the server-only env
   `CT_EXPORT_ACCOUNT_IDS` (account uuids, separated by commas and/or spaces; trimmed, case-insensitive; anything not a uuid
   ignored): when it holds at least one valid id, `user.id` (the ACCOUNT) must be on it, else 403 `not_connected`, on every
   `/api/ct-export/*` route, with no lookup. Unset, empty or no valid id → the person check only, exactly as before.
   `GET /api/ct-export/models` now reports `account_lock` (`on` / `off`). To turn it on: put the agency's account id(s) in
   `CT_EXPORT_ACCOUNT_IDS` on Vercel (Production) and redeploy; check `account_lock` = `on` and that the agency's team
   still sees the models.
2. **One character answer no longer fails the rest of a batch.** `characterChoiceOf`: the character asked is used when the
   file is saved for her; else a file saved for ONE character goes to hers; several and the asked one not among them stays
   `character_mismatch`. The client keeps the answer per file (`character_id` on each item) and asks again, for those
   files only, when a mismatch names several characters.
3. **The activity log says one row per real send.** `/api/ct-export/status` (the marks' poll, dozens per send) and the new
   `/api/ct-export/check` (the dry check before the question — a cancelled send sent nothing) are in `NOT_LOGGED`.
   `POST /api/ct-export` = "Sent to the Content Tracker", once per send.
4. **No stuck "Sending…".** Only `done` is "already in the Content Tracker"; queued / running are "Already being sent…" —
   not counted, not sent again. The polls go on after the fast 2 minutes: every 20 s for 20 more minutes, and once when
   the tab comes back (`ctPollDelayOf`), so a slow video or the CT's own "failed after 3 attempts" ends up shown with its
   Try again.
5. **Marks survive a change of the tiles.** `useCtStatus` keeps its map across new Feed outputs / Saved changes, reads only
   the files not known yet (or still moving), and a failed read wipes nothing.
6. **One failed first read no longer hides the feature.** Only a 403 `not_connected` (or a connected answer) is kept for
   the page; any other failure is read again at the next need (`gateOfAnswer`, the tab coming back).
7. **A file the CT no longer has loses its mark.** An answer with no state replaces the entry (`mergeCtState`) instead of
   being merged over the old state.
8. **Unique file names in the CT.** Every file arrived as `output_0.png`. Now
   `lab-<YYYYMMDD of the generation>-<first 8 of its id>-<file number from 1>.<ext>`, ASCII only, the URL's extension kept
   (`created_at` added to the outputs read).
9. **The Lab's errors in the Lab's words.** A 401 from the Lab → "Your session ended: sign in again."; a 403 → "This
   account can't send to the Content Tracker."; a 500 / 503 / no answer → "The Lab hit an error: try again." The CT's
   wordings stay for the CT's errors (502 `ct_unreachable`, per-item `ct_refused`). An unreadable CT model list is
   `ct_unreachable`, and an empty one has its own words (never "didn't answer").
10. **Feed: a failed read of a row's files is retried.** `readRowFiles` un-marks the ids whose read failed.
11. **"Added by" never carries a full e-mail.** The person's name; with none, the part of the e-mail before `@`.

Golden: `npm run ct:golden` section (o) proves 1 (CT7c: the allow-list unset / account on it / client account + normal-mail manager → 403 / garbage = unset / trimmed, any case), 2, 3,
4 (the wording and the pace), 6, 7, 8, 9 and 11. 5 and 10 are hook / effect behaviour, not covered by a golden.
