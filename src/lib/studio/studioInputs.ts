// The Studio's Generate inputs (moved from components/studio/play/shared.tsx, RD2a 2026-12-07, unchanged — a "use client"
// file; the Library's "Clean outfits" builds the same inputs on the server, src/lib/wardrobeCleanBatchServer.ts). Pure.

import { buildInputs, type BuiltInputs } from "@/lib/blueprints/model";
import { initialValues, inputsOf } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import type { FieldSpec } from "@/lib/models/types";
import { studioDefaults, type StudioValue } from "@/lib/studio/play";
import { placeSounds } from "@/lib/studio/sounds";

/** the run's inputs: the prompt and the files (each into the field that takes its kind — buildInputs), the sounds into
 *  the model's audio input (AU1, lib/studio/sounds.ts) and the model's own settings sent as the Playground sends them
 *  (inputsOf over panelOf's rows) */
export function buildStudioInputs(fields: readonly FieldSpec[], prompt: string, settings: Record<string, StudioValue>, media: readonly { url: string; kind: "image" | "video" }[], sounds: readonly { url: string }[] = []): BuiltInputs {
  const b = buildInputs(fields, { prompt, settings: {} }, media, null);
  if (!b.ok) return b;
  const heard = placeSounds(fields, sounds);
  if (!heard.ok) return heard;
  if (heard.name) b.inputs[heard.name] = heard.value;
  const panel = panelOf({ fields: [...fields] }, settings);
  const own = [...panel.settings.map((r) => r.field), ...panel.fixed, ...(panel.seed ? [panel.seed] : [])];
  // the model's defaults sent as the Playground sends them (its form starts from them), then what was set here
  const { inputs, bad } = inputsOf(own, { ...initialValues(own), ...studioDefaults(own), ...settings });
  const k = Object.keys(bad)[0];
  if (k) return { ok: false, error: `${own.find((f) => f.name === k)?.label ?? k}: ${bad[k]}` };
  return { ok: true, inputs: { ...inputs, ...b.inputs } };
}
