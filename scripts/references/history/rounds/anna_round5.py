"""Anna Lush, round 5 (2026-11-10): the full-body FRONT shot in more relaxed, natural stances, on Seedream 5.5.
Daniel: "more variation when she's more relaxed, more natural position in the full body front shot".
Budget: $5.00 for the experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["DRY"] = "1"
dry = os.environ.pop("DRY_RUN", "")
exec(open(HERE + "/anna_round1.py").read().split("\nbodies = ")[0])   # the references, SLEEVE_OUTER / THIGH
import atlas

TAG, BUDGET = "anna", 5.00
url["r1_front"] = atlas.upload(HERE + "/out/anna-r1/r1-body-front.png")   # round 1's front shot: her body as approved

FRAME = ("Full-body picture from head to feet, seen from the front, with a little space above her head and below her "
         "feet. She is barefoot and wears the plain white bra and plain white thong of image 1. She is the woman of "
         "image 1, with the face of image 2: keep exactly her body shape, proportions and weight, her long dark wavy "
         "hair with a middle part, rosy blush, glossy red lips and winged eyeliner; do not slim or reshape her.")
EASY = ("The stance is relaxed and natural, the way a person stands when nobody is posing her: soft shoulders, loose "
        "arms, an easy posture. Nothing stiff, nothing symmetrical, no fashion pose.")
END = ("A real studio photograph: soft even light, plain seamless white background, natural skin texture, true-to-life "
       "colour, sharp focus, the photographic quality of image 2. No text, no watermark, one single picture of one woman.")
stances = [
    ("body-front-relaxed-a", "She stands with her weight on one leg and the other knee slightly bent, hips shifted a "
                             "little to one side, both arms hanging loosely at her sides, hands relaxed. She looks at "
                             "the camera with a calm neutral face."),
    ("body-front-relaxed-b", "She stands with her weight on one leg, her right hand resting lightly on her hip and "
                             "her left arm hanging loosely at her side, so the whole tattoo sleeve stays in view. She "
                             "looks at the camera with a soft closed-lip smile."),
    ("body-front-relaxed-c", "She stands with her feet a little apart, weight settled evenly, arms loose with the "
                             "hands resting lightly against the front of her thighs, head tilted a little, a calm "
                             "relaxed face with her eyes on the camera."),
    ("body-front-relaxed-d", "She stands with her weight on one leg, arms hanging loosely, her head turned a little "
                             "to one side and her eyes looking off to that side, caught in a quiet moment between "
                             "poses."),
]
names = [(slot, {"model": MODEL, "size": "1776*2368", "output_format": "png", "background": "opaque",
                 "reference_images": [url["r1_front"], url["bench_front"], url["tat_forearm"], url["tat_sleeve"]],
                 "prompt": f"{FRAME} {how} {EASY} {SLEEVE_OUTER} The tattoo references are image 3 and image 4, and the "
                           f"sleeve is on the same arm as in image 1. {THIGH} No other tattoos. {END}"})
         for slot, how in stances]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:24s} ${q:.3f}  {len(b['prompt'].split())} words")
print(f"round 5: {len(names)} pictures, ${total:.3f}; Anna has spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
if dry:
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r5-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/anna-r5", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"Anna has now spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
