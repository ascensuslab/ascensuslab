import StudioHeader from "@/components/StudioHeader";
import BuyPacks from "@/components/BuyPacks";
import { createClient } from "@/lib/supabase/server";
import { paymentsEnabled } from "@/lib/flags";

export const dynamic = "force-dynamic";

type Pack = { id: string; label: string; usd: number; credits: number };
type Txn = {
  id: string;
  pack: string;
  credits: number;
  amount_usd: number;
  status: string;
  created_at: string;
};

export default async function CreditsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const supabase = await createClient();
  const buying = paymentsEnabled();

  // Packs are RLS-public (active only); transactions are RLS-scoped to the user.
  const [{ data: packs }, { data: txns }, { data: profile }] = await Promise.all([
    supabase
      .from("credit_packs")
      .select("id, label, usd, credits")
      .order("sort_order"),
    supabase
      .from("credit_transactions")
      .select("id, pack, credits, amount_usd, status, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("profiles").select("credits").maybeSingle(),
  ]);

  return (
    <div className="wrap">
      <StudioHeader />

      {buying && status === "success" && (
        <div className="banner banner--ok">
          Payment received — credits will appear in your balance shortly
          (confirmation arrives from the payment provider).
        </div>
      )}
      {buying && status === "cancel" && (
        <div className="banner banner--warn">Checkout cancelled — nothing was charged.</div>
      )}

      {buying ? (
        <BuyPacks packs={(packs ?? []) as Pack[]} />
      ) : (
        // Phase F: payments frozen — read-only balance, no purchase UI.
        <div className="packs-section">
          <h2 className="txn-title">Your credits</h2>
          <div className="balance-card">
            <span className="pack-credits">{profile?.credits ?? "—"}</span>
            <span className="pack-credits-lbl">credits</span>
          </div>
          <p className="packs-hint">
            Credits are managed by your account admin — contact us to top up.
          </p>
        </div>
      )}

      {(txns ?? []).length > 0 && (
        <div className="txn-section">
          <h2 className="txn-title">Purchases</h2>
          <div className="txn-list">
            {(txns as Txn[]).map((t) => (
              <div key={t.id} className="txn-row">
                <span className="txn-pack">{t.pack}</span>
                <span>+{t.credits} credits</span>
                <span>${Number(t.amount_usd).toFixed(2)}</span>
                <span className={`txn-status txn-status--${t.status}`}>{t.status}</span>
                <span className="txn-date">
                  {new Date(t.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
