// The two appends the swap prompt starts with — VERBATIM from the golden run's graph:
//   instances/qwen21/HANDOFF/golden/graph_api.json, node 666 (StringConcatenate "Concatenate Text"):
//   string_a = these appends (each followed by a blank line), string_b = the prompt writer's output
//   (the head_swap trigger + Gemini's continuation), delimiter = "" (empty).
// So the final prompt Qwen reads is SWAP_APPENDS + SWAP_DELIMITER + writer output
// (assembleFinalPrompt in src/lib/swapPrompt.ts; docs/SWAP_PROMPT.md). The realism append sets the
// photographic look and stays out of Gemini's hands so it is never paraphrased; the camera anchor
// stops zoom/re-framing and points only at <image1>'s camera, never at the canvas person.
// The wording is Daniel's / the specialist's: change it only through the HANDOFF —
// `npm run swap:prompt-golden` proves SWAP_APPENDS equals node 666's string_a byte for byte.

/** The realism append (style): what makes the result read as a candid phone photo. */
export const REALISM_APPEND =
  "maintain the realism of a candid iPhone 15 Pro photo: Smart HDR with natural highlights and shadows, sharp true-to-life detail, real skin texture with visible pores, fine vellus hair, subtle redness and small natural imperfections, unretouched, no beauty filter, no airbrushed or plastic-looking skin, natural color, slight sensor noise in the shadows";

/** The camera anchor: same camera, framing and crop as <image1>, no zoom. */
export const CAMERA_ANCHOR =
  "the camera does not move: same camera distance, same framing and the same crop at every edge of the frame as <image1>, no zoom-in and no zoom-out, her head the same size and in the same position in the frame as the head in <image1>, the same amount of background visible around her";

/** Node 666's string_a: both appends, each followed by a blank line. */
export const SWAP_APPENDS = REALISM_APPEND + "\n\n" + CAMERA_ANCHOR + "\n\n";

/** Node 666's delimiter: empty — the blank line that ends SWAP_APPENDS is the only separator. */
export const SWAP_DELIMITER = "";
