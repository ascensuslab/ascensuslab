// LE2 (2026-12-05): the lightbox's retouch mode — its words (the frame: Lightbox.tsx / PhoneLightbox.tsx via
// LightboxEditors.tsx; the kinds: usePhotoRetouch, the video agent's useVideoRetouch). Pure.

export const RT_COPY = {
  title: "Retouch",
  undo: "Undo · ⌘Z",
  redo: "Redo · ⇧⌘Z",
  before: "Before",
  beforeTip: "Hold to see the original · \\",
  cancel: "Cancel",
  download: "Download the retouched file",
  saveNew: "Save as new",
  save: "Save",
  keys: "⌘Z · ⇧⌘Z · esc",
  note: "The original stays as it is. Cropping, colour and text are in the agency CRM's editor.",
  loading: "Loading the picture",
  preparing: "Preparing",
  rendering: "Preparing the file",
  uploading: "Uploading",
  saveFail: (e: string) => `Not saved: ${e}`,
  downloadFail: (e: string) => `Not downloaded: ${e}`,
  discardTitle: "Discard the retouch?",
  discardBody: "Your changes to this file will be lost.",
  discard: "Discard changes",
  keep: "Keep editing",
} as const;
