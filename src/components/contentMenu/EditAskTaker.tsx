"use client";

// CX1 · inside a Lightbox drawing an item: takes the content menu's Edit ask for its file (editAsk.ts) and starts the
// editor once — at the open the ask came with, or at once when the Lightbox was already open on it.

import { useEffect, useEffectEvent } from "react";
import { takeEditAsk, useEditAsk } from "./editAsk";

export default function EditAskTaker({ keys, start }: { keys: readonly string[]; start: (() => void) | null }) {
  const asked = useEditAsk();
  const take = useEffectEvent(() => {
    if (takeEditAsk(keys, !!start)) start?.();
  });
  useEffect(() => {
    take();
  }, [asked]);
  return null;
}
