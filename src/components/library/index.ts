// The Library (Hairline U5) — the public surface: openLibrary(...) for every opener (the Character node, the Run
// popover, the character page, the Plan rows), the window itself and its model. LB1 (2026-11-04): the page (/library) is
// imported by its route directly (LibraryPage.tsx) — not from here, so an opener's bundle never carries it.
export { openLibrary, type OpenLibraryOptions } from "./openLibrary";
export { default as Library, type LibraryProps } from "./Library";
export { LIB_COPY, topFolderWord } from "./libraryModel";
