"use client";

// SR2 (2026-12-06, Adam): Select's "Remove from session" — the picked tries leave the open session. It asks first, in the
// session menu's own inline confirm (st-sesssure, hung under the button); only the grouping changes: the runs and pictures
// stay in History and All generations. Off with nothing picked.

import { useRef, useState } from "react";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { SESSION_WORDS } from "@/lib/studio/session";

export default function RemoveTries({ n, name, onRemove }: { n: number; name: string; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const off = n === 0;
  const ask = SESSION_WORDS.removeAsk(n, name);
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="tr-copyset st-rmtries"
        aria-disabled={off}
        aria-haspopup="dialog"
        aria-expanded={asking}
        title={off ? "Pick tries to take them out of this session" : `Take the ${n === 1 ? "picked try" : `${n} picked tries`} out of this session (they stay in History and All generations)`}
        onClick={off ? undefined : () => setAsking((a) => !a)}
        data-remove-tries
      >
        {`Remove ${n} from session`}
      </button>
      <AnchoredPop anchor={btn} open={asking && !off} onClose={() => setAsking(false)} className="bp-menu st-sessmenu" label={ask}>
        <div className="st-sesssure" role="alertdialog" aria-label={ask}>
          <span className="q">{ask}</span>
          <span className="w">{SESSION_WORDS.removeLine}</span>
          <span className="b">
            <button
              type="button"
              className="bad"
              autoFocus
              title="Take them out of this session now"
              onClick={() => {
                setAsking(false);
                onRemove();
              }}
            >
              Remove
            </button>
            <button type="button" title="Keep them in this session" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </span>
        </div>
      </AnchoredPop>
    </>
  );
}
