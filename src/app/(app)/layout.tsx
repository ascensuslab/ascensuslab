// The (app) group's layout — a SERVER component. One server pass per page load: who the user is (no user → /login;
// the middleware gates every request already, this is belt-and-braces), every provider's key state in one read, the
// account's name (the menu's identity) and the default ambient still — the account's newest finished output (a video's
// poster sibling, src/lib/poster.ts, or a picture itself) through the 400 px thumb variant (it is blurred 80 px — the
// original is never needed). The reads run together; any failing falls back (no keys · the email · no still = the veil).
// All of it is handed to the client <AppShell> as its starting state. The reads live in src/lib/shell/shellSeed.ts, each
// bounded (SHELL_READ_MS): the profile first (the kill switch), then the rest together, all before the first byte. No
// Suspense boundary around the shell: React 19.2 holds a boundary's reveal until 300 ms after the first frame (see below).
//
// Teams (docs/TEAM.md): the session's sub is the PERSON; the profile read answers their ACCOUNT too
// (profiles.account_id — an owner's is their own id). The keys and the ambient are the ACCOUNT's (every row's user_id);
// the menu's name is the PERSON's; the team seed (teamStore.readTeamSeed) goes to AppShell → useTeam(). A removed member
// is deactivated → /login.
//
// Reading cookies makes every (app) route dynamic (ƒ) — expected and accepted.
// Login/signup/auth live outside this group and keep their own chrome.

import { redirect } from "next/navigation";
import AppShell from "@/components/shell/AppShell";
import "@/components/models/models.css";
import "@/components/search/search.css"; // Search · ⌘K, the palette + the phone screen
import "@/components/runTray/runTray.css"; // NT1 · the running-jobs tray (AppShell draws it)
import "@/components/contentMenu/contentMenu.css"; // CX1 · the right-click menu on content + the Studio's clip (AppShell draws the menu)
import { createClient } from "@/lib/supabase/server";
import { type TeamRole } from "@/lib/team";
import { claimsOptions } from "@/lib/supabase/jwks";
import { namedSeed, readShellOne, readShellProfile, readShellRest, shellRestOf, type ShellProfile, type ShellSeedRows } from "@/lib/shell/shellSeed";
import { viewingAsManager } from "@/lib/viewAsServer";
import { rvListed } from "@/lib/voice/ownerGate";
import { seenRole } from "@/lib/viewAs";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // the session from the JWT (getClaims — verified locally; no Auth round trip per page load)
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims(undefined, claimsOptions()).catch(() => ({ data: null }));
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  if (!userId) redirect("/login");
  const email = typeof data?.claims?.email === "string" && data.claims.email ? data.claims.email : null;

  // The kill switch stays BEFORE the first byte. Next renders the page segment in parallel with this layout and streams
  // its payload as soon as it is ready, so a redirect after the flush would arrive after the page's own data (the
  // harness saw the Studio page's props in a locked document). Here, before anything is sent, both redirects are real
  // 307s and nothing of the page leaves. Read profile first so team members don't waste 5 speculative DB queries on
  // their personal account before re-reading the team's.
  // OP9 (ii), 2026-12-12: ONE database call (public.shell_seed) answers the profile AND the rows of every read below, so
  // the shell needs one round trip instead of two steps. Not there yet (before the apply), an error or no answer in time
  // → null, and the reads run as before (readShellProfile here, readShellRest in AppData).
  const one = await readShellOne(userId);
  const profile = one?.profile ?? (await readShellProfile(userId));
  if (profile.deactivated) redirect("/login?error=deactivated");

  // The rest of the reads, then the shell, in the same first flush. NO Suspense boundary here (OP9, 2026-12-12,
  // docs/changes/2026-12-12-op9-shell-in-first-flush.md): #341 put one around AppData so the head left one read step
  // sooner, but React 19.2's server runtime then writes `$RT` (the first frame's time) and holds every boundary's reveal
  // until $RT + 300 ms. A warm reload painted the top bar ~0.25 s LATER (harness 143-162 → 390-412 ms; www 0.28 s).
  // AppData stays its own async component; without a boundary it is part of the shell. Each read is still bounded.
  return (
    <AppData userId={userId} email={email} profile={profile} rows={one?.rows ?? null}>
      {children}
    </AppData>
  );
}

/** the key states, the ambient still, the team seed, the RV gate and the agency seat, then the shell around the page */
async function AppData({ userId, email, profile, rows, children }: { userId: string; email: string | null; profile: ShellProfile; rows: ShellSeedRows | null; children: React.ReactNode }) {
  const accountId = profile.accountId;
  const name = profile.name;
  const display = name ?? email ?? "";
  const role: TeamRole = accountId === userId ? "owner" : "manager";
  const who = { accountId, userId, display, email, role };
  const [[keyStates, ambient, rawTeam, rv, seat], viewing] = await Promise.all([rows ? shellRestOf(rows, who) : readShellRest(who), viewingAsManager()]);
  const seeded = role === "manager" ? rawTeam : (profile.teamReady ? namedSeed(rawTeam, display) : undefined);
  // VA1 "View as a manager" (viewAs.ts): offered to the agency's owners, and to anyone the mode changes (an owner seat in
  // a team — so a browser left in the mode always shows the way back); while on, the seat reads as a manager here too
  const offered = seat || (accountId !== userId && seeded?.role === "owner");
  const team = seeded && viewing ? { ...seeded, role: seenRole(seeded.role, true, { accountId, personId: userId }) } : seeded;
  const viewAs = offered ? { on: viewing } : undefined;

  return (
    <AppShell initialKeyStates={keyStates} account={{ name: name ?? email ?? "", email, rv, herVoice: rv && rvListed(email), viewAs }} ambient={ambient} team={team}>
      {children}
    </AppShell>
  );
}
