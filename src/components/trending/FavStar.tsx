// The small ★ of a FAVORITE account type (2026-12-21): the owners star and order them in the agency's CRM, the Lab only
// shows it (no button here). Out of the accessible name (aria-hidden); what it means shows on hover (`tip`) — a place
// whose own tooltip already says it passes none.

import { STAR_PATH } from "@/components/ui/starPath";

export default function FavStar({ tip, size = 11 }: { tip?: string; size?: number }) {
  return (
    <span className="tr-fav" aria-hidden="true" title={tip}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d={STAR_PATH} />
      </svg>
    </span>
  );
}
