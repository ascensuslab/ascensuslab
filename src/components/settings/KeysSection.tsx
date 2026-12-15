"use client";

// Settings › API keys (#keys; docs/PROVIDER_KEYS.md, docs/SETTINGS.md). Per provider — Atlas Cloud · OpenRouter · RunPod —
// a group label with the count and a quiet "Add key", then a table, one row per live key:
//   Name (600; rename inline) · Key (mono ····last4) · Balance (Atlas: what it can still spend; OpenRouter: "$x left" under
//   a cap, "$y used" without; a failed check → the amber tag "Could not check" + its words) or, for RunPod, Endpoint (the
//   first worker's id, mono) · the active key's green tag "In use", or a quiet "Use this key" · icon buttons: check again
//   (Atlas / OpenRouter — RunPod has no balance read), rename, remove (confirmed; what it made keeps its name with
//   "(deleted)").
// "Add key" opens an inline row at the foot of that provider's table: Name (default "API key N"), the key (a password
// field — never shown again: only its last four come back), RunPod's endpoint id per worker, black "Save key", quiet Cancel.
// POST /api/account/keys (checked server-side, stored encrypted); the new key is made active only when the provider has
// none yet. Every write answers every provider's state, which replaces the shell's copy (useKeyMeta). Figures are read on
// mount, on "check again" and when a key appears with no figure yet (useKeyBalances).
// A MANAGER seat reads the same tables — no Add, no Use, no rename, no remove — and one line under the head, "Only owners
// change keys." The server refuses a manager's writes anyway (403).

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useKeyMeta } from "@/components/shell/KeyMeta";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { GroupLabel, SectionBody, SectionHead } from "@/components/settings/SectionHead";
import { readProviderKeyStates, type KeyInfo, type KeyState } from "@/lib/providerKeys";
import { PROVIDER_LIST, PROVIDERS, type ProviderId } from "@/lib/providers";
import { useTeam } from "@/lib/useTeam";
import { RUNPOD_WORKERS } from "@/lib/workflows/runpodWorkerList";
import { balanceText, balanceTitle, loadKeyBalances, usageText, usageTitle, useKeyBalances, type BalancesSnap } from "@/lib/useKeyBalances";

const NAME_MAX = 40; // = providerKeyStore's PROVIDER_KEY_NAME_MAX

const KEYS_COPY = {
  title: "API keys",
  ownerOnly: "Only owners change keys.",
  add: "Add key",
  name: "Name",
  key: "Key",
  balance: "Balance",
  endpoint: "Endpoint",
  inUse: "In use",
  use: "Use this key",
  couldNotCheck: "Could not check",
  noEndpoint: "no endpoint",
  save: "Save key",
  saving: "Checking…",
  cancel: "Cancel",
  paste: (provider: string) => `Paste the ${provider} key`,
  endpointOf: (worker: string) => `Endpoint id · ${worker}`,
} as const;

/** The words per provider: the empty line, what the active key is used for, what stops without one. */
const WORDS: Record<ProviderId, { empty: string; uses: string; made: string; stops: string }> = {
  atlas: { empty: "No key yet — Wan videos need one.", uses: "new videos", made: "Videos already made with it", stops: " Wan videos stop until a key is added again." },
  openrouter: { empty: "No key yet — the LLM steps need one.", uses: "new LLM calls", made: "Runs already made with it", stops: " LLM steps stop until a key is added again." },
  runpod: { empty: "No key yet — the face swap needs one.", uses: "new swaps", made: "Swaps already made with it", stops: " Swaps stop until a key is added again." },
};

/** "API key" for a provider's first key, "API key N" after (the key dialog's default too). */
const defaultName = (s: KeyState) => (s.keys.length === 0 ? "API key" : `API key ${s.keys.length + 1}`);

const svg = (d: ReactNode, size = 16) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const PLUS = svg(<path d="M12 5v14M5 12h14" />, 14);
const AGAIN = svg(
  <>
    <path d="M20 11a8 8 0 1 0-2.3 5.7" />
    <path d="M20 5v6h-6" />
  </>,
);
const PENCIL = svg(<path d="M4 20h4L19 9l-4-4L4 16v4z" />);
const TRASH = svg(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />);

