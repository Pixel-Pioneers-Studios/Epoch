"""Builds Epoch's nature props in Blender and exports them to one GLB: trees, rocks, bushes, grass, sticks, shards.

    blender -b --factory-startup -P art/build_props.py -- public/models [preview_dir]

Same toolkit as the characters (art/build_models.py): shapes are sculpted from metaballs or hulls, roughened
with noise, decimated, and ray-traced ambient occlusion is baked into vertex colours along with the paint
(bark, leaves lighter at the tips, stone streaks). Every prop has a detailed `_hi` mesh for the valley and a
light `_lo` mesh for the wilds (thousands of copies merged per tile).

Each object sits at the origin, base on the ground (Blender Z up; the glTF export turns it into three.js Y up).
Trees, bushes, grass and sticks carry their final colours; rocks are painted in light neutral greys so the game
can tint them (cave walls, flint, ore), and so are the shards.
"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402  (helpers only: its build loop runs only as __main__)

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
B.PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 else None
os.makedirs(OUT, exist_ok=True)

srgb = B.srgb
built = []  # every finished prop object, exported together


def lin(h):
    return Vector(srgb(h))


def finish(ob, name, faces, ao=(16, 0.6, 0.55), smooth_iters=0):
    """Decimate to a face budget, smooth-shade, bake AO, name it, keep it."""
    B.decimate(ob, faces)
    B.smooth(ob, smooth_iters)
    B.bake_ao([ob], rays=ao[0], dist=ao[1], strength=ao[2])
    ob.name = name
    ob.data.name = name
    B.set_mat(ob, B.material("prop", (1, 1, 1)))
    built.append(ob)
    print("PROP", name, len(ob.data.polygons), "faces")
    return ob


def join(obs, name):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


def bm_object(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def tapered(name, a, b, ra, rb, segs=7, rings=4, wobble=0.0, seed=0.0):
    """A tapered tube from a to b (trunks, branches, sticks), closed at both ends, a little crooked."""
    a, b = Vector(a), Vector(b)
    axis = (b - a)
    L = axis.length
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=1.0, radius2=1.0, depth=1.0)
    q = Vector((0, 0, 1)).rotation_difference(axis.normalized())
    for v in bm.verts:
        t = v.co.z + 0.5  # 0 at a, 1 at b
        r = ra + (rb - ra) * t
        p = Vector((v.co.x * r, v.co.y * r, t * L))
        if wobble:
            p.x += noise.noise(Vector((t * 3, seed, 0))) * wobble * L
            p.y += noise.noise(Vector((seed, t * 3, 5))) * wobble * L
        v.co = a + q @ p
    # Extra rings so the bends show.
    if rings > 1:
        edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1e-6 and len(e.link_faces) == 2]
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=rings - 1, use_grid_fill=True)
    return bm_object(bm, name)


# ------------------------------------------------------------------ paint helpers

def paint_bark(ob, c0=0x5a3e28, c1=0x7a5a3c, seed=0.0):
    a, b = lin(c0), lin(c1)
    B.paint(ob, lambda co, n: tuple(a.lerp(b, 0.5 + 0.5 * noise.noise(Vector((co.x * 9, co.y * 9, co.z * 2.5 + seed))))))


def paint_leaves(ob, base, tip, z0, z1, seed=0.0, mottle=0.25):
    """Darker and cooler inside and underneath, lighter and warmer at the outer tips and the top."""
    b, t = lin(base), lin(tip)
    c = ob.location.copy()
    center = sum((v.co for v in ob.data.vertices), Vector()) / max(1, len(ob.data.vertices))

    def f(co, n):
        up = min(1, max(0, (co.z - z0) / max(0.01, z1 - z0)))
        out = max(0, n.dot((co - Vector((center.x, center.y, co.z))).normalized())) if (co.xy - center.xy).length > 1e-3 else 0
        k = 0.25 + 0.45 * up + 0.3 * out + mottle * noise.noise(co * 3.1 + Vector((seed, 0, 0)))
        k = min(1, max(0, k))
        return tuple(b.lerp(t, k))
    B.paint(ob, f)
    del c


def paint_stone(ob, seed=0.0):
    """Light neutral greys (the game tints them): streaks, lichen-ish speckle, paler on top."""
    def f(co, n):
        streak = noise.noise(Vector((co.x * 2.2, co.y * 2.2, co.z * 7 + seed)))
        speck = noise.noise(co * 11 + Vector((seed, seed, 0)))
        top = max(0, n.z)
        g = 0.78 + 0.1 * streak + 0.06 * top - 0.08 * max(0, speck - 0.3)
        return (g, g * 0.985, g * 0.96)
    B.paint(ob, f)


# ------------------------------------------------------------------ trees

class Leaves:
    """Foliage as it grows: many small sprays, each a few flat faces, instead of a solid lump with leaves painted on.

    Every spray is drawn from both sides but lit as part of the crown: its normals point out of the whole tree, so the
    crown is round to the light while its edge is made of leaves. The holes between single leaves are cut by the game's
    shader (surface.ts)."""

    def __init__(self, base, tip):
        self.v, self.f, self.n, self.c = [], [], [], []
        self.base, self.tip = lin(base), lin(tip)

    def face(self, pts, tris, normals, light):
        """`pts` with a normal and a lightness (0 deep in the tree .. 1 at a sunlit tip) each."""
        for flip in (False, True):
            o = len(self.v)
            self.v += [tuple(p) for p in pts]
            self.n += [tuple(n) for n in normals]
            self.c += [tuple(self.base.lerp(self.tip, max(0, min(1, k))) * (0.45 + 0.55 * min(1, k + 0.25))) for k in light]
            self.f += [tuple(o + i for i in (t[::-1] if flip else t)) for t in tris]

    def spray(self, p, out, size, rnd, centre, light, points=6):
        """A ragged leaf cluster at `p`, facing roughly `out`."""
        z = (out + Vector([rnd.uniform(-0.55, 0.55) for _ in range(3)])).normalized()
        x = z.orthogonal().normalized()
        x = __import__("mathutils").Quaternion(z, rnd.uniform(0, 6.28)) @ x
        y = z.cross(x)
        pts = [p + z * size * 0.16]
        for i in range(points * 2):
            a = i / (points * 2) * 6.2832
            r = size * (rnd.uniform(0.85, 1.2) if i % 2 == 0 else rnd.uniform(0.42, 0.6))
            pts.append(p + x * math.cos(a) * r + y * math.sin(a) * r * 0.8 - z * size * 0.22 * (r / size) ** 2)
        n = len(pts) - 1
        tris = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
        nor = [((q - centre).normalized() * 0.8 + z * 0.35 + Vector((0, 0, 0.15))).normalized() for q in pts]
        k = [light - 0.12] + [light + (0.16 if i % 2 == 0 else -0.04) for i in range(n)]
        self.face(pts, tris, nor, k)

    def bough(self, root, d, length, width, droop, rnd, light, cuts, centre):
        """A conifer's branch: a folded, drooping frond with a toothed edge."""
        side = Vector((0, 0, 1)).cross(d).normalized()
        ridge, left, right = [], [], []
        for i in range(cuts + 1):
            t = i / cuts
            w = width * (0.35 + 1.1 * t) * (1 - t) ** 0.75 * 1.5
            c = root + d * length * t + Vector((0, 0, -droop * t * t + 0.10 * length * t))
            tooth = rnd.uniform(0.75, 1.25) * (1.45 if i % 2 == 0 else 0.5)
            ridge.append(c)
            back = d * width * 0.9                                  # the needles sweep forward
            left.append(c + side * w * tooth + back * (1 - t) - Vector((0, 0, w * 0.42)))
            right.append(c - side * w * rnd.uniform(0.75, 1.25) * (1.45 if i % 2 == 0 else 0.5) + back * (1 - t) - Vector((0, 0, w * 0.42)))
        pts = ridge + left + right
        n = cuts + 1
        tris = []
        for i in range(cuts):
            tris += [(i, i + 1, n + i), (i, 2 * n + i, i + 1)]
            if i + 1 < cuts:
                tris += [(n + i, i + 1, n + i + 1), (2 * n + i, 2 * n + i + 1, i + 1)] if i % 2 == 0 else []
        up = Vector((0, 0, 1))
        nor = [((q - centre) * 0.6 + up * 0.75 + (side if n <= k < 2 * n else -side if k >= 2 * n else up) * 0.35).normalized() for k, q in enumerate(pts)]
        li = [light - 0.25 + 0.55 * (i / cuts) for i in range(n)]
        self.face(pts, tris, nor, li + [k + 0.18 for k in li] * 2)

    def build(self, wood, name):
        """The foliage and the already painted `wood`, as one finished prop."""
        ob = B.mesh_from(self.v, self.f, name + "_leaves")
        a = ob.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", [x for c in self.c for x in (*c, 1.0)])
        ob.data.color_attributes.active_color = a
        n0 = len(wood.data.vertices)
        wood.data.update()
        normals = [tuple(v.normal) for v in wood.data.vertices] + self.n
        out = join([wood, ob], name)
        assert len(out.data.vertices) == n0 + len(self.v)
        out.data.polygons.foreach_set("use_smooth", [True] * len(out.data.polygons))
        out.data.normals_split_custom_set_from_vertices(normals)
        B.set_mat(out, B.material("prop", (1, 1, 1)))
        built.append(out)
        print(name, len(out.data.polygons), "faces")
        return out


