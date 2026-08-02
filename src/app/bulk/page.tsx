import AppShell from "@/components/AppShell";

// Direct loads of /bulk mount the same Studio+Bulk shell with Bulk active —
// no redirect, same component tree as /. The real bulk UI is
// src/components/BulkWorkspace.tsx.
export default function BulkPage() {
  return <AppShell initialTab="bulk" />;
}
