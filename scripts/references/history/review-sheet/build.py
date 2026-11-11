"""Builds site/team-references.html + the previews (g/ = grid, b/ = opened) from rows.json and Anna's extra pictures.
Reads originals only; writes only inside this scratchpad folder."""
import json, subprocess, os, re, datetime

order = {'face': 0, 'body': 1, 'expressions': 2, 'extra': 3, 'library': 4, 'disk': 5}
# A source file keeps its preview number for good (numbers.json), whatever order the blocks below run in.
# 2026-11-10: numbers were once handed out by run order with the previews cached by number; a block added
# in the middle shifted them and nine of Aria's pictures showed Elena's and Anna's. Hence the map + verify().
fileno = json.load(open("numbers.json")) if os.path.exists("numbers.json") else {}
made = []


def sig(p):
    return subprocess.run(["ffmpeg", "-loglevel", "error", "-i", p, "-frames:v", "1", "-vf",
                           "scale=256:256:flags=area,scale=16:16:flags=area,format=gray", "-f", "rawvideo", "-"],
                          capture_output=True, check=True).stdout  # area in two steps (a 4096 px source in one step reads 7 off): true pairs <= 0.2, wrong ones ~ 57


def verify():
    """Every preview against its own source, by content. Returns the numbers that do not match."""
    bad = []
    fresh = {m.split('/')[1].split('.')[0] for m in made}
    for key, n in fileno.items():
        if not os.environ.get("FULL") and n not in fresh:
            continue
        src, _, crop = key.partition("|crop=")
        if crop:  # a cut: compare against the same cut of the source
            a = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", src, "-frames:v", "1", "-vf",
                                f"crop={crop},scale=256:256:flags=area,scale=16:16:flags=area,format=gray", "-f", "rawvideo", "-"],
                               capture_output=True, check=True).stdout
        else:
            a = sig(src)
        for d in "gb":
            b = sig(f"site/{d}/{n}.jpg")
            if sum(abs(x - y) for x, y in zip(a, b)) / 256 > 3:
                bad.append(f"{d}/{n}.jpg <- {key}")
    return bad


def cut(src, x, y, w, h):
    """A slot's cut out of a sheet (a preview only; the sheet is never touched). Returns its preview number."""
    key = f"{src}|crop={w}:{h}:{x}:{y}"
    if key not in fileno:
        fileno[key] = f"{max([int(v) for v in fileno.values()] or [0]) + 1:02d}"
    n = fileno[key]
    for d, vf, q in (("g", "scale=-2:'min(520,ih)'", "4"),
                     ("b", "scale='if(gt(iw,ih),min(2000,iw),-2)':'if(gt(iw,ih),-2,min(2000,ih))'", "3")):
        if not os.path.exists(f"site/{d}/{n}.jpg"):
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-frames:v", "1", "-vf",
                            f"crop={w}:{h}:{x}:{y}," + vf, "-q:v", q, f"site/{d}/{n}.jpg"], check=True)
            made.append(f"{d}/{n}.jpg")
    return n


def probe(p):
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", p], capture_output=True, text=True).stdout.strip().split(',')
    return int(o[0]), int(o[1])


def number(src):
    if src not in fileno:
        fileno[src] = f"{max([int(v) for v in fileno.values()] or [0]) + 1:02d}"
    n = fileno[src]
    if not os.path.exists(f"site/g/{n}.jpg"):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-frames:v", "1", "-vf", "scale=-2:'min(520,ih)'",
                        "-q:v", "4", f"site/g/{n}.jpg"], check=True)
        made.append(f"g/{n}.jpg")
    if not os.path.exists(f"site/b/{n}.jpg"):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-frames:v", "1", "-vf",
                        "scale='if(gt(iw,ih),min(2000,iw),-2)':'if(gt(iw,ih),-2,min(2000,ih))'",
                        "-q:v", "3", f"site/b/{n}.jpg"], check=True)
        made.append(f"b/{n}.jpg")
    return n


rows = json.load(open("rows.json"))
chars = {}
for x in rows:
    c = chars.setdefault(x['cid'], {'name': x['cname'],
                                    'slug': re.sub(r'[^a-z0-9]+', '-', x['cname'].lower()).strip('-'),
                                    'agency': x['agency_names'] or [], 'assets': []})
    if not x['id']:
        continue
    p = x['url'].split('/')
    src = "orig/" + p[-3] + "_" + p[-1]
    w, h = probe(src)
    c['assets'].append({'role': x['role'], 'star': bool(x['is_default']) and x['role'] != 'extra',
                        'label': (x['label'] or '').strip(), 'name': (x['name'] or '').strip(), 'w': w, 'h': h,
                        'f': number(src), 'url': x['url'], 'added': x['created_at'][:10],
                        '_s': (order.get(x['role'], 9), x['sort'] or 0, x['created_at'])})

# --- Anna Lush: what the sheet did not have yet (2026-11-10) ---
anna = next(c for c in chars.values() if c['name'] == 'Anna Lush')
for a in anna['assets']:
    if a['url'].endswith('1792022227009-d60f1192.png'):  # Frame 52: the same stored file as the Library item 3f7d8fdf
        a['label'] = 'Tattoo sheet, also linked in her Library folder'
lib = {x['id'][:8]: x for x in json.load(open("anna/lib.json"))}
v2 = lib['8db15484']
w, h = probe("anna/lib_8db15484.jpg")
anna['assets'].append({'role': 'library', 'star': False, 'label': 'Tattoo reference v2', 'name': v2['name'], 'w': w, 'h': h,
                       'f': number("anna/lib_8db15484.jpg"), 'url': v2['url'], 'added': v2['created_at'][:10],
                       '_s': (4, 0, '')})
R = "/Users/daniel/Projects/CONTENT-AUTOMATION/outputs/anna-tattoo-test/fix/refs/"
D = "/Volumes/SSD 1TB/downloads/"
disk = [
    (D + "Frame 60.png", "Frame 60", "The sleeve sheet, 4 angles: hand and forearm, upper arm with the Luciano script, side view, full arm"),
    (R + "ref1.jpg", "ref1 · use", "Frame 60 panel 1: forearm, leopard, hand. One of the two used for swaps"),
    (R + "ref2.jpg", "ref2 · use", "Frame 60 panel 2: upper arm close-up with the Luciano script. One of the two used for swaps"),
    (R + "ref3.jpg", "ref3 · not used", "Frame 60 panel 3: the whole arm. Not used for swaps: it mixes up the leopard"),
    (R + "ref4.jpg", "ref4 · not used", "Frame 60 panel 4: side view. Not used for swaps"),
    (R + "check.jpg", "check.jpg", "The four panels side by side, a check picture from the tattoo test"),
    (D + "Upscale_tattoo_visibility_20261019165950.jpg", "Upscale, 19 Oct", "Upscale tattoo visibility, made 6 minutes before tattoo reference v2"),
]
for i, (path, label, name) in enumerate(disk):
    w, h = probe(path)
    anna['assets'].append({'role': 'disk', 'star': False, 'label': label, 'name': name, 'w': w, 'h': h, 'f': number(path),
                           'url': '', 'path': path,
                           'added': datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat(), '_s': (5, i, '')})
anna['note'] = ("Library folder and On disk only were added on 2026-11-10. The disk pictures are not in Ascensus; "
                "open one to see where its file is.")