def pine(name, seed, detail):
    rnd = random.Random(seed)
    H = 5.4 + rnd.random() * 1.3
    trunk = tapered(name + "_trunk", (0, 0, -0.1), (0, 0, H * 0.97), 0.21, 0.02, segs=7 if detail else 4, rings=4 if detail else 1, wobble=0.012, seed=seed)
    paint_bark(trunk, 0x4e3624, 0x6e4e34, seed)
    L = Leaves(0x10261f, 0x3d6b4a)
    whorls = 15 if detail else 6
    z0 = 1.05 + rnd.random() * 0.4
    turn = 0.0
    for i in range(whorls):
        f = i / (whorls - 1)
        z = z0 + (H - 0.35 - z0) * f ** 0.92
        n = (11 - round(5 * f)) if detail else (7 - round(3 * f))
        reach = (1.95 * (1 - f) ** 0.85 + 0.22) * (0.92 if detail else 1.0)
        turn += 2.4
        for k in range(n):
            a = turn + (k + rnd.uniform(-0.25, 0.25)) / n * 6.2832
            r = reach * rnd.uniform(0.72, 1.14)
            d = Vector((math.cos(a), math.sin(a), 0.28 * f - 0.05))
            root = Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, z + rnd.uniform(-0.1, 0.1)))
            L.bough(root, d, r, r * (0.15 if detail else 0.50) + 0.05, r * (0.40 if detail else 0.55) * (1 - 0.6 * f), rnd, 0.28 + 0.34 * f + rnd.uniform(-0.08, 0.08),
                    6 if detail else 2, Vector((0, 0, z - 0.5)))
    L.bough(Vector((0, 0, H - 0.5)), Vector((0.05, 0, 1)).normalized(), 0.7, 0.10, 0.0, rnd, 0.6, 2, Vector((0, 0, H - 1.2)))
    L.build(trunk, name)


