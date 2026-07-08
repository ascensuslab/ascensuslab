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
};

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

      const { data } = await supabase
        .from("generations")
        .select(
          "id, status, model, mode, sampler_backend, prompt, params, image_urls, error, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(200);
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

  return (
    <div className="history-list">
      {rows.map((g) => (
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
      ))}
    </div>
  );
}
