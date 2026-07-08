import StudioHeader from "@/components/StudioHeader";
import HistoryTabs from "@/components/HistoryTabs";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { reconcileUserGenerations } from "@/lib/generations";
import { reconcileUserDescribes } from "@/lib/describes";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  // Rescue stuck rows before first paint, so History never shows a phantom
  // "processing"/"pending" for work that actually finished (bounded:
  // non-terminal rows only, usually zero). The sections themselves are live
  // client components — hydration + Realtime happen there.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const admin = createAdminClient();
    await Promise.all([
      reconcileUserGenerations(admin, user.id).catch(() => {}),
      reconcileUserDescribes(admin, user.id).catch(() => {}),
    ]);
  }

  return (
    <div className="wrap">
      <StudioHeader />
      <HistoryTabs />
    </div>
  );
}
