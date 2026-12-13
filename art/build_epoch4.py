"""Builds Epoch IV's props (The Sea Raiders, c. 1177 BCE) in Blender and exports them to one GLB.

    blender -b --factory-startup -P art/build_epoch4.py -- public/models [preview_dir]

Same toolkit and conventions as art/build_structures.py (three.js space, Y up, fronts toward +Z).

The raiders follow the Medinet Habu reliefs: a crown of stiff feathers on a patterned band, a round shield with a
centre grip, a long bronze sword, and a ship with a bird's head on both stem and stern and a furled sail.

World props: bloomery, brazier, rubble0-1, wall_end, ship, bog0-1, archive_burnt (same footprint as structures.glb's
archive), well_pit, well. For the timelapse to 430 BCE: council, pier, trader, stele, barracks, trophy, rival (a whole
city, seen from across the bay).
Worn and held (modelled around the mount the game hangs them from): shield_raider, shield_city (face +z, centred on the
grip), helm_raider, helm_city (centred in the skull), sword_bronze, sword_iron (grip at the origin, blade +z),
spear_iron (shaft +y), bloom (an iron lump).
"""
import bpy, math, os, random, sys
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402
import build_structures as S  # noqa: E402
from build_structures import (at, box, cyl, sph, lathe, carve, lumps, lin, solid, mud, wood, done, stone, v3, uid, C, built)  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
B.PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] else None

BRONZE, IRON = 0xb9853e, 0x6a6e74
S.BUDGET.update(archive_burnt=5000, council=3600, barracks=3600, well=3000, well_pit=1400, rival=9000, stele=2600, pier=2600, trophy=1800, trader=2200, wall_end=5500, helm_raider=1500, shield_raider=600, shield_city=600)


def repaint(ob, fn):
    """Adjust painted colours: fn(three.js position, colour) -> colour."""
    col = ob.data.color_attributes["Col"]
    for v in ob.data.vertices:
        c = col.data[v.index].color
        r = fn(v3(v.co), Vector((c[0], c[1], c[2])))
        col.data[v.index].color = (r[0], r[1], r[2], 1)
    return ob


