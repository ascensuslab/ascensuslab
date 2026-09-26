// GENERATED 2026-09-24 by scripts/wan-sync.mts (script deleted 2026-09-26) from WAN3.0/prompts/wan30-replace-template/body_words.json.
// HAND-EDITED 2026-09-26 (Daniel): the butt scale's big / huge words toned down ("a full, round butt" /
// "a big, round butt") — the videos over-did the butt; the bust stays as it was. The SHA below is the 09-24 source. Rule 4 of the handoff: strong body wording, but only FIXED words —
// Gemini only picks a size per scale (the body-size schema's enum); these words reach the prompt.
// SHA-256 dc908dc0fe5356a6a1f61be4d2bf487388fc6d944b2bb6996502e0bbb6d24f4a  body_words.json
// _about:
//   The body wording for women, by size. Gemini only picks the size on each scale from the woman's
//   body picture; these words go into the prompt. text is the long form, list the short form for the
//   every-frame list; bust sizes also carry the movement lines. Edit freely and run python3 fill.py
//   --html afterwards. A new size on a scale becomes a choice Gemini can pick.
import type { WanScale } from "./types";

/** One size's wording: text = the long form, list = the short form for the every-frame list;
 *  bust sizes also carry the movement sentences (motion, fixed). */
export type WanBodyWord = { text: string; list: string; motion?: string; fixed?: string };

/** scale → size → wording, sizes in file order (smallest first). */
export const BODY_WORDS: Readonly<Record<WanScale, Readonly<Record<string, WanBodyWord>>>> = {
  "bust": {
    "small": {
      "text": "small, perky breasts — small, firm boobs",
      "list": "small perky breasts",
      "motion": "Her small breasts stay firm and perky, moving lightly with every step, turn and movement.",
      "fixed": "Her small breasts stay firm and perky throughout the whole video."
    },
    "medium": {
      "text": "medium, round breasts — full, perky boobs",
      "list": "medium round breasts",
      "motion": "Her breasts bounce softly with every step, turn and movement, with natural weight.",
      "fixed": "Her breasts bounce softly with every movement she makes throughout the whole video."
    },
    "big": {
      "text": "big breasts — big, round boobs, full and heavy",
      "list": "big breasts, big round boobs",
      "motion": "Her big breasts bounce and sway with every step, turn, gesture and movement, with real weight and momentum.",
      "fixed": "Her big breasts bounce and move with every movement she makes throughout the whole video."
    },
    "huge": {
      "text": "huge breasts — huge, heavy boobs, very large, round and full",
      "list": "huge breasts, huge heavy boobs",
      "motion": "Her huge breasts bounce and jiggle heavily with every step, turn, gesture and movement, with real weight and momentum.",
      "fixed": "Her huge breasts bounce and jiggle with every movement she makes throughout the whole video."
    },
    "massive": {
      "text": "huge large breasts — massive breasts, massive boobs, enormous, heavy and full",
      "list": "huge large breasts, massive breasts, massive boobs",
      "motion": "Her massive breasts bounce and jiggle hard with every step, turn, gesture and movement, with real weight and momentum.",
      "fixed": "Her massive breasts bounce and jiggle heavily with every movement she makes throughout the whole video."
    }
  },
  "waist": {
    "tiny": {
      "text": "a tiny waist",
      "list": "tiny waist"
    },
    "thin": {
      "text": "a thin waist",
      "list": "thin waist"
    },
    "average": {
      "text": "a natural waist",
      "list": "natural waist"
    },
    "thick": {
      "text": "a thick, soft waist",
      "list": "thick soft waist"
    }
  },
  "hips": {
    "narrow": {
      "text": "narrow hips",
      "list": "narrow hips"
    },
    "average": {
      "text": "rounded hips",
      "list": "rounded hips"
    },
    "wide": {
      "text": "full wide hips",
      "list": "full wide hips"
    }
  },
  "butt": {
    "small": {
      "text": "a small, tight butt",
      "list": "small tight butt"
    },
    "medium": {
      "text": "a round butt",
      "list": "round butt"
    },
    "big": {
      "text": "a full, round butt",
      "list": "full round butt"
    },
    "huge": {
      "text": "a big, round butt",
      "list": "big round butt"
    }
  }
};