# --- Aria: four pictures from the dataset folder, on disk only (2026-11-10) ---
aria = next(c for c in chars.values() if c['name'] == 'Aria')
A = "/Volumes/SSD 1TB/AIOFM/ADAM_OF/model_1_aria/dataset_model1/New Folder With Items/"
for i, (fname, role, name) in enumerate([
    ("Screenshot 2026-08-08 at 17.18.16.png", "face", "Face, a screenshot from the dataset folder"),
    ("267c9671-bf3c-48e8-8527-95d8d15a0852.jpeg", "body", "Body, mirror picture from the dataset folder"),
    ("2940fa99-d22a-40b4-bf36-19xx046ada372e copy.jpeg", "body", "Body, the face painted over, from the dataset folder"),
    ("IMG_0556.JPG", "body", "Body, the head out of frame, from the dataset folder"),
]):
    path = A + fname
    n = number(path)
    w, h = probe(path)
    bw, bh = probe(f"site/b/{n}.jpg")
    if (bw < bh) != (w < h):  # the camera file is stored sideways; show the size as it displays
        w, h = h, w
    aria['assets'].append({'role': role, 'star': False, 'label': 'On disk only', 'name': name, 'w': w, 'h': h, 'f': n,
                           'url': '', 'path': path,
                           'added': datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat(),
                           '_s': (order[role], 1000 + i, '')})
A7 = "/Volumes/SSD 1TB/downloads/New Folder With Items 7/"
for i, (fname, name) in enumerate([
    ("Frame 31.png", "Face sheet: front and both profiles, on black"),
    ("ChatGPT Image 14. sep. 2026, 17_54_00 1.png", "Face over the shoulder, three-quarter view, on black"),
    ("file_000000002734720caf6d1959c979e4dc.png", "Face in profile, on grey"),
    ("file_00000000532871fda51e7a28617a62ab.png", "Face in profile, on grey"),
]):
    path = A7 + fname
    w, h = probe(path)
    aria['assets'].append({'role': 'face', 'star': False, 'label': 'On disk only', 'name': name, 'w': w, 'h': h,
                           'f': number(path), 'url': '', 'path': path,
                           'added': datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat(),
                           '_s': (order['face'], 2000 + i, '')})
aria['note'] = ("The eight marked On disk only were added on 2026-11-10 from two folders on disk. "
                "They are not saved to her in Ascensus.")

# --- Aria: the Desktop folder, 28 pictures (2026-11-10). final/ holds copies of three of them; the one video is left out ---
AD = "/Users/daniel/Desktop/Aria/"
NF = "New Folder With Items/"
rank = {'face': 0, 'body': 1, 'expressions': 2, 'extra': 3, 'scene': 3.7}
for i, (fname, role, name, final) in enumerate([
    ("1790455831735-fbf6580f.png", "face", "Face sheet: front and both profiles, white bikini top", False),
    ("Frame 30 (3).png", "face", "Face sheet: front and both profiles, scalloped top", False),
    ("ChatGPT Image 28. sep. 2026, 13_54_00.png", "face", "Face, front, white bikini top", True),
    ("ChatGPT Image 28. sep. 2026, 12_11_26.png", "face", "Face and chest, front, black top", False),
    ("ChatGPT Image 28. sep. 2026, 12_12_35.png", "face", "Face and chest, front, black top", False),
    ("ChatGPT Image 28. sep. 2026, 12_12_56.png", "face", "Face and chest, front, black top", False),
    ("bc645325f7a044038d68edcc2cfb90e1.png", "face", "Face and chest, front, black tank top", False),
    (NF + "ChatGPT Image 14. sep. 2026, 11_05_49.png", "face", "Face and chest, looking aside, scalloped top", False),
    (NF + "ChatGPT Image 14. sep. 2026, 11_10_07.png", "face", "Face and chest, front, scalloped top", False),
    ("c2617c4ae9954ca4a6ebe3182ef958b2.png", "body", "Body, 3 angles: front, side, back", True),
    ("1790442072161-307bd999.png", "body", "Body, 3 angles: front, side, back", False),
    ("4c9291f69f94443384ebea925c87cc79.png", "body", "Body, 3 angles, to the feet", False),
    ("Frame 29 (5).png", "body", "Body, 3 angles, scalloped top", False),
    ("ChatGPT Image 28. sep. 2026, 12_00_22.png", "expressions", "Angles 2x2: front, three-quarter, both profiles", True),
    ("ChatGPT Image 26. sep. 2026, 19_40_31.png", "expressions", "Expressions 2x2, white bikini top", False),
    ("Frame 41.png", "expressions", "Expressions 2x2: surprise, frown, neutral, smile", False),
    ("Frame 29 (4).png", "extra", "Full sheet: body 3 angles, face and both profiles", False),
    (NF + "Frame 16.png.png", "extra", "Full sheet: body front and back, face and both profiles", False),
    ("Screenshot 2026-09-26 at 14.54.43.png", "scene", "Screenshot: terrace, black top, plaid skirt", False),
    (NF + "102_✅.png_202608271418.jpeg", "scene", "Riverside, city skyline, black top and denim shorts", False),
    (NF + "142_✅.png_202608271418.jpeg", "scene", "Balcony, brown bikini set", False),
    (NF + "155.png_202608271418.jpeg", "scene", "Park path, brown top and denim shorts", False),
    (NF + "portrait,_bust_up,_same_girl_202608271416.jpeg", "scene", "Park, portrait, brown top", False),
    (NF + "Frame 28.png", "scene", "Car, two pictures side by side", False),
    (NF + "Screenshot 2026-09-14 at 10.57.52.png", "scene", "Screenshot: car, looking aside", False),
    (NF + "Screenshot 2026-09-14 at 10.58.08.png", "scene", "Screenshot: car, kiss", False),
    (NF + "Screenshot 2026-09-14 at 10.58.40.png", "scene", "Screenshot: car, front", False),
    (NF + "alibaba-wan-3-0-prime-reference-to-video-20260915170456.mp4", "scene",
     "VIDEO, its first frame shown: Wan 3.0 Prime reference-to-video, 15 Sep", False),
]):
    path = AD + fname
    w, h = probe(path)
    aria['assets'].append({'role': role, 'star': False,
                           'label': 'Video · on disk only' if fname.endswith('.mp4') else
                                    'On disk only · final' if final else 'On disk only',
                           'name': name + (" (also in the final folder)" if final else ""), 'w': w, 'h': h,
                           'f': number(path), 'url': '', 'path': path,
                           'added': datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat(),
                           '_s': (rank[role], 3000 + i, '')})
aria['note'] = ("Everything marked On disk only was added on 2026-11-10 from three folders on disk. "
                "None of it is saved to her in Ascensus.")

# --- Katzu: Aria's three on-disk body pictures, shown for her too (2026-11-10) ---
katzu = next(c for c in chars.values() if c['name'] == 'Katzu')
for i, a in enumerate([a for a in aria['assets'] if a['role'] == 'body' and a.get('path', '').startswith(A)]):
    katzu['assets'].append({**a, 'name': a['name'] + " (Aria's)", '_s': (order['body'], 1000 + i, '')})
katzu['assets'] = [a for a in katzu['assets'] if a['role'] != 'extra']  # Daniel, 2026-11-10: off the sheet (still saved)
katzu['note'] = ("The three body pictures marked On disk only are the ones from Aria's dataset folder, added here on "
                 "2026-11-10. They are not saved to her in Ascensus. Her one saved extra, the Full sheet, was taken "
                 "off this sheet the same day; it is still saved in Ascensus.")

