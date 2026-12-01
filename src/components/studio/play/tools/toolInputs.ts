"use client";

// A picture tool's inputs and price (this morning's buildToolInputs / useEstimate of 8fbb355, CSW3): the picture into
// the model's field that takes it, the model's own settings at their defaults (as the Playground sends them), no prompt;
// the price read from POST /api/models/estimate (free) a moment after the inputs change.

import { useEffect, useState } from "react";
import { placeMedia, type BuiltInputs } from "@/lib/blueprints/model";
import { initialValues, inputsOf } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import type { FieldSpec } from "@/lib/models/types";
import { studioDefaults } from "@/lib/studio/play";

export function buildToolInputs(fields: readonly FieldSpec[], media: readonly { url: string; kind: "image" | "video" }[]): BuiltInputs {
  const placed = placeMedia(fields, media);
  if (!placed.ok) return placed;
  const files: Record<string, unknown> = {};
  for (const [name, items] of Object.entries(placed.into)) {
    const f = fields.find((x) => x.name === name)!;
    if (f.kind === "upload") files[name] = items[0].url;
    else if (f.itemObject) {
      const { urlKey, typeKey } = f.itemObject;
      files[name] = items.map((m) => (typeKey ? { [urlKey]: m.url, [typeKey]: m.kind } : { [urlKey]: m.url }));
    } else files[name] = items.map((m) => m.url);
  }
  const panel = panelOf({ fields: [...fields] }, {});
  const own = [...panel.settings.map((r) => r.field), ...(panel.seed ? [panel.seed] : [])];
  const { inputs, bad } = inputsOf(own, { ...initialValues(own), ...studioDefaults(own) });
  const k = Object.keys(bad)[0];
  if (k) return { ok: false, error: `${own.find((f) => f.name === k)?.label ?? k}: ${bad[k]}` };
  return { ok: true, inputs: { ...inputs, ...files } };
}

/** the price of one run of `body` ({ model, inputs } as JSON; "" = none yet) */
export function useEstimate(body: string): number | null {
  const [usd, setUsd] = useState<{ body: string; usd: number | null } | null>(null);
  useEffect(() => {
    if (!body) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body });
        const b = (await res.json().catch(() => null)) as { estimate?: { usd?: number } | null } | null;
        const v = b?.estimate?.usd;
        if (live) setUsd({ body, usd: typeof v === "number" && v > 0 ? v : null });
      } catch {
        if (live) setUsd({ body, usd: null });
      }
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [body]);
  return body && usd?.body === body ? usd.usd : null;
}
