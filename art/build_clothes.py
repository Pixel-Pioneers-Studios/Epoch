"""Builds the clothes of 430 BCE (Epoch V) for the people art/build_people.py makes, one GLB for each body they fit.

    blender -b --factory-startup -P art/build_clothes.py -- public/models [preview_dir] [clothes_m,clothes_f,clothes_you]

clothes_m / clothes_f fit tribe_m / tribe_f, clothes_you the traveler in `traveler_hide`. Each holds `tunic`, `mantle` and
`sandals` (with `_lo` versions) on the same armature as the body, and no body: the game (models.ts, `reclothe`) hangs them
on the skeleton it already has, in place of the hide wrap, the cord and the foot wraps.

The materials are called what the game already knows how to draw: `coat` (woven cloth) for the tunic, `pants` (woven cloth)
for the mantle, `boot` (leather) for the sandals. They are painted in greys and near-white, so one tint colours each.
"""
import math, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector, Quaternion, noise  # noqa: E402
import build_models as B  # noqa: E402
import build_people as P  # noqa: E402
from build_people import ss  # noqa: E402
from sdf import Sdf  # noqa: E402

WAIST = 1.045


def skirt(S, top, hem, grow=0.0):
    """Cloth hanging from the waist: `top` and `hem` are (z, half width, half depth)."""
    (z1, a1, b1), (z0, a0, b0) = top, hem

    def f(x, y, z):
        t = np.clip((z1 - z) / (z1 - z0), 0, 1) ** 0.8
        a, b = a1 + (a0 - a1) * t + grow, b1 + (b0 - b1) * t + grow
        d = (np.sqrt((x / a) ** 2 + ((y - 0.012) / b) ** 2) - 1) * np.minimum(a, b)
        return np.maximum(np.maximum(d, z - z1), z0 - 0.04 - z)
    S.add(f, (-a0 - grow - 0.03, -b0 - grow - 0.03, z0 - 0.05), (a0 + grow + 0.03, b0 + grow + 0.05, z1), k=0.05)


def folds(ob, n, amp, hem, seed=0.0, chest=0.004):
    """Cloth falls in folds: shallow at the belt, deep at the hem, and finer ones over the chest, down from the pins."""
    def f(co, no):
        a = math.atan2(co.x, co.y)
        w = noise.noise(Vector((co.x * 5, co.y * 5, co.z * 1.4 + seed))) * 1.7
        down = ss(WAIST, hem, co.z)
        if co.z < WAIST:
            return amp * (0.25 + 0.75 * down) * (math.cos(a * n + w * 2.2) * 0.75 + 0.35 * math.cos(a * n * 1.9 - w * 3 + seed))
        return chest * math.cos(co.x * 95 + w * 3 + co.z * (14 if co.x > 0 else -14))
    B.push(ob, f)


