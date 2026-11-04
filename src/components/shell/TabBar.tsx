"use client";

// The phone's tab bar (U0 phone follow-up, 2026-10-12 — design/handoff-phone-2026-10-12/README.md "Tab bar"; replaces
// the cheap PhoneBar of the first U0 pass). Below 700 px only (hairline.css): bottom 0, 64 px with 8 px bottom padding
// (+ env(safe-area-inset-bottom)), z 20, the glass on a child span with a hairline on top. Five equal columns: Feed ·
// Workflows · Studio · History · Characters (round 10 CHANGES §1, ST1 2026-10-17: the Studio takes the Agent's middle
// slot; Trending and Models are switches beside Feed and Workflows, so /trending lights Feed and /models lights
// Workflows). Each tab: a 22 px stroke icon (1.7) over a 10.5 px label, gap 3; lit --m-ink 600, others --m-mute 500.
// The History label carries the count (reviews waiting for you — they live at /reviews now, which lights History;
// --m-ink, tabular; none at 0). Shown on tab roots and simple pushed screens (Costs: no tab lit); hidden on task screens
// (useHideTabBar) and under the full-screen layers (Search draws over it).

import Link from "next/link";
import type { StripDest } from "@/components/shell/dest";

export type PhoneTab = "feed" | "workflows" | "studio" | "history" | "characters";

/** The bar's tabs, in order, with the phone package's icon paths (P-Feed.dc.html TABS). */
export const TAB_BAR: { tab: PhoneTab; label: string; href: string; d: string }[] = [
  { tab: "feed", label: "Feed", href: "/feed", d: "M4 4h7v9H4z M13 4h7v5h-7z M13 11h7v9h-7z M4 15h7v5H4z" },
  { tab: "workflows", label: "Workflows", href: "/workflows", d: "M3.5 5h6v5h-6z M14.5 14h6v5h-6z M9.5 7.5h2.5a2.5 2.5 0 0 1 2.5 2.5v6.5" },
  // the Studio (round 10 CHANGES §1): a 17 × 13 frame with a play triangle
  { tab: "studio", label: "Studio", href: "/studio", d: "M3.5 5.5h17v13h-17z M10 9.25v5.5l4.75-2.75z" },
  { tab: "history", label: "History", href: "/history", d: "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z M12 7.5V12l3 2" },
  { tab: "characters", label: "Characters", href: "/characters", d: "M12 5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5" },
];

/** The tab a strip destination lights on the phone (Trending and Saved → Feed — SV1, Playground → Workflows); null = none. */
export function phoneTabOf(dest: StripDest | null, pushed = false): PhoneTab | null {
  if (pushed) return null; // a pushed screen (Costs) lights no tab (P-Costs.dc.html)
  if (dest === "feed" || dest === "trending" || dest === "saved") return "feed";
  if (dest === "workflows" || dest === "playground") return "workflows";
  if (dest === "library") return null; // LB1: the phone opens the Library from the account menu (a pushed screen, as Costs)
  return dest;
}

export default function TabBar({ active, reviewsWaiting = 0 }: { active: PhoneTab | null; reviewsWaiting?: number }) {
  return (
    <nav className="hl-tabbar" aria-label="Tabs">
      <span className="hl-glass up" aria-hidden="true" />
      {TAB_BAR.map((t) => {
        const on = active === t.tab;
        return (
          <Link key={t.tab} href={t.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined} data-tab={t.tab}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={t.d} />
            </svg>
            <span className="l">
              {t.label}
              {t.tab === "history" && reviewsWaiting > 0 ? <span className="n">{reviewsWaiting}</span> : null}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
