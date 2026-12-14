"""Builds Epoch's nature props in Blender and exports them to one GLB: trees, rocks, bushes, grass, sticks, shards.

    blender -b --factory-startup -P art/build_props.py -- public/models [preview_dir]

Same toolkit as the characters (art/build_models.py): shapes are sculpted from metaballs or hulls, roughened
with noise, decimated, and ray-traced ambient occlusion is baked into vertex colours along with the paint
(bark, leaves lighter at the tips, stone streaks). Every prop has a detailed `_hi` mesh for the valley and a
light `_lo` mesh for the wilds (thousands of copies merged per tile).

Trees and bushes are in foliage.py: wood as one mesh, leaves (`pine0_hi_leaf`) as another, cut out of a picture.

Each object sits at the origin, base on the ground (Blender Z up; the glTF export turns it into three.js Y up).
Trees, bushes, grass and sticks carry their final colours; rocks are painted in light neutral greys so the game
can tint them (cave walls, flint, ore), and so are the shards.
"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402  (helpers only: its build loop runs only as __main__)
import foliage as F  # noqa: E402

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


def paint_stone(ob, seed=0.0):
    """Light neutral greys (the game tints them): streaks, lichen-ish speckle, paler on top."""
    def f(co, n):
        streak = noise.noise(Vector((co.x * 2.2, co.y * 2.2, co.z * 7 + seed)))
        speck = noise.noise(co * 11 + Vector((seed, seed, 0)))
        top = max(0, n.z)
        g = 0.78 + 0.1 * streak + 0.06 * top - 0.08 * max(0, speck - 0.3)
        return (g, g * 0.985, g * 0.96)
    B.paint(ob, f)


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


# ------------------------------------------------------------------ grass, sticks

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


def grassbed(name, seed):
    """Where somebody sleeps before anyone can work a hide: dry grass heaped up and pressed flat in the middle, about 1.8 m long (along Y)."""
    rnd = random.Random(seed)
    verts, faces, cols = [], [], []
    dark, pale = lin(0x8a7440), lin(0xd2bb78)
    for k in range(620):
        a, r = rnd.random() * math.tau, math.sqrt(rnd.random())
        x, y = math.cos(a) * r * 0.55, math.sin(a) * r * 0.92
        rim = 0.05 + 0.13 * r ** 3                                                  # heaped at the edge, flat where they lie
        z = rnd.random() * rim + 0.01
        d = rnd.gauss(math.pi / 2, 0.5) if r < 0.7 else a + math.pi / 2 + rnd.gauss(0, 0.45)
        L, w = rnd.uniform(0.28, 0.6), rnd.uniform(0.008, 0.016)
        t, s = Vector((math.cos(d), math.sin(d), rnd.uniform(-0.1, 0.16))) * L / 2, Vector((-math.sin(d), math.cos(d), rnd.uniform(-0.6, 0.6))) * w
        c = Vector((x, y, z))
        o = len(verts)
        col = tuple(dark.lerp(pale, min(1, 0.15 + z * 5 + rnd.random() * 0.4)))
        verts += [c - t - s, c - t + s, c + s + Vector((0, 0, 0.012)), c - s + Vector((0, 0, 0.012)), c + t]
        cols += [col] * 5
        faces += [(o, o + 1, o + 2, o + 3), (o + 3, o + 2, o + 4)]
    # A mat underneath, so no ground shows through.
    o = len(verts)
    verts.append(Vector((0, 0, 0.03))); cols.append(tuple(dark))
    for i in range(20):
        a = i / 20 * math.tau
        verts.append(Vector((math.cos(a) * 0.52, math.sin(a) * 0.88, 0.0))); cols.append(tuple(dark * 0.8))
    faces += [(o, o + 1 + i, o + 1 + (i + 1) % 20) for i in range(20)]
    ob = B.mesh_from(verts, faces, name)
    B.paint(ob, lambda co, n, _c=iter(cols): next(_c))
    ob.name = ob.data.name = name
    B.set_mat(ob, B.material("prop", (1, 1, 1)))
    built.append(ob)


def binding(at, r, n, colour, pitch=0.016):
    """Turns of sinew round a handle that lies along Y."""
    out = []
    for i in range(n):
        bpy.ops.mesh.primitive_torus_add(major_segments=12, minor_segments=5, major_radius=r, minor_radius=0.007, location=(0, at - i * pitch, 0), rotation=(math.pi / 2, 0.12 * (-1) ** i, 0))
        o = bpy.context.object
        c = lin(colour) * (0.85 + 0.3 * ((i * 7) % 3) / 2)
        B.paint(o, lambda co, n, c=c: tuple(c))
        out.append(o)
    return out


def club(name, seed):
    """A knotted root club, grip at the origin, head along -Y (the game's +z): what you pick up when there is no metal."""
    rnd = random.Random(seed)
    parts = [tapered(name + "_a", (0, 0.14, 0), (0, -0.46, 0.012), 0.017, 0.026, 12, 9, 0.02, seed),
             tapered(name + "_b", (0, -0.42, 0.012), (0.005, -0.6, 0.0), 0.027, 0.05, 12, 4, 0.0, seed)]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.072, location=(0.005, -0.645, 0))
    head = bpy.context.object
    head.scale = (1, 1.25, 0.92)
    bpy.ops.object.transform_apply(scale=True)
    parts.append(head)
    for i in range(7):                                                               # where the roots were cut off
        a, y = i * 2.4, -0.6 - rnd.random() * 0.1
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.02 + rnd.random() * 0.012, location=(0.005 + math.cos(a) * 0.066, y, math.sin(a) * 0.06))
        parts.append(bpy.context.object)
    for o in parts:
        B.displace(o, 0.007, 16.0, seed=seed)
        paint_bark(o, 0x4a3320, 0x86623c, seed)
    ob = join(parts + binding(0.05, 0.023, 9, 0xa08a62), name)
    finish(ob, name, 1500, ao=(12, 0.08, 0.5))


