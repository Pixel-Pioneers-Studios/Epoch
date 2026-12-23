"""Builds Epoch's people in Blender and exports rigged GLBs.

    blender -b --factory-startup -P art/build_people.py -- public/models [preview_dir] [traveler,traveler_hide,tribe_m,tribe_f]

The body is a ready-made one (human.py, art/makehuman): shaped, posed onto our skeleton, with its own skin weights and a
skin texture. Clothes are strokes (sdf.py) round that body, grown outward, so they fit. Hair and beards are grown lock by
lock from the scalp: each lock is a narrow card that the game cuts into strands (src/hair.ts draws the picture). From far
off, and for shadows, the same locks fused into one solid shape stand in for them. Animals, and the helpers shared with them, are in build_models.py.

The face moves: besides the body's bones there are `jaw`, `lid`, `eye`, `brow` and `corner` (of the mouth), each turning
about a point inside the head, and `fingers` and `tips` that close a hand. `nose` and `jaw` are also scaled a little per
person in the game, so a tribe is not one face eight times.

Axes as in build_models.py: Z up, faces look along -Y, +X is the character's own left and the bones' `.R`.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, math, random
import numpy as np
from mathutils import Vector, Matrix, Quaternion, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from build_models import (OUT, PREVIEW, ONLY, reset, srgb, apply_mods, smooth, cut, push, displace, mesh_from, rbox, strip_on, material,
                          set_mat, paint, bake_ao, armature, skin, skin_from, export, preview, join,
                          human_joints, human_bones, mirror)
from sdf import Sdf
from human import Human
import foliage as F

BLUE = (0.10, 0.15, 0.17)                    # the traveler's eyes
H = None                                    # the Human being built, and the landmarks of its face (be)
EYE = MOUTH = CORNER = TMJ = NOSE = Vector()
EYE_R = 0.0


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def be(who, f):
    global H, EYE, MOUTH, CORNER, TMJ, NOSE, EYE_R
    H = Human(who, human_joints(f))
    EYE, MOUTH, TMJ, NOSE, EYE_R = H.EYE, H.MOUTH, H.TMJ, H.NOSE, H.EYE_R
    CORNER = MOUTH + Vector((0.0245, 0.011, -0.0005))


def torso(S, f): H.region("torso").onto(S, k=0)
def legs(S, f): H.region("legs").onto(S, k=0.03)
def arms(S, f, hands=True): H.region("arms" if hands else "sleeves").onto(S, k=0.03)
def figure(): return H.region("all").onto(Sdf(), k=0)


def top_of(P):
    """Points as on the head the hair was drawn for: its landmarks moved onto this one's."""
    return P - np.array([0, EYE.y + 0.0735, 0])


def low_of(P):
    """The same for the beard, which goes by the mouth."""
    return P - np.array([0, MOUTH.y + 0.095, MOUTH.z - 1.7135])


def points(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3).astype(float)


def slim(ob, tris):
    """Decimate to so many triangles (what surface nets makes are quads)."""
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n > tris:
        m = ob.modifiers.new("dec", "DECIMATE")
        m.ratio = tris / n
        apply_mods(ob)
    return ob


def build_body(f, faces=18600):
    """The body itself, thinned where clothes hide it: face and hands keep every point."""
    ob = mesh_from(H.P.tolist(), H.F.tolist(), "body")
    uv = ob.data.uv_layers.new(name="UVMap")
    uv.data.foreach_set("uv", H.uv[H.FT].astype(np.float32).ravel())
    W = H.weights()
    W = {**W, **face_weights(H.P, W)}
    for name, w in W.items():
        g = ob.vertex_groups.new(name=name)
        for i in np.nonzero(w > 0.01)[0]: g.add([int(i)], float(w[i]), "REPLACE")
    n = len(ob.data.polygons) * 2
    hand = sum(W[k + e] for k in ("hand", "fingers", "tips") for e in (".L", ".R"))
    keep = np.maximum(ss(1.56, 1.62, H.P[:, 2]), 0.9 * (hand > 0.4))
    g = ob.vertex_groups.new(name="thin")
    for i in range(len(keep)): g.add([i], float(1 - keep[i]), "REPLACE")
    m = ob.modifiers.new("dec", "DECIMATE")
    m.ratio, m.vertex_group, m.vertex_group_factor, m.use_symmetry = faces / n, "thin", 20.0, True
    apply_mods(ob)
    ob.vertex_groups.remove(ob.vertex_groups["thin"])
    smooth(ob)
    print("BODY", len(ob.data.vertices), "verts", sum(len(p.vertices) - 2 for p in ob.data.polygons), "tris")
    return ob


# ------------------------------------------------------------------ what moves the face

def face_weights(P, W):
    """{bone: weights} for the face. The jaw and lids are MakeHuman's own; mouth corners, brows and nose are ours, taken
    from what the head and jaw held."""
    out = {}
    z = np.zeros(len(P))
    for sfx, s in (("L", -1), ("R", 1)):
        Q = P * [s, 1, 1]
        side = Q[:, 0] > 0
        d = np.linalg.norm((Q - np.array(CORNER)) / [1, 1.3, 1], axis=1)
        out[f"corner.{sfx}"] = 0.85 * ss(0.024, 0.003, d) * side
        mid = EYE.z + 0.021
        b = np.hypot((Q[:, 0] - 0.031) / 0.034, (Q[:, 2] - mid) / np.where(Q[:, 2] > mid, 0.030, 0.012))
        out[f"brow.{sfx}"] = 0.95 * ss(1.0, 0.25, b) * (Q[:, 1] < EYE.y + 0.03) * side * ss(-0.002, 0.012, Q[:, 0])
        lid = W.get(f"lid.{sfx}", z)
        out[f"lid.{sfx}"] = np.clip(lid / max(lid.max(), 1e-6) * 1.15, 0, 1) * side
    out["nose"] = 0.9 * ss(0.024, 0.008, np.linalg.norm((P - [0, NOSE.y + 0.016, NOSE.z + 0.001]) / [1.1, 1.2, 1.0], axis=1)) * (P[:, 2] > NOSE.z - 0.018)
    for k in ("lid.L", "lid.R"):
        for q in out:
            if not q.startswith("lid"): out[q] = out[q] * (1 - out[k])
    took = np.clip(sum(out.values()), 0, 1)
    held = {k: W.get(k, z) for k in ("head", "jaw", "spine")}
    tot = np.maximum(sum(held.values()), 1e-6)
    for k, w in held.items():
        near = (P[:, 2] > 1.5) & (took > 0)
        out[k] = np.where(near, w / tot * (1 - took), w)
    return out


def face_bones(f):
    b = [("jaw", tuple(TMJ), (0, MOUTH.y + 0.02, MOUTH.z - 0.02), "head"), ("nose", (0, NOSE.y + 0.033, NOSE.z + 0.022), (0, NOSE.y + 0.01, NOSE.z), "head")]
    J = human_joints(f)
    at = lambda j: sum((Vector(H.head(f"finger{q}-{j}.L")) for q in (2, 3, 4, 5)), Vector()) / 4
    k1, k2, k3 = at(1), at(2), at(3)
    for sfx, s in (("L", -1), ("R", 1)):
        m = lambda p: (p[0] * s, p[1], p[2])
        b += [(f"eye.{sfx}", m(EYE), m(EYE + Vector((0, -0.02, 0))), "head"),
              (f"lid.{sfx}", m(EYE), m(EYE + Vector((0, -0.02, 0.005))), "head"),
              (f"brow.{sfx}", m((0.031, EYE.y + 0.075, 1.80)), m((0.031, EYE.y + 0.02, 1.80)), "head"),
              (f"corner.{sfx}", m(CORNER + Vector((0, 0.083, 0))), m(CORNER + Vector((0, 0.03, 0))), "head"),
              (f"fingers.{sfx}", m(k1), m(k2), f"hand.{sfx}"),
              (f"tips.{sfx}", m(k2), m(k3 + (k3 - k2) * 0.5), f"fingers.{sfx}")]
    return b


