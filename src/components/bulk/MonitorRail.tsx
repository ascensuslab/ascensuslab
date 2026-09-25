"use client";

// The batch's own summary rail: state count cards, timing with ETA, cost with
// refunds netted out, and the frozen input snapshot — stated in the UI because
// "will editing the template change this batch?" is a real user question. No.
// Wan 3.0 clips batches: the cost is Atlas's estimate on the user's own key +
// Gemini's analysis (app spend); the snapshot is the character, outfit, notes,
// settings and analysis on/off; reuse re-stages the clips in clips mode.

import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Group } from "@/components/studio/Inspector";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { toast } from "@/components/ui/feedback";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { isVideoBatch } from "@/lib/bulkKind";
import { cancelledBreakdown, fmtClock, fmtDur, fmtEta } from "@/components/bulk/bulkDerive";
import { wanBatchView, wanSeedOf } from "@/components/bulk/BatchDrawer";
import { IMAGES_OFF, wanBulkSeed } from "@/components/bulk/useBulkStaging";
import { useDevMode } from "@/lib/useDevMode";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

const posNum = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const short = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** A wan batch's two costs: the engine's (Slice I's costInfo.atlasUsd / analysisUsd) when it
 *  has them, else summed here from the batch's generations (failed videos are never billed). */
function wanCosts(e: BatchEngine): { atlasUsd: number; analysisUsd: number } {
  const ci = e.costInfo as BatchEngine["costInfo"] & { atlasUsd?: number; analysisUsd?: number };
  if (typeof ci.atlasUsd === "number" && typeof ci.analysisUsd === "number") {
    return { atlasUsd: ci.atlasUsd, analysisUsd: ci.analysisUsd };
  }
  let atlasUsd = 0;
  let analysisUsd = 0;
  for (const g of Object.values(e.gens)) {
    const gp = g.params as { atlasUsd?: unknown; analysisUsd?: unknown } | null;
    if (g.status !== "failed") atlasUsd += posNum(gp?.atlasUsd);
    analysisUsd += posNum(gp?.analysisUsd);
  }
  return { atlasUsd, analysisUsd };
}

export default function MonitorRail({ e }: { e: BatchEngine }) {
  const router = useRouter();
  const { images } = useDevMode();
  const { batch, counts, timing, costInfo } = e;
  const p = batch?.params ?? {};
  const isVideo = isVideoBatch(p);
  const wan = wanBatchView(p);
  const unitUsd = isVideo ? estVideoUsd() : estImageUsd();
  const cancelled = batch?.status === "cancelled";
  const cb = cancelled ? cancelledBreakdown(e.items, e.gens) : null;
  const submitted = Object.keys(e.gens).length;
  const wc = wan ? wanCosts(e) : null;

  function reuseInBulk() {
    // A Wan batch: its clips + frozen inputs → Bulk's clips mode.
    if (wan) {
      sendBulkSeed(wanBulkSeed(wanSeedOf(wan, e.items)));
      router.push("/bulk");
      return;
    }
    // Old SKY video batches can't be re-staged — their generator is gone
    // (2026-09-24); the rows stay viewable here.
    if (p.kind === "video") {
      toast({
        title: "SKY was removed",
        detail: "video pairs can't be re-staged — SKY was removed; videos now run on Wan 3.0 in the Studio Video tab",
      });
      return;
    }
    // Image batches re-stage into Bulk's images mode — dev mode only (the
    // batch itself stays viewable here, read-only).
    if (!images) {
      toast({ title: IMAGES_OFF });
      return;
    }
    const seen = new Set<string>();
    const sources: { url: string; width?: number; height?: number }[] = [];
    for (const it of e.items) {
      if (seen.has(it.source_url)) continue;
      seen.add(it.source_url);
      sources.push({
        url: it.source_url,
        width: it.width ?? undefined,
        height: it.height ?? undefined,
      });
    }
    sendBulkSeed({
      templateId: p.templateId,
      aspect: p.aspect,
      mp: p.mp,
      width: p.width,
      height: p.height,
      denoise: p.denoise,
      repeats: p.repeats,
      features: p.features,
      steps: p.steps,
      cfg: p.cfg,
      sampler: p.sampler,
      scheduler: p.scheduler,
      turboLoraStrength: p.turboLoraStrength,
      sources,
      frameOrigins: p.frameOrigins,
    });
    router.push("/bulk");
  }

  return (
    <aside className="rs-inspector">
      <div className="rs-cards">
        <div className="g">
          <span className="rs-card ok">
            <span className="n">{counts.done}</span>
            <span className="l">done</span>
          </span>
          <span className="rs-card">
            <span className="n">{counts.running}</span>
            <span className="l">running</span>
          </span>
          <span className="rs-card">
            <span className="n">{cb ? cb.neverSubmitted : counts.queued}</span>
            <span className="l">{cb ? "never submitted" : "queued"}</span>
          </span>
          <span className={`rs-card ${counts.failed > 0 ? "bad" : ""}`}>
            <span className="n">{counts.failed}</span>
            <span className="l">failed</span>
          </span>
        </div>
      </div>
      <div className="rs-insp-body">
        <Group title="Timing">
          <table className="rs-kv">
            <tbody>
              <tr>
                <td>started</td>
                <td>{timing.startedAt ? new Date(timing.startedAt).toLocaleTimeString() : "—"}</td>
              </tr>
              <tr>
                <td>elapsed</td>
                <td>{timing.elapsedSec != null ? fmtClock(timing.elapsedSec) : "—"}</td>
              </tr>
              <tr>
                <td>avg / {isVideo ? "video" : "image"}</td>
                <td>{timing.avgSec != null ? fmtDur(timing.avgSec) : "—"}</td>
              </tr>
              <tr>
                <td>estimated left</td>
                <td>{timing.etaSec != null ? fmtEta(timing.etaSec).replace(" left", "") : "—"}</td>
              </tr>
            </tbody>
          </table>
        </Group>
        <Group title="Cost">
          {wan && wc ? (
            // BYOK: the videos are billed by Atlas to the user's own key; the app's
            // spend is only Gemini's analysis — never credits
            <table className="rs-kv rs-bwcost">
              <tbody>
                <tr>
                  <td>videos · {counts.done} done</td>
                  <td>≈ {fmtUsdFlat(wc.atlasUsd)} on your Atlas key</td>
                </tr>
                <tr>
                  <td>Gemini analysis</td>
                  <td>{fmtUsdFlat(wc.analysisUsd)} Gemini (app)</td>
                </tr>
                <tr>
                  <td>failed · {counts.failed}</td>
                  <td>$0</td>
                </tr>
                {cb && (
                  <tr>
                    <td>never submitted · {cb.neverSubmitted}</td>
                    <td>$0</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : BILLING_MODE === "usd" ? (
            // $-transparency mode: real GPU list price, estimated per image
            <table className="rs-kv">
              <tbody>
                <tr>
                  <td>completed · {counts.done}</td>
                  <td>≈ {fmtUsd(counts.done * unitUsd)}</td>
                </tr>
                <tr>
                  <td>failed · {counts.failed}</td>
                  <td>$0</td>
                </tr>
                {cb ? (
                  <tr>
                    <td>never submitted · {cb.neverSubmitted}</td>
                    <td>$0</td>
                  </tr>
                ) : (
                  <tr>
                    <td>projected total</td>
                    <td>
                      ≈ {fmtUsd(Math.max(0, counts.total - counts.failed) * unitUsd)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : cb ? (
            // cancelled reconciliation (Addendum 05): derived, never typed
            <table className="rs-kv">
              <tbody>
                <tr>
                  <td>submitted · {submitted}</td>
                  <td>{(costInfo.spent + costInfo.refunded).toLocaleString()} cr</td>
                </tr>
                <tr>
                  <td>refunded · {counts.failed} failed</td>
                  <td>−{costInfo.refunded.toLocaleString()} cr</td>
                </tr>
                <tr>
                  <td>never charged · {cb.neverSubmitted}</td>
                  <td>0 cr</td>
                </tr>
                <tr>
                  <td>final</td>
                  <td>{costInfo.spent.toLocaleString()} cr</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table className="rs-kv">
              <tbody>
                <tr>
                  <td>spent so far</td>
                  <td>{costInfo.spent.toLocaleString()} cr</td>
                </tr>
                <tr>
                  <td>refunded</td>
                  <td>{costInfo.refunded.toLocaleString()} cr</td>
                </tr>
                <tr>
                  <td>projected total</td>
                  <td>{costInfo.projected.toLocaleString()} cr</td>
                </tr>
                <tr>
                  <td>balance after</td>
                  <td>
                    {costInfo.balanceAfter != null
                      ? `${costInfo.balanceAfter.toLocaleString()} cr`
                      : "—"}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
          <p className="rs-hint">
            {wan
              ? "Atlas bills each video sent (at its resolution and length) to your own key; the app adds nothing on top. Only Gemini's analysis of the clips is app spend."
              : BILLING_MODE === "usd"
              ? "RunPod list price for generation time only — failed and never-submitted images cost nothing."
              : cb
                ? "Never-submitted images were never charged; failed ones refunded automatically."
                : "Failed images refund automatically — the projection already nets them out."}
          </p>
        </Group>
        <Group title="Inputs" tag="snapshot">
          {wan ? (
            <table className="rs-kv">
              <tbody>
                <tr>
                  <td>character</td>
                  <td title={wan.characterName}>{wan.characterName || "—"}</td>
                </tr>
                <tr>
                  <td>outfit</td>
                  <td title={wan.outfitName ?? undefined}>{wan.outfitName ?? "none · the clip's clothes"}</td>
                </tr>
                <tr>
                  <td>background</td>
                  <td title={wan.backgroundName ?? undefined}>{wan.backgroundName ?? "the clip's"}</td>
                </tr>
                <tr>
                  <td>notes</td>
                  <td title={wan.notes || undefined}>{wan.notes ? short(wan.notes, 40) : "—"}</td>
                </tr>
                <tr>
                  <td>extra</td>
                  <td title={wan.extra || undefined}>{wan.extra ? short(wan.extra, 40) : "—"}</td>
                </tr>
                <tr>
                  <td>settings</td>
                  <td>
                    {wan.resolution} · {wan.duration === "auto" ? "auto" : `${wan.duration} s`} · {wan.ratio}
                  </td>
                </tr>
                <tr>
                  <td>analysis</td>
                  <td>{wan.analyze ? "on · Gemini" : "off"}</td>
                </tr>
                <tr>
                  <td>describe</td>
                  <td>{wan.describe ? "on" : "off"}</td>
                </tr>
                <tr>
                  <td>clips</td>
                  <td>{counts.total}</td>
                </tr>
              </tbody>
            </table>
          ) : isVideo ? (
            <table className="rs-kv">
              <tbody>
                <tr>
                  <td>model</td>
                  <td>sky · video (retired generator)</td>
                </tr>
                <tr>
                  <td>output</td>
                  <td>per-pair — see rows</td>
                </tr>
                <tr>
                  <td>videos</td>
                  <td>{counts.total}</td>
                </tr>
              </tbody>
            </table>
          ) : (
          <table className="rs-kv">
            <tbody>
              <tr>
                <td>template</td>
                <td>{p.templateName ?? "—"}</td>
              </tr>
              <tr>
                <td>size</td>
                <td>
                  {p.aspect === "source"
                    ? `source ~${p.mp ?? 2.2} MP`
                    : p.width && p.height
                      ? `${p.width} × ${p.height}`
                      : "1288 × 1712"}
                </td>
              </tr>
              <tr>
                <td>model</td>
                <td>raw · i2i</td>
              </tr>
              <tr>
                <td>sampler</td>
                <td>
                  {p.sampler ?? "er_sde"} · {p.scheduler ?? "linear_quadratic"}
                </td>
              </tr>
              <tr>
                <td>steps / cfg</td>
                <td>
                  {p.steps ?? 10} · {p.cfg ?? 1}
                </td>
              </tr>
              <tr>
                <td>denoise</td>
                <td>{p.denoise ?? "—"}</td>
              </tr>
              <tr>
                <td>repeats</td>
                <td>{p.repeats ?? 1} · fresh seed</td>
              </tr>
            </tbody>
          </table>
          )}
          <p className="rs-hint">
            {wan
              ? "Frozen at submit — editing the character later won't change this batch."
              : "Frozen at submit — editing the template later won't change this batch."}
          </p>
        </Group>
      </div>
      <div className="rs-foot">
        <Button variant="ghost" block onClick={reuseInBulk}>
          Reuse these inputs in Bulk
        </Button>
      </div>
    </aside>
  );
}
