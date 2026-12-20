import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { withCopies } from "@/lib/trending/copies";
import { withSaved } from "@/lib/saved/store";
import { TrendingSourceError, getSource } from "@/lib/trending/source";
import { feedQueryOf, type TrendingFeedAnswer } from "@/lib/trending/feed";
import { madeOf } from "@/lib/trending/madeServer";
import { createAdminClient } from "@/lib/supabase/server";

// Trending · All content (TH-AC1; TH-AC1b: the order is the CRM's): every Reels (or post) of the followed profiles of a
// market, one order, page by page (lib/trending/feed.ts; docs/TRENDING.md "All content").
//   GET ?country (2 letters | all; the PROFILE's country) &network (instagram | tiktok | all) &kind (reels | posts)
//       &sort (reels: trending_now | trending | newest | views | likes | oldest · posts: newest | likes | oldest)
//       &period (30 | 90 | 365 | all — posted within) &type (an account type's id — 2026-12-20: that type's All content,
//       the CRM's own filter) &cursor &limit (1–100, 48)
//   → { items, next_cursor, total, sorted, profiles, source } — each item is the per-profile routes' item (+ copies, saved,
//     the library multiplier in stats.viral_multiplier) + profile_handle + profile_network; `profiles` = this page's,
//     by "<network>:<handle>" → { handle, network, name, avatar_url, country }; `made` = this page's items made from
//     (HD1, lib/trending/made.ts — the ✦ badge).
// A value not offered → 400. No agency configured → 503. Session auth; the CRM's failures (502 / 504) as the agency
// source's, the store's as the libraries'. One CRM call per page (a cold one up to ~6 s) + the store's page read.

// SP-W5 1b (2026-12-12): no route config of its own, so this page read shares the project's default function, which the
// shell's reads keep warm (in the 30 s one it paid 1.3-1.7 s cold starts after a few quiet minutes). The default limit is
// 300 s; the CRM's cold start (≤ ~6.3 s) stays inside the agency client's 15 s timeout, + the store's page read (scripts/warm-routes-golden.mts pins it).

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = feedQueryOf(req.nextUrl.searchParams);
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
  try {
    const source = getSource(user.id);
    const page = await source.feed(read.query);
    if (page === "unsupported") {
      return NextResponse.json({ error: "All content needs the agency feed on this server (TRENDING_API_URL + TRENDING_API_KEY)." }, { status: 503 });
    }
    const [copied, saved, made] = await Promise.all([withCopies(user.id, page.items), withSaved(user.id, page.items), madeOf(createAdminClient(), source, user.id, page.items)]);
    const items = copied.map((item, i) => (saved[i]?.saved ? { ...item, saved: saved[i].saved } : item));
    const answer: TrendingFeedAnswer = { ...page, items, made, source: source.kind };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof TrendingSourceError) return failed(err, err.status);
    return failed(err);
  }
}
