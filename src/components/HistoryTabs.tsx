"use client";

// History split (Phase I): Generations | Describes as a segmented control.
// Each section is its own live component — both hydrate via RLS and update
// through Realtime; switching tabs doesn't refetch the page.

import { useState } from "react";
import GenerationsHistory from "@/components/GenerationsHistory";
import DescribesHistory from "@/components/DescribesHistory";

export default function HistoryTabs() {
  const [tab, setTab] = useState<"generations" | "describes">("generations");

  return (
    <div className="history-tabs-wrap">
      <div className="mode-tabs history-tabs">
        <button
          type="button"
          className={tab === "generations" ? "active" : ""}
          onClick={() => setTab("generations")}
        >
          Generations
        </button>
        <button
          type="button"
          className={tab === "describes" ? "active" : ""}
          onClick={() => setTab("describes")}
        >
          Describes
        </button>
      </div>
      <div style={{ display: tab === "generations" ? undefined : "none" }}>
        <GenerationsHistory />
      </div>
      <div style={{ display: tab === "describes" ? undefined : "none" }}>
        <DescribesHistory />
      </div>
    </div>
  );
}
