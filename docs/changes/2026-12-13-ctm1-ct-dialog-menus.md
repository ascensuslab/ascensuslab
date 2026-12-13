# CTM1 · The Send dialog: the app's own dropdowns, a tidier Native Export panel

**Date:** 2026-12-13 (agency agent). Interface only: the settings, their keys, defaults, payload and saved values are unchanged.

- **Dropdowns** — Country, City, Device and Publish target were native `<select>`s; they are now the app's `Menu`
  (`blueprints/bits.tsx`) with its new optional `field` prop. Without the prop a Menu is as before.
- **`field`** — the Menu as a form's field: named by its visible label, the list as wide as its button and over the dialog
  (z 95), held to the room on the side it opens (`ui/popFit.ts`, AnchoredPop `fit`), the focus in the open list (↑ ↓ Home End,
  typing finds, Enter / Space pick, Tab moves on) and back on the button when it closes.
- **The dialog's keys** (`ctExport/dialogKeys.ts`) — the list is portalled to `<body>`, outside the card, where an Enter used to
  mean Send. While a list is open no key sends or cancels: Enter picks, Esc closes the list. A press outside closes the list
  and is not the scrim's Cancel. CtDialog's listeners are registered once, so they always run before the open list's.
- **The panel** — one height per row, full-width buttons, More settings as a disclosure row that says what differs from the
  defaults while closed, the on / off settings as switch rows.
- `blueprints.css` is loaded by the three pages the dialog opens on (Feed, Saved, `/o/<labId>`).

Checks: `npm run native-export:golden` (g).
