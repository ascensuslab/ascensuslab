"use client";

// Describe history: the user's past image→prompt calls, hydrated from the
// describes table (RLS) and kept live via Realtime — a pending describe from
// a closed tab visibly flips to completed here when the webhook lands.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CopyField from "@/components/CopyField";
import { sendPromptToStudio } from "@/lib/handoff";

type DescribeRow = {
  id: string;
  status: string;
  image_url: string;
  model: string;
  prompt: string | null;
  result_text: string | null;
  credits_charged: number;
  error: string | null;
  created_at: string;
  completed_at: string | null;
};

export default function DescribesHistory() {
  const router = useRouter();
  const [rows, setRows] = useState<DescribeRow[] | null>(null);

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
        .channel(`describes-history-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "describes", filter: `user_id=eq.${user.id}` },
          (payload) => {
            const row = payload.new as DescribeRow;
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
        .from("describes")
        .select(
          "id, status, image_url, model, prompt, result_text, credits_charged, error, created_at, completed_at",
        )
        .order("created_at", { ascending: false })
        .limit(50);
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
        No describes yet — the Describe tab turns images into prompts.
      </div>
    );
  }

  return (
    <div className="describes-history">
      <div className="history-list">
        {rows.map((d) => (
          <div key={d.id} className={`hist-row hist--${d.status} hist-row--describe`}>
            <div className="hist-img hist-img--small">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <a href={d.image_url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.image_url} alt="" loading="lazy" />
              </a>
            </div>
            <div className="hist-meta">
              <p className="hist-params">
                {d.model} · {d.credits_charged} cr
              </p>
              {d.prompt && <CopyField label="Instruction" text={d.prompt} />}
              {d.status === "completed" && d.result_text && (
                <CopyField
                  label="Description"
                  text={d.result_text}
                  onUse={() => {
                    sendPromptToStudio(d.result_text!);
                    router.push("/");
                  }}
                />
              )}
              {d.status === "failed" && <p className="hist-prompt err-text">{d.error}</p>}
              {d.status === "pending" && <p className="hist-prompt muted">…describing</p>}
              <p className="hist-date">
                <span className={`hist-status hist-status--${d.status}`}>{d.status}</span>
                {" · "}
                {new Date(d.created_at).toLocaleString()}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
