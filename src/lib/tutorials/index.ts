// Tutorials (TU1): the list the Tutorials page shows, all on one page, in this order. A tutorial is plain data (./types.ts).
import { ARIA_REEL } from "./ariaReel";
import { CAROUSEL_SWAP } from "./carouselSwap";
import type { Tutorial } from "./types";

export const TUTORIALS: readonly Tutorial[] = [ARIA_REEL, CAROUSEL_SWAP];