# --- Elena: four original pictures of the model, on disk only (2026-11-10) ---
elena = next(c for c in chars.values() if c['name'] == 'Elena')
E = "/Volumes/SSD 1TB/AIOFM/ADAM_OF/MODEL AI 3 - elena:valentine/pictures_only/New Folder With Items/"
for i, (fname, name) in enumerate([
    ("IMG_0930.JPG", "Original: from above, face and shoulder"),
    ("IMG_0984.JPG", "Original: grey crop top, face and upper body"),
    ("IMG_0991.JPG", "Original: mirror picture, sitting, whole body"),
    ("IMG_0994.JPG", "Original: face close-up, white top"),
]):
    path = E + fname
    w, h = probe(path)
    elena['assets'].append({'role': 'original', 'star': False, 'label': 'On disk only', 'name': name, 'w': w, 'h': h,
                            'f': number(path), 'url': '', 'path': path,
                            'added': datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat(),
                            '_s': (3.5, i, '')})
elena['note'] = ("Originals are four pictures of the model herself, added on 2026-11-10 from disk. "
                 "They are not saved to her in Ascensus.")

# --- Anna Lush: five original pictures of the model, on disk only (2026-11-10) ---
AL = "/Volumes/SSD 1TB/AIOFM/ADAM_OF/MODEL AI 4 - ANNA LUSH/anna lush copy/pics_only/New Folder With Items/"
for i, (fname, name) in enumerate([
    ("IMG_0269_mirrored.jpg", "Original (mirrored): mirror picture, white top, body to the thigh, sleeve and thigh script in view"),
    ("IMG_1044.JPG", "Original: from above on the bed, face and upper body, tattooed forearm"),
    ("IMG_1045.JPG", "Original: mirror picture, striped top, peace sign"),
    ("IMG_1046.JPG", "Original: face and upper body, black top"),
    ("IMG_1083.JPG", "Original: outdoors, face and upper body, the upper arm with the Luciano script close to the camera"),
]):
    path = AL + fname
    w, h = probe(path)
    anna['assets'].append({'role': 'original', 'star': False, 'label': 'On disk only', 'name': name, 'w': w, 'h': h,
                           'f': number(path), 'url': '', 'path': path,
                           'added': datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat(),
                           '_s': (3.5, i, '')})
anna['note'] = ("Originals, Library folder and On disk only were added on 2026-11-10. Originals are pictures of the model "
                "herself. The disk pictures are not in Ascensus; open one to see where its file is.")

# --- The template, filled for Anna Lush (2026-11-10): the slots a character should fill, her best picture per slot ---
OB = "orig/bb767d08-7ecf-48e6-995b-06ff2ac7f056_"
by_file = {a['url'].rsplit('/', 1)[-1]: a for a in anna['assets'] if a['url']}
by_path = {a['path'].rsplit('/', 1)[-1]: a for a in anna['assets'] if a.get('path')}


def from_sheet(slot, fname, box, said):
    a = by_file[fname]
    x, y, w, h = box
    p = a['url'].split('/')
    return {'slot': slot, 'f': cut("orig/" + p[-3] + "_" + p[-1], x, y, w, h), 'w': w, 'h': h, 'url': a['url'], 'added': a['added'],
            'name': f"{said}, cut from {a['name'] or fname} ({a['w']}×{a['h']})", 'label': '', 'star': False}


def whole(slot, a, said):
    return {**{k: a[k] for k in ('f', 'w', 'h', 'url', 'added')}, **({'path': a['path']} if a.get('path') else {}),
            'slot': slot, 'name': said, 'label': '', 'star': False}


V3, F50, F52, X4 = "1792074553820-9fac7eb1.png", "1792022214781-6fabfb1e.png", "1792022227009-d60f1192.png", "output_0.png"
template = {'who': 'Anna Lush', 'note': (
    "The slots every character fills. Anna Lush is the worked example: each slot shows the best picture she has for it "
    "today, most of them cut out of her saved sheets. The size under a picture is the size of that cut in the original."),
    'groups': [
    {'name': 'Face', 'slots': [
        whole('Front', by_file['1793030731310-888c9115.png'], "Face crop, no tattoo, the whole saved picture"),
        from_sheet('Left profile', F52, (0, 0, 468, 612), "Top left panel"),
        {'slot': 'Right profile', 'f': '', 'why': 'no close-up of this side'},
    ]},
    {'name': 'Body', 'slots': [
        from_sheet('Front', V3, (0, 0, 421, 1149), "First figure of the default body sheet"),
        from_sheet('Left side', V3, (805, 0, 309, 1149), "Third figure of the default body sheet"),
        from_sheet('Right side', F50, (779, 0, 485, 1964), "Second figure of Frame 50"),
        from_sheet('Back', V3, (421, 0, 384, 1149), "Second figure of the default body sheet"),
    ]},
    {'name': 'Expressions', 'slots': [
        from_sheet('Neutral', X4, (0, 0, 512, 512), "Top left"),
        from_sheet('Smile', X4, (512, 0, 512, 512), "Top right"),
        from_sheet('Frown', X4, (0, 512, 512, 512), "Bottom left"),
        from_sheet('Surprise', X4, (512, 512, 512, 512), "Bottom right"),
    ]},
    {'name': 'Extras', 'slots': [
        whole('Tattoo: upper arm, script', by_path['ref2.jpg'], "Frame 60 panel 2, a photo: upper arm with the Luciano script"),
        whole('Tattoo: forearm and hand', by_path['ref1.jpg'], "Frame 60 panel 1, a photo: forearm, leopard, hand"),
        whole('Tattoo: whole sleeve', next(a for a in anna['assets'] if a['role'] == 'library'), "Tattoo reference v2, the full arm from the side"),
        from_sheet('Tattoo: arm held out', F52, (0, 617, 1059, 324), "Bottom panel"),
        {'slot': 'Tattoo: thigh script', 'f': '', 'why': 'no close-up; visible only at body size'},
    ]},
]}
by_file_all = {a['url'].rsplit('/', 1)[-1] for a in anna['assets'] if a['url']}

out = []
for c in sorted(chars.values(), key=lambda c: c['name']):
    c['assets'].sort(key=lambda a: a['_s'])
    for a in c['assets']:
        del a['_s']
    if c['name'] == 'Valentine':
        continue  # Daniel, 2026-11-10: one section for the two; her ten saved pictures are byte copies of Elena's
    if c['name'] == 'Elena':
        c['name'], c['slug'], c['agency'] = 'Elena · Valentine', 'elena-valentine', ['Elena', 'Valentine']
        c['note'] = ("Two characters in Ascensus with the same ten saved pictures (Valentine's are copies), shown once. "
                     "Originals are four pictures of the model herself, added on 2026-11-10 from disk and not saved "
                     "in Ascensus.")
    out.append(c)
    print(c['name'], len(c['assets']))
# --- Generated for Anna Lush (2026-11-10, Daniel's private Atlas key): one picture per piece, from gen/ledger.json ---
KEEP = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/anna/"
MODELS = {"bytedance/seedream-v5.5/edit": "Seedream 5.5 edit", "google/nano-banana-2/edit-developer": "Nano Banana 2 dev",
          "alibaba/wan-2.7-pro/image-edit": "Wan 2.7 Pro", "openai/gpt-image-2.6-sunburst/edit": "GPT Image 2.6 Sunburst",
          "openai/gpt-image-2.6-flare/edit": "GPT Image 2.6 Flare"}
