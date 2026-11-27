# 2026-11-27 · TH3a · Add trends by link (Trending › Add)

**Why.** Bartolic: "yeah we need to do this" — adding trends to Trend Hub (Adam's CRM) from our app, under each person's own
CRM connection (Settings › Trend Hub), starting with "add by link".

**What.**
- An **Add** button on Trending's first row (reels view; on the phone, right of Reels / Profiles / Account types). Hidden while
  selecting.
- `src/components/trending/AddTrendsDialog.tsx`: paste Instagram / TikTok links (one per line; spaces and commas also split),
  an optional note, "Add N". Lines that are not links are left out and said; > 200 links refused (HUB_IDS_MAX). It sends
  `POST /api/trending/hub { path: "/api/trends", method: "PUT", body: { links, note? } }` — the allow-listed PUT, as the person.
  The new reels come back through the mirror (webhook; the hourly sync heals a lost one).
- Not connected (GET /api/agency/connection on open, or a 428 from the call) → the dialog says so with "Open Settings"
  (`/settings#hub`). Another refusal → a toast with Trend Hub's own words; the dialog stays open with the links.

**Not changed.** No server change, no schema change; the allow-list already had this PUT. Tags, assigning models, profiles,
account types, briefs are the next TH3 slices.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · hub:golden 104/104 · trending:ui-golden 277/277 · trending:copy-golden
94/94 · build clean. Screenshots (desktop light/dark, not-connected, phone) from the built CSS; no logged-in walk from the
cloud (no app account here). End to end needs a live connection (Adam's « Ascensus Lab » switch on the person's CRM account).
