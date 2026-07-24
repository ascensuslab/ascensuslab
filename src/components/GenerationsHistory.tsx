"use client";

// Generation history: the user's past generations, hydrated via RLS and kept
// live via Realtime (mirrors DescribesHistory). Each row carries "Reuse" —
// jump to the studio with that generation's exact inputs restored.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type GenParams = {
  seed?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  width?: number;
  height?: number;
} | null;

type GenRow = {
  id: string;
  status: string;
  model: string | null;
  mode: string | null;
  sampler_backend: string | null;
  prompt: string | null;
  params: GenParams;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  batch_id?: string | null; // Phase K — present once the bulk migration runs
};

const ROW_COLS =
  "id, status, model, mode, sampler_backend, prompt, params, image_urls, error, created_at";

export default function GenerationsHistory() {
  const router = useRouter();
  const [rows, setRows] = useState<GenRow[] | null>(null);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`generations-history-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "generations", filter: `user_id=eq.${user.id}` },
          (payload) => {
            const row = payload.new as GenRow;
            if (!row?.id) return;
            setRows((prev) => {
              const list = prev ?? [];
              const at = list.findIndex((r) => r.id === row.id);
              if (at >= 0) {
                const next = list.slice();
                next[at] = { ...next[at], ...row };
                return next;
              }
              return [row, ...list];
            });
          },
        )
        .subscribe();

      // Prefer batch_id (Phase K grouping); fall back for a DB where the bulk
      // migration hasn't run yet so history never breaks on the column.
      let data: GenRow[] | null = null;
      const withBatch = await supabase
        .from("generations")
        .select(`${ROW_COLS}, batch_id`)
        .order("created_at", { ascending: false })
        .limit(200);
      if (withBatch.data) {
        data = withBatch.data as GenRow[];
      } else {
        const plain = await supabase
          .from("generations")
          .select(ROW_COLS)
          .order("created_at", { ascending: false })
          .limit(200);
        data = (plain.data as GenRow[] | null) ?? null;
      }
      if (!cancelled) setRows((prev) => data ?? prev ?? []);
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  if (rows === null) return <div className="placeholder">Loading…</div>;
  if (rows.length === 0) {
    return (
      <div className="placeholder">
        No generations yet — head back to the studio and make one.
      </div>
    );
  }

  // Phase K: rows belonging to a bulk batch collapse into one group entry at
  // the position of their newest row; per-image detail lives on /bulk/{id}.
  type Entry =
    | { kind: "single"; row: GenRow }
    | { kind: "batch"; batchId: string; rows: GenRow[] };
  const entries: Entry[] = [];
  const seenBatches = new Set<string>();
  for (const g of rows) {
    if (g.batch_id) {
      if (seenBatches.has(g.batch_id)) continue;
      seenBatches.add(g.batch_id);
      entries.push({
        kind: "batch",
        batchId: g.batch_id,
        rows: rows.filter((r) => r.batch_id === g.batch_id),
      });
    } else {
      entries.push({ kind: "single", row: g });
    }
  }

  return (
    <div className="history-list">
      {entries.map((entry) => {
        if (entry.kind === "batch") {
          const done = entry.rows.filter((r) => r.status === "completed").length;
          const failed = entry.rows.filter((r) => r.status === "failed").length;
          const active = entry.rows.length - done - failed;
          const thumbs = entry.rows.filter((r) => r.image_urls?.[0]).slice(0, 4);
          return (
            <div key={`batch-${entry.batchId}`} className="hist-row hist-row--batch">
              <div className="hist-img hist-batch-thumbs">
                {thumbs.map((r) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={r.id} src={r.image_urls![0]} alt="" loading="lazy" />
                ))}
                {thumbs.length === 0 && <span className="hist-noimg">…</span>}
              </div>
              <div className="hist-meta">
                <p className="hist-prompt">
                  Bulk batch — {entry.rows.length} image{entry.rows.length === 1 ? "" : "s"}
                </p>
                <p className="hist-params">
                  {done} done
                  {failed > 0 ? ` · ${failed} failed` : ""}
                  {active > 0 ? ` · ${active} running` : ""}
                </p>
                <p className="hist-date">
                  {new Date(entry.rows[entry.rows.length - 1].created_at).toLocaleString()}
                </p>
                <div className="hist-actions">
                  <button
                    type="button"
                    className="add-lora add-lora--accent"
                    onClick={() => router.push(`/bulk/${entry.batchId}`)}
                    title="open this batch's progress and results"
                  >
                    Open batch →
                  </button>
                </div>
              </div>
            </div>
          );
        }
        const g = entry.row;
        return (
        <div key={g.id} className={`hist-row hist--${g.status}`}>
          <div className="hist-img">
            {g.image_urls?.[0] ? (
              <a href={g.image_urls[0]} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.image_urls[0]} alt={g.prompt ?? ""} loading="lazy" />
              </a>
            ) : (
              <span className="hist-noimg">
                {g.status === "failed" ? "failed" : "…"}
              </span>
            )}
          </div>
          <div className="hist-meta">
            <p className="hist-prompt">{g.prompt || <em>(no prompt)</em>}</p>
            <p className="hist-params">
              {[
                g.model,
                g.mode,
                g.sampler_backend,
                g.params?.sampler,
                g.params?.scheduler,
                g.params?.steps != null ? `${g.params.steps} steps` : null,
                g.params?.cfg != null ? `cfg ${g.params.cfg}` : null,
                g.params?.seed != null ? `seed ${g.params.seed}` : null,
                g.params?.width && g.params?.height
                  ? `${g.params.width}×${g.params.height}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p className="hist-date">
              <span className={`hist-status hist-status--${g.status}`}>{g.status}</span>
              {" · "}
              {new Date(g.created_at).toLocaleString()}
              {g.error ? ` · ${g.error}` : ""}
            </p>
            <div className="hist-actions">
              <button
                type="button"
                className="add-lora add-lora--accent"
                onClick={() => router.push(`/?reuse=${g.id}`)}
                title="load this generation's exact inputs into the studio"
              >
                Reuse →
              </button>
            </div>
          </div>
        </div>
        );
      })}
    </div>
  );
}
