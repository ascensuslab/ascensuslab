"use client";

// SU1: the tray's read of the uploads under way and just ended in this tab (src/lib/uploads/store.ts).

import { useSyncExternalStore } from "react";
import type { UpJob } from "@/lib/uploads/model";
import { subscribeUploads, uploadsNow } from "@/lib/uploads/store";

const NONE: UpJob[] = [];
const none = () => NONE;

/** the uploads, newest first (the tray's rows); none on the server */
export function useUploads(): UpJob[] {
  return useSyncExternalStore(subscribeUploads, uploadsNow, none);
}
