"use client";

// Pieces the Studio and the Edit page share: the run's inputs as the Playground builds them, a price, a ticking clock,
// and a result's picture or video.

import { useEffect, useState } from "react";
import { buildInputs, mediaInputs, type BuiltInputs } from "@/lib/blueprints/model";
import { initialValues, inputsOf } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import type { FieldSpec } from "@/lib/models/types";
import { posterUrlOf } from "@/lib/poster";
import { studioDefaults, type StudioValue } from "@/lib/studio/play";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

/** the run's inputs: the prompt and the files (each into the field that takes its kind — buildInputs) and the model's
 *  own settings sent as the Playground sends them (inputsOf over panelOf's rows) */
export function buildStudioInputs(fields: readonly FieldSpec[], prompt: string, settings: Record<string, StudioValue>, media: readonly { url: string; kind: "image" | "video" }[]): BuiltInputs {
  const b = buildInputs(fields, { prompt, settings: {} }, media, null);
  if (!b.ok) return b;
  return withOwnSettings(fields, settings, b.inputs);
}

/** a helper tool's inputs (Cut-out, Depth): the picture into the field that takes it and the model's own settings at
 *  their defaults — no prompt */
export function buildToolInputs(fields: readonly FieldSpec[], media: readonly { url: string; kind: "image" | "video" }[]): BuiltInputs {
  const files = mediaInputs(fields, media);
  if (!files.ok) return files;
  return withOwnSettings(fields, {}, files.inputs);
}

/** the model's own settings sent as the Playground sends them (its form starts from their defaults), then what was set
 *  here, under the files and the prompt */
function withOwnSettings(fields: readonly FieldSpec[], settings: Record<string, StudioValue>, given: Record<string, unknown>): BuiltInputs {
  const panel = panelOf({ fields: [...fields] }, settings);
  const own = [...panel.settings.map((r) => r.field), ...(panel.seed ? [panel.seed] : [])];
  const { inputs, bad } = inputsOf(own, { ...initialValues(own), ...studioDefaults(own), ...settings });
  const k = Object.keys(bad)[0];
  if (k) return { ok: false, error: `${own.find((f) => f.name === k)?.label ?? k}: ${bad[k]}` };
  return { ok: true, inputs: { ...inputs, ...given } };
}

/** the price of one run of `body` ({ model, inputs } as JSON; "" = none yet), read again a moment after it changes
 *  (POST /api/models/estimate, free) */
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

export const money = (usd: number) => `$${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}`;

export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

export function Media({ url, kind, big }: { url: string; kind: "image" | "video"; big?: boolean }) {
  if (kind === "video")
    return big ? (
      <video key={url} src={url} poster={posterUrlOf(url) ?? undefined} loop playsInline autoPlay muted controls preload="auto" />
    ) : (
      <video src={`${url}#t=0.1`} poster={posterUrlOf(url) ?? undefined} muted playsInline preload="metadata" tabIndex={-1} />
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={big ? url : thumbUrl(url, 200)} onError={big ? undefined : thumbFallback} alt="" loading={big ? "eager" : "lazy"} />;
}

