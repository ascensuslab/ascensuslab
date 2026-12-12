"use client";

// OT1 (2026-12-08, Bartolic: "a button to write captions for the missing stuff"): All outfits' « Write tags (N) » on the
// Clean tab — the Clean outfits without search tags, sent to /api/wardrobe/tag in parts of TAG_BATCH_MAX (one cheap
// picture-reader call each, src/lib/outfitTags.ts), a toast counting them, the Library read again at the end (N follows).
// OT2 (2026-12-11, Bartolic: "make it button only and it should display the number of clothes without tags"): nothing
// tags on its own; the button names how many have no tags, and shows « All tagged » (off) at 0.

import { useState } from "react";
import { apiCall } from "@/lib/apiCall";
import { TAG_BATCH_MAX, TAG_USD, needsTags } from "@/lib/outfitTags";
import type { WardrobeItem } from "@/lib/wardrobe";
import { dismissToast, toast } from "@/components/ui/feedback";
import { tipAttrs } from "@/components/ui/HoverTips";

type Answer = { tagged: string[]; skipped: string[]; failed: { id: string; error: string }[]; usd: number };

export const TAG_COPY = {
  button: (n: number) => `Write tags (${n.toLocaleString("en-US")} untagged)`,
  allTagged: "All tagged",
  allTaggedTip: "Every Clean outfit has its search tags",
  tip: (n: number) =>
    `Write search tags (garments, colours, season, style) for the ${n} Clean ${n === 1 ? "outfit" : "outfits"} that have none. DeepSeek reads each picture, about $${Math.max(0.01, n * TAG_USD).toFixed(2)} in all`,
  working: (done: number, n: number) => `Writing tags… ${done} of ${n}`,
  done: (k: number) => `Tags written for ${k} ${k === 1 ? "outfit" : "outfits"}`,
  someFailed: (f: number) => `${f} could not be read. Press Write tags again to retry them`,
  failed: "Tags could not be written",
};

const KEY = "outfit-tags";

export function useOutfitTags(cleanItems: readonly WardrobeItem[], onDone: () => void) {
  const [running, setRunning] = useState(false);
  const missing = cleanItems.filter(needsTags);

  async function run() {
    if (running || !missing.length) return;
    setRunning(true);
    const ids = missing.map((it) => it.id);
    let tagged = 0;
    let failed = 0;
    try {
      for (let i = 0; i < ids.length; i += TAG_BATCH_MAX) {
        toast({ key: KEY, sticky: true, title: TAG_COPY.working(i, ids.length) });
        const a = await apiCall<Answer>("POST", "/api/wardrobe/tag", { ids: ids.slice(i, i + TAG_BATCH_MAX) }, "tags");
        tagged += a.tagged.length;
        failed += a.failed.length;
      }
      dismissToast(KEY);
      toast({ key: KEY, title: TAG_COPY.done(tagged), ...(failed ? { detail: TAG_COPY.someFailed(failed) } : {}) });
    } catch (e) {
      dismissToast(KEY);
      toast({ kind: "err", title: TAG_COPY.failed, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setRunning(false);
      onDone();
    }
  }

  const button = !missing.length ? (
    <button type="button" className="lib-btn" data-write-tags="" disabled {...tipAttrs({ name: TAG_COPY.allTagged, say: TAG_COPY.allTaggedTip })}>
      {TAG_COPY.allTagged}
    </button>
  ) : (
    <button
      type="button"
      className="lib-btn"
      data-write-tags=""
      disabled={running}
      {...tipAttrs({ name: TAG_COPY.button(missing.length), say: TAG_COPY.tip(missing.length) })}
      onClick={() => void run()}
    >
      {TAG_COPY.button(missing.length)}
    </button>
  );
  return { button, running, missing: missing.length };
}
