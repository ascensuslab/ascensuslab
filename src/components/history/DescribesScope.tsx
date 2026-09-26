"use client";

// History · Describes (Stone redesign 2026-09): day-grouped rows (thumb · preset or
// instruction · text excerpt · when · Copy) + the side panel (source, instruction, full text,
// Send to Studio → Notes for Gemini, Copy; "Use as prompt" only with dev mode). Describes are
// free. Delete ships nowhere (no API).

import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/feedback";
import { sendNotesToStudio, sendPromptToStudio } from "@/lib/handoff";
import { useDevMode } from "@/lib/useDevMode";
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
  /** absent = no "use as prompt" chip (dev mode off: the Studio prompt is an image feature) */
  onUseAsPrompt?: (text: string) => void;
}) {
  if (rows === null) {
    return <div className="st-hempty"><b>Loading…</b></div>;
  }
  const visible = search
    ? rows.filter((r) =>
        `${r.result_text ?? ""} ${r.prompt ?? ""}`.toLowerCase().includes(search.toLowerCase()),
      )
    : rows;
  if (visible.length === 0) {
    return (
      <div className="st-hempty">
        <b>
          {rows.length === 0
            ? "No describes yet — drop a picture on the Describe screen."
            : "Nothing matches."}
        </b>
        <span>describes are free</span>
      </div>
    );
  }
  const groups = groupByDay(visible, (r) => r.created_at);
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} className="st-day">
          <div className="st-dayh">
            <b>{dayLabel(g.key)}</b>
            <span>
              {g.rows.length} describe{g.rows.length === 1 ? "" : "s"} · free
            </span>
          </div>
          <div className="st-brows">
            {g.rows.map((r) => (
              <div
                key={r.id}
                className={`st-drow ${selId === r.id ? "on" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(r)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSelect(r);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(r.image_url, 200)} onError={thumbFallback} alt="" loading="lazy" />
                <span className="m">
                  <b>{presetName(r.prompt)}</b>
                  <span className={r.status === "failed" ? "tx bad" : "tx"}>
                    {r.status === "failed" ? r.error || "failed" : r.result_text || "describing…"}
                  </span>
                </span>
                <span className="when num">{relTime(r.created_at)}</span>
                <span className="acts" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="st-link"
                    disabled={!r.result_text}
                    onClick={() => r.result_text && copyText(r.result_text)}
                  >
                    Copy
                  </button>
                  {onUseAsPrompt && (
                    <button
                      type="button"
                      className="st-link"
                      disabled={!r.result_text}
                      onClick={() => r.result_text && onUseAsPrompt(r.result_text)}
                    >
                      Use as prompt
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
      {hasMore && (
        <button type="button" className="st-btn st-loadmore" disabled={loadingMore} onClick={onLoadMore}>
          {loadingMore ? "Loading…" : "Load 50 more"}
        </button>
      )}
    </>
  );
}

export function DescRail({ row }: { row: DescRow | null }) {
  const router = useRouter();
  // The Studio prompt is an image feature — no prompt hand-off without dev mode.
  const { images } = useDevMode();
  if (!row) {
    return (
      <div className="st-hsel-none">
        <b>Nothing selected</b>
        <span>Click a describe to see its source, instruction and full text.</span>
      </div>
    );
  }
  const secs = row.completed_at
    ? ((new Date(row.completed_at).getTime() - new Date(row.created_at).getTime()) / 1000).toFixed(1)
    : null;
  const text = row.result_text;
  return (
    <>
      <div className="st-dsrc">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(row.image_url, 400)} onError={thumbFallback} alt="" />
      </div>
      <div className="st-dsec">
        <span className="st-h">Instruction</span>
        <span className="dim">{row.prompt ? presetName(row.prompt) === "custom instruction" ? row.prompt : presetName(row.prompt) : "—"}</span>
      </div>
      <div className="st-dsec grow">
        <span className="st-h">
          Description {secs && <span className="num dim">· {secs} s · free</span>}
        </span>
        <div className={row.status === "failed" ? "txt bad" : "txt"}>
          {row.status === "failed" ? row.error || "failed" : text || "describing…"}
        </div>
      </div>
      <div className="st-hsel-acts">
        <button
          type="button"
          className="st-btn primary"
          disabled={!text}
          title="put this text in the Studio’s Notes (the gear sheet)"
          onClick={() => {
            if (!text) return;
            sendNotesToStudio(text);
            router.push("/");
          }}
        >
          Send to Studio
        </button>
        <button type="button" className="st-btn" disabled={!text} onClick={() => text && copyText(text)}>
          Copy
        </button>
      </div>
      {images && (
        <button
          type="button"
          className="st-link st-dprompt"
          disabled={!text}
          onClick={() => {
            if (!text) return;
            sendPromptToStudio(text);
            router.push("/");
          }}
        >
          Use as prompt in Studio (image)
        </button>
      )}
    </>
  );
}
