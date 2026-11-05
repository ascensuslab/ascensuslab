"use client";

// Costs › Keys (2026-09-26, docs/ATLAS_KEYS.md — Daniel: "I can add multiple atlas keys in one account and inside Costs
// toggle which one is currently active; custom names; keys will change regularly"; PK1, 2026-10-30 — docs/
// PROVIDER_KEYS.md: "any user can add their own keys" — three sections, Atlas Cloud · OpenRouter · RunPod, the same rows
// in each). The Summary's right column, under Rates, on the same .st-cbox/.rt vocabulary: one row per live key — the
// active toggle (exactly one on per provider; a click on another switches) · the name (✎ → an inline input, Enter saves,
// Escape cancels) · ····last4 · what is left (Atlas: the key's balance; OpenRouter: "$x left" under a cap, "$y used"
// without one; RunPod: the endpoint id it runs on) · ✕ delete (a confirm: what it made keeps its name and says
// "(deleted)"). "+ Add key" opens the shell's key dialog for that provider on its add form. Every write answers every
// provider's state, which replaces the shell's copy (useKeyMeta) — the popover, the Studio gating and History follow.
// The figures are read once on mount, again on the section's ↻ and when a key appears that has no figure yet
// (useKeyBalances — the popover shares the Atlas read). "—" while it loads, "balance unavailable" (title = why) when the
// provider or the server could not say.
// ST1 (2026-11-05 — Daniel: "i should not be able as a member add keys to team"; "settings is where everything else thats not
// costs"): the box lives on Settings (`/settings#keys`, SettingsPage.tsx), no longer on Costs. A MEMBER seat
// (useTeam().role === "member") reads the keys — name, ····last4, which one is active (the switch drawn off-limits), the
// balance and its ↻ — but gets NO "+ Add key", NO switch, NO ✎ rename, NO ✕ delete: one line TEAM_COPY.keysOwnerOnly
// ("Only the owner manages the account's keys.") under the title in their place, and no per-provider notes (they are the
// owner's how-to). The server refuses a member's writes anyway (403 in the same words — /api/account/keys, the MCP's key tools).

import { useEffect, useRef, useState } from "react";
import { openProviderKeyDialog, useKeyMeta } from "@/components/shell/KeyMeta";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { readProviderKeyStates, type KeyInfo, type KeyState } from "@/lib/providerKeys";
import { PROVIDER_LIST, PROVIDERS, type ProviderId } from "@/lib/providers";
import { TEAM_COPY } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import {
  balanceText, balanceTitle, loadKeyBalances, usageText, usageTitle, useKeyBalances, type BalancesSnap,
} from "@/lib/useKeyBalances";

const NAME_MAX = 40; // = providerKeyStore's PROVIDER_KEY_NAME_MAX

/** The words per provider: the empty line, what the active key is used for, what stops without one. */
const WORDS: Record<ProviderId, { empty: string; uses: string; made: string; stops: string; note: string }> = {
  atlas: {
    empty: "No API key yet — add yours to make Wan videos.",
    uses: "new videos",
    made: "Videos already made with it",
    stops: " Wan videos stop until a key is added again.",
    note: "New Wan videos use the active key. Changing keys? Add the new one, switch to it, then delete the old — its videos keep its name.",
  },
  openrouter: {
    empty: "No OpenRouter key yet — the LLM steps (prompt writing, reading pictures and clips) need one.",
    uses: "new LLM calls",
    made: "Runs already made with it",
    stops: " LLM steps stop until a key is added again.",
    note: "New LLM calls use the active key.",
  },
  runpod: {
    empty: "No RunPod key yet — the face swap needs one, with its endpoint id.",
    uses: "new swaps",
    made: "Swaps already made with it",
    stops: " Swaps stop until a key is added again.",
    note: "New swaps use the active key and its endpoint.",
  },
};

export default function KeysBox() {
  const { states } = useKeyMeta();
  // ST1: a member seat reads the keys; the owner seats (and a personal account's owner) manage them
  const readOnly = useTeam().role === "member";
  if (!states) return null; // outside the app shell
  return (
    <div className="st-cbox st-rates" data-costs-keys data-keys-read-only={readOnly ? "true" : undefined}>
      <span className="st-ch">Keys</span>
      {readOnly && (
        <span className="note" data-keys-owner-only>
          {TEAM_COPY.keysOwnerOnly}
        </span>
      )}
      {PROVIDER_LIST.map((p) => (
        <KeySection key={p.id} provider={p.id} meta={states[p.id]} readOnly={readOnly} />
      ))}
    </div>
  );
}

