import { NextRequest, NextResponse } from "next/server";
import { runBackup, type BackupStore } from "@/lib/backup";
import { authorizedCron } from "@/lib/cronAuth";
import { R2_BACKUP_BUCKET, deleteKeys, listKeys, putBytesToBucket } from "@/lib/r2";
import { createAdminClient } from "@/lib/supabase/server";

// The nightly database backup (docs/BACKUP.md; docs/HAIRLINE_PLAN.md E0 / D12 — the Supabase Free plan keeps no
// backups). Vercel Cron calls it at 03:30 UTC (vercel.json — Hobby allows two daily crons; this is the second),
// with the CRON_SECRET bearer. The auth users (auth_users, first) and every table in BACKUP_TABLES → gzipped JSON Lines in the PRIVATE bucket
// (R2_BACKUP_BUCKET, never the public one) at backups/<date>/<table>.jsonl.gz, then backups/<date>/manifest.json,
// then the 14-day prune (only dated folders under backups/). Reads only on the database.
// Time box: no table read starts a page after maxDuration − 20 s (the 20 s cover the put of the table in hand, the
// manifest and the prune); a table that does not fit is skipped and the manifest says partial.

export const maxDuration = 300;
const HEADROOM_MS = 20_000;

export async function GET(req: NextRequest) {
  const deadlineMs = Date.now() + maxDuration * 1000 - HEADROOM_MS;
  if (!authorizedCron(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const bucket = R2_BACKUP_BUCKET();
  const store: BackupStore = {
    put: async (key, bytes, contentType) => {
      await putBytesToBucket(bucket, key, bytes, contentType);
    },
    list: (prefix) => listKeys(bucket, prefix),
    del: (keys) => deleteKeys(bucket, keys),
  };

  try {
    const r = await runBackup(createAdminClient(), store, { deadlineMs });
    return NextResponse.json({
      date: r.date,
      tables: r.tables,
      rows: r.rows,
      bytes: r.bytes,
      gz_bytes: r.gz_bytes,
      partial: r.partial,
      ...(r.partial ? { skipped: r.skipped } : {}),
      pruned: r.pruned,
    });
  } catch (e) {
    // only the manifest put or the prune's list / delete reach here (a table's own error skips that table)
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[backup] failed: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
