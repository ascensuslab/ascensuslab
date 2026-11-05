"use client";

// The phone strips (U0 phone follow-up, 2026-10-12 — design/handoff-phone-2026-10-12/README.md "Top strip, on a tab's
// root screen" / "on a pushed screen"; P-Feed.dc.html is the reference, P-Costs / P-Run the pushed ones). Below 700 px
// only (hairline.css hides them above, and the desktop strip below).
// - Root: 52 px (+ the top safe area), z 20, padding 0 4px 0 14px, the glass on a child span. Logo 22 (→ Feed) · 10 px ·
//   the tab's switch or title (useStripSwitch; else the route's default below) · spacer · the running link (ring 14 +
//   the count, 13 --m-mute, 44 tall, aria-label "{n} running" → History filtered to Running) · Search 44 × 44 (magnifier
//   19) · Account 44 × 44 (a 28 × 28 visual, 12/700; the ring while open). VT2 (2026-10-25 — round 11 CHANGES §4): the
//   same on every tab root — the page's tool buttons left it (Filter, Feed's Select, History's view glyph, Characters'
//   +), so Search sits at x 298 and Account at x 342 everywhere; the tools float in the corner (ViewTools.tsx).
// - Pushed: the same glass bar, padding 0 16px 0 4px: Back 44 × 44 (chevron M15 5l-7 7 7 7, 20 px, stroke 2) · the
//   title 17/600 with an ellipsis (mono for an id) · an optional meta (13 --m-mute, "5 of 28") · spacer · one or two
//   44 × 44 icon buttons or a 13/600 state word.

import type { ReactNode } from "react";
import { BrandMark } from "@/components/shell/BrandMark";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Segmented from "@/components/shell/Segmented";
import { initialOf } from "@/components/shell/KeyMeta";
import { SearchIcon } from "@/components/shell/Palette";
import { RUNNING_HREF, STRIP_COPY, type StripDest } from "@/components/shell/dest";

export type PushedStripProps = {
  title: string;
  /** the title is an id (mono) */
  mono?: boolean;
  /** where Back goes when there is no history to go back to */
  back: string;
  /** a meta after the title, e.g. "5 of 28" */
  meta?: string;
  /** one or two 44 × 44 icon buttons on the right */
  actions?: ReactNode;
  /** or a state word on the right (13/600), e.g. "Failed" */
  state?: { word: string; tone?: "red" | "mute" };
  /** round 11 (SR1 follow-up, 2026-10-31): the screen keeps its tab lit (a Studio mode under the door) — a pushed screen
   *  otherwise lights none (AppShell) */
  tab?: boolean;
};

/** The phone's copy that differs from the desktop's (phone CHANGES §1 "Copy", the pushed strips' "Back"). */
export const PHONE_COPY = {
  back: "Back",
  running: (n: number) => `${n} running`,
} as const;

/** The routes that are pushed screens by default (the page need not say so): Costs, from the account menu, back to the
 *  Feed (P-Costs.dc.html); LB1 (2026-11-04): the Library, from the account menu too — the Feed · Trending Hub · Saved
 *  switch has no room for a fourth segment at 390 (opus5-changes/2026-11-04-library-tab/NOTES.md); ST1 (2026-11-05):
 *  Settings, from the account menu, back to the Feed as Costs. */
export function pushedOf(path: string): PushedStripProps | null {
  const p = path.split("?")[0].split("#")[0];
  if (p === "/credits") return { title: "Costs", back: "/feed" };
  if (p === "/settings") return { title: "Settings", back: "/feed" };
  if (p === "/library") return { title: "Library", back: "/feed" };
  return null;
}

/** The root strip's default switch / title for a tab (a page's useStripSwitch replaces it): Trending sits beside the
 *  Feed, Models beside Workflows (the phone README "Where the desktop tabs went"); the others are a 17/600 title.
 *  SV1 (2026-10-19): Saved is the Feed switch's third segment (Feed · Trending · Saved), as Trending is its second. */