def broadleaf(name, seed, detail):
    rnd = random.Random(seed)
    H = 2.0 + rnd.random() * 0.7
    parts = []
    trunk = tapered(name + "_trunk", (0, 0, -0.1), (0, 0, H + 0.9), 0.25, 0.10, segs=8 if detail else 5, rings=4 if detail else 1, wobble=0.03, seed=seed)
    paint_bark(trunk, 0x5a4230, 0x7e6248, seed)
    parts.append(trunk)
    centre = Vector((0, 0, H + 1.35))
    # Masses of leaves: one round the middle, others at the ends of the limbs. Gaps of sky show between them.
    lumps = [(centre + Vector((0, 0, 0.25)), Vector((1.05, 1.05, 0.85)))]
    for k in range(6):
        a = k / 6 * 6.2832 + rnd.uniform(-0.35, 0.35)
        d = rnd.uniform(0.95, 1.35)
        end = centre + Vector((math.cos(a) * d, math.sin(a) * d, rnd.uniform(-0.55, 0.45)))
        r = rnd.uniform(0.62, 0.92)
        lumps.append((end, Vector((r, r, r * 0.74))))
        if detail or k % 2 == 0:
            limb = tapered(f"{name}_l{k}", (0, 0, H * rnd.uniform(0.62, 0.95)), end, 0.085, 0.02, segs=5 if detail else 3, rings=3 if detail else 1, wobble=0.06, seed=seed + k)
            paint_bark(limb, 0x5a4230, 0x7e6248, seed + k)
            parts.append(limb)
    wood = join(parts, name + "_wood")
    L = Leaves(0x16301a, 0x6c9a44)
    low = min(c.z - r.z for c, r in lumps)
    top = max(c.z + r.z for c, r in lumps)
    count = 38 if detail else 8
    for c, r in lumps:
        for j in range(count):
            # Evenly over a ball (a golden spiral), a few sprays pulled inside it.
            h = 1 - 2 * (j + 0.5) / count
            a = j * 2.39996 + seed
            u = Vector((math.cos(a) * math.sqrt(1 - h * h), math.sin(a) * math.sqrt(1 - h * h), h))
            depth = rnd.uniform(0.82, 1.1) if j % 4 else rnd.uniform(0.35, 0.65)
            p = c + Vector((u.x * r.x, u.y * r.y, u.z * r.z)) * depth
            if any(((p - c2).x / r2.x) ** 2 + ((p - c2).y / r2.y) ** 2 + ((p - c2).z / r2.z) ** 2 < 0.36 for c2, r2 in lumps if c2 is not c):
                continue                                             # inside another mass: never seen
            up = (p.z - low) / (top - low)
            light = 0.08 + 0.55 * up + 0.30 * max(0, u.z) - 0.35 * (depth < 0.7) + rnd.uniform(-0.1, 0.1)
            L.spray(p, u, (0.36 if detail else 0.74) * rnd.uniform(0.8, 1.25), rnd, centre + (c - centre) * 0.45 - Vector((0, 0, 0.35)), light, 5 if detail else 3)
    L.build(wood, name)


