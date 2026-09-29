"""Makes the fixtures of `npm run swap:prompt-golden` (docs/SWAP_PROMPT.md) from the qwen21 HANDOFF,
using the prompt-writer node's OWN Python functions (nodes.py imports cleanly: numpy + PIL only).
Run once per HANDOFF change (python3 with numpy + Pillow):
    python3 scripts/fixtures/swap-prompt/make_fixtures.py [HANDOFF dir]
Default HANDOFF dir: $QWEN21_HANDOFF, else ~/Projects/instances/qwen21/HANDOFF. Writes next to itself:
bfs_fullbody.txt, prompt_box.txt, gemini_output.txt, final_prompt_to_qwen.txt, graph_api.json (copies),
prefix.txt + system.txt (nodes.compose_system), messages.json (nodes.build_messages with placeholder
data URLs), image_sizes.json (ComfyUI's scale_total_pixels formula + REAL PIL thumbnail).
After a template change, also re-copy the template into src/lib/swap/bfsFullbodyTemplate.ts."""
import json, math, os, shutil, sys
HANDOFF = (sys.argv[1] if len(sys.argv) > 1 else None) or os.environ.get("QWEN21_HANDOFF") \
    or os.path.expanduser("~/Projects/instances/qwen21/HANDOFF")
NODE = HANDOFF + "/prompt-writer/ComfyUI-OpenRouter"
OUT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, NODE)
import nodes
from PIL import Image

def w(name, text):
    with open(os.path.join(OUT, name), "w", encoding="utf-8", newline="") as f:
        f.write(text)

# verbatim copies (bytes)
shutil.copyfile(NODE + "/templates/bfs_fullbody.txt", OUT + "/bfs_fullbody.txt")
for f in ("prompt_box.txt", "gemini_output.txt", "final_prompt_to_qwen.txt", "graph_api.json"):
    shutil.copyfile(HANDOFF + "/golden/" + f, OUT + "/" + f)

# (b)/(c): the node's own compose_system
prefix, system = nodes.compose_system("bfs_fullbody")
w("prefix.txt", prefix)
w("system.txt", system)

# (d): the node's own build_messages, images replaced by placeholder data URLs
graph = json.load(open(HANDOFF + "/golden/graph_api.json", encoding="utf-8"))
prompt = graph["609"]["inputs"]["prompt"]
assert prompt + "\n" == open(HANDOFF + "/golden/prompt_box.txt", encoding="utf-8").read()
placeholders = ["data:image/png;base64,PLACEHOLDER_IMAGE_%d" % (i + 1) for i in range(4)]
nodes._data_url = lambda img, max_side: img  # the placeholder stands in for the PNG data URL
msgs = nodes.build_messages(system, prompt, placeholders, 1536)
w("messages.json", json.dumps(msgs, ensure_ascii=False, indent=1))

# image sizing: ComfyUI scale_total_pixels (comfy_extras/nodes_post_processing.py @ f02c1452,
# formula copied below) then the node's _data_url thumbnail (REAL PIL thumbnail on a blank image)
def comfy_scale_total_pixels(wd, ht, megapixels):
    total = int(megapixels * 1024 * 1024)
    s = math.sqrt(total / (wd * ht))
    return round(wd * s), round(ht * s)

def pil_thumb(wd, ht, max_side):
    img = Image.new("RGB", (wd, ht))
    if max_side and max(img.size) > max_side:
        img.thumbnail((max_side, max_side), Image.LANCZOS)
    return img.size

cases = []
golden_inputs = [("canvas", 1.4), ("head", 1.0), ("body", 1.0), ("expressions", 1.0)]
for role, mp in golden_inputs:
    fn = [f for f in os.listdir(HANDOFF + "/golden/inputs") if f.startswith(role + "__")][0]
    wd, ht = Image.open(HANDOFF + "/golden/inputs/" + fn).size
    cases.append({"why": "golden " + role, "w": wd, "h": ht, "mp": mp})
synthetic = [(700, 2100, 1.4), (2100, 700, 1.4), (400, 4000, 1.0), (4000, 400, 1.0), (512, 512, 1.0),
             (300, 200, 1.4), (4032, 3024, 1.4), (1080, 1920, 1.0), (1, 5000, 1.0), (3, 7, 1.0),
             (1000, 1499, 1.4), (1254, 1254, 1.0), (999, 3001, 1.4), (2501, 999, 1.0)]
for wd, ht, mp in synthetic:
    cases.append({"why": "synthetic", "w": wd, "h": ht, "mp": mp})
thumb_only = [(3000, 2000), (2000, 3000), (1537, 1), (1, 1537), (5000, 4999), (1536, 1537), (1537, 1536),
              (4032, 3024), (1536, 1536), (100, 100), (7000, 3), (2049, 683), (683, 2049), (1999, 1333),
              (1333, 1999), (3001, 2999), (8191, 8190), (1541, 1537)]
for wd, ht in thumb_only:
    cases.append({"why": "thumbnail only", "w": wd, "h": ht, "mp": None})
for c in cases:
    wd, ht = (c["w"], c["h"]) if c["mp"] is None else comfy_scale_total_pixels(c["w"], c["h"], c["mp"])
    c["scaled"] = [wd, ht]
    c["sent"] = list(pil_thumb(wd, ht, 1536))
w("image_sizes.json", json.dumps({"pillow": __import__("PIL").__version__, "max_side": 1536, "cases": cases}, indent=1))
print("prefix", len(prefix), "system", len(system), "messages", len(json.dumps(msgs)), "cases", len(cases))
for c in cases[:4]:
    print(c)
