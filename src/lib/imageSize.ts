// A picture's natural size, read in the browser — CLIENT-SAFE (LB2, 2026-11-04; was LibraryBody.tsx's and characterUi.ts's
// own copy). The Library's upload (LibraryBody), the characters' pages (characterUi re-exports it) and uploadFile's filing of a
// reference picture into the Library (uploadClient.ts) read it the same way. Outside a browser (no `window.Image`) → null.

/** A picture's natural size from its (object) URL; null when it can't be read. */
export function imageSize(src: string): Promise<{ w: number; h: number } | null> {
  if (typeof window === "undefined" || typeof window.Image !== "function") return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** A file's natural size (read through its object URL, revoked afterwards); null when it can't be read. */
export async function fileImageSize(file: Blob): Promise<{ w: number; h: number } | null> {
  if (typeof URL.createObjectURL !== "function") return null;
  const src = URL.createObjectURL(file);
  try {
    return await imageSize(src);
  } finally {
    URL.revokeObjectURL(src);
  }
}
