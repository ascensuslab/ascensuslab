"use client";

// The gear's Prompting sheet (docs/REDESIGN_2026-09.md §5 R1 · Studio Photo Stack): what Wan 3.0
// receives when you press Generate. Left (380 px): the Gemini switch (it runs by itself on
// Generate when its analysis is missing or out of date — never over a hand-edited prompt),
// Notes for Gemini, the describe box, Last analysis (Replaces / Keeps / Notes / Changes / Body,
// Problems in red when there are some, the error when the last run failed), the Extra
// instruction (verbatim, wins; { } = spoken aloud), the Upload order. Right: the full prompt,
// editable (PromptPane, large).
// INSTANT (2026-10-06, docs/INSTANT.md): a clip in the Upload order is its poster still (VideoStill), never the mp4.

import GeminiToggle from "@/components/bar/GeminiToggle";
import TokenChip from "@/components/bar/TokenChip";
import { PROMPT_MAX } from "@/components/bar/PromptText";
import PromptPane, { copyPrompt } from "@/components/studio/PromptPane";
import { Textarea } from "@/components/ui/fields";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { wanLabel } from "@/lib/wan/compose";
import type { WanUpload } from "@/lib/wan/types";
import type { WanVideoState } from "@/components/studio/useWanVideo";
import VideoStill from "@/components/ui/VideoStill";

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function Row({ k, children, bad }: { k: string; children: React.ReactNode; bad?: boolean }) {
  return (
    <div className={`st-arow${bad ? " bad" : ""}`}>
      <span className="k">{k}</span>
      <span className="v">{children}</span>
    </div>
  );
}

