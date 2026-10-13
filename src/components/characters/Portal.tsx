"use client";

// A layer that must sit above the shell's strip and tab bar (the phone agency sheet, the lightbox): rendered on
// document.body, outside the page's fixed scroller (a fixed element is a stacking context — inside it, z 31 / 80
// would still sit under the strip's z 20).

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const noSubscribe = () => () => {};
export default function Portal({ children }: { children: ReactNode }) {
  const client = useSyncExternalStore(noSubscribe, () => true, () => false);
  return client ? createPortal(children, document.body) : null;
}
