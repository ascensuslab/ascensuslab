"use client";
// VE8 (2026-12-14): a failed Dubbing + Lip-sync try whose dub is done, in the output's place: what failed and why, the
// lip-sync model, Resume (this try, or every one like it), or the try that resumed it. The Studio's own pieces.
// VE9: VoiceRelip, a finished one in its details panel: the model that made it, and the lip-sync again with one picked.

import { Icon, Menu } from "@/components/blueprints/bits";
import { resumePriceText, spentHint } from "@/lib/studio/voiceResume";
import { isLipModel, lipInfo } from "@/lib/voiceEngine/model";
import { money } from "../shared";
import { LIP_OPTIONS } from "./VoiceBar";
import { useVoiceRelip, type VoiceResumeApi, type VoiceResumeView } from "./useVoiceResume";
import "./voiceResume.css";

/** ELS2: the ElevenLabs credits too, when the lip-sync uses them */
const price = (p: { usd: number | null; credits: number | null }) => {
  const text = resumePriceText(p.usd, p.credits, money);
  return text ? <span className="pr">{text}</span> : null;
};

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
  const hint = spentHint(r, r.lip);
  return (
    <div className="bp-media wait bad vr" role="group" aria-label="Resume the lip-sync">
      <div className="vr-in">
        <b title={r.raw || undefined}>{line ? "Her line" : "The dub"} is done and kept. {r.why ? "Only the lip-sync failed." : "The lip-sync did not run."}</b>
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
              {hint ? <span className="l">{hint}</span> : null}
            </div>
            <button type="button" className="bp-gen" disabled={api.sending} onClick={() => void api.resume([r.id], r.lip)} title={`A new try: the lip-sync alone, on this reel with the ${line ? "line" : "dub"} already made. ${r.uses}`}>
              {Icon.spark(14)}
              Resume lip-sync
              {price(r)}
            </button>
            {r.all ? (
              <button type="button" className="bp-hbtn vr-all" disabled={api.sending} onClick={() => void api.resume(r.all!.ids, r.lip)} title={`Every try in this session that stopped at the lip-sync, each as a new try with ${lipInfo(r.lip).name}${r.all.usd === null ? ". One length is not known yet, so no total" : ""}.`}>
                Resume all {r.all.ids.length}
                {price(r.all)}
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export function VoiceRelip({ id, api, line }: { id: string; api: VoiceResumeApi; /** it was her line, not a dub */ line: boolean }) {
  const r = useVoiceRelip(id);
  if (!r) return null;
  return (
    <div className="st-infosec">
      <span className="k">Lip-sync</span>
      <span className="v">{lipInfo(r.made).name}</span>
      {r.again ? (
        <div className="vr-again">
          <Menu label="Model for the new lip-sync" value={r.lip} options={LIP_OPTIONS} onPick={(x) => isLipModel(x) && r.pick(x)} />
          <button type="button" className="bp-hbtn" disabled={api.sending} onClick={() => void api.resume([r.id], r.lip)} title={`A new try with ${lipInfo(r.lip).name}: the ${line ? "line" : "dub"} is kept, only the lip-sync is paid. ${r.uses} This video stays as it is.`}>
            Lip-sync again
            {price(r)}
          </button>
        </div>
      ) : null}
    </div>
  );
}
