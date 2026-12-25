"""Builds Sovereign's base form, the mech (PLAN.md section 4), in Blender. His human form is art/build_people.py `sovereign`.

    blender -b --factory-startup -P art/build_sovereign.py -- public/models [preview_dir]

Writes public/models/sovereign-mech.glb (never sovereign.glb, which is the man). 2.2 m to the top of the hood.

A machine built round a man: the steel stands round a pale man held upright in an open cage in its chest. His face and
shoulders show between the ribs, under the hood; his arms and legs run on inside the machine's. Through Epoch V the
player sees it only for a moment, when the human form breaks, so it is made to read in half a second from 20 m: a tall
hunched shape, heavy shoulders over a narrow waist, arms long to the knee, a pale face in a dark chest and the same cold
line of light as the seam at the man's neck (material `glow`, which the game draws unlit).

Hard surface: every part is rigid and moves with exactly one bone, so no steel bends. All parts are joined into one
skinned mesh (`mech`) with three materials: `mech` (steel, the paint and AO in vertex colours), `glow`, `mechflesh`.

Clips (glTF animations, one per NLA track), all in place; the game moves and turns the root:
  stand   2 s loop: dead still but for the hood, which turns a little and stops, as a sensor does
  walk    1.2 s loop: a long, heavy stride, one step every 0.6 s, the body dropping on each footfall
  turn    0.9 s: the hood turns first, the chest follows, the feet step round; it ends a quarter turn to its left
  reach   1.2 s: the right arm (bones .L) shoots out to head height and the fingers close, then it draws back
  stagger 1.4 s: struck from the front, it rocks back a step, arms thrown out, and rights itself

Same axes as the other art scripts: Z up, facing -Y; bone suffix L = -X (the machine's own right).
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Quaternion, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402
from build_models import Sculpt, armature, bake_ao, material, paint, reset, set_mat, smooth, srgb  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] else None
V = Vector
FPS = 30


def C(h):
    return V(srgb(h))


def ramp(a, b, x):
    return max(0.0, min(1.0, (x - a) / (b - a)))


# ------------------------------------------------------------------ skeleton

def bones():
    b = [("hips", (0, 0.02, 1.08), (0, 0.02, 1.26), None),
         ("spine", (0, 0.02, 1.26), (0, 0.0, 1.5), "hips"),
         ("chest", (0, 0.0, 1.5), (0, -0.02, 1.9), "spine"),
         ("head", (0, -0.1, 1.92), (0, -0.14, 2.12), "chest")]
    for sfx, s in (("L", -1), ("R", 1)):
        b += [(f"upperarm.{sfx}", (s * 0.44, 0.02, 1.86), (s * 0.5, 0.0, 1.42), "chest"),
              (f"forearm.{sfx}", (s * 0.5, 0.0, 1.42), (s * 0.52, -0.06, 0.98), f"upperarm.{sfx}"),
              (f"hand.{sfx}", (s * 0.52, -0.06, 0.98), (s * 0.52, -0.1, 0.74), f"forearm.{sfx}"),
              (f"thigh.{sfx}", (s * 0.17, 0.02, 1.1), (s * 0.19, -0.04, 0.62), "hips"),
              (f"shin.{sfx}", (s * 0.19, -0.04, 0.62), (s * 0.19, 0.06, 0.13), f"thigh.{sfx}"),
              (f"foot.{sfx}", (s * 0.19, 0.06, 0.13), (s * 0.19, -0.2, 0.03), f"shin.{sfx}")]
    return b


# ------------------------------------------------------------------ parts

PARTS = []  # (object, bone)


def _bm_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _orient(a, b):
    """Matrix that takes a unit Z-aligned shape at the origin to run from a to b."""
    a, b = V(a), V(b)
    d = b - a
    q = V((0, 0, 1)).rotation_difference(d.normalized())
    return Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4(), d.length


def box(bone, c, size, rot=(0, 0, 0), bevel=0.012, mat="mech", taper=None):
    """A bevelled box (size = full extents); `taper` scales its top (+Z) face in x and y, for wedges and plates."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        if taper and v.co.z > 0:
            v.co.x *= taper[0]
            v.co.y *= taper[1]
        v.co = V((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES", profile=0.6)
    ob = _bm_obj(f"{bone}_box", bm)
    R = Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    ob.data.transform(Matrix.Translation(V(c)) @ R)
    PARTS.append((ob, bone, mat, False))
    return ob


def rod(bone, a, b, r, rb=None, segs=10, mat="mech"):
    """A cylinder (or cone) from a to b."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r if rb is None else rb, depth=1.0)
    M, L = _orient(a, b)
    for v in bm.verts:
        v.co.z *= L
    ob = _bm_obj(f"{bone}_rod", bm)
    ob.data.transform(M)
    PARTS.append((ob, bone, mat, True))
    return ob


def ball(bone, c, r, mat="mech", squash=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=r)
    for v in bm.verts:
        v.co = V((v.co.x * squash[0], v.co.y * squash[1], v.co.z * squash[2])) + V(c)
    ob = _bm_obj(f"{bone}_ball", bm)
    PARTS.append((ob, bone, mat, True))
    return ob


def ring(bone, c, r, minor, axis=(0, 0, 1), mat="mech"):
    bm = bmesh.new()
    n, m = 16, 6
    vs = []
    for i in range(n):
        a = 2 * math.pi * i / n
        for j in range(m):
            b = 2 * math.pi * j / m
            vs.append(bm.verts.new(((r + minor * math.cos(b)) * math.cos(a), (r + minor * math.cos(b)) * math.sin(a), minor * math.sin(b))))
    for i in range(n):
        for j in range(m):
            bm.faces.new((vs[i * m + j], vs[((i + 1) % n) * m + j], vs[((i + 1) % n) * m + (j + 1) % m], vs[i * m + (j + 1) % m]))
    ob = _bm_obj(f"{bone}_ring", bm)
    q = V((0, 0, 1)).rotation_difference(V(axis).normalized())
    ob.data.transform(Matrix.Translation(V(c)) @ q.to_matrix().to_4x4())
    PARTS.append((ob, bone, mat, True))
    return ob


def piston(bone, a, b, r):
    """A ram: a fat sleeve over the first 60%, a bright rod the rest."""
    a, b = V(a), V(b)
    rod(bone, a, a.lerp(b, 0.6), r, segs=8)
    rod(bone, a.lerp(b, 0.55), b, r * 0.5, segs=8, mat="mechpin")


# ------------------------------------------------------------------ the man inside

def man():
    """Head, neck and the top of the chest of a man, set back in the cage. His face is the human form's: still, unreadable."""
    S = Sculpt()
    h = V((0, -0.02, 1.78))
    S.ell(h + V((0, 0.005, 0.02)), (0.074, 0.088, 0.1))            # skull
    S.ell(h + V((0, -0.04, -0.03)), (0.056, 0.05, 0.06))           # face
    S.ell(h + V((0, -0.035, -0.075)), (0.045, 0.045, 0.028))       # jaw
    S.ell(h + V((0, -0.084, -0.004)), (0.01, 0.016, 0.022))        # nose
    S.ell(h + V((0, -0.06, 0.038)), (0.062, 0.03, 0.018))          # brow
    S.seg(h + V((0, 0.01, -0.07)), h + V((0, 0.02, -0.17)), 0.045, 0.052)   # neck
    S.ell(V((0, 0.03, 1.55)), (0.16, 0.1, 0.09))                  # top of the chest
    for s in (-1, 1):
        S.ell(V((s * 0.15, 0.03, 1.57)), (0.07, 0.07, 0.06))       # shoulders, going on into the steel
    ob = S.build("mb_man", res=0.008)
    B.decimate(ob, 2500)
    smooth(ob, 1, 0.4)
    eyes = [h + V((s * 0.03, -0.07, 0.012)) for s in (-1, 1)]
    skin, dark = C(0x8f857e), C(0x2a2624)

    def p(co, n):
        c = skin * (0.9 + 0.12 * noise.noise(co * 40))
        for e in eyes:
            c = c.lerp(dark, 0.85 * ramp(0.026, 0.012, (co - e).length))
        c = c.lerp(dark, 0.5 * ramp(1.62, 1.52, co.z))            # into the shadow of the cage
        return tuple(c)
    paint(ob, p)
    PARTS.append((ob, "chest", "mechflesh", True))
    # Steel grown into him: plates over the crown and down the cheekbone, and a socket at the temple, all lit at the seam.
    box("chest", h + V((0, 0.02, 0.095)), (0.12, 0.15, 0.03), rot=(0.15, 0, 0), bevel=0.008)
    for s in (-1, 1):
        box("chest", h + V((s * 0.068, -0.02, 0.0)), (0.014, 0.07, 0.07), rot=(0, 0, s * 0.25), bevel=0.004)
    box("chest", h + V((-0.072, -0.058, 0.012)), (0.006, 0.006, 0.05), mat="glow", bevel=0)   # his right temple


# ------------------------------------------------------------------ the machine

def machine():
    # Hips: a pelvis block with the hip drives at its sides.
    box("hips", (0, 0.03, 1.12), (0.36, 0.24, 0.16), taper=(1.1, 1.0))
    box("hips", (0, -0.1, 1.06), (0.16, 0.06, 0.2), rot=(0.15, 0, 0), taper=(1.4, 1))   # groin plate
    for s in (-1, 1):
        rod("hips", (s * 0.13, 0.02, 1.1), (s * 0.27, 0.02, 1.1), 0.075, segs=12)
        box("hips", (s * 0.27, 0.01, 1.03), (0.05, 0.2, 0.2), rot=(0, s * -0.12, 0))       # tasset
    # Spine: bare. Three narrow ribs of plate over the belly and a column behind: the waist is thin, so the shape is too.
    rod("spine", (0, 0.1, 1.18), (0, 0.08, 1.55), 0.05, segs=8, mat="mechdark")
    for i, z in enumerate((1.28, 1.36, 1.44)):
        box("spine", (0, -0.03 + 0.005 * i, z), (0.24 + 0.04 * i, 0.16, 0.06), bevel=0.01)
    for s in (-1, 1):
        piston("spine", (s * 0.1, 0.07, 1.2), (s * 0.13, 0.06, 1.56), 0.022)
    # Chest: the back carapace, the yoke over the shoulders, the cage round the man, the collar under his jaw, the power pack.
    box("chest", (0, 0.17, 1.74), (0.62, 0.2, 0.5), rot=(-0.1, 0, 0), taper=(1.15, 0.8))
    box("chest", (0, 0.06, 1.97), (0.86, 0.3, 0.12), rot=(-0.05, 0, 0), taper=(0.75, 0.8))
    box("chest", (0, 0.05, 1.52), (0.42, 0.24, 0.1))
    for s in (-1, 1):
        # Ribs: four bars each side, from the carapace round the front, stopping short of the middle so he shows.
        for i, z in enumerate((1.58, 1.66, 1.74, 1.82)):
            w = 0.26 + 0.03 * math.sin(i * 0.9)
            a, m, e = V((s * w, 0.1, z)), V((s * (w + 0.04), -0.07, z - 0.01)), V((s * 0.11, -0.16, z - 0.03))
            rod("chest", a, m, 0.017, segs=6)
            rod("chest", m, e, 0.015, segs=6)
        box("chest", (s * 0.125, -0.165, 1.7), (0.03, 0.016, 0.32), mat="glow", bevel=0)   # the line of light down the cage
        box("chest", (s * 0.29, 0.0, 1.88), (0.16, 0.24, 0.12), rot=(0, s * 0.35, 0))
    # The back of the cage is lit: from the front his head and shoulders stand dark against it, even from far off.
    box("chest", (0, 0.085, 1.72), (0.36, 0.012, 0.36), mat="glow", bevel=0)
    ring("chest", (0, -0.01, 1.62), 0.09, 0.022, axis=(0, 0.25, 1))
    box("chest", (0, 0.3, 1.7), (0.34, 0.12, 0.38), taper=(0.8, 1))                      # power pack
    for z in (1.6, 1.68, 1.76):
        box("chest", (0, 0.365, z), (0.22, 0.012, 0.022), mat="glow", bevel=0)
    for s in (-1, 1):
        rod("chest", (s * 0.12, 0.33, 1.9), (s * 0.15, 0.36, 2.06), 0.03, segs=8, mat="mechdark")   # vents
    # Head: a hood with no face, low and forward over the man's own head, one slit of light across it.
    box("head", (0, -0.1, 2.06), (0.24, 0.3, 0.16), rot=(0.2, 0, 0), taper=(0.7, 0.85))
    box("head", (0, -0.24, 2.01), (0.18, 0.04, 0.1), rot=(0.45, 0, 0), taper=(0.8, 1))
    box("head", (0, -0.262, 2.015), (0.16, 0.014, 0.03), rot=(0.45, 0, 0), mat="glow", bevel=0)
    rod("head", (0, 0.0, 1.95), (0, 0.04, 2.0), 0.05, segs=8, mat="mechdark")
    for s in (-1, 1):
        box("head", (s * 0.11, -0.06, 2.0), (0.03, 0.2, 0.08), rot=(0.2, 0, s * 0.1))
    for sfx, s in (("L", -1), ("R", 1)):
        ua, fa, hd = f"upperarm.{sfx}", f"forearm.{sfx}", f"hand.{sfx}"
        sh, el, wr = V((s * 0.44, 0.02, 1.86)), V((s * 0.5, 0.0, 1.42)), V((s * 0.52, -0.06, 0.98))
        ball(ua, sh, 0.09, mat="mechdark")
        box(ua, sh + V((s * 0.06, 0.0, 0.06)), (0.24, 0.3, 0.2), rot=(0, s * 0.45, 0), taper=(0.7, 0.8))  # pauldron
        box(ua, sh + V((s * 0.1, -0.02, -0.04)), (0.03, 0.26, 0.16), rot=(0, s * 0.3, 0), mat="mechdark")
        rod(ua, sh + V((0, 0, -0.08)), el, 0.055, 0.05, segs=8, mat="mechdark")
        box(ua, sh.lerp(el, 0.55) + V((s * 0.02, -0.03, 0)), (0.11, 0.1, 0.26), rot=(0, s * 0.12, 0))
        piston(ua, sh.lerp(el, 0.2) + V((0, 0.07, 0)), el + V((0, 0.07, 0.06)), 0.02)
        ball(fa, el, 0.06, mat="mechdark")
        # The forearm is the heavy part: a long tapering block, a fist's width out from the elbow to the wrist.
        m = el.lerp(wr, 0.5)
        ang = math.atan2((wr - el).y, -(wr - el).z)
        box(fa, m + V((s * 0.01, 0, 0)), (0.15, 0.15, 0.42), rot=(-ang, s * 0.05, 0), taper=(0.75, 0.7))
        box(fa, m + V((s * 0.078, -0.01, 0.02)), (0.008, 0.02, 0.26), rot=(-ang, s * 0.05, 0), mat="glow", bevel=0)
        # The hand: a palm block and three long fingers with a thumb, bent a little, longer than any man's.
        box(hd, wr + V((0, -0.01, -0.06)), (0.1, 0.08, 0.1))
        for i, dx in enumerate((-0.03, 0.0, 0.03)):
            k1 = wr + V((dx * s, -0.03, -0.11))
            k2 = k1 + V((0, -0.035, -0.1))
            rod(hd, k1, k2, 0.014, 0.012, segs=6)
            rod(hd, k2, k2 + V((0, -0.01, -0.08)), 0.012, 0.004, segs=6, mat="mechpin")
        rod(hd, wr + V((-s * 0.04, -0.04, -0.05)), wr + V((-s * 0.06, -0.11, -0.12)), 0.014, 0.006, segs=6)
        # Legs: a long armoured thigh, a knee cap, a shin plate with a ram behind the calf, and a wedge of a foot.
        th, sn, ft = f"thigh.{sfx}", f"shin.{sfx}", f"foot.{sfx}"
        hp, kn, an, to = V((s * 0.17, 0.02, 1.1)), V((s * 0.19, -0.04, 0.62)), V((s * 0.19, 0.06, 0.13)), V((s * 0.19, -0.2, 0.03))
        rod(th, hp, kn, 0.06, 0.055, segs=8, mat="mechdark")
        box(th, hp.lerp(kn, 0.45) + V((s * 0.02, -0.04, 0)), (0.21, 0.19, 0.38), rot=(-0.12, 0, 0), taper=(0.8, 0.8))
        box(th, hp.lerp(kn, 0.45) + V((s * 0.125, -0.03, 0.03)), (0.01, 0.02, 0.22), rot=(-0.12, 0, 0), mat="glow", bevel=0)
        ball(sn, kn, 0.065, mat="mechdark")
        box(sn, kn + V((0, -0.07, 0.0)), (0.13, 0.06, 0.14), rot=(0.3, 0, 0))
        rod(sn, kn, an, 0.05, 0.045, segs=8, mat="mechdark")
        box(sn, kn.lerp(an, 0.5) + V((0, -0.06, 0)), (0.17, 0.09, 0.42), rot=(0.2, 0, 0), taper=(0.75, 1))
        piston(sn, kn + V((0, 0.08, -0.04)), an + V((0, 0.08, 0.06)), 0.022)
        ball(ft, an, 0.05, mat="mechdark")
        box(ft, V((s * 0.19, -0.06, 0.06)), (0.15, 0.32, 0.1), taper=(0.8, 0.7))
        for dx in (-0.045, 0.045):
            box(ft, V((s * 0.19 + dx, -0.25, 0.035)), (0.05, 0.1, 0.06), rot=(-0.2, 0, 0), taper=(0.7, 0.6))
        box(ft, V((s * 0.19, 0.12, 0.05)), (0.06, 0.08, 0.08))                               # heel spur


# ------------------------------------------------------------------ paint, join, skin

STEEL, DARK, PIN = C(0x3d4348), C(0x1c1e21), C(0x8a8e90)


def steel(base, wear):
    def p(co, n):
        c = base * (0.86 + 0.22 * noise.noise(V((co.x * 9, co.y * 9, co.z * 4))))
        c = c * (0.85 + 0.2 * ramp(-0.2, 0.9, n.z))                      # sky on the tops, dark under
        streak = noise.noise(V((co.x * 60, co.y * 60, co.z * 6)))
        c = c.lerp(C(0x55595c), wear * ramp(0.35, 0.6, streak))         # worn bright where it rubs
        return tuple(c)
    return p


def assemble(bn):
    mats = {"mech": material("mech", (1, 1, 1)), "mechdark": material("mechdark", (1, 1, 1)), "mechpin": material("mechpin", (1, 1, 1)),
            "glow": material("glow", srgb(0x5ff3ff), emit=2.5), "mechflesh": material("mechflesh", (1, 1, 1))}
    obs = []
    for ob, bone, m, round_ in PARTS:
        if m == "mech":
            paint(ob, steel(STEEL, 0.5))
        elif m == "mechdark":
            paint(ob, steel(DARK, 0.25))
        elif m == "mechpin":
            paint(ob, lambda co, n: tuple(PIN * (0.9 + 0.2 * n.z)))
        elif m == "glow":
            paint(ob, lambda co, n: (1, 1, 1))
        # mechflesh is painted in man()
        if not round_:
            ob.data.polygons.foreach_set("use_smooth", [False] * len(ob.data.polygons))
        else:
            smooth(ob)
        set_mat(ob, mats["mech" if m == "mechdark" or m == "mechpin" else m])
        if m in ("mechdark", "mechpin"):
            ob.data.materials.clear()
            ob.data.materials.append(mats["mech"])   # one steel material; the darker joints and bright rams are in the paint
        g = ob.vertex_groups.new(name=bone)
        g.add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
        obs.append(ob)
    bake_ao(obs, rays=14, dist=0.25, strength=0.6)
    body = B.join(obs, "mech")
    arm = armature(bn)
    body.parent = arm
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return arm, body


# ------------------------------------------------------------------ clips

REST = {}


def pose(arm, frame, rot=None, loc=None):
    """rot: {bone: (axis in the rest frame of the whole model, radians)}, applied in the parent's posed frame."""
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        R = REST[pb.name]
        q = Quaternion()
        for ax, a in (rot or {}).get(pb.name, []):
            w = Quaternion(V(ax), a)
            q = (R.inverted() @ w @ R) @ q
        pb.rotation_quaternion = q
        pb.location = R.inverted() @ V((loc or {}).get(pb.name, (0, 0, 0)))
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        pb.keyframe_insert("location", frame=frame)


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def clip(arm, name, frames, keys):
    """keys(t in 0..1) -> (rot, loc); sampled every 3 frames. Pushed to its own NLA track, which glTF exports as one animation."""
    ad = arm.animation_data or arm.animation_data_create()
    act = bpy.data.actions.new(name)
    ad.action = act
    for f in list(range(0, frames, 3)) + [frames]:
        rot, loc = keys(f / frames)
        pose(arm, f + 1, rot, loc)
    tr = ad.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 1, act)
    ad.action = None


def smoothstep(a, b, t):
    x = ramp(a, b, t)
    return x * x * (3 - 2 * x)


def clips(arm):
    for pb in arm.pose.bones:
        REST[pb.name] = pb.bone.matrix_local.to_quaternion()
    tau = 2 * math.pi

    def stand(t):
        # Nothing breathes. The hood turns a few degrees, holds, and comes back, in small hard steps.
        a = 0.12 * (smoothstep(0.2, 0.28, t) - smoothstep(0.7, 0.78, t))
        return {"spine": [(X, -0.1)], "chest": [(X, -0.06)], "head": [(Z, a), (X, 0.12)], "thigh.L": [(X, -0.06)], "thigh.R": [(X, -0.06)],
                "shin.L": [(X, 0.1)], "shin.R": [(X, 0.1)], "foot.L": [(X, -0.04)], "foot.R": [(X, -0.04)], "hand.L": [(X, -0.15)], "hand.R": [(X, -0.15)], "forearm.L": [(X, -0.2)], "forearm.R": [(X, -0.2)]}, {}

    def walk(t):
        s = math.sin(tau * t)
        c = math.cos(tau * t)
        r = {}
        for sfx, sg in (("L", 1), ("R", -1)):
            sw = sg * s                                      # >0: this leg swinging forward
            lift = max(0.0, sg * c)                          # knee bends as the leg passes under
            r[f"thigh.{sfx}"] = [(X, -0.42 * sw - 0.1)]
            r[f"shin.{sfx}"] = [(X, 0.2 + 0.85 * lift)]
            r[f"foot.{sfx}"] = [(X, -0.2 * sw - 0.3 * lift + 0.05)]
            r[f"upperarm.{sfx}"] = [(X, 0.28 * sw), (Y, sg * 0.08)]
            r[f"forearm.{sfx}"] = [(X, -0.3 - 0.15 * max(0.0, -sw))]
            r[f"hand.{sfx}"] = [(X, -0.15)]
        r["hips"] = [(Z, 0.08 * s)]
        r["spine"] = [(X, -0.08), (Z, -0.05 * s)]
        r["chest"] = [(Z, -0.06 * s), (X, -0.04)]
        r["head"] = [(Z, 0.05 * s), (X, 0.06)]
        drop = -0.05 * abs(math.cos(tau * t)) ** 3 + 0.02    # lowest just as each foot lands
        return r, {"hips": (0, 0, drop)}

    def turn(t):
        # A quarter turn to its own left (+Z yaw, toward +X when facing -Y): the hood leads, then the chest, then the feet.
        h = smoothstep(0.0, 0.3, t) * 0.9
        c = smoothstep(0.15, 0.55, t) * 0.6
        hp = smoothstep(0.25, 1.0, t) * (math.pi / 2)
        stepL, stepR = math.sin(math.pi * ramp(0.3, 0.6, t)), math.sin(math.pi * ramp(0.6, 0.9, t))
        # The feet stay planted while the hips turn over them (thighs counter-turned), until each steps round.
        r = {"head": [(Z, max(0.0, h - hp * 0.6 - c * 0.5))], "chest": [(Z, c - hp * 0.4)], "hips": [(Z, hp)],
             "thigh.L": [(X, -0.4 * stepL), (Z, -hp * (1 - smoothstep(0.3, 0.6, t)))], "shin.L": [(X, 0.9 * stepL)],
             "thigh.R": [(X, -0.4 * stepR), (Z, -hp * (1 - smoothstep(0.6, 0.9, t)))], "shin.R": [(X, 0.9 * stepR)],
             "forearm.L": [(X, -0.25)], "forearm.R": [(X, -0.25)]}
        return r, {"hips": (0, 0, -0.03 * (stepL + stepR))}

    def reach(t):
        out = smoothstep(0.08, 0.3, t) * (1 - smoothstep(0.7, 1.0, t))
        grip = smoothstep(0.3, 0.42, t) * (1 - smoothstep(0.75, 0.9, t))
        return {"upperarm.L": [(X, -1.55 * out), (Y, 0.2 * out)], "forearm.L": [(X, -0.2 + 0.1 * out)],
                "hand.L": [(X, -0.15 + 0.9 * grip)],
                "upperarm.R": [(X, 0.25 * out)], "forearm.R": [(X, -0.3)],
                "spine": [(X, -0.15 * out), (Z, -0.15 * out)], "chest": [(X, -0.1 * out), (Z, -0.15 * out)],
                "head": [(X, 0.15 * out)], "hips": [(Z, 0.05 * out)],
                "thigh.L": [(X, -0.35 * out)], "shin.L": [(X, 0.3 * out)], "thigh.R": [(X, 0.15 * out)], "shin.R": [(X, 0.2 * out)],
                "foot.L": [(X, 0.05 * out)]}, {"hips": (0, -0.12 * out, -0.06 * out)}

    def stagger(t):
        hit = smoothstep(0.0, 0.1, t) * (1 - smoothstep(0.45, 1.0, t))
        step = math.sin(math.pi * ramp(0.1, 0.45, t))
        back = smoothstep(0.1, 0.45, t) * (1 - smoothstep(0.6, 1.0, t))
        jerk = math.sin(t * 40) * 0.06 * (1 - ramp(0.0, 0.5, t))
        return {"spine": [(X, 0.3 * hit + jerk)], "chest": [(X, 0.25 * hit), (Z, 0.1 * hit)], "head": [(X, 0.35 * hit - jerk)],
                "upperarm.L": [(Y, 0.7 * hit), (X, -0.3 * hit)], "upperarm.R": [(Y, -0.8 * hit), (X, -0.5 * hit)],
                "forearm.L": [(X, -0.6 * hit)], "forearm.R": [(X, -0.8 * hit)],
                "thigh.L": [(X, 0.4 * back - 0.4 * step)], "shin.L": [(X, 0.9 * step + 0.2 * back)], "foot.L": [(X, -0.2 * back)],
                "thigh.R": [(X, -0.25 * hit)], "shin.R": [(X, 0.35 * hit)]}, {"hips": (0, 0.28 * back, -0.08 * hit)}

    clip(arm, "stand", 60, stand)
    clip(arm, "walk", 36, walk)
    clip(arm, "turn", 27, turn)
    clip(arm, "reach", 36, reach)
    clip(arm, "stagger", 42, stagger)


# ------------------------------------------------------------------ export and stills

def export(path):
    for ob in bpy.context.scene.objects:
        ob.select_set(True)
    bpy.context.scene.render.fps = FPS
    kw = dict(filepath=path, export_format="GLB", use_selection=False, export_apply=False, export_skins=True, export_animations=True,
              export_animation_mode="NLA_TRACKS", export_morph=False, export_materials="EXPORT", export_yup=True)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color="ACTIVE")
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_colors=True)
    print("EXPORTED", path, os.path.getsize(path) // 1024, "KB")


def stills(arm):
    """Close stills from four sides beside the traveler for scale, a frame of each clip, and the 20 m look at dusk."""
    if not PREVIEW:
        return
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    sc.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.rotation_euler = (math.radians(55), 0, math.radians(-35))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    ground = B.rbox("ground", (0, 0, -0.05), (80, 80, 0.1), bevel=0)
    set_mat(ground, material("ground", srgb(0x6f6a4c)))
    paint(ground, lambda co, n: (1, 1, 1))
    # The traveler, 1.8 m, beside him.
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, "traveler.glb"))
    for o in set(bpy.data.objects) - before:
        if o.parent is None:
            o.location = (0.95, 0.15, 0)
            o.rotation_euler = (0, 0, math.radians(200))

    def shot(name, at, dist, yaw, h, lens, res=(640, 760), sky=((0.55, 0.66, 0.76, 1), 0.9), sun_e=3.5):
        sc.render.resolution_x, sc.render.resolution_y = res
        bg.inputs[0].default_value = sky[0]
        bg.inputs[1].default_value = sky[1]
        sun.data.energy = sun_e
        cam.data.lens = lens
        c = V(at)
        r = math.radians(yaw)
        cam.location = c + V((math.sin(r) * -dist, -math.cos(r) * dist, h))
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(PREVIEW, f"{name}.png")
        bpy.ops.render.render(write_still=True)

    ad = arm.animation_data
    for i, a in enumerate((-20, 40, 140, 230)):
        shot(f"mech_{i}", (0.4, 0, 1.1), 5.2, a, 0.3, 60)
    shot("mech_face", (0, -0.1, 1.75), 1.6, 15, 0.0, 70)
    # One frame from the middle of each clip.
    for tr in ad.nla_tracks:
        for t2 in ad.nla_tracks:
            t2.mute = t2 != tr
        s = tr.strips[0]
        sc.frame_set(int((s.frame_start + s.frame_end) / 2))
        shot(f"clip_{tr.name}", (0.4, 0, 1.1), 5.5, -35, 0.3, 55, res=(480, 560))
    for t2 in ad.nla_tracks:
        t2.mute = True
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = V()
    sc.frame_set(1)
    # 20 m, the game's 60 degree view at 960x540: by day and in the dusk he comes in.
    for nm, sky, e in (("20m_day", ((0.55, 0.66, 0.76, 1), 0.9), 3.5), ("20m_dusk", ((0.35, 0.22, 0.24, 1), 0.35), 0.6)):
        cam.data.sensor_fit = "VERTICAL"
        cam.data.angle_y = math.radians(60)
        sc.render.resolution_x, sc.render.resolution_y = 960, 540
        bg.inputs[0].default_value = sky[0]
        bg.inputs[1].default_value = sky[1]
        sun.data.energy = e
        cam.location = V((3, -20, 1.7))
        cam.rotation_euler = (V((0, 0, 1.3)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(PREVIEW, f"mech_{nm}.png")
        bpy.ops.render.render(write_still=True)


def build():
    reset()
    bn = bones()
    man()
    machine()
    arm, body = assemble(bn)
    clips(arm)
    print("TRIS", sum(len(p.vertices) - 2 for p in body.data.polygons))
    export(os.path.join(OUT, "sovereign-mech.glb"))
    stills(arm)


build()
