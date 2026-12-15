# SR1 · Settings: the frame, Account, API keys, Connections (2026-12-15)

**Ask (Bartolic, 2026-12-15):** *"redesign the settings tab … use design tool to make some good mockups"*. The mock-up canvas
(https://claude.ai/artifact/JzYgNqQasokNZsLkwK9jNh) was OK'd at 15:07Z (*"looks good"*). Three slices build it in parallel:
SR1 (this one — the frame and three sections), and the Team and Activity sections in their own slices. The shared contract
(`settings/SectionHead.tsx` + `section.css`, the `TeamSection` / `ActivitySection` stubs) came first (SR0).

**The frame** (`settings/SettingsPage.tsx`, `settings.css`): one long column of boxes became a sidebar of sections on the left and
ONE section on the right. The sidebar: "Settings" (20/600) in the 60 px title row, 32 px rows (a 16 px stroke icon + the label; the
current one `--m-sel` + 600; Team shows its head count), Costs last → `/credits`. The hash is the section — `#account` (the default),
`#keys`, `#connect` (+ `#hub`), `#members` (+ `#team`), `#activity`; a hash change switches in place (hash-only links push the
history without a `hashchange`, so the frame also re-reads the hash when the router's search params change). Owners see all six
rows (Team only in a team); a manager sees Account, API keys, Connections, Costs — `#members` / `#activity` give Account. The
phone: no sidebar; `/settings` is the list of sections (44 px rows), a section is a pushed screen (Back → the list). The Trend Hub
sign-in's way back `/settings?hub=<notice>#hub` lands on Connections with its notice.

**Account** (`settings/AccountSection.tsx`, was `AccountBox.tsx`): a flush panel of 56 px rows — Email (read only), Username (the
field + Save: the route and the rule as before), Password ("Change password" → the sign-in page's reset mail, the toast "Check your
email"), Team ("Ascensus Lab · Owner" / "· Manager"; none in a personal account), and for a manager with a cap the Daily cap row
("$8.20 of $25 used today", a 2 px bar green / amber from 70 % / red at 100 %, "Set by the owners. Resets at midnight UTC."). The
profile GET answers `cap: { usd, spentUsd } | null` (`memberCap.capToday` — the run gate's own read). A quiet Sign out under it (the
account menu's sign-out, shared as `AccountMenu.useSignOut`).

**API keys** (`settings/KeysSection.tsx`, was `costs/KeysBox.tsx`): per provider a group label with the count + a quiet Add key,
then a table — Name · Key (`····last4`) · Balance (RunPod: Endpoint) · "In use" or "Use this key" · icon buttons check again /
rename / remove (confirmed red). A failed balance read is the amber tag "Could not check" + its words. Add key is an inline row
(Name, the key in a password field, black "Save key", Cancel) — the key dialog is no longer opened from here. A manager: no Add /
Use / rename / remove, one line "Only owners change keys.".

**Connections** (`settings/ConnectionsSection.tsx`): two cards of one shape. The Claude connector (`ConnectPanel.ConnectCard`):
"Connected · last used …" / "Not connected"; Show details + red Disconnect (= revoke the current URL), or black Connect (= make one;
the URL shown once with Copy). The details hold what the box showed: the URL (masked + New URL, older URLs, RI2's machine keys),
Agent on, Daily cap, Jobs at once, Today, and one Set up line + "Copy Claude Code command". Trend Hub (`HubConnectBox.HubCard`): the
state line, black Connect / red Disconnect, the notice. The explaining paragraphs went (the auto-link sentence is the Not connected
line's tooltip).

**Also:** the account menu's Connect row went (Connections is one click from Settings). Dead code out: `SettingsBoxes`, the desktop /
phone double wiring, `ConnectBody` / `ConnectBoxView` / `ConnectBox`, `HubConnectBoxView` / `HubConnectBox`, the `*_ANCHOR`s, the
Keys / connector / Trend Hub / `.ac-*` CSS. No migration; no route added; the profile GET gained `cap`.

**Repinned goldens** (each old check replaced by one proving the same behaviour on the new markup): `team:golden` N (API keys per
role, the frame's sections / hashes / sidebar), O (the profile route's `cap`, `capToday`, AccountView's rows, the cap bar, Account
first), H (the menu without Connect, the shared sign-out), and one line each in F (the frame mounts `TeamSection` for an owner in a
team) and X (the frame mounts `ActivitySection` for owners); `shell:golden` C (the menu's rows and strings, the phone's);
`hub:golden` K (the Trend Hub card: states, notices, Connect / Disconnect, Connections holding it) and M (the auto-link words as the
tooltip); `brand:golden` A/B (`ConnectCard`'s `claude mcp add` line); `dubbing:golden` (the menu's rows).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · team 328 passed / 4 failed (E, I, M, X — the same four red at SR0, not this
slice's) · shell-ui 148/148 · hub 134/134 · hardening 126/126 · keys 115/115 · raw-intake 37/37 · brand 38/39 (D — `studio/enhance.ts`,
red at SR0 too) · dubbing, feed-early, kept-lists, library-early, playground-grid, profiles-early, saved-early, studio-open,
studio-open-kept, character-early, voice-engine, history-ui, workflows:routes all green. Not run in this slice (the brief): `npm run
build` and the logged-in walk — Fable runs them on the merged three slices.
