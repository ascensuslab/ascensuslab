// CT2a (2026-12-05, docs/changes/2026-12-05-ct2a-export-ui.md) — "Send to Content Tracker", the shared client module
// (the Saved page now; the Feed next). Pure rules: src/lib/ctExport/ui.ts. Nothing renders when useCtGate().connected
// is false (an account off the agency gate).
export { useCtGate, useCtStatus, type CtStates } from "./useCtStatus";
export { useCtSend, ctHomeFolderOf, type CtSend, type CtSendOpts } from "./useCtSend";
export { CtMark, CtSendButton, CtGlyph, type CtTileMark } from "./CtMark";
export { CtDialog, type CtDialogProps } from "./CtDialog";
export { ctMarkOf, ctRowMarkOf, ctMarkInfoOf, ctCountOf, ctDetailsOf, ctDateOf, type CtMarkInfo, fileIndexOf, rowTargetsOf, labIdOfSend, type CtCharacter, type CtMarkState, type CtSendTarget } from "@/lib/ctExport/ui";
