"use client";

// History · Describes: day-grouped rows (thumb · preset/instruction · text
// excerpt · when · actions) + the Selected rail. Describes are free; delete
// ships disabled (no API yet).

import { useRouter } from "next/navigation";
import { Group } from "@/components/studio/Inspector";
import { Chip } from "@/components/ui/chips";
import { toast } from "@/components/ui/feedback";
import { sendPromptToStudio } from "@/lib/handoff";
import { relTime } from "@/components/bulk/bulkDerive";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { DESCRIBE_PRESETS } from "@/components/describe/useDescribe";
import {
  dayLabel,
  groupByDay,
  type DescRow,
} from "@/components/history/useHistoryData";

function presetName(instruction: string | null): string {
  if (!instruction) return "describe";
  const p = DESCRIBE_PRESETS.find((x) => x.text === instruction);
  return p ? p.name : "custom instruction";
}

async function copyText(text: string) {
  await navigator.clipboard.writeText(text);
  toast({ kind: "ok", title: "Copied" });
}

export function DescList({
  rows,
  hasMore,
  loadingMore,
  onLoadMore,
  search,
  selId,
  onSelect,
  onUseAsPrompt,
}: {
  rows: DescRow[] | null;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  search: string;
  selId: string | null;
  onSelect: (r: DescRow) => void;
  onUseAsPrompt: (text: string) => void;
}) {
  if (rows === null) {
    return (
      <div className="rs-hempty">
        <div className="t">Loading…</div>
      </div>
    );
  }
  const visible = search
    ? rows.filter((r) =>
        `${r.result_text ?? ""} ${r.prompt ?? ""}`.toLowerCase().includes(search.toLowerCase()),
      )
    : rows;
  if (visible.length === 0) {
    return (
      <div className="rs-hempty">
        <div className="t">
          {rows.length === 0
            ? "No describes yet — drop an image on the Describe screen."
            : "Nothing matches."}
        </div>
        <div className="d">describes are free</div>
      </div>
    );
  }
  const groups = groupByDay(visible, (r) => r.created_at);
  return (
    <>
      {groups.map((g) => (
        <div key={g.key}>
          <div className="rs-dayh">
            <h4>{dayLabel(g.key)}</h4>
            <span className="n">
              {g.rows.length} describe{g.rows.length === 1 ? "" : "s"}
            </span>
          </div>
          {g.rows.map((r) => (
            <div
              key={r.id}
              className={`rs-dr ${selId === r.id ? "sel" : ""}`}
              onClick={() => onSelect(r)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(r.image_url, 200)} onError={thumbFallback} alt="" loading="lazy" />
              <span className="rs-dm">
                <span className="pi">{presetName(r.prompt)}</span>
                <span className="tx">
                  {r.status === "failed"
                    ? r.error || "failed"
                    : r.result_text || "describing…"}
                </span>
              </span>
              <span className="when">{relTime(r.created_at)}</span>
              <span className="acts" onClick={(e) => e.stopPropagation()}>
                <Chip
                  outline
                  onClick={() => r.result_text && copyText(r.result_text)}
                >
                  copy
                </Chip>
                <Chip
                  outline
                  onClick={() => r.result_text && onUseAsPrompt(r.result_text)}
                >
                  use as prompt
                </Chip>
                <Chip outline title="no delete API yet" style={{ opacity: 0.45, cursor: "default" }}>
                  delete
                </Chip>
              </span>
            </div>
          ))}
        </div>
      ))}
      {hasMore && (
        <button
          type="button"
          className="rs-btn rs-loadmore"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? "Loading…" : "Load 50 more"}
        </button>
      )}
    </>
  );
}

export function DescRail({ row }: { row: DescRow | null }) {
  const router = useRouter();
  if (!row) {
    return (
      <div className="rs-insp-body">
        <Group title="Selected">
          <div className="rs-hint">
            Click a describe to see its source, instruction and full text.
          </div>
        </Group>
      </div>
    );
  }
  return (
    <>
      <div className="rs-insp-body">
        <Group title="Source">
          <div className="rs-selstage" style={{ marginBottom: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(row.image_url, 800)} onError={thumbFallback} alt="" />
          </div>
        </Group>
        <Group title="Instruction">
          <div style={{ fontSize: 12, lineHeight: 1.45, color: "var(--rs-text-dim)" }}>
            {row.prompt || "—"}
          </div>
        </Group>
        <Group
          title="Description"
          tag={
            row.completed_at
              ? `${((new Date(row.completed_at).getTime() - new Date(row.created_at).getTime()) / 1000).toFixed(1)}s · free`
              : undefined
          }
        >
          <div style={{ fontSize: "12.5px", lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
            {row.status === "failed" ? (
              <span style={{ color: "var(--rs-err)" }}>{row.error || "failed"}</span>
            ) : (
              row.result_text || "describing…"
            )}
          </div>
        </Group>
      </div>
      <div className="rs-insp-foot">
        <button
          type="button"
          className="rs-btn rs-btn-block"
          style={{
            background: "var(--rs-solid)",
            color: "var(--rs-on-solid)",
            border: "none",
            fontWeight: 600,
            marginBottom: 8,
          }}
          disabled={!row.result_text}
          onClick={() => {
            sendPromptToStudio(row.result_text!);
            router.push("/");
          }}
        >
          Use as prompt in Studio
        </button>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
          <button
            type="button"
            className="rs-btn"
            disabled={!row.result_text}
            onClick={() => row.result_text && copyText(row.result_text)}
          >
            Copy
          </button>
          <button
            type="button"
            className="rs-btn rs-btn-danger"
            disabled
            title="no delete API yet"
          >
            Delete
          </button>
        </div>
      </div>
    </>
  );
}
