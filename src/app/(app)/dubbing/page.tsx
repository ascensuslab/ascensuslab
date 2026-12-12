// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): Dubbing `/dubbing` — opened from the account menu, for a login on
// the RealVoice preview gate only (RV_PREVIEW_EMAILS or an agency owner — ownerGate.ts; never a client account); anyone else gets the plain 404 page.
// A server component for the gate; the page is src/components/dubbing/DubbingPage.tsx.
import { notFound } from "next/navigation";
import DubbingPage from "@/components/dubbing/DubbingPage";
import "@/components/voice/voice.css";
import "@/components/dubbing/dubbing.css";
import { createClient } from "@/lib/supabase/server";
import { rvAllowedFor } from "@/lib/voice/ownerGate";

export default async function Page() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims().catch(() => ({ data: null }));
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  const personId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  if (!(await rvAllowedFor(email, personId))) notFound();
  return <DubbingPage />;
}