def skin_body(ob, arm):
    ob.parent = arm
    ob.modifiers.new("Armature", "ARMATURE").object = arm


# ------------------------------------------------------------------ skin, eyes, teeth, brows

def skin_mat(who, color):
    """Skin: the photographed texture (art/makehuman/skin_*.jpg, evened out so any tone can be laid over it) times the paint."""
    m = material("skin", color)
    nt = m.node_tree
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "makehuman", f"skin_{who}.jpg"))
    t.image.name = "skin_" + who
    bsdf = nt.nodes["Principled BSDF"]
    was = bsdf.inputs["Base Color"].links[0].from_socket
    mix = nt.nodes.new("ShaderNodeVectorMath"); mix.operation = "MULTIPLY"
    up = nt.nodes.new("ShaderNodeVectorMath"); up.operation = "SCALE"; up.inputs["Scale"].default_value = 1 / SKIN_MID
    nt.links.new(t.outputs["Color"], up.inputs[0]); nt.links.new(up.outputs[0], mix.inputs[0]); nt.links.new(was, mix.inputs[1])
    nt.links.new(mix.outputs[0], bsdf.inputs["Base Color"])
    return m


SKIN_MID = 0.5                              # an average patch of the texture (linear); src/surface.ts divides by the same


def face_paint(ob, f, tribe, stubble=0.0):
    """What the texture leaves out: the dark between the locks, stubble and beard, the inside of the mouth, dirt."""
    P = points(ob)
    C = np.ones((len(P), 3))
    def mix(a, col):
        a = np.clip(a, 0, 1)[:, None]
        C[:] = C * (1 - a) + np.array(col) * a
    ax = np.abs(P[:, 0])
    n2 = np.array([noise.noise(Vector(p) * 70 + Vector((3, 1, 7))) for p in P])
    if stubble or (tribe and not f):
        mix((stubble or 0.7) * beard_mask(P) * (0.8 + 0.5 * n2), (0.42, 0.40, 0.40) if stubble else (0.10, 0.08, 0.07))
    mix(0.9 * ss(-0.006, 0.006, hairline(P)) * (P[:, 2] > 1.6), (0.07, 0.055, 0.045))
    inside = (np.abs(P[:, 2] - MOUTH.z) < 0.02) & (ax < 0.022) & (P[:, 1] < MOUTH.y + 0.07)
    mix(ss(0.012, 0.020, P[:, 1] - MOUTH.y) * inside, (0.20, 0.045, 0.04))
    if tribe:
        dirt = np.clip(np.array([noise.noise(Vector(p) * 9 + Vector((5, 2, 1))) for p in P]) * 2.2 - 0.15, 0, 1)
        low = 0.30 + 0.65 * ss(1.0, 0.2, P[:, 2]) + 0.3 * ss(1.0, 0.85, P[:, 2]) * (ax > 0.17)
        mix(0.5 * dirt * np.clip(low, 0, 1), (0.55, 0.47, 0.40))
    C = np.clip(C, 0, 1.2)
    a = ob.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.concatenate([C, np.ones((len(P), 1))], 1).astype(np.float32).ravel())
    ob.data.color_attributes.active_color = a