export function rootTitleOf(dest: StripDest | null): ReactNode {
  if (dest === "feed" || dest === "trending" || dest === "saved") {
    return (
      <Segmented
        label="Feed, Trending Hub or Saved"
        value={dest}
        items={[
          { key: "feed", label: "Feed", href: "/feed" },
          { key: "trending", label: "Trending Hub", href: "/trending" },
          { key: "saved", label: "Saved", href: "/saved" },
        ]}
      />
    );
  }
  if (dest === "workflows" || dest === "playground") {
    return (
      <Segmented
        label="Workflows or Models"
        value={dest}
        items={[
          { key: "workflows", label: "Workflows", href: "/workflows" },
          { key: "playground", label: "Models", href: "/models" },
        ]}
      />
    );
  }
  // ST1 (2026-10-17): the Studio's default title (its page puts the Video ∣ Carousel switch here — round 10 CHANGES §9)
  const title = dest === "studio" ? "Studio" : dest === "history" ? "History" : dest === "characters" ? "Characters" : null;
  return title ? <span className="hl-ptitle">{title}</span> : null;
}

function Logo() {
  return (
    <BrandMark size={22} />
  );
}

export type PhoneStripViewProps = {
  name: string;
  running: number;
  /** the tab's switch or title (the page's, else rootTitleOf) */
  title: ReactNode;
  menuOpen?: boolean;
  onSearch?: () => void;
  onMenu?: () => void;
};

/** The root strip, pure (the shell golden renders it). */
export function PhoneStripView({ name, running, title, menuOpen = false, onSearch, onMenu }: PhoneStripViewProps) {
  return (
    <div className="hl-pwrap">
      <header className="hl-pstrip">
        <span className="hl-glass" aria-hidden="true" />
        <Link href="/feed" className="hl-plogo" aria-label={STRIP_COPY.logo}>
          <Logo />
        </Link>
        {title}
        <span className="hl-spacer" />
        {running > 0 && (
          <Link href={RUNNING_HREF} className="hl-prun" aria-label={PHONE_COPY.running(running)} data-strip-running>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="8.5" opacity=".3" />
              <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" />
            </svg>
            {running}
          </Link>
        )}
        <button type="button" className="hl-p44" aria-label={STRIP_COPY.fieldLabel} onClick={onSearch}>
          <SearchIcon size={19} stroke={2} />
        </button>
        <button type="button" className="hl-p44" data-account-trigger aria-label={STRIP_COPY.account} aria-expanded={menuOpen} onClick={onMenu}>
          <span className={`hl-pme${menuOpen ? " open" : ""}`}>{initialOf(name)}</span>
        </button>
      </header>
    </div>
  );
}

/** The pushed strip's markup, pure; `onBack` (PushedStrip) goes back in history when it can. */
export function PushedStripView({ title, mono, back, meta, actions, state, onBack }: PushedStripProps & { onBack?: (e: React.MouseEvent) => void }) {
  return (
    <div className="hl-pwrap">
      <header className="hl-pstrip pushed">
        <span className="hl-glass" aria-hidden="true" />
        <Link href={back} className="hl-p44" aria-label={PHONE_COPY.back} onClick={onBack}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <span className={`hl-ptitle push${mono ? " mono" : ""}`}>{title}</span>
        {meta ? <span className="hl-pmeta">{meta}</span> : null}
        <span className="hl-spacer" />
        {actions ?? (state ? <span className={`hl-pstate${state.tone ? ` ${state.tone}` : ""}`}>{state.word}</span> : null)}
      </header>
    </div>
  );
}

// in-app navigations since the page loaded (Strip counts them): Back may go back in history only when there is an
// in-app screen to return to — a link opened in a fresh tab goes to the fallback instead of leaving the app
let inAppNavs = 0;
export function noteInAppNavigation(): void {
  inAppNavs++;
}

/** The pushed strip: Back returns to the screen it came from when there is one, else to `back`. */
export function PushedStrip(props: PushedStripProps) {
  const router = useRouter();
  return (
    <PushedStripView
      {...props}
      onBack={(e) => {
        // an in-app screen to return to → back (the screen it was opened from); a fresh tab → the fallback link
        if (inAppNavs > 0) {
          e.preventDefault();
          router.back();
        }
      }}
    />
  );
}
