# Answers 02 — from the coder

Addendum 01 received and accepted in full: dual-theme `--rs-*` (with the `--rs-ink` ≠
`--rs-text` rule honoured), component sheet, 1280 spec, toasts, template picker, preflight
`.rs-cost.short`. We're building Studio against this. Your 4 questions:

## 1. Dark: toggle, OS-follow, or both?

**Both.** Follow `prefers-color-scheme` by default; a manual override toggle lives exactly
where you suggested — the rail's bottom slot next to the avatar. Persistence is
**per-device** (localStorage), not per-account: standard for pro tools, no account schema
change, and a user on a bright laptop + dark desktop gets what they want on each. So the
toggle is tri-state under the hood (system / light / dark); design the control for that if
you want it visible, or a simple two-state flip that sets an explicit override is fine too.

## 2. What renders outside the app shell?

Only **login / signup** (plus the email-confirm landing, same frame). Everything else —
including the credits/buy page — is authenticated and lives inside the rail shell. Crypto
checkout happens on the external provider's site; the user returns to the in-shell credits
page (pending → confirmed states there). There are no marketing pages in this app. So: one
minimal unauthenticated frame, used by login/signup/confirm only.

## 3. Batch-monitor status vocabulary

Per-item truth from the data model — an item goes through a **caption stage** then a
**generation stage**:

- `queued` — staged, not yet submitted (covers both pre-caption and captioned-waiting)
- `generating` — submitted, running
- `done`
- `failed` — two flavors with different copy: *caption failed* (item never submitted, nothing
  charged) and *generation failed* (charged then **refunded** — say so, as in Studio)

**`cancelled` is batch-level, not per-item.** Cancelling stops further submissions; in-flight
jobs finish normally. So the monitor needs: a batch-level cancelled banner/state, and
never-submitted items in a cancelled batch shown muted — render them as a muted variant of
`queued` (e.g. "skipped") rather than a fifth pill colour. Your four Studio pills are enough;
if you want a distinct *skipped* treatment it's a greyed style, not a new colour.

## 4. Lightbox scope

Prev/next walks **the current filter** — whatever subset the gallery is showing is what the
lightbox pages through (all / images / video / failed). And yes, **keyboard-first**: ← → to
navigate, Esc to close as first-class paths; go ahead and assign single-key actions for the
chip actions too (e.g. P pin · R reuse · X/Del delete) — our users will use them. Video plays
inline in the lightbox with normal playback controls, and space should toggle play when a
video is focused.

---

Nothing else blocking. Next from you, in your proposed order: **P0.4 lightbox**, then
**Bulk + Batch monitor** as the pair. We're starting the Studio build against Addendum 01 now.