export function KeysSection() {
  const { states } = useKeyMeta();
  // a manager seat reads the keys; the owner seats (and a personal account's owner) manage them
  const readOnly = useTeam().role === "manager";
  return (
    <section className="se-sec" aria-label={KEYS_COPY.title} data-settings-keys data-keys-read-only={readOnly ? "true" : undefined}>
      <SectionHead title={KEYS_COPY.title} />
      <SectionBody>
        {readOnly && (
          <p className="sx-note" data-keys-owner-only>
            {KEYS_COPY.ownerOnly}
          </p>
        )}
        {/* outside the app shell there are no keys to show */}
        {states && PROVIDER_LIST.map((p) => <ProviderKeys key={p.id} provider={p.id} meta={states[p.id]} readOnly={readOnly} />)}
      </SectionBody>
    </section>
  );
}

function ProviderKeys({ provider, meta, readOnly }: { provider: ProviderId; meta: KeyState; readOnly: boolean }) {
  const { setStates } = useKeyMeta();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const bal = useKeyBalances(provider);
  const reads = provider !== "runpod"; // RunPod has no balance read
  const ids = meta.keys.map((k) => k.id).join(",");
  const askedFor = useRef<string | null>(null);
  const w = WORDS[provider];
  const name = PROVIDERS[provider].name;

  // the figures: once on mount ("check again" re-reads) …
  useEffect(() => {
    if (reads) void loadKeyBalances(provider);
  }, [provider, reads]);
  // … and again when the key list gained a key the last read did not cover — once per key list, so a key the server does
  // not return cannot loop the read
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
    const next = draft.replace(/\s+/g, " ").trim();
    if (!next || next === k.name) {
      setEditing(null);
      return;
    }
    if (await send("PATCH", { id: k.id, name: next }, "rename the key")) setEditing(null);
  };
  const remove = async (k: KeyInfo) => {
    const others = meta.keys.filter((x) => x.id !== k.id);
    const newest = [...others].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    const after = !k.active ? "" : newest ? ` ${w.uses[0].toUpperCase()}${w.uses.slice(1)} switch to "${newest.name} ····${newest.last4}".` : w.stops;
    const ok = await confirm({
      title: `Remove "${k.name}"?`,
      body: `${w.made} keep saying '${k.name} ····${k.last4} (deleted)'.${after}`,
      confirmLabel: "Remove key",
      danger: true,
    });
    if (ok) await send("DELETE", { id: k.id }, "remove the key");
  };

  return (
    <section className="se-group" data-key-section={provider}>
      <GroupLabel title={name} count={meta.keys.length}>
        {!readOnly && (
          <button type="button" className="se-btn" disabled={adding} onClick={() => setAdding(true)} data-key-add>
            {PLUS}
            <span>{KEYS_COPY.add}</span>
          </button>
        )}
      </GroupLabel>
      <div className="sx-panel se-table" role="table" aria-label={`${name} keys`}>
        <div className="se-tr se-th" role="row">
          <span role="columnheader">{KEYS_COPY.name}</span>
          <span role="columnheader">{KEYS_COPY.key}</span>
          <span role="columnheader">{reads ? KEYS_COPY.balance : KEYS_COPY.endpoint}</span>
          <span />
          <span />
        </div>
        {meta.keys.length === 0 && !adding && (
          <div className="se-tr se-empty" role="row" data-key-empty>
            {/* a manager is not told to add one — the empty line's first half ("No key yet.") */}
            {readOnly ? `${w.empty.split(" — ")[0]}.` : w.empty}
          </div>
        )}
        {meta.keys.map((k) => (
          <div key={k.id} className="se-tr" role="row" data-key-row={k.id} data-key-active={k.active ? "true" : "false"}>
            <span className="c-name" role="cell">
              {editing === k.id ? (
                <input
                  className="se-input"
                  data-key-name-input
                  autoFocus
                  value={draft}
                  maxLength={NAME_MAX}
                  spellCheck={false}
                  aria-label="Key name"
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
                <b data-key-name title={k.name}>
                  {k.name}
                </b>
              )}
            </span>
            <span className="c-key se-mono" role="cell" data-key-last4>
              ····{k.last4}
            </span>
            <span className="c-bal" role="cell">
              {provider === "atlas" && <AtlasFigure id={k.id} bal={bal as unknown as BalancesSnap} />}
              {provider === "openrouter" && <UsageFigure id={k.id} bal={bal as unknown as BalancesSnap<UsageRow>} />}
              {provider === "runpod" && <Endpoint k={k} />}
            </span>
            <span className="c-use" role="cell">
              {k.active ? (
                <span className="se-tag green" title={`${w.uses[0].toUpperCase()}${w.uses.slice(1)} use it`} data-key-in-use>
                  {KEYS_COPY.inUse}
                </span>
              ) : readOnly ? null : (
                <button type="button" className="se-btn sm" disabled={busy !== null} onClick={() => activate(k)} aria-label={`${KEYS_COPY.use} (${k.name})`} title={`${w.uses[0].toUpperCase()}${w.uses.slice(1)} use it`} data-key-activate>
                  {KEYS_COPY.use}
                </button>
              )}
            </span>
            <span className="c-acts" role="cell">
              {reads && (
                <button
                  type="button"
                  className="se-ibtn"
                  aria-label={`Check ${k.name} again`}
                  title={bal.loading ? "Checking" : `Check ${k.name} again`}
                  aria-busy={bal.loading}
                  disabled={bal.loading}
                  onClick={() => void loadKeyBalances(provider)}
                  data-key-balance-refresh
                >
                  {AGAIN}
                </button>
              )}
              {!readOnly && editing !== k.id && (
                <button type="button" className="se-ibtn" aria-label={`Rename ${k.name}`} title={`Rename ${k.name}`} disabled={busy !== null} onClick={() => startRename(k)} data-key-rename>
                  {PENCIL}
                </button>
              )}
              {!readOnly && (
                <button type="button" className="se-ibtn" aria-label={`Remove ${k.name}`} title={`Remove ${k.name}`} disabled={busy !== null} onClick={() => void remove(k)} data-key-delete>
                  {TRASH}
                </button>
              )}
            </span>
          </div>
        ))}
        {adding && !readOnly && <AddKeyRow provider={provider} meta={meta} onDone={() => setAdding(false)} />}
      </div>
    </section>
  );
}

