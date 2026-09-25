"use client";

// Characters — the user's saved characters (docs/CHARACTERS_BULK_WAN.md §7).
// Shell + auth live in (app)/layout.tsx.

import CharactersNext from "@/components/characters/CharactersNext";

export default function CharactersPage() {
  return <CharactersNext />;
}
