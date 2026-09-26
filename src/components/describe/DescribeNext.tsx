"use client";

// Describe (Stone redesign 2026-09 "Screen: Describe"): picture → words, free. Left: a 420 px
// source pane that is entirely a drop zone (files, dragged results or a pasted URL); the picture
// sits inset 12 px with a "Drop a new picture to replace" scrim pill. Right: preset pills, the
// instruction box, the prose output, then Send to Studio (→ Studio › Video's Notes for Gemini,
// decision §0.3) · Send to Bulk (→ the batch's shared notes: a Wan seed with no clips) · Copy ·
// "free", and the recent describes (the hook's hydrated list + this session's) as a compact
// row. The image-era "Use as prompt" (Studio's image prompt) is offered only with dev mode.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import { ToastHost, toast } from "@/components/ui/feedback";
import { sendNotesToStudio, sendPromptToStudio } from "@/lib/handoff";
import { sendBulkNotes } from "@/lib/bulk-handoff";
import { useDevMode } from "@/lib/useDevMode";
import { relTime } from "@/components/bulk/bulkDerive";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import MediaLightbox from "@/components/ui/MediaLightbox";
import {
  DESCRIBE_PRESETS,
  useDescribe,
  type DescribeCard,
} from "@/components/describe/useDescribe";

function fileName(url: string): string {
  try {
    const path = new URL(url).pathname;
    return decodeURIComponent(path.split("/").pop() || url);
  } catch {
    return url;
  }
}

// Recents title: the preset's name when the instruction is a canned one.
function cardTitle(c: DescribeCard): string {
  const preset = DESCRIBE_PRESETS.find((p) => p.text === c.instruction);
  if (preset) return preset.name;
  return c.instruction || "Describe";
}

