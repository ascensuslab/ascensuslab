"use client";

// The run's VALUES on the Workflows screen (slice U3a, 2026-10-12; CHANGES §8.3 / §8.11 "Presets"). A preset = a
// workflow + its saved values. The screen holds the values a run would take: the inputs' defaults < the open preset's
// saved values < what was changed here (`edits` — a hand-off's values, the Run popover's notes, an input node's field).
//   edited      a changed value differs from the saved one (the preset's, else the default) → "· edited" + Save preset
//   pick        the switcher / a preset row loads that preset's values FOR REAL (the edits go)
//   save        Save preset: the values into the open preset ("Saved to “{preset}”"); Save as preset with none open: a
//               new preset under a name ("Saved as a new preset") — POST /api/workflows/presets (presetDraft: the run's
//               own media are never kept)
// The definition is not touched here (a value is not an edit of the workflow: a system workflow is not copied for it).

import { useCallback, useMemo, useState } from "react";
import { deletePreset, savePreset, type PresetCard } from "@/lib/workflows/client";
import type { InputSpec } from "@/lib/workflows/types";
import { toast } from "@/components/ui/feedback";
import { presetDraft } from "@/components/run/runSheetView";
import { readPeople } from "@/components/run/people";
import { showToast } from "./hwToast";
import { WF_WORDS, savedToWords } from "./screenView";

type Obj = Record<string, unknown>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** the inputs' declared defaults */
export function defaultsOf(inputs: readonly InputSpec[]): Obj {
  const out: Obj = {};
  for (const i of inputs) if (i.default !== undefined) out[i.key] = i.default;
  return out;
}
/** the keys whose value differs from the saved one */
export function editedKeys(edits: Obj, saved: Obj): string[] {
  return Object.keys(edits).filter((k) => !same(edits[k], saved[k]));
}

export function useRunValues(p: {
  inputs: readonly InputSpec[];
  /** this workflow's presets (the library's) */
  presets: readonly PresetCard[];
  /** where a new preset is saved (the workflow's ref: its id, or builtin:<slug>) */
  workflowRef: string | null;
  /** the preset the address names (?preset=) */
  presetParam: string | null;
  onSaved: () => void;
  /** a preset deleted: off the library at once */
  onDropped?: (id: string) => void;
  /** a preset renamed: its row says so at once */
  onRenamed?: (id: string, name: string) => void;
}) {
  const { inputs, presets, workflowRef, presetParam, onSaved, onDropped, onRenamed } = p;
  const [presetId, setPresetId] = useState<string | null>(presetParam);
  const [seenParam, setSeenParam] = useState(presetParam);
  const [edits, setEdits] = useState<Obj>({});
  if (presetParam !== seenParam) {
    setSeenParam(presetParam);
    setPresetId(presetParam);
    setEdits({});
  }
  const preset = presets.find((x) => x.id === presetId) ?? null;
  const defaults = useMemo(() => defaultsOf(inputs), [inputs]);
  const saved = useMemo(() => ({ ...defaults, ...(preset?.values ?? {}) }), [defaults, preset]);
  const values = useMemo(() => ({ ...saved, ...edits }), [saved, edits]);
  const changed = useMemo(() => editedKeys(edits, saved), [edits, saved]);
  const edited = !!preset && changed.length > 0;

  const setValue = useCallback((key: string, v: unknown) => setEdits((e) => ({ ...e, [key]: v })), []);
  const give = useCallback((vals: Obj) => setEdits((e) => ({ ...e, ...vals })), []);
  const pick = useCallback((id: string | null) => {
    setPresetId(id);
    setEdits({});
  }, []);
  // (a preset that is gone — deleted elsewhere — finds nothing: the screen shows no preset)

  const characterOf = (v: Obj): string | null => {
    for (const i of inputs) {
      if (i.type === "list" && i.item === "character") return readPeople(v[i.key])[0]?.characterId ?? null;
      if (i.type === "character" && typeof v[i.key] === "string") return v[i.key] as string;
    }
    return null;
  };
  /** Save preset (the open one), or a new one under `name` */
  const save = useCallback(
    async (name?: string): Promise<PresetCard | null> => {
      if (!workflowRef) return null;
      try {
        const out = await savePreset({
          ...(preset && !name ? { id: preset.id } : {}),
          workflow: preset?.workflow ?? workflowRef,
          name: name ?? preset?.name ?? "Preset",
          values: presetDraft(inputs as InputSpec[], values),
          characterId: characterOf(values),
        });
        showToast(preset && !name ? savedToWords(out.name) : WF_WORDS.toastSavedNew);
        setPresetId(out.id);
        setEdits({});
        onSaved();
        return out;
      } catch (e) {
        toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
        return null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workflowRef, preset, inputs, values, onSaved],
  );
  const rename = useCallback(
    async (x: PresetCard, name: string) => {
      try {
        await savePreset({ id: x.id, workflow: x.workflow ?? workflowRef ?? "", name, values: x.values, characterId: x.characterId });
        onRenamed?.(x.id, name);
        onSaved();
      } catch (e) {
        toast({ kind: "err", title: "Not renamed", detail: e instanceof Error ? e.message : String(e) });
      }
    },
    [workflowRef, onSaved, onRenamed],
  );
  const remove = useCallback(
    async (x: PresetCard) => {
      try {
        await deletePreset(x.id);
        if (x.id === presetId) pick(null);
        onDropped?.(x.id);
        onSaved();
      } catch (e) {
        toast({ kind: "err", title: "Not deleted", detail: e instanceof Error ? e.message : String(e) });
      }
    },
    [presetId, pick, onSaved, onDropped],
  );

  return { preset, presetId, values, edits, edited, changed, setValue, give, pick, save, rename, remove };
}
