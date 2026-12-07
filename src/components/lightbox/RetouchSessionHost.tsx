"use client";

// OP2 (2026-12-07, audit VE-1 / PF-1): the retouch engines, loaded on Edit. Both session hooks (the photo engine and the
// video agent's useVideoRetouch, with the v2 player, ops, fx bridge, segmentation and render behind it) live in this file
// only; LightboxEditors.tsx loads it with next/dynamic once a retouch starts, so no media page ships them up front. It
// draws nothing: it runs the kind's hook and hands the session up through `onSession`, tagged with its retouch's key
// (null when it goes away), so the lightbox never draws one retouch with another's session.
// memo: it re-renders on its own state only — the session it hands up re-renders the lightbox, never this.

import { memo, useEffect } from "react";
import type { EditKind } from "@/lib/editedMediaModel";
import type { RetouchOpts, RetouchSession } from "@/components/lightbox/retouch/types";
import { usePhotoRetouch } from "@/components/lightbox/retouch/usePhotoRetouch";
import { useVideoRetouch } from "@/components/videoEditor/useVideoRetouch";

function RetouchSessionHost({ sessionKey, kind, opts, onSession }: { sessionKey: string; kind: EditKind; opts: RetouchOpts; onSession: (key: string, s: RetouchSession | null) => void }) {
  const photo = usePhotoRetouch(kind === "image" ? opts : null);
  const video = useVideoRetouch(kind === "video" ? opts : null);
  const session = kind === "image" ? photo : video;
  useEffect(() => onSession(sessionKey, session), [sessionKey, session, onSession]);
  useEffect(() => () => onSession(sessionKey, null), [sessionKey, onSession]);
  return null;
}

export default memo(RetouchSessionHost);
