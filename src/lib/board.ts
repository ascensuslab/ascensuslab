import { NextResponse } from "next/server";

// MotionBoard (Phase Z7) — shared bits for the /api/board* routes.

export const BOARD_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_BOARD_DATA = {
  version: 1,
  view: { x: 0, y: 0, scale: 1 },
  cards: [],
  bundles: [],
  nextBundleNum: 1,
};

/** 42P01/PGRST205 = the motion_boards table doesn't exist; 42703/PGRST204 =
 *  the Z7b rev/card_count columns are missing. */
export function boardMigrationHint(code?: string): NextResponse | null {
  if (code && ["42P01", "PGRST205"].includes(code)) {
    return NextResponse.json(
      { error: "motion_boards migration not applied — run supabase/phase-z7-motionboard.sql" },
      { status: 400 },
    );
  }
  if (code && ["42703", "PGRST204"].includes(code)) {
    return NextResponse.json(
      { error: "board rev migration not applied — run supabase/phase-z7b-motionboard-rev.sql" },
      { status: 400 },
    );
  }
  return null;
}
