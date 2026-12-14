"use client";
// VE8 (2026-12-14): a failed Dubbing + Lip-sync try whose dub is done, in the output's place: what failed and why, the
// lip-sync model, Resume (this try, or every one like it), or the try that resumed it. The Studio's own pieces.

import { Icon, Menu } from "@/components/blueprints/bits";
import { isLipModel } from "@/lib/voiceEngine/model";
import { money } from "../shared";
import { LIP_OPTIONS } from "./VoiceBar";
import type { VoiceResumeApi, VoiceResumeView } from "./useVoiceResume";
import "./voiceResume.css";

export function VoiceResume({ view: r, api, line, noOf, onShow }: {
  view: VoiceResumeView;
  api: VoiceResumeApi;
  /** it was her line, not a dub */
  line: boolean;
  /** a try's number in the strip (null: not in it) */
  noOf: (id: string) => number | null;
  onShow: (id: string) => void;
}) {
  const by = r.resumedBy;
  const no = by ? noOf(by) : null;
  const price = (usd: number | null) => (usd !== null ? <span className="pr">≈ {money(usd)}</span> : null);
  return (
    <div className="bp-media wait bad vr" role="group" aria-label="Resume the lip-sync">
      <div className="vr-in">
        <b title={r.raw || undefined}>{line ? "Her line" : "The dub"} is done and kept. {r.lip ? "Only the lip-sync failed." : "The lip-sync did not run."}</b>
        {r.why ? <span className="vr-why" title={r.raw || undefined}>{r.why}</span> : null}
        {by ? (
          <button type="button" className="bp-hbtn" onClick={() => onShow(by)}>
            {no === null ? "Resumed" : `Resumed in Try ${no}`}
          </button>
        ) : (
          <>
            <div className="vr-lip">
              <span className="l">Lip-sync</span>
              <Menu label="Lip-sync model" value={r.lip} options={LIP_OPTIONS} onPick={(x) => isLipModel(x) && api.pick(r.id, x)} />
            </div>
            <button type="button" className="bp-gen" disabled={api.sending} onClick={() => void api.resume([r.id], r.lip)} title={`A new try: the lip-sync alone, on this reel with the ${line ? "line" : "dub"} already made. No ElevenLabs credits.`}>
              {Icon.spark(14)}
              Resume lip-sync
              {price(r.usd)}
            </button>
            {r.all ? (
              <button type="button" className="bp-hbtn vr-all" disabled={api.sending} onClick={() => void api.resume(r.all!.ids, r.lip)} title={`Every try in this session that stopped at the lip-sync, each as a new try${r.all.usd === null ? ". One length is not known yet, so no total" : ""}.`}>
                Resume all {r.all.ids.length}
                {price(r.all.usd)}
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