def rod(a, b, r, segs=6, r2=None):
    """A cylinder from point a to point b (three.js space)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    ob = cyl(r2 if r2 is not None else r, r, d.length, segs)
    m = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    return S.tf(ob, S.T(*((a + b) / 2)) @ m)


def loft(rings, name, closed=True):
    """Skin a list of equal-length point rings (three.js space)."""
    n = len(rings[0])
    verts = [C @ Vector(p) for r in rings for p in r]
    faces = []
    for i in range(len(rings) - 1):
        for k in range(n if closed else n - 1):
            j = (k + 1) % n
            faces.append((i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k))
    return B.mesh_from(verts, faces, name)


def recalc(ob):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    return ob


# ------------------------------------------------------------------ the bloomery

def bloomery(seed):
    """A clay shaft furnace for iron: chest-high and narrow, banded with withies, a tapping arch (+z), a clay
    blow-pipe and a pair of skin bellows on its left. The game puts a glow in the arch (y 0.28, z 0.52)."""
    shaft = lathe([(0.0, 0), (0.62, 0), (0.6, 0.25), (0.52, 0.7), (0.42, 1.15), (0.34, 1.5), (0.36, 1.58), (0.27, 1.58), (0.25, 1.2), (0.0, 1.1)], 20)
    S.subdiv(shaft, 1)
    lumps(shaft, 0.035, 3.2, seed)
    mouth = (0, 0.26, 0.5, 0.42, 0.46, 0.44)
    carve(shaft, *mouth)
    mud(shaft, 0xa2623e, seed, course=0.13, holes=[mouth])

    def soot(p, c):
        k = 1.0
        if p.y > 1.2:
            k *= 1 - 0.6 * min(1, (p.y - 1.2) / 0.35)
        if p.z > 0.25 and 0.4 < p.y < 1.0:
            k *= 0.5 + 0.5 * min(1, abs(p.x) / 0.32)
        return c * k
    repaint(shaft, soot)
    parts = [shaft]
    for y, r in ((0.5, 0.575), (1.0, 0.465)):  # withy bands
        band = lathe([(r - 0.02, y - 0.03), (r + 0.025, y - 0.025), (r + 0.025, y + 0.025), (r - 0.02, y + 0.03)], 20)
        wood(band, 0x4a3420, 0x6e5030, along="x", seed=y)
        parts.append(band)
    pipe = rod((-1.0, 0.3, 0.1), (-0.42, 0.22, 0.05), 0.075, 8, 0.05)
    solid(pipe, 0x8c5034)
    parts.append(pipe)
    for i, z in enumerate((-0.18, 0.36)):  # bellows: a wooden bowl under a puffed skin
        bowl = cyl(0.25, 0.2, 0.16, 12)
        at(bowl, -1.25, 0.09, z)
        wood(bowl, seed=i)
        skin = sph(0.25, 14, 8)
        lumps(skin, 0.03, 5, seed + i)
        at(skin, -1.25, 0.19, z, s=(1, 0.75 if i else 0.4, 1))
        solid(skin, 0x8a6a48, 0.14, 6, i)
        stick = rod((-1.25, 0.28, z), (-1.25, 0.95 if i else 0.8, z + 0.04), 0.018, 5)
        wood(stick)
        parts += [bowl, skin, stick]
    for i in range(7):  # slag and charcoal raked out in front
        a = -0.9 + i * 0.3
        parts.append(stone(0.09 + (i % 3) * 0.03, seed + 20 + i, 0x2a2624 if i % 2 else 0x4a3a34))
        at(parts[-1], math.sin(a) * 0.85, 0.04, math.cos(a) * 0.85)
    done("bloomery", parts, ao=(12, 0.5, 0.55), hard=50)


def brazier():
    """A watch-fire: a bronze bowl on three legs, heaped with coals. The game adds the flames (y 1.15)."""
    bowl = lathe([(0, 0.82), (0.2, 0.84), (0.34, 0.96), (0.38, 1.1), (0.35, 1.1), (0.3, 1.0), (0, 0.98)], 16)
    solid(bowl, 0x6e5230, 0.16, 7)
    parts = [bowl]
    for i in range(3):
        a = i * math.tau / 3
        leg = rod((math.cos(a) * 0.42, 0, math.sin(a) * 0.42), (math.cos(a) * 0.24, 0.92, math.sin(a) * 0.24), 0.03, 6, 0.022)
        solid(leg, 0x5a4328, 0.1, 8)
        parts.append(leg)
    for i in range(9):
        a = i * 2.4
        c = stone(0.09, 60 + i, 0x1c1816 if i % 3 else 0x7a2c12, sq=0.8)
        at(c, math.cos(a) * 0.2 * (i % 4) / 3, 1.04, math.sin(a) * 0.2 * (i % 4) / 3)
        parts.append(c)
    done("brazier", parts, ao=(10, 0.3, 0.5), hard=45)


# ------------------------------------------------------------------ the broken wall

def brick(x, y, z, seed, rnd, s=1.0):
    b = box(0.42 * s, 0.2 * s, 0.3 * s, bevel=0.025)
    lumps(b, 0.015, 6, seed)
    at(b, x, y, z, rnd.uniform(-0.5, 0.5), rnd.uniform(0, 3), rnd.uniform(-0.4, 0.4))
    mud(b, rnd.choice((0xb08a62, 0xa47e58, 0x9c7650)), seed, course=0.2)
    return b


def rubble(name, seed, n, w):
    """A spill of fallen mud brick: a low lumpy mound of crumbled mud with whole bricks on and around it."""
    rnd = random.Random(seed)
    mound = sph(1, 20, 10)
    lumps(mound, 0.16, 2.2, seed)
    for v in mound.data.vertices:
        v.co.z = max(v.co.z, -0.05)
    at(mound, s=(w, 0.55, 1.0))
    mud(mound, 0x9c7a56, seed, course=5)
    parts = [mound]
    for i in range(n):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0.1, 1.15)
        x, z = math.cos(a) * r * w, math.sin(a) * r
        h = 0.5 * math.sqrt(max(0, 1 - r * r))
        parts.append(brick(x, h + 0.06, z, seed + i, rnd))
    done(name, parts, ao=(12, 0.5, 0.55), hard=45)


def wall_end(seed):
    """The torn end of the city wall: full height at x = -1.5, stepping down to nothing at x = +1.7 (brick by brick)."""
    rnd = random.Random(seed)
    parts = []
    course, bw = 0.26, 0.46
    rows = 12
    core = box(1.7, 1.5, 1.0, bevel=0.1, sub=2)
    lumps(core, 0.08, 2.5, seed)
    at(core, -0.75, 0.7, 0)
    mud(core, 0x8f6c4a, seed, course=0.26)
    parts.append(core)
    for r in range(rows):
        end = 1.7 - r * 0.25 + rnd.uniform(-0.18, 0.18)
        x = -1.5 + (0.23 if r % 2 else 0)
        while x < end:
            for z in (-0.4, 0.4) if x < end - bw else (-0.4, 0.0, 0.4):
                b = box(bw - 0.02, course - 0.015, 0.42, bevel=0.02)
                jig = 0.02 if x < end - bw else 0.07
                at(b, x, course * (r + 0.5) - 0.3, z + rnd.uniform(-jig, jig), 0, rnd.uniform(-jig, jig) * 2, rnd.uniform(-jig, jig))
                mud(b, rnd.choice((0xb08a62, 0xa98260, 0xa47e58)), seed + r, course=0.26)
                parts.append(b)
            x += bw
    done("wall_end", parts, ao=(10, 0.5, 0.55), hard=45)


# ------------------------------------------------------------------ the ship

def ship(seed):
    """A raiders' galley, bow +z, 11 m: a round black-tarred hull, stem and stern posts rising to birds' heads,
    benches, shields along the rail, a mast with the sail brailed up to the yard, and oars shipped outboard."""
    L = 5.2
    rings = []
    N = 22
    for i in range(N + 1):
        t = -1 + 2 * i / N
        z = t * L
        wdt = 1.35 * (1 - abs(t) ** 2.6) ** 0.75 + 0.05
        keel = -0.55 + 0.75 * abs(t) ** 3.2
        rail = 0.55 + 0.5 * abs(t) ** 2.4
        ring = []
        for k in range(9):  # outside, rail to rail under the keel
            a = math.pi * k / 8
            ring.append((math.cos(a) * wdt, rail - (rail - keel) * math.sin(a) ** 0.7, z))
        for k in range(8, -1, -1):  # inside
            a = math.pi * k / 8
            iw, ik = max(0.02, wdt - 0.09), keel + 0.12
            ring.append((math.cos(a) * iw, rail - (rail - ik) * math.sin(a) ** 0.7, z))
        rings.append(ring)
    hull = recalc(loft(rings, uid("hull")))
    S.subdiv(hull, 1)

    def planks(co, n):
        p = v3(co)
        g = noise.noise(Vector((p.y * 14, p.z * 0.7, seed)))
        c = lin(0x2a211b).lerp(lin(0x46362a), 0.5 + 0.5 * g)
        if (p.y / 0.17) % 1 < 0.12:
            c = c * 0.55
        if p.y > 0.42 + 0.5 * (abs(p.z) / L) ** 2.4:
            c = lin(0x8c3a26)  # the painted rail
        return tuple(c)
    B.paint(hull, planks)
    parts = [hull]
    for s in (1, -1):  # bird-headed posts
        pts = [(0, 0.1, 4.75), (0, 0.9, 5.2), (0, 1.75, 5.35), (0, 2.5, 5.2), (0, 2.85, 5.25)]
        rr = [0.15, 0.14, 0.12, 0.1, 0.12]
        prs = []
        for (x, y, z), r in zip(pts, rr):
            prs.append([(math.cos(a) * r * 0.8, y + math.sin(a) * r * 0.35, s * (z + math.sin(a) * r)) for a in [k * math.tau / 8 for k in range(8)]])
        post = recalc(loft(prs, uid("post")))
        S.subdiv(post, 1, simple=False)
        wood(post, 0x30241c, 0x4c3a2c, seed=s)
        head = sph(0.2, 12, 8)
        at(head, 0, 2.9, s * 5.3, s=(0.75, 0.95, 1.25))
        solid(head, 0x3a2c22)
        beak = cyl(0.02, 0.12, 0.62, 8)
        at(beak, 0, 2.86, s * 5.72, rx=s * (math.pi / 2 + 0.16), s=(0.7, 1, 1))
        solid(beak, 0xb08a3a)
        parts += [post, head, beak]
        for x in (-1, 1):
            eye = sph(0.045, 8, 6)
            at(eye, x * 0.13, 2.97, s * 5.42)
            solid(eye, 0xe8dcc0)
            parts.append(eye)
    for i in range(6):
        z = -3 + i * 1.2
        wd = 1.35 * (1 - abs(z / L) ** 2.6) ** 0.75
        bench = box(2 * wd - 0.12, 0.07, 0.28, bevel=0.015)
        at(bench, 0, 0.22, z)
        wood(bench, 0x5a432c, 0x7a5c3c, along="x", seed=i)
        parts.append(bench)
        for x in (-1, 1):
            sh = lathe([(0, 0.09), (0.13, 0.07), (0.3, 0.02), (0.34, 0), (0.3, -0.02), (0, 0.0)], 14)
            solid(sh, (0x9c4a2c, 0xc2a064, 0x7a5a3c)[i % 3], 0.1, 5, i)
            repaint(sh, lambda p, c: lin(BRONZE) if math.hypot(p.x, p.z) < 0.1 or math.hypot(p.x, p.z) > 0.305 else c)
            at(sh, x * (wd + 0.06), 0.5, z + 0.5, rz=-x * math.pi / 2)
            parts.append(sh)
            oar = rod((x * (wd - 0.1), 0.62, z), (x * (wd + 1.5), -0.25, z - 0.9), 0.03, 6)
            wood(oar, 0x6a5034, 0x8a6a48, seed=i)
            blade = box(0.06, 0.2, 0.62, bevel=0.02)
            at(blade, x * (wd + 1.62), -0.31, z - 0.97, rx=-0.2, ry=-x * 1.03)
            wood(blade, along="z", seed=i)
            parts += [oar, blade]
    mast = rod((0, -0.35, 0.3), (0, 5.0, 0.3), 0.1, 10, 0.07)
    wood(mast, 0x5a432c, 0x7a5c3c)
    yard = rod((-2.5, 4.45, 0.42), (2.5, 4.45, 0.42), 0.055, 8)
    wood(yard, along="x")
    nest = lathe([(0.12, 5.0), (0.3, 5.05), (0.33, 5.38), (0.28, 5.38), (0.24, 5.12), (0, 5.1)], 12)
    solid(nest, 0x6a5034)
    parts += [mast, yard, nest]
    sail = []
    for i in range(27):  # brailed up in scallops between the ties
        x = -2.35 + i * 4.7 / 26
        sag = 0.13 + 0.19 * abs(math.sin(i / 26 * math.pi * 6))
        sail.append([(x, 4.42 - sag + math.cos(a) * sag, 0.48 + math.sin(a) * (0.1 + sag * 0.35)) for a in [k * math.tau / 9 for k in range(9)]])
    sl = recalc(loft(sail, uid("sail")))
    solid(sl, 0xb8a27c, 0.12, 4, seed)
    repaint(sl, lambda p, c: Vector(lin(0x8c3a26)) if (p.x * 1.1) % 1 < 0.3 else c)
    parts.append(sl)
    for z in (4.9, -4.9):
        st = rod((0, 4.9, 0.3), (0, 1.5, z * 1.05), 0.015, 4)
        solid(st, 0x8a7654)
        parts.append(st)
    done("ship", parts, ao=(10, 0.8, 0.5), hard=50)


# ------------------------------------------------------------------ arms and armour

def shield(name, seed, field, paintfn):
    """Round shield, 0.84 m across, centre grip at the origin, face +z."""
    sh = lathe([(0, 0.10), (0.075, 0.095), (0.085, 0.05), (0.2, 0.045), (0.34, 0.02), (0.41, -0.015), (0.42, -0.03), (0.40, -0.04), (0.2, 0.015), (0, 0.02)], 28)
    S.subdiv(sh, 1)
    solid(sh, field, 0.1, 6, seed)
    repaint(sh, paintfn)
    at(sh, rx=math.pi / 2)
    grip = rod((-0.1, 0, -0.02), (0.1, 0, -0.02), 0.018, 6)
    wood(grip, along="x")
    done(name, [sh, grip], ao=(8, 0.15, 0.35), hard=50)


def raider_paint(p, c):
    r, a = math.hypot(p.x, p.z), math.atan2(p.z, p.x)
    if r < 0.09 or r > 0.385:
        return lin(BRONZE) * (0.95 + 0.1 * math.sin(a * 9))
    for k in range(8):  # bronze studs in a ring
        if math.hypot(p.x - math.cos(k * math.tau / 8) * 0.26, p.z - math.sin(k * math.tau / 8) * 0.26) < 0.035:
            return lin(0xd0a050)
    return c * (0.8 if 0.17 < r < 0.2 else 1)


def city_paint(p, c):
    r = math.hypot(p.x, p.z)
    if r < 0.09:
        return lin(BRONZE)
    if r > 0.385:
        return lin(0x4a3420)
    return lin(0xd8c8a4) if 0.23 < r < 0.31 else c


def helm_raider(seed):
    """Feather crown: a patterned bronze-and-leather band with a ring of stiff reeds or feathers, and cheek flaps."""
    rnd = random.Random(seed)
    cap = sph(0.152, 16, 10)
    for v in cap.data.vertices:
        if v.co.z < -0.02:
            v.co.z = -0.02
    at(cap, 0, 0.0, 0, s=(1.02, 0.9, 1.14))
    solid(cap, 0x4e3524, 0.1, 10)
    band = lathe([(0.158, -0.025), (0.17, -0.02), (0.172, 0.05), (0.16, 0.055)], 24)
    S.subdiv(band, 1)
    solid(band, 0x8c5a2c)
    repaint(band, lambda p, c: lin(BRONZE) if int((math.atan2(p.z, p.x) + 4) * 24 / math.tau) % 2 else c)
    at(band, s=(1, 1, 1.12))
    parts = [cap, band]
    n = 30
    for i in range(n):
        a = i * math.tau / n
        h = 0.2 + rnd.uniform(-0.012, 0.012)
        f = box(0.032, h, 0.009, bevel=0.004)
        at(f, 0, h / 2, 0)
        solid(f, 0xd9c9a0 if i % 2 else 0xc0a878, 0.06, 8, i)
        repaint(f, lambda p, c, h=h: Vector(lin(0x7c2e20)) if p.y > h * 0.82 else c)
        # Stand them in the band, splaying outward a little.
        at(f, rx=0.2)
        at(f, 0, 0.03, 0.166)
        at(f, ry=a)
        at(f, s=(1, 1, 1.12))
        parts.append(f)
    for x in (-1, 1):
        ch = box(0.012, 0.13, 0.09, bevel=0.006)
        at(ch, x * 0.15, -0.085, 0.03, rz=x * 0.1)
        solid(ch, 0x5a3c26)
        parts.append(ch)
    done("helm_raider", parts, ao=(8, 0.08, 0.4), hard=45)


def helm_city():
    """The town's soldiers: a plain pointed cap of beaten bronze over a leather lining."""
    h = lathe([(0.158, -0.04), (0.168, -0.035), (0.166, 0.03), (0.145, 0.1), (0.1, 0.165), (0.04, 0.21), (0.012, 0.25), (0, 0.255)], 20)
    solid(h, BRONZE, 0.14, 12)
    repaint(h, lambda p, c: lin(0x5a3c26) if p.y < -0.012 else c)
    at(h, 0, -0.005, 0, s=(1.2, 1.12, 1.32))  # roomy: it goes on over the hair
    done("helm_city", [h], ao=(8, 0.08, 0.3), hard=60)


