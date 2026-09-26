"use client";

// Costs › Keys (2026-09-26, docs/ATLAS_KEYS.md — Daniel: "I can add multiple atlas keys in one
// account and inside Costs toggle which one is currently active; custom names; keys will change
// regularly"). The Summary's right column, under Rates, on the same .st-cbox/.rt vocabulary: one
// row per live key — the active toggle (exactly one on; a click on another switches) · the name
// (✎ → an inline input, Enter saves, Escape cancels) · ····last4 · ✕ delete (a confirm: the
// videos made with it keep its name and say "(deleted)"). "+ Add key" opens the shell's key
// dialog on its add form. Every write answers with the whole key state, which replaces the
// shell's copy (useKeyMeta) — the popover, the Studio / Bulk gating and History follow at once.
// 2026-09-26 (Daniel: "just convenient"): each row also shows the key's remaining Atlas balance,
// right of ····last4 — read once on mount, again on the header's ↻ and when a key appears that
// has no figure yet (useAtlasBalances; the popover shares the same read). "—" while it loads,
// "balance unavailable" (title = why) when Atlas or the server could not say.

import { useEffect, useRef, useState } from "react";
import { openAddAtlasKeyDialog, useKeyMeta } from "@/components/rail/AccountPopover";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { readKeyState, type KeyInfo } from "@/lib/atlasKeys";
import { balanceText, balanceTitle, loadAtlasBalances, useAtlasBalances, type BalancesSnap } from "@/lib/useAtlasBalances";

const NAME_MAX = 40; // = atlasKeyStore's ATLAS_KEY_NAME_MAX

export default function KeysBox() {
  const { meta, setMeta } = useKeyMeta();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const bal = useAtlasBalances();
  const ids = meta?.keys.map((k) => k.id).join(",") ?? "";
  const askedFor = useRef<string | null>(null);

  // the balances: once on mount (the ↻ re-reads) …
  useEffect(() => {
    void loadAtlasBalances();
  }, []);
  // … and again when the key list gained a key the last read did not cover (an add) — once per
  // key list, so a key the server does not return cannot loop the read
  useEffect(() => {
    if (!ids || bal.loading || bal.at === 0 || bal.error || askedFor.current === ids) return;
    if (ids.split(",").some((id) => !(id in bal.byId))) {
      askedFor.current = ids;
      void loadAtlasBalances();
    }
  }, [ids, bal]);

  if (!meta) return null; // outside the app shell

  async function send(method: "PATCH" | "DELETE", body: Record<string, unknown>, what: string): Promise<boolean> {
    setBusy(String(body.id));
    try {
      const res = await fetch("/api/account/atlas-key", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const answer: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = (answer as { error?: unknown }).error;
        toast({ title: `Could not ${what}`, detail: String(e ?? `HTTP ${res.status}`) });
        return false;
      }
      const next = readKeyState(answer);
      if (next) setMeta(next);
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
    const after = !k.active
      ? ""
      : newest
        ? ` New videos switch to "${newest.name} ····${newest.last4}".`
        : " Wan videos stop until a key is added again.";
    const ok = await confirm({
      title: `Delete "${k.name}"?`,
      body: `Videos already made with it keep saying '${k.name} ····${k.last4} (deleted)'.${after}`,
      confirmLabel: "Delete key",
      danger: true,
    });
    if (ok) await send("DELETE", { id: k.id }, "delete the key");
  };

  return (
    <div className="st-cbox st-rates" data-costs-keys>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="st-ch" style={{ flex: 1 }}>Keys</span>
        {meta.keys.length > 0 && (
          <button
            type="button"
            className="st-link"
            data-key-balance-refresh
            aria-label="Refresh the balances"
            title={bal.loading ? "reading the balances from Atlas…" : "read the balances from Atlas again"}
            aria-busy={bal.loading}
            disabled={bal.loading}
            style={{ textDecoration: "none", opacity: bal.loading ? 0.5 : undefined }}
            onClick={() => void loadAtlasBalances()}
          >
            ↻
          </button>
        )}
      </div>
      {meta.keys.length === 0 ? (
        <span className="st-cempty">No Atlas key yet — add yours to make Wan videos.</span>
      ) : (
        <div role="radiogroup" aria-label="Active Atlas key" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {meta.keys.map((k) => (
            <div
              key={k.id}
              className="rt"
              data-key-row={k.id}
              data-key-active={k.active ? "true" : "false"}
              style={{ alignItems: "center", minWidth: 0 }}
            >
              <button
                type="button"
                role="radio"
                aria-checked={k.active}
                aria-label={`Use ${k.name} for new videos`}
                title={k.active ? "the active key — new videos use it" : "make this the active key"}
                className={`st-toggle sm${k.active ? " on" : ""}`}
                disabled={busy !== null}
                data-key-activate
                onClick={() => activate(k)}
              />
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
              <KeyBalanceCell id={k.id} bal={bal} />
              {editing !== k.id && (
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
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", marginTop: 4 }}>
        <button type="button" className="st-link" data-key-add onClick={openAddAtlasKeyDialog}>
          + Add key
        </button>
      </div>
      <span className="note">
        New Wan videos use the active key. Changing keys? Add the new one, switch to it, then delete the old — its videos
        keep its name.
      </span>
    </div>
  );
}

/** A row's balance, right-aligned: the figure (title = the breakdown), a dim "—" before the first
 *  answer, a dim "balance unavailable" (title = why) when it failed. A <b>, not a <span>: the
 *  .rt vocabulary gives every span flex: 1. `data-key-balance` = ok | loading | unavailable. */
function KeyBalanceCell({ id, bal }: { id: string; bal: BalancesSnap }) {
  const b = bal.byId[id];
  const dim = { color: "var(--text-3)", fontFamily: "inherit", flex: "none", whiteSpace: "nowrap" } as const;
  if (b?.ok) {
    return (
      <b className="num" data-key-balance="ok" title={balanceTitle(b, bal.at)} style={{ flex: "none", textAlign: "right", minWidth: 48 }}>
        {balanceText(b)}
      </b>
    );
  }
  if (!b && (bal.loading || bal.at === 0)) {
    return (
      <b data-key-balance="loading" title="reading the balance from Atlas…" style={{ ...dim, textAlign: "right", minWidth: 48 }}>
        —
      </b>
    );
  }
  const why = b && !b.ok ? b.error : bal.error ?? "no answer for this key";
  return (
    <b data-key-balance="unavailable" title={why} style={dim}>
      balance unavailable
    </b>
  );
}
