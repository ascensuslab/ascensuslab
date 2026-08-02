import AppShell from "@/components/AppShell";

// The studio route mounts the Studio+Bulk shell (Phase C) with Studio active.
// Both workspaces live inside AppShell for the whole session; switching tabs
// never navigates or unmounts. The real studio UI is
// src/components/StudioWorkspace.tsx.
export default function Home() {
  return <AppShell initialTab="studio" />;
}