def sword(name, metal_, length):
    """Grip at the origin, blade along +z, edges up and down."""
    w = 0.03
    rings = []
    for t, k in ((0, 1.1), (0.08, 0.9), (0.5, 1.0), (0.82, 0.85), (0.96, 0.4), (1, 0.04)):
        z = 0.085 + t * length
        rings.append([(0, w * k, z), (0.008, 0, z), (0, -w * k, z), (-0.008, 0, z)])
    blade = recalc(loft(rings, uid("blade")))
    solid(blade, metal_, 0.1, 14)
    guard = box(0.03, 0.11, 0.03, bevel=0.008)
    at(guard, 0, 0, 0.075)
    solid(guard, BRONZE)
    grip = rod((0, 0, -0.06), (0, 0, 0.07), 0.016, 8)
    solid(grip, 0x4a2f1c)
    pom = sph(0.028, 8, 6)
    at(pom, 0, 0, -0.07)
    solid(pom, BRONZE)
    done(name, [blade, guard, grip, pom], ao=(6, 0.05, 0.3), hard=30)


def spear_iron():
    shaft = cyl(0.017, 0.02, 2.0, 7)
    at(shaft, 0, 0.35, 0)
    wood(shaft, 0x6e5030, 0x8a6a44)
    rings = []
    for y, w, d in ((1.28, 0.024, 0.024), (1.4, 0.02, 0.018), (1.46, 0.045, 0.01), (1.56, 0.04, 0.008), (1.74, 0.003, 0.002)):
        rings.append([(w, y, 0), (0, y, d), (-w, y, 0), (0, y, -d)])
    head = recalc(loft(rings, uid("sh")))
    solid(head, IRON, 0.1, 14)
    done("spear_iron", [shaft, head], ao=(6, 0.05, 0.3), hard=35)


