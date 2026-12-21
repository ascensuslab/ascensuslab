"use client";

// One character: references, voice, agency names, Made with. Shell + auth live in (app)/layout.tsx.

import "@/components/characters/characters.css";
import "@/components/voice/voice.css";
import "@/components/characters/voiceStudio/voiceStudio.css";
import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
import "@/components/library/library.css";
import "@/components/saved/saved.css"; // SO1: Save to… in Made with's lightbox (the row, the picker)
import { useParams } from "next/navigation";
import CharacterPage from "@/components/characters/CharacterPage";

export default function CharacterRoute() {
  const { id } = useParams<{ id: string }>();
  // keyed: another character's page starts from a clean state
  return <CharacterPage key={id} id={id} />;
}