# ------------------------------------------------------------------ rocks, shards

def hull(name, pts):
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=bm.verts[:])
    for v in [v for v in bm.verts if not v.link_faces]:
        bm.verts.remove(v)
    return bm_object(bm, name)


def rock(name, seed, detail):
    """A weathered boulder: a hull of scattered points (big fracture faces), subdivided and roughened,
    with a flat base. Radius about 1, height about 0.75."""
    rnd = random.Random(seed)
    pts = []
    for _ in range(26):
        u, v = rnd.random() * 6.28, math.acos(2 * rnd.random() - 1)
        r = 0.8 + rnd.random() * 0.25
        pts.append(Vector((math.sin(v) * math.cos(u) * r * 1.1, math.sin(v) * math.sin(u) * r, math.cos(v) * r * 0.8)))
    ob = hull(name, pts)
    if detail:
        m = ob.modifiers.new("sub", "SUBSURF")
        m.levels = 2
        m.subdivision_type = "SIMPLE"
        B.apply_mods(ob)
    B.displace(ob, 0.09 if detail else 0.05, 2.3, seed=seed)
    if detail:
        B.displace(ob, 0.025, 9.0, seed=seed + 7)
    B.cut(ob, (0, 0, -0.32), (0, 0, -1))
    for v in ob.data.vertices:
        v.co.z += 0.32
    paint_stone(ob, seed)
    finish(ob, name, 700 if detail else 70, ao=(14, 0.7, 0.55))


def shard(name, seed, length, width):
    """A knapped flake or crystal: a hull of points stretched along Z, all facets."""
    rnd = random.Random(seed)
    pts = [Vector((0, 0, length)), Vector((0, 0, 0))]
    for _ in range(12):
        a = rnd.random() * 6.28
        z = rnd.random() * length * 0.8 + length * 0.1
        r = width * (0.6 + 0.4 * rnd.random()) * (1 - abs(z / length - 0.4))
        pts.append(Vector((math.cos(a) * r, math.sin(a) * r * 0.7, z)))
    ob = hull(name, pts)
    B.paint(ob, lambda co, n: (0.9, 0.9, 0.92))
    ob.data.polygons.foreach_set("use_smooth", [False] * len(ob.data.polygons))
    B.bake_ao([ob], rays=8, dist=0.2, strength=0.3)
    ob.name = ob.data.name = name
    B.set_mat(ob, B.material("prop", (1, 1, 1)))
    built.append(ob)


# ------------------------------------------------------------------ bushes, grass, sticks

