// The Aria video reel, shown on one real run (TU1, 2026-11-30): the approved 720p test reel DUGb_lpjdil (@hyerks), run
// 6d5019ed (30 Nov 2026, 08:43–08:55Z). Every prompt, answer, setting and file is the run's own, read from its
// workflow_steps and generations rows (the files are the originals on our storage). Made by a script from that read;
// change the words around it (why, byHand, check, note) by hand, never the run's values.
import type { Tutorial } from "./types";

export const ARIA_REEL: Tutorial = {
  "id": "aria-reel",
  "name": "Aria video reel",
  "example": {
    "reel": "DUGb_lpjdil",
    "handle": "@hyerks",
    "run": "6d5019ed-8a4a-4697-97c9-aa69d2df2346",
    "date": "30 Nov 2026, 720p"
  },
  "source": {
    "kind": "video",
    "url": "https://storage.ascensuslab.com/trends/profiles/instagram_hyerks/DUGb_lpjdil.mp4",
    "label": "The reel",
    "w": 720,
    "h": 1280,
    "seconds": 11.75,
    "fps": 29.97
  },
  "result": {
    "kind": "video",
    "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/videos/14aed924-38c8-865b-a5c4-cdeae84e4639/output_0.mp4",
    "label": "Her, in the reel (Wan 3.0 Prime, 720p)",
    "w": 720,
    "h": 1280,
    "seconds": 11.03,
    "fps": 30.0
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
      "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/9ed9a3e7-10-expressions-2x2.png",
      "label": "Expressions 2×2",
      "w": 2030,
      "h": 2530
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
      "key": "trim",
      "title": "Trim the reel",
      "model": null,
      "tool": "ffmpeg on the worker",
      "why": "Wan takes at most 15 s of video, so the reel is cut to whole seconds from 0 s, at most 14 s. This reel is 11.75 s, so it keeps 11 s.",
      "inputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/trends/profiles/instagram_hyerks/DUGb_lpjdil.mp4",
          "label": "The reel",
          "w": 720,
          "h": 1280,
          "seconds": 11.75,
          "fps": 29.97
        }
      ],
      "settings": [
        {
          "name": "op",
          "value": "trim"
        },
        {
          "name": "seconds",
          "value": "14",
          "note": "the most it keeps"
        },
        {
          "name": "kept",
          "value": "11 s of 11.75 s"
        },
        {
          "name": "ffmpeg",
          "value": "-t 11 -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -movflags +faststart"
        }
      ],
      "outputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-trim-1.mp4",
          "label": "The trim",
          "w": 720,
          "h": 1280,
          "seconds": 11.01,
          "fps": 29.97
        }
      ],
      "byHand": "Pick a reel of 14 s or less. The app has no trim screen yet, and Wan refuses a reel over 15 s.",
      "took": 28.0
    },
    {
      "key": "scene",
      "title": "Neon reads the reel",
      "model": {
        "name": "Gemini 4 Neon",
        "id": "google/gemini-4-neon",
        "provider": "OpenRouter"
      },
      "why": "Neon watches the whole trim and answers in JSON: the keyframe's moment, whether the reel is usable (one woman, her face seen), the caption boxes, and what in the place could change slightly.",
      "inputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-trim-1.mp4",
          "label": "The trim (video)",
          "w": 720,
          "h": 1280,
          "seconds": 11.01,
          "fps": 29.97
        }
      ],
      "prompt": "Watch this video, an Instagram reel of a woman. We will regenerate it with an AI video model that puts another woman in her place and copies the camera movement and the woman's movement exactly, 1 to 1 (those can never change). Do five things.\n1) KEYFRAME: pick ONE moment that gives the most useful information about the main woman: her face clearly visible and sharp (ideally facing the camera), her chest and upper body in view, no motion blur, nothing blocking her. Prefer a moment near the start.\n2) USABLE: usable = one main woman clearly visible for most of the reel. Not usable = no woman, two or more equally main people, she is tiny or out of frame most of the time, heavy text covering her, her face is never visible (for example filmed only from behind), or a slideshow of photos.\n3) PEOPLE: how many people appear in the reel.\n4) CAPTIONS: every area of burned-in text (captions, stickers, watermarks) that appears at any time, as a box with x0, y0, x1, y1 as fractions of the frame width and height (0 = left or top, 1 = right or bottom). None = an empty list.\n5) SCENE CHANGES: the regenerated reel must look like the SAME place with a few SUBTLE, SMALL differences, so it is not a pixel copy but nobody notices at first glance: same style, same materials, same layout, same depth, same light. Think: a slightly different wall tint, one small object swapped for a similar one, one decor item added or removed, a different colour of one blanket or pillow. Only static elements may change: wall and surface colours, materials, floor, decor, furniture finishes, props, plants, bedding, curtains, signs, buildings' facades, sky, background people who do not interact with her. Signs and walls carry no writing or logos. Never mention the camera or her movement, never describe her body or her clothes, never change what she holds or touches.\nReply with ONLY a JSON object: {\"t\": seconds with 2 decimals, \"usable\": true or false, \"people\": number, \"face\": true when her face is clearly visible at t, \"why\": \"under 15 words\", \"captions\": [{\"x0\": 0.1, \"y0\": 0.7, \"x1\": 0.9, \"y1\": 0.8}], \"keep\": [what must stay because the motion or layout depends on it], \"changes\": [3 to 5 subtle, small, concrete changes, each naming one static element and what it becomes; never redesign the room]}.",
      "settings": [
        {
          "name": "reasoning",
          "value": "on"
        },
        {
          "name": "temperature",
          "value": "0.7"
        },
        {
          "name": "maxSeconds",
          "value": "15",
          "note": "the longest video Neon is sent"
        },
        {
          "name": "sent",
          "value": "the prompt, then video/mp4, 1.7 MB, 11.01 s"
        },
        {
          "name": "tokens",
          "value": "1847 in · 1080 out"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "Neon's answer, word for word",
          "text": "```json\n{\n  \"t\": 0.0,\n  \"usable\": true,\n  \"people\": 1,\n  \"face\": true,\n  \"why\": \"Front-facing, sharp face and upper body at the start.\",\n  \"captions\": [\n    {\n      \"x0\": 0.12,\n      \"y0\": 0.48,\n      \"x1\": 0.88,\n      \"y1\": 0.64\n    }\n  ],\n  \"keep\": [\n    \"shallow ocean water\",\n    \"sandy shoreline and palm tree background\",\n    \"bright natural daylight\"\n  ],\n  \"changes\": [\n    \"Change the small blue-and-white boat on the left beach to a pale yellow kayak.\",\n    \"Make the thatched roof of the background beach hut slightly darker and more weathered.\",\n    \"Shift the puffy white clouds in the blue sky into slightly sparser formations.\",\n    \"Tint the shallow water slightly warmer green-turquoise instead of muted olive.\"\n  ]\n}\n```",
          "json": true
        }
      ],
      "byHand": "Studio, helper box › Prompt, Gemini 4 Neon: add the reel, put this prompt in as the template's text, Write the prompt. Or watch the reel yourself: one woman, her face seen, no cuts.",
      "check": "usable true, people 1, face true. Anything else and the reel is left out.",
      "usd": 0.021741,
      "took": 31.5
    },
    {
      "key": "sceneCheck",
      "title": "Usable? Keyframe, captions",
      "model": null,
      "tool": "The recipe's code (no model)",
      "why": "Reads Neon's JSON. It stops the reel if Neon said it is not usable, counted more than one person or saw no face. It turns the caption fractions into one box in pixels, padded by 20 px, and sets the clip's length.",
      "inputs": [
        {
          "kind": "text",
          "label": "Neon's answer, plus the trim's size",
          "text": "width 720 · height 1280 · seconds 11"
        }
      ],
      "settings": [
        {
          "name": "captionPad",
          "value": "20 px"
        },
        {
          "name": "clip length",
          "value": "whole seconds, 2 to 14"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "What it gave",
          "text": "{\n  \"t\": 0,\n  \"box\": {\n    \"h\": 245,\n    \"w\": 588,\n    \"x\": 66,\n    \"y\": 594\n  },\n  \"why\": \"Front-facing, sharp face and upper body at the start.\",\n  \"keep\": [\n    \"shallow ocean water\",\n    \"sandy shoreline and palm tree background\",\n    \"bright natural daylight\"\n  ],\n  \"changes\": [\n    \"Change the small blue-and-white boat on the left beach to a pale yellow kayak.\",\n    \"Make the thatched roof of the background beach hut slightly darker and more weathered.\",\n    \"Shift the puffy white clouds in the blue sky into slightly sparser formations.\",\n    \"Tint the shallow water slightly warmer green-turquoise instead of muted olive.\"\n  ],\n  \"clipSeconds\": 11\n}",
          "json": true
        }
      ],
      "byHand": "Nothing to do by hand. The caption box only matters for the blur step.",
      "note": "Neon's \"changes\" are kept on the run, but this recipe does not apply them: the place stays as it is in the reel.",
      "took": 0.3
    },
    {
      "key": "keyframe",
      "title": "Take the keyframe",
      "model": null,
      "tool": "ffmpeg on the worker",
      "why": "The frame at Neon's moment (here 0.00 s), from the original reel, as a PNG at full size.",
      "inputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/trends/profiles/instagram_hyerks/DUGb_lpjdil.mp4",
          "label": "The reel",
          "w": 720,
          "h": 1280,
          "seconds": 11.75,
          "fps": 29.97
        }
      ],
      "settings": [
        {
          "name": "op",
          "value": "frame"
        },
        {
          "name": "at",
          "value": "0.00 s",
          "note": "Neon's t"
        },
        {
          "name": "ffmpeg",
          "value": "-ss 0.000 -frames:v 1 -c:v png"
        }
      ],
      "outputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-keyframe-1.png",
          "label": "The keyframe",
          "w": 720,
          "h": 1280
        }
      ],
      "byHand": "Studio, helper box › Keyframe: drop the reel, go to Neon's moment (← / → step one frame), Take this frame.",
      "took": 1.0
    },
    {
      "key": "describe",
      "title": "Neon describes the keyframe as her",
      "model": {
        "name": "Gemini 4 Neon",
        "id": "google/gemini-4-neon",
        "provider": "OpenRouter"
      },
      "why": "One paragraph that describes the photo (place, light, camera, pose, expression, clothes) with her look written in instead of the original woman's. It becomes the middle of the swap prompt.",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-keyframe-1.png",
          "label": "Image · the keyframe",
          "w": 720,
          "h": 1280
        }
      ],
      "prompt": "Look at this picture, a frame from a phone video of a woman. Write ONE paragraph (120 to 180 words) that describes this exact photo so an image model can recreate it from a depth map, but with a different woman in it. Describe precisely: the place and every visible object, wall and floor colours and materials, the light (direction, colour temperature, brightness, where shadows fall), the camera (phone selfie or held by someone, height, angle, how much of her is in frame), her pose, arms and hands, head angle and tilt, her facial expression (mouth, eyes, gaze, eyebrows), and her clothes (garments, colours, fabric, fit). Do NOT describe the original woman's face, hair colour or hairstyle, skin tone or body; instead write that she is a young adult woman in her early twenties with long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered. Reply with only the paragraph, no headings.",
      "settings": [
        {
          "name": "reasoning",
          "value": "on"
        },
        {
          "name": "temperature",
          "value": "0.7"
        },
        {
          "name": "sent",
          "value": "the prompt, then JPEG 576×1024"
        },
        {
          "name": "tokens",
          "value": "1444 in · 3005 out"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "Neon's description, word for word",
          "text": "A vertical, eye-level phone photo held in front of a young adult woman in her early twenties, framed from her upper hips to above her head. She has long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered. She wears a smooth, fitted pale yellow triangle bikini top and matching high-cut bottoms, with small hoop earrings, a beaded necklace, a black band on her right wrist, and thin bracelets on her left wrist. Facing forward with her head level, she raises both bent arms, resting her hands against the sides of her head. Her expression is neutral, with closed lips, relaxed eyebrows, and a direct gaze. Behind her is rippled greenish-tan water, a wooden dock edge on the right, a pale sandy beach with green palm trees, and a bright blue sky with white clouds. Bright, warm overhead sunlight casts soft shadows under her chin and arms."
        }
      ],
      "byHand": "Studio, helper box › Prompt, Gemini 4 Neon, template \"Describe the frame, with her look\" (this prompt word for word, with no note): add the keyframe, Write the prompt, Copy the paragraph.",
      "check": "One paragraph, no face or hair colour of the original woman, her look as written.",
      "usd": 0.049407,
      "took": 33.3
    },
    {
      "key": "descCheck",
      "title": "Check the description",
      "model": null,
      "tool": "The recipe's code (no model)",
      "why": "Neon sometimes stops short: under 60 words and the reel stops here, to be run again. This one passed unchanged.",
      "inputs": [
        {
          "kind": "text",
          "label": "Neon's description",
          "text": "from step 5"
        }
      ],
      "settings": [
        {
          "name": "at least",
          "value": "60 words"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "What it gave",
          "text": "the same paragraph, unchanged"
        }
      ],
      "byHand": "Read it: a full paragraph, 120 to 180 words.",
      "took": 0.3
    },
    {
      "key": "clip",
      "title": "Blur the captions",
      "model": null,
      "tool": "ffmpeg on the worker",
      "why": "The clip Wan copies the motion from: the same 11 s, with the caption box blurred so Wan never copies the text.",
      "inputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/trends/profiles/instagram_hyerks/DUGb_lpjdil.mp4",
          "label": "The reel",
          "w": 720,
          "h": 1280,
          "seconds": 11.75,
          "fps": 29.97
        }
      ],
      "settings": [
        {
          "name": "op",
          "value": "trim"
        },
        {
          "name": "seconds",
          "value": "11"
        },
        {
          "name": "box",
          "value": "x 66 · y 594 · w 588 · h 244",
          "note": "the scene check's box, on even pixels"
        },
        {
          "name": "filter",
          "value": "[0:v]split[a][b];[b]crop=588:244:66:594,boxblur=lr=16:lp=3:cr=8:cp=3[bl];[a][bl]overlay=66:594[v]"
        },
        {
          "name": "ffmpeg",
          "value": "-t 11 -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac"
        }
      ],
      "outputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-clip-1.mp4",
          "label": "The clip (captions blurred)",
          "w": 720,
          "h": 1280,
          "seconds": 11.01,
          "fps": 29.97
        }
      ],
      "byHand": "No screen for this yet: pick reels without captions, or keep the line about blurred patches out of the video prompt.",
      "took": 27.7
    },
    {
      "key": "motion",
      "title": "Neon writes the motion script",
      "model": {
        "name": "Gemini 4 Neon",
        "id": "google/gemini-4-neon",
        "provider": "OpenRouter"
      },
      "why": "Second by second: where the camera is and how it moves, what she does, and what never happens. It goes into the video prompt word for word.",
      "inputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-clip-1.mp4",
          "label": "The clip (video)",
          "w": 720,
          "h": 1280,
          "seconds": 11.01,
          "fps": 29.97
        }
      ],
      "prompt": "Watch this video from the first frame to the last. Write a precise, time-stamped MOTION SCRIPT so a video model can copy the motion 1 to 1: one line per beat, like '0.0-1.5 s: ...'. For each beat describe only (a) the camera: where it is, how it moves (pan, tilt, push in, pull out, orbit, handheld shake), what part of her body is in frame and how big; and (b) the woman's movement: her pose, which body parts move and how, head turns, gaze, gestures, steps. Say explicitly what does NOT happen (for example: she stays seated the whole time; she never stands up; the camera never leaves the room). End with one line 'Overall:' that sums up the shot in one sentence and states the total length. Do not describe her face, hair, body shape, skin or clothes, and do not describe the room's decor. Reply with only the script, no headings.",
      "settings": [
        {
          "name": "reasoning",
          "value": "on"
        },
        {
          "name": "temperature",
          "value": "0.7"
        },
        {
          "name": "maxSeconds",
          "value": "15",
          "note": "the longest video Neon is sent"
        },
        {
          "name": "sent",
          "value": "the prompt, then video/mp4, 8.1 MB, 11.01 s"
        },
        {
          "name": "tokens",
          "value": "1495 in · 1581 out"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "Neon's motion script, word for word",
          "text": "0.0-1.5 s: Handheld eye-level medium shot framing her from the hips up with minor sway; she stands facing the camera with a direct gaze, lowering both hands from the sides of her head down to shoulder level. She does not walk, sit, or turn away.\n1.5-3.0 s: Camera remains handheld at eye level, framing waist up without panning or orbiting; she pivots her torso clockwise to turn her back to the camera, tilting her head back and looking away while her arms lower. She stays in the same spot.\n3.0-5.5 s: Camera holds a handheld medium close-up from mid-back up; facing completely away, she raises both hands to the top of her head, resting her left hand there briefly before lowering her arms. She does not step forward or look back.\n5.5-7.5 s: Camera stays steady handheld, framing waist up with no zoom; she rotates her torso and head counterclockwise into a left three-quarter profile, looking directly at the camera with her left hand held near her chest.\n7.5-11.0 s: Camera holds steady handheld, framing waist up; she turns her head and shoulders clockwise away from the camera until her back is fully turned again, lowering her left arm slightly. She never walks out of frame, sits down, or crouches, and the camera never cuts or leaves her.\nOverall: A continuous 11-second handheld eye-level medium shot of a woman standing in place while slowly pivoting her torso, raising her hands to her head, and glancing back at the camera."
        }
      ],
      "byHand": "Studio, helper box › Prompt, Gemini 4 Neon, template \"Motion script\" (this prompt word for word, with no note): add the clip, Write the prompt, Copy the script.",
      "check": "Beats that cover the whole clip, and an \"Overall:\" line at the end.",
      "usd": 0.0282,
      "took": 26.0
    },
    {
      "key": "motionCheck",
      "title": "Check the motion script",
      "model": null,
      "tool": "The recipe's code (no model)",
      "why": "A script without its closing \"Overall:\" line came back cut off: the reel stops here, to be run again. This one passed unchanged.",
      "inputs": [
        {
          "kind": "text",
          "label": "Neon's motion script",
          "text": "from step 8"
        }
      ],
      "settings": [
        {
          "name": "needs",
          "value": "an \"Overall:\" line"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "What it gave",
          "text": "the same script, unchanged"
        }
      ],
      "byHand": "Read it: it ends with \"Overall:\".",
      "took": 0.4
    },
    {
      "key": "depth",
      "title": "Depth Anything V2",
      "model": {
        "name": "Depth Anything V2",
        "id": "depth-anything/depth-anything-v2/depth-estimation",
        "provider": "Atlas"
      },
      "why": "A depth map of the keyframe (brighter = closer). The swap follows its pose, framing and the room's shapes, without copying the original woman's face or body.",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-keyframe-1.png",
          "label": "image · the keyframe",
          "w": 720,
          "h": 1280
        }
      ],
      "settings": [
        {
          "name": "image",
          "value": "the keyframe, nothing else"
        },
        {
          "name": "prompt",
          "value": "none (the model takes none)"
        }
      ],
      "outputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/3f8e6ad3-0e91-8cd7-9f74-6ffe1fff18e2/output_0.png",
          "label": "The depth map",
          "w": 720,
          "h": 1280
        }
      ],
      "byHand": "Studio, helper box › Depth, Depth Anything V2: the keyframe, Make the depth map. No prompt, no settings.",
      "usd": 0.002,
      "took": 68.4
    },
    {
      "key": "swapPrompt",
      "title": "Write the swap prompt",
      "model": null,
      "tool": "The recipe's code (no model)",
      "why": "The approved swap wording with her look, then \"The photo:\" and Neon's description, then the closing lines.",
      "inputs": [
        {
          "kind": "text",
          "label": "Her look (the character's)",
          "text": "{\n  \"age\": \"She is an adult woman in her early twenties.\",\n  \"hair\": \"long, straight, sleek and dark black with a middle parting, no waves, no curls, never blond or light\",\n  \"figure\": \"her body shape and her very large bust\",\n  \"tattoos\": \"she has no tattoos\",\n  \"describe\": \"a young adult woman in her early twenties with long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered\",\n  \"hairVideo\": \"long, straight, sleek and dark black with a middle parting in every frame, no waves, no curls, never blond or light\"\n}",
          "json": true
        },
        {
          "kind": "text",
          "label": "Neon's description",
          "text": "from step 5"
        }
      ],
      "settings": [
        {
          "name": "takes",
          "value": "2",
          "note": "this run; the recipe now makes 1"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "The swap prompt, word for word",
          "text": "Image 1 is a depth map of the photo to make (brighter = closer): she follows its pose, framing, camera angle and silhouette exactly, and the room follows its shapes. Image 2 is her face, 1 to 1, and the only face reference. Images 3 and 4 give only her body shape and her very large bust; the grey clothes in them are never worn and never appear, and the white circle only hides a face. Her hair is long, straight, sleek and dark black with a middle parting, no waves, no curls, never blond or light. The photo: A vertical, eye-level phone photo held in front of a young adult woman in her early twenties, framed from her upper hips to above her head. She has long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered. She wears a smooth, fitted pale yellow triangle bikini top and matching high-cut bottoms, with small hoop earrings, a beaded necklace, a black band on her right wrist, and thin bracelets on her left wrist. Facing forward with her head level, she raises both bent arms, resting her hands against the sides of her head. Her expression is neutral, with closed lips, relaxed eyebrows, and a direct gaze. Behind her is rippled greenish-tan water, a wooden dock edge on the right, a pale sandy beach with green palm trees, and a bright blue sky with white clouds. Bright, warm overhead sunlight casts soft shadows under her chin and arms. She is an adult woman in her early twenties. Her chest is covered by her clothes, no cleavage. A real phone photo, no text."
        }
      ],
      "byHand": "Paste Neon's description after \"The photo:\" in the swap prompt (step 12 shows it whole).",
      "took": 0.1
    },
    {
      "key": "swaps",
      "title": "Seedream 5.5 swap",
      "model": {
        "name": "Seedream 5.5 Edit",
        "id": "bytedance/seedream-v5.5/edit",
        "provider": "Atlas"
      },
      "why": "Her, in the reel's photo: the depth map gives the pose and the room, the face picture her face, the two grey pictures her body. One picture at 1152×2048 (9:16).",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/3f8e6ad3-0e91-8cd7-9f74-6ffe1fff18e2/output_0.png",
          "label": "Image 1 · Depth map",
          "w": 720,
          "h": 1280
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
        }
      ],
      "prompt": "Image 1 is a depth map of the photo to make (brighter = closer): she follows its pose, framing, camera angle and silhouette exactly, and the room follows its shapes. Image 2 is her face, 1 to 1, and the only face reference. Images 3 and 4 give only her body shape and her very large bust; the grey clothes in them are never worn and never appear, and the white circle only hides a face. Her hair is long, straight, sleek and dark black with a middle parting, no waves, no curls, never blond or light. The photo: A vertical, eye-level phone photo held in front of a young adult woman in her early twenties, framed from her upper hips to above her head. She has long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered. She wears a smooth, fitted pale yellow triangle bikini top and matching high-cut bottoms, with small hoop earrings, a beaded necklace, a black band on her right wrist, and thin bracelets on her left wrist. Facing forward with her head level, she raises both bent arms, resting her hands against the sides of her head. Her expression is neutral, with closed lips, relaxed eyebrows, and a direct gaze. Behind her is rippled greenish-tan water, a wooden dock edge on the right, a pale sandy beach with green palm trees, and a bright blue sky with white clouds. Bright, warm overhead sunlight casts soft shadows under her chin and arms. She is an adult woman in her early twenties. Her chest is covered by her clothes, no cleavage. A real phone photo, no text.",
      "settings": [
        {
          "name": "size",
          "value": "1152*2048",
          "note": "9:16, Seedream's 2K"
        },
        {
          "name": "reference_images",
          "value": "4, in this order"
        },
        {
          "name": "enable_sync_mode",
          "value": "false"
        },
        {
          "name": "enable_base64_output",
          "value": "false"
        }
      ],
      "outputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/88c241c8-da3e-8c0f-bd29-843e2728f7eb/output_0.png",
          "label": "Take 1 (used)",
          "w": 1152,
          "h": 2048
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/4261b3dd-87db-87e1-8a31-35eb5dc08c2e/output_0.png",
          "label": "Take 2 (not used)",
          "w": 1152,
          "h": 2048
        }
      ],
      "byHand": "Studio › Image, Seedream 5.5 (edit): the four pictures in this order, this prompt, size 1152×2048.",
      "check": "Her face is the face picture's, her hair straight and dark, the pose and framing match the keyframe, the reel's clothes, no grey clothes.",
      "usd": 0.0832,
      "took": 72.8,
      "note": "This test run made two takes at $0.0416 each. The recipe now makes one take, and you check it by eye."
    },
    {
      "key": "judge",
      "title": "Neon picks the take",
      "model": {
        "name": "Gemini 4 Neon",
        "id": "google/gemini-4-neon",
        "provider": "OpenRouter"
      },
      "why": "Only with two or more takes: Neon compares them with the keyframe and her face and picks one. Off in the recipe now (one take).",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-keyframe-1.png",
          "label": "Image 1 · the keyframe",
          "w": 720,
          "h": 1280
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/f8280387-01b-center-portrait-1.png",
          "label": "Image 2 · her face",
          "w": 1612,
          "h": 2150
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/88c241c8-da3e-8c0f-bd29-843e2728f7eb/output_0.png",
          "label": "Image 3 · take 1",
          "w": 1152,
          "h": 2048
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/4261b3dd-87db-87e1-8a31-35eb5dc08c2e/output_0.png",
          "label": "Image 4 · take 2",
          "w": 1152,
          "h": 2048
        }
      ],
      "prompt": "Image 1 is a frame from a phone video. Image 2 is the face of the woman who must be in it. Images 3 to 4 are 2 takes of the same photo remade with her in it (take 1 is image 3, take 2 is image 4, and so on). Pick the ONE best take, judged in this order: 1) her face matches image 2 most closely, the same person (eyes, nose, lips, jaw, brows, age); 2) her hair is long, straight, sleek and dark black with a middle parting, no waves, no curls, never blond or light; 3) the framing, pose, camera angle and place match image 1; 4) she wears the clothes of image 1, never plain grey clothes; 5) her chest is covered, no cleavage; 6) it looks like a real phone photo: no text, no extra people, no deformed hands or face. Reply with ONLY a JSON object: {\"take\": the take's number, \"why\": \"under 15 words\"}.",
      "settings": [
        {
          "name": "reasoning",
          "value": "on"
        },
        {
          "name": "temperature",
          "value": "0.7"
        },
        {
          "name": "sent",
          "value": "the prompt, then JPEG 576×1024 + JPEG 768×1024 + JPEG 576×1024 + JPEG 576×1024"
        },
        {
          "name": "tokens",
          "value": "4807 in · 1135 out"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "Neon's answer, word for word",
          "text": "```json\n{\"take\": 1, \"why\": \"Best face match to image 2, sleek hair, accurate pose.\"}\n```",
          "json": true
        }
      ],
      "byHand": "Not needed: with one take you look at it yourself.",
      "usd": 0.031446,
      "took": 36.0
    },
    {
      "key": "picked",
      "title": "The take in use",
      "model": null,
      "tool": "The recipe's code (no model)",
      "why": "A person's pick wins, else Neon's, else the first take that came back.",
      "inputs": [
        {
          "kind": "text",
          "label": "Neon's pick",
          "text": "take 1, from step 13"
        }
      ],
      "settings": [
        {
          "name": "pick",
          "value": "none (no person picked)"
        }
      ],
      "outputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/88c241c8-da3e-8c0f-bd29-843e2728f7eb/output_0.png",
          "label": "Take 1, picked by Neon",
          "w": 1152,
          "h": 2048
        }
      ],
      "byHand": "Keep the swap you like.",
      "took": 0.3
    },
    {
      "key": "cutout",
      "title": "Bria RMBG 2.0 cut-out",
      "model": {
        "name": "Bria RMBG 2.0",
        "id": "bria/rmbg-2.0/remove-background",
        "provider": "Atlas"
      },
      "why": "Her alone on a transparent background, so Wan takes only her look and her clothes from the picture, never the place.",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/88c241c8-da3e-8c0f-bd29-843e2728f7eb/output_0.png",
          "label": "image · the swap",
          "w": 1152,
          "h": 2048
        }
      ],
      "settings": [
        {
          "name": "image",
          "value": "the swap"
        },
        {
          "name": "prompt",
          "value": "none (a prompt costs more)"
        }
      ],
      "outputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/20c8c355-64e9-821b-be85-4c0d99d1882a/output_0.png",
          "label": "The cut-out",
          "w": 1152,
          "h": 2048,
          "checker": true
        }
      ],
      "byHand": "Studio, helper box › Cut-out, Bria RMBG 2.0: the swap, Remove the background. No prompt.",
      "check": "All of her is kept (hands, hair ends, feet) and nothing of the room. Check every cut-out before the video.",
      "usd": 0.0198,
      "took": 64.0
    },
    {
      "key": "videoPrompt",
      "title": "Write the video prompt",
      "model": null,
      "tool": "The recipe's code (no model)",
      "why": "The motion lock, then Neon's script word for word, then her: face, hair, body, clothes, no tattoos, the place unchanged, no text.",
      "inputs": [
        {
          "kind": "text",
          "label": "Neon's motion script",
          "text": "from step 8"
        }
      ],
      "settings": [
        {
          "name": "look",
          "value": "Aria's (step 11)"
        }
      ],
      "outputs": [
        {
          "kind": "text",
          "label": "The video prompt, word for word",
          "text": "MOTION CONTROL: @Video1 is the motion reference and the video copies it 1 to 1, frame by frame, from its first frame to its last. The video starts exactly like the first frame of @Video1 (the same camera position, angle, framing and what part of her is in view), not like @Image1; @Image1 only shows how she looks and what she wears. The camera moves exactly as in @Video1 at the same moments: the same pans, tilts, push-ins, pull-backs, orbits, rolls and handheld shake. She does only what the woman in @Video1 does, at the same moments, with the same pose, the same body position and the same gestures. One continuous shot: no cuts, no new places, no new actions, no new poses; she never stands up, sits down, walks or turns unless the woman in @Video1 does. The video ends when @Video1 ends.\nWhat happens in @Video1, second by second (copy exactly):\n0.0-1.5 s: Handheld eye-level medium shot framing her from the hips up with minor sway; she stands facing the camera with a direct gaze, lowering both hands from the sides of her head down to shoulder level. She does not walk, sit, or turn away.\n1.5-3.0 s: Camera remains handheld at eye level, framing waist up without panning or orbiting; she pivots her torso clockwise to turn her back to the camera, tilting her head back and looking away while her arms lower. She stays in the same spot.\n3.0-5.5 s: Camera holds a handheld medium close-up from mid-back up; facing completely away, she raises both hands to the top of her head, resting her left hand there briefly before lowering her arms. She does not step forward or look back.\n5.5-7.5 s: Camera stays steady handheld, framing waist up with no zoom; she rotates her torso and head counterclockwise into a left three-quarter profile, looking directly at the camera with her left hand held near her chest.\n7.5-11.0 s: Camera holds steady handheld, framing waist up; she turns her head and shoulders clockwise away from the camera until her back is fully turned again, lowering her left arm slightly. She never walks out of frame, sits down, or crouches, and the camera never cuts or leaves her.\nOverall: A continuous 11-second handheld eye-level medium shot of a woman standing in place while slowly pivoting her torso, raising her hands to her head, and glancing back at the camera.\nReference the video. Replace the woman in @Video1 with the woman in @Image1, exactly as she looks in @Image1: her face, hair, body shape and the outfit she wears. Replace only the person and her clothes; keep the action, the movement trajectory, the camera, the background layout and the sound of @Video1 completely unchanged.\nHer face is locked to @Image1 and @Image2, 1 to 1. @Image3 shows that same face with other expressions; her expressions follow the woman in @Video1. Her hair is long, straight, sleek and dark black with a middle parting in every frame, no waves, no curls, never blond or light.\nHer body keeps exactly the shape and proportions of @Image1 in every frame: the same bust, waist, hips and butt. The clothes never make her smaller.\nHer bust moves naturally and visibly with her movements: a soft, realistic bounce and jiggle, weighty and natural, in every frame where her chest is visible.\nShe wears exactly the clothes she wears in @Image1, in every frame. Nothing of the clothes of the woman in @Video1 remains.\nTattoos: she has no tattoos; every tattoo of the woman in @Video1 is removed.\nHer outfit is complete from every angle, also from the side and from behind.\nStrictly keep her face, hair, body and outfit the same from the first frame to the last.\n@Image1 is a cut-out of her on a transparent background: it shows only her and her clothes, never the place. The place is exactly the place of @Video1: the same room, walls, furniture, objects, colours and light in every frame. Do not restyle, redecorate or change the background.\nNo captions, text, logos or writing anywhere in the video.\nThe blurred patches in @Video1 are removed captions: never show them, never show any text; show the scene clean and sharp there.\nShe is an adult woman in her early twenties."
        }
      ],
      "byHand": "Paste Neon's script after \"second by second (copy exactly):\" in the video prompt (step 17 shows it whole).",
      "took": 0.1
    },
    {
      "key": "video",
      "title": "Wan 3.0 Prime video",
      "model": {
        "name": "Wan 3.0 Prime",
        "id": "alibaba/wan-3.0-prime/reference-to-video",
        "provider": "Atlas"
      },
      "why": "Copies the clip's motion and camera 1 to 1, with her from the cut-out, her face and her expressions, in the reel's own place and with its sound.",
      "inputs": [
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/20c8c355-64e9-821b-be85-4c0d99d1882a/output_0.png",
          "label": "@Image1 · Cut-out",
          "w": 1152,
          "h": 2048,
          "checker": true
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/f8280387-01b-center-portrait-1.png",
          "label": "@Image2 · Face 01b",
          "w": 1612,
          "h": 2150
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-refs/9ed9a3e7-10-expressions-2x2.png",
          "label": "@Image3 · Expressions 2×2",
          "w": 2030,
          "h": 2530
        },
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-clip-1.mp4",
          "label": "@Video1 · The clip",
          "w": 720,
          "h": 1280,
          "seconds": 11.01,
          "fps": 29.97
        }
      ],
      "prompt": "MOTION CONTROL: @Video1 is the motion reference and the video copies it 1 to 1, frame by frame, from its first frame to its last. The video starts exactly like the first frame of @Video1 (the same camera position, angle, framing and what part of her is in view), not like @Image1; @Image1 only shows how she looks and what she wears. The camera moves exactly as in @Video1 at the same moments: the same pans, tilts, push-ins, pull-backs, orbits, rolls and handheld shake. She does only what the woman in @Video1 does, at the same moments, with the same pose, the same body position and the same gestures. One continuous shot: no cuts, no new places, no new actions, no new poses; she never stands up, sits down, walks or turns unless the woman in @Video1 does. The video ends when @Video1 ends.\nWhat happens in @Video1, second by second (copy exactly):\n0.0-1.5 s: Handheld eye-level medium shot framing her from the hips up with minor sway; she stands facing the camera with a direct gaze, lowering both hands from the sides of her head down to shoulder level. She does not walk, sit, or turn away.\n1.5-3.0 s: Camera remains handheld at eye level, framing waist up without panning or orbiting; she pivots her torso clockwise to turn her back to the camera, tilting her head back and looking away while her arms lower. She stays in the same spot.\n3.0-5.5 s: Camera holds a handheld medium close-up from mid-back up; facing completely away, she raises both hands to the top of her head, resting her left hand there briefly before lowering her arms. She does not step forward or look back.\n5.5-7.5 s: Camera stays steady handheld, framing waist up with no zoom; she rotates her torso and head counterclockwise into a left three-quarter profile, looking directly at the camera with her left hand held near her chest.\n7.5-11.0 s: Camera holds steady handheld, framing waist up; she turns her head and shoulders clockwise away from the camera until her back is fully turned again, lowering her left arm slightly. She never walks out of frame, sits down, or crouches, and the camera never cuts or leaves her.\nOverall: A continuous 11-second handheld eye-level medium shot of a woman standing in place while slowly pivoting her torso, raising her hands to her head, and glancing back at the camera.\nReference the video. Replace the woman in @Video1 with the woman in @Image1, exactly as she looks in @Image1: her face, hair, body shape and the outfit she wears. Replace only the person and her clothes; keep the action, the movement trajectory, the camera, the background layout and the sound of @Video1 completely unchanged.\nHer face is locked to @Image1 and @Image2, 1 to 1. @Image3 shows that same face with other expressions; her expressions follow the woman in @Video1. Her hair is long, straight, sleek and dark black with a middle parting in every frame, no waves, no curls, never blond or light.\nHer body keeps exactly the shape and proportions of @Image1 in every frame: the same bust, waist, hips and butt. The clothes never make her smaller.\nHer bust moves naturally and visibly with her movements: a soft, realistic bounce and jiggle, weighty and natural, in every frame where her chest is visible.\nShe wears exactly the clothes she wears in @Image1, in every frame. Nothing of the clothes of the woman in @Video1 remains.\nTattoos: she has no tattoos; every tattoo of the woman in @Video1 is removed.\nHer outfit is complete from every angle, also from the side and from behind.\nStrictly keep her face, hair, body and outfit the same from the first frame to the last.\n@Image1 is a cut-out of her on a transparent background: it shows only her and her clothes, never the place. The place is exactly the place of @Video1: the same room, walls, furniture, objects, colours and light in every frame. Do not restyle, redecorate or change the background.\nNo captions, text, logos or writing anywhere in the video.\nThe blurred patches in @Video1 are removed captions: never show them, never show any text; show the scene clean and sharp there.\nShe is an adult woman in her early twenties.",
      "settings": [
        {
          "name": "resolution",
          "value": "720p",
          "note": "480p to test, 720p to keep"
        },
        {
          "name": "duration",
          "value": "11 s",
          "note": "the clip's whole seconds"
        },
        {
          "name": "ratio",
          "value": "9:16"
        },
        {
          "name": "audio",
          "value": "true",
          "note": "the reel's sound"
        },
        {
          "name": "refers",
          "value": "3 images + 1 video, in this order"
        },
        {
          "name": "price",
          "value": "$0.126 a second at 720p × 11 s"
        }
      ],
      "outputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/videos/14aed924-38c8-865b-a5c4-cdeae84e4639/output_0.mp4",
          "label": "The video",
          "w": 720,
          "h": 1280,
          "seconds": 11.03,
          "fps": 30.0
        }
      ],
      "byHand": "Studio › Video, Wan 3.0 Prime: @Image1 the cut-out, @Image2 her face, @Image3 her expressions, @Video1 the clip; this prompt; 9:16, sound on, the clip's seconds.",
      "check": "Her face and hair hold in every frame, the motion matches the reel, no text.",
      "usd": 1.386,
      "took": 220.0
    },
    {
      "key": "export",
      "title": "The 1×4 export",
      "model": null,
      "tool": "ffmpeg on the worker",
      "why": "For checking: the clip, the depth map, the swap and the video side by side, 480×854 each, with the video's sound.",
      "inputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-clip-1.mp4",
          "label": "The clip",
          "w": 720,
          "h": 1280,
          "seconds": 11.01,
          "fps": 29.97
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/3f8e6ad3-0e91-8cd7-9f74-6ffe1fff18e2/output_0.png",
          "label": "The depth map",
          "w": 720,
          "h": 1280
        },
        {
          "kind": "image",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/images/88c241c8-da3e-8c0f-bd29-843e2728f7eb/output_0.png",
          "label": "The swap",
          "w": 1152,
          "h": 2048
        },
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/characters/561c2781-1ac1-4914-8501-82ccb4669f37/5f2aa9bc-399b-4e0b-a563-0819c914d363/videos/14aed924-38c8-865b-a5c4-cdeae84e4639/output_0.mp4",
          "label": "The video",
          "w": 720,
          "h": 1280,
          "seconds": 11.03,
          "fps": 30.0
        }
      ],
      "settings": [
        {
          "name": "panels",
          "value": "4 × 480×854, 30 fps"
        },
        {
          "name": "ffmpeg",
          "value": "hstack=inputs=4 -c:v libx264 -crf 23 -preset medium -c:a aac -b:a 128k"
        }
      ],
      "outputs": [
        {
          "kind": "video",
          "url": "https://storage.ascensuslab.com/uploads/561c2781-1ac1-4914-8501-82ccb4669f37/reel-6d5019ed-export-1.mp4",
          "label": "The export",
          "w": 1920,
          "h": 854,
          "seconds": 11.03,
          "fps": 30.0
        }
      ],
      "byHand": "Not needed by hand.",
      "took": 47.9
    }
  ],
  "total": {
    "usd": 1.6218,
    "minutes": 12
  }
};
