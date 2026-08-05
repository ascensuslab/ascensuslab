"use client";

// Data for /models (drop 9): models + all model_items + live import accounts,
// read client-side with RLS (the useHistoryData pattern), aggregated in JS.
// No realtime — only this user's own calls mutate the tables, so every
// mutation path calls refresh().

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { pageAll } from "@/lib/pageAll";
import { isSourceBucket, type ModelItemRow, type ModelRow } from "@/lib/models";

export type LiveAccount = { id: string; platform: string; handle: string; avatar_url: string | null };

export type ModelAgg = {
  model: ModelRow;
  items: number;
  generated: number;
  source: number; // imported + uploaded
  imported: number;
  uploaded: number;
  bytes: number;
  covers: string[]; // newest-first displayable urls (poster for videos)
  /** distinct source accounts, newest-first: live account when it still exists */
  faces: { accountId: string | null; platform: string | null; handle: string | null; avatar: string | null }[];
  newestAt: string | null;
};

const coverOf = (it: Pick<ModelItemRow, "media_type" | "media_url" | "poster_url">) =>
  it.media_type === "video" ? it.poster_url : it.media_url;

export function useModelsData() {
  const [models, setModels] = useState<ModelRow[] | null>(null);
  const [items, setItems] = useState<ModelItemRow[]>([]);
  const [accounts, setAccounts] = useState<LiveAccount[]>([]);
  const [missing, setMissing] = useState(false); // phase-m SQL not run yet
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let on = true;
    (async () => {
      const supabase = createClient();
      const { data: modelRows, error } = await supabase
        .from("models")
        .select("id, name, created_at, updated_at")
        .order("updated_at", { ascending: false });
      if (!on) return;
      if (error) {
        // 42P01 undefined_table → migration not run; graceful empty state.
        setMissing(true);
        setModels([]);
        return;
      }
      setModels(modelRows ?? []);
      const [itemRows, accountRows] = await Promise.all([
        pageAll<ModelItemRow>((from, to) =>
          supabase
            .from("model_items")
            .select(
              "id, model_id, source, ref_key, generation_id, media_idx, import_item_id, source_account_id, upload_id, media_type, media_url, poster_url, post_url, caption, posted_at, source_platform, source_handle, source_avatar_url, bytes, width, height, created_at",
            )
            .order("created_at", { ascending: false })
            .range(from, to)
            .returns<ModelItemRow[]>(),
        ),
        supabase.from("import_accounts").select("id, platform, handle, avatar_url"),
      ]);
      if (!on) return;
      setItems(itemRows);
      setAccounts((accountRows.data as LiveAccount[] | null) ?? []);
    })();
    return () => {
      on = false;
    };
  }, [tick]);

  const liveAccOf = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const aggs = useMemo<ModelAgg[]>(() => {
    if (!models) return [];
    const byModel = new Map<string, ModelItemRow[]>();
    for (const it of items) {
      const list = byModel.get(it.model_id);
      if (list) list.push(it);
      else byModel.set(it.model_id, [it]);
    }
    return models.map((m) => {
      const its = byModel.get(m.id) ?? []; // newest-first (query order)
      const generated = its.filter((i) => i.source === "generated").length;
      const imported = its.filter((i) => i.source === "ig" || i.source === "tt" || i.source === "x").length;
      const uploaded = its.filter((i) => i.source === "uploaded").length;
      const covers: string[] = [];
      for (const it of its) {
        const c = coverOf(it);
        if (c) covers.push(c);
        if (covers.length >= 3) break;
      }
      const seen = new Set<string>();
      const faces: ModelAgg["faces"] = [];
      for (const it of its) {
        if (!isSourceBucket(it.source) || it.source === "uploaded") continue;
        const key = it.source_account_id ?? `gone:${it.source_platform}:${it.source_handle}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const live = it.source_account_id ? liveAccOf.get(it.source_account_id) : undefined;
        faces.push({
          accountId: it.source_account_id,
          platform: live?.platform ?? it.source_platform,
          handle: live?.handle ?? it.source_handle,
          avatar: live?.avatar_url ?? it.source_avatar_url,
        });
        if (faces.length >= 3) break;
      }
      return {
        model: m,
        items: its.length,
        generated,
        source: imported + uploaded,
        imported,
        uploaded,
        bytes: its.reduce((s, i) => s + (i.bytes ?? 0), 0),
        covers,
        faces,
        newestAt: its[0]?.created_at ?? null,
      };
    });
  }, [models, items, liveAccOf]);

  return { loaded: models !== null, missing, models: models ?? [], items, aggs, liveAccOf, refresh };
}
