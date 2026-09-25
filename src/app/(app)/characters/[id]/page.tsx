"use client";

// One character: its pictures, defaults and videos (docs/CHARACTERS_BULK_WAN.md §7).
// Shell + auth live in (app)/layout.tsx.

import { useParams } from "next/navigation";
import CharacterPage from "@/components/characters/CharacterPage";

export default function CharacterRoute() {
  const { id } = useParams<{ id: string }>();
  // keyed: another character's page starts from a clean state
  return <CharacterPage key={id} id={id} />;
}
