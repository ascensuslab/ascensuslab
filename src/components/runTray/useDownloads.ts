"use client";

// DP1: the tray's read of the downloads under way and just ended in this tab (src/lib/downloads/store.ts).

import { useSyncExternalStore } from "react";
import type { DlJob } from "@/lib/downloads/model";
import { downloadsNow, subscribeDownloads } from "@/lib/downloads/store";

const NONE: DlJob[] = [];
const none = () => NONE;

/** the downloads, newest first (the tray's rows); none on the server */
export function useDownloads(): DlJob[] {
  return useSyncExternalStore(subscribeDownloads, downloadsNow, none);
}