def copperaxe(name, seed):
    """A cast copper blade hafted through an ash handle and lashed, as the man in the Alps carried: grip at the origin, haft along -Y, edge down."""
    haft = tapered(name + "_h", (0, 0.16, 0), (0, -0.6, 0.0), 0.016, 0.021, 12, 7, 0.01, seed)
    knob = tapered(name + "_k", (0, -0.5, 0), (0, -0.64, 0.012), 0.024, 0.032, 12, 3, 0.0, seed)
    for o in (haft, knob):
        B.displace(o, 0.003, 18.0, seed=seed)
        paint_bark(o, 0x6a4c2c, 0xa07a4a, seed)
    bm = bmesh.new()                                                                 # flat axe: narrow butt, flared edge
    rows = [(0.055, 0.018, 0.006), (0.0, 0.021, 0.009), (-0.07, 0.026, 0.009), (-0.125, 0.036, 0.006), (-0.15, 0.048, 0.001)]
    rings = []
    for z, w, d in rows:
        pts = [(-d, -w), (-d, w), (d, w), (d, -w)]
        rings.append([bm.verts.new((x, -0.575 + y, z)) for x, y in pts])
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(4):
            bm.faces.new((r0[i], r0[(i + 1) % 4], r1[(i + 1) % 4], r1[i]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    blade = bm_object(bm, name + "_b")
    a, b = lin(0x8a4a24), lin(0xe09a5c)
    B.paint(blade, lambda co, n: tuple(a.lerp(b, min(1, max(0, (-co.z - 0.02) / 0.13)) * 0.8 + 0.2 * noise.noise(co * 40))))
    ob = join([haft, knob, blade] + binding(-0.53, 0.031, 7, 0x8a7650), name)
    finish(ob, name, 1500, ao=(12, 0.06, 0.45))


def tpillar(name, seed):
    """A T-shaped limestone pillar about 3.4 m tall, as at Gobekli Tepe: a slab of a body, a wider slab of a head, arms and
    a belt in low relief down its sides, and an animal climbing the front."""
    rnd = random.Random(seed)

    def box(sx, sy, sz, at, cuts=6):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz)) + Vector(at)
        if cuts:
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
        return bm_object(bm, name + "_part")
    parts = [box(0.5, 1.15, 2.7, (0, 0, 1.35)), box(0.62, 1.95, 0.75, (0, 0.06, 3.0))]
    for s in (-1, 1):                                                                # arms bent at the elbow, hands meeting over the belt
        parts.append(box(0.06, 0.16, 0.95, (s * 0.265, -0.12, 1.75), 2))
        parts.append(box(0.06, 0.62, 0.14, (s * 0.265, 0.2, 1.28), 2))
        parts.append(box(0.05, 1.17, 0.1, (s * 0.262, 0, 0.98), 2))
    # A fox on one, a long-necked bird on the other: body, legs, tail.
    if seed % 2 == 0:
        fig = [((0.28, 0.02, 2.2), (0.05, 0.42, 0.17)), ((0.28, 0.28, 2.33), (0.05, 0.18, 0.14)), ((0.28, -0.32, 2.12), (0.05, 0.34, 0.08))] + [((0.28, y, 2.05), (0.05, 0.05, 0.2)) for y in (-0.14, -0.04, 0.1, 0.18)]
    else:
        fig = [((0.28, 0.0, 2.12), (0.05, 0.36, 0.22)), ((0.28, 0.2, 2.38), (0.05, 0.07, 0.36)), ((0.28, 0.29, 2.55), (0.05, 0.2, 0.07))] + [((0.28, y, 1.95), (0.05, 0.04, 0.24)) for y in (-0.05, 0.07)]
    parts += [box(*size, at, 1) for at, size in fig]
    ob = join(parts, name)
    B.displace(ob, 0.028, 3.0, seed=seed)
    a, b = lin(0xb9a888), lin(0xd8ccb0)
    B.paint(ob, lambda co, n: tuple(a.lerp(b, 0.5 + 0.5 * noise.noise(Vector((co.x * 3, co.y * 3, co.z * 5 + seed)))) * (0.8 + 0.2 * min(1, co.z / 1.2))))
    finish(ob, name, 2600, ao=(14, 0.5, 0.6))