def eyes(iris):
    """Balls with crisp irises: rings of vertices sit right at the edges of pupil and iris."""
    q = math.asin(0.0060 / EYE_R) / 0.50                                                                              # an iris is 12 mm across whatever the eye
    rings = [(0.0, 0), (0.17, 0), (0.185, 1), (0.30, 1), (0.43, 1), (0.465, 2), (0.50, 2), (0.56, 3), (0.8, 3), (1.15, 4), (1.6, 4), (2.2, 4), (math.pi / q, 4)]
    iris = Vector(iris)
    cols = [Vector((0.004, 0.004, 0.004)), iris, iris * 0.18, Vector((0.60, 0.56, 0.51)), Vector((0.44, 0.34, 0.30))]
    out, N = [], 20
    for s in (-1, 1):
        vs, cs, fs = [], [], []
        for ri, (a, c) in enumerate(rings):
            for k in range(N):
                t = k / N * math.tau
                bulge = 0.985 + 0.03 * max(0, math.cos(min(1, a / 0.56) * math.pi / 2))                              # cornea
                r = EYE_R * bulge
                vs.append((EYE.x * s + math.sin(a * q) * math.cos(t) * r, EYE.y - math.cos(a * q) * r, EYE.z + math.sin(a * q) * math.sin(t) * r))
                v = cols[c]
                if c == 1:
                    v = v * (1.0 + 0.35 * math.sin(k * 2.7) * (a > 0.2)) * (1.35 if a < 0.35 else 0.85)
                cs.append(v)
            if ri:
                for k in range(N):
                    b, d = (ri - 1) * N, ri * N
                    fs.append((b + k, b + (k + 1) % N, d + (k + 1) % N, d + k))
        ob = mesh_from(vs, fs, f"eye{s}")
        smooth(ob)
        bm = bmesh.new(); bm.from_mesh(ob.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
        a = ob.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(cs):
            a.data[i].color = (*c, 1)
        ob.data.color_attributes.active_color = a
        set_mat(ob, material("eye", (1, 1, 1)))
        out.append((ob, "eye.R" if s > 0 else "eye.L"))
    return out


def teeth():
    """Two plain rows, well inside the lips."""
    out, m = [], MOUTH
    for name, bone, z0, z1 in (("teeth_u", "head", m.z + 0.0115, m.z + 0.0012), ("teeth_l", "jaw", m.z - 0.0100, m.z - 0.0020)):
        vs, fs, n = [], [], 13
        for i in range(n):
            a = (i / (n - 1) - 0.5) * 2.5
            x, y = 0.0165 * math.sin(a), m.y + 0.0165 + 0.0215 * (1 - math.cos(a)) + (0.0015 if bone == "jaw" else 0)
            k = 0.0 if i % 2 else 0.0005
            vs += [(x, y, z0), (x, y + k - 0.0004, z1), (x * 0.82, y + 0.006, z1), (x * 0.82, y + 0.006, z0)]
            if i:
                b, d = (i - 1) * 4, i * 4
                for q in range(4):
                    fs.append((b + q, b + (q + 1) % 4, d + (q + 1) % 4, d + q))
        ob = mesh_from(vs, fs, name)
        bm = bmesh.new(); bm.from_mesh(ob.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
        smooth(ob)
        paint(ob, lambda co, n, z1=z1: (0.34, 0.28, 0.20) if abs(co.z - z1) < 0.002 else (0.24, 0.10, 0.08))
        set_mat(ob, material("eye", (1, 1, 1)))
        out.append((ob, bone))
    return out


def lashes(f):
    """MakeHuman's strips of lash, cut into separate hairs. A strip is a grid: rings one outside the other, the innermost on the lid."""
    rnd, vs, fs = random.Random(5), [], []
    for g in [k for k in H.helper if "eyelashes" in k]:
        Q = H.helper[g]
        c = np.array(EYE) * [1 if Q[:, 0].mean() > 0 else -1, 1, 1]
        quads = [list(dict.fromkeys(q)) for q in H.hf[g].tolist()]
        at = {}
        for k, q in enumerate(quads):
            for i in range(4): at.setdefault(frozenset((q[i], q[(i + 1) % 4])), []).append(k)
        # Walk out from every edge on the rim, quad by quad. The walks along the strip are the long ones; of the rest, keep those that start at the lid.
        walks = []
        for e, ks in at.items():
            if len(ks) > 1: continue
            row, k = [tuple(e)], ks[0]
            while k is not None:
                q, (u, v) = quads[k], row[-1]
                i = q.index(u)
                u2 = q[(i - 1) % 4] if q[(i + 1) % 4] == v else q[(i + 1) % 4]
                row.append((u2, next(j for j in q if j not in (u, v, u2))))
                k = next((j for j in at[frozenset(row[-1])] if j != k), None)
            walks.append(np.array([(Q[u], Q[v]) for u, v in row]))
        short = min(map(len, walks))
        for W in walks:
            if len(W) != short or np.linalg.norm(W[0] - c, axis=1).sum() > np.linalg.norm(W[-1] - c, axis=1).sum(): continue
            for j in range(5 if f else 4):
                t = (j + rnd.uniform(0.2, 0.8)) / (5 if f else 4)
                L, lean = rnd.uniform(0.55, 0.95) * (1 if f else 0.75), rnd.uniform(-0.25, 0.25)
                across = (W[0, 1] - W[0, 0]) / np.linalg.norm(W[0, 1] - W[0, 0]) * (0.00011 if f else 0.00009)
                n0 = len(vs)
                for d, w in ((0, 1.0), (0.5, 0.7), (1, 0)):
                    x = d * L * (short - 1)
                    i = min(int(x), short - 2)
                    s = t + lean * d
                    p = (W[i, 0] * (1 - s) + W[i, 1] * s) * (i + 1 - x) + (W[i + 1, 0] * (1 - s) + W[i + 1, 1] * s) * (x - i)
                    vs += [p - across * w, p + across * w] if w else [p]
                fs += [(n0, n0 + 1, n0 + 3), (n0, n0 + 3, n0 + 2), (n0 + 2, n0 + 3, n0 + 4)]
    ob = mesh_from([tuple(v) for v in vs], fs, "lashes")
    smooth(ob)
    paint(ob, lambda co, n: (0.35, 0.35, 0.35))
    set_mat(ob, bpy.data.materials["hair"])
    return ob


def brows(body, f, tribe, seed=2):
    """Short hairs laid over each other along the brow, thick at the nose and thinning to a tail."""
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    rnd = random.Random(seed)
    vs, fs = [], []
    n = 150 if tribe and not f else 120 if not f else 95
    for s in (-1, 1):
        for i in range(n):
            t = (i + rnd.random()) / n
            x = 0.0115 + 0.042 * t
            z = EYE.z + BROW + 0.0062 * math.sin(min(1, t * 1.25) * math.pi * 0.62) - 0.007 * max(0, t - 0.6) + rnd.uniform(-1, 1) * (0.0044 if tribe and not f else 0.0036 if not f else 0.0026) * (1 - t * 0.75) * min(1, 0.5 + t * 4)
            hit = bvh.ray_cast(Vector((s * x, -0.3, z)), Vector((0, 1, 0)))
            if not hit[0]:
                continue
            p, nor = hit[0], hit[1]
            up = (1 - t) * 0.9 - 0.15
            d = Vector((s * (0.35 + t), 0, up)).normalized()
            d = (d - nor * d.dot(nor)).normalized()
            L = (0.0095 if not f else 0.0075) * rnd.uniform(0.7, 1.2)
            side = nor.cross(d).normalized() * (0.00036 if not f else 0.0003) * rnd.uniform(0.8, 1.3)
            b = len(vs)
            vs += [p - nor * 0.0004 - side, p - nor * 0.0004 + side, p + nor * 0.0010 + d * L * 0.4, p + nor * 0.0003 + d * L]
            fs += [(b, b + 1, b + 2), (b + 1, b + 3, b + 2), (b + 3, b, b + 2)]
    ob = mesh_from(vs, fs, "brows")
    smooth(ob)
    paint(ob, lambda co, n: (1.5, 1.4, 1.3))
    set_mat(ob, bpy.data.materials["hair"])
    return join([ob, lashes(f)], "brows")


BROW = 0.0110                               # how far above the middle of the eye the brow's lower edge starts


# ------------------------------------------------------------------ hair

def hairline(P):
    """Positive where hair grows: a plane that runs from the forehead, round the temple and down behind the ear."""
    P = top_of(P)
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    front = (z - 1.852) + (y + 0.075) * 0.9 - 0.10 * (x / 0.07) ** 2 * 0.06
    side = (y + 0.012) - 0.5 * np.maximum(0, z - 1.80) * -1.0                                                        # in front of the ear
    low = z - (1.70 - 0.35 * np.maximum(0, y - 0.03))
    ear = np.hypot(y - 0.012, (z - 1.768) / 1.6) - 0.022
    return np.minimum(np.maximum(front, np.minimum(side, z - 1.765)), np.minimum(low, np.where(x > 0.06, ear, 1)))


def beard_mask(P):
    P = low_of(P)
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    top = 1.7245 + (y + 0.085) * 0.42 + 0.006 * ss(0.03, 0.045, x)                                                    # cheek line, rising to the ear
    cheeks = ss(0.004, -0.004, z - top)
    tache = ss(0.030, 0.024, x) * ss(1.7225, 1.7245, z) * ss(1.7375, 1.7345, z) * (y < -0.08)
    lips = ss(1.2, 0.95, np.hypot(x / 0.0255, (z - 1.7135) / np.where(z > 1.7135, 0.0105, 0.0120))) * (y < -0.065)
    under = ss(1.640, 1.655, z) * ss(0.022, 0.004, y)
    return np.maximum(cheeks * under, tache) * (1 - lips)


def paths(body, roots, flow, length, rnd, steps=4, lift=0.008, stray=0.30):
    """The line of a lock from each root (point, normal), and which way is out along it. `flow(p, n, i)` is which way it
    wants to go; it slides over the body."""
    P = np.array([p for p, _ in roots]); N = np.array([n for _, n in roots])
    L = np.array([length(Vector(p)) * rnd.uniform(0.75, 1.2) for p in P])
    wob = np.array([[rnd.uniform(-1, 1) for _ in range(3)] for _ in P])
    pts, outs = [P - N * 0.004], [N.copy()]
    cur = P + N * lift * 0.5
    for i in range(steps):
        d = np.array([flow(Vector(p), Vector(n), i) for p, n in zip(cur, N)]) + wob * stray
        d /= np.linalg.norm(d, axis=1)[:, None]
        cur = cur + d * (L / steps)[:, None]
        e = 0.002
        for _ in range(2):                                                                                            # keep it outside the body
            f0 = body.near(cur)
            g = np.stack([body.near(cur + np.eye(3)[a] * e) - f0 for a in range(3)], 1) / e
            g /= np.maximum(np.linalg.norm(g, axis=1)[:, None], 1e-6)
            cur = cur + g * np.maximum(0, lift * (1 + 0.5 * (i / steps)) - f0)[:, None]
            stuck = 0.9 * ss(1.75, 1.80, cur[:, 2])                                                                   # and on the scalp, until it can hang
            cur = cur - g * (stuck * np.maximum(0, f0 - lift * 1.6))[:, None]
            N = g
        pts.append(cur.copy()); outs.append(N.copy())
    return pts, outs


def locks(S, body, roots, flow, length, r0, r1, rnd, steps=4, lift=0.008, k=0.004):
    """Solid locks: the shape that stands in for hair from far off."""
    pts, _ = paths(body, roots, flow, length, rnd, steps, lift)
    for j in range(len(roots)):
        w = rnd.uniform(0.75, 1.25)
        for i in range(steps):
            ra, rb = (r0 + (r1 - r0) * (q / steps) ** 1.4 for q in (i, i + 1))
            S.cone(pts[i][j], pts[i + 1][j], ra * w, rb * w, k=k, one=True)
    return S


def strands(M, body, roots, flow, length, width, strip, rnd, steps=5, lift=0.006, stray=0.3, roll=0.35, shade=1.0, sink=0.0):
    """Locks as cards in the mesh `M`: each a ribbon along its path, wearing one strip of the picture in src/hair.ts.
    `strip`: 0 a full lock, 1 clumped, 2 a few loose hairs, 3 a beard's. It is lit as a rounded lock, not as a flat ribbon."""
    pts, outs = paths(body, roots, flow, length, rnd, steps, lift, stray)
    strip = strip if isinstance(strip, tuple) else (strip,)
    for j in range(len(roots)):
        L = [Vector(q[j]) for q in pts]
        L[0] -= Vector(outs[0][j]) * sink
        w, turn, mirror, tone, c = width * rnd.uniform(0.75, 1.25), rnd.uniform(-roll, roll), rnd.random() < 0.5, shade * rnd.uniform(0.82, 1.2), rnd.choice(strip)
        u0, u1 = c / 4 + 0.008, (c + 1) / 4 - 0.008
        if mirror: u0, u1 = u1, u0
        o = len(M.v)
        for i, p in enumerate(L):
            d = (L[min(steps, i + 1)] - L[max(0, i - 1)]).normalized()
            n = Vector(outs[i][j])
            n = (n - d * n.dot(d)).normalized()
            side = d.cross(n)
            f = i / steps
            n2 = (n * math.cos(turn * f) + side * math.sin(turn * f)).normalized()                                    # lies flat at the root, turns as it hangs
            side = d.cross(n2)
            half = w / 2 * (0.5 + 0.75 * math.sin(min(1, f * 1.6) * math.pi / 1.7))
            for s in (-1, 1):
                M.v.append(p + side * (s * half) - n2 * half * 0.18)
                M.n.append((n * 1.0 + side * s * 0.55).normalized())
                M.c.append(tuple([tone * (0.82 + 0.26 * f)] * 3))
                M.uv.append((u0 if s < 0 else u1, 0.004 + 0.99 * f))
        for i in range(steps):
            a = o + i * 2
            M.f += [(a, a + 1, a + 3), (a, a + 3, a + 2)]


def open_up(obs):
    """Hair lies against hair, so the baked shade (bake_ao) takes nearly all of it for a hole: give back much of that. Call it
    with the colours from before the bake."""
    for ob, was in obs:
        a = ob.data.color_attributes["Col"]
        now = np.empty(len(a.data) * 4, np.float32)
        a.data.foreach_get("color", now)
        a.data.foreach_set("color", now * 0.4 + was * 0.6)


def colours(ob):
    c = np.empty(len(ob.data.vertices) * 4, np.float32)
    ob.data.color_attributes["Col"].data.foreach_get("color", c)
    return c


def wear(M, name, mat):
    ob = M.build(name, mat)
    print("HAIR", name, len(M.f), "tris")
    return ob


def roots_on(body, mask, count, rnd, gap):
    """`count` points spread over `body` where mask > 0.5, no two closer than `gap`."""
    me = body.data
    P = points(body)
    tris = np.array([t.vertices[:] for t in (me.calc_loop_triangles() or me.loop_triangles)])
    tris = tris[(P[tris][:, :, 2] > 1.55).all(1)]
    A, B, C = P[tris[:, 0]], P[tris[:, 1]], P[tris[:, 2]]
    N = np.cross(B - A, C - A)
    area = np.linalg.norm(N, axis=1)
    rs = np.random.RandomState(rnd.randrange(1 << 30))
    i = rs.choice(len(tris), count * 400, p=area / area.sum())
    u, v = rs.rand(2, len(i))
    over = u + v > 1
    u, v = np.where(over, 1 - u, u)[:, None], np.where(over, 1 - v, v)[:, None]
    Q = A[i] + (B[i] - A[i]) * u + (C[i] - A[i]) * v
    ok = mask(Q) > 0.5
    Q, M = Q[ok], (N[i] / np.maximum(area[i], 1e-12)[:, None])[ok]
    keep = np.zeros((0, 3)); out = []
    for q, n in zip(Q, M):
        if len(out) >= count: break
        if len(keep) and (((keep - q) ** 2).sum(1) < gap * gap).any(): continue
        keep = np.vstack([keep, q]); out.append((tuple(q), tuple(n)))
    return out


def hair_tone(ob, seed=0, k=1.0):
    """Locks differ a little from each other, and are darkest at the root."""
    paint(ob, lambda co, n: tuple(Vector((1, 1, 1)) * k * (1.25 + 0.8 * max(0, noise.noise(co * Vector((55, 55, 12)) + Vector((seed, 0, 0)))) + 0.25 * noise.noise(co * 20))))


# ------------------------------------------------------------------ putting one together

def rig_face(objs, arm, bones):
    for ob, bone in objs:
        skin(ob, arm, bones, rigid=bone)


def skin_to_face(ob, arm, bones, body):
    """Beards and brows go with the skin under them."""
    skin_from(ob, arm, body, k=3)


def skin_hair(ob, arm, bones, long=False):
    skin(ob, arm, bones, rigid="head")
    if not long:
        return
    sp, hd = ob.vertex_groups.new(name="spine"), ob.vertex_groups["head"]
    for v in ob.data.vertices:
        w = float(ss(1.66, 1.50, v.co.z)) * 0.9
        if w > 0.01:
            sp.add([v.index], w, "REPLACE"); hd.add([v.index], 1 - w, "REPLACE")


LIGHT = {"body": 2700, "eye1": 60, "eye-1": 60, "teeth_u": 12, "teeth_l": 12, "belt": 90, "wrap": 900, "footwraps": 220, "brows": 90}


def light_parts():
    """Light versions made by hand where a fifth of the full one (build_models.add_lods) is still far too much: a town
    draws fifty people this way, twice over with their shadows."""
    for ob in list(bpy.context.scene.objects):
        want = LIGHT.get(ob.name.split(".")[0])
        if ob.type != "MESH" or want is None or ob.name + "_lo" in bpy.data.objects:
            continue
        arm = next((m.object for m in ob.modifiers if m.type == "ARMATURE"), None)
        if not arm:
            continue
        lo = ob.copy()
        lo.data = ob.data.copy()
        bpy.context.scene.collection.objects.link(lo)
        lo.name = lo.data.name = ob.name + "_lo"
        lo.hide_render = True
        lo.modifiers.clear()
        slim(lo, want)
        lo.modifiers.new("Armature", "ARMATURE").object = arm


def far_hair(lo, ob, faces, arm, bones, body=None):
    """Hair for far away: the solid locks `lo`, fused into one shape, standing in for the cards `ob`."""
    lo.name = lo.data.name = ob.name + "_lo"
    m = lo.modifiers.new("fuse", "REMESH")
    m.mode, m.voxel_size = "VOXEL", 0.0065
    apply_mods(lo)
    slim(lo, faces)
    smooth(lo)
    hair_tone(lo, 1, 0.8)
    set_mat(lo, ob.data.materials[0])
    lo.hide_render = True
    if body: skin_from(lo, arm, body, k=3)
    else: skin_hair(lo, arm, bones, long=True)


def hide_paint(co, n):
    v = 0.86 + 0.28 * noise.noise(co * Vector((9, 9, 4)) * 2) + 0.14 * noise.noise(co * 60)
    return (v, v * (0.97 + 0.05 * noise.noise(co * 7)), v * 0.95)


def fringe(ob, plane_z=None, count=90, length=0.035, seed=1, r=0.006):
    """Tufts of fur hanging from the open edges of a hide."""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    ed = [e for e in bm.edges if e.is_boundary]
    rnd = random.Random(seed)
    L = np.cumsum([e.calc_length() for e in ed]) if ed else np.array([0.0])
    vs, fs = [], []
    for _ in range(count if ed else 0):
        e = ed[int(np.searchsorted(L, rnd.random() * L[-1]))]
        t = rnd.random()
        p = e.verts[0].co.lerp(e.verts[1].co, t)
        n = (e.verts[0].normal + e.verts[1].normal).normalized()
        inner = (e.link_faces[0].calc_center_median() - p)
        along = (e.verts[1].co - e.verts[0].co).normalized()
        out = -(inner - along * inner.dot(along)).normalized()
        d = (out * 0.6 + Vector((rnd.uniform(-0.35, 0.35), rnd.uniform(-0.35, 0.35), -0.75))).normalized()
        l, w = length * rnd.uniform(0.6, 1.3), along * r * rnd.uniform(0.7, 1.4)
        b = len(vs)
        base = p - out * 0.010 + n * 0.0025
        vs += [base - w, base + w, p + d * l * 0.45 + n * 0.004 + w * 0.5, p + d * l * 0.45 + n * 0.004 - w * 0.5, p + d * l]
        fs += [(b, b + 1, b + 2, b + 3), (b + 3, b + 2, b + 4)]
    bm.free()
    if not fs:
        return None
    o = mesh_from(vs, fs, "fringe")
    smooth(o)
    return o


def wrist_link(J):
    """The device grown into the traveler's own left forearm (+x)."""
    boot_mat, glow_mat = material("boot", srgb(0x15171c)), material("glow", srgb(0x5ff3ff), emit=3.0)
    wr, el = Vector(J["wr"]), Vector(J["el"])
    c = wr.lerp(el, 0.3)
    d = (wr - el).normalized()
    S = Sdf()
    S.cone(c - d * 0.028, c + d * 0.028, 0.050, 0.047, k=0, one=True)
    device = S.build("device", res=0.005)
    cut(device, c + d * 0.030, d); cut(device, c - d * 0.030, -d)
    smooth(device)
    set_mat(device, boot_mat); paint(device, lambda co, n: (1, 1, 1))
    screen = rbox("screen", c + Vector((0.049, 0, 0)), (0.012, 0.05, 0.04), bevel=0.004)
    set_mat(screen, glow_mat); paint(screen, lambda co, n: (1, 1, 1))
    return [device, screen]


def cap(S, thick):
    """A close layer over the scalp, for the locks to grow out of."""
    H.region("all").onto(S, k=0, grow=thick)
    def edge(x, y, z):
        X, Y, Z = np.broadcast_arrays(x, y, z)
        return (-hairline(np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)) * 0.5).reshape(X.shape)
    S.cut(edge, k=0.004)


def fringe_of(lo, hi):
    """A mask: just inside the hairline, `lo` to `hi` of it."""
    return lambda P: ((hairline(P) > lo) & (hairline(P) < hi)).astype(float)


def short_hair(body, flesh, crop=1.0, seed=11):
    """The traveler's: cut short, swept back and to one side. Returns the cards and the solid shape. `crop` scales its length."""
    rnd = random.Random(seed)
    S = Sdf()
    cap(S, 0.0032)
    all_over = lambda P: (hairline(P) > -0.001).astype(float)
    rt = roots_on(body, all_over, 330, rnd, 0.0062)
    def flow(p, n, i):
        top = float(ss(1.80, 1.86, p.z))
        return Vector((0.55, 0.75, 0.30 - 0.35 * i)) * top + Vector((p.x * 1.5, 0.45, -0.8)) * (1 - top) + n * 0.12
    length = lambda p: (0.024 + 0.040 * float(ss(1.80, 1.87, p.z))) * crop
    locks(S, flesh, rt, flow, length, 0.0068, 0.0020, rnd, steps=4, lift=0.0075, k=0.003)
    solid = S.build("hair_solid", res=0.0025)
    M = F.Mesh()
    strands(M, flesh, roots_on(body, all_over, 620, rnd, 0.0046), flow, length, 0.0135, 0, rnd, steps=3, lift=0.0030, shade=0.85)
    strands(M, flesh, roots_on(body, all_over, 560, rnd, 0.0050), flow, lambda p: length(p) * 1.1, 0.0125, (0, 1), rnd, steps=4, lift=0.0068, stray=0.42, roll=0.6)
    strands(M, flesh, roots_on(body, all_over, 110, rnd, 0.0110), flow, lambda p: length(p) * 1.2, 0.0120, 2, rnd, steps=4, lift=0.0100, stray=0.7, roll=0.9)
    strands(M, flesh, roots_on(body, fringe_of(-0.0035, 0.004), 240, rnd, 0.0030), flow, lambda p: 0.018 + 0.6 * (length(p) - 0.024), 0.0085, (1, 2), rnd, steps=3, lift=0.0024, stray=0.45)
    return wear(M, "hair", bpy.data.materials["hair"]), solid


def seam(body, J):
    """Sovereign's tell (PLAN.md section 4): one seam of his 2879 gear, a dark line of metal down the left side of his neck
    from under the ear to where the hide covers the shoulder, with a hair-thin light in it. The man is built round it."""
    rays = []
    for i in range(16):
        t = i / 15
        z = 1.69 - 0.15 * t
        rays.append(((0.40, 0.004 + 0.016 * t, z), (-1, 0, 0)))
    metal = strip_on(body, rays, 0.0075, 0.0016, "seam")
    set_mat(metal, material("seam", srgb(0x2a2d31)))
    paint(metal, lambda co, n: (1, 1, 1))
    line = strip_on(body, rays, 0.0016, 0.0026, "seamglow")
    set_mat(line, material("glow", srgb(0x6d7c85), emit=1.0))
    paint(line, lambda co, n: (1, 1, 1))
    return [metal, line]


def build_tribe(f, you=False, sov=False):
    """`you`: the traveler, with the same face as in build_traveler, dressed in hides. `sov`: Sovereign's human form, in the
    hides of a man of the tribe, but too clean, with one seam of metal at his neck."""
    reset()
    be("traveler" if you else "sovereign" if sov else "tribe_f" if f else "tribe_m", f)
    base = human_bones(f)
    bones = base + face_bones(f)
    J = human_joints(f)
    arm = armature(bones)
    tag = "traveler_hide" if you else "sovereign" if sov else "tribe_f" if f else "tribe_m"
    flesh = figure()

    body = build_body(f)
    face_paint(body, f, not you, stubble=0.34 if you else 0.0)
    set_mat(body, skin_mat("traveler" if you else "tribe_m" if sov else tag, srgb(0xd9a77c if you else 0xa8805e if sov else 0xb07a52)))
    hair_mat = material("hair", srgb(0x2a1e16))
    ball = eyes(BLUE if you else (0.10, 0.10, 0.10) if sov else (0.085, 0.036, 0.012))                               # his: a flat grey, nothing to read
    bite = teeth()
    br = brows(body, f, not you)

    if you:
        hair, solid = short_hair(body, flesh)
    elif sov:
        hair, solid = short_hair(body, flesh, crop=0.55, seed=29)                                                     # cropped close: nobody in the first ages cuts hair
    else:
        # --- hair: never cut, pushed back from the face, hanging in locks
        rnd = random.Random(3 if f else 4)
        S = Sdf()
        cap(S, 0.0035)
        def flow(p, n, i):
            brow = float(ss(-0.015, -0.055, p.y) * ss(1.775, 1.80, p.z))                                              # over the forehead it goes up and back first
            if brow > 0 and i < 4:
                return Vector((p.x * 7 + (0.22 if p.x > 0 else -0.22), 1.0, 0.30)) * brow + n * 0.1 + Vector((p.x * 3, 0.4, -0.5 - 0.1 * i)) * (1 - brow)
            away = Vector((p.x * 1.6, 0.75 if p.y < -0.03 else 0.22, 0)) * (1 if p.z > 1.74 else 0.15)
            fall = Vector((0, 0.10, -0.7 - 0.5 * i))
            part = Vector((0.5 if p.x > 0 else -0.5, 0.55, 0.1)) * max(0.0, 1 - i * 0.6) * (1 if p.z > 1.83 else 0.2)
            return away + fall + part
        rt = roots_on(body, lambda P: (hairline(P) > np.where(P[:, 1] < -0.03, 0.006, -0.001)).astype(float), 330 if f else 290, rnd, 0.0065)
        def length(p):
            if f:
                return 0.30 if p.y > 0.0 else 0.24
            return 0.15 if p.y > 0.0 else 0.115
        locks(S, flesh, rt, flow, length, 0.0082, 0.0022, rnd, steps=7 if f else 6, lift=0.0075, k=0.003)
        solid = S.build("hair_solid", res=0.0026)
        M = F.Mesh()
        grows = lambda P: (hairline(P) > np.where(P[:, 1] < -0.03, 0.002, -0.001)).astype(float)
        n = 1.0 if f else 0.95
        strands(M, flesh, roots_on(body, grows, int(330 * n), rnd, 0.0064), flow, lambda p: length(p) * 0.92, 0.0235, 0, rnd, steps=6, lift=0.0030, stray=0.2, shade=0.8)
        strands(M, flesh, roots_on(body, grows, int(330 * n), rnd, 0.0064), flow, length, 0.0190, (0, 1, 1), rnd, steps=7, lift=0.0075, stray=0.34, roll=0.8)
        strands(M, flesh, roots_on(body, grows, 90, rnd, 0.0120), flow, lambda p: length(p) * 1.08, 0.0170, 2, rnd, steps=7, lift=0.0115, stray=0.6, roll=1.2)
        strands(M, flesh, roots_on(body, fringe_of(-0.0035, 0.005), 260, rnd, 0.0031), flow, lambda p: 0.070 + 0.04 * rnd.random(), 0.0100, (1, 2), rnd, steps=5, lift=0.0030, stray=0.22)
        hair = wear(M, "hair", hair_mat)

    beard = None
    if not f and not you and not sov:
        S = Sdf()
        def chin(P):
            Q = low_of(P)
            return beard_mask(P) * (np.abs(Q[:, 0]) < 0.09) * ((Q[:, 2] < 1.712) | (np.abs(Q[:, 0]) > 0.0045))
        def lip(P):
            x, y, z = np.abs(P[:, 0]), low_of(P)[:, 1], low_of(P)[:, 2]
            return ((x < 0.027) & (x > 0.0025) & (z > 1.7235 - 0.10 * np.maximum(0, x - 0.012)) & (z < 1.7345 - 0.25 * np.maximum(0, x - 0.012)) & (y < -0.066)).astype(float)
        off = Vector(low_of(np.zeros((1, 3)))[0])
        rb = roots_on(body, chin, 520, rnd, 0.0030) + roots_on(body, lip, 220, rnd, 0.0013)
        def bf(p, n, i):
            q = p + off
            if q.z > 1.7225 and q.y < -0.08:
                return Vector(((1.0 if p.x > 0 else -1.0) * (0.5 + 18 * abs(p.x)), 0.35, -0.35 - 0.15 * i))
            return Vector((p.x * 1.5, -0.25 + 0.1 * i, -1.0))
        def bl(p):
            q = p + off
            return 0.013 if q.z > 1.722 and q.y < -0.085 else 0.020 + 0.022 * float(ss(1.73, 1.67, q.z))
        locks(S, flesh, rb, bf, bl, 0.0036, 0.0010, rnd, steps=3, lift=0.0022, k=0.0015)
        rough = S.build("beard_solid", res=0.0022)
        M = F.Mesh()
        strands(M, flesh, roots_on(body, chin, 560, rnd, 0.0029), bf, lambda p: bl(p) * 0.85, 0.0080, 3, rnd, steps=3, lift=0.0016, stray=0.35, shade=0.8)
        strands(M, flesh, roots_on(body, chin, 420, rnd, 0.0034), bf, lambda p: bl(p) * 1.15, 0.0085, (3, 3, 2), rnd, steps=4, lift=0.0036, stray=0.6, roll=0.8)
        strands(M, flesh, roots_on(body, lip, 210, rnd, 0.0013), bf, bl, 0.0050, 3, rnd, steps=3, lift=0.0020, stray=0.3)
        beard = wear(M, "beard", hair_mat)

    # --- hide clothing: the body itself, grown outward
    fur_mat = material("fur", srgb(0x6e4a2e))
    if f:
        S = Sdf(0.016)
        torso(S, True)
        legs(S, True)
        S.ell((0, 0.01, 0.82), (0.172, 0.130, 0.20), k=0.05)
        S.ell((0, 0.01, 0.68), (0.196, 0.155, 0.10), k=0.05)
        wrap = S.build("wrap", res=0.0065)
        cut(wrap, (0, 0, 1.475), (0.10, 0, 1), ragged=0.008, freq=20, seed=3)
        cut(wrap, (0, 0, 0.62), (0, 0, -1), ragged=0.025, freq=14, seed=4)
        S = Sdf(0.017)
        torso(S, True)
        arms(S, True, hands=False)
        strap = S.build("strap", res=0.0065, box=((-0.23, -0.14, 1.30), (-0.03, 0.15, 1.60)))
        cut(strap, (-0.085, 0, 1.4), (1, 0, 0.12), ragged=0.006, freq=30)
        cut(strap, (-0.168, 0, 1.4), (-1, 0, -0.1), ragged=0.006, freq=30, seed=2)
        cut(strap, (0, 0, 1.43), (0, 0, -1))
        wrap = join([wrap, strap], "wrap")
    else:
        S = Sdf(0.022)
        torso(S, False)
        S.ell((0.09, 0.0, 0.83), (0.105, 0.108, 0.17), k=0.05)
        wrap = S.build("wrap", res=0.0065, box=((-0.26, -0.22, 0.62), (0.26, 0.24, 1.12)))
        cut(wrap, (0, 0, 1.055), (0, 0, 1), ragged=0.008, freq=25, seed=2)
        cut(wrap, (0, 0, 0.72), (0, 0, -1), ragged=0.03, freq=12, seed=6)
        S = Sdf(0.017)
        torso(S, False)
        arms(S, False, hands=False)
        pelt = S.build("pelt", res=0.0065, box=((-0.27, -0.17, 0.99), (0.21, 0.19, 1.61)))
        c, n = Vector((0, 0, 1.275)), Vector((0.55, 0, 0.32)).normalized()
        cut(pelt, c + n * 0.085, n, ragged=0.012, freq=18, seed=7)
        cut(pelt, c - n * 0.085, -n, ragged=0.012, freq=18, seed=9)
        cut(pelt, (0, 0, 1.03), (0, 0, -1))
        displace(pelt, 0.006, 30, seed=3)
        wrap = join([wrap, pelt], "wrap")
    displace(wrap, 0.006, 13, seed=5)
    displace(wrap, 0.0035, 38, seed=1)
    slim(wrap, 5000)
    smooth(wrap)
    fr = fringe(wrap, count=240, seed=4)
    if fr:
        wrap = join([wrap, fr], "wrap")
    paint(wrap, (lambda co, n: tuple(0.55 * c + 0.45 for c in hide_paint(co, n))) if sov else hide_paint)           # his: even, no wear in it
    set_mat(wrap, fur_mat)

    # a cord at the waist, and a thong with a tooth on it
    cord_mat = fur_mat
    belt = strip_on(wrap, [((math.sin(a) * 0.6, -math.cos(a) * 0.6, 1.03 + 0.006 * math.sin(a * 3)), (-math.sin(a), math.cos(a), 0)) for a in [i / 44 * math.tau for i in range(44)]], 0.020, 0.005, "belt", closed=True)
    paint(belt, lambda co, n: tuple(Vector((1, 0.92, 0.82)) * (0.50 + 0.22 * math.sin(math.atan2(co.x, co.y) * 70 + co.z * 400))))
    set_mat(belt, cord_mat)

    # foot wraps
    S = Sdf(0.015)
    legs(S, f)
    S.cone((J["an"][0] + 0.004, J["an"][1] - 0.10, 0.030), (J["an"][0] + 0.006, J["an"][1] - 0.185, 0.026), 0.034, 0.030, k=0.02)      # over the toes
    fw = S.build("footwraps", res=0.0065, box=((-0.24, -0.28, -0.03), (0.24, 0.16, 0.23)))
    cut(fw, (0, 0, 0.19), (0, 0, 1), ragged=0.01, freq=30)
    displace(fw, 0.004, 40, seed=4)
    slim(fw, 1400)
    smooth(fw)
    fr = fringe(fw, count=70, length=0.02, seed=9, r=0.005)
    if fr: fw = join([fw, fr], "footwraps")
    paint(fw, lambda co, n: tuple(Vector((1, 1, 1)) * ((0.62 if co.z > 0.012 else (0.58 if sov else 0.4)) * (1 + (0.08 if sov else 0.3) * noise.noise(co * 30)))))
    set_mat(fw, fur_mat)

    # cloak (hidden until the hide-worker teaches cloaks): a whole pelt over the shoulders, lying on them and then
    # hanging straight from the shoulder blades to the top of the thigh, clear of the small of the back (not a shell
    # grown round the body, which read as a turtle's back).
    S = Sdf(0.020)
    torso(S, f)
    arms(S, f, hands=False)
    def drop(x, y, z):
        t = np.clip((1.36 - z) / 0.56, 0, 1)
        yc = 0.115 + 0.075 * t + (0.006 + 0.016 * t) * np.sin(x * 24 + 1.3)                                         # a slow outward lean, and folds deepening downward
        hw = (0.15 + 0.035 * np.sqrt(t)) * (1 - 0.12 * t)                                                             # from inside the shoulders, not out past them
        d = [np.abs(x) - hw, np.abs(y - yc) - 0.007, np.maximum(z - 1.38, 0.80 - z)]
        out = np.sqrt(sum(np.maximum(c, 0) ** 2 for c in d))
        return out + np.minimum(np.maximum(np.maximum(d[0], d[1]), d[2]), 0) - 0.004
    S.add(drop, (-0.25, 0.05, 0.76), (0.25, 0.25, 1.48), k=0.05)
    cloak = S.build("cloak", res=0.008)
    cut(cloak, (0, 0, 0.84), (0, 0, -1), ragged=0.03, freq=8, seed=11)
    for s in (-1, 1):
        cut(cloak, (s * 0.255, 0, 1.2), (s * 1, 0, -0.9), ragged=0.02, freq=16, radius=0.3)
    cut(cloak, (0, -0.06, 1.2), (0, -1, -0.15), ragged=0.0)
    S = Sdf()
    rnd = random.Random(12)
    for i in range(70):                                                                                               # fur collar, tuft by tuft
        a = i / 70 * math.tau * 3
        z = 1.545 + (i % 3) * 0.013
        p = Vector((math.cos(a) * 0.105, math.sin(a) * 0.095 + 0.014, z))
        q = p + Vector((math.cos(a) * 0.045, math.sin(a) * 0.045, rnd.uniform(-0.035, -0.005)))
        S.cone(p, q, 0.026, 0.008, k=0.008, one=True)
    collar = S.build("collar", res=0.006)
    displace(collar, 0.005, 60, seed=12)
    cloak = join([cloak, collar], "cloak")
    displace(cloak, 0.006, 16, seed=10)
    slim(cloak, 4200)
    smooth(cloak)
    ft = fringe(cloak, count=160, length=0.03, seed=13)                                                               # fur along the cut edges
    if ft:
        cloak = join([cloak, ft], "cloak")
    paint(cloak, lambda co, n: tuple(Vector((1, 1, 1)) * ((0.65 if co.z > 1.51 else 1.0) * (0.85 + 0.25 * noise.noise(co * 12)))))
    set_mat(cloak, material("cloak", srgb(0x8a6a48)))

    link = wrist_link(J) if you else seam(body, J) if sov else []
    allp = [body, hair, wrap, belt, fw, cloak, br] + link + ([beard] if beard else []) + [o for o, _ in ball + bite]
    cloak_hidden = [o for o in allp if o is not cloak]
    was = [(o, colours(o)) for o in (hair, beard) if o]
    bake_ao(cloak_hidden, rays=24, dist=0.22, strength=0.55)
    open_up(was)
    bake_ao([cloak])

    skin_body(body, arm)
    rig_face(ball + bite, arm, bones)
    skin_to_face(br, arm, bones, body)
    if beard: skin_to_face(beard, arm, bones, body)
    skin_hair(hair, arm, bones, long=f)
    far_hair(solid, hair, 900, arm, bones)
    if beard: far_hair(rough, beard, 400, arm, bones, body)
    if you:                                                                                                           # the link on your wrist, half hidden
        for o in link: skin(o, arm, bones, rigid="forearm.R")
    elif sov:
        for o in link: skin_from(o, arm, body)
    skin_from(wrap, arm, body, skirt=(0.95, 0.62, 0.6))
    skin_from(belt, arm, body, skirt=(0.95, 0.62, 0.6))
    skin_from(fw, arm, body)
    skin(cloak, arm, base, allow={"spine", "head", "upperarm.L", "upperarm.R", "hips"}, bias={"upperarm.L": 0.6, "upperarm.R": 0.6, "hips": 0.4})

    cloak.hide_render = True
    shots(tag, arm)
    cloak.hide_render = False
    preview(tag + "_cloak", center=(0, 0, 1.2), dist=4.0, angles=(30, 160, 250))
    light_parts()
    export(os.path.join(OUT, f"{tag}.glb"))


def shots(tag, arm):
    """Previews: the figure, the face, and the face and hands doing something."""
    if not PREVIEW:
        return
    preview(tag, center=(0, 0, 1.0), dist=5.0)
    preview(tag + "_face", center=(0, -0.02, 1.765), dist=1.15, angles=(-28, 4, 80))
    pb = arm.pose.bones
    def rot(name, ang, axis=(1, 0, 0)):
        b = pb[name]
        q = b.bone.matrix_local.to_quaternion()
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = q.inverted() @ Quaternion(Vector(axis), ang) @ q
    rot("jaw", 0.22)
    for s in "LR":
        rot(f"lid.{s}", 0.35); rot(f"brow.{s}", -0.09); rot(f"corner.{s}", -0.06)
    preview(tag + "_talk", center=(0, -0.02, 1.765), dist=1.15, angles=(-20,))
    for s, sg in (("L", -1), ("R", 1)):
        rot(f"lid.{s}", 0.68)
        rot(f"fingers.{s}", 1.1, (0, sg, 0)); rot(f"tips.{s}", 1.2, (0, sg, 0))
    rot("jaw", 0)
    preview(tag + "_shut", center=(0, -0.02, 1.765), dist=1.15, angles=(-20,))
    preview(tag + "_fist", center=(0.25, 0, 0.87), dist=1.3, angles=(-30, 90))
    for b in pb:
        b.rotation_quaternion = (1, 0, 0, 0)
    preview(tag + "_hand", center=(0.25, 0, 0.87), dist=1.3, angles=(-30, 90))


def build_traveler():
    reset()
    f = False
    be("traveler", f)
    base = human_bones(f)
    bones = base + face_bones(f)
    J = human_joints(f)
    arm = armature(bones)
    flesh = figure()

    body = build_body(f)
    face_paint(body, f, False, stubble=0.34)
    set_mat(body, skin_mat("traveler", srgb(0xd9a77c)))
    hair_mat = material("hair", srgb(0x1c1a18))
    ball = eyes(BLUE)
    bite = teeth()
    br = brows(body, f, False)

    hair, solid = short_hair(body, flesh)

    coat_mat = material("coat", srgb(0x2c3442))
    pants_mat = material("pants", srgb(0x262b36))
    boot_mat = material("boot", srgb(0x15171c))
    glow_mat = material("glow", srgb(0x5ff3ff), emit=3.0)
    pack_mat = material("pack", srgb(0x1d222c))

    # coat
    S = Sdf(0.016)
    torso(S, False)
    legs(S, False)
    S.ell((0, 0.012, 0.82), (0.168, 0.126, 0.24), k=0.05)
    S.ell((0, 0.018, 0.56), (0.196, 0.150, 0.26), k=0.05)
    coat = S.build("coat", res=0.0065)
    cut(coat, (0, 0, 0.57), (0, 0, -1))
    cut(coat, (0, 0.01, 1.548), (0, 0, 1), radius=0.076)
    S = Sdf(0.017)
    arms(S, False, hands=False)
    sleeves = S.build("sleeves", res=0.0065)
    for s_ in (-1, 1):
        wr, el = Vector(mirror(J["wr"], s_)), Vector(mirror(J["el"], s_))
        d = (wr - el).normalized()
        cut(sleeves, wr - d * 0.015, d, radius=0.2)
    # Cloth gathers where a sleeve bends and where a belt holds it.
    def gathers(co, n):
        w = math.exp(-((co.z - 1.18) / 0.06) ** 2) + 0.7 * math.exp(-((co.z - 1.0) / 0.04) ** 2)
        return 0.0020 * w * (0.5 + abs(noise.noise(co * 9)) * 1.6) * math.sin(co.z * 260 + math.sin(math.atan2(co.y, abs(co.x) - 0.22) * 2) * 2.2) + 0.002 * noise.noise(co * 25)
    def folds(co, n):
        w = float(ss(1.03, 0.75, co.z)) + 0.6 * math.exp(-((co.z - 1.07) / 0.05) ** 2)
        return 0.0065 * w * math.sin(math.atan2(co.x, -co.y) * 11 + 2 * noise.noise(co * 4)) + 0.003 * noise.noise(co * Vector((14, 14, 8)))
    push(sleeves, gathers)
    push(coat, folds)
    sleeves.vertex_groups.new(name="sleeve").add(range(len(sleeves.data.vertices)), 1.0, "REPLACE")
    coat = join([coat, sleeves], "coat")
    S = Sdf(0.020)
    H.region("all").onto(S, k=0)
    S.cut(lambda x, y, z: np.hypot(x, y - 0.012) - 0.084 + 0 * z, k=0.004)                                              # round the neck, clear of the chin
    collar = S.build("collar", res=0.005, box=((-0.15, -0.16, 1.48), (0.15, 0.16, 1.72)))
    cut(collar, (0, 0, 1.640), (0, -0.22, 1))
    cut(collar, (0, 0, 1.505), (0, 0, -1))
    coat = join([coat, collar], "coat")
    slim(coat, 7500)
    smooth(coat)
    paint(coat, lambda co, n: tuple(Vector((1, 1, 1)) * (0.88 + 0.14 * noise.noise(co * 6) + 0.10 * noise.noise(co * 30) - 0.22 * float(ss(0.72, 0.58, co.z)))))
    set_mat(coat, coat_mat)

    trim = strip_on(coat, [((0.045, -0.5, z / 100), (0, 1, 0)) for z in range(62, 155, 3)], 0.012, 0.004, "trim")
    set_mat(trim, glow_mat)
    paint(trim, lambda co, n: (1, 1, 1))
    belt = strip_on(coat, [((math.sin(a) * 0.6, -math.cos(a) * 0.6, 1.02), (-math.sin(a), math.cos(a), 0)) for a in [i / 48 * math.tau for i in range(48)]], 0.045, 0.007, "belt", closed=True)
    set_mat(belt, boot_mat)
    paint(belt, lambda co, n: (1, 1, 1))
    straps = []
    for s in (-1, 1):
        pts = [((s * 0.1, -0.06, 1.70), (0, 0, -1))] + [((s * 0.118, -0.6, z / 100), (0, 1, 0)) for z in (152, 150, 148, 146, 143, 140, 137, 134, 131, 128, 125, 122, 119, 116, 113, 110, 107, 104)]
        straps.append(strip_on(coat, pts, 0.036, 0.007, f"strap{s}"))
    straps = join(straps, "straps")
    set_mat(straps, boot_mat)
    paint(straps, lambda co, n: (1, 1, 1))

    S = Sdf(0.013)
    legs(S, False)
    S.ell((0, 0.01, 0.965), (0.155, 0.112, 0.10), k=0.04)
    S.ell((0.072, 0.056, 0.905), (0.076, 0.074, 0.088), k=0.04)
    pants = S.build("pants", res=0.0075)
    cut(pants, (0, 0, 1.05), (0, 0, 1))
    cut(pants, (0, 0, 0.2), (0, 0, -1))
    push(pants, lambda co, n: 0.0022 * (math.exp(-((co.z - 0.5) / 0.08) ** 2) + math.exp(-((co.z - 0.3) / 0.06) ** 2))
         * math.sin(co.z * 170 + 1.5 * math.sin(math.atan2(co.y, abs(co.x) - 0.1) * 2)))
    slim(pants, 3600)
    smooth(pants)
    paint(pants, lambda co, n: tuple(Vector((1, 1, 1)) * (0.9 + 0.2 * noise.noise(co * 12))))
    set_mat(pants, pants_mat)

    S = Sdf(0.014)
    legs(S, False)
    S.cone((J["an"][0], J["an"][1] + 0.03, 0.022), (J["an"][0] + 0.004, J["an"][1] - 0.13, 0.018), 0.036, 0.030, k=0.02)
    boots = S.build("boots", res=0.006, box=((-0.24, -0.28, -0.03), (0.24, 0.16, 0.34)))
    cut(boots, (0, 0, 0.3), (0, 0, 1))
    slim(boots, 2400)
    smooth(boots)
    for v in boots.data.vertices:
        v.co.z = max(v.co.z, 0.0)
    paint(boots, lambda co, n: (0.45, 0.45, 0.45) if co.z < 0.02 else (0.7, 0.7, 0.7) if co.z > 0.28 else (1, 1, 1))
    set_mat(boots, boot_mat)

    # pack + wrist device (on the traveler's own left wrist, +x: tools and weapons go in the right hand)
    pack = rbox("pack", (0, 0.215, 1.28), (0.32, 0.15, 0.42), bevel=0.04, rot=(0.08, 0, 0))
    set_mat(pack, pack_mat); paint(pack, lambda co, n: (1, 1, 1))
    roll = rbox("roll", (0, 0.215, 1.55), (0.36, 0.1, 0.1), bevel=0.045)
    set_mat(roll, coat_mat); paint(roll, lambda co, n: (0.8, 0.8, 0.8))
    packglow = rbox("packglow", (0, 0.293, 1.4), (0.2, 0.01, 0.022), bevel=0.004, rot=(0.08, 0, 0))
    set_mat(packglow, glow_mat); paint(packglow, lambda co, n: (1, 1, 1))
    device, screen = wrist_link(J)

    was = [(hair, colours(hair))]
    bake_ao([body, hair, coat, trim, belt, straps, pants, boots, pack, roll, packglow, device, screen, br] + [o for o, _ in ball + bite], rays=24, dist=0.22, strength=0.55)
    open_up(was)

    skin_body(body, arm)
    rig_face(ball + bite, arm, bones)
    skin_to_face(br, arm, bones, body)
    skin_hair(hair, arm, bones)
    far_hair(solid, hair, 700, arm, bones)
    skin_from(coat, arm, body, skirt=(0.95, 0.57, 0.65), arms="sleeve")
    for o in (trim, belt, straps):
        skin_from(o, arm, body, skirt=(0.95, 0.57, 0.65))
    skin_from(pants, arm, body)
    skin_from(boots, arm, body)
    for o in (pack, roll, packglow):
        skin(o, arm, bones, rigid="spine")
    for o in (device, screen):
        skin(o, arm, bones, rigid="forearm.R")

    shots("traveler", arm)
    light_parts()
    export(os.path.join(OUT, "traveler.glb"))


JOBS = {"traveler": build_traveler, "tribe_m": lambda: build_tribe(False), "tribe_f": lambda: build_tribe(True),
        "traveler_hide": lambda: build_tribe(False, you=True), "sovereign": lambda: build_tribe(False, sov=True)}
if __name__ == "__main__":
    for k, fn in JOBS.items():
        if ONLY and k not in ONLY:
            continue
        print("BUILD", k)
        fn()
