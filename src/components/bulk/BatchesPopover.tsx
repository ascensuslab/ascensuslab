"use client";

// "Batches ▾" — the interim home for previous batches (the designed surface
// is requested from the designer; see design/REQUEST-06-BATCH-HISTORY.md).
// RLS-scoped read on open, newest first, click → that batch's monitor. The trigger is a Stone
// pill (the monitor's header).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Popover, PopoverHeader, PopoverItem } from "@/components/ui/Popover";

type Row = { id: string; name: string | null; total: number; status: string; created_at: string; kind: string | null };

export default function BatchesPopover({ currentId }: { currentId?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      const { data } = await createClient()
        .from("bulk_batches")
        .select("id, name, total, status, created_at, kind:params->>kind")
        .is("archived_at", null) // archived batches stay off the list (phase-ag, 2026-09-26)
        .order("created_at", { ascending: false })
        .limit(20);
      setRows((data ?? []) as Row[]);
    }
  }

  return (
    <span style={{ position: "relative" }}>
      <button type="button" className={`st-pill${open ? " on" : ""}`} aria-expanded={open} onClick={toggle}>
        Batches ▾
      </button>
      <Popover open={open} onClose={() => setOpen(false)} style={{ width: 320 }}>
        <PopoverHeader>
          <span className="rs-sectionhead">Previous batches</span>
          <span
            className="rs-mono"
            style={{ marginLeft: "auto", fontSize: "var(--rs-t-tag)", color: "var(--rs-text-faint)" }}
          >
            {rows?.length ?? "…"}
          </span>
        </PopoverHeader>
        {rows?.length === 0 && (
          <div style={{ padding: 12, fontSize: "var(--rs-t-chip)", color: "var(--rs-text-dim)" }}>
            No batches yet — stage some sources and Run.
          </div>
        )}
        {(rows ?? []).map((b) => (
          <PopoverItem
            key={b.id}
            on={b.id === currentId}
            name={b.name || `batch ${b.id.slice(0, 8)}`}
            meta={`${b.total} ${b.kind === "wan" ? "clips" : b.kind === "swap" ? "photos" : b.kind === "upscale" ? "clips · upscale" : b.kind === "carousel" ? "photos · carousels" : b.kind === "video" ? "pairs" : "imgs"} · ${b.status} · ${new Date(b.created_at).toLocaleDateString()}`}
            onClick={() => {
              setOpen(false);
              router.push(`/bulk/${b.id}`);
            }}
          />
        ))}
      </Popover>
    </span>
  );
}
