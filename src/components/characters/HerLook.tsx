"use client";

// The character page's "Her description" (HD1, 2026-12-11 — was CSW6's "Her look" with five boxes + three for video):
// ONE free text, kept in characters.settings.look.description (src/lib/characterSwap/look.ts), and a switch per engine
// that reads it (Character swap · Krea 2; off = settings.look.off). Before she has one, the box starts from her old words
// (her hair, Krea 2's character details — descriptionOf); Save makes it hers. Under it, the Body match header as it is
// written with her description. Save writes the look alone (PATCH /api/characters: the settings without `body`, so her
// saved body look stays); the old boxes' words stay stored (old runs read their own inputs, never these).

import { useMemo, useState } from "react";
import { updateCharacter, type CharacterWithAssets } from "@/lib/characters";
import { LOOK_USES, checkLook, descriptionOf, lookOf, readStoredLook, type LookUse } from "@/lib/characterSwap/look";
import { bodyHeader } from "@/lib/characterSwap/templates";
import { readKrea2Config } from "@/lib/krea2/loras";
import { toast } from "@/components/ui/feedback";

type Draft = { description: string; off: LookUse[] };
const same = (a: Draft, b: Draft) => a.description.trim() === b.description.trim() && a.off.join() === b.off.join();

export default function HerLook({ c, phone, onSaved }: { c: CharacterWithAssets; phone: boolean; onSaved: (next: CharacterWithAssets) => void }) {
  const stored = useMemo(() => readStoredLook(c.settings?.look), [c.settings?.look]);
  const details = useMemo(() => readKrea2Config(c.settings?.krea2)?.details ?? null, [c.settings?.krea2]);
  const base = useMemo<Draft>(() => ({ description: descriptionOf(stored, details), off: stored?.off ?? [] }), [stored, details]);
  const [draft, setDraft] = useState<Draft>(base);
  const [saving, setSaving] = useState(false);
  const [seen, setSeen] = useState(base);
  // a newer read of her (another tab, a save) replaces an untouched draft
  if (seen !== base) {
    setSeen(base);
    if (same(draft, seen)) setDraft(base);
  }
  // her own saved text, or still the old words (unsaved): Save is offered for those too
  const dirty = !same(draft, base) || (!stored?.description && !!draft.description.trim());
  const preview = bodyHeader(lookOf({ description: draft.description }));

  const save = async () => {
    // the old boxes' words are kept as stored (runs made before carry their own); the description and the switches replace
    // an emptied box is saved as "" (wave 4 A6): she has none, and the old words never seed it again
    const next = { ...(stored ?? {}), description: draft.description.trim(), off: draft.off.length ? draft.off : undefined };
    const checked = checkLook(next);
    if (!checked.ok) return toast({ kind: "err", title: "Not saved", detail: checked.error });
    setSaving(true);
    try {
      const s = c.settings ?? {};
      const saved = await updateCharacter(c.id, {
        settings: {
          ...(s.resolution ? { resolution: s.resolution } : {}),
          ...(s.ratio ? { ratio: s.ratio } : {}),
          ...(s.describe !== undefined ? { describe: s.describe } : {}),
          look: checked.look,
        },
      });
      onSaved(saved);
      toast({ kind: "ok", title: "Her description is saved", detail: "The next tries of the engines switched on below write her with it." });
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  const toggle = (k: LookUse) => setDraft((d) => ({ ...d, off: d.off.includes(k) ? d.off.filter((x) => x !== k) : [...d.off, k].sort() }));

  return (
    <section className="ch-sec ch-look" aria-label="Her description" data-testid="character-look">
      <div className="ch-sech">
        <span className="t">Her description</span>
        <span className="s">{draft.description.trim() ? "Used by the engines switched on below" : "None: her pictures alone decide"}</span>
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
      <textarea
        className="ch-field ta ch-desc"
        rows={phone ? 5 : 4}
        value={draft.description}
        placeholder="e.g. long, straight auburn copper-brown hair; very large full natural bust, narrow waist, curvy hips"
        spellCheck={false}
        onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
      />
      <div className="ch-uses" role="group" aria-label="Used by">
        <span className="l">Used by</span>
        {LOOK_USES.map((u) => (
          <label key={u.key} className="ch-use" title={u.hint}>
            <input type="checkbox" checked={!draft.off.includes(u.key)} onChange={() => toggle(u.key)} />
            {u.label}
          </label>
        ))}
      </div>
      <div className="ch-lookprev">
        <span className="l">In the Character swap prompt (Body match)</span>
        <p>{preview}</p>
      </div>
    </section>
  );
}
