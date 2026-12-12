// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): Dubbing `/dubbing` — opened from the account menu, for a login on
// the RealVoice preview gate only (RV_PREVIEW_EMAILS, never a client account); anyone else gets the plain 404 page.
// A server component for the gate; the page is src/components/dubbing/DubbingPage.tsx.
import { notFound } from "next/navigation";
import DubbingPage from "@/components/dubbing/DubbingPage";
import "@/components/voice/voice.css";
import "@/components/dubbing/dubbing.css";
import { BRAND } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { clientDomains, rvAllowed } from "@/lib/voice/gate";

export default async function Page() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims().catch(() => ({ data: null }));
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  if (!rvAllowed(email, process.env.RV_PREVIEW_EMAILS, clientDomains(BRAND.clientEmailDomain))) notFound();
  return <DubbingPage />;
}