def bush(name, seed, detail):
    rnd = random.Random(seed)
    parts = []
    for k in range(5 if detail else 2):                              # bare stems in the middle
        a = rnd.random() * 6.28
        st = tapered(f"{name}_s{k}", (0, 0, -0.05), (math.cos(a) * 0.35, math.sin(a) * 0.35, 0.5), 0.02, 0.008, segs=4 if detail else 3, rings=1, seed=seed + k)
        paint_bark(st, 0x4a3626, 0x6a5238, seed)
        parts.append(st)
    L = Leaves(0x1a3418, 0x739f48)
    for k in range(5):
        a = k / 5 * 6.28 + rnd.uniform(-0.4, 0.4)
        d = rnd.uniform(0.12, 0.34)
        c, r = Vector((math.cos(a) * d, math.sin(a) * d, 0.30 + rnd.random() * 0.13)), 0.32 + rnd.random() * 0.1
        n = 18 if detail else 4
        for j in range(n):
            h = 1 - 1.75 * (j + 0.5) / n
            b = j * 2.39996 + seed + k
            q = math.sqrt(max(0, 1 - h * h))
            u = Vector((math.cos(b) * q, math.sin(b) * q, h))
            p = c + u * r * rnd.uniform(0.7, 1.1)
            p.z = max(0.04, p.z)
            L.spray(p, u, (0.15 if detail else 0.30) * rnd.uniform(0.8, 1.25), rnd, Vector((0, 0, 0.05)), 0.1 + 0.8 * p.z + rnd.uniform(-0.1, 0.1), 4 if detail else 3)
    L.build(join(parts, name + "_wood"), name)


