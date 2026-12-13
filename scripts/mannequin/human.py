# MQ2 (2026-12-13): the mannequin, rendered in Blender (headless). Run by build.py / turn.py:
#   blender -b --factory-startup -P scripts/mannequin/human.py -- <jobs.json> <out dir>
# The figure is MakeHuman's base human made with the MPFB extension (CC0 assets: base mesh, targets, default rig, the
# system assets pack's eyes, eyebrows, eyelashes and long01 hair — see public/figures/mannequin/SOURCE.txt), with our own
# materials: matte porcelain body, soft rose lips, dark eyes, charcoal hair. Every job sets the pose (bone rotations in
# degrees, shape keys for the smile) and the camera from scratch, then renders with Cycles (denoised) to <out>/<name>.png
# (transparent) or, for a turntable, <out>/<name>/NNNN.png.
import bpy, sys, json, math, os
from mathutils import Vector, Matrix, Euler

ARGS = sys.argv[sys.argv.index("--") + 1:]
JOBS = json.load(open(ARGS[0]))
OUT = ARGS[1]

from bl_ext.blender_org.mpfb.services.humanservice import HumanService  # noqa: E402

# ── the figure ──
PHENOTYPE = dict(gender=0.0, age=0.42, muscle=0.45, weight=0.42, proportions=1.0, height=0.6, cupsize=0.9, firmness=0.75,
                 race={"asian": 0.25, "caucasian": 0.6, "african": 0.15})
TARGETS = {  # a curvy figure like the agency's models (a store mannequin's smooth chest), a soft oval face; the smile keys
    # start at 0 (set per job)
    "hip-scale-horiz-incr": 0.5, "buttocks-volume-incr": 0.7, "nipple-point-decr": 1.0, "nipple-size-decr": 1.0, "breast-point-decr": 0.8,
    "measure-waist-circ-decr": 0.45, "stomach-pregnant-decr": 0.4,
    "head-oval": 0.6, "chin-width-decr": 0.3, "head-fat-decr": 0.4, "measure-neck-circ-decr": 0.3,
    "l-eye-scale-incr": 0.35, "r-eye-scale-incr": 0.35, "mouth-upperlip-volume-incr": 0.0,
    "mouth-angles-up": 0.0, "mouth-dimples-in": 0.0,
}


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    hi = HumanService._create_default_human_info_dict()
    hi["phenotype"].update(PHENOTYPE)
    hi["targets"] = [{"target": k, "value": v} for k, v in TARGETS.items()]
    hi["rig"] = "default"
    hi["eyes"] = "high-poly/high-poly.mhclo"
    hi["eyebrows"] = "eyebrow001/eyebrow001.mhclo"
    hi["eyelashes"] = "eyelashes01/eyelashes01.mhclo"
    hi["hair"] = "long01/long01.mhclo"
    s = HumanService.get_default_deserialization_settings()
    s["subdiv_levels"] = 1
    HumanService.deserialize_from_dict(hi, s)
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body = bpy.data.objects["Human"]
    turn = bpy.data.objects.new("turn", None)
    bpy.context.scene.collection.objects.link(turn)
    rig.parent = turn
    tuck(next(o for o in bpy.data.objects if o.name.endswith("long01")))
    materials(body)
    return rig, body, turn


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def tuck(hair):
    """a "tuck" shape key on the hair: the locks that fall past her cheeks, from the temples to the jaw, pushed back behind
    the ear line — so a profile shows her face (long01 covers the cheek otherwise). Set per job (keys: {"tuck": 1})."""
    if not hair.data.shape_keys:
        hair.shape_key_add(name="Basis")
    k = hair.shape_key_add(name="tuck", from_mix=False)
    mw = hair.matrix_world; inv = mw.inverted()
    for i, v in enumerate(hair.data.vertices):
        p = mw @ v.co
        w = smooth(1.575, 1.50, p.z) * smooth(1.25, 1.34, p.z) * smooth(0.035, 0.06, abs(p.x))
        if w > 0 and p.y < TUCK_Y:
            k.data[i].co = inv @ Vector((p.x, p.y + (TUCK_Y - p.y) * w, p.z))
    k.value = 0.0


