"use client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

// Lean result preview for a live/settled batch. Stage + filmstrip only — no
// meta rail; the stage is #08080a in both themes (the design system's one
// deliberate non-token surface). Navigation walks EVERY RESULT (one entry per
// item/slot, idx order) — a ×3 source is three frames, r1 → r2 → r3 — so
// nothing is ever hidden behind the group. Non-done entries show the dimmed
// source + status word, and a finishing render pops in live via props.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { pinResult } from "@/components/bulk/pinResult";
import {
  groupActivityLabel,
  shortId,
  type SlotView,
  type SourceGroup,
} from "@/components/bulk/bulkDerive";

async function downloadUrl(raw: string) {
  try {
    // cache-busting query forces an edge MISS so the copy has CORS headers
    const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}`;
    const res = await fetch(url, { cache: "reload", mode: "cors" });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = raw.split("/").pop()?.split("?")[0] || "result";
    a.click();
    URL.revokeObjectURL(a.href);
  } catch {
    window.open(raw, "_blank"); // fallback: at least show it
  }
}

type Entry = {
  slot: SlotView;
  group: SourceGroup;
  /** rN of M within the source */
  repeatIdx: number;
  repeatOf: number;
};

function flatten(groups: SourceGroup[]): Entry[] {
  const out: Entry[] = [];
  for (const g of groups) {
    g.slots.forEach((slot, i) => {
      out.push({ slot, group: g, repeatIdx: i + 1, repeatOf: g.slots.length });
    });
  }
  return out;
}

type Props = {
  groups: SourceGroup[];
  /** item id of the open slot; null = closed */
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** local objectURL previews (bulk grid) — falls back to the R2 url */
  previewByUrl?: Record<string, string>;
  /** "batch aria · rooftop set" context in the counter */
  batchLabel?: string;
};

export default function BulkLightbox(props: Props) {
  if (props.openId === null) return null;
  return <Open key={props.openId} {...props} />;
}

function Open({ groups, openId, onOpen, previewByUrl, batchLabel }: Props) {
  const router = useRouter();
  const entries = flatten(groups);
  const idx = entries.findIndex((e) => e.slot.item.id === openId);
  const cur = idx >= 0 ? entries[idx] : undefined;
  const curUrl = cur && cur.slot.state === "done" ? cur.slot.gen?.image_urls?.[0] : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const go = (n: number) => {
        const next = entries[Math.max(0, Math.min(entries.length - 1, idx + n))];
        if (next) onOpen(next.slot.item.id);
      };
      // 1–9: jump straight to repeat N of the current source (Addendum 06 —
      // with 6 repeats, cycling is four clicks)
      if (/^[1-9]$/.test(e.key) && cur) {
        const n = Number(e.key);
        const target = cur.group.slots[n - 1];
        if (target) onOpen(target.item.id);
        return;
      }
      switch (e.key) {
        case "Escape":
          e.preventDefault();
          onOpen(null);
          break;
        case "ArrowRight":
          e.preventDefault();
          go(1);
          break;
        case "ArrowLeft":
          e.preventDefault();
          go(-1);
          break;
        case "p":
        case "P":
          if (curUrl) pinResult(curUrl, cur?.slot.gen?.id);
          break;
        case "r":
        case "R":
          if (cur?.slot.gen) router.push(`/?reuse=${cur.slot.gen.id}`);
          break;
        case "d":
        case "D":
          if (curUrl) downloadUrl(curUrl);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!cur) return null;

  const url = curUrl;
  const srcImg = previewByUrl?.[cur.group.sourceUrl] ?? cur.group.sourceUrl;
  const statusWord =
    cur.slot.state === "failed"
      ? `failed${cur.group.error ? ` — ${cur.group.error}` : ""}`
      : (groupActivityLabel(cur.group) ?? cur.slot.state) + "…";

  return (
    <div className="rs-blb">
      <div className="rs-lb-top">
        <span>
          s-{String(cur.group.firstIdx + 1).padStart(3, "0")}
          {cur.repeatOf > 1 ? ` · r${cur.repeatIdx}/${cur.repeatOf}` : ""}
          {cur.slot.gen ? ` · ${shortId(cur.slot.gen.id)}` : ""}
        </span>
        <span className="rs-lb-kind">{cur.slot.state}</span>
        <span>
          {idx + 1} / {entries.length}
          {batchLabel ? ` · ${batchLabel}` : ""}
        </span>
        <div className="rs-glassacts">
          {url && (
            <span onClick={() => pinResult(url, cur.slot.gen?.id)} title="P">
              Pin
            </span>
          )}
          {cur.slot.gen && (
            <span
              title="load this generation's exact inputs into the studio · R"
              onClick={() => router.push(`/?reuse=${cur.slot.gen!.id}`)}
            >
              Reuse
            </span>
          )}
          {url && (
            <span onClick={() => downloadUrl(url)} title="D">
              Download
            </span>
          )}
          <span onClick={() => onOpen(null)}>Close · esc</span>
        </div>
      </div>
      <div className="rs-lb-stage">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" />
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="src-dim" src={thumbUrl(srcImg, 800)} onError={thumbFallback} alt="" />
            <span
              className="rs-mono"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                textAlign: "center",
                color: "rgba(255,255,255,.75)",
                fontSize: "var(--rs-t-chip)",
                textTransform: "uppercase",
                letterSpacing: ".1em",
              }}
            >
              {statusWord}
            </span>
          </>
        )}
        {idx > 0 && (
          <button
            type="button"
            className="rs-lb-nav prev"
            onClick={() => onOpen(entries[idx - 1].slot.item.id)}
          >
            ‹
          </button>
        )}
        {idx < entries.length - 1 && (
          <button
            type="button"
            className="rs-lb-nav next"
            onClick={() => onOpen(entries[idx + 1].slot.item.id)}
          >
            ›
          </button>
        )}
      </div>
      <div className="keys">
        ← → prev / next · 1–9 jump repeat · P pin · R reuse · D download · esc close
      </div>
      <div className="rs-lb-strip">
        {entries.map((e) => {
          const u = e.slot.state === "done" ? e.slot.gen?.image_urls?.[0] : undefined;
          const thumb = u ?? previewByUrl?.[e.group.sourceUrl] ?? e.group.sourceUrl;
          return (
            <button
              type="button"
              key={e.slot.item.id}
              className={`th ${e.slot.item.id === cur.slot.item.id ? "cur" : ""}`}
              onClick={() => onOpen(e.slot.item.id)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={thumbUrl(thumb, 200)}
                onError={thumbFallback}
                alt=""
                loading="lazy"
                style={u ? undefined : { opacity: 0.4 }}
              />
              {!u && (
                <span className="st">
                  {e.slot.state === "failed"
                    ? "failed"
                    : (groupActivityLabel(e.group) ?? e.slot.state)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
