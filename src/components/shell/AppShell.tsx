"use client";

// ONE shell for every app route. .st-app = the ambient (the blurred still + its veil) · the strip · <main
// class="st-panel"> under it (48 px down, full width; each page scrolls inside, never the document) · the phone's tab bar
// · the page's floating view control (ViewTools.tsx) · the run hand-off · the ONE toast host. Below 700 px the phone kit
// takes over: the 52 px phone strip (or the pushed one), the content between the strip and the 64 px TabBar (the only
// thing that scrolls), the TabBar unless a task screen hides it (useHideTabBar → data-tabbar="off").
//
// The (app) layout is a server component: it checks the user and reads, in one pass, the key state (the provider's
// starting answer — no mount fetch), the account's name + email (the menu's identity), the default ambient still (the
// newest finished output's) and the team seed (docs/TEAM.md: the account, the person, their role, the people, team
// mode → useTeam(); the account's id → useUser's accountIdOf for the Realtime filters; absent = an individual account),
// and hands them in here.

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Ambient, { AmbientProvider } from "@/components/shell/Ambient";
import { KeyMetaProvider } from "@/components/shell/KeyMeta";
import { PhoneSlotsProvider, usePhoneSlots } from "@/components/shell/phoneSlots";
import { pushedOf } from "@/components/shell/PhoneStrip";
import Strip, { destOf } from "@/components/shell/Strip";
import { ViewToolsLayer, ViewToolsProvider } from "@/components/shell/ViewTools";
import TabBar, { phoneTabOf } from "@/components/shell/TabBar";
import { ToastHost } from "@/components/ui/feedback";
import type { ProviderKeyStates } from "@/lib/providerKeys";
import { soloSeed, type TeamSeed } from "@/lib/team";
import { TeamProvider } from "@/lib/useTeam";
import { useWarmers } from "@/components/shell/warmers";
import { seedAccount } from "@/lib/useUser";
import { UndoHost } from "@/components/trash/UndoHost";
import MotionLayer from "@/components/ui/MotionLayer";
import ViewAsNotice from "@/components/shell/ViewAsNotice";
import type { ViewAsState } from "@/lib/viewAs";
import RunTray from "@/components/runTray/RunTray";
import ContentMenu from "@/components/contentMenu/ContentMenu";
import { noteReturns } from "@/lib/scrollPlace";
import dynamic from "next/dynamic";

// FI1: the file a copied id names, in the Lightbox over any page (Search's Pictures and videos) — loaded after the page
const MediaOpener = dynamic(() => import("@/components/mediaOpen/MediaOpener"), { ssr: false });

// ── the account — the strip's account button and every avatar of the user read the same name (initialOf, KeyMeta.tsx) ──
/** `rv`: this login is on the RealVoice preview gate (RV1b — the server's rvAllowed, a boolean only; the UI asks
 *  /api/voice/* only then, so nobody else sees a 404 in the console). `viewAs` (VA1): "View as a manager" is offered to
 *  this person (absent = not), and whether it is on — the account menu's row, the notice on top of every page. */
export type AccountInfo = { name: string; email: string | null; rv?: boolean; viewAs?: ViewAsState;
  /** AU1 (2026-12-12): the Video Studio's "Her voice" row (RV1c) — only a login on RV_PREVIEW_EMAILS (Adam's list); the
   *  agency's other owners pass the RV gate (Make her say, the Voice engine) but not this (Bartolic: "hide this") */
  herVoice?: boolean };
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
  /** Every provider's key state as the server read it (on error: no keys). */
  initialKeyStates: ProviderKeyStates;
  /** The account menu's identity (the profile's username, else the email). */
  account: AccountInfo;
  /** The default ambient still (null: the veil alone). */
  ambient: string | null;
  /** the team seed (absent = an individual account) */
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

function Frame({ account, children }: { account: AccountInfo; children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const slots = usePhoneSlots();
  useWarmers(); // OP9 / OP10: a press on a link starts that page's first read (shell/warmers.ts: one table, one listener)
  // KS1: a Back / Forward marks the page it shows as a return, so its scroller lands where it was left (lib/ui/useScrollPlace)
  useEffect(() => noteReturns(), []);
  // a pushed screen lights no tab — unless it says it keeps its tab (a Studio mode under the door, `tab: true`)
  const pushedProps = slots.pushed ?? pushedOf(pathname);
  const pushed = !!pushedProps && !pushedProps.tab;
  return (
    <>
      {/* MO1: what leaves softly, the sliding pill, the press — first, so its listeners run before every page's */}
      <MotionLayer />
      <div className="st-app" data-tabbar={slots.tabBarHidden ? "off" : undefined}>
        <Ambient />
        <Strip pathname={pathname} name={account.name} email={account.email} viewAs={account.viewAs} />
        <main className="st-panel">{children}</main>
        {/* the page (`current`) ticks its row in the Create / Media sheets */}
        {!slots.tabBarHidden && <TabBar active={phoneTabOf(destOf(pathname), pushed)} current={destOf(pathname)} />}
        {/* the page's floating view control (useViewTools — bottom-right, z 25; hidden under the layers, hairline.css) */}
        <ViewToolsLayer />
        {/* NT1: what the person has running and what just finished (bottom right, under the toasts) */}
        <RunTray />
        {/* CX1: the right-click menu on content, every page (the browser's own menu everywhere else) */}
        <ContentMenu />
        <MediaOpener />
        {/* the ONE toast host */}
        <ToastHost />
        <UndoHost />
      </div>
      {/* VA1: viewing as a manager — the notice on top of every page and layer (outside .st-app: its fixed box is its own
          stacking context, so a layer drawn over the app never covers the notice) */}
      {account.viewAs?.on ? <ViewAsNotice /> : null}
    </>
  );
}
