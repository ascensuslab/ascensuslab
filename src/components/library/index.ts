// The Library — the public surface: openLibrary(...) for every opener, the window itself and its model. The page
// (/library, LibraryPage.tsx) is imported by its route directly — not from here, so an opener's bundle never carries it.
export { openLibrary, type OpenLibraryOptions } from "./openLibrary";
export { default as Library, type LibraryProps } from "./Library";
export { LIB_COPY, topFolderWord } from "./libraryModel";