PIECE = {"face-front": ("face", "Front, neutral"), "face-profile-left": ("face", "Left profile"),
         "face-profile-right": ("face", "Right profile"), "expr-frown": ("expressions", "Frown"),
         "expr-surprise-v2": ("expressions", "Surprise"), "body-front": ("body", "Front"),
         "body-left": ("body", "Left side"), "body-right": ("body", "Right side"), "body-back": ("body", "Back"),
         "tattoo-outer": ("extra", "Tattoo: outer arm"), "tattoo-front": ("extra", "Tattoo: from the front"),
         "tattoo-back": ("extra", "Tattoo: from behind"), "tattoo-inner": ("extra", "Tattoo: inner arm, script"),
         "tattoo-forearm-hand": ("extra", "Tattoo: forearm and hand"),
         "expr-soft-smile": ("expressions", "Soft smile"), "expr-smile-teeth": ("expressions", "Smile, lips parted"),
         "expr-eyes-left": ("expressions", "Eyes to the left"), "expr-eyes-right-v2": ("expressions", "Eyes to the right"),
         "expr-eyes-right": ("expressions", "Neutral, second take"), "expr-turn-left": ("expressions", "Head turned left"),
         "expr-turn-right": ("expressions", "Head turned right"),
         "expr-tilt-parted": ("expressions", "Head tilted, lips parted"), "expr-eyes-down": ("expressions", "Eyes down"),
         "body-front-relaxed-a": ("body", "Front, relaxed: weight on one leg"),
         "body-front-relaxed-b": ("body", "Front, relaxed: hand on hip"),
         "body-front-relaxed-c": ("body", "Front, relaxed: hands at her thighs"),
         "body-front-relaxed-d": ("body", "Front, relaxed: looking aside"),
         "face-from-above": ("face", "From above"), "face-from-below": ("face", "From below"),
         "bust-up-2": ("body", "Bust-up"), "half-body-2": ("body", "Half body"),
         "expr-look-up-away": ("expressions", "Looking up and away")}
gen = {'name': 'Anna Lush · generated', 'slug': 'anna-generated', 'agency': [], 'edge': 'made 2026-11-10', 'assets': []}
ledger = json.load(open("../gen/ledger.json")) if os.path.exists("../gen/ledger.json") else []
for i, e in enumerate(ledger):
    slot = e['slot'].split('-', 1)[1]          # "r1-face-front" → "face-front"
    rnd = e['slot'].split('-', 1)[0]
    if e.get('tag') != 'anna' or e.get('status') != 'done' or slot not in PIECE or e.get('hide'):
        continue
    role, piece = PIECE[slot]
    kept = KEEP + os.path.basename(e['files'][0])
    w, h = probe(kept)
    model = MODELS.get(e['model'], e['model'])
    gen['assets'].append({'role': role, 'star': False, 'pick': f"{e['tag']}.{e['slot']}", 'label': f"{piece} · {model}" if e.get('show_model') else piece,
                          'name': f"{model}, {len(e['refs'])} reference pictures, ${e['usd']:.3f}, round {rnd[1:]}",
                          'w': w, 'h': h, 'f': number(kept), 'url': '', 'path': kept, 'added': e['at'][:10],
                          '_s': (order[role], i, '')})
if gen['assets']:
    gen['assets'].sort(key=lambda a: a['_s'])
    for a in gen['assets']:
        del a['_s']
    total = sum(e['usd'] for e in ledger if e.get('sent'))
    gen['note'] = (f"One picture per piece, each a single subject at full size, for you to judge. Made on Atlas with your "
                   f"private key from your two benchmark pictures, her saved sheets and the tattoo references. "
                   f"Spent so far: ${total:.2f} of the $5.00 budget. Nothing here is saved to her in Ascensus.")
    out.insert(0, gen)
    print(gen['name'], len(gen['assets']))
    # the template follows Daniel's word (2026-11-10): expressions = small variations of the neutral face (no frown /
    # surprise), and the generated tattoo pieces are the tattoo references ("we can use that for sure")
    as_slot = lambda a: {**a, 'slot': a['label'], 'label': ''}
    for g in template['groups']:
        if g['name'] == 'Expressions':
            g['slots'] = [as_slot(a) for a in gen['assets'] if a['role'] == 'expressions']
        if g['name'] == 'Extras':
            g['slots'] = [as_slot(a) for a in gen['assets'] if a['role'] == 'extra'] + [s_ for s_ in g['slots'] if not s_['f']]
    template['note'] = ("The slots every character fills, each one a single picture so the pieces can be combined freely. "
                        "Anna Lush is the worked example. Face and Body show the best she had before today, cut out of her "
                        "saved sheets; Expressions and the tattoo Extras are the new generated pieces. The size under a "
                        "picture is its size in the original.")

# --- The same two pieces on each model (round 2), beside round 1's Seedream take ---
cmp_ = {'name': 'Model comparison', 'slug': 'model-comparison', 'agency': [], 'edge': 'Anna Lush · the same piece on each model',
        'assets': []}
SHORT = {"bytedance/seedream-v5.5/edit": "Seedream 5.5", "google/nano-banana-2/edit-developer": "Nano Banana 2 dev",
         "alibaba/wan-2.7-pro/image-edit": "Wan 2.7 Pro"}
for i, e in enumerate(ledger):
    slot = e['slot'].split('-', 1)[1]
    base = slot.split('--')[0]
    if e.get('tag') != 'anna' or e.get('status') != 'done' or base not in ('expr-surprise-v2', 'body-left'):
        continue
    kept = KEEP + os.path.basename(e['files'][0])
    w, h = probe(kept)
    res = {'2k': ' 2K', '4k': ' 4K'}.get(str(e.get('size')), '')
    cmp_['assets'].append({'role': 'expressions' if base.startswith('expr') else 'body', 'star': False, 'pick': f"{e['tag']}.{e['slot']}",
                           'label': f"{SHORT[e['model']]}{res} · ${e['usd']:.3f}",
                           'name': f"{'Surprise face' if base.startswith('expr') else 'Left-side body'}, "
                                   f"{len(e['refs'])} reference pictures, the same wording on every model",
                           'w': w, 'h': h, 'f': number(kept), 'url': '', 'path': kept, 'added': e['at'][:10]})
blocked = [e for e in ledger if e.get('blocked')]
if cmp_['assets']:
    cmp_['assets'].sort(key=lambda a: 0 if a['role'] == 'expressions' else 1)
    cmp_['note'] = ("Top row: the surprise face. Bottom row: the left-side body with the whole sleeve in view. "
                    f"GPT Image 2.6 is not here: all {len(blocked)} of its jobs (Sunburst and Flare, both pieces) were "
                    "blocked by its safety policy and were not charged.")
    out.insert(1, cmp_)
    print(cmp_['name'], len(cmp_['assets']))

# --- Aria, the starting point (Daniel, 2026-11-10): the face from the 1086x1448 on-disk pictures, the body from the
#     three real pictures. Shown first and lettered so he can point at them. ---
start = {'name': 'Aria · starting point', 'slug': 'aria-start', 'agency': [], 'edge': 'the pictures to build her from',
         'assets': [], 'note': ("Face: B, C and D are the face (A is not), with the two sheets E and F you added as the "
                                "starting point. Body: the three real pictures.")}
