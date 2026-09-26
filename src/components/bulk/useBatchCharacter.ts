"use client";

// The Wan batch monitor's character picture (2026-09-26, Daniel: "the thumbnail doesn't show the
// character's thumbnail photo but the default face photo"). The batch params only carry the
// SNAPSHOT (its face picture at creation), so the monitor reads the live character by id — one GET
// /api/characters per monitor mount, the same list Bulk reads — and shows characterAvatar(): the
// thumbnail (characters.avatar_url, R10) when set, else the default face. A deleted character (or a
// failed read) falls back to the snapshot's face. Display only: nothing here reaches a job.

import { useEffect, useState } from "react";
import { characterAvatar, fetchCharacters, type CharacterWithAssets } from "@/lib/characters";

export type BatchCharacter = {
  /** false until the list answered (or failed) — the avatar waits, so the default face never flashes */
  loaded: boolean;
  /** the live character, null when it was deleted, the read failed, or the batch has no id */
  character: CharacterWithAssets | null;
};

export function useBatchCharacter(characterId: string | null): BatchCharacter {
  const [state, setState] = useState<{ id: string | null; character: CharacterWithAssets | null } | null>(null);
  useEffect(() => {
    if (!characterId) return;
    let live = true;
    fetchCharacters()
      .then((list) => live && setState({ id: characterId, character: list.find((c) => c.id === characterId) ?? null }))
      .catch(() => live && setState({ id: characterId, character: null }));
    return () => {
      live = false;
    };
  }, [characterId]);
  if (!characterId) return { loaded: true, character: null };
  if (state?.id !== characterId) return { loaded: false, character: null };
  return { loaded: true, character: state.character };
}

/** The picture that shows the batch's character: the live thumbnail / default face, else the
 *  snapshot's face; null while the list is loading (or when there is no picture at all). */
export function batchAvatarUrl(bc: BatchCharacter, snapshotFace: string | null): string | null {
  if (!bc.loaded) return null;
  return (bc.character ? characterAvatar(bc.character) : null) ?? snapshotFace;
}
