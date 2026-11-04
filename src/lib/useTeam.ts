"use client";

// The team account in the browser (TM1, 2026-11-04 — docs/TEAM.md). The (app) layout reads the seed once per page load
// (teamStore.readTeamSeed: the account, the signed-in person, their role, the account's live people, team mode) and hands it
// to AppShell, which provides it here. useTeam() answers it anywhere under the shell; outside it (a golden's render, a page
// out of the (app) group) the individual seed — the page looks exactly as today. The account's id also seeds
// useUser.ts's accountIdOf (the Realtime filters — every row's user_id is the account).

import { createContext, createElement, useContext, type ReactNode } from "react";
import { soloSeed, type TeamSeed } from "@/lib/team";

const NO_TEAM: TeamSeed = soloSeed("", "");
const TeamCtx = createContext<TeamSeed>(NO_TEAM);

export function TeamProvider({ team, children }: { team: TeamSeed; children: ReactNode }) {
  return createElement(TeamCtx.Provider, { value: team }, children);
}

/** the team seed: mode (≥ 2 people), role, the account, the person, the people — the individual seed outside the shell */
export function useTeam(): TeamSeed {
  return useContext(TeamCtx);
}