def bog(name, seed):
    """Bog ore: a crusted, rust-orange cake of iron lying half in black mud."""
    rnd = random.Random(seed)
    mudp = sph(0.8, 16, 8)
    lumps(mudp, 0.1, 2, seed)
    for v in mudp.data.vertices:
        v.co.z = max(v.co.z, -0.1)
    at(mudp, s=(1, 0.1, 0.85))
    solid(mudp, 0x3a3128, 0.15, 4, seed)
    parts = [mudp]
    for i in range(6):
        a, r = i * 1.05 + rnd.random() * 0.5, 0.2 + 0.33 * rnd.random()
        s = stone(0.17 + rnd.random() * 0.09, seed + i, (0x9c4a1e, 0xb4602a, 0x7a3616)[i % 3], sq=0.55)
        at(s, math.cos(a) * r, 0.1, math.sin(a) * r, ry=a)
        parts.append(s)
    done(name, parts, ao=(10, 0.3, 0.5), hard=50)


def bloom():
    s = stone(0.11, 5, 0x4a4644, sq=0.75)
    repaint(s, lambda p, c: lin(0x8a5434) if noise.noise(p * 22) > 0.18 else c)
    at(s, 0, 0, 0.12)
    done("bloom", [s], ao=(6, 0.06, 0.3), hard=50)


# ------------------------------------------------------------------ after the raid

def archive_burnt(seed):
    """The house of tablets after the fire: cracked walls standing at odd heights, the roof down inside, stumps of
    posts, and the tablets in heaps where the shelves stood, baked hard and red."""
    rnd = random.Random(seed)
    parts = []
    soot = lin(0x1a1512)

    def scorch(ob, k=1.0):
        return repaint(ob, lambda p, c: Vector(c).lerp(soot, min(0.93, k * (0.34 + 0.4 * p.y + 0.35 * noise.noise(p * 1.3 + Vector((seed, 0, 0)))))))
    for x, z, w, d, h0, h1 in ((-4.3, 0, 0.4, 5, 2.7, 1.5), (4.3, 0, 0.4, 5, 1.2, 2.6), (0, -2.3, 8.6, 0.4, 2.8, 1.4), (-2.6, 2.3, 3.4, 0.4, 2.2, 1.2), (2.7, 2.3, 3.4, 0.4, 1.0, 1.9)):
        wl = box(w, 3, d, bevel=0.05)
        S.subdiv(wl, 4)
        lumps(wl, 0.05, 1.6, seed + x)
        at(wl, 0, 1.5, 0)
        long = max(w, d)
        for v in wl.data.vertices:  # broken off along a ragged line
            p = v3(v.co)
            t = ((p.x if w > d else p.z) / long) + 0.5
            top = h0 + (h1 - h0) * t + 0.45 * noise.noise(Vector((t * 7, seed, x)))
            if p.y > top:
                v.co.z = top
        at(wl, x, 0, z)
        mud(wl, 0xc0a07a, seed)
        parts.append(scorch(wl))
    floor = box(8.6, 0.12, 4.6, bevel=0.03)
    at(floor, 0, 0.02, 0)
    solid(floor, 0x2c2622, 0.3, 2, seed)
    parts.append(floor)
    for i in range(6):  # the colonnade, burnt to stumps
        h = rnd.uniform(0.5, 1.7)
        post = cyl(0.05, 0.14, h, 7)
        at(post, -4.6 + i * 1.84, h / 2, 4.2, rx=rnd.uniform(-0.08, 0.08), rz=rnd.uniform(-0.1, 0.1))
        solid(post, 0x1e1916, 0.2, 8, i)
        parts.append(post)
    for i in range(9):  # roof beams where they fell
        x = rnd.uniform(-3.4, 3.4)
        b = rod((x, 0.15 + rnd.random() * 0.3, rnd.uniform(-2, -0.5)), (x + rnd.uniform(-1.2, 1.2), 0.2 + rnd.random() * 1.3, rnd.uniform(0.6, 2.2)), 0.09, 6, 0.06)
        solid(b, 0x1c1714, 0.25, 7, i)
        parts.append(b)
    for k, (cx, cz) in enumerate(((-2.4, 3.0), (2.4, 3.0), (-2.2, -0.6), (2.0, -1.0))):  # ash, and the tablets in it
        ash = sph(1, 14, 8)
        lumps(ash, 0.12, 2, seed + k)
        at(ash, cx, 0.02, cz, s=(1.5, 0.3, 0.75))
        solid(ash, 0x6a625a, 0.25, 4, k)
        parts.append(ash)
        for i in range(11):
            t = box(0.3, 0.09, 0.38, bevel=0.02)
            at(t, cx + rnd.uniform(-1.2, 1.2), 0.26 + rnd.random() * 0.16, cz + rnd.uniform(-0.55, 0.55), rnd.uniform(-0.7, 0.7), rnd.uniform(0, 3), rnd.uniform(-0.7, 0.7))
            solid(t, rnd.choice((0xb4552e, 0xa34a28, 0xc06a3a)), 0.12, 9, i)
            parts.append(t)
    done("archive_burnt", parts, ao=(12, 0.9, 0.55), hard=45)


