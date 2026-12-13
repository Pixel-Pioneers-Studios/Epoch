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

def pine(name, seed, detail):
    rnd = random.Random(seed)
    H = 4.6 + rnd.random() * 1.2
    parts = []
    trunk = tapered(name + "_trunk", (0, 0, -0.1), (0, 0, H * (0.92 if detail else 0.6)), 0.24, 0.05 if detail else 0.12, segs=7 if detail else 5,
                    rings=4 if detail else 1, wobble=0.015, seed=seed)
    paint_bark(trunk, 0x4e3624, 0x6e4e34, seed)
    parts.append(trunk)
    # Tiers of drooping, ragged boughs, smaller toward the top.
    tiers = 5 if detail else 4
    z = 1.3
    for i in range(tiers):
        f = i / (tiers - 1)
        r = 1.75 * (1 - f * 0.72) * (0.9 + rnd.random() * 0.2)
        h = 1.35 - f * 0.35
        segs = 18 if detail else 8
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segs, radius1=r, radius2=0.0, depth=h)
        if detail:
            side = [e for e in bm.edges if len(e.link_faces) == 2 and (e.verts[0].co.z != e.verts[1].co.z)]
            bmesh.ops.subdivide_edges(bm, edges=side, cuts=2, use_grid_fill=True)
        for v in bm.verts:
            d = Vector((v.co.x, v.co.y)).length
            if d < 1e-4:
                continue
            ang = math.atan2(v.co.y, v.co.x)
            # Ragged rim: boughs stick out between gaps; the rim droops.
            rim = d / r
            jag = 1 + 0.22 * math.sin(ang * (7 + i)) * rim + 0.12 * noise.noise(Vector((ang * 2, seed, i)))
            v.co.x *= jag
            v.co.y *= jag
            v.co.z -= 0.28 * rim * rim
        ob = bm_object(bm, f"{name}_t{i}")
        ob.data.transform(__import__("mathutils").Matrix.Translation((0, 0, z + h / 2)))
        paint_leaves(ob, 0x16301c, 0x4a7a3a, z - 0.4, z + h, seed + i)
        parts.append(ob)
        z += h * (0.62 - f * 0.08)
    ob = join(parts, name)
    finish(ob, name, 1400 if detail else 160, ao=(16, 0.9, 0.65))


def broadleaf(name, seed, detail):
    rnd = random.Random(seed)
    H = 2.0 + rnd.random() * 0.7
    parts = []
    trunk = tapered(name + "_trunk", (0, 0, -0.1), (0, 0, H + 0.5), 0.27, 0.13, segs=8 if detail else 5,
                    rings=4 if detail else 1, wobble=0.03, seed=seed)
    paint_bark(trunk, 0x5a4230, 0x7e6248, seed)
    parts.append(trunk)
    # Two or three limbs out into the crown.
    tips = []
    for k in range(3 if detail else 2):
        a = rnd.random() * 6.28
        start = Vector((0, 0, H * (0.6 + 0.25 * rnd.random())))
        end = start + Vector((math.cos(a) * 0.9, math.sin(a) * 0.9, 0.9 + rnd.random() * 0.4))
        tips.append(end)
        limb = tapered(f"{name}_l{k}", start, end, 0.11, 0.05, segs=6 if detail else 4, rings=2 if detail else 1, wobble=0.05, seed=seed + k)
        paint_bark(limb, 0x5a4230, 0x7e6248, seed + k)
        parts.append(limb)
    # The crown: overlapping leafy masses sculpted as metaballs, then roughened into clumps.
    S = B.Sculpt()
    centre = Vector((0, 0, H + 1.3))
    S.ell(centre, (1.35, 1.35, 1.0))
    for tip in tips:
        S.ell(tip + Vector((0, 0, 0.35)), (0.95 + rnd.random() * 0.3,) * 2 + (0.75,))
    for k in range(4):
        a = rnd.random() * 6.28
        S.ell(centre + Vector((math.cos(a) * 0.9, math.sin(a) * 0.9, (rnd.random() - 0.3) * 0.8)), (0.8, 0.8, 0.65))
    crown = S.build(f"mb_{name}_crown", res=0.09 if detail else 0.2)
    B.displace(crown, 0.22, 1.7, seed=seed)
    B.displace(crown, 0.08, 5.0, seed=seed + 3)
    paint_leaves(crown, 0x1c3a1e, 0x6a9a48, H + 0.2, H + 2.6, seed)
    parts.append(crown)
    ob = join(parts, name)
    finish(ob, name, 1600 if detail else 210, ao=(16, 1.0, 0.7))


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
    S = B.Sculpt()
    for k in range(5):
        a = rnd.random() * 6.28
        d = 0.15 + rnd.random() * 0.3
        S.ell((math.cos(a) * d, math.sin(a) * d, 0.3 + rnd.random() * 0.15), (0.38 + rnd.random() * 0.12,) * 2 + (0.3,))
    ob = S.build(f"mb_{name}", res=0.04 if detail else 0.09)
    B.displace(ob, 0.1, 4.0, seed=seed)
    B.displace(ob, 0.035, 11.0, seed=seed + 5)
    B.cut(ob, (0, 0, 0.02), (0, 0, -1))
    paint_leaves(ob, 0x1e3a1c, 0x6e9e4a, 0.0, 0.75, seed)
    finish(ob, name, 600 if detail else 40, ao=(14, 0.4, 0.6))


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