TUCK_Y = -0.05  # just behind the cheekbone


def principled(name, color, rough=0.5, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    for k, v in kw.items():
        p.inputs[k].default_value = v
    return m, p


def materials(body):
    # the body: porcelain white, matte, a little neutral subsurface (default red radius bled into creases); the lips (MakeHuman's "lips" vertex group) soft rose
    me = body.data
    vg = body.vertex_groups["lips"].index
    att = me.attributes.new("lipmask", "FLOAT", "POINT")
    for v in me.vertices:
        w = 0.0
        for g in v.groups:
            if g.group == vg:
                w = g.weight
        att.data[v.index].value = w
    m, p = principled("porcelain", (0.86, 0.85, 0.83), 0.55, **{"Subsurface Weight": 0.08, "Subsurface Scale": 0.01, "Subsurface Radius": (1.0, 0.95, 0.9)})
    nt = m.node_tree
    a = nt.nodes.new("ShaderNodeAttribute"); a.attribute_name = "lipmask"
    ramp = nt.nodes.new("ShaderNodeMapRange"); ramp.inputs["From Min"].default_value = 0.45; ramp.inputs["From Max"].default_value = 0.95
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (0.86, 0.85, 0.83, 1); mix.inputs["B"].default_value = (0.73, 0.58, 0.56, 1)
    nt.links.new(a.outputs["Fac"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], p.inputs["Base Color"])
    body.data.materials.clear(); body.data.materials.append(m)
    for o in bpy.data.objects:
        if o.type != "MESH" or o is body:
            continue
        mat = o.active_material
        p = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        tex = next((n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE"), None)
        nt = mat.node_tree
        for l in list(p.inputs["Base Color"].links):
            nt.links.remove(l)
        if not p.inputs["Alpha"].links:  # the cornea, the strands' edges: the texture's alpha
            nt.links.new(tex.outputs["Alpha"], p.inputs["Alpha"])
        if "high-poly" in o.name:  # the eyes: from their texture, a black pupil, a dark iris, a white sclera
            bw = nt.nodes.new("ShaderNodeRGBToBW"); cr = nt.nodes.new("ShaderNodeValToRGB")
            e = cr.color_ramp.elements
            e[0].position = 0.10; e[0].color = (0.005, 0.005, 0.005, 1)
            e[1].position = 0.50; e[1].color = (0.92, 0.91, 0.90, 1)
            mid = e.new(0.16); mid.color = (0.05, 0.035, 0.028, 1)
            mid2 = e.new(0.33); mid2.color = (0.09, 0.07, 0.06, 1)
            nt.links.new(tex.outputs["Color"], bw.inputs["Color"]); nt.links.new(bw.outputs["Val"], cr.inputs["Fac"])
            nt.links.new(cr.outputs["Color"], p.inputs["Base Color"])
            p.inputs["Roughness"].default_value = 0.4
            for l in list(p.inputs["Alpha"].links):
                nt.links.remove(l)
            # the cornea (the texture's transparent part): clear, with a small sharp catch light
            out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
            glass = nt.nodes.new("ShaderNodeBsdfPrincipled")
            glass.inputs["Base Color"].default_value = (0, 0, 0, 1); glass.inputs["Roughness"].default_value = 0.06
            glass.inputs["Alpha"].default_value = 0.35
            mx = nt.nodes.new("ShaderNodeMixShader"); inv = nt.nodes.new("ShaderNodeMath"); inv.operation = "LESS_THAN"
            inv.inputs[1].default_value = 0.5
            nt.links.new(tex.outputs["Alpha"], inv.inputs[0]); nt.links.new(inv.outputs[0], mx.inputs[0])
            nt.links.new(p.outputs[0], mx.inputs[1]); nt.links.new(glass.outputs[0], mx.inputs[2])
            nt.links.new(mx.outputs[0], out.inputs["Surface"])
        elif "long01" in o.name:  # the hair: charcoal, its strand texture's light and alpha kept
            bw = nt.nodes.new("ShaderNodeRGBToBW"); mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = "RGBA"
            mul.inputs["A"].default_value = (0.022, 0.02, 0.019, 1); mul.inputs["B"].default_value = (0.11, 0.10, 0.095, 1)
            nt.links.new(tex.outputs["Color"], bw.inputs["Color"]); nt.links.new(bw.outputs["Val"], mul.inputs["Factor"])
            nt.links.new(mul.outputs["Result"], p.inputs["Base Color"])
            p.inputs["Roughness"].default_value = 0.42
            p.inputs["Specular IOR Level"].default_value = 0.6
        else:  # brows and lashes: near black
            p.inputs["Base Color"].default_value = (0.03, 0.028, 0.027, 1)
            p.inputs["Roughness"].default_value = 0.6
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "DITHERED"


# ── the studio ──
def studio():
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"; prefs.get_devices()
        for d in prefs.devices: d.use = True
        sc.cycles.device = "GPU"
    except Exception:
        sc.cycles.device = "CPU"
    sc.cycles.use_denoising = True
    sc.cycles.transparent_max_bounces = 48
    sc.cycles.max_bounces = 6
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Base Contrast" if "AgX - Base Contrast" in [i.identifier for i in sc.view_settings.bl_rna.properties["look"].enum_items] else "None"
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.75, 0.76, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.35
    rig = bpy.data.objects.new("lights", None); sc.collection.objects.link(rig)

    def area(name, loc, energy, size, color=(1, 1, 1)):
        l = bpy.data.objects.new(name, bpy.data.lights.new(name, "AREA"))
        l.data.energy = energy; l.data.size = size; l.data.color = color
        l.location = loc; sc.collection.objects.link(l); l.parent = rig
        c = l.constraints.new("TRACK_TO"); c.target = rig_target; c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
        return l
    global rig_target
    rig_target = bpy.data.objects.new("light_target", None); sc.collection.objects.link(rig_target)
    rig_target.location = (0, 0, 1.2)
    area("key", (-2.4, -3.0, 3.2), 520, 2.0)
    area("fill", (3.0, -2.2, 1.4), 90, 3.0, (0.96, 0.98, 1.0))
    area("rim", (1.2, 3.0, 2.8), 260, 1.6)
    return sc


def look(cam, target):
    d = (Vector(target) - cam.location)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def camera(sc, c):
    """c: target [x,y,z] (m), yaw (deg; 0 = in front of her, +90 = on her left side so her nose points left in the
    picture), pitch (deg; + = from above), dist (m), fh (frame height at the target, m)"""
    cam = sc.camera
    yaw, pitch, dist = math.radians(c.get("yaw", 0)), math.radians(c.get("pitch", 0)), c["dist"]
    t = Vector(c["target"])
    cam.location = t + Vector((math.sin(yaw) * math.cos(pitch) * dist, -math.cos(yaw) * math.cos(pitch) * dist, math.sin(pitch) * dist))
    look(cam, t)
    cam.data.sensor_fit = "VERTICAL"; cam.data.sensor_height = 24
    cam.data.lens = 24 * dist / c["fh"]
    cam.data.shift_y = c.get("shift_y", 0)
    cam.data.clip_start = 0.05


def pose(rig, body, p):
    """p["rot"]: [[bone, axis, degrees], …] — each bone turned about its own head around a WORLD axis, in order (parents
    first): x = nod (+ down), y = roll (+ lowers her left arm), z = turn (+ toward her left = the picture's right; she
    faces -Y). BASE (the arms down from the rig's A pose) comes first. p["keys"]: shape-key values (the smile)."""
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"; pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
    bpy.context.view_layer.update()
    for name, axis, deg in BASE + p.get("rot", []):
        pb = rig.pose.bones[name]
        if axis == "move":  # deg = [dx, dy, dz] in metres (the mouth's corners for the smile)
            pb.matrix = Matrix.Translation(Vector(deg)) @ pb.matrix
        elif axis.startswith("l"):  # lx / ly / lz: about the bone's own axis (the fingers' curl)
            pb.matrix = pb.matrix @ Matrix.Rotation(math.radians(deg), 4, axis[1].upper())
        else:
            h = pb.head.copy()
            r = Matrix.Rotation(math.radians(deg), 4, axis.upper())
            pb.matrix = Matrix.Translation(h) @ r @ Matrix.Translation(-h) @ pb.matrix
        bpy.context.view_layer.update()
    keys = body.data.shape_keys.key_blocks if body.data.shape_keys else []
    for kb in keys:
        for k in SMILE_KEYS:
            if kb.name.endswith(k):
                kb.value = p.get("keys", {}).get(k, TARGETS.get(k, 0))
    hair = next(o for o in bpy.data.objects if o.name.endswith("long01"))
    hair.data.shape_keys.key_blocks["tuck"].value = p.get("keys", {}).get("tuck", 0)
    bpy.context.view_layer.update()


SMILE_KEYS = ("mouth-angles-up", "mouth-dimples-in", "mouth-upperlip-volume-incr")
# the arms come down from the rig's A pose to hang relaxed (set by the jobs file's {"base": […]} entry)
BASE = []


def bone_world(rig, name, at="head"):
    b = rig.pose.bones[name]
    return rig.matrix_world @ (b.head if at == "head" else b.tail)


def run():
    rig, body, turn = build()
    sc = studio()
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
    info = {}
    for job in JOBS:
        if job.get("base"):
            BASE[:] = job["base"]; continue
        pose(rig, body, job.get("pose", {}))
        if job.get("probe"):
            info = {n: list(bone_world(rig, n)) for n in job["probe"]}
            info.update({n + ".tail": list(bone_world(rig, n, "tail")) for n in job["probe"]})
            json.dump(info, open(os.path.join(OUT, "probe.json"), "w"), indent=1)
            continue
        sc.render.resolution_x, sc.render.resolution_y = job["w"], job["h"]
        sc.render.resolution_percentage = 100
        sc.cycles.samples = job.get("samples", 48)
        camera(sc, job["cam"])
        frames = job.get("frames")
        if not frames:
            turn.rotation_euler = (0, 0, math.radians(job.get("turn", 0)))
            sc.render.filepath = os.path.join(OUT, job["name"] + ".png")
            bpy.ops.render.render(write_still=True)
            print("RENDERED", job["name"], flush=True)
            continue
        d = os.path.join(OUT, job["name"]); os.makedirs(d, exist_ok=True)
        floor = None
        if job.get("floor"):
            bpy.ops.mesh.primitive_plane_add(size=20); floor = bpy.context.object; floor.is_shadow_catcher = True
            bpy.ops.mesh.primitive_cylinder_add(radius=job["floor"]["disc"], depth=0.03, location=(0, 0, -0.011), vertices=96)  # its top 4 mm over the shadow catcher
            disc = bpy.context.object; bpy.ops.object.shade_smooth()
            dm, _ = principled("disc", (0.10, 0.10, 0.105), 0.45); disc.data.materials.append(dm)
        pose(rig, body, job.get("pose", {}))
        for f in range(job.get("from", 0), job.get("to", frames)):
            turn.rotation_euler = (0, 0, 2 * math.pi * f / frames)
            sc.render.filepath = os.path.join(d, f"{f:04d}.png")
            bpy.ops.render.render(write_still=True)
            print("FRAME", job["name"], f, flush=True)


run()