def flame(name, seed):
    """A sheet of fire about 2.4 m tall, base at y 0: one leaning, twisting tongue with smaller ones licking up round it.
    Drawn unlit, so the paint is the light: white-yellow at the root, orange, then red at the ragged tips."""
    rnd = random.Random(seed)
    parts = []
    for k in range(5):
        main = k == 0
        h = 2.4 if main else rnd.uniform(0.9, 1.7)
        w = 0.5 if main else rnd.uniform(0.2, 0.34)
        a0, off = rnd.uniform(0, math.tau), 0 if main else rnd.uniform(0.25, 0.5)
        ph, lean = rnd.uniform(0, 6), rnd.uniform(-0.25, 0.25)
        ob = lathe([(0.0, 0), (0.75, 0.04), (1.0, 0.16), (0.92, 0.32), (0.66, 0.5), (0.4, 0.68), (0.2, 0.84), (0.0, 1.0)], 9)
        S.subdiv(ob, 1)
        for v in ob.data.vertices:
            p = v3(v.co)
            t = p.y
            sw = t * t * 0.55
            x = p.x * w * (1 + 0.25 * math.sin(3 * math.atan2(p.z, p.x) + t * 5 + ph)) + sw * math.sin(ph + t * 4.2) * 0.5 + lean * t
            z = p.z * w * (1 + 0.25 * math.sin(2 * math.atan2(p.z, p.x) - t * 4 + ph)) + sw * math.cos(ph * 1.7 + t * 3.6) * 0.5
            v.co = C @ Vector((x + math.cos(a0) * off, t * h, z + math.sin(a0) * off))
        solid(ob, 0xffffff)
        root, mid, tip = lin(0xffe9a0), lin(0xff9a26), lin(0xd8380c)

        def heat(p, c, h=h):
            t = min(1, max(0, p.y / h + 0.12 * noise.noise(p * 3)))
            return root.lerp(mid, min(1, t / 0.4)) if t < 0.4 else mid.lerp(tip, min(1, (t - 0.4) / 0.5))
        parts.append(repaint(ob, heat))
    done(name, parts, ao=(2, 0.1, 0), hard=180)


def well_pit(seed):
    """The well half dug: a ragged hole with the spoil thrown up round it, two poles and a basket on a rope."""
    ring = lathe([(0.75, -0.3), (0.82, 0.04), (1.0, 0.22), (1.3, 0.2), (1.75, -0.04)], 22)
    S.subdiv(ring, 1)
    lumps(ring, 0.09, 2.2, seed)
    solid(ring, 0x6e5238, 0.2, 3, seed)
    hole = cyl(0.8, 0.8, 0.02, 20)
    at(hole, 0, 0.02, 0)
    solid(hole, 0x0c0907)
    heap = sph(1, 16, 8)
    lumps(heap, 0.14, 2, seed + 1)
    at(heap, 1.7, 0, -0.9, s=(0.95, 0.6, 0.8))
    solid(heap, 0x7a5c3e, 0.2, 3, seed)
    parts = [ring, hole, heap]
    for x in (-1, 1):
        p = rod((x * 1.15, -0.1, 0.25), (0, 1.9, 0), 0.05, 6)
        wood(p, seed=x)
        parts.append(p)
    p = rod((0, -0.1, -1.2), (0, 1.9, 0), 0.05, 6)
    wood(p, seed=3)
    rope = rod((0, 1.85, 0), (0, 0.5, 0), 0.015, 5)
    solid(rope, 0xb09a6a)
    bk = lathe([(0, 0.22), (0.15, 0.24), (0.2, 0.5), (0.17, 0.5), (0, 0.32)], 12)
    solid(bk, 0x9a7a48, 0.2, 12)
    done("well_pit", parts + [p, rope, bk], ao=(12, 0.6, 0.6), hard=50)


def well(seed):
    """The finished well: a drum of fitted stone, a beam across two posts, a rope worn smooth and a leather bucket."""
    rnd = random.Random(seed)
    parts = []
    for row in range(4):
        n = 13
        for i in range(n):
            a = (i + 0.5 * (row % 2)) / n * math.tau
            b = box(0.46, 0.23, 0.3, bevel=0.04)
            lumps(b, 0.02, 5, seed + i + row * 20)
            at(b, 0, 0, 0.95)
            at(b, 0, 0.1 + row * 0.22, 0, ry=a)
            solid(b, rnd.choice((0x9a9284, 0x8a8274, 0xa89e8c)), 0.1, 4, i)
            parts.append(b)
    inner = cyl(0.82, 0.82, 0.02, 20)
    at(inner, 0, 0.35, 0)
    solid(inner, 0x122530)
    parts.append(inner)
    for x in (-1, 1):
        post = box(0.16, 2.1, 0.16, bevel=0.02)
        at(post, x * 1.2, 1.05, 0)
        wood(post, seed=x)
        parts.append(post)
    beam = rod((-1.4, 2.05, 0), (1.4, 2.05, 0), 0.08, 8)
    wood(beam, along="x")
    coil = cyl(0.12, 0.12, 0.4, 10)
    at(coil, 0.1, 2.05, 0, rz=math.pi / 2)
    solid(coil, 0xb09a6a, 0.2, 30)
    rope = rod((0.1, 1.95, 0.1), (0.1, 1.2, 0.1), 0.014, 5)
    solid(rope, 0xb09a6a)
    bk = lathe([(0, 0.9), (0.13, 0.92), (0.17, 1.2), (0.14, 1.2), (0, 1.0)], 12)
    at(bk, 0.1, 0, 0.1)
    solid(bk, 0x6a4a30, 0.15, 10)
    trough = box(1.3, 0.35, 0.5, bevel=0.05)
    carve(trough, 0, 0.15, 0, 1.1, 0.3, 0.32)
    at(trough, 0, 0.17, 1.55)
    solid(trough, 0x8f8778, 0.1, 5)
    done("well", parts + [beam, coil, rope, bk, trough], ao=(12, 0.5, 0.55), hard=45)


