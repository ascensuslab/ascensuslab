"use client";

// The batch's own summary rail: state count cards, timing with ETA, cost with
// refunds netted out, and the frozen input snapshot — stated in the UI because
// "will editing the template change this batch?" is a real user question. No.

import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Group } from "@/components/studio/Inspector";
import { sendBulkSeed } from "@/lib/bulk-handoff";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd } from "@/lib/pricing";
import { cancelledBreakdown, fmtClock, fmtDur, fmtEta } from "@/components/bulk/bulkDerive";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

export default function MonitorRail({ e }: { e: BatchEngine }) {
  const router = useRouter();
  const { batch, counts, timing, costInfo } = e;
  const p = batch?.params ?? {};
  const isVideo = p.kind === "video";
  const unitUsd = isVideo ? estVideoUsd() : estImageUsd();
  const cancelled = batch?.status === "cancelled";
  const cb = cancelled ? cancelledBreakdown(e.items, e.gens) : null;
  const submitted = Object.keys(e.gens).length;

  function reuseInBulk() {
    // Video batches rebuild PAIR seeds — every per-pair setting rides along,
    // and the batch's WAN LoRA restores through videoParams.
    if (isVideo) {
      const pairs = e.items
        .filter((it) => it.pair_url)
        .map((it) => ({
          videoUrl: it.source_url,
          imageUrl: it.pair_url as string,
          width: it.width ?? 704,
          height: it.height ?? 1280,
          fps: it.fps ?? 30,
          ...(it.max_seconds != null ? { maxSeconds: it.max_seconds } : {}),
          ...(it.prompt ? { prompt: it.prompt } : {}),
        }));
      sendBulkSeed({
        sources: [],
        pairs,
        ...(p.wanLoraUrl || p.poseStrength != null || p.poseEnd != null
          ? {
              videoParams: {
                ...(p.wanLoraUrl
                  ? { wanLoraUrl: p.wanLoraUrl, wanLoraStrength: p.wanLoraStrength }
                  : {}),
                ...(p.poseStrength != null ? { poseStrength: p.poseStrength } : {}),
                ...(p.poseEnd != null ? { poseEnd: p.poseEnd } : {}),
              },
            }
          : {}),
      });
      router.push("/bulk");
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
          {BILLING_MODE === "usd" ? (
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
            {BILLING_MODE === "usd"
              ? "RunPod list price for generation time only — failed and never-submitted images cost nothing."
              : cb
                ? "Never-submitted images were never charged; failed ones refunded automatically."
                : "Failed images refund automatically — the projection already nets them out."}
          </p>
        </Group>
        <Group title="Inputs" tag="snapshot">
          {isVideo ? (
            <table className="rs-kv">
              <tbody>
                <tr>
                  <td>model</td>
                  <td>sky · video</td>
                </tr>
                <tr>
                  <td>output</td>
                  <td>per-pair — see rows</td>
                </tr>
                <tr>
                  <td>WAN LoRA</td>
                  <td>{p.wanLoraUrl ? `on ×${p.wanLoraStrength ?? 1}` : "—"}</td>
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
          <p className="rs-hint">Frozen at submit — editing the template later won&apos;t change this batch.</p>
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