export default function PromptingSheet({ v, lit, onClose }: { v: WanVideoState; lit: string[]; onClose: () => void }) {
  const a = v.analysis;
  const d = a?.analysis;
  const people = v.job.characters;
  const nameOfLabel = (label: string) => {
    const i = Number(label.replace(/\D/g, "")) - 1;
    return v.characterOf(i)?.name || people[i]?.name?.trim() || label;
  };
  const problems = a ? [...(d?.problems ?? []), ...(a.checks ?? [])] : [];
  const join = (xs: readonly string[] | undefined) => (xs && xs.length ? xs.join(" · ") : "—");
  const state = v.analyzing
    ? "enhancing…"
    : a
      ? `${v.analyzedAt ? hhmm(v.analyzedAt) : "from the reused video"} · ${
          v.analysisStale
            ? v.promptEdited
              ? "out of date · not used (prompt edited by hand)"
              : v.geminiEnabled
                ? "out of date · re-runs on Generate"
                : "out of date · not used"
            : "up to date"
        }`
      : "none yet";

  // the upload order, with each input's picture and what it is
  const personName = (i: number) => v.characterOf(i)?.name || people[i]?.name?.trim() || (people.length > 1 ? wanLabel(i) : "");
  const ROLE: Record<WanUpload["role"], string> = {
    video: "clip",
    face: "face",
    body: "body",
    expressions: "expression sheet",
    outfit: "outfit",
    background: "background",
    prop: "prop",
  };
  const rowOf = (u: WanUpload) => {
    if (u.role === "video") {
      const c = v.job.clip;
      return { src: c?.preview || c?.url || "", video: true, what: `clip · ${c?.name ?? "—"} (uploaded last)` };
    }
    if (u.role === "background") {
      const b = v.job.background;
      return { src: b?.preview || b?.url || "", what: `background · ${b?.name ?? "—"}` };
    }
    if (u.role === "prop") {
      const p = v.props[u.index ?? -1];
      return { src: p?.slot.preview || p?.slot.url || u.url, what: `prop · ${u.label ?? p?.label ?? ""}` };
    }
    const c = u.char !== null ? people[u.char] : undefined;
    const slot = c?.[u.role as "face" | "body" | "expressions" | "outfit"];
    const who = u.char !== null ? personName(u.char) : "";
    if (u.role === "outfit") return { src: slot?.preview || slot?.url || "", what: `outfit · ${slot?.name ?? "—"}${who && people.length > 1 ? ` · ${who}` : ""}` };
    return { src: slot?.preview || slot?.url || "", what: `${who ? `${who} · ` : ""}${ROLE[u.role]}` };
  };
  const pictures = v.order.filter((u) => u.role !== "video");
  const clipU = v.order.find((u) => u.role === "video");
  const ordered = clipU ? [...pictures, clipU] : pictures;

  return (
    <div className="st-sheet st-promptsheet" role="dialog" aria-label="Prompting">
      <div className="st-sheet-head">
        <span className="t">Prompting</span>
        <span className="s">what Wan 3.0 receives when you press Generate</span>
        <span className="st-spacer" />
        <span className="st-count">
          {v.promptText.length.toLocaleString("en-US")} / {PROMPT_MAX.toLocaleString("en-US")}
        </span>
        <button type="button" className="st-link" disabled={!v.promptEdited} onClick={v.resetPrompt}>
          Reset template
        </button>
        <button type="button" className="st-link" disabled={!v.promptText} onClick={() => copyPrompt(v.promptText.replace(/\s+$/, ""))}>
          Copy
        </button>
        <button type="button" className="st-x plain" style={{ width: 28, height: 28, fontSize: 12 }} title="Close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="st-sheet-cols">
        <div className="st-sheet-left">
          <div className="st-sheet-grp">
            <GeminiToggle variant="sheet" on={v.geminiEnabled} onChange={v.setGeminiEnabled} />
            {v.promptEdited && v.geminiEnabled && (
              <span className="st-sheet-hint">The prompt is hand-edited: prompt enhance does not run over it. Reset to let it.</span>
            )}
            <span className="st-sheet-cap">Notes <span className="st-capsub">read by prompt enhance</span></span>
            <Textarea
              className="st-sheet-ta"
              value={v.notes}
              aria-label="Notes"
              placeholder="e.g. Replace the woman on the left. No makeup, no tattoos. She holds the bag."
              onChange={(e) => v.setNotes(e.target.value)}
            />
            <span
              className={`st-check${v.describe ? " on" : ""}`}
              role="checkbox"
              aria-checked={v.describe}
              tabIndex={0}
              onClick={() => v.setDescribe(!v.describe)}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  v.setDescribe(!v.describe);
                }
              }}
            >
              <i />
              Add a short description of what happens
            </span>
          </div>

          {/* a stale analysis is not in the prompt (R9): its rows dim */}
          <div className={`st-sheet-grp${v.analysisStale ? " stale" : ""}`}>
            <div className="st-sheet-hd">
              <b>Last analysis</b>
              <span className={v.analysisStale ? "stale" : undefined}>{state}</span>
            </div>
            {v.analyzeError && <span className="st-sheet-err">Prompt enhance failed: {v.analyzeError}</span>}
            <Row k="Replaces">
              {d && d.assignments.length
                ? d.assignments.map((x) => `${nameOfLabel(x.label)} → ${x.target}`).join(" · ")
                : "—"}
            </Row>
            <Row k="Keeps">{join(d?.keep)}</Row>
            <Row k="Notes">{join(d?.notes)}</Row>
            <Row k="Changes">{join(d?.changes)}</Row>
            <Row k="Body">
              {a && a.bodies.length
                ? a.bodies.map((b) => `${people.length > 1 ? `${nameOfLabel(b.label)}: ` : ""}bust ${b.bust} · waist ${b.waist} · hips ${b.hips} · butt ${b.butt}`).join(" · ")
                : "—"}
            </Row>
            {problems.length > 0 && (
              <Row k="Problems" bad>
                {problems.join(" · ")}
              </Row>
            )}
          </div>

          <div className="st-sheet-grp">
            <div className="st-sheet-hd">
              <b>Extra instruction</b>
              <span className="w">verbatim · wins</span>
            </div>
            <Textarea
              className="st-sheet-ta sm"
              value={v.extra}
              aria-label="Extra instruction"
              placeholder="e.g. She says {hi guys} at the start."
              onChange={(e) => v.setExtra(e.target.value)}
            />
            <span className="st-sheet-hint">Goes at the very end, word for word. Words inside {"{ }"} are spoken aloud.</span>
          </div>

          <div className="st-sheet-grp st-seed">
            <b>Seed</b>
            <input
              className="st-seedin"
              inputMode="numeric"
              aria-label="Seed"
              value={v.settings.seed != null ? String(v.settings.seed) : ""}
              placeholder="empty = random"
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, "");
                v.setSettings({ seed: d ? Number(d) : null });
              }}
            />
          </div>

          <div className="st-sheet-grp tight">
            <b>
              Upload order{" "}
              <span className="st-sheet-n">
                <span className="num">{v.pictureCount}</span> of <span className="num">{v.maxPictures}</span> pictures
              </span>
            </b>
            {ordered.map((u) => {
              const r = rowOf(u);
              return (
                <div key={u.token} className={`st-orow${lit.includes(u.token) ? " lit" : ""}`}>
                  <span className="th">
                    {r.src ? (
                      "video" in r && r.video ? (
                        <VideoStill src={r.src} thumbWidth={64} hoverPlay={false} className="flow" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.src.startsWith("blob:") ? r.src : thumbUrl(r.src, 64)} alt="" onError={thumbFallback} />
                      )
                    ) : null}
                  </span>
                  <TokenChip token={u.token} lit={lit.includes(u.token)} />
                  <span className="w">{r.what}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="st-sheet-right">
          <div className="st-sheet-legend">
            <b>Prompt template</b>
            <span title="Edits apply to this video only">click anywhere to edit</span>
            <span className="lg">
              <span className="gm">abc</span>filled by prompt enhance
            </span>
            <span className="lg">
              <TokenChip token="@Image1" />
              input
            </span>
            {v.promptEdited && <span className="ed">hand-edited · this video only</span>}
          </div>
          <PromptPane v={v} lit={lit} large />
        </div>
      </div>
    </div>
  );
}
