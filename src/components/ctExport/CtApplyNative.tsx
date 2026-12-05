"use client";

// CT10 (2026-12-05, docs/changes/2026-12-05-ct10-apply-native-export.md) — `/o/<labId>?ne=1`: the Content Tracker card's
// "Apply Native Export" lands here. One output: its picture / video, its name, the character, the CT's state (model,
// added by, added, Native Export applied / not applied / unknown) and one button (ui.ts ctApplyViewOf):
//   in the CT, not Native Export yet → "Apply Native Export" (useCtSend's replace send: the card's file replaced in place)
//   not in the CT                     → "Send to Content Tracker" (the normal send)
//   already Native Export             → disabled, "Already exported with Native Export."
//   on its way                        → disabled, "Working…"
//   not connected to the CT           → a short message, no button
// + "Open in the Content Tracker" (the CT's link, when it gave one) and "See how it was generated" (the plain /o/<labId>).

import { useEffect, useMemo, useState } from "react";
import type { CtKind } from "@/lib/ctExport/model";
import { CT_HINTS, CT_UI_COPY, ctApplyNameOf, ctApplyViewOf, ctDateOf, ctNativeLineOf, type CtCharacter, type CtSendTarget } from "@/lib/ctExport/ui";
import { useCtGate, useCtStatus } from "@/components/ctExport/useCtStatus";
import { useCtSend } from "@/components/ctExport/useCtSend";
import Button from "@/components/ui/Button";
import "@/components/ctExport/ctExport.css";
import "@/components/ctExport/ctApply.css";

export type CtApplyNativeProps = {
  labId: string;
  generationId: string;
  mediaIndex: number;
  url: string;
  kind: CtKind;
  name: string;
  character: CtCharacter | null;
  characters: CtCharacter[];
  /** the plain `/o/<labId>` (the redirect to the page that shows how it was made) */
  openHref: string;
};

/** how long the CT's first read may take before the page stops waiting for it */
const READ_WAIT_MS = 10_000;

export function CtApplyNative({ labId, generationId, mediaIndex, url, kind, name, character, characters, openHref }: CtApplyNativeProps) {
  const gate = useCtGate();
  const target = useMemo<CtSendTarget>(() => ({ generation_id: generationId, media_index: mediaIndex, character, kind }), [generationId, mediaIndex, character, kind]);
  const targets = useMemo(() => [target], [target]);
  const states = useCtStatus(targets);
  const { send, busy, ui } = useCtSend({ characters, states });
  const status = states.get(labId) ?? null;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!gate.connected) return;
    const t = setTimeout(() => setWaited(true), READ_WAIT_MS);
    return () => clearTimeout(t);
  }, [gate.connected]);
  const view = ctApplyViewOf({ ready: gate.ready, connected: gate.connected, loaded: states.has(labId) || waited, busy, status });
  const native = ctNativeLineOf(status);
  const go = () => void send([target], view.kind === "apply" ? { replace: true } : {});
  const title = ctApplyNameOf(status, name);
  const tip = view.hint ? `${view.hint.name}: ${view.hint.say}` : view.label;

  return (
    <div className="ct-apply">
      <div className="ct-apply-card">
        <div className="ct-apply-media">
          {kind === "video" ? (
            <video src={url} controls muted playsInline preload="metadata" />
          ) : (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={title} />
            </>
          )}
        </div>
        <div className="ct-apply-info">
          <h1 className="ct-apply-name" title={title}>
            {title}
          </h1>
          {character && <div className="ct-apply-who">{character.name}</div>}
          {view.kind === "offline" ? (
            <p className="ct-apply-note">{CT_UI_COPY.offline}</p>
          ) : (
            <>
              <dl className="ct-apply-rows">
                {status?.state ? (
                  <>
                    <dt>{CT_UI_COPY.rowModel}</dt>
                    <dd>{status.model || CT_UI_COPY.none}</dd>
                    <dt>{CT_UI_COPY.rowBy}</dt>
                    <dd>{status.by || CT_UI_COPY.none}</dd>
                    <dt>{CT_UI_COPY.rowAt}</dt>
                    <dd>{ctDateOf(status.at) || CT_UI_COPY.none}</dd>
                    {native && (
                      <>
                        <dt>{CT_UI_COPY.rowNative}</dt>
                        <dd>{native}</dd>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <dt>{CT_UI_COPY.rowState}</dt>
                    <dd>{view.kind === "loading" ? CT_UI_COPY.checking : CT_UI_COPY.notInCt}</dd>
                  </>
                )}
              </dl>
              <div className="ct-apply-act">
                <Button variant="solid" size="sm" disabled={view.disabled} onClick={go} title={tip} aria-label={view.label}>
                  {view.label}
                </Button>
              </div>
            </>
          )}
          <div className="ct-apply-links">
            {status?.state === "done" && status.openUrl && (
              <a href={status.openUrl} target="_blank" rel="noopener noreferrer" title={`${CT_HINTS.openInCt.name}: ${CT_HINTS.openInCt.say}`}>
                {CT_UI_COPY.openInCt}
              </a>
            )}
            <a href={openHref} title={`${CT_HINTS.seeHow.name}: ${CT_HINTS.seeHow.say}`}>
              {CT_UI_COPY.seeHow}
            </a>
          </div>
        </div>
      </div>
      {ui}
    </div>
  );
}