function KeySection({ provider, meta, readOnly = false }: { provider: ProviderId; meta: KeyState; readOnly?: boolean }) {
  const { setStates } = useKeyMeta();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const bal = useKeyBalances(provider);
  const reads = provider !== "runpod"; // RunPod has no balance read
  const ids = meta.keys.map((k) => k.id).join(",");
  const askedFor = useRef<string | null>(null);
  const w = WORDS[provider];

  // the figures: once on mount (the ↻ re-reads) …
  useEffect(() => {
    if (reads) void loadKeyBalances(provider);
  }, [provider, reads]);
  // … and again when the key list gained a key the last read did not cover (an add) — once per
  // key list, so a key the server does not return cannot loop the read
  useEffect(() => {
    if (!reads || !ids || bal.loading || bal.at === 0 || bal.error || askedFor.current === ids) return;
    if (ids.split(",").some((id) => !(id in bal.byId))) {
      askedFor.current = ids;
      void loadKeyBalances(provider);
    }
  }, [ids, bal, provider, reads]);

  async function send(method: "PATCH" | "DELETE", body: Record<string, unknown>, what: string): Promise<boolean> {
    setBusy(String(body.id));
    try {
      const res = await fetch("/api/account/keys", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, ...body }),
      });
      const answer: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = (answer as { error?: unknown }).error;
        toast({ title: `Could not ${what}`, detail: String(e ?? `HTTP ${res.status}`) });
        return false;
      }
      const next = readProviderKeyStates(answer);
      if (next) setStates(next);
      return true;
    } catch (e) {
      toast({ title: `Could not ${what}`, detail: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const activate = (k: KeyInfo) => {
    if (!k.active) void send("PATCH", { id: k.id, active: true }, "switch keys");
  };

  const startRename = (k: KeyInfo) => {
    setEditing(k.id);
    setDraft(k.name);
  };
  const saveRename = async (k: KeyInfo) => {
    const name = draft.replace(/\s+/g, " ").trim();
    if (!name || name === k.name) {
      setEditing(null);
      return;
    }
    if (await send("PATCH", { id: k.id, name }, "rename the key")) setEditing(null);
  };

  const remove = async (k: KeyInfo) => {
    const others = meta.keys.filter((x) => x.id !== k.id);
    const newest = [...others].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    const after = !k.active ? "" : newest ? ` ${w.uses[0].toUpperCase()}${w.uses.slice(1)} switch to "${newest.name} ····${newest.last4}".` : w.stops;
    const ok = await confirm({
      title: `Delete "${k.name}"?`,
      body: `${w.made} keep saying '${k.name} ····${k.last4} (deleted)'.${after}`,
      confirmLabel: "Delete key",
      danger: true,
    });
    if (ok) await send("DELETE", { id: k.id }, "delete the key");
  };

  return (
    <div data-key-section={provider} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ flex: 1, fontWeight: 600, color: "var(--text-2)", marginTop: 6 }} data-key-provider>{PROVIDERS[provider].name}</span>
        {reads && meta.keys.length > 0 && (
          <button
            type="button"
            className="st-link"
            data-key-balance-refresh
            aria-label={`Refresh the ${PROVIDERS[provider].name} figures`}
            title={bal.loading ? "reading…" : "read again"}
            aria-busy={bal.loading}
            disabled={bal.loading}
            style={{ textDecoration: "none", opacity: bal.loading ? 0.5 : undefined }}
            onClick={() => void loadKeyBalances(provider)}
          >
            ↻
          </button>
        )}
      </div>
      {meta.keys.length === 0 ? (
        // ST1: a member is not told to add one — the empty line's first half ("No OpenRouter key yet.")
        <span className="st-cempty">{readOnly ? `${w.empty.split(" — ")[0]}.` : w.empty}</span>
      ) : (
        <div role="radiogroup" aria-label={`Active ${PROVIDERS[provider].name} key`} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {meta.keys.map((k) => (
            <div
              key={k.id}
              className="rt"
              data-key-row={k.id}
              data-key-active={k.active ? "true" : "false"}
              style={{ alignItems: "center", minWidth: 0 }}
            >
              {readOnly ? (
                // ST1: a member sees which key is active — the switch drawn, off-limits (no data-key-activate, no click)
                <button
                  type="button"
                  role="radio"
                  aria-checked={k.active}
                  aria-label={k.active ? `${k.name} is the active key` : `${k.name} is not the active key`}
                  title={k.active ? `the active key — ${w.uses} use it` : TEAM_COPY.keysOwnerOnly}
                  className={`st-toggle sm${k.active ? " on" : ""}`}
                  disabled
                  data-key-active-mark
                />
              ) : (
                <button
                  type="button"
                  role="radio"
                  aria-checked={k.active}
                  aria-label={`Use ${k.name} for ${w.uses}`}
                  title={k.active ? `the active key — ${w.uses} use it` : "make this the active key"}
                  className={`st-toggle sm${k.active ? " on" : ""}`}
                  disabled={busy !== null}
                  data-key-activate
                  onClick={() => activate(k)}
                />
              )}
              {editing === k.id ? (
                <input
                  className="rs-input"
                  data-key-name-input
                  autoFocus
                  value={draft}
                  maxLength={NAME_MAX}
                  spellCheck={false}
                  aria-label="Key name"
                  style={{ flex: 1, padding: "3px 8px" }}
                  disabled={busy === k.id}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveRename(k);
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setEditing(null);
                    }
                  }}
                />
              ) : (
                <span
                  data-key-name
                  title={k.active ? `${k.name} — active` : k.name}
                  style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: k.active ? "var(--text)" : undefined }}
                >
                  {k.name}
                </span>
              )}
              <b className="num" data-key-last4>····{k.last4}</b>
              {provider === "atlas" && <AtlasBalanceCell id={k.id} bal={bal as unknown as BalancesSnap} />}
              {provider === "openrouter" && <UsageCell id={k.id} bal={bal as unknown as BalancesSnap<UsageRow>} />}
              {provider === "runpod" && <EndpointCell k={k} />}
              {!readOnly && editing !== k.id && (
                <button
                  type="button"
                  className="st-link"
                  data-key-rename
                  aria-label={`Rename ${k.name}`}
                  title="rename"
                  disabled={busy !== null}
                  onClick={() => startRename(k)}
                >
                  ✎
                </button>
              )}
              {!readOnly && (
                <button
                  type="button"
                  className="st-link"
                  data-key-delete
                  aria-label={`Delete ${k.name}`}
                  title="delete this key"
                  disabled={busy !== null}
                  onClick={() => void remove(k)}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {!readOnly && (
        <>
          <div style={{ display: "flex" }}>
            <button type="button" className="st-link" data-key-add onClick={() => openProviderKeyDialog(provider, { add: true, activate: false })}>
              + Add key
            </button>
          </div>
          <span className="note">{w.note}</span>
        </>
      )}
    </div>
  );
}

type UsageRow = Parameters<typeof usageText>[0] | { id: string; ok: false; error: string };
const DIM = { color: "var(--text-3)", fontFamily: "inherit", flex: "none", whiteSpace: "nowrap" } as const;

/** A dim "—" before the first answer, a dim "balance unavailable" (title = why) when it failed. A <b>, not a <span>:
 *  the .rt vocabulary gives every span flex: 1. `data-key-balance` = ok | loading | unavailable. */
function NoFigure({ bal, failed }: { bal: { loading: boolean; at: number; error: string | null }; failed: { error: string } | null }) {
  if (!failed && (bal.loading || bal.at === 0)) {
    return (
      <b data-key-balance="loading" title="reading…" style={{ ...DIM, textAlign: "right", minWidth: 48 }}>
        —
      </b>
    );
  }
  return (
    <b data-key-balance="unavailable" title={failed?.error ?? bal.error ?? "no answer for this key"} style={DIM}>
      balance unavailable
    </b>
  );
}

/** An Atlas row's balance, right-aligned: the figure (title = the breakdown). */
function AtlasBalanceCell({ id, bal }: { id: string; bal: BalancesSnap }) {
  const b = bal.byId[id];
  if (b?.ok) {
    return (
      <b className="num" data-key-balance="ok" title={balanceTitle(b, bal.at)} style={{ flex: "none", textAlign: "right", minWidth: 48 }}>
        {balanceText(b)}
      </b>
    );
  }
  return <NoFigure bal={bal} failed={b && !b.ok ? b : null} />;
}

/** An OpenRouter row's figure: "$16.16 left" under a cap, "$3.84 used" without one (title = spent · the cap). */
function UsageCell({ id, bal }: { id: string; bal: BalancesSnap<UsageRow> }) {
  const b = bal.byId[id];
  if (b?.ok) {
    return (
      <b className="num" data-key-balance="ok" title={usageTitle(b, bal.at)} style={{ flex: "none", textAlign: "right", minWidth: 48 }}>
        {usageText(b)}
      </b>
    );
  }
  return <NoFigure bal={bal} failed={b && !b.ok ? b : null} />;
}

/** A RunPod row's endpoint id (the first worker's — runpod.json has one today), dim; "no endpoint" when it has none. */
function EndpointCell({ k }: { k: KeyInfo }) {
  const eps = Object.entries(k.extra?.endpoints ?? {});
  return (
    <b className="num" data-key-endpoint={eps[0]?.[1] ?? ""} title={eps.map(([w, e]) => `${w}: ${e}`).join(" · ") || "no endpoint id"} style={{ ...DIM, textAlign: "right" }}>
      {eps.length ? eps[0][1] : "no endpoint"}
    </b>
  );
}