# ------------------------------------------------------------------ 430 BCE

LIME, TILE, RED = 0xe6dcc4, 0xa8573a, 0x9a3f2c


def gable(w, d, h, y, color=TILE, seed=0, over=0.35):
    """A low tiled roof, ridge along X."""
    v = [(-w / 2 - over, 0, d / 2 + over), (w / 2 + over, 0, d / 2 + over), (w / 2 + over, 0, -d / 2 - over), (-w / 2 - over, 0, -d / 2 - over), (-w / 2 - over, h, 0), (w / 2 + over, h, 0)]
    ob = B.mesh_from([C @ Vector((a, b + y, c)) for a, b, c in v], [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (3, 2, 1, 0)], uid("gable"))
    recalc(ob)
    S.subdiv(ob, 4)
    c0 = lin(color)

    def tiles(co, n):
        p = v3(co)
        if abs(p.x) > w / 2 + over - 0.02:
            return tuple(lin(LIME))
        return tuple(c0 * (0.9 + 0.14 * math.sin(p.x * 14) + 0.12 * noise.noise(p * 2 + Vector((seed, 0, 0)))))
    B.paint(ob, tiles)
    return ob


def council(seed):
    """A council house: three steps up to a porch of six painted columns, a tiled roof, benches either side of the door."""
    parts = []
    for i in range(3):
        st = box(11 - i * 0.7, 0.28, 8.4 - i * 0.7, bevel=0.03)
        at(st, 0, 0.14 + i * 0.28, 0)
        solid(st, 0xb8ae98, 0.07, 2, seed + i)
        parts.append(st)
    hall = box(8.6, 3.5, 4.6, bevel=0.05)
    S.subdiv(hall, 2)
    at(hall, 0, 2.55, -0.9)
    door = (0, 2.0, 1.4, 1.5, 2.4, 0.6)
    carve(hall, *door)
    solid(hall, LIME, 0.05, 2, seed)
    repaint(hall, lambda p, c: lin(0x140e0a) if abs(p.x) < 0.74 and 0.8 < p.y < 3.18 and 1.02 < p.z < 1.37 else (lin(RED) if p.y < 1.35 else c))
    parts.append(hall)
    for i in range(6):
        col = lathe([(0.27, 0.84), (0.25, 1.2), (0.2, 3.9), (0.3, 4.05), (0.3, 4.15)], 12)
        at(col, -4 + i * 1.6, 0, 3.0)
        solid(col, LIME, 0.04, 3, i)
        repaint(col, lambda p, c: lin(RED) if p.y < 1.7 else c)
        parts.append(col)
    beam = box(9.4, 0.4, 7.2, bevel=0.03)
    at(beam, 0, 4.35, 0.2)
    solid(beam, LIME, 0.04, 2)
    S.subdiv(beam, 2)
    repaint(beam, lambda p, c: lin(0x35607a) if p.y > 4.45 and abs((p.x * 1.25) % 1 - 0.5) < 0.25 else c)
    parts += [beam, at(gable(9.4, 7.2, 1.5, 4.55, seed=seed), 0, 0, 0.2)]
    for s in (-1, 1):
        bench = box(2.6, 0.4, 0.5, bevel=0.03)
        at(bench, s * 2.6, 1.02, 1.75)
        solid(bench, 0xb8ae98, 0.06, 3)
        parts.append(bench)
    done("council", parts, ao=(12, 1.0, 0.5), hard=40)


def barracks(seed):
    """A long low barrack hall with a watch-tower at one end and the guard's shields hung under the eaves."""
    hall = box(9, 2.6, 3.6, bevel=0.06)
    S.subdiv(hall, 2)
    at(hall, -0.8, 1.3, 0)
    holes = [(x, 0.9, 1.8, 0.9, 1.8, 0.5) for x in (-3.4, 1.6)]
    for h in holes:
        carve(hall, *h)
    mud(hall, 0xc8b490, seed, holes=holes)
    tower = box(2.8, 6, 2.8, bevel=0.06)
    S.subdiv(tower, 2)
    at(tower, 4.9, 3, 0)
    win = (4.9, 4.7, 1.4, 0.6, 0.8, 0.5)
    carve(tower, *win)
    mud(tower, 0xbfa880, seed + 1, holes=[win])
    parts = [hall, tower, at(gable(9, 3.6, 0.9, 2.6, seed=seed), -0.8, 0, 0)]
    for i in range(8):
        a = i * math.tau / 8
        m = box(0.6, 0.5, 0.35, bevel=0.03)
        at(m, 4.9 + (-1.2 + 0.8 * (i % 4)), 6.2, 1.25 if i < 4 else -1.25)
        mud(m, 0xbfa880, seed + i)
        parts.append(m)
    for i in range(7):
        x = -4.6 + i * 1.15
        if any(abs(x - h[0]) < 0.6 for h in holes):
            continue
        sh = lathe([(0, 0.1), (0.08, 0.09), (0.36, 0.02), (0.4, 0), (0, -0.02)], 16)
        solid(sh, (0x3f5a6a, 0x9c4a2c)[i % 2], 0.08, 5, i)
        repaint(sh, lambda p, c: lin(BRONZE) if math.hypot(p.x, p.z) > 0.35 or math.hypot(p.x, p.z) < 0.09 else c)
        at(sh, x, 1.75, 1.84, rx=math.pi / 2)
        parts.append(sh)
    done("barracks", parts, ao=(12, 0.9, 0.5), hard=40)


def trophy():
    """A war trophy: a cut tree-trunk dressed in a beaten raider's arms, on a stone base."""
    base = cyl(0.7, 0.85, 0.5, 8)
    at(base, 0, 0.25, 0)
    solid(base, 0xa89e8c, 0.1, 3)
    post = rod((0, 0.4, 0), (0, 2.6, 0), 0.1, 8, 0.08)
    wood(post)
    arm = rod((-0.75, 2.0, 0), (0.75, 2.0, 0), 0.06, 7)
    wood(arm, along="x")
    cu = box(0.6, 0.8, 0.3, bevel=0.1)
    at(cu, 0, 1.75, 0.06)
    solid(cu, 0x7c4a2c, 0.12, 7)
    helm = sph(0.19, 12, 8)
    at(helm, 0, 2.68, 0)
    solid(helm, 0x8c5a2c)
    parts = [base, post, arm, cu, helm]
    for i in range(18):
        a = i * math.tau / 18
        f = box(0.05, 0.28, 0.012, bevel=0.004)
        at(f, 0, 0.14, 0)
        solid(f, 0xd9c9a0 if i % 2 else 0x7c2e20)
        at(f, rx=0.2)
        at(f, 0, 2.72, 0.2)
        at(f, ry=a)
        parts.append(f)
    for x in (-0.7, 0.7):
        sh = lathe([(0, 0.1), (0.08, 0.09), (0.38, 0.02), (0.42, 0), (0, -0.02)], 18)
        solid(sh, 0x7c3524)
        repaint(sh, lambda p, c: lin(BRONZE) if math.hypot(p.x, p.z) > 0.37 or math.hypot(p.x, p.z) < 0.1 else c)
        at(sh, x, 1.7, 0.14, rx=math.pi / 2)
        sw = rod((x * 1.5, 0.5, 0.1), (x * 0.6, 1.3, 0.1), 0.03, 4, 0.01)
        solid(sw, 0xc08e48)
        parts += [sh, sw]
    done("trophy", parts, ao=(10, 0.4, 0.5), hard=45)


