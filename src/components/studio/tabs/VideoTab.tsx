"use client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

// Video (SKY character transfer): driving video + character reference → mp4.
// Reference comes from "generate 4 frames" (scrub a frame → template i2i × 4,
// pick the best) or a direct upload. Preset ladder is /32-locked.

import { useRef, useState } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import { BILLING_MODE, estImageUsd, fmtUsd } from "@/lib/pricing";
import { Group } from "@/components/studio/Inspector";
import { Hint, Input, Label, ParamRow, Seg, Select, Textarea } from "@/components/ui/fields";
import Button from "@/components/ui/Button";
import { Chip } from "@/components/ui/chips";
import VideoScrubber from "@/components/VideoScrubber";
import { VIDEO_FPS, VIDEO_PRESETS } from "@/lib/video-presets";

export default function VideoTab() {
  const s = useStudio();
  const v = s.video;
  const fileInput = useRef<HTMLInputElement>(null);
  const refInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [refOver, setRefOver] = useState(false);

  const candidateJobs = v.candidates
    .map((id) => s.jobs.find((j) => j.dbId === id))
    .filter((j) => !!j);

  return (
    <>
      <Group title="Driving video" tag={v.drive?.url ? "set" : undefined}>
        {!v.drive ? (
          <>
            <div
              className={`rs-srcdrop ${over ? "over" : ""}`}
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) s.onPickDriveVideo(f);
              }}
            >
              driving video — drop or click (uploads straight to R2)
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="video/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) s.onPickDriveVideo(f);
                e.target.value = "";
              }}
            />
          </>
        ) : (
          <div className="rs-srcprev">
            <VideoScrubber
              src={v.drive.previewUrl}
              duration={v.drive.duration}
              onEl={s.setScrubEl}
            />
            <div className="rs-vname" title={v.drive.name}>
              {v.uploading ? "uploading…" : v.drive.name}
            </div>
            <span className="x" title="remove" onClick={() => s.setVideo({ drive: null, candidates: [] })}>
              ×
            </span>
          </div>
        )}
      </Group>

      <Group title="Character reference" tag={v.ref?.url ? "set" : undefined}>
        <Seg
          options={[
            { value: "generate", label: "generate from frame" },
            { value: "direct", label: "use an image" },
          ] as const}
          value={v.refSource}
          onChange={(m) => s.setVideo({ refSource: m })}
        />
        {v.refSource === "generate" ? (
          <div style={{ marginTop: 8 }}>
            <Label>Template</Label>
            <Select
              value={v.templateId}
              onChange={(e) => {
                const id = e.target.value;
                const t = s.templates.find((x) => x.id === id);
                s.setVideo({
                  templateId: id,
                  // the character's WAN LoRA rides along when the template has one
                  ...(t?.wan_hf_url
                    ? { wanUrl: t.wan_hf_url, wanStrength: Number(t.wan_strength ?? 1) }
                    : {}),
                });
              }}
            >
              <option value="">pick a template…</option>
              {s.templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <div style={{ marginTop: 8 }}>
              <Button
                variant="ghost"
                disabled={!v.templateId || !v.drive || !!v.busy}
                onClick={s.generateFrameCandidates}
                title="scrub to a frame above, then generate 4 template i2i candidates from it"
              >
                {v.busy
                  ? `${v.busy}…`
                  : `Generate 4 frames${
                      BILLING_MODE === "usd"
                        ? ` · ≈ ${fmtUsd(4 * estImageUsd())}`
                        : s.cost
                          ? ` · ${s.cost * 4} cr`
                          : ""
                    }`}
              </Button>
            </div>
            {candidateJobs.length > 0 && (
              <div className="rs-cands">
                {candidateJobs.map((j) => {
                  const url = j!.images?.[0];
                  const picked = !!url && v.ref?.url === url;
                  return (
                    <div
                      key={j!.id}
                      className={`rs-tile ${picked ? "pick" : ""}`}
                      title={url ? "use as the character reference" : "generating…"}
                      onClick={() => {
                        if (url) s.setVideo({ ref: { url, previewUrl: url } });
                      }}
                    >
                      {url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbUrl(url, 200)} onError={thumbFallback} alt="candidate" loading="lazy" />
                      ) : (
                        <div className="rs-tile-state">
                          <span className="lbl">
                            {j!.status === "error" ? "failed" : "generating"}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {v.ref?.url && <Hint><b>reference picked</b> — ready to generate</Hint>}
          </div>
        ) : (
          <div style={{ marginTop: 8 }}>
            {!v.ref ? (
              <>
                <div
                  className={`rs-srcdrop ${refOver ? "over" : ""}`}
                  onClick={() => refInput.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setRefOver(true);
                  }}
                  onDragLeave={() => setRefOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setRefOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f && f.type.startsWith("image/")) {
                      s.onPickRefImage(f);
                      return;
                    }
                    const dropped =
                      e.dataTransfer.getData("text/uri-list") ||
                      e.dataTransfer.getData("text/plain");
                    if (dropped) s.setVideo({ ref: { url: dropped, previewUrl: dropped } });
                  }}
                >
                  reference image — drop or click
                </div>
                <input
                  ref={refInput}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) s.onPickRefImage(f);
                    e.target.value = "";
                  }}
                />
              </>
            ) : (
              <div className="rs-srcprev">
                {/* the ORIGINAL, not a thumb — right-click → open gives the real file */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={v.ref.previewUrl} onError={thumbFallback} alt="reference" />
                <span className="tag">{v.uploading ? "uploading…" : "reference"}</span>
                <span className="x" title="remove" onClick={() => s.setVideo({ ref: null })}>
                  ×
                </span>
              </div>
            )}
          </div>
        )}
      </Group>

      <Group title="Character WAN LoRA" tag={v.wanUrl.trim() ? "on" : undefined}>
        <Label>Quick-fill from template</Label>
        <Select
          value=""
          onChange={(e) => {
            const t = s.templates.find((x) => x.id === e.target.value);
            if (!t) return;
            if (t.wan_hf_url) {
              s.setVideo({ wanUrl: t.wan_hf_url, wanStrength: Number(t.wan_strength ?? 1) });
            } else {
              s.setVideo({ wanUrl: "" });
            }
          }}
        >
          <option value="">pick a template…</option>
          {s.templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.wan_hf_url ? "" : " (no WAN LoRA saved)"}
            </option>
          ))}
        </Select>
        <div style={{ marginTop: 8 }}>
          <Label>WAN LoRA URL</Label>
          <Input
            placeholder="https://huggingface.co/…/resolve/main/….safetensors"
            value={v.wanUrl}
            spellCheck={false}
            onChange={(e) => s.setVideo({ wanUrl: e.target.value })}
          />
        </div>
        {v.wanUrl.trim() && (
          <div style={{ marginTop: 8 }}>
            <ParamRow
              label="Strength"
              value={v.wanStrength}
              min={0}
              max={3}
              step={0.05}
              onChange={(x) => s.setVideo({ wanStrength: x })}
            />
          </div>
        )}
        <Hint>
          optional — a <b>WAN-video</b> LoRA (not the image LoRA) applied to the
          generation. Public HF URL only. Saving a template while this is set
          stores it on the template.
        </Hint>
      </Group>

      <Group title="Prompt" tag={v.prompt.trim() ? "tweaked" : "advanced"}>
        <Textarea
          value={v.prompt}
          placeholder="optional — leave empty for the tuned default"
          onChange={(e) => s.setVideo({ prompt: e.target.value })}
        />
        <Hint>
          steers the video model itself (scene, mood, clothing). The deployed
          graph runs promptless — the motion comes from the driving video, the
          face from the reference — so empty is the tuned default; use this to
          nudge, not to describe the whole shot.
        </Hint>
      </Group>

      <Group
        title="Source identity"
        tag={v.poseStrength !== 1 || v.poseEnd !== 1 ? "tweaked" : "advanced"}
      >
        <ParamRow
          label="Pose strength"
          value={v.poseStrength}
          min={0.2}
          max={1.5}
          step={0.05}
          onChange={(x) => s.setVideo({ poseStrength: x })}
        />
        <ParamRow
          label="Pose end"
          value={v.poseEnd}
          min={0.2}
          max={1}
          step={0.05}
          onChange={(x) => s.setVideo({ poseEnd: x })}
        />
        <Hint>
          how much the driving person bleeds into the result — expressions and
          their identity ride the same signal. <b>Pose end</b> &lt; 1 stops
          source guidance before the fine-detail steps (try 0.7: motion kept,
          less source face). <b>Pose strength</b> scales the whole signal.
          1 / 1 = the tuned default.
        </Hint>
      </Group>

      <Group title="Output">
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {VIDEO_PRESETS.map((p, i) => (
            <Chip key={p.label} outline on={v.presetIdx === i} onClick={() => s.setVideo({ presetIdx: i })}>
              {p.label} · {p.w}×{p.h}
            </Chip>
          ))}
        </div>
        <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
          {VIDEO_FPS.map((f) => (
            <Chip key={f} outline on={v.fps === f} onClick={() => s.setVideo({ fps: f })}>
              {f}→{f * 2} fps
            </Chip>
          ))}
        </div>
        <div style={{ marginTop: 8 }}>
          <ParamRow label="Max secs" value={v.seconds} min={1} max={20} onChange={(x) => s.setVideo({ seconds: Math.round(x) })} />
        </div>
        {v.error && <Hint bad>{v.error}</Hint>}
      </Group>
    </>
  );
}