export default function DescribeNext() {
  const d = useDescribe();
  const router = useRouter();
  // Dev mode: the Studio's image prompt is an image path — "Use as prompt" only with it.
  const { images } = useDevMode();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [lbOpen, setLbOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");

  const active = d.activeCard;
  const text = active?.status === "done" ? active.text : undefined;
  const preset = DESCRIBE_PRESETS.find((p) => p.text === d.instruction)?.name ?? null;

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      void d.stageFile(f);
      return;
    }
    const u = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (u) d.applyUrl(u.trim());
  }

  function srcMeta(): string {
    if (d.preparing) return "scaling…";
    if (d.uploading) return "staging…";
    if (!d.preview) return "";
    const name = fileName(d.preview);
    const p = d.prepared;
    if (p && p.width > 0) {
      return p.scaled
        ? `${name} · ${p.originalWidth}×${p.originalHeight} → ${p.width}×${p.height} (≤1MP)`
        : `${name} · ${p.width}×${p.height}`;
    }
    return name;
  }

  const canRun = !!d.prepared && !d.preparing && !d.uploading && !d.busy;
  const runWhy = d.preparing ? "scaling the picture…" : d.uploading ? "uploading the picture…" : !d.prepared ? "drop a picture first" : null;
  const run = () => {
    if (canRun) void d.runDescribe();
  };

  return (
    <>
      <div className="st-head">
        <span className="st-title">Describe</span>
        <span className="st-sub">picture → words · free</span>
        <span className="st-spacer" />
        <SpendChip />
      </div>
      <div className="st-desc">
        <div
          className={`st-dsrcpane ${dragging ? "over" : ""} ${d.preview ? "has" : ""}`}
          title={srcMeta() || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => {
            if (!d.preview) fileRef.current?.click();
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void d.stageFile(f);
              e.target.value = "";
            }}
          />
          {d.preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={d.preview}
                alt="source"
                onClick={(e) => {
                  e.stopPropagation();
                  setLbOpen(true);
                }}
              />
              <button
                type="button"
                className="scrim"
                onClick={(e) => {
                  e.stopPropagation();
                  fileRef.current?.click();
                }}
              >
                {d.preparing ? "Scaling…" : d.uploading ? "Uploading…" : "Drop a new picture to replace"}
              </button>
              <button
                type="button"
                className="st-x"
                aria-label="Clear the picture"
                title="Clear the picture"
                onClick={(e) => {
                  e.stopPropagation();
                  d.clearSource();
                }}
              >
                ✕
              </button>
            </>
          ) : (
            <div className="empty">
              <b>{d.uploading ? "Uploading…" : "Drop a picture here"}</b>
              <span>or click to choose one</span>
              <div className="url" onClick={(e) => e.stopPropagation()}>
                <input
                  type="text"
                  placeholder="or paste a picture URL"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && urlInput.trim()) {
                      d.applyUrl(urlInput);
                      setUrlInput("");
                    }
                  }}
                />
                <button
                  type="button"
                  className="st-btn"
                  disabled={!urlInput.trim()}
                  onClick={() => {
                    d.applyUrl(urlInput);
                    setUrlInput("");
                  }}
                >
                  Use
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="st-dout">
          <div className="st-dpresets">
            {DESCRIBE_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className={`st-pill ${preset === p.name ? "on" : ""}`}
                aria-pressed={preset === p.name}
                title={p.text}
                onClick={() => d.setInstruction(p.text)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <div className="st-dinstr">
            <textarea
              aria-label="Instruction"
              value={d.instruction}
              rows={2}
              onChange={(e) => d.setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  run();
                }
              }}
            />
            <span className="go">
              {runWhy && !d.busy && <span className="why">{runWhy}</span>}
              <button
                type="button"
                className={`st-btn ${text ? "" : "primary"}`}
                aria-disabled={!canRun}
                disabled={d.busy}
                onClick={run}
                title="⌘⏎"
              >
                {d.busy ? "Describing…" : active ? "Describe again" : "Describe"}
                <span className="k">⌘⏎</span>
              </button>
            </span>
          </div>
          <div className={`st-dprose ${text ? "" : "dim"}`} aria-live="polite">
            {text ? (
              text
            ) : active?.status === "error" ? (
              <span className="bad">{active.error || "describe failed"}</span>
            ) : active ? (
              <>
                <span className="st-shimmer" />
                <span>Describing…</span>
              </>
            ) : (
              "Drop a picture on the left, pick a preset (or write your own instruction) and press Describe. The words land here and in History."
            )}
          </div>
          <div className="st-dacts">
            <button
              type="button"
              className="st-btn primary"
              disabled={!text}
              title="put this text in the Studio’s Notes (the gear sheet)"
              onClick={() => {
                if (!text) return;
                sendNotesToStudio(text);
                toast({ kind: "ok", title: "Sent to the Studio", detail: "the text is in Notes" });
                router.push("/");
              }}
            >
              Send to Studio
            </button>
            <button
              type="button"
              className="st-btn"
              disabled={!text}
              title="use this text as a Bulk batch’s shared notes"
              onClick={() => {
                if (!text) return;
                sendBulkNotes(text);
                router.push("/bulk");
              }}
            >
              Send to Bulk
            </button>
            <button
              type="button"
              className="st-btn"
              disabled={!text}
              onClick={async () => {
                if (!text) return;
                await navigator.clipboard.writeText(text);
                toast({ kind: "ok", title: "Copied" });
              }}
            >
              Copy
            </button>
            {images && (
              <button
                type="button"
                className="st-link st-dprompt"
                disabled={!text}
                title="dev mode: the Studio’s image prompt"
                onClick={() => {
                  if (!text) return;
                  sendPromptToStudio(text);
                  toast({ kind: "ok", title: "Sent to the Studio", detail: "prompt loaded — pick settings and generate" });
                  router.push("/");
                }}
              >
                Use as prompt
              </button>
            )}
            <span className="st-spacer" />
            <span className="free">
              {active?.status === "done" && active.ms != null ? (
                <>
                  <span className="num">{(active.ms / 1000).toFixed(1)} s</span> ·{" "}
                </>
              ) : null}
              free
            </span>
          </div>
          {d.cards.length > 0 && (
            <div className="st-drecent" aria-label="Recent describes">
              <span className="lbl">Recent</span>
              <div className="row">
                {d.cards.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`rc ${active?.id === c.id ? "on" : ""} ${c.status === "error" ? "bad" : ""}`}
                    title={`${cardTitle(c)} · ${relTime(new Date(c.createdAt).toISOString())}${c.status === "error" ? " · failed" : c.status === "done" ? "" : " · describing…"}`}
                    onClick={() => d.selectCard(c)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(c.imageUrl, 64)} onError={thumbFallback} alt="" loading="lazy" />
                    {(c.status === "pending" || c.status === "submitting") && <span className="st-shimmer" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <ToastHost />
      {lbOpen && d.preview && (
        <MediaLightbox
          items={[{ id: "staged", url: d.preview }]}
          openId="staged"
          onOpen={(id) => setLbOpen(id !== null)}
          topLeft={() => "source"}
          title={() => srcMeta() || "the picture to describe"}
          keysLine="esc · D"
        />
      )}
    </>
  );
}