def stele(seed):
    """The letters, cut into a slab where everyone can learn them: five rows of five."""
    slab = box(1.5, 2.5, 0.32, bevel=0.06)
    S.subdiv(slab, 2)
    lumps(slab, 0.02, 3, seed)
    at(slab, 0, 1.45, 0)
    solid(slab, 0xcfc6b0, 0.07, 3, seed)
    foot = box(2.0, 0.3, 0.9, bevel=0.04)
    at(foot, 0, 0.15, 0)
    solid(foot, 0xa89e8c, 0.08, 3)
    parts = [slab, foot]
    # Strokes in a 1 x 1 cell: the old Phoenician shapes, more or less.
    signs = ["00-51 51-a0 24-84", "00-0a 05-a5 0a-a5", "0a-aa 00-0a", "00-5a 5a-a0 00-a0", "00-0a 0a-aa 05-a5 00-a0",
             "50-5a 5a-0a 5a-aa", "0a-aa 50-5a 00-a0", "00-0a a0-aa 05-a5 00-a0 0a-aa", "00-aa 0a-a0", "0a-5a 5a-50 50-a0",
             "50-5a 5a-0a 55-aa", "0a-00 00-a2", "00-0a 0a-36 36-5a 5a-86 86-a0", "00-0a 0a-a0 a0-aa", "50-5a 08-a8 05-a5 02-a2",
             "05-5a 5a-a5 a5-50 50-05", "00-0a 0a-a8", "0a-50 50-aa 25-85", "50-55 55-0a 55-aa", "00-0a 0a-a8 a8-05",
             "0a-30 30-56 56-70 70-aa", "00-aa 0a-a0 05-a5", "50-5a 05-a5", "00-a0 a0-0a 0a-aa", "05-a5 50-5a 00-aa"]
    q = lambda ch: int(ch, 16) / 10
    for k, s in enumerate(signs):
        cx, cy = -0.52 + (k % 5) * 0.26, 2.35 - (k // 5) * 0.4
        for st in s.split():
            a, b = st.split("-")
            r = rod((cx + (q(a[0]) - 0.5) * 0.16, cy + (q(a[1]) - 0.5) * 0.24, 0.165), (cx + (q(b[0]) - 0.5) * 0.16, cy + (q(b[1]) - 0.5) * 0.24, 0.165), 0.014, 4)
            solid(r, RED)
            parts.append(r)
    done("stele", parts, ao=(8, 0.3, 0.4), hard=45)


def pier(seed):
    """A timber jetty, 14 m along +z from the shore at the origin, deck at y 0, with jars and bales on it."""
    rnd = random.Random(seed)
    parts = []
    for i in range(28):
        pl = box(2.5 + rnd.uniform(-0.08, 0.08), 0.08, 0.46, bevel=0.015)
        at(pl, rnd.uniform(-0.04, 0.04), 0, 0.25 + i * 0.5)
        wood(pl, 0x6a5034, 0x8f7048, along="x", seed=i)
        parts.append(pl)
    for i in range(7):
        for x in (-1.1, 1.1):
            p = cyl(0.12, 0.14, 4.2, 7)
            at(p, x, -1.55, 0.5 + i * 2.2)
            wood(p, 0x3c2c1c, 0x5a432c, seed=i + x)
            parts.append(p)
    for i in range(7):
        jar = lathe([(0, 0), (0.1, 0.02), (0.24, 0.35), (0.22, 0.6), (0.1, 0.75), (0.13, 0.85), (0, 0.84)], 12)
        at(jar, -0.8 + (i % 2) * 0.45, 0.04, 9.5 + i * 0.4)
        solid(jar, (0xa8633e, 0xb87a4e)[i % 2], 0.1, 6, i)
        parts.append(jar)
    for i in range(3):
        bale = box(0.8, 0.55, 0.6, bevel=0.1)
        at(bale, 0.6, 0.3 + (0.5 if i == 2 else 0), 3 + (i % 2) * 0.75, ry=rnd.uniform(-0.2, 0.2))
        solid(bale, 0xc8b48a, 0.12, 5, i)
        parts.append(bale)
    done("pier", parts, ao=(8, 0.5, 0.5), hard=45)


def trader(seed):
    """A round-bellied merchant ship under sail, bow +z, 9 m."""
    L, rings = 4.4, []
    for i in range(19):
        t = -1 + i / 9
        z, wdt = t * L, 1.75 * (1 - abs(t) ** 2.8) ** 0.7 + 0.05
        keel, rail = -0.7 + 0.9 * abs(t) ** 3, 0.85 + 0.8 * abs(t) ** 2.6
        ring = [(math.cos(math.pi * k / 8) * wdt, rail - (rail - keel) * math.sin(math.pi * k / 8) ** 0.7, z) for k in range(9)]
        ring += [(math.cos(math.pi * k / 8) * max(0.02, wdt - 0.1), rail - (rail - keel - 0.5) * math.sin(math.pi * k / 8) ** 0.7, z) for k in range(8, -1, -1)]
        rings.append(ring)
    hull = recalc(loft(rings, uid("hull")))
    wood(hull, 0x6a4a2c, 0x96703f, along="z", seed=seed)
    repaint(hull, lambda p, c: c * 0.6 if (p.y / 0.2) % 1 < 0.12 else c)
    mast = rod((0, -0.3, 0.4), (0, 6.0, 0.4), 0.11, 9, 0.07)
    wood(mast)
    yard = rod((-2.6, 5.4, 0.55), (2.6, 5.4, 0.55), 0.06, 7)
    wood(yard, along="x")
    cols = []
    for i in range(13):  # a full square sail, bellied forward
        u = -1 + i / 6
        cols.append([(u * 2.45 * (1 - 0.06 * v), 5.35 - 3.6 * v, 0.6 + 0.95 * math.sin(math.pi * min(1, v * 0.85 + 0.1)) * (1 - 0.55 * u * u)) for v in [k / 8 for k in range(9)]])
    front = loft(cols, uid("sail"), closed=False)
    back = loft([[(x, y, z - 0.03) for x, y, z in reversed(c)] for c in cols], uid("sailb"), closed=False)
    for s in (front, back):
        solid(s, 0xe4d8b8, 0.06, 3, seed)
        repaint(s, lambda p, c: lin(0x35607a) if 0.35 < (p.x * 0.6 + 10) % 1 < 0.6 else c)
    cabin = box(1.6, 0.9, 1.3, bevel=0.06)
    at(cabin, 0, 0.9, -2.5)
    solid(cabin, 0x9a7a4a, 0.12, 6)
    post = rod((0, 1.2, -4.3), (0, 2.8, -4.9), 0.1, 7, 0.07)
    wood(post)
    done("trader", [hull, mast, yard, front, back, cabin, post], ao=(10, 0.8, 0.45), hard=45)


def rival(seed):
    """The city across the bay: a walled hill of limewashed houses stepping up to a columned temple. ~34 m across; its
    foundations go 8 m down so it can stand on a slope. Seen from far off, so every house is a box."""
    rnd = random.Random(seed)
    hill = lathe([(19, -8), (18, 0), (13, 2.5), (8, 5), (4.5, 6.2), (0, 6.4)], 26)
    S.subdiv(hill, 1)
    lumps(hill, 0.4, 0.3, seed)
    solid(hill, 0xa8976a, 0.15, 0.4, seed)
    parts = [hill]
    n = 22
    for i in range(n):
        a = i / n * math.tau
        w = box(5.3, 11, 0.9, bevel=0.05)
        at(w, 0, -2.4, 17.4)
        at(w, ry=a)
        mud(w, 0xcdbb94, seed, course=0.6)
        parts.append(w)
        if i % 3 == 0:
            t = box(2.6, 13.5, 2.6, bevel=0.06)
            at(t, 0, -1, 17.6)
            at(t, ry=a + 0.14)
            mud(t, 0xc2ae86, seed + i, course=0.6)
            parts.append(t)
    for i in range(70):
        a, r = i * 2.39996, 4.6 + 11 * math.sqrt(i / 70)
        y = 6.2 - max(0, r - 4.5) * 0.5
        w, h, d = rnd.uniform(1.6, 2.6), rnd.uniform(1.8, 3.0), rnd.uniform(1.5, 2.3)
        b = box(w, h, d, bevel=0.03)
        solid(b, rnd.choice((LIME, 0xdccfae, 0xd2bf98)), 0.05, 1, i)
        parts_h = [b]
        if i % 3:
            parts_h.append(gable(w, d, 0.6, h / 2, seed=i, over=0.15))
            B.decimate(parts_h[-1], 12)
        for o in parts_h:
            at(o, math.cos(a) * r, y + h / 2 - 0.6, math.sin(a) * r, ry=-a + math.pi / 2)
            parts.append(o)
    tb = box(7, 0.8, 5, bevel=0.04)
    at(tb, 0, 6.7, 0)
    solid(tb, LIME, 0.04, 1)
    cella = box(4.6, 3, 2.8, bevel=0.04)
    at(cella, 0, 8.5, 0)
    solid(cella, 0xcabfa4, 0.04, 1)
    parts += [tb, cella, gable(6.2, 4.2, 1.2, 10.1, seed=3)]
    for i in range(6):
        for z in (-1.8, 1.8):
            c = cyl(0.2, 0.26, 3, 7)
            at(c, -2.6 + i * 1.04, 8.55, z)
            solid(c, LIME)
            parts.append(c)
    done("rival", parts, ao=(8, 2.0, 0.45), hard=35)


def main():
    B.reset()
    bloomery(1100)
    brazier()
    rubble("rubble0", 1120, 16, 1.5)
    rubble("rubble1", 1130, 11, 1.1)
    wall_end(1140)
    ship(1150)
    shield("shield_raider", 1160, 0x7c3524, raider_paint)
    shield("shield_city", 1170, 0x3f5a6a, city_paint)
    helm_raider(1180)
    helm_city()
    sword("sword_bronze", 0xc08e48, 0.66)
    sword("sword_iron", IRON, 0.62)
    spear_iron()
    bog("bog0", 1200)
    bog("bog1", 1210)
    bloom()
    archive_burnt(1220)
    for i in range(3):
        flame(f"flame{i}", 1225 + i)
    well_pit(1230)
    well(1240)
    council(1250)
    barracks(1260)
    trophy()
    stele(1270)
    pier(1280)
    trader(1290)
    rival(1300)
    for n in ("bloomery", "wall_end", "ship", "rubble0", "rubble1", "archive_burnt", "well", "well_pit", "council", "barracks", "trader", "rival", "pier", "stele", "trophy"):
        S.add_lo(n, ratio=0.2)

    if B.PREVIEW:
        def show(name, items, dist, cy):
            for o in built:
                o.hide_render = o.name not in items
                o.location = (items.get(o.name, 0), 0, 0)
            B.preview(name, center=(0, 0, cy), dist=dist, angles=(-30, 35))
        show("after", {"archive_burnt": 0}, 44, 1.2)
        show("flames", {"flame0": -1.5, "flame1": 0, "flame2": 1.5}, 14, 1.2)
        show("wells", {"well_pit": -1.8, "well": 1.6}, 18, 0.9)
        show("council", {"council": 0}, 52, 2.8)
        show("barracks", {"barracks": -1}, 48, 2.8)
        show("small", {"trophy": -1.3, "stele": 1.2}, 16, 1.4)
        show("sea", {"trader": 0}, 34, 2.4)
        show("pier", {"pier": 0}, 60, 0)
        show("rival", {"rival": 0}, 160, 3)
        show("world", {"bloomery": -3.2, "brazier": -1.2, "wall_end": 1.8, "bog0": -1.2}, 22, 1.1)
        show("rubble", {"rubble0": -1.5, "rubble1": 1.8}, 16, 0.4)
        show("ship", {"ship": 0}, 48, 2)
        show("arms", {"shield_raider": -0.5, "shield_city": 0.5, "helm_raider": 0, "spear_iron": 1.05}, 7, 0.1)
        show("arms2", {"helm_city": -0.25, "sword_bronze": 0.1, "sword_iron": 0.3, "bloom": 0.0}, 4, 0.1)
        for o in built:
            o.location = (0, 0, 0)
            o.hide_render = False
    B.export(os.path.join(OUT, "epoch4.glb"))


if __name__ == "__main__":
    main()
