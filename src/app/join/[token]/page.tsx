// /join/<token> — an invite's join page (SR2, 2026-12-15; docs/TEAM.md "Invites (SR2, 2026-12-15)"). PUBLIC (the
// middleware's isPublic: the person has no session yet; the token is the key). The invite is read HERE, on the server, by
// the token's sha256 (lib/inviteStore.joinStateOf — the service role; nothing written): invalid · used · expired · new (no
// login with that address yet) · existing (a login). The page itself is components/auth/JoinPage.tsx. Never indexed, and
// the browser sends no Referer from it (the token is in the path).
import type { Metadata } from "next";
import { JoinPage } from "@/components/auth/JoinPage";
import type { JoinState } from "@/lib/invites";
import { joinStateOf } from "@/lib/inviteStore";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Join the team",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function JoinTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let state: JoinState;
  try {
    state = await joinStateOf(createAdminClient(), token);
  } catch (e) {
    console.error(`join: the invite was not read: ${e instanceof Error ? e.message : String(e)}`);
    state = { kind: "offline" };
  }
  return <JoinPage token={token} state={state} />;
}
