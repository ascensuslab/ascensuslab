# VA1 — View as a manager (2026-12-12)

**Asked:** Bartolic, 12-12 14:08Z: "i want a feature for owners to be able to see the website through normal user eyes
and when that happens always on top of the website it shows ur looking through that view". It came right after he asked
whether "Her voice" in the Video Studio shows to everyone (it does not: the RealVoice gate, PR 307).

## What "a normal user" is here
A **manager seat on the agency's team** (Andrei, Rhein and the other non-owners). Checked on production 12-12: no login
on a client domain exists, so the manager is the most limited role anyone uses. No role picker (not asked for).

## What it does
- **The switch:** the account menu's switch group (under the identity, after the workspace rows) gets a last row,
  "View as a manager", for the agency's owners only (a live owner seat on the agency team account, `agencyOwnerSeat`), and
  for anyone else the mode would change (an owner seat acting in a team), so a browser left in the mode always shows the
  way back. While on, the row reads "Back to owner view" and the identity's role reads Manager.
- **The notice:** while on, every page carries "● Viewing as a manager | Back to owner view" fixed at the top centre,
  over the strip's empty middle (the phone: just under its strip). It is the floating view control's glass object
  (`.vt` + `.vt-glass`) with an amber status dot. It is drawn outside `.st-app`, at z 200, so the lightbox, the Library
  and dialogs never cover it. Its button turns the mode off.
- **Where it lives:** a per-browser cookie `rs_view_as=manager` for a year, until it is turned off (like the theme: no
  column, no migration). A switch sets or clears it and loads the page again, so the layout reads every gate afresh.
- **It only narrows.** While on, the gates answer as for a manager. Nothing reads the cookie to allow anything, so
  setting it by hand can only take your own rights away.
  - The session's role (`apiRoute.ts` `requireUser` / `currentActor` → `roleOf` → `viewAs.ts seenRole`): an owner seat
    acting in a team reads as a manager, per request, after the cached identity. In a personal account the person stays
    its owner, because a manager owns their personal account too. So, in the team: no key adds or changes, no Members box
    or members route, no favourites edit, no Delete forever in the Trash, no Hub deletes. The daily cap is not applied:
    it reads the seat's row in the database (an owner row has none).
  - The agency's extras (`voice/ownerGate.ts`): `rvAllowedFor` answers off first (the RV_PREVIEW_EMAILS list too), so
    Make her say, Her voice, the Voice engine (Dubbing + Lip-sync), the Dubbing page and its menu row, and every
    `/api/voice/*` route are gone (404, as for anyone off the gate). `agencyOwner` answers off first, so the Playground's
    New models button and the sync's POST are gone. Only the (app) layout asks the real seat (`agencyOwnerSeat`, React
    cache: one read per page render), to know whom to offer the switch.
  - The browser's team seed (the (app) layout): its `role` is narrowed the same way, so every `useTeam().role` check
    (Settings › Members and Keys, the key dialog, the Trash, the Engine menu's favourites) draws the manager's screen.
- **Not changed:** the person stays signed in as themself, with their own account and data. The Claude connector (MCP
  token) is not a browser, so it ignores the mode. Adam's voice features themselves are untouched; only their visibility
  check reads the mode.

## Files
`src/lib/viewAs.ts` (pure: the cookie, `seenRole`, the words) · `src/lib/viewAsServer.ts` (`viewingAsManager`, the
cookie of the request) · `src/lib/apiRoute.ts` (`roleOf`) · `src/lib/voice/ownerGate.ts` (`agencyOwner` / `agencyOwnerSeat`,
`rvAllowedFor`) · `src/app/(app)/layout.tsx` (who is offered, the seed's role, `AccountInfo.viewAs`) ·
`src/components/shell/ViewAsNotice.tsx` (the notice, `setViewAs`) · `AccountMenu.tsx` (the row) · `Strip.tsx` /
`AppShell.tsx` (the wiring) · `src/app/hairline.css` (`.va-*`).

## Pin
`team-golden` VA: `seenRole`, the cookie line, the menu's row on / off / alone / not offered, the notice's markup, the
wiring (the role through `roleOf` in both session readers, both gates answer off first, no route asks the real seat, the
notice outside `.st-app` at z 200). The four `team-golden` reds (E, I, M, X) are on main already.
