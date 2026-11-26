"use client";

// One model's inputs as the app runs it (GET /api/models/info), read once per model for ten minutes — Blueprints' steps
// and the Studio share the cache.

import { cachedFetch } from "@/lib/clientCache";
import type { ModelInfoAnswer } from "@/lib/models/types";

const INFO_TTL = 10 * 60_000;

export const readModelInfo = (id: string): Promise<ModelInfoAnswer> =>
  cachedFetch(
    `models:info:${id}`,
    async () => {
      const res = await fetch(`/api/models/info?model=${encodeURIComponent(id)}`, { cache: "no-store" });
      const b = (await res.json().catch(() => null)) as (ModelInfoAnswer & { error?: string }) | null;
      if (!res.ok || !b?.model) throw new Error(res.status === 404 ? "This model is not in the app's model list yet." : (b?.error ?? `HTTP ${res.status}`));
      return b;
    },
    { ttlMs: INFO_TTL },
  );