for role, tag, path, said in [
    ('face', 'A', AD + "ChatGPT Image 28. sep. 2026, 13_54_00.png", "front, white bikini top, necklace (also in the final folder)"),
    ('face', 'B', A7 + "ChatGPT Image 14. sep. 2026, 17_54_00 1.png", "over the shoulder, three-quarter view, black lace, on black"),
    ('face', 'C', A7 + "file_000000002734720caf6d1959c979e4dc.png", "profile, black lace, on grey"),
    ('face', 'D', A7 + "file_00000000532871fda51e7a28617a62ab.png", "profile, on grey"),
    ('face', 'E', AD + "ChatGPT Image 28. sep. 2026, 12_00_22.png", "angles sheet, front, three-quarter and both profiles (also in the final folder); added by Daniel 13:29"),
    ('face', 'F', AD + "ChatGPT Image 26. sep. 2026, 19_40_31.png", "expressions sheet, four faces; added by Daniel 13:29"),
    ('body', '1', A + "267c9671-bf3c-48e8-8527-95d8d15a0852.jpeg", "mirror picture, red set, face visible"),
    ('body', '2', A + "2940fa99-d22a-40b4-bf36-19xx046ada372e copy.jpeg", "red set, face painted over"),
    ('body', '3', A + "IMG_0556.JPG", "pink set, head out of frame, the only large file"),
]:
    w, h = probe(path)
    n = number(path)
    bw, bh = probe(f"site/b/{n}.jpg")
    if (bw < bh) != (w < h):
        w, h = h, w
    start['assets'].append({'role': role, 'star': False, 'label': f"{tag} · {said.split(',')[0]}", 'name': f"{tag}: {said}",
                            'w': w, 'h': h, 'f': n, 'url': '', 'path': path,
                            'added': datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat()})
out.insert(0, start)
print(start['name'], len(start['assets']))

# --- Generated for Aria (tag "aria" in the ledger): the takes for Daniel to judge ---
KEEP_ARIA = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/aria/"
ARIA_PIECE = {"r4-pick-black-hair": ("face", "LOCKED FACE · sleeker, blacker hair"),
              "r3-face-toward-sheets": ("earlier", "First pick · mostly E and F"),
              "r4-pick-again": ("earlier", "Pick, made again"),
              "r4-pick-defined": ("earlier", "Pick + a touch more definition"),
              "r4-pick-fresher": ("earlier", "Pick + a touch fresher"),
              "r4-pick-hint-smile": ("earlier", "Pick + a hint of a smile"),
              "r3-face-blend": ("earlier", "Blend · E, F with B, C, D"),
              "r3-face-toward-bcd": ("earlier", "Blend · mostly B, C, D"),
              "r2-face-grey": ("earlier", "B, C, D only · grey"), "r2-face-white": ("earlier", "B, C, D only · white"),
              "r2-face-black": ("earlier", "B, C, D only · black"),
              "r2-face-grey-light": ("earlier", "B, C, D only · lighter make-up"),
              "r2-face-grey--nb2": ("earlier", "B, C, D only · Nano Banana 2 dev")}
agen = {'name': 'Aria · generated', 'slug': 'aria-generated', 'agency': [], 'edge': 'made 2026-11-10', 'assets': []}
for e in ledger:
    if e.get('tag') != 'aria' or e.get('status') != 'done' or e.get('hide') or e['slot'] not in ARIA_PIECE:
        continue
    role, label = ARIA_PIECE[e['slot']]
    kept = KEEP_ARIA + os.path.basename(e['files'][0])
    w, h = probe(kept)
    agen['assets'].append({'role': role, 'star': False, 'pick': f"{e['tag']}.{e['slot']}", 'label': label,
                           'name': f"{label}. {MODELS.get(e['model'], e['model'])}, {len(e['refs'])} reference pictures, ${e['usd']:.3f}",
                           'w': w, 'h': h, 'f': number(kept), 'url': '', 'path': kept, 'added': e['at'][:10]})
if agen['assets']:
    spent_aria = sum(e['usd'] for e in ledger if e.get('sent') and e.get('tag') == 'aria')
    agen['assets'].sort(key=lambda a: [v[1] for v in ARIA_PIECE.values()].index(a['label']))
    agen['note'] = ("The locked face. Earlier takes are the faces you passed over. The body work is in the "
                    f"section below. Aria so far: ${spent_aria:.2f}; all experiments "
                    f"${sum(e['usd'] for e in ledger if e.get('sent')):.2f} of the $5.00.")
    out.insert(1, agen)
    print(agen['name'], len(agen['assets']))

# --- Aria, the body experiments (rounds 5 to 8) ---
EXP_ROWS = [["frompick", "Full body from your pick"], ["fromswap", "Made from the fill-in"], ["swap", "Fill-in on the real picture"], ["other", "Other ways"],
            ["r6", "Six models, two ways"], ["r5", "Round 5, rejected"]]
EXP = {"r9-full-front-1": ("frompick", "Straight front · take 1"), "r9-full-front-2": ("frompick", "Straight front · take 2"),
       "r9-full-front-tall": ("frompick", "Straight front · tall picture"),
       "r9-full-same-pose": ("frompick", "The pick's own pose, down to the feet"),
       "r8-bust-from-swap-1": ("fromswap", "Bust-up · take 1"), "r8-bust-from-swap-2": ("fromswap", "Bust-up · take 2"),
       "r8-body-from-swap-1": ("fromswap", "Full body · take 1"), "r8-body-from-swap-2": ("fromswap", "Full body · take 2"),
       "r7-swap-red--seedream": ("swap", "YOUR PICK · Seedream 5.5"), "r7-swap-red--wan27pro": ("swap", "Wan 2.7 Pro"),
       "r7-swap-red--wan27": ("swap", "Wan 2.7"),
       "r7-enlarge-bust--seedream": ("other", "Bust-up, one change: bigger"),
       "r7-cupsize-bust--seedream": ("other", "Bust-up, size in plain measures"),
       "r7-enlarge-body--seedream": ("other", "Full body, one change: bigger"),
       "r7-half--seedream": ("other", "Half body · Seedream 5.5"), "r7-half--wan27pro": ("other", "Half body · Wan 2.7 Pro"),
       "r5-bust-front-1": ("r5", "Bust-up · take 1"), "r5-bust-front-2": ("r5", "Bust-up · take 2"),
       "r5-body-front-1": ("r5", "Full body · take 1"), "r5-body-front-2": ("r5", "Full body · take 2")}
MK = {"seedream-2k": "Seedream 5.5 2K", "seedream-1k": "Seedream 5.5 1K", "wan27pro": "Wan 2.7 Pro", "wan27": "Wan 2.7"}
exp = {'name': 'Aria · body experiments', 'slug': 'aria-body', 'agency': [], 'edge': 'the locked face on the real body',
       'rows': EXP_ROWS, 'assets': []}