# ------------------------------------------------------------------ build all

def main():
    B.reset()
    if B.PREVIEW:
        os.makedirs(B.PREVIEW, exist_ok=True)
    leaves, wood = F.material(F.picture(B.PREVIEW)), B.material("prop", (1, 1, 1))

    def keep(mesh, name):
        built.append(mesh.build(name, leaves if name.endswith("_leaf") else wood))
        print("PROP", name, len(mesh.f), "faces")
    for i in range(3):
        for detail, suf in ((True, "hi"), (False, "lo")):
            F.pine(f"pine{i}_{suf}", 100 + i, detail, lin, keep)
            F.broadleaf(f"broad{i}_{suf}", 200 + i, detail, lin, keep)
            F.bush(f"bush{i}_{suf}", 400 + i, detail, lin, keep)
            F.palm(f"palm{i}_{suf}", 800 + i, detail, lin, keep)
            F.cypress(f"cypress{i}_{suf}", 820 + i, detail, lin, keep)
            F.olive(f"olive{i}_{suf}", 840 + i, detail, lin, keep)
    for i in range(4):
        for detail, suf in ((True, "hi"), (False, "lo")):
            rock(f"rock{i}_{suf}", 300 + i, detail)
    for i in range(2):
        grass(f"grass{i}_hi", 500 + i, True)
        grass(f"grass{i}_lo", 500 + i, False)
    grass("reed_lo", 520, False, blades=9, h0=0.8, h1=1.2, base=0x4a6a2a, tip=0x9aae58)
    sticks("sticks0_hi", 600)
    sticks("sticks1_hi", 601)
    hide("hide0", 620)
    hide("hide1", 621)
    grassbed("grassbed0", 630)
    grassbed("grassbed1", 631)
    club("club", 650)
    copperaxe("axe_copper", 651)
    tpillar("tpillar0", 640)
    tpillar("tpillar1", 641)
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