def grass(name, seed, detail, blades=11, h0=0.6, h1=1.05, base=0x8a7a34, tip=0xe2cc78):
    """A clump of blades: each a tapering, bending strip (the game draws it double-sided)."""
    rnd = random.Random(seed)
    verts, faces = [], []
    cb, ct = lin(base), lin(tip)
    cols = []
    segs = 4 if detail else 2
    for k in range(blades if detail else max(5, blades // 2)):
        a = rnd.random() * 6.28
        d = rnd.random() * 0.18
        root = Vector((math.cos(a) * d, math.sin(a) * d, 0))
        lean = Vector((math.cos(a), math.sin(a), 0)) * (0.25 + rnd.random() * 0.35)
        h = h0 + rnd.random() * (h1 - h0)
        w = 0.045 + rnd.random() * 0.02
        side = Vector((-math.sin(a + 1.2), math.cos(a + 1.2), 0))
        start = len(verts)
        for s in range(segs + 1):
            t = s / segs
            p = root + Vector((0, 0, h * t)) + lean * (t * t) * h
            ww = w * (1 - t) + 0.004
            verts += [p - side * ww, p + side * ww]
            c = tuple(cb.lerp(ct, min(1, t * 1.1 + rnd.random() * 0.1)))
            cols += [c, c]
        for s in range(segs):
            i = start + s * 2
            faces.append((i, i + 1, i + 3, i + 2))
    ob = B.mesh_from(verts, faces, name)
    B.paint(ob, lambda co, n, _c=iter(cols): next(_c))
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    ob.data.update()
    ob.name = ob.data.name = name
    B.set_mat(ob, B.material("prop", (1, 1, 1)))
    built.append(ob)


def sticks(name, seed):
    """A few fallen branches: crooked, tapering, with a stub or two."""
    rnd = random.Random(seed)
    parts = []
    for k in range(3):
        a = rnd.random() * 3.14
        L = 0.95 + rnd.random() * 0.35
        d = Vector((math.cos(a), math.sin(a), 0))
        c = Vector(((rnd.random() - 0.5) * 0.2, (rnd.random() - 0.5) * 0.2, 0.06 + k * 0.05))
        s = tapered(f"{name}_{k}", c - d * L / 2, c + d * L / 2, 0.055, 0.03, segs=6, rings=4, wobble=0.04, seed=seed + k)
        paint_bark(s, 0x6a4a2e, 0x8e6a44, seed + k)
        parts.append(s)
        tip = c + d * (0.1 + rnd.random() * 0.2)
        stub = tapered(f"{name}_s{k}", tip, tip + (d.cross(Vector((0, 0, 1))) * 0.22 + d * 0.15), 0.025, 0.012, segs=5, rings=1)
        paint_bark(stub, 0x6a4a2e, 0x8e6a44, seed)
        parts.append(stub)
    ob = join(parts, name)
    finish(ob, name, 900, ao=(10, 0.2, 0.5))


def hide(name, seed):
    """A whole skin laid out flat, hair side up: neck, four leg flaps and a tail, rumpled, about 1.7 m long (along Y)."""
    rnd = random.Random(seed)
    # How far the outline reaches at each angle: the trunk, then a lobe for every part that was cut open and spread.
    lobes = [(1.571, 0.30, 0.20), (-1.571, 0.16, 0.10)]  # neck, tail
    for a in (0.72, math.pi - 0.72, -0.80, math.pi + 0.80):
        lobes.append((a + (rnd.random() - 0.5) * 0.16, 0.34 + rnd.random() * 0.08, 0.17))
    S, R = 60, 9
    verts, faces = [Vector((0, 0, 0))], []
    for r in range(1, R + 1):
        t = r / R
        for s in range(S):
            a = s / S * math.tau
            reach = 1.0 / math.sqrt((math.cos(a) / 0.46) ** 2 + (math.sin(a) / 0.66) ** 2)
            for at, by, wide in lobes:
                d = (a - at + math.pi) % math.tau - math.pi
                reach += by * math.exp(-(d / wide) ** 2)
            reach *= 1 + 0.05 * noise.noise(Vector((math.cos(a) * 5, math.sin(a) * 5, seed)))
            p = Vector((math.cos(a) * reach * t, math.sin(a) * reach * t, 0))
            # Rumples, and edges that curl a little off the ground.
            p.z = 0.018 + 0.035 * abs(noise.noise(p * 3.1 + Vector((seed, 0, 0)))) + 0.02 * t ** 6 * (1 + noise.noise(p * 6))
            verts.append(p)
    for s in range(S):
        faces.append((0, 1 + s, 1 + (s + 1) % S))
    for r in range(R - 1):
        for s in range(S):
            a, b = 1 + r * S + s, 1 + r * S + (s + 1) % S
            faces.append((a, a + S, b + S, b))
    ob = B.mesh_from(verts, faces, name)
    sol = ob.modifiers.new("sol", "SOLIDIFY")
    sol.thickness = 0.016
    B.apply_mods(ob)
    back, side, skin = lin(0x8a6440), lin(0xb08a5e), lin(0xc9ae88)

    def pelt(co, n):
        k = min(1.0, abs(co.x) / 0.42)  # darker down the spine, paler to the belly, bare skin at the cut edge
        c = back.lerp(side, k * k)
        if n.z < 0.35:
            c = skin
        return tuple(c * (0.9 + 0.2 * noise.noise(co * 6 + Vector((seed, 3, 0)))))
    B.paint(ob, pelt)
    finish(ob, name, 1300, ao=(10, 0.15, 0.4))


# ------------------------------------------------------------------ build all

def main():
    B.reset()
    for i in range(3):
        for detail, suf in ((True, "hi"), (False, "lo")):
            pine(f"pine{i}_{suf}", 100 + i, detail)
            broadleaf(f"broad{i}_{suf}", 200 + i, detail)
    for i in range(4):
        for detail, suf in ((True, "hi"), (False, "lo")):
            rock(f"rock{i}_{suf}", 300 + i, detail)
    for i in range(3):
        for detail, suf in ((True, "hi"), (False, "lo")):
            bush(f"bush{i}_{suf}", 400 + i, detail)
    for i in range(2):
        grass(f"grass{i}_hi", 500 + i, True)
        grass(f"grass{i}_lo", 500 + i, False)
    grass("reed_lo", 520, False, blades=9, h0=0.8, h1=1.2, base=0x4a6a2a, tip=0x9aae58)
    sticks("sticks0_hi", 600)
    sticks("sticks1_hi", 601)
    hide("hide0", 620)
    hide("hide1", 621)
    for i in range(3):
        shard(f"flake{i}", 700 + i, 0.42, 0.16)
        shard(f"crystal{i}", 710 + i, 0.34, 0.14)

    # Lay them out in a row for the preview, then put them all back at the origin to export.
    if B.PREVIEW:
        hi = [o for o in built if not o.name.endswith("_lo")]
        for k, o in enumerate(hi):
            o.location = ((k % 8) * 4.2 - 14.7, (k // 8) * 5.0, 0)
        B.preview("props", center=(0, 4, 1.6), dist=30, angles=(0, 35))
        for o in hi:
            o.location = (0, 0, 0)
    B.export(os.path.join(OUT, "props.glb"))


if __name__ == "__main__":
    main()
