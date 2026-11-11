"""Anna Lush, round 1 (2026-11-10): nine single-subject reference pictures on Seedream 5.5 edit.
Budget for Anna: $2.00 (Daniel). Run with DRY=1 to upload + quote only."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import atlas

S = os.path.dirname(os.path.abspath(__file__))
IN = S + "/in/"
BENCH = "/Volumes/SSD 1TB/downloads/New Folder With Items 8/"
TAT = "/Users/daniel/Projects/CONTENT-AUTOMATION/outputs/anna-tattoo-test/fix/refs/"
REFS = S + "/../refs/"
MODEL, TAG, BUDGET = "bytedance/seedream-v5.5/edit", "anna", 2.00

files = {
    "bench_front": BENCH + "file (2).png",       # Daniel's benchmark: front, soft smile
    "bench_aside": BENCH + "file (1).png",       # Daniel's benchmark: looking aside
    "tat_upper": TAT + "ref2.jpg",               # photo: upper arm, the Luciano script
    "tat_forearm": TAT + "ref1.jpg",             # photo: forearm, leopard, hand
    "tat_sleeve": REFS + "anna/lib_8db15484.jpg",  # tattoo reference v2: the whole sleeve from the side
    "profile_left": IN + "profile-left.png",
    "expr_sheet": REFS + "orig/57ca70db-0fd8-4c77-aaf6-28ac44cef6bb_output_0.png",
    "body_front": IN + "body-front.png", "body_left": IN + "body-left.png",
    "body_right": IN + "body-right.png", "body_back": IN + "body-back.png",
}
url = {k: atlas.upload(p) for k, p in files.items()}
print("uploaded/cached:", len(url), "references")

WHO = ("She is the same woman as in image 1 and image 2: identical face and features, long dark wavy hair with a "
       "middle part, rosy blush on the cheeks, glossy red lips, winged eyeliner, fair skin, a very curvy plus-size figure.")
LOOK = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture with visible "
        "pores and fine detail, true-to-life colour, sharp focus, the same photographic quality as image 1. "
        "No text, no watermark, no border, one single picture of one woman.")
SLEEVE = ("She has a black-and-grey tattoo sleeve on her LEFT arm only, copied exactly from the tattoo reference images, "
          "same designs in the same places: large peony flowers with leaves on the shoulder and upper arm, a butterfly, "
          "the cursive word Luciano written along the inner upper arm, a leopard on the forearm, and an ornamental "
          "mandala lace pattern over the wrist and the back of the hand. Her right arm has no tattoos.")
SLEEVE_OUTER = ("She has a black-and-grey tattoo sleeve on her LEFT arm only, copied exactly from the tattoo reference images, "
                "same designs in the same places on the OUTER side of the arm: large peony flowers with leaves on the "
                "shoulder and upper arm, a large butterfly and a small butterfly, small blossoms, a leopard on the forearm, "
                "and an ornamental mandala lace pattern over the wrist and the back of the hand. There is no lettering, "
                "word or script anywhere on the outer arm. Her right arm has no tattoos.")
HEAD = "Head-and-shoulders portrait framed like image 1, a white bra with thin straps."
BODY = ("Full-body picture from head to feet with a little space above her head and below her feet. She stands "
        "barefoot, upright, arms relaxed at her sides, wearing a plain white bra and a plain white thong. Keep exactly "
        "the body shape, proportions and weight of image 1; do not slim or reshape her.")
THIGH = "Three short lines of small fine script are tattooed on her right thigh, as in image 1."

jobs = [
    ("face-front", "2048*2048", ["bench_front", "bench_aside", "tat_sleeve"],
     f"{HEAD} She faces the camera straight on, head level, a neutral relaxed expression, lips closed, eyes on the "
     f"camera. {WHO} {SLEEVE_OUTER} The tattoo reference is image 3; only the part of the sleeve that is in "
     f"frame shows. No other tattoos. {LOOK}"),
    ("face-profile-left", "2048*2048", ["bench_front", "bench_aside", "profile_left", "tat_sleeve"],
     f"{HEAD} A strict side profile as in image 3: she is turned 90 degrees so her LEFT side faces the camera, her "
     f"face points to the left edge of the picture, she looks straight ahead, neutral expression, lips closed, her ear "
     f"partly covered by her hair. {WHO} {SLEEVE_OUTER} The tattoo references are image 3 and image 4; her left "
     f"shoulder and upper arm with the peony tattoo are in frame. No other tattoos. {LOOK}"),
    ("face-profile-right", "2048*2048", ["bench_front", "bench_aside", "profile_left"],
     f"{HEAD} A strict side profile, the mirror view of image 3: she is turned 90 degrees so her RIGHT side faces the "
     f"camera, her face points to the right edge of the picture, she looks straight ahead, neutral expression, lips "
     f"closed. {WHO} Her right shoulder and right arm are bare, clean skin with no tattoo at all. No tattoos anywhere "
     f"in this picture. {LOOK}"),
    ("expr-surprise", "2048*2048", ["bench_front", "bench_aside", "expr_sheet", "tat_upper", "tat_sleeve"],
     f"{HEAD} She faces the camera straight on with a surprised expression, exactly like the bottom-right face of "
     f"image 3: eyebrows raised, eyes wide open, mouth open in a small round o. {WHO} {SLEEVE} The tattoo references "
     f"are image 4 and image 5; only the part of the sleeve that is in frame shows. No other tattoos. {LOOK}"),
    ("expr-frown", "2048*2048", ["bench_front", "bench_aside", "expr_sheet", "tat_sleeve"],
     f"{HEAD} She faces the camera straight on with a frowning, annoyed expression, exactly like the bottom-left face "
     f"of image 3: eyebrows drawn together and down, lips pressed closed. {WHO} {SLEEVE_OUTER} The tattoo reference is "
     f"image 4; only the part of the sleeve that is in frame shows. No other tattoos. {LOOK}"),
    ("expr-surprise-v2", "2048*2048", ["bench_front", "bench_aside", "expr_sheet", "tat_sleeve"],
     f"{HEAD} She faces the camera straight on with a surprised expression, exactly like the bottom-right face "
     f"of image 3: eyebrows raised, eyes wide open, mouth open in a small round o. {WHO} {SLEEVE_OUTER} The tattoo reference is "
     f"image 4; only the part of the sleeve that is in frame shows. No other tattoos. {LOOK}"),
    ("body-front", "1776*2368", ["body_front", "bench_front", "tat_forearm", "tat_sleeve"],
     f"{BODY} Front view, the same pose as image 1, she looks at the camera with a neutral expression. Her face is "
     f"the face of image 2: long dark wavy hair with a middle part, rosy blush, glossy red lips, winged eyeliner. "
     f"{SLEEVE_OUTER} The tattoo references are image 3 and image 4. {THIGH} No other tattoos. "
     f"A real studio photograph: soft even light, plain seamless white background, natural skin texture, true-to-life "
     f"colour, sharp focus, the photographic quality of image 2. No text, no watermark, one single picture of one woman."),
    ("body-left", "1776*2368", ["body_left", "bench_front", "tat_upper", "tat_forearm", "tat_sleeve"],
     f"{BODY} Strict side view, the same pose as image 1: her LEFT side faces the camera and she faces the left edge "
     f"of the picture, head in profile. Her face is the face of image 2. {SLEEVE} The whole sleeve is visible from the "
     f"shoulder to the hand; the tattoo references are image 3, image 4 and image 5. No other tattoos. "
     f"A real studio photograph: soft even light, plain seamless white background, natural skin texture, true-to-life "
     f"colour, sharp focus, the photographic quality of image 2. No text, no watermark, one single picture of one woman."),
    ("body-right", "1776*2368", ["body_right", "bench_front"],
     f"{BODY} Strict side view, the same pose as image 1: her RIGHT side faces the camera and she faces the right edge "
     f"of the picture, head in profile. Her face is the face of image 2. Her right arm is bare, clean skin with no "
     f"tattoo. {THIGH} No other tattoos anywhere in this picture. "
     f"A real studio photograph: soft even light, plain seamless white background, natural skin texture, true-to-life "
     f"colour, sharp focus, the photographic quality of image 2. No text, no watermark, one single picture of one woman."),
    ("body-back", "1776*2368", ["body_back", "bench_front", "tat_forearm", "tat_sleeve"],
     f"{BODY} Back view, the same pose as image 1: she stands with her back to the camera, facing away, her long dark "
     f"wavy hair falling down her back. Her skin tone and hair are those of image 2. Seen from behind, the black-and-grey "
     f"tattoo sleeve is on her LEFT arm, which is on the left side of the picture: flowers and leaves on the back of "
     f"the upper arm, the leopard and the mandala lace on the forearm and hand, as in image 3 and image 4. Her right "
     f"arm, on the right side of the picture, has no tattoo. No other tattoos. "
     f"A real studio photograph: soft even light, plain seamless white background, natural skin texture, true-to-life "
     f"colour, sharp focus, the photographic quality of image 2. No text, no watermark, one single picture of one woman."),
]

bodies = [(slot, {"model": MODEL, "prompt": prompt, "reference_images": [url[r] for r in refs], "size": size,
                  "output_format": "png", "background": "opaque"}) for slot, size, refs, prompt in jobs]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    bodies = [(slot, body) for slot, body in bodies if slot in only]
total = 0.0
for slot, body in bodies:
    q = atlas.quote(body)
    total += q
    print(f"  quote {slot:20s} ${q:.3f}  {body['size']}  {len(body['reference_images'])} refs  {len(body['prompt'].split())} words")
print(f"round 1: {len(bodies)} pictures, ${total:.3f}; Anna has spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
if os.environ.get("DRY"):
    sys.exit(0)
ids = [pid for slot, body in bodies for pid in [atlas.submit(TAG + "", "r1-" + slot, body, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, S + "/out/anna-r1")
for pid, fs in got.items():
    print(" ", pid, fs or "NO OUTPUT")
print(f"Anna has now spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
