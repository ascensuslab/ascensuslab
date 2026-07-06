"use client";

import { useState } from "react";

type Pack = { id: string; label: string; usd: number; credits: number };

// Pack cards → POST /api/credits/checkout → redirect to the hosted NOWPayments
// invoice. Prices/credits come from the DB (server re-validates on checkout).
export default function BuyPacks({ packs }: { packs: Pack[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function buy(packId: string) {
    setBusy(packId);
    setError(null);
    try {
      const res = await fetch("/api/credits/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId }),
      });
      const data = await res.json();
      if (!res.ok || !data.invoiceUrl) {
        throw new Error(data.error ?? "checkout failed");
      }
      window.location.href = data.invoiceUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  }

  return (
    <div className="packs-section">
      <h2 className="txn-title">Buy credits</h2>
      <p className="packs-hint">
        Pay with crypto — you pick the coin on the checkout page. Credits land
        automatically once the payment settles.
      </p>
      <div className="packs">
        {packs.map((p) => (
          <div key={p.id} className="pack-card">
            <span className="pack-label">{p.label}</span>
            <span className="pack-credits">{p.credits}</span>
            <span className="pack-credits-lbl">credits</span>
            <button
              type="button"
              className="generate"
              disabled={busy !== null}
              onClick={() => buy(p.id)}
            >
              {busy === p.id ? "Opening checkout…" : `$${Number(p.usd)}`}
            </button>
          </div>
        ))}
      </div>
      {error && <p className="auth-error">{error}</p>}
    </div>
  );
}
