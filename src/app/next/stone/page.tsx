"use client";

// DEV page (replaces /next/sheet, REDESIGN_2026-09 §3): the Stone shell, the bar kit and
// every primitive with sample data — see StoneDemo.tsx. Not linked from anywhere.
// Opening state from the query: ?people=1|2|3 &view=wardrobe|prompt &gear=1 &side=1 &blocked=1

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import StoneDemo from "./StoneDemo";

function WithQuery() {
  const q = useSearchParams();
  return (
    <StoneDemo
      initial={{
        people: Number(q.get("people")) || 1,
        view: q.get("view") === "prompt" ? "prompt" : "wardrobe",
        gear: q.get("gear") === "1",
        side: q.get("side") === "1",
        blocked: q.get("blocked") === "1",
      }}
    />
  );
}

export default function StonePage() {
  return (
    <Suspense>
      <WithQuery />
    </Suspense>
  );
}
