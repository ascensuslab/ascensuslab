// The Playground's runs /playground/runs — every Playground run of the user's across models (the page is
// src/components/playground/RunsPage.tsx, its sheet playground.css loaded here). Static, so it wins over [...id].
// Shell + auth: (app)/layout.tsx.

import "@/components/playground/playground.css";
import RunsPage from "@/components/playground/RunsPage";

export default function PlaygroundRunsPage() {
  return <RunsPage />;
}