for i, e in enumerate(ledger):
    if e.get('tag') != 'aria' or e.get('status') != 'done':
        continue
    slot = e['slot']
    if slot in EXP:
        role, label = EXP[slot]
    elif slot.startswith(('r10-', 'r11-', 'r12-', 'r13-', 'r14-', 'r15-')):
        role, label = 'other', slot
    elif slot.startswith('r6-'):
        piece, mk, way = slot[3:].split('--')
        role = 'r6'
        label = f"{'Bust-up' if piece == 'bust' else 'Full body'} · {MK[mk]} · {'describe' if way == 'D' else 'edit the body'}"
    else:
        continue
    kept = KEEP_ARIA + os.path.basename(e['files'][0])
    w, h = probe(kept)
    exp['assets'].append({'role': role, 'star': False, 'pick': f"{e['tag']}.{e['slot']}", 'label': label,
                          'name': f"{label}. {MODELS.get(e['model'], e['model'].split('/')[1])}, {len(e['refs'])} reference pictures, ${e['usd']:.3f}",
                          'w': w, 'h': h, 'f': number(kept), 'url': '', 'path': kept, 'added': e['at'][:10],
                          '_o': (list(EXP).index(slot) if slot in EXP else 100 + i)})
exp['assets'].sort(key=lambda a: a['_o'])
for a in exp['assets']:
    del a['_o']
nb_blocked = len([e for e in ledger if e.get('tag') == 'aria' and 'blocked' in str(e.get('status')) and 'nano-banana' in e['model']])
exp['note'] = ("Full body from your pick: made from your pick and the locked face only. Fill-in: her face put into the real red-set picture in place of the painted-over one, with white underwear; "
               "the body in those is the real body. Made from the fill-in: a straight front bust-up and full body built "
               f"from those pictures. Not here: all {nb_blocked} Nano Banana jobs, which were blocked.")
out.insert(2, exp)
print(exp['name'], len(exp['assets']))

# --- What Daniel kept (2026-11-10, read from the page's keeps/ collection into keeps.json): the Aria generations he did
#     not tick come off the sheet, and so does the model comparison; Anna's 24 are finished and stay. Files stay on disk. ---
if os.path.exists("keeps.json"):
    kept_aria = set(json.load(open("keeps.json"))["aria"])
    FINAL_ARIA = {"aria.r4-pick-defined": ("face", "Front · your face no. 1"),
                  "aria.r15-profile-left-1": ("face", "Left profile · take 1"),
                  "aria.r15-profile-left-2": ("face", "Left profile · take 2"),
                  "aria.r15-profile-left-3": ("face", "Left profile · take 3"),
                  "aria.r15-profile-right-1": ("face", "Right profile · take 1"),
                  "aria.r15-profile-right-2": ("face", "Right profile · take 2"),
                  "aria.r15-profile-right-3": ("face", "Right profile · take 3"),
                  "aria.r15-face-34-left": ("face", "Three-quarter, to the left"),
                  "aria.r15-face-34-right": ("face", "Three-quarter, to the left, less turned"),
                  "aria.r15-face-34-left-away": ("face", "Three-quarter, to the left, looking away"),
                  "aria.r15-face-34-right-v2": ("face", "Three-quarter, to the right"),
                  "aria.r15-face-from-above": ("face", "From slightly above"),
                  "aria.r15-face-from-below": ("face", "From slightly below"),
                  "aria.r13-bust-tight": ("body", "Bust-up"),
                  "aria.r15-bust-profile-left": ("body", "Bust-up, from her left"),
                  "aria.r15-bust-profile-right": ("body", "Bust-up, from her right"),
                  "aria.r12-fill-red-defined-1": ("body", "Half body · your body no. 3"),
                  "aria.r13-full-front-1": ("body", "Front"),
                  "aria.r15-body-left-1": ("body", "Left side · take 1"),
                  "aria.r15-body-left-2": ("body", "Left side · take 2"),
                  "aria.r15-body-right-1": ("body", "Right side · take 1"),
                  "aria.r15-body-right-2": ("body", "Right side · take 2"),
                  "aria.r15-body-back-1": ("body", "Back · take 1"),
                  "aria.r15-body-back-2": ("body", "Back · take 2"),
                  "aria.r14-body-front-relaxed-hip": ("body", "Front, relaxed: hand on hip"),
                  "aria.r14-body-front-relaxed-thighs": ("body", "Front, relaxed: hands at her thighs"),
                  "aria.r14-body-front-relaxed-aside": ("body", "Front, relaxed: looking aside"),
                  "aria.r13-expr-soft-smile": ("expressions", "Soft smile"),
                  "aria.r13-expr-eyes-left": ("expressions", "Eyes to the left"),
                  "aria.r13-expr-eyes-right": ("expressions", "Eyes to the right"),
                  "aria.r13-expr-eyes-down": ("expressions", "Eyes down"),
                  "aria.r15-expr-smile-tilt": ("expressions", "Soft smile, head tilted"),
                  "aria.r15-expr-smirk": ("expressions", "Small smirk"),
                  "aria.r15-expr-lips-parted": ("expressions", "Lips parted"),
                  "aria.r15-expr-look-up-away": ("expressions", "Looking up and away"),
                  "aria.r15-expr-soft-pout": ("expressions", "Slight pout"),
                  "aria.r4-pick-black-hair": ("earlier", "Face no. 2 · blacker hair"),
                  "aria.r12-fill-red-defined-2": ("earlier", "Body no. 4")}
    pool = {a['pick']: a for sec in (agen, exp) for a in sec['assets']}
    agen['assets'] = []
    for pick, (role, label) in FINAL_ARIA.items():
        if pick in pool and (pick in kept_aria):
            agen['assets'].append({**pool[pick], 'role': role, 'label': label})
    agen['rows'] = [["face", "Face"], ["body", "Body"], ["expressions", "Expressions"],
                    ["earlier", "Your other keeps, not used for the set"]]
    agen['name'], agen['edge'] = 'Aria · her set', 'built 2026-11-10 from your face no. 1 and body no. 3'
    agen['note'] = ("Her set. The ones with a green ring are what you kept; the rest are new: profiles, body sides and "
                    "back, more face angles and more mild expressions. Tick Keep on the ones that pass.")
    out = [c for c in out if c is not exp and c is not cmp_]
    print('kept for Aria:', len(agen['assets']))

# --- Katzu (tag "katzu" in the ledger): her face first; the body will be Aria's with Katzu's face put in ---
KEEP_KATZU = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/katzu/"
KATZU = {"r2-face-from-defined-further": ("face", "Front · face A"), "r4-profile-left-1": ("face", "Left profile"),
         "r4-profile-right-1": ("face", "Right profile"),
         "r5-face-from-above": ("face", "From slightly above · new"), "r5-face-from-below": ("face", "From slightly below · new"),
         "r4-bust-up-head-1": ("body", "Bust-up · take 1"), "r4-bust-up-head-2": ("body", "Bust-up · take 2"),
         "r4-half-body-head-1": ("body", "Half body · take 1"), "r4-half-body-head-2": ("body", "Half body · take 2"),
         "r3-front--face-A": ("body", "Front"),
         "r7-left-side-round": ("body", "Left side · rounder bottom"), "r7-left-side-rounder": ("body", "Left side · biggest bottom"),
         "r6-left-side-slimmer": ("body", "Left side · slim, before"),
         "r7-right-side-round": ("body", "Right side · rounder bottom"), "r7-right-side-rounder": ("body", "Right side · biggest bottom"),
         "r6-right-side-slimmer": ("body", "Right side · slim, before"),
         "r3-back--face-A": ("body", "Back"),
         "r3-relaxed-hip--face-A": ("body", "Front, relaxed: hand on hip"),
         "r3-relaxed-thighs--face-A": ("body", "Front, relaxed: hands at her thighs"),
         "r3-relaxed-aside--face-A": ("body", "Front, relaxed: looking aside"),
         "r5-expr-soft-smile": ("expressions", "Soft smile"), "r5-expr-eyes-left": ("expressions", "Eyes to the left"),
         "f1-expr-eyes-right-mirror": ("expressions", "Eyes to the right"), "r5-expr-eyes-down": ("expressions", "Eyes down"),
         "r5-expr-look-up-away": ("expressions", "Looking up and away"),
         "r2-face-from-take1": ("earlier", "Face B"), "r1-face-1": ("earlier", "Front · take 1"),
         "r1-face-2": ("earlier", "Front · take 2"), "r1-face-defined": ("earlier", "Front · a touch more definition")}
