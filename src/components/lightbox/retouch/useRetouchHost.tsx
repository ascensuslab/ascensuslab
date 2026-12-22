"use client";

// ED1 (2026-12-21): the retouch engines' host and the session it hands up — the part of the Lightbox's retouch mode
// (LightboxEditors.tsx useLightboxRetouch) that the Studio's Edit tool needs too, so the tool runs THE editor, not a
// copy of it. `rt` = the retouch to run (its key: a new key starts a new session from "Preparing"; the kind; the
// options: the file, its name, where it came from), null = none. The engines (both kinds' session hooks) load only when a
// retouch starts (OP2: RetouchSessionHost.tsx, next/dynamic). Draw `host` ONCE, high in the tree — a session lives in
// it; the session hands its stage and its panel to whoever places them (the Lightbox's frame, the Studio's bar and
// output).

import { useCallback, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { EditKind } from "@/lib/editedMediaModel";
import type { RetouchOpts, RetouchSession } from "@/components/lightbox/retouch/types";

// OP2 (VE-1): the engines (both kinds' session hooks) load on Edit, not with the page — RetouchSessionHost.tsx
const RetouchSessionHost = dynamic(() => import("@/components/lightbox/RetouchSessionHost"), { ssr: false });

export function useRetouchHost(rt: { key: string; kind: EditKind; opts: RetouchOpts } | null): { host: ReactNode; session: RetouchSession | null } {
  // the session the host hands up, tagged with its retouch's key: only this retouch's session is drawn (a new one
  // starts from null, "Preparing"); a late hand-off from a host that went away never clears a newer one
  const [hosted, setHosted] = useState<{ key: string; session: RetouchSession | null } | null>(null);
  const onSession = useCallback(
    (key: string, s: RetouchSession | null) => setHosted((cur) => (s || cur?.key === key ? { key, session: s } : cur)),
    [],
  );
  const session = rt && hosted?.key === rt.key ? hosted.session : null;
  const host = rt ? <RetouchSessionHost key={rt.key} sessionKey={rt.key} kind={rt.kind} opts={rt.opts} onSession={onSession} /> : null;
  return { host, session };
}
