// GET /api/feed/first (F1, 2026-12-13): All generations' first screen in ONE same-origin request — what the page's mount
// reads today in three browser reads, two rounds (walk 7: the tiles' names and Kept tags 280–480 ms after the tiles):
//   rows   the newest 100, the mount hydrate's own select (components/feed/feedList: feedNewestSelect through feedRead —
//          lite params, whole ones when the database has no params_lite; `trashed_at is null` when the Trash is there,
//          asked again without it when the column is missing)
//   runs   the runs those rows name (feedRunRows namedRunIdsOf), read by useFeedRuns' own reader (lib/feedRunsRead:
//          the batch embedded, the Clean outfit facts, the two-round fallback) — every part's rows as read + the ids asked;
//          null when a part failed (the page then reads them itself, as today)
//   marks  which Saved folders hold each row (lib/saved/marksRead — useSavedMarks' reader), only the rows some folder
//          holds (every row's id was asked); null when the read failed (the page reads them itself)
// The client is the server's SESSION client: row security decides (acting_account_id()), as in the browser's three
// reads — never the service role (this file imports no client at all; the route hands it the session's).
// Server-Timing: gate, rows (the Trash probe included), runs, marks, json, bytes (the body's size, in the dur field).
// F2 (2026-12-13): a document load of /feed (no query) starts it with the document (lib/early/feedEarly.ts) and the
// Feed's first mount pass takes it once (useJobsFeed → components/feed/feedFirstPass.ts).

import { feedNewestSelect, feedRead, type FeedListClient } from "@/components/feed/feedList";
import { namedRunIdsOf, type FeedRunReadRow } from "@/lib/feedRunRows";
import { readRunRounds, type RunsReadClient, type RunsReadFlags } from "@/lib/feedRunsRead";
import { LITE_ROW_COLUMNS, type GenRow, type ListColumns } from "@/lib/jobs";
import { readSavedMarks, type MarksReadClient } from "@/lib/saved/marksRead";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";

/** the route (one builder: F2's boot and take ask exactly this — lib/early/feedEarly.ts, which imports nothing) */
export { FEED_FIRST_URL } from "@/lib/early/feedEarly";

export const FEED_FIRST_TIMING_PARTS = ["gate", "rows", "runs", "marks", "json", "bytes"] as const;
export type FeedFirstTimingPart = (typeof FEED_FIRST_TIMING_PARTS)[number];
export type FeedFirstTimings = Timings<FeedFirstTimingPart>;
/** the Server-Timing header's value, in FEED_FIRST_TIMING_PARTS' order (a part not measured is left out). Pure. */
export const feedFirstTimingOf = (t: FeedFirstTimings): string => timingOf(FEED_FIRST_TIMING_PARTS, t);

export type FeedFirstAnswer = {
  /** the newest 100 Feed rows, newest first (the hydrate's answer) */
  rows: GenRow[];
  /** the rows were read with `trashed_at is null` (the Trash is there) */
  trash: boolean;
  /** the rows' params are lite (LITE_ROW_COLUMNS); false = whole (ROW_COLUMNS) */
  lite: boolean;
  /** the runs the rows name: every part's rows as read (both rounds), and the ids asked; null = a part failed */
  runs: { rows: FeedRunReadRow[]; asked: string[] } | null;
  /** [row id, the folders that hold it] for each row some folder holds; null = the read failed */
  marks: Array<[string, string[]]> | null;
};

/** the session client as the three readers call it */
export type FeedFirstClient = FeedListClient & RunsReadClient & MarksReadClient;

/** The first screen's three reads (see the header). `trashReady` = is the Trash there (the route: trashReadyServer —
 *  the Feed page's own probe). A rows read that answers an error throws; the runs and marks fail soft (null). */
export async function readFeedFirst(db: FeedFirstClient, trashReady: () => Promise<boolean>, t?: FeedFirstTimings): Promise<FeedFirstAnswer> {
  let used: { trash: boolean; cols: ListColumns } = { trash: false, cols: LITE_ROW_COLUMNS };
  const rows = await timedPart(t, "rows", async () => {
    const res = await feedRead((trash, cols) => {
      used = { trash, cols }; // the last ask's (feedRead asks again without the Trash filter / with whole params)
      return feedNewestSelect(db, trash, cols);
    }, await trashReady());
    if (res.error) throw new Error(`the Feed's rows: ${res.error.message || res.error.code || "no answer from the database"}`);
    return (res.data ?? []) as GenRow[];
  });
  const [runs, marks] = await Promise.all([
    timedPart(t, "runs", async () => {
      const asked = new Set<string>();
      const flags: RunsReadFlags = { byCol: true, embed: true };
      const read: FeedRunReadRow[] = [];
      const got = await readRunRounds(db, namedRunIdsOf(rows), asked, flags, (part) => void read.push(...part));
      return got.failed ? null : { rows: read, asked: [...asked] };
    }),
    timedPart(t, "marks", () =>
      readSavedMarks(db, rows.map((r) => r.id)).then(
        (m) => [...m].filter(([, folders]) => folders.length > 0),
        () => null,
      ),
    ),
  ]);
  return { rows, trash: used.trash, lite: used.cols === LITE_ROW_COLUMNS, runs, marks };
}
