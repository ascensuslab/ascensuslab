# 2026-11-27 · MG1 · the member role is renamed manager

Bartolic: "rename member to manager and set" → "we basically want everypne thats not owner create content and do anything in
the app". So: one rename, no new roles.

- **What a manager can do** = what a member could: everything on the team's data (characters, references, templates, Library,
  Saved, History, Studio, Blueprints, Trending Hub, deletes to Trash, restores, their own MCP tokens). **Owner only**: Settings ›
  Members (add, cap, remove), the keys' writes, no daily cap.
- **Code**: `TeamRole = "owner" | "manager"`, `TEAM_COPY.manager = "Manager"`, `isMemberActor` → `isManagerActor`, the box
  title "Team", "Add someone". Every reader treats a seat that is not `owner` as a manager (`apiRoute`, `mcp/auth`,
  `teamStore.roleOf`, `memberCap.readCap`, `setMemberCap`'s filter) — fail closed, and right on both sides of the migration.
- **Database**: `supabase/team-2026-11/16-member-to-manager.sql` — the check → ('owner', 'manager'), the rows, `create_member`.
  Until it is applied, adding a manager is refused by the old check; nothing else changes.
- **Goldens**: team (300/302 — the 2 EM4 / X failures are the same on main before this), mcp, mcp-read, mcp-saved,
  wardrobe-links, workflows-routes repinned to "manager"; wan 7/7.
