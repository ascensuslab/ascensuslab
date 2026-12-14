import { SORT_TIP, SORT_WORD } from "@/components/trending/trendingModel";
import { SAVED_COPY, type SavedSort } from "@/lib/saved/model";

/** the Sort's words and one-line tips; SV1: the Trending Hub's sorts in the Trending Hub's own words */
export const SAVED_SORT_WORD: Record<SavedSort, string> = { saved: SAVED_COPY.sortSaved, trending_now: SORT_WORD.trending_now, trending: SORT_WORD.trending, views: SORT_WORD.views, likes: SORT_WORD.likes, posted: SAVED_COPY.sortPosted, length: SAVED_COPY.sortLength };
export const SAVED_SORT_TIP: Record<SavedSort, string> = { saved: SAVED_COPY.sortSavedTip, trending_now: SORT_TIP.trending_now, trending: SORT_TIP.trending, views: SORT_TIP.views, likes: SORT_TIP.likes, posted: SAVED_COPY.sortPostedTip, length: SAVED_COPY.sortLengthTip };
