"use client";

// Bulk/Monitor's lightbox — THE MediaLightbox shell fed per RESULT (flat slot
// entries: clicking repeat #2 opens repeat #2). Drop 12 §7: the lean look
// survives as the COLLAPSED rail (default here); `i` opens batch + slot facts.
// 1–9 jumps to repeat N of the current source (page-specific key).
// Reuse only on a video batch (a Wan clip's row, or an old SKY pair's — the Studio loads it into
// Wan 3.0): an old image batch's results have no Reuse since the image pipeline was removed
// (2026-09-26), and R does nothing on them.

import { useRouter } from "next/navigation";
import MediaLightbox, { type LightboxItem } from "@/components/ui/MediaLightbox";
import Button from "@/components/ui/Button";
import { KV } from "@/components/ui/unified";
import { groupActivityLabel, type SlotView, type SourceGroup } from "@/components/bulk/bulkDerive";
import { thumbUrl } from "@/lib/thumb";

type Entry = {
  slot: SlotView;
  group: SourceGroup;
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
  openId: string | null;
  onOpen: (id: string | null) => void;
  batchLabel?: string;
  /** a video batch (Wan clips, old SKY pairs) — results (and source thumbs) are videos, and
   *  only these can be reused */
  video?: boolean;
};

export default function BulkLightbox({ groups, openId, onOpen, batchLabel, video }: Props) {
  const router = useRouter();
  const entries = flatten(groups);
  const byId = new Map(entries.map((e) => [e.slot.item.id, e]));

  const items: LightboxItem[] = entries.map((e) => {
    const url = e.slot.state === "done" ? e.slot.gen?.image_urls?.[0] : undefined;
    const srcImg = e.group.sourceUrl;
    return {
      id: e.slot.item.id,
      url,
      video: !!video,
      thumb: url ?? (video ? srcImg : thumbUrl(srcImg, 200)),
      statusWord:
        e.slot.state === "failed"
          ? `failed${e.group.error ? ` — ${e.group.error}` : ""}`
          : `${groupActivityLabel(e.group) ?? e.slot.state}…`,
    };
  });

  return (
    <MediaLightbox
      items={items}
      openId={openId}
      onOpen={onOpen}
      railDefaultOpen={false}
      topLeft={(it) => {
        const e = byId.get(it.id);
        if (!e) return it.id.slice(0, 4);
        const id = `${video ? "c" : "s"}-${String(e.group.firstIdx + 1).padStart(3, "0")}`;
        return video ? id : `${id} · r${e.repeatIdx}/${e.repeatOf}`;
      }}
      topContext={batchLabel}
      renderRail={(it) => {
        const e = byId.get(it.id);
        if (!e) return null;
        return (
          <>
            <KV k="source" v={`#${e.group.firstIdx + 1}`} />
            <KV k="repeat" v={`${e.repeatIdx} of ${e.repeatOf}`} />
            <KV k="state" v={e.slot.state} />
            {e.slot.gen?.id && <KV k="generation" v={e.slot.gen.id.slice(0, 8)} />}
            {e.group.error && <p className="rs-lb-prompt">{e.group.error}</p>}
            {e.slot.gen?.prompt && <p className="rs-lb-prompt">{e.slot.gen.prompt}</p>}
            {/* a Wan clip's composed prompt (bulk_items.prompt, after Gemini) — the row's own
                prompt column only holds its "[video] wan3 …" label */}
            {video && e.slot.item.prompt && e.slot.item.prompt !== e.slot.gen?.prompt && (
              <p className="rs-lb-prompt rs-bwlbp">{e.slot.item.prompt}</p>
            )}
          </>
        );
      }}
      railFoot={(it) => {
        const e = byId.get(it.id);
        if (!video) return null; // an image batch: no Reuse
        return (
          <Button
            block
            variant="ghost"
            hint="R"
            disabled={!e?.slot.gen}
            onClick={() => e?.slot.gen && router.push(`/?reuse=${e.slot.gen.id}`)}
          >
            Reuse exact inputs
          </Button>
        );
      }}
      onReuse={(it) => {
        const e = byId.get(it.id);
        if (video && e?.slot.gen) router.push(`/?reuse=${e.slot.gen.id}`);
      }}
      extraKeys={(e, it) => {
        if (/^[1-9]$/.test(e.key)) {
          const cur = byId.get(it.id);
          const target = cur?.group.slots[Number(e.key) - 1];
          if (target) {
            onOpen(target.item.id);
            return true;
          }
        }
        return false;
      }}
      keysLine={`← → prev/next · 1–9 jump repeat · esc close · i info${video ? " · R reuse" : ""} · D download`}
    />
  );
}
