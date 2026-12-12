import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import type { AccountTypesAnswer } from "@/lib/trending/types";

// Trending · Account types (docs/TRENDING.md "Account types"): the agency's categories of accounts, by country, then
// position.
//   GET → { account_types: [{ id, name, country, position, models, notion_url, profiles: [{ handle, network, status,
//          in_notion, added_at, name, avatar_url, reel_count, post_count }], links, created_at, updated_at }],
//          source: "agency" | "mock", as_of }
// The stored source syncs first when the table is older than 10 minutes (one sync at a time, 15 s timeout; a failed sync
// answers the table as it is). Session auth; the agency's failures as in ../route.ts (502 / 504). Read-only.

// SP-W5 1b (2026-12-12): no route config of its own, so this page read shares the project's default function, which the
// shell's reads keep warm (in the 30 s one it paid 1.3-1.7 s cold starts after a few quiet minutes). The default limit is
// 300 s; a sync waits on the agency at most its 15 s timeout before the table is answered (scripts/warm-routes-golden.mts pins it).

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
