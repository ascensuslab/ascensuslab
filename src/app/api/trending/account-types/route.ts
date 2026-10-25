import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import type { AccountTypesAnswer } from "@/lib/trending/types";

// Trending · Account types (AT1, 2026-10-16 — docs/agency/ACCOUNT_TYPES_SPEC_2026-10-16.md; docs/TRENDING.md "Account
// types (AT1)"). The agency's categories of accounts, in the section's order (country, then position).
//   GET → { account_types: [{ id, name, country, position, models, notion_url, profiles: [{ handle, network, status,
//          in_notion, added_at, name, avatar_url, reel_count, post_count }], links, created_at, updated_at }],
//          source: "agency" | "mock", as_of }
// The spec's "refresh it when the user opens the section": the stored source syncs first when the table is older than 10
// minutes (one sync at a time, the agency's 15 s timeout; a failed sync answers the table as it is). Session auth; the
// agency's failures as in ../route.ts (502 / 504). Read-only toward the agency.

// a sync waits on the agency (≤ 15 s) before the table is answered
export const maxDuration = 30;

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const answer: AccountTypesAnswer = await getSource(user.id).accountTypes();
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