kz = {'name': 'Katzu · her set', 'slug': 'katzu-generated', 'agency': [], 'edge': 'built 2026-11-10 from face A on Aria\'s body',
      'rows': [["face", "Face"], ["body", "Body"], ["expressions", "Expressions · new"],
               ["earlier", "Your other keeps, not used for the set"]], 'assets': []}
for e in ledger:
    if e.get('tag') != 'katzu' or e.get('status') != 'done' or e.get('hide') or e['slot'] not in KATZU:
        continue
    role, label = KATZU[e['slot']]
    kept = KEEP_KATZU + os.path.basename(e['files'][0])
    w, h = probe(kept)
    kz['assets'].append({'role': role, 'star': False, 'pick': f"katzu.{e['slot']}", 'label': label,
                         'name': f"{label}. Seedream 5.5 edit, {len(e['refs'])} reference pictures, ${e['usd']:.3f}",
                         'w': w, 'h': h, 'f': number(kept), 'url': '', 'path': kept, 'added': e['at'][:10]})
if kz['assets']:
    kz['assets'].sort(key=lambda a: [v[1] for v in KATZU.values()].index(a['label']))
    kz['note'] = ("Her set, in the same slots as Aria's. Green rings are what you kept. The side views now have a "
                  "slim waist with a fuller, rounder bottom, in two strengths per side, beside the slim take they were "
                  "made from. Tick what passes.")
    out.insert(0, kz)
    print(kz['name'], len(kz['assets']))

# --- Elena (tag "elena" in the ledger; Valentine shares her face): the face first ---
KEEP_ELENA = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/elena/"
ELENA = {"r9-face-front--seedream-exact": ("face", "Front"), "r9-profile-left--seedream-exact": ("face", "Left profile"),
         "r9-profile-right--seedream-exact": ("face", "Right profile"),
         "r11-angle-above-1": ("face", "From above"), "r11-angle-above-2": ("face", "From slightly above · new"),
         "r11-angle-below-1": ("face", "From below"), "r11-angle-below-2": ("face", "From slightly below · new"),
         "r11-angle-34-left": ("face", "Three-quarter, to the left · new"),
         "r11-angle-34-right": ("face", "Three-quarter, to the right · new"),
         "r11-angle-34-left-away": ("face", "Three-quarter, to the left, looking away · new"),
         "r11-angle-turn-slight": ("face", "Turned to the right, ear showing · new"),
         "r11-bust-tight-face": ("body", "Bust-up"), "r11-bust-wide-face": ("body", "Bust-up · new, wider"),
         "r11-bust-tall-face": ("body", "Bust-up · new, tall picture"),
         "r9-half-body-exact": ("body", "Half body"),
         "r6-body-front-neutral-1-face": ("body", "Front"), "r5-body-side-real-face": ("body", "Left side"),
         "r7-body-right-side-mirror": ("body", "Right side"), "r5-body-back-real": ("body", "Back"),
         "r7-relaxed-hip-face": ("body", "Front, relaxed: hand on hip"),
         "r7-relaxed-thighs-face": ("body", "Front, relaxed: hands at her thighs"),
         "r7-relaxed-aside-face": ("body", "Front, relaxed: looking aside"),
         "r9-expr-soft-smile--seedream-exact": ("expressions", "Soft smile"),
         "f1-expr-eyes-left-mirror": ("expressions", "Eyes to the left"),
         "r9-expr-eyes-right--seedream-exact": ("expressions", "Eyes to the right"),
         "r9-expr-eyes-down--seedream-exact": ("expressions", "Eyes down"),
         "r9-expr-look-away--seedream-exact": ("expressions", "Looking away")}
el = {'name': 'Elena · her set', 'slug': 'elena-generated', 'agency': [], 'edge': 'built 2026-11-10; Valentine shares it', 'assets': [],
      'rows': [["face", "Face"], ["body", "Body"], ["expressions", "Expressions"]]}
for e in ledger:
    if e.get('tag') != 'elena' or e.get('status') != 'done' or e.get('hide') or e['slot'] not in ELENA:
        continue
    role, label = ELENA[e['slot']]
    kept = KEEP_ELENA + os.path.basename(e['files'][0])
    w, h = probe(kept)
    el['assets'].append({'role': role, 'star': False, 'pick': f"elena.{e['slot']}", 'label': label,
                         'name': label + ". " + (e['prompt'] if e['model'].startswith('local') else f"Seedream 5.5 edit, {len(e['refs'])} reference pictures, ${e['usd']:.3f}"),
                         'w': w, 'h': h, 'f': number(kept), 'url': '', 'path': kept, 'added': e['at'][:10]})
if el['assets']:
    el['assets'].sort(key=lambda a: [v[1] for v in ELENA.values()].index(a['label']))
    el['note'] = ("Her finished set: the 19 pictures you kept. Valentine shares it. The full-body pictures still have the "
                  "necklace.")
    out.insert(0, el)
    print(el['name'], len(el['assets']))

# --- Isa (Ember in Ascensus), the starting point (2026-11-10): her saved pictures, lettered so Daniel can point ---
OE = "orig/074243ff-364a-41ea-ba00-142b52f75acf_"
isa0 = {'name': 'Isa · starting point', 'slug': 'isa-start', 'agency': [], 'edge': 'her saved pictures, to choose from',
        'assets': [], 'note': ("Which face is Isa, and which body? The faces differ in make-up and filter; the two body "
                               "sheets are two different builds.")}
for role, tag, f, said in [
    ('face', 'A', "1792928577774-0a4d7de5.png", "her default face, a filtered selfie, 464×848"),
    ('face', 'B', "1792928580008-35d6173a.png", "second selfie, 464×848"),
    ('face', 'C', "1792928587998-bcc627f3.png", "portrait in white lace, more natural"),
    ('face', 'D', "1792987356590-fee0f935.png", "four-angle sheet in a white tank top"),
    ('face', 'E', "1792930533615-139897ec.png", "four-angle sheet, the larger one"),
    ('body', '1', "1792930673177-08a1e414.png", "slimmer build, lace set, standing straight"),
    ('body', '2', "1792986557379-ac0f717c.png", "curvier build, bikini, her default body"),
]:
    src = OE + f
    w, h = probe(src)
    isa0['assets'].append({'role': role, 'star': False, 'label': f"{tag} · {said.split(',')[0]}", 'name': f"{tag}: {said}",
                           'w': w, 'h': h, 'f': number(src), 'url': '', 'path': src, 'added': '2026-10'})
out.insert(0, isa0)