/** The inline add row at the foot of a provider's table: Name · the key (password) · RunPod's endpoint ids · Save · Cancel. */
function AddKeyRow({ provider, meta, onDone }: { provider: ProviderId; meta: KeyState; onDone: () => void }) {
  const { setStates } = useKeyMeta();
  const p = PROVIDERS[provider];
  const [name, setName] = useState(() => defaultName(meta));
  const [val, setVal] = useState("");
  const [endpoints, setEndpoints] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const eps = Object.fromEntries(Object.entries(endpoints).map(([wk, e]) => [wk, e.trim()]).filter(([, e]) => e));
  const canSave = val.trim().length >= 8 && name.trim().length > 0 && !saving && (!p.needsEndpoint || Object.keys(eps).length > 0);
  const id = (s: string) => `${provider}-add-${s}`;
  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/account/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // made active only when the provider has none yet (switching is "Use this key")
        body: JSON.stringify({ provider, key: val.trim(), name: name.trim(), activate: !meta.active, ...(p.needsEndpoint ? { extra: { endpoints: eps } } : {}) }),
      });
      const body: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = (body as { error?: unknown }).error;
        setErr(String(e ?? `could not save the key (${res.status})`));
        return;
      }
      const next = readProviderKeyStates(body);
      if (next) setStates(next);
      setVal("");
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") void save();
    if (e.key === "Escape") {
      e.stopPropagation();
      onDone();
    }
  };
  return (
    <div className="se-addrow" role="row" data-key-add-form={provider}>
      <label className="se-field">
        <span>{KEYS_COPY.name}</span>
        <input id={id("name")} className="se-input w-name" value={name} maxLength={NAME_MAX} spellCheck={false} onChange={(e) => {
            setName(e.target.value);
            setErr(null);
          }} onKeyDown={onKey} data-key-add-name />
      </label>
      <label className="se-field">
        <span>{KEYS_COPY.key}</span>
        <input
          id={id("value")}
          className="se-input w-key"
          type="password"
          value={val}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          placeholder={KEYS_COPY.paste(p.name)}
          onChange={(e) => {
            setVal(e.target.value);
            setErr(null);
          }}
          onKeyDown={onKey}
          data-key-add-value
        />
      </label>
      {p.needsEndpoint &&
        RUNPOD_WORKERS.map((wk) => (
          <label key={wk.id} className="se-field">
            <span>{KEYS_COPY.endpointOf(wk.title)}</span>
            <input
              className="se-input se-mono w-ep"
              value={endpoints[wk.id] ?? ""}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => {
                setEndpoints((m) => ({ ...m, [wk.id]: e.target.value }));
                setErr(null);
              }}
              onKeyDown={onKey}
              data-key-endpoint-input={wk.id}
            />
          </label>
        ))}
      <div className="se-addacts">
        <button type="button" className="se-btn pri" disabled={!canSave} onClick={() => void save()} data-key-add-save>
          {saving ? KEYS_COPY.saving : KEYS_COPY.save}
        </button>
        <button type="button" className="se-btn" disabled={saving} onClick={onDone} data-key-add-cancel>
          {KEYS_COPY.cancel}
        </button>
      </div>
      {err && (
        <span className="se-bad se-under" role="alert" data-key-add-error>
          {err}
        </span>
      )}
    </div>
  );
}

