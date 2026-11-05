"use client";

// ONE shell for every app route (2026-08-13; Stone 2026-09-26; Hairline since slice U0, 2026-10-12 — moved here from
// rail/AppShell.tsx). The dock went: every page now sits under the one glass strip (Hairline README "Global look",
// round 7 CHANGES §1). .st-app = the ambient (the blurred still + its veil) · the strip · <main class="st-panel"> under
// it (48 px down, full width; each page scrolls inside, never the document) · the phone's tab bar · the page's floating
// view control (VT2, 2026-10-25 — ViewTools.tsx) · the run hand-off
// · the ONE toast host. Below 700 px the phone kit (design/handoff-phone-2026-10-12 "The phone system") takes over: the
// 52 px phone strip (or the pushed one), the content between the strip and the 64 px TabBar (the only thing that
// scrolls), the TabBar unless a task screen hides it (useHideTabBar → data-tabbar="off"). The pages keep their Stone internals (their own .st-head, panels) until their own slices.
//
// The (app) layout is a server component: it checks the user and reads, in one pass, the key state (the provider's
// starting answer — no mount fetch), the account's name + email (the menu's identity) and the default ambient still
// (the newest finished output's), and hands them in here.
// TM1 (2026-11-04 — docs/TEAM.md): + the team seed (the account, the person, their role, the people, team mode) → useTeam()
// (src/lib/useTeam.ts) under the shell, and the account's id → useUser's accountIdOf (the Realtime filters). Absent = the
// individual seed (an owner of their own account — exactly as before).

import { createContext, useContext, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Ambient, { AmbientProvider } from "@/components/shell/Ambient";
import { KeyMetaProvider } from "@/components/shell/KeyMeta";
import { PhoneSlotsProvider, usePhoneSlots } from "@/components/shell/phoneSlots";
import { pushedOf } from "@/components/shell/PhoneStrip";
import Strip, { destOf } from "@/components/shell/Strip";
import { ViewToolsLayer, ViewToolsProvider } from "@/components/shell/ViewTools";
import TabBar, { phoneTabOf } from "@/components/shell/TabBar";
import { RunHandoff } from "@/components/run/RunHandoff";
import { ToastHost } from "@/components/ui/feedback";
import type { ProviderKeyStates } from "@/lib/providerKeys";
import { useReviewsWaiting } from "@/lib/reviews/client";
import { soloSeed, type TeamSeed } from "@/lib/team";
import { TeamProvider } from "@/lib/useTeam";
import { seedAccount } from "@/lib/useUser";

// ── the account (A1, Daniel 2026-10-12: "the chatting icon shows a different letter than what the account letter actually
//    shows") — the strip's account button and every avatar of the user read the same name (initialOf, KeyMeta.tsx) ──
export type AccountInfo = { name: string; email: string | null };
const AccountCtx = createContext<AccountInfo>({ name: "", email: null });
export function AccountProvider({ account, children }: { account: AccountInfo; children: ReactNode }) {
  return <AccountCtx.Provider value={account}>{children}</AccountCtx.Provider>;
}
/** The signed-in account's name (the profile's username, else the email) and email. */
export function useAccount(): AccountInfo {
  return useContext(AccountCtx);
}

// the tab a path lights — kept exported from here (scripts/models-page-golden.mts imports it from the shell)
export { destOf };

export default function AppShell({ initialKeyStates, account, ambient, team, children }: {
  /** Every provider's key state as the server read it (PK1; on error: no keys). */
  initialKeyStates: ProviderKeyStates;
  /** The account menu's identity (the profile's username, else the email). */
  account: { name: string; email: string | null };
  /** The default ambient still (null: the veil alone). */
  ambient: string | null;
  /** TM1: the team seed (absent = an individual account) */
  team?: TeamSeed;
  children: React.ReactNode;
}) {
  const seed = team ?? soloSeed("", account.name);
  // the Realtime filters' account (idempotent — the same value every render)
  seedAccount(seed.actor.id, seed.account.id);
  return (
    <TeamProvider team={seed}>
      <AccountProvider account={account}>
        <KeyMetaProvider initial={initialKeyStates}>
          <AmbientProvider fallback={ambient}>
            <ViewToolsProvider>
              <PhoneSlotsProvider>
                <Frame account={account}>{children}</Frame>
              </PhoneSlotsProvider>
            </ViewToolsProvider>
          </AmbientProvider>
        </KeyMetaProvider>
      </AccountProvider>
    </TeamProvider>
  );
}

function Frame({ account, children }: { account: { name: string; email: string | null }; children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const slots = usePhoneSlots();
  // a pushed screen lights no tab — unless it says it keeps its tab (round 11: a Studio mode under the door, `tab: true`)
  const pushedProps = slots.pushed ?? pushedOf(pathname);
  const pushed = !!pushedProps && !pushedProps.tab;
  // A1: the reviews waiting for the user (live) — History's count since ST1 (the Agent tab is gone; /reviews lights History);
  // NV1: shown on the Media tab (the strip and the phone bar) and on History's item
  const waiting = useReviewsWaiting();
  return (
    <div className="st-app" data-tabbar={slots.tabBarHidden ? "off" : undefined}>
      <Ambient />
      <Strip pathname={pathname} name={account.name} email={account.email} reviewsWaiting={waiting} />
      <main className="st-panel">{children}</main>
      {/* NV1: the page (`current`) ticks its row in the Create / Media sheets */}
      {!slots.tabBarHidden && <TabBar active={phoneTabOf(destOf(pathname), pushed)} current={destOf(pathname)} reviewsWaiting={waiting} />}
      {/* VT2: the page's floating view control (useViewTools — bottom-right, z 25; hidden under the layers, hairline.css) */}
      <ViewToolsLayer />
      {/* the run hand-off (every opener asks through useRunSheet → the editor's Run popover / a model's Playground page;
          the Run sheet itself was retired, U8) and the ONE toast host (2026-10-08) */}
      <RunHandoff />
      <ToastHost />
    </div>
  );
}
