"use client";

// Describe screen (Addendum 07): 430px sunk source pane — the WHOLE pane is a
// dropzone (files or dragged results) — instruction + preset chips, prose
// output with a Studio/Bulk hand-off footer. Right rail: model note + this-
// session recents. Describes are free (the API charges 0).

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import { Group } from "@/components/studio/Inspector";
import { Chip } from "@/components/ui/chips";
import Button, { BlockWhy } from "@/components/ui/Button";
import { X } from "@/components/ui/unified";
import { Hint, Label, Seg, Textarea } from "@/components/ui/fields";
import { ToastHost, toast } from "@/components/ui/feedback";
import { sendPromptToStudio } from "@/lib/handoff";
import { sendBulkSeed } from "@/lib/bulk-handoff";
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
  // Dev mode (2026-09-25c): the Studio prompt and Bulk's caption guidance are
  // image paths — without dev mode neither hand-off is offered.
  const { images } = useDevMode();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [lbOpen, setLbOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");

  const active = d.activeCard;
  const text = active?.status === "done" ? active.text : undefined;

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      void d.stageFile(f);
      return;
    }
    const u =
      e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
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

  return (
    <>
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">Describe</span>
          <span className="rs-spacer" />
          <SpendChip />
        </div>
        <div className="rs-ds-split">
          <div
            className={`rs-ds-src ${dragging ? "over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void d.stageFile(f);
                e.target.value = "";
              }}
            />
            <div className="rs-ds-stage">
              {d.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={d.preview}
                  alt="source"
                  style={{ cursor: "zoom-in" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setLbOpen(true);
                  }}
                />
              ) : (
                <div className="rs-ds-empty">
                  <div className="zone" onClick={() => fileRef.current?.click()}>
                    {d.uploading
                      ? "Staging…"
                      : "Drop an image anywhere on this pane, or click to choose"}
                  </div>
                  <div className="urlrow">
                    <input
                      className="rs-input"
                      type="text"
                      placeholder="or paste an image URL"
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
                      className="rs-btn sm"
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
            <div className="rs-ds-bar">
              <span className="mt">{srcMeta() || "no source staged"}</span>
              <button
                type="button"
                className="rs-btn ghost sm"
                onClick={() => fileRef.current?.click()}
              >
                Replace
              </button>
              {d.preview && <X label="Clear source" onClick={d.clearSource} />}
            </div>
          </div>

          <div className="rs-ds-out">
            <div className="rs-ds-instr">
              <div className="rs-ds-irow">
                <span className="fld">
                  <Label htmlFor="instruction">Instruction</Label>
                  <Textarea
                    id="instruction"
                    value={d.instruction}
                    onChange={(e) => d.setInstruction(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canRun) {
                        void d.runDescribe();
                      }
                    }}
                  />
                </span>
                <span>
                  <Button hint="⌘⏎" disabled={!canRun} onClick={() => void d.runDescribe()}>
                    {d.preparing ? "Scaling…" : d.busy ? "Describing…" : "Describe"}
                  </Button>
                  {!canRun && !d.busy && !d.preparing && <BlockWhy>stage an image first</BlockWhy>}
                </span>
              </div>
              <div className="rs-ds-presets">
                <Seg
                  options={DESCRIBE_PRESETS.map((p) => ({ value: p.name, label: p.name }))}
                  value={DESCRIBE_PRESETS.find((p) => p.text === d.instruction)?.name ?? ""}
                  onChange={(name) => {
                    const preset = DESCRIBE_PRESETS.find((p) => p.name === name);
                    if (preset) d.setInstruction(preset.text);
                  }}
                />
              </div>
            </div>

            <div className="rs-ds-body">
              <div className="rs-ds-outh">
                <span className="rs-cap">Description</span>
                {active && (
                  <span className="mt">
                    {active.status === "done"
                      ? `${active.ms != null ? `${(active.ms / 1000).toFixed(1)}s · ` : ""}free`
                      : active.status === "error"
                        ? "failed"
                        : "describing…"}
                  </span>
                )}
              </div>
              {text ? (
                <div className="rs-ds-prose">{text}</div>
              ) : active?.status === "error" ? (
                <div
                  className="rs-ds-prose"
                  style={{ color: "var(--rs-err)", fontSize: "var(--rs-t-body)" }}
                >
                  {active.error || "describe failed"}
                </div>
              ) : active ? (
                <div className="rs-ds-prose" style={{ color: "var(--rs-text-faint)" }}>
                  describing…
                </div>
              ) : (
                <div className="rs-ds-prose" style={{ color: "var(--rs-text-faint)" }}>
                  Drop an image on the left, pick a preset (or write your own
                  instruction), and hit Describe. Results land here and in
                  History.
                </div>
              )}
            </div>

            <div className="rs-ds-foot">
              {images && (
                <Button
                  size="sm"
                  disabled={!text}
                  onClick={() => {
                    sendPromptToStudio(text!);
                    toast({ kind: "ok", title: "Sent to the Studio", detail: "prompt loaded — pick settings and generate" });
                    router.push("/");
                  }}
                >
                  Use as prompt in Studio
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={!text}
                onClick={async () => {
                  await navigator.clipboard.writeText(text!);
                  toast({ kind: "ok", title: "Copied" });
                }}
              >
                Copy
              </Button>
              {images && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!text}
                  title="use this description as the caption guidance for a bulk batch"
                  onClick={() => {
                    sendBulkSeed({ features: text!, sources: [] });
                    toast({ kind: "ok", title: "Sent to Bulk", detail: "caption guidance staged — add sources and run" });
                    router.push("/bulk");
                  }}
                >
                  Send to Bulk
                </Button>
              )}
              <span className="sp" />
              <Chip
                outline
                onClick={() => {
                  if (active && !d.busy) void d.runDescribe(active.imageUrl);
                }}
              >
                Regenerate
              </Chip>
            </div>
          </div>
        </div>
      </main>

      <aside className="rs-inspector">
        <div className="rs-captitle"><span className="rs-cap">Recent</span></div>
        <div className="rs-insp-body">
          <Group title="Model">
            <Hint>
              One vision model (Gemini via OpenRouter), no picker. Describes are free,
              regardless of length.
            </Hint>
          </Group>
          <Group title="This session" tag={String(d.cards.length)}>
            <div>
              {d.cards.length === 0 && (
                <Hint>Nothing yet — your describes will queue up here.</Hint>
              )}
              {d.cards.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`rs-ds-rc ${active?.id === c.id ? "on" : ""}`}
                  onClick={() => d.selectCard(c)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(c.imageUrl, 64)} onError={thumbFallback} alt="" loading="lazy" />
                  <span className="m">
                    <span className="t">{cardTitle(c)}</span>
                    <span className={`d ${c.status === "error" ? "bad" : ""}`}>
                      {relTime(new Date(c.createdAt).toISOString())}
                      {c.ms != null && ` · ${(c.ms / 1000).toFixed(1)}s`}
                      {c.status === "error" && " · failed"}
                      {(c.status === "pending" || c.status === "submitting") &&
                        " · describing…"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <Hint>
              Everything here is in{" "}
              <Link href="/history?scope=describes">History · Describes</Link>.
            </Hint>
          </Group>
        </div>
        <div className="rs-insp-foot">
          <Hint>Drag any result or pinned image onto the source pane to describe it.</Hint>
        </div>
      </aside>
      <ToastHost />
      {lbOpen && d.preview && (
        <MediaLightbox
          items={[{ id: "staged", url: d.preview }]}
          openId="staged"
          onOpen={(id) => setLbOpen(id !== null)}
          topLeft={() => "staged source"}
          keysLine="esc close · D download"
        />
      )}
    </>
  );
}
