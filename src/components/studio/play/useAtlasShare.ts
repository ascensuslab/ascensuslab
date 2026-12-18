"use client";

// PB1 (2026-12-16, docs/changes/2026-12-16-price-breakdown-pb1.md): the part of a model's LIST price the account pays —
// for an engine that prices a model from its list tiers (Pose control's Seedream 5.5 Edit: the tiers by the size's pixels
// + a picture), read once from Atlas's quote on the account's key (POST /api/models/estimate: free, no task; its
// `discount`, 0.7 on the team key 12-16). The body is the smallest one the model takes (a 1×1 picture as a data: URI —
// the quote reads no file). One read per model per page load; null until it answers (the list price stands) or when the
// quote gave no discount.

import { useEffect, useState } from "react";

/** a 1×1 PNG: a picture field's stand-in for the quote */
export const DOT_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const shares = new Map<string, Promise<number | null>>();

function readShare(model: string, inputs: Record<string, unknown>): Promise<number | null> {
  const known = shares.get(model);
  if (known) return known;
  const p = fetch("/api/models/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, inputs }) })
    .then((r) => r.json().catch(() => null))
    .then((b: { estimate?: { discount?: unknown; quoted?: unknown } | null } | null) => {
      const d = b?.estimate?.quoted === true ? b.estimate.discount : null;
      return typeof d === "number" && d > 0 && d <= 1 ? d : null;
    })
    .catch(() => null);
  shares.set(model, p);
  // a miss is asked again next time
  void p.then((v) => v === null && shares.delete(model));
  return p;
}

/** the account's share of `model`'s list price (0.7 = 30 % off); null = not read (yet) */
export function useAtlasShare(on: boolean, model: string, inputs: Record<string, unknown>): number | null {
  const [got, setGot] = useState<{ model: string; share: number | null } | null>(null);
  const key = JSON.stringify(inputs);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void readShare(model, JSON.parse(key) as Record<string, unknown>).then((share) => live && setGot({ model, share }));
    return () => {
      live = false;
    };
  }, [on, model, key]);
  return got && got.model === model ? got.share : null;
}
