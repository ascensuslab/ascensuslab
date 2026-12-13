"use client";

// OP9 (vi): the epoch of openPrimed.refreshOpen — it moves on only when a fresh open answer replaces a kept one
// (openKept.ts), so the hooks that took the kept one read again.

import { useSyncExternalStore } from "react";
import { onOpenEpoch, openEpoch } from "./openPrimed";

export const useOpenEpoch = (): number => useSyncExternalStore(onOpenEpoch, openEpoch, () => 0);
