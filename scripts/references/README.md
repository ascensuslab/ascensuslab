# scripts/references — the character reference kit

Tools and the complete history of the first reference program (2026-11-10). **Read `docs/CHARACTER_REFERENCES.md`
first**: it is the playbook (the 18 slots, the procedure from one face + one body reference, the prompts that worked,
what was scrapped).

- `atlas.py` — Atlas Cloud client: upload, free quote, paid submit with a ledger and a budget, wait + download.
  The key's value comes from the environment (`ATLAS_KEY_ENV` names the variable; default `ATLAS_API_KEY_DANIEL`).
- `inpaint.py` + `facebox.swift`, `chin.swift`, `lift.swift` — local, free: face box, chin line, subject cut-out,
  "take only the changed region" composites. Build the Swift helpers once: `swiftc -O facebox.swift -o facebox`.
- `history/` — every round script as it ran, the ledger of all 453 entries with their prompts
  (`ledger-2026-11-10.json`: `final` = the picture's name in the finished set, `dropped` = not kept), the review page
  with Keep buttons, the numbering / sheet scripts and the all-characters page.

Paid generation happens only on the owner's word and inside his cap. Working files (`ledger.json`, `uploads.json`,
`out/`, `in*/`, the built helpers) are git-ignored here; the pictures themselves never go into git.
