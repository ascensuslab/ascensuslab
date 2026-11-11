"""Anna Lush, round 4 (2026-11-10): expression VARIATIONS that stay close to the neutral front face, on Seedream 5.5.
Daniel: no frown / surprise; soft smile, looking to the side and the like, so a video model does not lock onto one face.
Budget: $5.00 for the experiments. DRY_RUN=1 quotes only; ONLY=a,b picks jobs by name."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ["DRY"] = "1"
dry = os.environ.pop("DRY_RUN", "")
exec(open(HERE + "/anna_round1.py").read().split("\nbodies = ")[0])   # the references, HEAD / WHO / SLEEVE_OUTER / LOOK
import atlas

TAG, BUDGET = "anna", 5.00
SUBTLE = ("The expression is subtle and natural, only a small step away from a relaxed neutral face; nothing "
          "exaggerated, no raised eyebrows, no wide eyes.")
variations = [
    ("expr-soft-smile", "She faces the camera straight on, eyes on the camera, with a soft closed-lip smile: the "
                        "corners of the mouth lift slightly, the eyes stay relaxed."),
    ("expr-smile-teeth", "She faces the camera straight on, eyes on the camera, with a gentle natural smile that "
                         "shows a little of her upper teeth, relaxed and friendly, not a laugh."),
    ("expr-eyes-left", "Her head faces the camera straight on and stays still; only her eyes look away, toward the "
                       "left edge of the picture. Neutral relaxed mouth, lips closed."),
    ("expr-eyes-right", "Her head faces the camera straight on and stays still; only her eyes look away, toward the "
                        "right edge of the picture. Neutral relaxed mouth, lips closed."),
    # the first take kept her eyes on the camera: say where the irises sit
    ("expr-eyes-right-v2", "Her head faces the camera straight on and stays still; she is NOT looking at the camera: "
                           "her eyes glance sideways toward the right edge of the picture, the irises sitting in the "
                           "right-hand corners of both eyes, as if something to that side caught her attention. "
                           "Neutral relaxed mouth, lips closed."),
    ("expr-turn-left", "Her head is turned slightly, about 25 degrees, toward the left edge of the picture, while "
                       "her eyes come back to the camera. Neutral relaxed expression, lips closed. Her shoulders stay "
                       "square to the camera."),
    ("expr-turn-right", "Her head is turned slightly, about 25 degrees, toward the right edge of the picture, while "
                        "her eyes come back to the camera, with the faintest hint of a smile, lips closed. Her "
                        "shoulders stay square to the camera."),
    ("expr-tilt-parted", "She faces the camera with her head tilted a little to one side, eyes on the camera, a "
                         "calm relaxed look with her lips slightly parted."),
    ("expr-eyes-down", "She faces the camera with her chin lowered a little and her eyes looking down, eyelids half "
                       "lowered, a calm soft expression, lips closed."),
]
names = [(slot, {"model": MODEL, "size": "2048*2048", "output_format": "png", "background": "opaque",
                 "reference_images": [url["bench_front"], url["bench_aside"], url["tat_sleeve"]],
                 "prompt": f"{HEAD} {how} {SUBTLE} {WHO} {SLEEVE_OUTER} The tattoo reference is image 3; only the part "
                           f"of the sleeve that is in frame shows. No other tattoos. {LOOK}"})
         for slot, how in variations]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = 0.0
for n, b in names:
    q = atlas.quote(b)
    total += q
    print(f"  quote {n:20s} ${q:.3f}  {len(b['prompt'].split())} words")
print(f"round 4: {len(names)} pictures, ${total:.3f}; Anna has spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
if dry:
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r4-" + n, b, BUDGET)] if pid]
print("submitted:", len(ids))
got = atlas.wait(ids, HERE + "/out/anna-r4", limit=900)
for pid, fs in got.items():
    print(" ", pid, [os.path.basename(f) for f in fs] or "NO OUTPUT")
print(f"Anna has now spent ${atlas.spent(TAG):.3f} of ${BUDGET:.2f}")