type UsageRow = Parameters<typeof usageText>[0] | { id: string; ok: false; error: string };

/** "—" (mute) before the first answer; the amber "Could not check" + the words when it failed. `data-key-balance` = ok |
 *  loading | unavailable. */
function NoFigure({ bal, failed }: { bal: { loading: boolean; at: number; error: string | null }; failed: { error: string } | null }) {
  if (!failed && (bal.loading || bal.at === 0)) {
    return (
      <span className="se-mute" data-key-balance="loading" title="Checking">
        —
      </span>
    );
  }
  return (
    <span className="se-fail" data-key-balance="unavailable">
      <span className="se-tag amber">{KEYS_COPY.couldNotCheck}</span>
      <span className="se-mute">{failed?.error ?? bal.error ?? "No answer for this key."}</span>
    </span>
  );
}

/** An Atlas row's balance (title = the breakdown). */
function AtlasFigure({ id, bal }: { id: string; bal: BalancesSnap }) {
  const b = bal.byId[id];
  if (b?.ok) {
    return (
      <span className="se-num" data-key-balance="ok" title={balanceTitle(b, bal.at)}>
        {balanceText(b)}
      </span>
    );
  }
  return <NoFigure bal={bal} failed={b && !b.ok ? b : null} />;
}

/** An OpenRouter row's figure: "$16.16 left" under a cap, "$3.84 used" without one (title = spent · the cap). */
function UsageFigure({ id, bal }: { id: string; bal: BalancesSnap<UsageRow> }) {
  const b = bal.byId[id];
  if (b?.ok) {
    return (
      <span className="se-num" data-key-balance="ok" title={usageTitle(b, bal.at)}>
        {usageText(b)}
      </span>
    );
  }
  return <NoFigure bal={bal} failed={b && !b.ok ? b : null} />;
}

/** A RunPod row's endpoint id (the first worker's), mono; "no endpoint" when it has none (title = every worker's). */
function Endpoint({ k }: { k: KeyInfo }) {
  const eps = Object.entries(k.extra?.endpoints ?? {});
  return (
    <span className="se-mono se-mute" data-key-endpoint={eps[0]?.[1] ?? ""} title={eps.map(([wk, e]) => `${wk}: ${e}`).join(" · ") || KEYS_COPY.noEndpoint}>
      {eps.length ? eps[0][1] : KEYS_COPY.noEndpoint}
    </span>
  );
}
