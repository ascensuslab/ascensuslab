"use client";

// Costs › Keys (2026-09-26, docs/ATLAS_KEYS.md — Daniel: "I can add multiple atlas keys in one
// account and inside Costs toggle which one is currently active; custom names; keys will change
// regularly"). The Summary's right column, under Rates, on the same .st-cbox/.rt vocabulary: one
// row per live key — the active toggle (exactly one on; a click on another switches) · the name
// (✎ → an inline input, Enter saves, Escape cancels) · ····last4 · ✕ delete (a confirm: the
// videos made with it keep its name and say "(deleted)"). "+ Add key" opens the shell's key
// dialog on its add form. Every write answers with the whole key state, which replaces the
// shell's copy (useKeyMeta) — the popover, the Studio / Bulk gating and History follow at once.

import { useState } from "react";
import { openAddAtlasKeyDialog, useKeyMeta } from "@/components/rail/AccountPopover";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { readKeyState, type KeyInfo } from "@/lib/atlasKeys";

const NAME_MAX = 40; // = atlasKeyStore's ATLAS_KEY_NAME_MAX

export default function KeysBox() {
  const { meta, setMeta } = useKeyMeta();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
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
      <span className="st-ch">Keys</span>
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
                  style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: k.active ? "var(--text)" : undefined }}
                >
                  {k.name}
                </span>
              )}
              <b className="num" data-key-last4>····{k.last4}</b>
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
