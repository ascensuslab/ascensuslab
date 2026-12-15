"use client";
// Settings › Team (STUB of the 2026-12-15 redesign: the frame mounts it; the Team slice replaces this file). Owners inside a
// team only — the frame decides (SettingsPage).
import { MembersBox } from "@/components/costs/MembersBox";

export function TeamSection({ meId }: { meId: string }) {
  return <MembersBox meId={meId} />;
}
