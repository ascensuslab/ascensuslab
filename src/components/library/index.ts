// The Library — the public surface: openLibrary(...) for every opener and the window's props. The page
// (/library, LibraryPage.tsx) is imported by its route directly — not from here, so an opener's bundle never carries it.
export { openLibrary, type OpenLibraryOptions } from "./openLibrary";
// OP2: only the opener and the types — the window itself loads on the first open (openLibrary)
export type { LibraryProps } from "./Library";
