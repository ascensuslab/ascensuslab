# Addendum 07 — Describe, History, Auth, Credits

The last four surfaces from the inventory. Nothing here needs an answer from you before you build; the open questions at the bottom are numbers, not designs.

## Files

```
screens/describe.html            image + instruction → description
screens/history.html             History · Generations (default scope)
screens/history-describes.html   History · Describes
screens/history-batches.html     History · Batches (shipped in ADDENDUM-06)
screens/auth.html                log in
screens/auth-signup.html         sign up
screens/credits.html             balance, packs, ledger
```

## Describe

Two panes: source at a fixed 430px on a sunk background, output filling the rest. **The description is the hero**, so it gets a 640px measure at 15px/1.62 — this is the one surface in the product where someone reads a paragraph rather than scans a value, and 12.5px body text would be wrong here.

The instruction sits *above* the output with five presets below it: `For i2i reuse · Clothing & styling · Scene & lighting · Pose & framing · Plain caption`. Presets are the real design decision — nobody wants to type "describe this so it can be reused as an i2i prompt" twice, and the presets teach what the tool is for. They're editable text, not modes; picking one fills the textarea.

**Primary action is `Use as prompt in Studio`, not Copy.** Describe exists to feed generation; the round-trip through the clipboard is the thing to remove. `Send to Bulk` sits beside it for the batch path.

Model line states one model, no picker, 1 cr flat — as specified.

## History

Three scopes, and each one is shaped by its payload rather than forced into one list:

- **Generations** (default) — an 8-across grid, grouped by day. Media leads, same tile and hover language as Studio. Selection drives the right rail: full params, `Reuse exact inputs` as primary, Pin and Delete beneath.
- **Batches** — the row from ADDENDUM-06, unchanged.
- **Describes** — a two-line text excerpt with a small source thumb. A thumbnail strip would be wrong here: the text *is* the artefact.

Day headers are sticky and carry per-day counts and cost. The header line shows the lifetime total (`3,418 generations · 341,800 cr`), which is also the honest answer to "what have I spent" — it reconciles with the Credits ledger.

Search placeholder changes per scope (`prompt, seed or trigger` / `name, template or trigger` / `description text`) because the searchable field genuinely differs.

## Auth

The only surface outside the shell, so it gets no rail — instead **a full-bleed wall of real renders** on the left, with the form on a 620px panel at right. That's the one place in this product where showing output is marketing rather than work, and it costs nothing: the images already exist.

Login shows the error state inline (wrong credentials) since that's the state worth designing. Signup adds a name field and states the **free grant up front** — `1,000 credits — 10 images, no card required` — because "how much do I get" is the question that decides whether someone signs up.

Everything else is deliberately minimal: email, password, one button. No SSO, no social, per the brief.

## Credits

Balance is stated **in runway, not just currency**: `40,200` next to `402 images · 40 videos · ~9 days at your rate`. A credit number alone means nothing; images-remaining is the unit the user thinks in.

Three packs with the middle marked best value. `What things cost` states all four rates plainly including `failed · 0 cr · auto-refund`, because the refund policy is a trust surface and hiding it in a tooltip wastes it.

The **ledger reconciles with History** — every row links to the batch or the generations it paid for. Purchases and refunds are green and signed. This is the panel that answers "where did 24,000 credits go", and it should never be a mystery.

Right rail carries a **low-balance threshold** with a concrete note — `≈ 50 images. A 500-image bulk run needs 50,000.` A bulk user who runs out mid-batch has a bad day; the threshold should be set against batch size, not a round number.

## Two numbers I need from you

1. **Pack prices are placeholders** — `$20 / 10k`, `$85 / 50k`, `$300 / 200k`. I picked them to show the shape (discount ladder, middle-tier anchor). Replace with real pricing; the layout holds any three.
2. **Free signup grant** — I've stated 1,000 credits. If it's a different number, or there's no grant, tell me and I'll change the line (and if there's no grant, the signup framing changes more than the number does).

## That closes the inventory

Every surface in `reference/functional-inventory.html` now has a design. What's left is what you turn up while building — send it and I'll fix the design rather than have you work around it.
