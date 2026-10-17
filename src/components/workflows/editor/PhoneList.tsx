"use client";

// The Workflows list on the phone (slice U3 phone, 2026-10-12 — design/handoff-phone-2026-10-12/CHANGES.md §5
// "Workflows list (`P-Workflows.dc.html`)"): /workflows below 700 px. The shell draws the root strip (logo · the
// Workflows | Models switch — PhoneStrip's default for this tab · running · search · account) and the tab bar; this is
// the content between them (it scrolls inside the panel): the search row (a real filter on name + chain; a workflow
// stays when one of its presets matches, then only the matching presets show) + New (→ a blank workflow in the editor,
// /workflows/new — R2, 2026-10-17: it opened the Agent tab, which went; Claude drafts workflows over MCP), "Yours" with
// each workflow's presets nested, "System" with the lock, the footnote. Rows 64 px (a preset 48), no open look (nothing
// is open in a list); a row opens the editor, a preset row the editor with that preset.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getLibrary, type LibraryAnswer, type LibraryCard } from "@/lib/workflows/client";
import { readModelList, loadLlmCatalog } from "./useEditorState";
import type { CatalogEntry } from "@/lib/models/types";
import type { Names } from "@/components/workflows/libraryView";
import { LockIcon, presetsOf, useRowEstimates } from "./Sidebar";
import { WF_WORDS, chainLine, listMatch, outputNoun, perOutput, presetRowAria } from "./screenView";

type LlmMod = Awaited<ReturnType<typeof loadLlmCatalog>>;

export function PhoneListView({ lib, names, estimates, q, onQ }: { lib: LibraryAnswer | null; names: Names; estimates: Record<string, Parameters<typeof perOutput>[0]>; q: string; onQ: (q: string) => void }) {
  const section = (cards: readonly LibraryCard[]) =>
    cards.flatMap((c) => {
      const chain = chainLine(c.steps, names);
      const m = listMatch(q, { name: c.name, chain }, presetsOf(c, lib?.presets ?? []));
      if (!m.show) return [];
      const per = perOutput(estimates[c.ref], c.steps, outputNoun(c as never, names));
      const href = `/workflows/${encodeURIComponent(c.ref)}`;
      return [
        <Link key={c.ref} href={href} className="hw-plrow">
          <span className="nm">{c.name}</span>
          <span className="meta">
            <span className="ch">{chain}</span>
            {per && <span className="pr">{per}</span>}
          </span>
        </Link>,
        ...m.presets.map((p) => (
          <Link key={p.id} href={`${href}?preset=${encodeURIComponent(p.id)}`} className="hw-plpreset" aria-label={presetRowAria(p.name)}>
            <span className="in">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
                <path d="M5 7h8 M17 7h2 M5 17h2 M11 17h8 M15 5v4 M9 15v4" />
              </svg>
              <span className="nm">{p.name}</span>
            </span>
          </Link>
        )),
      ];
    });
  const yours = section(lib?.workflows ?? []);
  const system = section(lib?.builtins ?? []);
  return (
    <div className="hw-plist">
      <div className="hw-plsearch">
        <label className="field">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M15.5 15.5L20 20" />
          </svg>
          <input value={q} placeholder={WF_WORDS.searchWorkflows} aria-label={WF_WORDS.searchWorkflows} onChange={(e) => onQ(e.target.value)} />
        </label>
        <Link href="/workflows/new" className="new" aria-label={WF_WORDS.newPhone}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14 M5 12h14" />
          </svg>
        </Link>
      </div>
      {yours.length > 0 && <span className="hw-plsec">{WF_WORDS.yours}</span>}
      {yours}
      {system.length > 0 && (
        <span className="hw-plsec sys">
          {WF_WORDS.system}
          <LockIcon size={12} stroke={2.2} />
        </span>
      )}
      {system}
      <p className="hw-plfoot">{WF_WORDS.footWorkflows}</p>
    </div>
  );
}

export default function PhoneList() {
  const [lib, setLib] = useState<LibraryAnswer | null>(null);
  const [q, setQ] = useState("");
  const [catalog, setCatalog] = useState<readonly CatalogEntry[]>([]);
  const [llm, setLlm] = useState<LlmMod | null>(null);
  useEffect(() => {
    let on = true;
    void getLibrary({ nodes: true }).then((x) => on && setLib(x)).catch(() => {});
    void readModelList(true).then((x) => on && setCatalog(x.models)).catch(() => {});
    void loadLlmCatalog().then((m) => on && setLlm(m));
    return () => {
      on = false;
    };
  }, []);
  const cards = useMemo(() => [...(lib?.workflows ?? []), ...(lib?.builtins ?? [])], [lib]);
  const estimates = useRowEstimates(cards);
  const names: Names = useMemo(
    () => ({
      model: (id) => catalog.find((e) => e.id === id) ?? null,
      llm: (id) => {
        const m = llm?.getLlmModel(id ?? llm.DEFAULT_LLM);
        return m ? { name: m.name } : null;
      },
    }),
    [catalog, llm],
  );
  return <PhoneListView lib={lib} names={names} estimates={estimates} q={q} onQ={setQ} />;
}
