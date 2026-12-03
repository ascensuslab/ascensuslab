"use client";

// SS3 (2026-12-03 — the owner: "there should be a way to put [good outputs] into the saved … each model should have
// … a generations folder … and then we just put the outputs in there"): Save on a try (the output's header) and on the
// picked ones (Sessions' set bar). The outputs go, by their files, into their character's "<her folder>/Generations"
// in Saved (made when missing; docs/SAVED.md "Generations") — pointers only, nothing copied, nothing spent. The toast
// says where, with Open.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Glyph } from "@/components/saved/SavePicker";
import { saveOutputsToGenerations, type GenerationsSaveResult } from "@/components/saved/useSaved";
import { toast } from "@/components/ui/feedback";

/** the toast's words for an answer (pure) */
export function savedWords(r: GenerationsSaveResult): { kind: "ok" | "err"; title: string; detail?: string } {
  const into = r.folders.map((f) => f.path).join(" · ");
  const cant = r.missing ? `${r.missing} can’t be saved: only finished generations go to Saved.` : "";
  if (!r.saved && !r.already) return { kind: "err", title: "Nothing saved", detail: cant || "Only finished generations go to Saved." };
  const title = !r.saved ? `Already in ${into}` : `Saved to ${into}`;
  const counts = [r.saved > 1 ? `${r.saved} saved` : "", r.saved && r.already ? `${r.already} already there` : ""].filter(Boolean).join(" · ");
  const detail = [counts, cant].filter(Boolean).join(" ");
  return { kind: "ok", title, ...(detail ? { detail } : {}) };
}

/** save the files' outputs into their Generations folders; `busy` while it runs */
export function useSaveTries() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const save = async (urls: readonly string[]) => {
    if (busy || !urls.length) return;
    setBusy(true);
    try {
      const r = await saveOutputsToGenerations(urls);
      const w = savedWords(r);
      const one = r.folders.length === 1 ? r.folders[0] : null;
      toast({ ...w, ...(one && (r.saved || r.already) ? { action: { label: "Open", run: () => router.push(`/saved?folder=${encodeURIComponent(one.id)}`) } } : {}) });
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return { busy, save };
}

/** the output header's Save: this try's files into her Generations folder */
export function SaveButton({ urls }: { urls: readonly string[] }) {
  const s = useSaveTries();
  return (
    <button type="button" className="bp-hbtn" disabled={s.busy || !urls.length} onClick={() => void s.save(urls)} title="Save to her Generations folder in Saved">
      {Glyph.bookmark(12)} {s.busy ? "Saving…" : "Save"}
    </button>
  );
}
