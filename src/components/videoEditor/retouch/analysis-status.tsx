"use client";
// The analysis line of the Body / Face / Skin tabs (from the CRM editor's Retouch panel): models downloading, progress +
// Cancel, paused while playing (touch screens), failure + Retry, no person / no face, too long, a plan being made.
// Opening a tab prepares the analysis at its level (fxEnsureAnalysis, high priority).
import { useEffect, useState } from "react";
import { tMsg } from "@/components/videoEditor/i18n";
import type { FxAnalysisLevel } from "@/lib/videoEditor/v2/fx/types";
import { fxCancelAnalysis, fxEnsureAnalysis, fxRetryAnalysis } from "@/lib/videoEditor/v2/fx-bridge";
import { trStatus } from "./labels";
import { Note, Progress, QuietButton, Spinner, useFxStatus, useRetouch } from "./retouch-ui";

/** `readyNote`: show the note of a ready analysis (Body: part of the body out of the frame). */
export function AnalysisStatus({ level, readyNote }: { level: FxAnalysisLevel; readyNote?: boolean }) {
  const r = useRetouch();
  const { L, locale } = r;
  const id = r.item.mediaId;
  const st = useFxStatus(id);
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new clip or level starts over
    setStopped(false);
    fxEnsureAnalysis(id, level, "high");
  }, [id, level]);

  /** a message from the bridge (English): exact key, server pattern, or a sentence with a number */
  const msg = (m: string) => {
    const a = tMsg(m, locale);
    return a !== m ? a : trStatus(m, locale);
  };
  const lv = st.level ?? level;
  const pct = String(Math.round(Math.min(1, Math.max(0, st.progress)) * 100));

  if (r.tooLong) return <Note>{L("Body and face retouch work on up to 3 minutes of a video.")}</Note>;

  if (st.state === "queued") {
    return (
      <div role="status" className="vr-st">
        <Spinner /> <span className="tx">{L("Loading")}</span>
      </div>
    );
  }
  if (st.state === "models" || st.state === "analyzing" || st.state === "paused") {
    const text = st.state === "models"
      ? L("Downloading the analysis models")
      : st.state === "paused"
        ? L("Analysis paused while the video plays")
        : (lv === "body" ? L("Analysing body {n} %") : L("Analysing face {n} %")).replace("{n}", pct);
    return (
      <div role="status" aria-live="polite" className="vr-st box">
        <div className="ln">
          {st.state !== "paused" && <Spinner />}
          <span className="tx">{text}</span>
          <QuietButton onClick={() => { setStopped(true); fxCancelAnalysis(id); }}>{L("Cancel")}</QuietButton>
        </div>
        <Progress value={st.progress} />
      </div>
    );
  }
  if (st.state === "error") {
    return (
      <div role="alert" className="vr-st">
        <span className="tx err">
          {st.message ? msg(st.message) : lv === "body" ? L("Body analysis failed. Check the connection and try again.") : L("Face analysis failed. Check the connection and try again.")}
        </span>
        <QuietButton onClick={() => { setStopped(false); fxRetryAnalysis(id); }}>{L("Retry")}</QuietButton>
      </div>
    );
  }
  const note =
    st.state === "no-person" ? L("No person found in this video.")
      : st.state === "no-face" ? L("No face found in this video.")
        : st.state === "unavailable" ? L("Retouch isn't available in this browser.")
          : null;
  if (note) return <Note>{note}</Note>;
  if (st.tainted) {
    return (
      <div role="status" className="vr-st">
        <Spinner /> <span className="tx">{st.message ? msg(st.message) : L("Preparing the retouch")}</span>
      </div>
    );
  }
  if (stopped && st.state === "idle") {
    return (
      <div className="vr-st">
        <span className="tx">{L("Analysis stopped")}</span>
        <QuietButton onClick={() => { setStopped(false); fxEnsureAnalysis(id, level, "high"); }}>{L("Retry")}</QuietButton>
      </div>
    );
  }
  return (
    <>
      {st.planPending && (
        <div role="status" className="vr-st">
          <Spinner /> <span className="tx">{L("Optimising")}</span>
        </div>
      )}
      {readyNote && (st.state === "ready" || st.state === "local-only") && st.message && <Note>{msg(st.message)}</Note>}
    </>
  );
}
