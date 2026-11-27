"use client";

// The Edit page: a picture, marks drawn on it, one prompt, an image-edit model (src/components/edit/EditPage.tsx;
// docs/changes/2026-11-27-edit-page.md). ?open=<run> opens an Edit try again. Shell + auth live in (app)/layout.tsx.

import EditPage from "@/components/edit/EditPage";
import "@/components/playground/playground.css";
import "@/components/blueprints/blueprints.css";
import "@/components/studio/play/play.css";
import "@/components/edit/edit.css";

export default function Edit() {
  return <EditPage />;
}
