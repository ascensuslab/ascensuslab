"use client";

// The character page's "Her look" section (CSW6, 2026-12-01): her words in the Character swap prompt, kept in
// characters.settings.look (src/lib/characterSwap/look.ts). The five fields the swap reads (her hair, what her body
// pictures give in Pose match and in Body match, what they wear, the age line) side by side, the reel's three folded
// under "For video swaps"; an empty field is left out of the prompt (her pictures decide; never Aria's words). Under them, the
// Body match header as her look writes it. Save writes the look alone (PATCH /api/characters: the settings without
// `body`, so her saved body look stays; all fields empty clears it); Put it back drops the draft.

import { useMemo, useState } from "react";
import { updateCharacter, type CharacterWithAssets } from "@/lib/characters";
import { LOOK_FIELDS, checkLook, lookOf, readStoredLook, type LookKey, type StoredLook } from "@/lib/characterSwap/look";
import { bodyHeader } from "@/lib/characterSwap/templates";
import { toast } from "@/components/ui/feedback";

type Draft = Partial<Record<LookKey, string>>;
const asDraft = (l: StoredLook | null): Draft => Object.fromEntries(LOOK_FIELDS.map((f) => [f.key, l?.[f.key] ?? ""]));
const same = (a: Draft, b: Draft) => LOOK_FIELDS.every((f) => (a[f.key] ?? "").trim() === (b[f.key] ?? "").trim());

export default function HerLook({ c, phone, onSaved }: { c: CharacterWithAssets; phone: boolean; onSaved: (next: CharacterWithAssets) => void }) {
  const stored = useMemo(() => readStoredLook(c.settings?.look), [c.settings?.look]);
  const base = useMemo(() => asDraft(stored), [stored]);
  const [draft, setDraft] = useState<Draft>(base);
  const [saving, setSaving] = useState(false);
  const [seen, setSeen] = useState(base);
  // a newer read of her (another tab, a save) replaces an untouched draft
  if (seen !== base) {
    setSeen(base);
    if (same(draft, seen)) setDraft(base);
  }
  const dirty = !same(draft, base);
  const preview = bodyHeader(lookOf(draft));

  const save = async () => {
    const checked = checkLook(draft);
    if (!checked.ok) return toast({ kind: "err", title: "Not saved", detail: checked.error });
    setSaving(true);
    try {
      const s = c.settings ?? {};
      const next = await updateCharacter(c.id, {
        settings: {
          ...(s.resolution ? { resolution: s.resolution } : {}),
          ...(s.ratio ? { ratio: s.ratio } : {}),
          ...(s.describe !== undefined ? { describe: s.describe } : {}),
          look: checked.look,
        },
      });
      onSaved(next);
      toast({ kind: "ok", title: checked.look ? "Her look is saved" : "Her look is cleared", detail: checked.look ? "The next Character swap writes her with it." : "The Character swap writes no look words for her: her pictures decide." });
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  const field = (f: (typeof LOOK_FIELDS)[number]) => (
    <label key={f.key} className="ch-lookf">
      <span className="l">
        {f.label} <span className="faint">{f.hint}</span>
      </span>
      <textarea
        className="ch-field ta"
        rows={2}
        value={draft[f.key] ?? ""}
        placeholder="Empty: left out, her pictures decide"
        spellCheck={false}
        onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
      />
    </label>
  );

  return (
    <section className="ch-sec ch-look" aria-label="Her look" data-testid="character-look">
      <div className="ch-sech">
        <span className="t">Her look</span>
        <span className="s">{stored ? "Her words in the Character swap prompt" : "None yet: the Character swap writes no look words for her, her pictures decide"}</span>
        <span className="sp" />
        {dirty ? (
          <>
            <button type="button" className="ch-libadd" disabled={saving} onClick={() => setDraft(base)}>
              Put it back
            </button>
            <button type="button" className="ch-libadd on" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save"}
            </button>
          </>
        ) : null}
      </div>
      <div className={phone ? "ch-lookgrid one" : "ch-lookgrid"}>{LOOK_FIELDS.filter((f) => f.swap).map(field)}</div>
      <details className="ch-lookreel">
        <summary>For video swaps</summary>
        <div className={phone ? "ch-lookgrid one" : "ch-lookgrid"}>{LOOK_FIELDS.filter((f) => !f.swap).map(field)}</div>
      </details>
      <div className="ch-lookprev">
        <span className="l">In the prompt (Body match)</span>
        <p>{preview}</p>
      </div>
    </section>
  );
}