def trim(ob, gone, rounds=10):
    """Take away what `gone(co)` picks, and draw the new edge smooth."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    old = {v for v in bm.verts if v.is_boundary}
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if gone(v.co)], context="VERTS")
    edge = [v for v in bm.verts if v.is_valid and v.is_boundary and v not in old]
    near = {v: [e.other_vert(v) for e in v.link_edges if e.is_boundary] for v in edge}
    for _ in range(rounds):
        to = {v: v.co * 0.4 + sum((q.co for q in n), Vector()) * (0.6 / len(n)) for v, n in near.items() if n}
        for v, c in to.items():
            v.co = c
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def neck(co, a, b, y=0.0, z=1.6, c=0.075):
    """Inside the opening for the head."""
    return (co.x / a) ** 2 + ((co.y - y) / b) ** 2 + ((co.z - z) / c) ** 2 < 1


def shoulders(name, grow, f, edge, low, res=0.0062):
    """What lies over the shoulders, made apart from the rest: an arm hangs beside the chest, and built as one they melt."""
    S = Sdf(grow)
    P.arms(S, f, hands=False)
    ob = S.build(name, res=res, box=((-0.34, -0.2, low - 0.03), (0.34, 0.2, 1.64)))
    return trim(ob, lambda co: co.z < low + (abs(co.x) - 0.12) * 0.25 or abs(co.x) > edge + (co.z - 1.5) * 0.25)


def legs_of(ob, hem):
    """Below the belt cloth goes with the legs, blended across the middle, so a stride stretches it and no knee comes through."""
    names = {g.index: g.name for g in ob.vertex_groups}
    want = ("hips", "thigh.L", "thigh.R", "shin.L", "shin.R")
    for n in want:
        if n not in ob.vertex_groups:
            ob.vertex_groups.new(name=n)
    for v in ob.data.vertices:
        z = v.co.z
        if z > 0.97:
            continue
        old = {names[g.group]: g.weight for g in v.groups if g.group in names}
        own = float(ss(0.97, 0.86, z))                      # how much of this rule, against what was copied from the skin
        leg, right = 0.88 * float(ss(0.96, 0.76, z)), float(ss(-0.11, 0.11, v.co.x))
        shin = 0.62 * float(ss(0.58, 0.42, z))
        new = {"hips": 1 - leg, "thigh.L": leg * (1 - right) * (1 - shin), "thigh.R": leg * right * (1 - shin),
               "shin.L": leg * (1 - right) * shin, "shin.R": leg * right * shin}
        for g in list(v.groups):
            ob.vertex_groups[g.group].remove([v.index])
        for n in set(old) | set(new):
            w = old.get(n, 0) * (1 - own) + new.get(n, 0) * own
            if w > 0.01:
                ob.vertex_groups[n].add([v.index], w, "REPLACE")


def light(ob, tris):
    """`<name>_lo`, for people further off than a few steps."""
    lo = ob.copy()
    lo.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(lo)
    lo.name = lo.data.name = ob.name + "_lo"
    arm = next(m.object for m in lo.modifiers if m.type == "ARMATURE")
    lo.modifiers.clear()
    P.slim(lo, tris)
    lo.modifiers.new("Armature", "ARMATURE").object = arm
    lo.hide_render = True
    return lo


def build(name):
    f, you = name == "clothes_f", name == "clothes_you"
    P.reset()
    P.be("traveler" if you else "tribe_f" if f else "tribe_m", f)
    bones = P.human_bones(f) + P.face_bones(f)
    arm = P.armature(bones)
    J = P.human_joints(f)
    body = P.build_body(f)
    B.paint(body, lambda co, n: (1, 1, 1))
    P.set_mat(body, P.material("skinp", P.srgb(0xb07a52)))
    hem = 0.30 if f else 0.575
    wide = (0.235, 0.205) if f else (0.225, 0.19)

    # --- the tunic: a tube of wool, pinned on the shoulders and pulled up through the belt so that it hangs over it
    edge = J["sh"][0] + (0.045 if f else 0.06)
    S = Sdf(0.017)
    P.torso(S, f)
    S.ell((0, 0.012, 1.075), (0.152 if f else 0.158, 0.112, 0.045), k=0.03)
    skirt(S, (1.02, 0.158 if f else 0.15, 0.122), (hem, *wide))
    S.ell((0, 0.014, 0.84), (0.196 if f else 0.178, 0.148, 0.23), k=0.05)      # room for hips and the top of a stride
    tunic = S.build("tunic", res=0.0065, box=((-0.32, -0.3, hem - 0.03), (0.32, 0.32, 1.66)))
    B.cut(tunic, (0, 0, hem), (0, 0, -1), ragged=0.004, freq=9, seed=4)
    tunic = B.join([tunic, shoulders("caps", 0.0175, f, edge, 1.40)], "tunic")
    trim(tunic, lambda co: neck(co, 0.115, 0.125, -0.02, 1.605, 0.085 if f else 0.07))
    folds(tunic, 11 if f else 9, 0.0125 if f else 0.0105, hem, 3)
    P.slim(tunic, 4600 if f else 3800)
    bm = bmesh.new()                                        # rows of vertices for the woven border to sit on
    bm.from_mesh(tunic.data)
    for up in (0.016, 0.021, 0.047, 0.052):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, hem + up), plane_no=(0, 0, 1), dist=0.0008)
    bm.to_mesh(tunic.data)
    bm.free()
    B.smooth(tunic)

    def wool(co, n):
        k = 0.93 + 0.09 * noise.noise(co * 7) + 0.05 * noise.noise(co * 45)
        c = Vector((1, 0.985, 0.95)) * k
        up = co.z - hem
        if 0.0195 < up < 0.0485:         # a woven border at the hem
            c *= 0.42
        if co.z > 1.40 and abs(abs(co.x) - 0.105) < 0.012 and not f:
            c *= 0.75
        return tuple(c)
    B.paint(tunic, wool)
    P.set_mat(tunic, P.material("coat", P.srgb(0xe6dcc4)))
    belt = B.strip_on(tunic, [((math.sin(a) * 0.6, -math.cos(a) * 0.6, 1.018 + 0.005 * math.sin(a * 2)), (-math.sin(a), math.cos(a), 0)) for a in [i / 40 * math.tau for i in range(40)]], 0.026, 0.005, "belt5", closed=True)
    B.paint(belt, lambda co, n: tuple(Vector((0.30, 0.22, 0.15)) * (0.9 + 0.2 * math.sin(math.atan2(co.x, co.y) * 60 + co.z * 300))))
    P.set_mat(belt, tunic.data.materials[0])
    tunic = B.join([tunic, belt], "tunic")

    # --- the mantle: one great oblong of heavier wool, over the left shoulder (+x), round the back and under the right arm
    low = hem + (0.12 if f else -0.09)
    S = Sdf(0.032)
    P.torso(S, f)
    S.ell((0, 0.012, 1.075), (0.156 if f else 0.162, 0.116, 0.06), k=0.04)
    skirt(S, (1.04, 0.165, 0.13), (low, wide[0] + 0.004, wide[1] + 0.004), 0.021)
    S.ell((0, 0.014, 0.84), (0.202 if f else 0.184, 0.154, 0.23), k=0.05)
    # The end thrown back over the shoulder, hanging in a pleat before and behind.
    for y0, lean in ((-0.128, -0.045), (0.150, 0.045)):
        def tail(x, y, z, y0=y0, lean=lean):
            t = np.clip((1.45 - z) / 0.8, 0, 1)
            yc = y0 + lean * t + (0.003 + 0.006 * t) * np.sin(x * 120)
            return np.maximum(np.maximum(np.abs(x - 0.10 - 0.02 * t) - 0.06 - 0.02 * t, np.abs(y - yc) - 0.010), np.maximum(z - 1.47, 0.83 - z))
        S.add(tail, (0.0, -0.24, 0.78), (0.22, 0.24, 1.48), k=0.045)
    mantle = S.build("mantle", res=0.0068, box=((-0.34, -0.32, low - 0.04), (0.34, 0.34, 1.66)))
    B.cut(mantle, (0, 0, low), (-0.1, 0, -1), ragged=0.006, freq=8, seed=2)
    mantle = B.join([mantle, trim(shoulders("over", 0.032, f, edge + 0.035, 1.34), lambda co: co.x < 0.03, 2)], "mantle")
    trim(mantle, lambda co: (co.z - 1.545) - 1.5 * (co.x - 0.05) > 0 or neck(co, 0.105, 0.12, -0.01, 1.62, 0.085), 16)

    def sweep(co, n):                                       # its folds run round the body and up to the shoulder, not straight down
        w = noise.noise(co * 2.6)
        hang = float(ss(0.02, 0.05, co.x) * ss(0.20, 0.17, co.x) * ss(0.85, 0.95, co.z))
        u = co.z - co.x * 0.8 * float(ss(0.75, 1.1, co.z))
        c = math.cos(u * 46 + w * 3.2)
        return 0.0075 * (c * abs(c) ** 0.4) * (1 - 0.8 * hang) * (0.4 + 0.6 * float(ss(low - 0.05, 0.85, co.z)))
    B.push(mantle, sweep)
    P.slim(mantle, 4200)
    B.smooth(mantle)

    def heavy(co, n):
        k = 0.9 + 0.12 * noise.noise(co * 6) + 0.05 * noise.noise(co * 40)
        up = co.z - low - 0.1 * co.x
        rim = (co.x - 0.05) * -1.5 + (co.z - 1.545)
        return tuple(Vector((1, 0.98, 0.94)) * k * (0.45 if 0.012 < up < 0.035 or -0.05 < rim < -0.022 else 1))
    B.paint(mantle, heavy)
    P.set_mat(mantle, P.material("pants", P.srgb(0xcfc3a4)))

    # --- sandals: a leather sole and three straps, the foot bare between them
    S = Sdf(0.007)
    P.legs(S, f)
    bx = ((-0.24, -0.26, -0.03), (0.24, 0.14, 0.17))
    sole = S.build("sole", res=0.005, box=bx)
    B.cut(sole, (0, 0, 0.011), (0, 0, 1))
    P.slim(sole, 420)
    S = Sdf(0.0055)
    P.legs(S, f)
    ax = J["an"][0]

    def bands(x, y, z):
        x = np.abs(x)
        ring = np.abs(z - 0.112 + (y - 0.02) * 0.25) - 0.0065
        toes = np.maximum(np.abs(y + 0.105 + (x - ax) * 0.4) - 0.0065, 0.004 - z)
        arch = np.maximum(np.abs(y + 0.045 - z * 0.35) - 0.0065, 0.004 - z)
        line = np.maximum(np.maximum(np.abs(x - ax - 0.004) - 0.005, y + 0.0), 0.02 - z)
        return np.minimum(np.minimum(ring, toes), np.minimum(arch, np.maximum(line, z - 0.115)))
    S.cut(bands)
    straps = S.build("straps", res=0.0036, box=bx)
    P.slim(straps, 1300)
    sandals = B.join([sole, straps], "sandals")
    B.smooth(sandals)
    B.paint(sandals, lambda co, n: tuple(Vector((1, 0.95, 0.88)) * ((0.55 if co.z < 0.004 else 0.95) + 0.18 * noise.noise(co * 40))))
    P.set_mat(sandals, P.material("boot", P.srgb(0x7a5232)))

    B.bake_ao([body, tunic, sandals], rays=24, dist=0.2, strength=0.5)
    B.bake_ao([mantle], rays=24, dist=0.2, strength=0.45)
    P.skin_body(body, arm)
    # Over the shoulder it moves with the arm; anywhere lower an arm has no business pulling it.
    for o in (tunic, mantle):
        o.vertex_groups.new(name="sleeve").add([v.index for v in o.data.vertices if v.co.z > 1.38 and abs(v.co.x) > 0.12], 1.0, "REPLACE")
        B.skin_from(o, arm, body, arms="sleeve")
        legs_of(o, hem)
    B.skin_from(sandals, arm, body)

    if B.PREVIEW:
        pb = arm.pose.bones

        def rot(n, ang, axis=(1, 0, 0)):
            b = pb[n]
            q = b.bone.matrix_local.to_quaternion()
            b.rotation_mode = "QUATERNION"
            b.rotation_quaternion = q.inverted() @ Quaternion(Vector(axis), ang) @ q
        mantle.hide_render = True
        B.preview(name + "_tunic", center=(0, 0, 0.95), dist=5.6, angles=(-25, 160))
        mantle.hide_render = False
        B.preview(name + "_mantle", center=(0, 0, 0.95), dist=5.6, angles=(-25, 160))
        mantle.hide_render = True
        rot("thigh.L", 0.5), rot("shin.L", -0.1), rot("thigh.R", -0.42), rot("shin.R", -0.5), rot("upperarm.L", -0.6), rot("upperarm.R", 0.9)
        B.preview(name + "_stride", center=(0, 0, 0.95), dist=5.6, angles=(-60,))
        mantle.hide_render = False
        rot("thigh.L", 1.35), rot("shin.L", -1.6), rot("thigh.R", 1.35), rot("shin.R", -1.6)
        B.preview(name + "_sit", center=(0, 0, 0.95), dist=5.6, angles=(-50,))
        for b in pb:
            b.rotation_quaternion = (1, 0, 0, 0)
        B.preview(name + "_feet", center=(0, -0.05, 0.1), dist=1.6, angles=(-35,))
    light(tunic, 900 if f else 760)
    light(mantle, 700)
    light(sandals, 160)
    for o in list(bpy.context.scene.objects):
        if o.type == "MESH" and o.name.split("_lo")[0] not in ("tunic", "mantle", "sandals"):
            bpy.data.objects.remove(o)
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            print("BUILT", name, o.name, sum(len(q.vertices) - 2 for q in o.data.polygons), "tris")
    B.export(os.path.join(B.OUT, name + ".glb"))


if __name__ == "__main__":
    for n in ("clothes_m", "clothes_f", "clothes_you"):
        if not B.ONLY or n in B.ONLY:
            build(n)
