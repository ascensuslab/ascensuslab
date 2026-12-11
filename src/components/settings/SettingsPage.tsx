"use client";

// Settings `/settings` (docs/SETTINGS.md): everything that is not costs. The boxes, in this order, each with its anchor:
//   Your account #account AccountBox — the PERSON's login email + their username (the name they sign in with —
//                         editable); EVERY signed-in person, personal or team alike
//   Keys        #keys     KeysBox — the three providers' keys (a MEMBER seat reads them: no add / switch / rename / delete)
//   Connectors  #connect  ConnectBox — the Claude connector (the account menu's Connect)
//               #hub      HubConnectBox — Trend Hub (the CRM sign-in comes back to /settings?hub=<notice>#hub)
//   Models      #models   ModelsBox — MU1: new models from the two providers, checked and added (an OWNER seat, any mode)
//   Team        #members  MembersBox — an OWNER seat inside a TEAM only (team mode + the role)
//   Activity    #activity ActivityBox — the account's event log, one quiet line per event; EVERYONE of the account (no
//                         gate), personal or team
// The desktop: the title row "Settings" (.co-title) over the boxes on the .co-keys frame, in the .co-page scroller (the
// boxes bring themselves into view inside it at their anchor). The phone (below 700 px): the shell's pushed strip
// ("Settings", back → the Feed — PhoneStrip.pushedOf) over the boxes on the .cp-keys frame, in the .cp-page scroller.
// The boxes share their classes and data-* hooks with Costs; the page root carries data-settings. The page's frame:
// settings.css; the boxes' styles: costs.css (both loaded by the route).

import { useEffect, useRef } from "react";
import KeysBox from "@/components/costs/KeysBox";
import { AccountBox } from "@/components/settings/AccountBox";
import { ActivityBox } from "@/components/settings/ActivityBox";
import { ConnectBox } from "@/components/costs/ConnectPanel";
import { HubConnectBox, useHubBox, type HubBox } from "@/components/costs/HubConnectBox";
import { MembersBox } from "@/components/costs/MembersBox";
import { ModelsBox } from "@/components/settings/ModelsBox";
import { useTeam } from "@/lib/useTeam";
import { useIsPhone } from "@/lib/useIsPhone";

export const SETTINGS_COPY = {
  title: "Settings",
} as const;

/** /settings#keys lands on the Keys box (the no-key words' links, the key dialog's "Manage keys in Settings") */
export const KEYS_ANCHOR = "keys";

/** the Keys box's frame (id "keys"); opened at /settings#keys it brings itself into view inside the page's own scroller
 *  (as the connector's box does — never the window) */
function KeysSection({ className }: { className: string }) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const toBox = () => {
      if (window.location.hash !== `#${KEYS_ANCHOR}`) return;
      const el = ref.current;
      const scroller = el?.closest(".co-page, .cp-page") as HTMLElement | null;
      if (!el || !scroller) return;
      scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
    };
    toBox();
    window.addEventListener("hashchange", toBox);
    return () => window.removeEventListener("hashchange", toBox);
  }, []);
  return (
    <section ref={ref} id={KEYS_ANCHOR} className={className} aria-label="Keys" data-settings-keys>
      <KeysBox />
    </section>
  );
}

/** The page's boxes, desktop or phone (the classes differ; the order and the gates do not). */
export function SettingsBoxes({ phone, hub, owner, isOwner = false }: { phone: boolean; hub: HubBox; owner: string | null; isOwner?: boolean }) {
  return phone ? (
    <>
      <AccountBox className="co-keys cp-keys co-account" />
      <KeysSection className="co-keys cp-keys" />
      <ConnectBox className="co-keys cp-keys co-connect" />
      <HubConnectBox hub={hub} className="co-keys cp-keys co-hub" />
      {isOwner && <ModelsBox owner className="co-keys cp-keys co-models" />}
      {owner !== null && <MembersBox meId={owner} className="co-keys cp-keys co-members" />}
      <ActivityBox className="co-keys cp-keys co-activity" />
    </>
  ) : (
    <>
      <AccountBox />
      <KeysSection className="co-keys" />
      <ConnectBox />
      <HubConnectBox hub={hub} />
      {isOwner && <ModelsBox owner />}
      {owner !== null && <MembersBox meId={owner} />}
      <ActivityBox />
    </>
  );
}

export default function SettingsPage() {
  const phone = useIsPhone();
  // the Trend Hub box's state + the sign-in's notice, held here so the desktop / phone switch keeps them
  const hub = useHubBox();
  // the Members box — an OWNER only (a member never sees it; the route refuses them too). The role is the seat's (its
  // members row) — an owner seat sees the box like the account itself. Only IN A TEAM (in a personal account the person
  // is their own owner and the box would show empty)
  const team = useTeam();
  const owner = team.mode && team.role === "owner" ? team.actor.id : null;
  const isOwner = team.role === "owner";
  if (phone) {
    return (
      <div className="cp-page se-page" data-settings data-phone>
        <SettingsBoxes phone hub={hub} owner={owner} isOwner={isOwner} />
      </div>
    );
  }
  return (
    <div className="co-page se-page" data-settings>
      <div className="co-title">
        <span className="t">{SETTINGS_COPY.title}</span>
      </div>
      <SettingsBoxes phone={false} hub={hub} owner={owner} isOwner={isOwner} />
    </div>
  );
}
