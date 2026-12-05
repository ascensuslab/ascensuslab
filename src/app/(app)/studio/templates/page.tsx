// The Studio's prompt templates and what each one made (ST2b; src/components/studio/play/TemplatesPage.tsx). Shell +
// auth live in (app)/layout.tsx.

import TemplatesPage from "@/components/studio/play/TemplatesPage";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
import "@/components/blueprints/blueprints.css";
import "@/components/studio/play/play.css";
import "@/components/saved/saved.css"; // the Lightbox's and the tries' Save to… (the picker); without it a cold load draws it bare

export default function StudioTemplates() {
  return <TemplatesPage />;
}
