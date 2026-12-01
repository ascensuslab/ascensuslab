// The Aria carousel picture swap, shown on one real run (2026-11-30): carousel test 2, source 2 — the Trending carousel
// DgVo0cCiHSY (@sonostormy), slide 1. The recipe Bartolic locked on 30 Nov 2026: the reel recipe's words
// (src/lib/reels/prompts.ts, ARIA_LOOK) on a single picture — Neon describes it, Depth Anything V2, one Seedream 5.5 take.
// Every prompt, answer, setting and cost is the run's own, read from its log (runs.jsonl) and Atlas's prediction rows; the
// files are the originals on our storage. Neon's time was not logged, so total.minutes rounds the depth map (26 s), the
// swap (42 s) and Neon's usual half-minute to 2. Change the words around it (why, byHand, check, note) by hand, never the
// run's values.
import type { Tutorial } from "./types";

export const CAROUSEL_SWAP: Tutorial = {
  "id": "carousel-swap",
  "name": "Carousel picture swap",
  "example": {
    "reel": "DgVo0cCiHSY",
    "handle": "@sonostormy",
    "run": "carousel test 2, source 2",
    "date": "30 Nov 2026"
  },
  "source": {
    "kind": "image",
    "url": "https://storage.ascensuslab.com/trends/profiles/instagram_sonostormy/posts/DgVo0cCiHSY_1.jpg",
    "label": "The picture",
    "w": 1536,
    "h": 2048
  },
  "result": {
    "kind": "image",
    "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/carousel-tutorial/bed73e2f-swap-DgVo0cCiHSY.png",
    "label": "Her, in the picture (Seedream 5.5)",
    "w": 1776,
    "h": 2368
  },
  "refs": [
    {
      "kind": "image",
      "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/f8280387-01b-center-portrait-1.png",
      "label": "Face 01b",
      "w": 1612,
      "h": 2150
    },
    {
      "kind": "image",
      "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/151779fe-bust-grey.png",
      "label": "Bust, grey",
      "w": 2160,
      "h": 2880
    },
    {
      "kind": "image",
      "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/819684a4-body-circle-grey.png",
      "label": "Body, circle, grey",
      "w": 2160,
      "h": 2880
    }
  ],
  "steps": [
    {
      "key": "describe",
      "title": "Neon describes the picture",
      "model": {
        "name": "Gemini 4 Neon",
        "id": "google/gemini-4-neon",
        "provider": "OpenRouter"
      },
      "why": "Neon writes one paragraph that describes the picture with her look written in instead of the original woman's, and it becomes the middle of the swap prompt.",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/trends/profiles/instagram_sonostormy/posts/DgVo0cCiHSY_1.jpg",
          "label": "image · the picture",
          "w": 1536,
          "h": 2048
        }
      ],
      "prompt": "Look at this picture, a frame from a phone video of a woman. Write ONE paragraph (120 to 180 words) that describes this exact photo so an image model can recreate it from a depth map, but with a different woman in it. Describe precisely: the place and every visible object, wall and floor colours and materials, the light (direction, colour temperature, brightness, where shadows fall), the camera (phone selfie or held by someone, height, angle, how much of her is in frame), her pose, arms and hands, head angle and tilt, her facial expression (mouth, eyes, gaze, eyebrows), and her clothes (garments, colours, fabric, fit). Do NOT describe the original woman's face, hair colour or hairstyle, skin tone or body; instead write that she is a young adult woman in her early twenties with long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered. Reply with only the paragraph, no headings.",
      "settings": [
        {
          "name": "reasoning",
          "value": "on"
        },
        {
          "name": "sent",
          "value": "the picture as JPEG 1200×1600, then the prompt"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "Neon's description, word for word",
          "text": "A handheld phone photo taken by someone else at eye level, angled straight on, frames a young adult woman in her early twenties from the hips up in an underground parking garage. She has long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered. She wears a fitted dark gray leather strapless corset with silver studs along the neckline, front clasps, and hem, low-rise light-blue denim jeans, and an unzipped heather gray fleece hoodie slipping off both shoulders. Facing forward with her head tilted slightly right, she rests her right hand across her forehead while her left hand sits by her hip. Her expression is relaxed, with neutral eyebrows, softly closed lips, and eyes gazing directly at the camera. Behind her are a gray concrete floor, off-white concrete walls with a green stripe, a gray metal door, a utility box, and overhead pipes. Moderate, neutral overhead fluorescent lighting casts soft downward shadows under her chin and arms."
        }
      ],
      "byHand": "Studio, helper box › Prompt, Gemini 4 Neon, template \"Describe the frame, with her look\" (this prompt word for word, with no note): add the picture, Write the prompt.",
      "check": "The answer is one full paragraph; if it stops mid-sentence, run it again.",
      "usd": 0.062619,
      "note": "This test run did not log how long Neon took."
    },
    {
      "key": "depth",
      "title": "Depth map",
      "model": {
        "name": "Depth Anything V2",
        "id": "depth-anything/depth-anything-v2/depth-estimation",
        "provider": "Atlas"
      },
      "why": "A depth map of the picture (brighter = closer) lets the swap keep its pose, framing and place without copying the original woman.",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/trends/profiles/instagram_sonostormy/posts/DgVo0cCiHSY_1.jpg",
          "label": "image · the picture",
          "w": 1536,
          "h": 2048
        }
      ],
      "settings": [
        {
          "name": "image",
          "value": "the picture, nothing else"
        },
        {
          "name": "prompt",
          "value": "none (the model takes none)"
        }
      ],
      "outputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/carousel-tutorial/17d2be32-depth-DgVo0cCiHSY.png",
          "label": "The depth map",
          "w": 1536,
          "h": 2048
        }
      ],
      "byHand": "Studio, helper box › Depth, Depth Anything V2: the same picture, Make the depth map.",
      "usd": 0.002,
      "took": 25.9
    },
    {
      "key": "swap",
      "title": "The swap",
      "model": {
        "name": "Seedream 5.5 Edit",
        "id": "bytedance/seedream-v5.5/edit",
        "provider": "Atlas"
      },
      "why": "Seedream puts her into the picture: the depth map gives the pose and the place, the face picture her face, and the two grey pictures her body.",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/carousel-tutorial/17d2be32-depth-DgVo0cCiHSY.png",
          "label": "Image 1 · Depth map",
          "w": 1536,
          "h": 2048
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/f8280387-01b-center-portrait-1.png",
          "label": "Image 2 · Face 01b",
          "w": 1612,
          "h": 2150
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/151779fe-bust-grey.png",
          "label": "Image 3 · Bust, grey",
          "w": 2160,
          "h": 2880
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/819684a4-body-circle-grey.png",
          "label": "Image 4 · Body, circle, grey",
          "w": 2160,
          "h": 2880
        },
        {
          "kind": "text",
          "label": "The photo",
          "text": "from step 1"
        }
      ],
      "prompt": "Image 1 is a depth map of the photo to make (brighter = closer): she follows its pose, framing, camera angle and silhouette exactly, and the room follows its shapes. Image 2 is her face, 1 to 1, and the only face reference. Images 3 and 4 give only her body shape and her very large bust; the grey clothes in them are never worn and never appear, and the white circle only hides a face. Her hair is long, straight, sleek and dark black with a middle parting, no waves, no curls, never blond or light. The photo: A handheld phone photo taken by someone else at eye level, angled straight on, frames a young adult woman in her early twenties from the hips up in an underground parking garage. She has long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered. She wears a fitted dark gray leather strapless corset with silver studs along the neckline, front clasps, and hem, low-rise light-blue denim jeans, and an unzipped heather gray fleece hoodie slipping off both shoulders. Facing forward with her head tilted slightly right, she rests her right hand across her forehead while her left hand sits by her hip. Her expression is relaxed, with neutral eyebrows, softly closed lips, and eyes gazing directly at the camera. Behind her are a gray concrete floor, off-white concrete walls with a green stripe, a gray metal door, a utility box, and overhead pipes. Moderate, neutral overhead fluorescent lighting casts soft downward shadows under her chin and arms. She is an adult woman in her early twenties. Her chest is covered by her clothes, no cleavage. A real phone photo, no text.",
      "settings": [
        {
          "name": "size",
          "value": "1776*2368",
          "note": "3:4, Seedream's 2K, the picture's shape"
        },
        {
          "name": "output_format",
          "value": "png"
        },
        {
          "name": "reference_images",
          "value": "4, in this order"
        }
      ],
      "outputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/carousel-tutorial/bed73e2f-swap-DgVo0cCiHSY.png",
          "label": "The swap",
          "w": 1776,
          "h": 2368
        }
      ],
      "byHand": "Studio › Image, Seedream 5.5 (edit), pictures in this order: depth map, face, bust grey, body circle grey; one take.",
      "check": "Her face, her hair rule, the source's framing, no text.",
      "usd": 0.0536,
      "took": 41.7,
      "note": "Next: open Carousel with this swap as the photo to make the rest of the carousel."
    }
  ],
  "total": {
    "usd": 0.118219,
    "minutes": 2
  }
};