# --- Isa (tag "isa" in the ledger) ---
KEEP_ISA = "/Users/daniel/Projects/ASCENSUS/opus5-changes/2026-11-10-references/isa/"
ISA = {"r2-face-rested-like-sheet": ("face", "Front"), "r1-face-studio": ("face", "Front · no make-up look"),
       "r4-profile-left-down-2": ("face", "Left profile · take 1"), "r4-profile-left-down-3": ("face", "Left profile · take 2"),
       "r4-profile-left-mirror": ("face", "Left profile · take 3"),
       "r3-profile-right-tucked-v2": ("face", "Right profile"),
       "r3-angle-34-left": ("face", "Three-quarter, to the left"),
       "r3-angle-above": ("face", "From above"), "r3-angle-below-v2": ("face", "From below, head turned"),
       "r6-bust-tight-face": ("body", "Bust-up · new, tight"), "r6-bust-wide-face": ("body", "Bust-up"),
       "r6-bust-tall-face": ("body", "Bust-up · new, tall picture"), "r5-half-body-face": ("body", "Half body"),
       "r5-front-face": ("body", "Front"),
       "r5-left-side-mirror": ("body", "Left side"),
       "r5-side-face": ("body", "Right side"),
       "r1-body-back-kept": ("body", "Back"),
       "f1-relaxed-hip-1-face": ("body", "Front, relaxed: hand on hip"),
       "f1-relaxed-thighs-2-face": ("body", "Front, relaxed: hands at her thighs"),
       "r5-relaxed-aside-face": ("body", "Front, relaxed: looking aside"),
       "r3-expr-soft-smile": ("expressions", "Soft smile"), "r3-expr-eyes-left": ("expressions", "Eyes to the left"),
       "r3-expr-eyes-right": ("expressions", "Eyes to the right"),
       "f1-expr-eyes-down-2": ("expressions", "Eyes down"), "r3-expr-look-up-away": ("expressions", "Looking up and away")}
# the kept front and right side are shown with the locked face set in; they keep the tick of the picture they came from
ISA_PICK = {"r5-front-face": "isa.r1-body-front-kept", "r5-side-face": "isa.r3-side-from-kept-2"}
isa = {'name': 'Isa · her set', 'slug': 'isa-generated', 'agency': [], 'edge': 'built 2026-11-10', 'assets': [],
       'rows': [["face", "Face"], ["body", "Body"], ["expressions", "Expressions"]]}
for e in ledger:
    if e.get('tag') != 'isa' or e.get('status') != 'done' or e.get('hide') or e['slot'] not in ISA:
        continue
    role, label = ISA[e['slot']]
    kept = KEEP_ISA + os.path.basename(e['files'][0])
    w, h = probe(kept)
    isa['assets'].append({'role': role, 'star': False, 'pick': ISA_PICK.get(e['slot'], f"isa.{e['slot']}"), 'label': label,
                          'name': label + ". " + (e['prompt'] if e['model'].startswith('local') else f"Seedream 5.5 edit, {len(e['refs'])} reference pictures, ${e['usd']:.3f}"),
                          'w': w, 'h': h, 'f': number(kept), 'url': '', 'path': kept, 'added': e['at'][:10]})
if isa['assets']:
    isa['assets'].sort(key=lambda a: [v[1] for v in ISA.values()].index(a['label']))
    isa['note'] = "Her finished set: the 23 pictures you kept."
    out.insert(0, isa)

# --- the gaps (2026-11-10): the slots four of the five sets have and one lacks; new takes to tick ---
FILL = [("anna", "f1-bust-up-1", "Bust-up · take 1"), ("anna", "f1-bust-up-2", "Bust-up · take 2"),
        ("anna", "f1-half-body-1", "Half body · take 1"), ("anna", "f1-half-body-2", "Half body · take 2"),
        ("anna", "f1-face-from-above", "Face from above"),
        ("anna", "f1-face-from-below-2", "Face from below · shoulders square"),
        ("anna", "f1-face-from-below", "Face from below · body turned"),
        ("anna", "f1-expr-look-up-away", "Looking up and away"),
        ("isa", "r5-left-side-mirror", "Left side · her right side mirrored"),
        ("isa", "f1-relaxed-hip-1-face", "Relaxed: hand on hip · take 1"),
        ("isa", "f1-relaxed-hip-2-face", "Relaxed: hand on hip · take 2"),
        ("isa", "f1-relaxed-thighs-1-face", "Relaxed: hands at her thighs · take 1"),
        ("isa", "f1-relaxed-thighs-2-face", "Relaxed: hands at her thighs · take 2"),
        ("isa", "f1-expr-eyes-down-1", "Eyes down · take 1"), ("isa", "f1-expr-eyes-down-2", "Eyes down · take 2"),
        ("katzu", "f1-expr-eyes-right", "Eyes to the right"),
        ("katzu", "f1-expr-eyes-right-mirror", "Eyes to the right · her eyes-left picture mirrored"),
        ("elena", "f1-expr-eyes-left-exact", "Eyes to the left"),
        ("elena", "f1-expr-eyes-left-mirror", "Eyes to the left · her eyes-right picture mirrored")]
KEEP_OF = {"anna": KEEP, "isa": KEEP_ISA, "katzu": KEEP_KATZU, "elena": KEEP_ELENA}
fill = {'name': 'Missing pieces · new', 'slug': 'fill', 'agency': [], 'edge': 'made 2026-11-10', 'assets': [],
        'rows': [["anna", "Anna Lush"], ["isa", "Isa"], ["katzu", "Katzu"], ["elena", "Elena"]],
        'note': ("The slots four of the five sets have and one lacks. Tick one per slot and it joins that set.")}
for tag, slot, label in FILL:
    e = next((e for e in ledger if e.get('tag') == tag and e['slot'] == slot and e.get('status') == 'done'), None)
    if not e:
        continue
    kept = KEEP_OF[tag] + os.path.basename(e['files'][0])
    w, h = probe(kept)
    fill['assets'].append({'role': tag, 'star': False, 'pick': f"{tag}.{slot}", 'label': label,
                           'name': label + ". " + (e['prompt'] if e['model'].startswith('local') else f"Seedream 5.5 edit, {len(e['refs'])} reference pictures, ${e['usd']:.3f}"),
                           'w': w, 'h': h, 'f': number(kept), 'url': '', 'path': kept, 'added': e['at'][:10]})
if False and fill['assets']:      # the ticked ones joined their sets
    out.insert(0, fill)
    print(fill['name'], len(fill['assets']))

json.dump(fileno, open("numbers.json", "w"), ensure_ascii=False, indent=0)
data ={'team': 'Ascensus Lab', 'asof': '2026-11-10', 'template': template, 'characters': out}
t = open('template.html').read()
open('site/team-references.html', 'w').write(t.replace('__DATA__', json.dumps(data, ensure_ascii=False).replace('</', '<\\/')))
used = {a['f'] for c in out for a in c['assets']} | {s['f'] for g in template['groups'] for s in g['slots'] if s['f']}
print(len(fileno), 'numbers;', len(used), 'on the sheet')
print('MADE', json.dumps(sorted(made)))
print('UNUSED', json.dumps(sorted(f"{d}/{n}.jpg" for n in set(fileno.values()) - used for d in 'gb')))
bad = verify()
print('VERIFY', ('every preview' if os.environ.get("FULL") else f'each of the {len(made)} new previews') + ' matches its source' if not bad else f'{len(bad)} MISMATCHES:\n' + '\n'.join(bad))
