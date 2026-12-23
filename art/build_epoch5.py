"""Builds Epoch V's props (The Plague Inside the Walls, 430 BCE) in Blender and exports them to one GLB.

    blender -b --factory-startup -P art/build_epoch5.py -- public/models [preview_dir] [temple,stoa]     (names: build and preview only those, export nothing)

Same toolkit and conventions as art/build_structures.py: metres, three.js space, y 0 is the ground, the front is +z.

hall_court    the shelter: a courtyard house on the footprint of hall_stone (8.4 x 6.6, door at +z)
acropolis     the bare rock round the temple's mound (Place.mounds: h 7, top 9, r 17), with steps up its +z side
temple        columns all round, 7.6 x 12.4, stands on the rock's top
stoa          a colonnade, 11 x 4.4, open to +z, painted panels on its back wall
fountain      a fountain house over a basin at the origin; cistern (open), cistern_lid
sickbed       one bed: the feet at the origin, lying back along -x; ward_roof the awning over twelve
bema          the speaker's platform; pyre (unlit); gate_tower; quay (paving, laid over the ground by the game)
voyager       the ship you cross the sea in: the trader of build_epoch4.py grown to 14 m, with a deck to stand on (see voyager)
gangway       the boards up to a pier from the shore
handcart, handcart_wheel   what the farm people bring; shutter, doorleaf close a house against the sickness
shack0-1, tent0-1   where the farm people live; farm_burnt a farmhouse after the fire
jar_black, jar_red  painted jars, 0.6 m
aqueduct (a 6 m bay, y 0 the channel), aqueduct_end, library, warehouse, road_slab, milestone   what the years to 48 BCE build
shield_hoplite, helm_hoplite, helm_laconian, shield_laconian, spear_long: arms, same origins as in build_epoch4.py
"""
import math, os, random, sys
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402
import build_structures as S  # noqa: E402
import build_epoch4 as E4  # noqa: E402
from build_structures import (at, box, cyl, sph, lathe, carve, lumps, lin, solid, mud, wood, coursed, done, stone, v3, uid, C, built, dense)  # noqa: E402
from build_epoch4 import rod, loft, recalc, repaint, BRONZE, IRON  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
B.PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] else None
ONLY = argv[2].split(",") if len(argv) > 2 else None

MARBLE, LIME, TILE, RED, BLUE, OCHRE, CLAY, BLACK = 0xe9e3d3, 0xe6dcc4, 0xa8573a, 0x9a3f2c, 0x2f5a7c, 0xc08a3a, 0xb5643a, 0x1c1614
S.BUDGET.update(hall_court=6000, acropolis=9000, temple=11000, stoa=6000, fountain=3600, cistern=1200, shield_hoplite=900, shield_laconian=900,
                helm_hoplite=1800, farm_burnt=3200, gate_tower=2600, ward_roof=2600, sickbed=420, jar_black=1500, jar_red=1500,
                bema=1800, quay=2600, shack0=2600, shack1=2600, cistern_lid=500, handcart=2600, handcart_wheel=420, helm_laconian=500, voyager=9000, gangway=600,
                aqueduct=1100, aqueduct_end=900, library=7000, warehouse=3000, road_slab=260, milestone=420)


def done5(name, parts, pics, **kw):
    """done(), with the pictures joined on after the rest has been thinned."""
    ob = B.join(parts, uid("whole"))
    B.decimate(ob, S.BUDGET.pop(name))
    return done(name, [ob, *pics], **kw)


def sm(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def tiles(ob, along="x", seed=0, hex_=TILE):
    """Rows of fired tiles: ridges down the slope, courses across it, no two quite the same red."""
    c0 = lin(hex_)

    def f(co, n):
        p = v3(co)
        u, w = (p.x, p.z) if along == "x" else (p.z, p.x)
        row = math.floor(w / 0.34)
        k = 0.88 + 0.17 * math.sin(u * 17) + 0.16 * noise.noise(Vector((math.floor(u / 0.37), row, seed)))
        if (w / 0.34) % 1 < 0.16:
            k *= 0.78
        return tuple(c0 * k)
    B.paint(ob, f)
    return ob


def slab(pts, thick, sub=3):
    """A flat sheet through four corners (three.js space), `thick` deep, for one slope of a roof."""
    top = [Vector(p) for p in pts]
    n = (top[1] - top[0]).cross(top[3] - top[0]).normalized()
    if n.y < 0:
        n = -n
    low = [p - n * thick for p in top]
    ob = B.mesh_from([C @ v for v in top + low], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], uid("slab"))
    recalc(ob)
    return S.subdiv(ob, sub)


def column(x, z, y0, y1, r, seed=0, segs=14, foot=None):
    """A Doric column: tapered, fluted by its paint, a plain cushion and a square block on top."""
    h = y1 - y0
    col = lathe([(r, y0), (r * 0.97, y0 + h * 0.35), (r * 0.78, y1 - 0.3), (r * 0.82, y1 - 0.26), (r * 1.2, y1 - 0.12)], segs)
    solid(col, MARBLE, 0.05, 2.5, seed)
    repaint(col, lambda p, c: c * (0.9 if int(math.atan2(p.z, p.x) / math.tau * segs + 99.5) % 2 else 1.03) if foot is None or p.y > foot else lin(RED))
    ab = box(r * 2.5, 0.12, r * 2.5, bevel=0.01)
    at(ab, 0, y1 - 0.06, 0)
    solid(ab, MARBLE, 0.04, 3, seed)
    ob = B.join([col, ab], uid("column"))
    return at(ob, x, 0, z)


# ------------------------------------------------------------------ pictures

def decal(polys, onto, hex_, size=0.06, flip=False, var=0.06):
    """Flat shapes (convex outlines in the picture's own u, v) laid on a surface: onto(u, v) -> a point just off it. A picture
    made of paint between vertices smears as soon as the mesh is thinned; a shape keeps its edge."""
    verts, faces = [], []

    def tri(a, b, c, deep=0):
        m = max((b - a).length, (c - b).length, (a - c).length)
        if m > size and deep < 6:
            ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
            for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)):
                tri(*t, deep + 1)
            return
        i = len(verts)
        verts.extend(C @ Vector(onto(q.x, q.y)) for q in (a, b, c))
        faces.append((i, i + 2, i + 1) if flip else (i, i + 1, i + 2))
    for poly in polys:
        q = [Vector(t) for t in poly]
        for i in range(1, len(q) - 1):
            tri(q[0], q[i], q[i + 1])
    ob = B.mesh_from(verts, faces, uid("decal"))
    return solid(ob, hex_, var, 5)


def disc(x, y, rx, ry=None, n=12):
    return [(x + math.cos(i / n * math.tau) * rx, y + math.sin(i / n * math.tau) * (ry or rx)) for i in range(n)]


def stroke(a, b, w):
    d = (Vector(b) - Vector(a)).normalized() * (w / 2)
    n = Vector((-d.y, d.x))
    a, b = Vector(a), Vector(b)
    return [tuple(a - n), tuple(b - n), tuple(b + n), tuple(a + n)]


def man(x, y, h, way=1, arm=0.3, spear=False, shield=False, robe=False):
    """Somebody in profile, `h` tall, facing `way`: outlines for decal()."""
    X = lambda u: x + u * h * way
    Y = lambda v: y + v * h
    o = [disc(X(0.02), Y(0.91), h * 0.068, h * 0.08), stroke((X(0.07), Y(0.89)), (X(0.115), Y(0.885)), h * 0.035)]
    if robe:
        o.append([(X(-0.1), Y(0.0)), (X(0.12), Y(0.0)), (X(0.09), Y(0.8)), (X(-0.07), Y(0.82))])
    else:
        o += [[(X(-0.06), Y(0.44)), (X(0.07), Y(0.44)), (X(0.1), Y(0.8)), (X(-0.08), Y(0.82))],
              [(X(-0.1), Y(0.32)), (X(0.11), Y(0.32)), (X(0.07), Y(0.5)), (X(-0.06), Y(0.5))]]
        for a, k, f in (((0.03, 0.36), (0.13, 0.2), (0.12, 0.0)), ((-0.03, 0.36), (-0.06, 0.19), (-0.17, 0.02))):
            o += [stroke((X(a[0]), Y(a[1])), (X(k[0]), Y(k[1])), h * 0.075), stroke((X(k[0]), Y(k[1])), (X(f[0]), Y(f[1])), h * 0.05),
                  stroke((X(f[0]), Y(f[1] + 0.012)), (X(f[0] + 0.07), Y(f[1] + 0.012)), h * 0.03)]
    o.append(stroke((X(0.03), Y(0.75)), (X(arm), Y(0.72 if spear else 0.62)), h * 0.045))
    if spear:
        o.append(stroke((X(arm - 0.45), Y(0.78)), (X(arm + 0.5), Y(0.66)), h * 0.017))
    if shield:
        o.append(disc(X(0.17), Y(0.6), h * 0.17, None, 14))
    return [[t for t in (q if way > 0 else q[::-1])] for q in o]


# ------------------------------------------------------------------ the shelter

def hall_court():
    """A house that shows the street nothing but a wall: plaster over a stone footing, one door, two slits up high; the
    roofs all tip inward to the court, where there is an altar and a vine."""
    w, d, h = 8.4, 6.6, 3.3
    cw, cd = 3.4, 2.4          # the court
    cz = 0.5
    shell = box(w, h, d, bevel=0.04)
    S.subdiv(shell, 2)
    at(shell, 0, h / 2, 0)
    door = (0, 1.1, d / 2, 1.3, 2.2, 0.7)
    wins = [(sx * 2.9, 2.35, d / 2, 0.34, 0.5, 0.6) for sx in (-1, 1)] + [(-w / 2, 2.35, -0.6, 0.6, 0.5, 0.34), (w / 2, 2.35, 1.0, 0.6, 0.5, 0.34)]
    carve(shell, *door)
    for q in wins:
        carve(shell, *q)
    carve(shell, 0, h, cz, cw, h * 1.6, cd)
    S.subdiv(shell, 2)
    lumps(shell, 0.018, 1.8, 3)
    assert len(shell.data.vertices) > 1500, "hall_court came out empty"
    coursed(shell, 0xece2cc, 5, course=0.42, block=0.8, gap=0.0, holes=[door] + wins, var=0.03, base=(0.75, 0xa89c84))
    repaint(shell, lambda p, c: lin(RED) if 0.75 < p.y < 0.98 and c[0] > 0.3 else c)
    parts = [shell]
    # Four slopes round the court, low side inward, and the outer edge's row of tiles over the street.
    X, Z, o, yo, yi = w / 2, d / 2, 0.3, h + 0.62, h + 0.02
    ring = [((-X - o, yo, Z + o), (X + o, yo, Z + o), (cw / 2 - 0.15, yi, cz + cd / 2 - 0.15), (-cw / 2 + 0.15, yi, cz + cd / 2 - 0.15), "x"),
            ((X + o, yo, -Z - o), (-X - o, yo, -Z - o), (-cw / 2 + 0.15, yi, cz - cd / 2 + 0.15), (cw / 2 - 0.15, yi, cz - cd / 2 + 0.15), "x"),
            ((-X - o, yo, -Z - o), (-X - o, yo, Z + o), (-cw / 2 + 0.15, yi, cz + cd / 2 - 0.15), (-cw / 2 + 0.15, yi, cz - cd / 2 + 0.15), "z"),
            ((X + o, yo, Z + o), (X + o, yo, -Z - o), (cw / 2 - 0.15, yi, cz - cd / 2 + 0.15), (cw / 2 - 0.15, yi, cz + cd / 2 - 0.15), "z")]
    for i, (a, b, c, e, along) in enumerate(ring):
        parts.append(tiles(slab((a, b, c, e), 0.12, 4), along, i))
    for sx, sz, lx, lz in ((0, 1, w + 0.1, 0.24), (0, -1, w + 0.1, 0.24), (1, 0, 0.24, d + 0.1), (-1, 0, 0.24, d + 0.1)):
        par = box(lx, 0.6, lz, bevel=0.02)            # the wall carried up to the roof's high edge
        at(par, sx * (X - 0.08), h + 0.24, sz * (Z - 0.08))
        solid(par, 0xe6dcc6, 0.05, 2, sx + sz * 3)
        parts.append(par)
    # Porch: two posts, a small tiled hood, a double door standing ajar, a herm-high altar and a bench.
    for sx in (-1, 1):
        post = box(0.2, 2.35, 0.24, bevel=0.02)
        at(post, sx * 0.8, 1.17, Z + 0.06)
        wood(post, seed=sx)
        leaf = box(0.62, 2.1, 0.07, bevel=0.01)
        at(leaf, sx * 0.31, 0, 0)
        at(leaf, sx * 0.02, 1.08, Z - 0.16, ry=0)
        wood(leaf, 0x3f5a52, 0x55736a, seed=sx + 4)
        repaint(leaf, lambda p, c: lin(BRONZE) if abs((p.y * 2.2) % 1 - 0.5) < 0.09 and abs((abs(p.x) * 5) % 1 - 0.5) < 0.2 else c)
        parts += [post, leaf]
    lint = box(2.1, 0.22, 0.34, bevel=0.02)
    at(lint, 0, 2.42, Z + 0.06)
    wood(lint, along="x")
    parts += [lint, tiles(slab(((-1.25, 2.62, Z + 0.95), (1.25, 2.62, Z + 0.95), (1.25, 3.0, Z), (-1.25, 3.0, Z)), 0.08, 3), "x", 9)]
    sill = box(1.7, 0.14, 0.7, bevel=0.03)
    at(sill, 0, 0.07, Z + 0.25)
    solid(sill, 0xbfb6a2, 0.08, 4)
    alt = lathe([(0.24, 0), (0.24, 0.1), (0.19, 0.14), (0.18, 0.7), (0.25, 0.78), (0.25, 0.88), (0, 0.88)], 14)
    at(alt, 1.75, 0, Z + 0.45)
    solid(alt, MARBLE, 0.06, 5)
    bench = box(1.7, 0.42, 0.44, bevel=0.03)
    at(bench, -2.2, 0.21, Z + 0.3)
    coursed(bench, 0xbcb29c, 6, course=0.21, block=0.6, gap=0.05)
    parts += [sill, alt, bench]
    # The top of a tree standing in the court: seen over the roofs, it says the house is hollow.
    trunk = rod((0.5, 0.2, cz), (0.35, 3.6, cz + 0.1), 0.11, 7, 0.06)
    wood(trunk, 0x5a4a3a, 0x7a6a54)
    parts.append(trunk)
    rnd = random.Random(8)
    for i in range(9):
        b = sph(rnd.uniform(0.4, 0.62), 8, 6)
        lumps(b, 0.2, 3.2, i)
        at(b, 0.35 + rnd.uniform(-0.85, 0.85), 3.9 + rnd.uniform(-0.25, 0.75), cz + 0.1 + rnd.uniform(-0.6, 0.6), s=(1, 0.72, 1))
        solid(b, (0x6a7a4a, 0x5c6c42, 0x7c8a5a)[i % 3], 0.3, 7, i)
        parts.append(b)
    done("hall_court", parts, ao=(12, 1.0, 0.55), hard=40)


# ------------------------------------------------------------------ the rock and its temple

R0, R1, RH = 9.0, 17.0, 7.0
STAIR = 0.2                       # half the angle left open for the steps


def ground(r):
    return RH * (1 - sm(R0, R1, r))


def acropolis():
    """The rock: broken grey limestone standing proud of the mound's slope all the way round, except on +z, where wide steps go up."""
    prof = [(17.4, -0.7), (16.5, 0.7), (15.9, 2.1), (15.2, 2.5), (14.6, 4.2), (13.7, 4.8), (13.1, 6.4), (11.9, 7.15), (10.4, 7.25), (9.0, 7.06), (8.2, 6.8)]
    n = 132
    rings = []
    for r, y in prof:
        row = []
        for i in range(n):
            a = STAIR + (math.tau - 2 * STAIR) * i / (n - 1)
            edge = sm(0, 0.12, min(a - STAIR, math.tau - STAIR - a))
            crag = noise.noise(Vector((math.sin(a) * 5, math.cos(a) * 5, y * 0.22))) * 1.5 + noise.noise(Vector((math.sin(a) * 15, math.cos(a) * 15, y * 0.8))) * 0.55
            rr = max(7.8, r + crag * (0.35 if y > 6.9 else 1) * edge)
            yy = y + noise.noise(Vector((math.sin(a) * 9, math.cos(a) * 9, r))) * (0.12 if y > 6.9 else 0.5)
            yy = ground(rr) - 0.25 + (yy - ground(rr) + 0.25) * edge if y > -0.5 else yy
            row.append((math.sin(a) * rr, yy, math.cos(a) * rr))
        rings.append(row)
    rock = recalc(loft(rings, uid("rock"), closed=False))
    # Seen from outside: turn it if the normals came out inward.
    me = rock.data
    if sum(p.normal.dot(p.center.normalized()) for p in me.polygons) < 0:
        me.flip_normals()
    S.subdiv(rock, 1)
    lumps(rock, 0.22, 1.1, 4)
    c0, c1, c2 = lin(0xaaa396), lin(0x857d70), lin(0xb59a78)

    def paint(co, nn):
        p = v3(co)
        k = 0.5 + 0.5 * noise.noise(co * 0.7)
        c = c0.lerp(c1, k)
        if noise.noise(Vector((p.x * 0.4, p.y * 2.6, p.z * 0.4))) > 0.18:
            c = c * 0.8                              # beds in the stone
        rust = noise.noise(co * 0.45 + Vector((9, 0, 0)))
        if rust > 0.15:
            c = c.lerp(c2, min(0.6, (rust - 0.15) * 2.4))
        return tuple(c * (0.95 + 0.15 * noise.noise(co * 4)))
    B.paint(rock, paint)
    parts = [rock]
    # The steps: each tread sits on the slope under it, so feet on the ground are feet on the stone.
    k, r = 0, R1 + 0.3
    while r > R0 - 0.1:
        g = ground(r - 0.19)
        wide = 4.0 - 0.7 * (1 - g / RH)
        st = box(wide + 0.5, 0.6, 0.46, bevel=0.025)
        at(st, 0.04 * math.sin(k * 2.3), g - 0.27, r - 0.19)
        solid(st, (0xcfc8b6, 0xc2baa6, 0xd8d1c0)[k % 3], 0.1, 1.5, k)
        parts.append(st)
        k += 1
        r -= 0.38
    done("acropolis", parts, ao=(12, 1.6, 0.55), hard=38)


def temple():
    parts = []
    W, L = 7.6, 12.4
    for i in range(3):
        st = box(W - i * 0.5, 0.24, L - i * 0.5, bevel=0.02)
        at(st, 0, 0.12 + i * 0.24, 0)
        solid(st, MARBLE, 0.06, 1.2, i)
        parts.append(st)
    y0, y1 = 0.72, 4.35
    cx, cz = W / 2 - 0.95, L / 2 - 0.95
    for i in range(6):
        for s in (-1, 1):
            parts.append(column(-cx + i * 2 * cx / 5, s * cz, y0, y1, 0.3, i + s, 12))
    for j in range(1, 9):
        for s in (-1, 1):
            parts.append(column(s * cx, -cz + j * 2 * cz / 9, y0, y1, 0.3, j + s * 7, 12))
    cella = box(3.7, 3.7, 7.8, bevel=0.03)
    S.subdiv(cella, 1)
    at(cella, 0, 2.5, -0.2)
    door = (0, 2.1, 3.7, 1.5, 2.9, 0.8)
    carve(cella, *door)
    S.subdiv(cella, 2)
    coursed(cella, MARBLE, 3, course=0.5, block=1.1, gap=0.03, holes=[door], var=0.05)
    parts.append(cella)
    # Somebody stands in there in the dark, gold and very tall.
    im = lathe([(0.42, 0.75), (0.4, 1.0), (0.3, 1.1), (0.34, 1.9), (0.2, 2.15), (0.3, 2.5), (0.27, 2.75), (0.1, 2.88), (0.15, 3.05), (0.13, 3.25), (0, 3.4)], 12)
    at(im, 0, 0, 3.2)
    solid(im, 0xc89a44, 0.12, 6)
    parts.append(im)
    arch = box(W - 1.3, 0.42, L - 1.3, bevel=0.02)
    at(arch, 0, y1 + 0.21, 0)
    solid(arch, MARBLE, 0.04, 2)
    fr = box(W - 1.24, 0.46, L - 1.24, bevel=0.0)
    S.subdiv(fr, 6)
    at(fr, 0, y1 + 0.64, 0)
    solid(fr, MARBLE, 0.03, 2)

    def frieze(p, c):
        along = p.x if abs(abs(p.z) - (L - 1.24) / 2) < 0.02 else p.z
        t = (along / 0.98 + 40) % 1
        return lin(BLUE) * (0.8 if int(t * 21) % 2 else 1.1) if t < 0.36 else lin(RED) if 0.4 < t < 0.96 and abs(p.y - y1 - 0.64) < 0.19 else c
    repaint(fr, frieze)
    cor = box(W - 0.6, 0.16, L - 0.6, bevel=0.02)
    at(cor, 0, y1 + 0.95, 0)
    solid(cor, MARBLE, 0.04, 2)
    parts += [arch, fr, cor]
    yb, yr, X, Z = y1 + 1.03, y1 + 2.35, W / 2 - 0.2, L / 2 - 0.25
    for s in (-1, 1):
        parts.append(tiles(slab(((s * X, yb, Z), (s * X, yb, -Z), (0, yr, -Z), (0, yr, Z)), 0.12, 4), "z", s + 2, 0xc9bfa8))
        # The gable: a red field with white figures leaning into its corners, under a blue-edged cornice.
        tri = B.mesh_from([C @ Vector(p) for p in ((-X + 0.3, yb - 0.02, s * (Z - 0.5)), (X - 0.3, yb - 0.02, s * (Z - 0.5)), (0, yr - 0.2, s * (Z - 0.5)))], [(0, 1, 2) if s > 0 else (0, 2, 1)], uid("tri"))
        S.subdiv(tri, 3)
        solid(tri, RED, 0.06, 3)
        parts.append(tri)
        for q in range(-3, 4):
            hh = (yr - yb - 0.35) * (1 - abs(q) / 3.9) + 0.06
            fig = lathe([(0.15, 0), (0.13, hh * 0.45), (0.17, hh * 0.72), (0.06, hh * 0.8), (0.08, hh * 0.9), (0, hh)], 8)
            at(fig, 0, 0, 0, rz=-0.12 * q)
            at(fig, q * 0.72, yb, s * (Z - 0.32))
            solid(fig, (0xf2ecdc, 0xd8b070, 0xc9d2d4)[q % 3], 0.05, 6, q)
            parts.append(fig)
        for t in (-1, 1):
            rk = rod((t * X, yb + 0.02, s * Z), (0, yr + 0.04, s * Z), 0.09, 6)
            solid(rk, BLUE if t > 0 else BLUE, 0.1, 6)
            parts.append(rk)
        ac = lathe([(0, 0), (0.12, 0.03), (0.2, 0.25), (0.12, 0.5), (0, 0.62)], 8)
        at(ac, 0, yr, s * Z, s=(1, 1, 0.4))
        solid(ac, 0xc89a44, 0.08)
        parts.append(ac)
    done("temple", parts, ao=(12, 1.4, 0.5), hard=40)


# ------------------------------------------------------------------ the market's edge

def stoa():
    """The painted colonnade: shade, a bench the whole way along, and pictures of battles on the back wall."""
    W, D = 11.0, 4.4
    parts = []
    for i in range(2):
        st = box(W - i * 0.6, 0.2, D - i * 0.5, bevel=0.02)
        at(st, 0, 0.1 + i * 0.2, i * -0.05)
        solid(st, 0xcdc5b2, 0.08, 1.4, i)
        parts.append(st)
    back = box(W - 0.8, 3.3, 0.36, bevel=0.01)
    S.subdiv(back, 6)
    at(back, 0, 2.05, -D / 2 + 0.5)
    solid(back, LIME, 0.05, 2)

    repaint(back, lambda p, c: lin(RED) * 0.9 if p.z > -D / 2 + 0.6 and p.y < 1.25 else c)
    parts.append(back)
    wall = lambda lift: (lambda u, v: (u, v, -D / 2 + 0.68 + lift))
    pics, PALE, SKIN = [], 0xe8dcbc, 0xb8794e
    flat = lambda polys, onto, hex_, var=0.06: decal(polys, onto, hex_, 9, var=var)      # the wall is flat: nothing to follow
    rnd = random.Random(12)
    for q in range(4):                                # what the colonnade is for: ships, a battle, a duel, a procession
        x0 = -4.95 + q * 2.5
        pics += [flat([[(x0, 1.45), (x0 + 2.4, 1.45), (x0 + 2.4, 3.05), (x0, 3.05)]], wall(0.012), OCHRE),
                 flat([[(x0 + 0.06, 1.51), (x0 + 2.34, 1.51), (x0 + 2.34, 2.99), (x0 + 0.06, 2.99)]], wall(0.024), (0x35607a, 0x8a8a62, 0x9a6a42, 0x40566e)[q], var=0.12)]
        low = 1.51 if q == 0 else 1.66
        pics.append(flat([[(x0 + 0.06, 1.51), (x0 + 2.34, 1.51), (x0 + 2.34, 1.5 + (0.34 if q == 0 else 0.17)), (x0 + 0.06, 1.5 + (0.34 if q == 0 else 0.17))]], wall(0.034), 0x223f58 if q == 0 else 0x6a4a30))
        if q == 0:
            for k, (sx, z) in enumerate(((0.62, 1.8), (1.7, 1.92))):
                w = 0.8 - k * 0.14
                pics += [flat([[(x0 + sx - w / 2, z), (x0 + sx + w / 2 - 0.1, z), (x0 + sx + w / 2, z + 0.14), (x0 + sx - w / 2 - 0.05, z + 0.12)],
                                stroke((x0 + sx, z), (x0 + sx, z + 0.86), 0.025), stroke((x0 + sx - w / 2, z + 0.1), (x0 + sx - w / 2 - 0.06, z + 0.32), 0.04)], wall(0.046), 0x2a1a12),
                         flat([[(x0 + sx - 0.27, z + 0.36), (x0 + sx + 0.27, z + 0.36), (x0 + sx + 0.23, z + 0.8), (x0 + sx - 0.23, z + 0.8)]], wall(0.056), PALE),
                         flat([stroke((x0 + sx - w * 0.4 + i * w * 0.13, z + 0.03), (x0 + sx - w * 0.4 + i * w * 0.13 - 0.07, z - 0.13), 0.014) for i in range(7)], wall(0.056), 0xb08c5c)]
        else:
            who = {1: [(0.3, 1), (0.72, 1), (1.68, -1), (2.1, -1), (1.2, -1)], 2: [(0.75, 1), (1.65, -1)], 3: [(0.35, 1), (0.8, 1), (1.25, 1), (2.05, 1)]}[q]
            for k, (sx, way) in enumerate(who):
                h = (0.92 if q == 1 else 1.12 if q == 2 else 0.98) * rnd.uniform(0.96, 1.03)
                fig = man(x0 + sx, low, h, way, 0.32, spear=q < 3, robe=q == 3)
                pics += [flat(fig[:2] + fig[-2:] + ([] if q == 3 else fig[4:10]), wall(0.046 + k * 0.002), SKIN),
                         flat(fig[2:3] if q == 3 else fig[2:4], wall(0.056 + k * 0.002), (PALE, RED, PALE, BLUE, 0xc79a4a)[(k + q) % 5])]
                if q < 3:
                    pics += [flat([disc(x0 + sx + way * 0.15 * h, low + 0.6 * h, 0.165 * h, None, 16)], wall(0.068), (0xc79a4a, 0x7a2a1e)[way < 0]),
                             flat([disc(x0 + sx + way * 0.15 * h, low + 0.6 * h, 0.07 * h, None, 10)], wall(0.076), (0x2a1a12, PALE)[way < 0]),
                             flat([[(x0 + sx - 0.09 * h * way, low + 0.93 * h), (x0 + sx + 0.08 * h * way, low + 0.99 * h), (x0 + sx, low + 1.08 * h)][::way]], wall(0.06), 0x9a2c22)]
    for s in (-1, 1):
        side = box(0.36, 3.3, D - 1.2, bevel=0.01)
        at(side, s * (W / 2 - 0.55), 2.05, -0.35)
        coursed(side, LIME, s, course=0.42, block=0.8, gap=0.03, var=0.05)
        parts.append(side)
    for i in range(6):
        parts.append(column(-4.15 + i * 1.66, D / 2 - 0.55, 0.4, 3.55, 0.21, i, 12, foot=1.45))
    beam = box(W - 0.5, 0.34, 0.5, bevel=0.02)
    at(beam, 0, 3.72, D / 2 - 0.55)
    solid(beam, LIME, 0.04, 2)
    S.subdiv(beam, 3)
    repaint(beam, lambda p, c: lin(BLUE) if abs((p.x * 1.2) % 1 - 0.5) < 0.2 and p.y > 3.66 else c)
    bench = box(W - 1.8, 0.42, 0.45, bevel=0.02)
    at(bench, 0, 0.61, -D / 2 + 0.92)
    solid(bench, 0xc9c0ac, 0.07, 3)
    X, Z = W / 2, D / 2
    parts += [beam, bench,
              tiles(slab(((-X, 3.86, Z + 0.1), (X, 3.86, Z + 0.1), (X, 4.75, -0.3), (-X, 4.75, -0.3)), 0.1, 4), "x", 1),
              tiles(slab(((X, 3.75, -Z), (-X, 3.75, -Z), (-X, 4.75, -0.3), (X, 4.75, -0.3)), 0.1, 4), "x", 2)]
    for s in (-1, 1):
        tri = B.mesh_from([C @ Vector(p) for p in ((s * (X - 0.4), 3.7, Z - 0.3), (s * (X - 0.4), 3.7, -Z + 0.3), (s * (X - 0.4), 4.66, -0.3))], [(0, 1, 2) if s > 0 else (0, 2, 1)], uid("tri"))
        solid(tri, LIME, 0.05)
        parts.append(tri)
    done5("stoa", parts, pics, ao=(12, 1.2, 0.5), hard=40)


def fountain():
    parts = []
    fl = box(4.6, 0.16, 3.4, bevel=0.03)
    at(fl, 0, 0.06, 0.15)
    solid(fl, 0xc6beaa, 0.08, 2)
    wall = box(4.2, 2.9, 0.4, bevel=0.02)
    S.subdiv(wall, 3)
    at(wall, 0, 1.5, -1.1)
    coursed(wall, LIME, 7, course=0.42, block=0.85, gap=0.04, var=0.07)
    parts += [fl, wall]
    basin = box(3.0, 0.72, 1.1, bevel=0.04)
    carve(basin, 0, 0.3, 0, 2.6, 0.6, 0.74)
    at(basin, 0, 0.46, -0.25)
    solid(basin, 0xbdb5a2, 0.09, 4)
    water = box(2.62, 0.03, 0.76, bevel=0.0)
    at(water, 0, 0.66, -0.25)
    solid(water, 0x2c5660, 0.12, 5)
    parts += [basin, water]
    for i in (-1, 0, 1):                              # lions' heads, a thread of water from each mouth
        mane = sph(0.2, 10, 7)
        lumps(mane, 0.05, 9, i)
        at(mane, i * 0.85, 1.42, -0.88, s=(1, 1, 0.55))
        solid(mane, 0xb08a4a, 0.25, 14, i)
        muz = sph(0.1, 8, 6)
        at(muz, i * 0.85, 1.36, -0.74, s=(1, 0.8, 1.1))
        solid(muz, 0xc49a58, 0.1)
        jet = rod((i * 0.85, 1.33, -0.66), (i * 0.85, 0.66, -0.42), 0.018, 5, 0.026)
        solid(jet, 0xbfd8da, 0.1)
        parts += [mane, muz, jet]
    for s in (-1, 1):
        parts.append(column(s * 1.8, 1.35, 0.14, 2.75, 0.19, s, 12, foot=1.0))
        jar = lathe([(0, 0), (0.09, 0.01), (0.2, 0.26), (0.19, 0.4), (0.08, 0.5), (0.12, 0.58), (0, 0.57)], 12)
        at(jar, s * 1.75, 0.14, -0.55)
        solid(jar, CLAY, 0.08, 6, s)
        parts.append(jar)
    beam = box(4.2, 0.3, 0.42, bevel=0.02)
    at(beam, 0, 2.9, 1.35)
    solid(beam, LIME, 0.04, 2)
    X = 2.35
    parts += [beam,
              tiles(slab(((-X, 3.0, 1.85), (X, 3.0, 1.85), (X, 3.62, 0.1), (-X, 3.62, 0.1)), 0.09, 4), "x", 3),
              tiles(slab(((X, 3.0, -1.55), (-X, 3.0, -1.55), (-X, 3.62, 0.1), (X, 3.62, 0.1)), 0.09, 4), "x", 4)]
    for s in (-1, 1):
        tri = B.mesh_from([C @ Vector(p) for p in ((s * 2.0, 2.95, 1.5), (s * 2.0, 2.95, -1.3), (s * 2.0, 3.54, 0.1))], [(0, 1, 2) if s > 0 else (0, 2, 1)], uid("tri"))
        solid(tri, RED, 0.05)
        parts.append(tri)
    done("fountain", parts, ao=(12, 0.9, 0.5), hard=40)


def cistern():
    """A tank cut in the rock with a kerb round it, open to the sky and whatever falls in; then its lid."""
    parts = []
    for x, z, sx, sz in ((0, 1.2, 3.0, 0.4), (0, -1.2, 3.0, 0.4), (1.3, 0, 0.4, 2.0), (-1.3, 0, 0.4, 2.0)):
        k = box(sx, 0.6, sz, bevel=0.03)
        S.subdiv(k, 2)
        lumps(k, 0.03, 3, x + z)
        at(k, x, 0.25, z)
        coursed(k, 0xb4ab98, 3, course=0.3, block=0.7, gap=0.05)
        parts.append(k)
    w = box(2.3, 0.04, 2.1, bevel=0)
    S.subdiv(w, 3)
    at(w, 0, 0.16, 0)
    solid(w, 0x3a4436, 0.4, 3)
    parts.append(w)
    done("cistern", parts, ao=(10, 0.6, 0.5), hard=40)
    parts = []
    for i in range(9):
        p = box(0.32, 0.09, 2.7, bevel=0.015)
        at(p, -1.36 + i * 0.34, 0.6, 0.02 * math.sin(i * 3))
        wood(p, 0x7a5c3c, 0x9c7a52, along="z", seed=i)
        parts.append(p)
    for s in (-1, 1):
        b = box(3.1, 0.1, 0.16, bevel=0.015)
        at(b, 0, 0.69, s * 0.85)
        wood(b, along="x", seed=s)
        parts.append(b)
    hatch = box(0.8, 0.06, 0.7, bevel=0.01)
    at(hatch, 0.5, 0.68, 0)
    wood(hatch, 0x5a4028, 0x6e5236, along="x")
    lime = box(3.2, 0.16, 0.3, bevel=0.05)
    at(lime, 0, 0.5, 1.36)
    solid(lime, 0xe8e2d2, 0.06, 5)
    done("cistern_lid", parts + [hatch, lime], ao=(8, 0.3, 0.4), hard=40)


# ------------------------------------------------------------------ the sick and the dead

def ward():
    """A bed: a low frame strung with cord, a straw-filled mattress, a folded blanket at the feet, a cup and a jar at the head."""
    parts = []
    for z in (-0.44, 0.44):
        r = rod((0.12, 0.2, z), (-1.98, 0.2, z), 0.035, 6)
        wood(r, along="x", seed=z)
        parts.append(r)
    for x in (0.06, -1.9):
        r = rod((x, 0.2, -0.48), (x, 0.2, 0.48), 0.035, 6)
        wood(r, along="z", seed=x)
        parts.append(r)
        for z in (-0.44, 0.44):
            leg = rod((x, -0.05, z), (x, 0.27, z), 0.04, 6)
            wood(leg, seed=x + z)
            parts.append(leg)
    m = box(1.98, 0.12, 0.84, bevel=0.05)
    S.subdiv(m, 2)
    lumps(m, 0.02, 4, 2)
    at(m, -0.92, 0.19, 0)
    solid(m, 0xd8cba6, 0.12, 9)
    bl = box(0.36, 0.1, 0.8, bevel=0.04)
    at(bl, -0.02, 0.27, 0)
    solid(bl, 0x8a9a94, 0.08, 9)
    repaint(bl, lambda p, c: lin(0xe6dcc4) if abs(abs(p.z) - 0.26) < 0.05 else c)
    jar = lathe([(0, 0), (0.07, 0.01), (0.13, 0.17), (0.06, 0.29), (0.08, 0.34), (0, 0.33)], 10)
    at(jar, -1.8, -0.02, 0.66)
    solid(jar, CLAY, 0.08, 6)
    done("sickbed", parts + [m, bl, jar], ao=(8, 0.25, 0.4), hard=45)

    # The awning: sailcloth lashed over poles, 11 x 9, higher along the middle so the smoke and the air go through.
    parts = []
    n, k = 17, 9
    X, Z = 5.6, 4.7

    def cloth(u, v):
        x, z = (u - 0.5) * 2 * X, (v - 0.5) * 2 * Z
        ridge = 3.15 - 0.95 * abs(v - 0.5) * 2
        sag = 0.16 * math.sin(abs(math.sin(u * math.pi * 4)) * math.pi / 2) - 0.16
        return (x, ridge + sag + 0.03 * noise.noise(Vector((x, z, 0))), z)
    top = [C @ Vector(cloth(i / (n - 1), j / (k - 1))) for i in range(n) for j in range(k)]
    low = [v - Vector((0, 0, 0.03)) for v in top]
    N = n * k
    faces = []
    for i in range(n - 1):
        for j in range(k - 1):
            a, b, c, d = i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1
            faces += [(a, b, c, d), (N + d, N + c, N + b, N + a)]
    sail = B.mesh_from(top + low, faces, uid("sail"))
    S.subdiv(sail, 1)
    c0 = lin(0xe2d8bf)

    def seams(co, nn):
        p = v3(co)
        s = 0.86 if abs((p.x / 1.12 + 40) % 1 - 0.5) < 0.05 else 1
        return tuple(c0 * s * (0.94 + 0.12 * noise.noise(co * 1.3)))
    B.paint(sail, seams)
    parts.append(sail)
    for i in range(5):
        x = -X + 0.12 + i * (2 * X - 0.24) / 4
        for z, h in ((-Z + 0.1, 2.25), (0, 3.2), (Z - 0.1, 2.25)):
            if z == 0 and i in (1, 3):
                continue
            p = rod((x, -0.3, z), (x, h, z), 0.06, 7, 0.05)
            wood(p, 0x6a5238, 0x8c7050, seed=i + z)
            parts.append(p)
    for z, h in ((-Z + 0.1, 2.16), (0, 3.08), (Z - 0.1, 2.16)):
        r = rod((-X, h, z), (X, h, z), 0.045, 6)
        wood(r, along="x", seed=z)
        parts.append(r)
    # Water and cloths by the way in, where you wash your hands.
    tub = lathe([(0, 0.06), (0.36, 0.05), (0.44, 0.5), (0.4, 0.5), (0.36, 0.42), (0, 0.42)], 16)
    at(tub, -X + 0.5, 0, Z - 0.9)
    wood(tub, 0x7a5c3c, 0x96744e)
    repaint(tub, lambda p, c: lin(0x6f98a0) if p.y > 0.4 and math.hypot(p.x + X - 0.5, p.z - Z + 0.9) < 0.37 else c)
    rack = [rod((-X + 0.1, 0, Z - 1.6), (-X + 0.1, 1.15, Z - 1.6), 0.03, 6), rod((-X + 0.1, 0, Z - 2.8), (-X + 0.1, 1.15, Z - 2.8), 0.03, 6), rod((-X + 0.1, 1.12, Z - 1.5), (-X + 0.1, 1.12, Z - 2.9), 0.025, 6)]
    for o in rack:
        wood(o)
    for i in range(3):
        c = box(0.05, 0.62, 0.3, bevel=0.01)
        at(c, -X + 0.1, 0.84, Z - 1.85 - i * 0.36)
        solid(c, 0xeae4d4, 0.05, 9, i)
        parts.append(c)
    done("ward_roof", parts + [tub] + rack, ao=(8, 0.8, 0.35), hard=50)


def pyre():
    """Three crossed courses of split logs with brush between, as long as a person and a little over."""
    rnd = random.Random(5)
    parts = []
    for row in range(4):
        across = row % 2
        for i in range(6 if across else 5):
            ln = 1.5 if across else 2.5
            l = cyl(0.1, 0.12, ln + rnd.uniform(-0.15, 0.15), 7, rings=2)
            lumps(l, 0.03, 5, row * 9 + i)
            wood(l, 0x2e2118, 0x54402c, seed=row * 7 + i)
            repaint(l, lambda p, c, ln=ln: lin(0x8c6a44) if abs(p.y) > ln / 2 - 0.05 else c)
            t = (i - (2.5 if across else 2)) * (0.42 if across else 0.3)
            at(l, 0, 0, 0, rx=0 if across else math.pi / 2, rz=math.pi / 2 if across else 0)
            at(l, 0 if across else t, 0.12 + row * 0.21, t if across else 0, ry=rnd.uniform(-0.05, 0.05))
            parts.append(l)
        for i in range(8):
            a = Vector((rnd.uniform(-0.7, 0.7), 0.2 + row * 0.2, rnd.uniform(-1.2, 1.2)))
            b = a + Vector((rnd.uniform(-0.4, 0.4), rnd.uniform(-0.03, 0.14), rnd.uniform(-0.4, 0.4)))
            t = rod(a, b, 0.012, 4, 0.006)
            solid(t, 0x5e4c30, 0.2, 20, i)
            parts.append(t)
    done("pyre", parts, ao=(10, 0.4, 0.6), hard=45)


# ------------------------------------------------------------------ speech, gates, ships

def bema():
    """Cut out of the hill's own rock: three steps and a block, worn hollow where people have stood."""
    parts = []
    for i, (w, d, y, h) in enumerate(((2.7, 2.5, 0.0, 0.36), (2.1, 1.95, 0.28, 0.3), (1.5, 1.4, 0.52, 0.36))):
        b = box(w, h, d, bevel=0.05)
        S.subdiv(b, 3)
        lumps(b, 0.035, 2.4, i)
        at(b, 0, y + h / 2 - 0.06, -0.12 * i)
        coursed(b, 0xc4bca8, i, course=0.6, block=1.3, gap=0.015, var=0.08)
        parts.append(b)
    for x in (-1, 1):
        s = stone(0.34, 40 + x, 0xb0a794)
        at(s, x * 1.25, 0.08, 0.9)
        parts.append(s)
    done("bema", parts, ao=(12, 0.7, 0.5), hard=38)


def gate_tower():
    w, h = 3.0, 6.2
    t = box(w, h + 1, w, bevel=0.05)
    S.subdiv(t, 2)
    at(t, 0, h / 2 - 0.5, 0)
    S.subdiv(t, 2)
    coursed(t, 0xcbbfa4, 11, course=0.44, block=0.95, gap=0.05, var=0.12, base=(1.0, 0xa89c86))
    parts, dark = [t], []
    for s in (-1, 1):
        for turn in (0, math.pi / 2):
            d = box(0.2, 0.85, 0.02, bevel=0.001)
            solid(d, 0x17130f, 0.05)
            at(d, 0, 4.3, 0)
            at(d, 0, 0, s * (w / 2 + 0.005))
            dark.append(at(d, ry=turn))
            sill = box(0.44, 0.12, 0.1, bevel=0.01)
            solid(sill, 0xd8cdb4, 0.06)
            at(sill, 0, 3.81, s * (w / 2 + 0.03))
            dark.append(at(sill, ry=turn))
    lip = box(w + 0.3, 0.22, w + 0.3, bevel=0.03)
    at(lip, 0, h + 0.1, 0)
    solid(lip, 0xbdb29a, 0.08, 3)
    parts.append(lip)
    for i in range(3):
        for sx, sz in ((i - 1, 1), (i - 1, -1), (1, i - 1), (-1, i - 1)):
            if abs(sx) == 1 and abs(sz) == 1 and i != 0:
                continue
            m = box(0.66, 0.75, 0.66, bevel=0.03)
            at(m, sx * 1.2, h + 0.55, sz * 1.2)
            solid(m, 0xc9bea6, 0.1, 3, i + sx * 3 + sz)
            parts.append(m)
    # A shield hung on each face that is passed under.
    for s in (-1, 1):
        sh = lathe([(0, 0.12), (0.2, 0.1), (0.42, 0.02), (0.48, 0), (0, -0.02)], 20)
        solid(sh, BRONZE, 0.1, 5)
        repaint(sh, lambda p, c: lin(BLUE) if 0.12 < math.hypot(p.x, p.z) < 0.34 else c)
        at(sh, 0, 2.7, s * (w / 2 + 0.03), rx=s * math.pi / 2)
        parts.append(sh)
    done5("gate_tower", parts, dark, ao=(12, 1.0, 0.5), hard=40)


def quay():
    """Paving for the landing, 13 x 8, with stone posts to tie up to. y is height above the ground, which the game adds."""
    rnd = random.Random(3)
    parts = []
    for i in range(12):
        x = -6.5
        while x < 6.4:
            w = min(rnd.uniform(0.8, 1.5), 6.5 - x)
            if w > 0.25:
                b = box(w - 0.03, 0.3, 0.64, bevel=0.03)
                at(b, x + w / 2, -0.09 + rnd.uniform(-0.012, 0.012), -3.7 + i * 0.67)
                solid(b, rnd.choice((0xb8ae98, 0xaaa08a, 0xc4bba6)), 0.1, 2, i + x)
                parts.append(b)
            x += w
    for x in (-5.6, -2.3, 2.3, 5.6):
        p = lathe([(0.2, -0.2), (0.19, 0.42), (0.25, 0.5), (0.24, 0.6), (0, 0.66)], 10)
        at(p, x, 0, 3.5)
        solid(p, 0x9c927e, 0.12, 5, x)
        parts.append(p)
        coil = lathe([(0.21, 0.12), (0.27, 0.16), (0.27, 0.28), (0.21, 0.32)], 10)
        at(coil, x, 0, 3.5)
        solid(coil, 0xb09a6a, 0.25, 30)
        parts.append(coil)
    done("quay", parts, ao=(6, 0.3, 0.35), hard=45)


# ------------------------------------------------------------------ the farm people

def shack(name, seed):
    """Whatever came in on the carts, leaned together: planks, a door off its hinges, sailcloth, reeds, stones on the roof."""
    rnd = random.Random(seed)
    parts = []
    w, d, h0, h1 = 2.9, 2.3, 1.75, 2.15
    for s in (-1, 1):
        for i in range(8):
            p = box(0.05, h0 + rnd.uniform(0, 0.25), 0.29, bevel=0.01)
            at(p, s * w / 2, h0 / 2 - 0.02, -d / 2 + 0.15 + i * 0.29, rz=rnd.uniform(-0.03, 0.03), rx=rnd.uniform(-0.03, 0.03))
            wood(p, *rnd.choice(((0x6a523a, 0x8c7052), (0x7d6a50, 0xa08a6a), (0x55432f, 0x705a40))), seed=i + s)
            parts.append(p)
    for i in range(10):
        x = -w / 2 + 0.15 + i * 0.29
        p = box(0.29, h1 + rnd.uniform(-0.1, 0.1), 0.05, bevel=0.01)
        at(p, x, h1 / 2 - 0.05, -d / 2)
        wood(p, seed=i)
        parts.append(p)
        if not (3 <= i <= 6):
            p = box(0.29, h0 + rnd.uniform(-0.1, 0.1), 0.05, bevel=0.01)
            at(p, x, h0 / 2 - 0.05, d / 2, rz=rnd.uniform(-0.04, 0.04))
            wood(p, 0x7d6a50, 0xa08a6a, seed=i + 20)
            parts.append(p)
    cur = box(1.05, 1.5, 0.04, bevel=0.01, sub=3)
    lumps(cur, 0.06, 3, seed)
    at(cur, 0.12, 0.85, d / 2 - 0.02)
    solid(cur, rnd.choice((0x8a5a48, 0x5f7078)), 0.12, 5)
    roof = slab(((-w / 2 - 0.25, h0 - 0.02, d / 2 + 0.4), (w / 2 + 0.25, h0 + 0.04, d / 2 + 0.4), (w / 2 + 0.25, h1 + 0.1, -d / 2 - 0.2), (-w / 2 - 0.25, h1 + 0.02, -d / 2 - 0.2)), 0.12, 4)
    lumps(roof, 0.05, 2.2, seed)
    c0, c1 = lin(0x9a8656), lin(0xc0aa74)
    B.paint(roof, lambda co, n: tuple(c0.lerp(c1, 0.5 + 0.5 * noise.noise(Vector((v3(co).x * 16, v3(co).z * 1.5, seed))))))
    parts += [cur, roof]
    for i in range(5):
        s = stone(rnd.uniform(0.1, 0.17), seed + i, 0x9a917f)
        at(s, rnd.uniform(-1.2, 1.2), h0 + 0.2, rnd.uniform(-0.6, 0.9))
        parts.append(s)
    bundle = sph(0.3, 10, 7)
    lumps(bundle, 0.08, 4, seed)
    at(bundle, -1.05, 0.2, d / 2 + 0.4, s=(1.1, 0.8, 0.9))
    solid(bundle, 0xa89474, 0.12, 5)
    jar = lathe([(0, 0), (0.1, 0.02), (0.22, 0.3), (0.2, 0.5), (0.1, 0.62), (0.13, 0.7), (0, 0.69)], 12)
    at(jar, 1.15, 0, d / 2 + 0.35)
    solid(jar, CLAY, 0.1, 6)
    done(name, parts + [bundle, jar], ao=(10, 0.7, 0.55), hard=42)


def tent(name, seed, hex_, stripe):
    """A blanket or a sail over a ridge pole, pegged down with stones, open at the front."""
    rnd = random.Random(seed)
    n, k = 9, 11
    L, W, H = 2.9, 2.3, 1.75

    def p(i, j, dy=0.0):
        u, v = i / (n - 1), j / (k - 1) * 2 - 1
        z = (u - 0.5) * L
        y = H * (1 - abs(v)) - 0.12 * math.sin(u * math.pi) - 0.1 * math.sin(abs(v) * math.pi)
        x = v * W / 2 * (1 + 0.12 * abs(v))
        return C @ Vector((x + 0.03 * noise.noise(Vector((z * 2, v * 3, seed))), max(0.02, y) + dy, z))
    vs = [p(i, j) for i in range(n) for j in range(k)] + [p(i, j, -0.025) for i in range(n) for j in range(k)]
    N, f = n * k, []
    for i in range(n - 1):
        for j in range(k - 1):
            a, b, c, d = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            f += [(a, b, c, d), (N + d, N + c, N + b, N + a)]
    sail = B.mesh_from(vs, f, uid("tent"))
    S.subdiv(sail, 1)
    c0, c1 = lin(hex_), lin(stripe)

    def paint(co, nn):
        q = v3(co)
        c = c1 if abs((q.z * 1.4 + 9) % 1 - 0.5) < 0.1 else c0
        return tuple(c * (0.92 + 0.2 * noise.noise(co * 2.2 + Vector((seed, 0, 0)))) * (0.75 + 0.25 * min(1, q.y / 0.4)))
    B.paint(sail, paint)
    parts = [sail]
    for z in (-L / 2 + 0.06, L / 2 - 0.06):
        for s in (-1, 1):
            r = rod((s * 0.5, -0.05, z), (-s * 0.06, H + 0.18, z), 0.03, 6)
            wood(r, seed=z + s)
            parts.append(r)
    ridge = rod((0, H - 0.02, -L / 2 - 0.15), (0, H - 0.02, L / 2 + 0.15), 0.035, 6)
    wood(ridge, along="z")
    parts.append(ridge)
    for i in range(8):
        s = stone(rnd.uniform(0.1, 0.16), seed + i, 0x968c7a)
        at(s, (1 if i % 2 else -1) * W * 0.55, 0.04, -L / 2 + 0.2 + (i // 2) * 0.82)
        parts.append(s)
    bed = box(0.75, 0.1, 1.8, bevel=0.04)
    at(bed, -0.3, 0.05, -0.2)
    solid(bed, 0xb09a68, 0.2, 9)
    sack = sph(0.26, 9, 7)
    at(sack, 0.5, 0.2, 0.7, s=(1, 1.1, 0.9))
    solid(sack, 0xa08c6a, 0.12, 6)
    done(name, parts + [bed, sack], ao=(10, 0.6, 0.5), hard=50)


def farm_burnt():
    """What is left of a farmhouse: scorched walls to the shoulder, the roof's beams fallen in, tiles in a heap."""
    rnd = random.Random(17)
    parts = []
    w, d = 6.0, 4.4
    for x, z, sx, sz, hh in ((0, -d / 2, w, 0.4, 1.9), (-w / 2, 0, 0.4, d, 1.5), (w / 2, 0.4, 0.4, d - 0.8, 1.1), (-1.8, d / 2, 2.4, 0.4, 1.3), (2.2, d / 2, 1.6, 0.4, 0.8)):
        b = box(sx, hh, sz, bevel=0.02)
        S.subdiv(b, 4)
        for v in b.data.vertices:
            if v.co.z > 0:
                v.co.z *= 0.65 + 0.5 * noise.noise(Vector((v.co.x * 0.9 + x, v.co.y * 0.9 + z, 3)))
        lumps(b, 0.05, 2.2, x + z)
        at(b, x, hh / 2 - 0.1, z)
        mud(b, 0xb39c78, x + z)
        repaint(b, lambda p, c: c.lerp(lin(0x17120f), min(0.92, max(0.0, p.y * 0.62 + 0.45 * noise.noise(p * 1.3)))))
        parts.append(b)
    for i in range(9):
        a = Vector((rnd.uniform(-2.6, 2.6), rnd.uniform(0.9, 1.7), -d / 2 + 0.2))
        b = Vector((a.x + rnd.uniform(-1.4, 1.4), 0.06, rnd.uniform(-0.4, 1.7)))
        r = rod(a, b, 0.09, 6, 0.06)
        solid(r, 0x1b1613, 0.35, 12, i)
        parts.append(r)
    heap = lathe([(0, 0.42), (0.7, 0.32), (1.5, 0.08), (1.9, -0.1)], 16)
    S.subdiv(heap, 2)
    lumps(heap, 0.16, 2.6, 4)
    solid(heap, 0x3a2c24, 0.4, 5)
    parts.append(heap)
    for i in range(34):
        t = box(0.34, 0.035, 0.26, bevel=0.005)
        a, r = rnd.random() * 6.28, rnd.uniform(0.2, 2.1)
        at(t, math.cos(a) * r, 0.38 * max(0, 1 - r / 2) + 0.05, math.sin(a) * r * 0.8, rx=rnd.uniform(-0.5, 0.5), ry=rnd.random() * 6, rz=rnd.uniform(-0.5, 0.5))
        solid(t, rnd.choice((0x8a4a34, 0x5c3628, 0x3a2822)), 0.1, 5, i)
        parts.append(t)
    done("farm_burnt", parts, ao=(12, 0.8, 0.5), hard=42)


# ------------------------------------------------------------------ pots with people on them

def jar(name, ground_, figure):
    """A two-handled jar, 0.62 m, with a band of figures round its shoulder: walking, in profile, some with spears."""
    prof = dense([(0.001, 0.0), (0.11, 0.0), (0.1, 0.03), (0.075, 0.06), (0.17, 0.2), (0.215, 0.34), (0.19, 0.43), (0.09, 0.5), (0.075, 0.58), (0.115, 0.61), (0.1, 0.62), (0.06, 0.6)], 4)
    pot = lathe(prof, 40)
    solid(pot, ground_, 0.05, 6)
    gc, fc = lin(ground_), lin(figure)
    repaint(pot, lambda p, c: lin(BLACK) if p.y < 0.06 or p.y > 0.5 else gc)

    def onto(u, v):                                   # round the belly: u in turns, v the height
        (r0, y0), (r1, y1) = next((q for q in zip(prof[5:], prof[6:]) if q[0][1] <= v <= q[1][1]), (prof[-2], prof[-1]))
        r = r0 + (r1 - r0) * (v - y0) / max(1e-6, y1 - y0) + 0.0022
        return (math.cos(u * math.tau) * r, v, math.sin(u * math.tau) * r)
    wide = 0.2 * math.tau                             # a turn, in metres, where the figures are
    walk = []
    for i in range(6):
        fig = man((i + 0.5) / 6 * wide, 0.182, 0.2, 1, 0.3, spear=i % 3 == 0, robe=i % 3 == 2, shield=i % 3 == 0)
        walk += [[(x / wide, y) for x, y in q] for q in fig]
    ring = lambda y, w: [[(i / 24, y), ((i + 1) / 24, y), ((i + 1) / 24, y + w), (i / 24, y + w)] for i in range(24)]
    rays = [[((i + 0.1) / 16, 0.065), ((i + 0.9) / 16, 0.065), ((i + 0.5) / 16, 0.135)] for i in range(16)]
    tongues = [[((i + 0.2) / 26, 0.424), ((i + 0.8) / 26, 0.424), ((i + 0.72) / 26, 0.458), ((i + 0.28) / 26, 0.458)] for i in range(26)]
    pics = [decal(walk + ring(0.155, 0.01) + ring(0.17, 0.004) + ring(0.404, 0.01) + rays + tongues, onto, figure, 0.05, flip=True)]
    parts = [pot]
    for s in (-1, 1):
        pts = [Vector((s * 0.2, 0.4, 0)), Vector((s * 0.27, 0.48, 0)), Vector((s * 0.2, 0.57, 0)), Vector((s * 0.085, 0.565, 0))]
        for a, b in zip(pts, pts[1:]):
            r = rod(a, b, 0.017, 6)
            solid(r, BLACK, 0.1)
            parts.append(r)
    done5(name, parts, pics, ao=(8, 0.15, 0.35), hard=50)


# ------------------------------------------------------------------ arms

def bowl_shield(name, seed, emblem, field=None):
    """The big round shield, 0.92 across: a deep bowl with a flat rim, faced in bronze. Grip at the origin, face +z."""
    sh = lathe([(0, 0.12), (0.12, 0.115), (0.26, 0.09), (0.365, 0.035), (0.4, 0.0), (0.46, -0.005), (0.465, -0.02), (0.4, -0.02), (0.34, 0.02), (0.2, 0.075), (0, 0.1)], 40)
    solid(sh, field or BRONZE, 0.1, 5, seed)
    repaint(sh, lambda p, c: lin(BRONZE) if math.hypot(p.x, p.z) > 0.38 else c)
    at(sh, rx=math.pi / 2)
    grip = rod((-0.12, 0, 0.0), (0.12, 0, 0.0), 0.018, 6)
    solid(grip, 0x4a2f1c)
    bowl = [(0, 0.12), (0.12, 0.115), (0.26, 0.09), (0.365, 0.035), (0.4, 0.0)]

    def onto(lift):
        def f(x, y):
            r = min(0.399, math.hypot(x, y))
            (r0, h0), (r1, h1) = next(q for q in zip(bowl, bowl[1:]) if q[0][0] <= r <= q[1][0])
            return (x, y, h0 + (h1 - h0) * (r - r0) / (r1 - r0) + lift)
        return f
    done5(name, [sh, grip], [decal(polys, onto(0.004 + i * 0.003), hex_, 0.09) for i, (hex_, polys) in enumerate(emblem)], ao=(8, 0.15, 0.3), hard=50)


# A small owl, dark on bronze: two round eyes are what you see of it from across a field.
OWL = [(BLUE, [disc(0, 0.11, 0.17, 0.125, 16), disc(0, -0.08, 0.145, 0.2, 16), [(-0.17, 0.13), (-0.08, 0.2), (-0.15, 0.27)], [(0.08, 0.2), (0.17, 0.13), (0.15, 0.27)]]),
       (0xe8dcc0, [disc(-0.075, 0.12, 0.062), disc(0.075, 0.12, 0.062), [(-0.018, 0.075), (0, 0.02), (0.018, 0.075)],
                   *[stroke((x, y), (x + 0.03, y - 0.02), 0.012) for y in (-0.05, -0.12, -0.19) for x in (-0.09, -0.03, 0.03)],
                   stroke((-0.05, -0.27), (-0.05, -0.3), 0.03), stroke((0.05, -0.27), (0.05, -0.3), 0.03)]),
       (BLACK, [disc(-0.07, 0.12, 0.028, None, 8), disc(0.07, 0.12, 0.028, None, 8)])]
# The letter on the shields of the army outside.
LAMBDA = [(0xe6dcc4, [stroke((-0.2, -0.24), (0.015, 0.25), 0.085), stroke((-0.015, 0.25), (0.2, -0.24), 0.085)])]


def helm_hoplite():
    """The closed bronze helmet: eye holes, a nose guard, long cheeks, and a horsehair crest from brow to nape."""
    segs, rows = 40, 14
    verts, faces, keep = [], [], {}
    for j in range(rows):
        t = j / (rows - 1)
        phi = t * 2.05
        for i in range(segs):
            a = i / segs * math.tau
            r = 0.168 * (math.sin(phi) if phi < math.pi / 2 else 1 - 0.06 * (phi - math.pi / 2))
            y = 0.168 * math.cos(phi) * (1.12 if phi < math.pi / 2 else 1.75)
            front = max(0, math.cos(a))
            verts.append((math.sin(a) * r * 0.98, y + 0.01, math.cos(a) * r * (1.12 + 0.06 * front * t)))
    for j in range(rows - 1):
        for i in range(segs):
            k = (i + 1) % segs
            a = ((i + 0.5) / segs * math.tau + math.pi) % math.tau - math.pi
            y = (verts[j * segs + i][1] + verts[(j + 1) * segs + i][1]) / 2
            eye = 0.16 < abs(a) < 0.72 and -0.045 < y < 0.012
            mouth = abs(a) < 0.17 and y < -0.075
            if not (eye or mouth):
                faces.append((j * segs + i, (j + 1) * segs + i, (j + 1) * segs + k, j * segs + k))
    cap = B.mesh_from([C @ Vector(v) for v in verts], faces, uid("helm"))
    recalc(cap)
    m = cap.modifiers.new("t", "SOLIDIFY")
    m.thickness, m.offset = 0.008, 1
    B.apply_mods(cap)
    solid(cap, BRONZE, 0.12, 9)
    repaint(cap, lambda p, c: c * 1.18 if abs(p.y - 0.035) < 0.012 else c)
    parts = [cap]
    n, rings = 18, []
    for i in range(n):                                # the crest, on its stilt
        a = -1.15 + i / (n - 1) * 3.1
        base = Vector((0, math.cos(a) * 0.19 + 0.01, -math.sin(a) * 0.195))
        up = Vector((0, math.cos(a), -math.sin(a)))
        h = 0.115 * min(1, 0.45 + math.sin(i / (n - 1) * math.pi))
        rings.append([base + Vector((0.014, 0, 0)), base + up * h + Vector((0.021, 0, 0)), base + up * h - Vector((0.021, 0, 0)), base - Vector((0.014, 0, 0))])
    crest = recalc(loft(rings, uid("crest")))
    S.subdiv(crest, 1)
    B.paint(crest, lambda co, nn: tuple(lin(0x9a2c22 if int(math.atan2(v3(co).z, v3(co).y) * 9 + 50) % 3 else 0xe6dcc4) * (0.9 + 0.2 * noise.noise(co * 60))))
    parts.append(crest)
    ob = done("helm_hoplite", parts, ao=(8, 0.08, 0.35), hard=50)
    at(ob, 0, -0.01, 0, s=(1.1, 1.06, 1.14))


def helm_laconian():
    """The other side's: a plain bronze cone like a felt cap, no crest."""
    h = lathe([(0.176, -0.05), (0.166, -0.03), (0.16, 0.04), (0.135, 0.12), (0.085, 0.2), (0.035, 0.25), (0, 0.262)], 22)
    solid(h, 0xa8843e, 0.16, 10)
    repaint(h, lambda p, c: c * 0.75 if p.y < -0.03 else c)
    at(h, 0, -0.005, 0, s=(1.17, 1.05, 1.3))
    done("helm_laconian", [h], ao=(8, 0.08, 0.3), hard=60)


def spear_long():
    """Ash, 2.5 m, a leaf of iron at one end and a bronze spike at the other. Held where the iron spear is."""
    shaft = cyl(0.015, 0.019, 2.3, 8)
    at(shaft, 0, 0.35, 0)
    wood(shaft, 0x8a6c46, 0xa88a5c)
    rings = [[(w, y, 0), (0, y, d), (-w, y, 0), (0, y, -d)] for y, w, d in ((1.44, 0.022, 0.022), (1.55, 0.018, 0.016), (1.61, 0.036, 0.009), (1.7, 0.032, 0.007), (1.84, 0.003, 0.002))]
    head = recalc(loft(rings, uid("sh")))
    solid(head, IRON, 0.1, 14)
    butt = lathe([(0.001, -1.0), (0.018, -0.86), (0.024, -0.78), (0.02, -0.7)], 8)
    solid(butt, BRONZE, 0.1, 9)
    wrap = cyl(0.023, 0.023, 0.3, 8)
    solid(wrap, 0x4a2f1c, 0.2, 40)
    done("spear_long", [shaft, head, butt, wrap], ao=(6, 0.05, 0.3), hard=35)


def handcart():
    """What a family saves: a two-wheeled cart piled with it, pulled by whoever is strongest. The axle is over the origin, the
    shafts run out along +z to the hands at (+-0.36, 0.95, 1.75). The wheels are apart (handcart_wheel), so they turn."""
    rnd = random.Random(31)
    parts = []
    for i in range(5):
        p = box(0.2, 0.05, 1.5, bevel=0.01)
        at(p, -0.42 + i * 0.21, 0.72, -0.1)
        wood(p, 0x6b4f2b, 0x8c6a3b, along="z", seed=i)
        parts.append(p)
    for s in (-1, 1):
        sh = rod((s * 0.5, 0.68, -0.8), (s * 0.36, 0.95, 1.85), 0.032, 7)
        wood(sh, 0x6e502d, 0x94703f, along="z", seed=s)
        parts.append(sh)
        for z in (-0.78, -0.1, 0.58):
            st = rod((s * 0.52, 0.66, z), (s * 0.58, 1.2, z), 0.022, 5)
            wood(st, seed=z)
            parts.append(st)
        for y in (0.9, 1.14):
            r = rod((s * 0.55, y, -0.84), (s * 0.55, y, 0.64), 0.018, 5)
            wood(r, along="z", seed=y)
            parts.append(r)
    ax = cyl(0.045, 0.045, 1.36, 8)
    at(ax, 0, 0.5, 0, rz=math.pi / 2)
    wood(ax, 0x4e361d, 0x6e4f2d, along="x")
    parts.append(ax)
    # The bedding, rolled and roped; a chest; a wine jar; the loom's beam; a stool upside down on the top of it all.
    for (x, y, z, r, L, hex_) in ((-0.2, 0.93, -0.35, 0.19, 0.95, 0xb8a27a), (0.2, 0.95, -0.42, 0.2, 0.9, 0x8a4a38), (0, 1.24, -0.4, 0.17, 0.98, 0x5f7078)):
        roll = cyl(r, r, L, 14, rings=5)
        lumps(roll, 0.03, 4, x * 9 + y)
        at(roll, x, y, z, rx=math.pi / 2)
        solid(roll, hex_, 0.12, 7, 3)
        parts.append(roll)
        for k in (-0.28, 0.28):
            rope = cyl(r + 0.014, r + 0.014, 0.035, 14)
            at(rope, x, y, z + k * L, rx=math.pi / 2)
            solid(rope, 0xa38a58, 0.1)
            parts.append(rope)
    chest = box(0.62, 0.36, 0.42, bevel=0.02)
    at(chest, -0.12, 0.93, 0.36)
    wood(chest, 0x5a3e23, 0x7c5833, along="x", seed=4)
    lid = box(0.66, 0.06, 0.46, bevel=0.015)
    at(lid, -0.12, 1.14, 0.36)
    wood(lid, 0x654628, 0x8a633a, along="x", seed=5)
    jar = lathe([(0, 0), (0.07, 0.01), (0.17, 0.2), (0.18, 0.34), (0.08, 0.48), (0.1, 0.54), (0, 0.53)], 14)
    at(jar, 0.35, 0.74, 0.34)
    solid(jar, CLAY, 0.1, 6)
    seat = box(0.34, 0.04, 0.3, bevel=0.01)
    at(seat, -0.1, 1.2, 0.34, ry=0.3)
    wood(seat, seed=8)
    parts += [chest, lid, jar, seat]
    for sx in (-1, 1):
        for sz in (-1, 1):
            leg = rod((-0.1 + sx * 0.13, 1.2, 0.34 + sz * 0.11), (-0.1 + sx * 0.17, 1.56, 0.34 + sz * 0.14), 0.018, 5)
            wood(leg, seed=sx + sz)
            parts.append(leg)
    beam = rod((-0.36, 1.3, -0.95), (0.3, 1.42, 0.75), 0.03, 6)
    wood(beam, 0x7d6334, 0xa08145, along="z")
    sack = sph(0.24, 10, 8)
    lumps(sack, 0.05, 4, 2)
    at(sack, 0.32, 0.9, -0.02, s=(0.9, 0.9, 1.1))
    solid(sack, 0xa89474, 0.12, 5)
    # A basket with a hen's worth of straw in it, hung on the tail.
    bas = lathe([(0, 0), (0.15, 0.0), (0.2, 0.22), (0.17, 0.23), (0.13, 0.04), (0, 0.04)], 12)
    at(bas, 0.1, 0.62, -0.98)
    solid(bas, 0x9a7c4a, 0.18, 16)
    done("handcart", parts + [beam, sack, bas], ao=(12, 0.55, 0.5), hard=42)
    # Four spokes and a rim, turning about x.
    rim = lathe([(0.41, -0.03), (0.5, -0.03), (0.5, 0.03), (0.41, 0.03), (0.41, -0.03)], 24)
    at(rim, 0, 0, 0, rz=math.pi / 2)
    wood(rim, 0x5a3f23, 0x7c5a33, along="y", seed=2)
    w = [rim]
    hub = cyl(0.085, 0.085, 0.16, 10)
    at(hub, 0, 0, 0, rz=math.pi / 2)
    wood(hub, 0x4e361d, 0x6e4f2d, along="x")
    w.append(hub)
    for i in range(3):
        a = i * math.pi / 3
        sp = rod((0, -0.43 * math.cos(a), -0.43 * math.sin(a)), (0, 0.43 * math.cos(a), 0.43 * math.sin(a)), 0.024, 6)
        wood(sp, seed=i)
        w.append(sp)
    done("handcart_wheel", w, ao=(8, 0.3, 0.6), hard=42)


def shutters():
    """What closes a house: `shutter` for the window (0.45 x 0.4), `doorleaf` for the door (0.85 x 1.65). Both hang from x 0 out to
    +x, bottom at y 0, and are thin about z 0."""
    for name, w, h, n in (("shutter", 0.52, 0.48, 3), ("doorleaf", 0.86, 1.6, 5)):
        parts = []
        for i in range(n):
            p = box(w / n - 0.006, h, 0.035, bevel=0.006)
            at(p, (i + 0.5) * w / n, h / 2, 0)
            wood(p, 0x5d4725, 0x866a38, along="y", seed=i * 3.1 + h)
            parts.append(p)
        for y in (0.16, 0.84):
            b = box(w * 0.94, 0.07, 0.03, bevel=0.006)
            at(b, w / 2, h * y, 0.03)
            wood(b, 0x4c371c, 0x6a4f2b, along="x", seed=y)
            parts.append(b)
        done(name, parts, ao=(8, 0.2, 0.7), hard=42)


def voyager(seed=11):
    """The ship you cross in: bow +z, 14 m, waterline at y 0. The deck is flat at y 0.75 and half as wide as `half(t)` says;
    src/crossing.ts has the same sums, and the same places for the mast (z 0.6) and the cargo (x +-1.45, z -3.6..-2.4)."""
    rnd = random.Random(seed)
    L, DECK, rings, planks, parts = 7.0, 0.75, [], [], []
    half = lambda t: 2.25 * max(0, 1 - abs(t) ** 2.8) ** 0.7 + 0.05
    for i in range(27):
        t = -1 + i / 13
        z, w, keel, rail = t * L, half(t), -0.9 + 1.25 * abs(t) ** 3, 1.4 + 1.05 * abs(t) ** 2.8
        ring = [(math.cos(math.pi * k / 10) * w, rail - (rail - keel) * math.sin(math.pi * k / 10) ** 0.7, z) for k in range(11)]
        ring += [(math.cos(math.pi * k / 10) * max(0.02, w - 0.12), rail - (rail - keel - 0.3) * math.sin(math.pi * k / 10) ** 0.7, z) for k in range(10, -1, -1)]
        rings.append(ring)
    hull = recalc(loft(rings, uid("hull")))
    wood(hull, 0x6a4a2c, 0x96703f, along="z", seed=seed)
    repaint(hull, lambda p, c: lin(0x35607a) if p.y > 1.28 + 1.05 * abs(p.z / L) ** 2.8 else c * 0.6 if (p.y / 0.22) % 1 < 0.11 else c)
    parts.append(hull)
    # The deck: planks across her, each cut to the hull.
    n = 40
    for i in range(n):
        t = -0.93 + 1.86 * (i + 0.5) / n
        pl = box(2 * (half(t) - 0.1), 0.06, 1.86 * L / n - 0.02, bevel=0)
        at(pl, 0, DECK - 0.03, t * L)
        wood(pl, 0x7a5c3a, 0xa27f52, along="x", seed=i)
        planks.append(pl)
    parts += planks
    mast = rod((0, 0.2, 0.6), (0, 9.0, 0.6), 0.15, 10, 0.09)
    wood(mast)
    yard = rod((-3.7, 7.9, 0.8), (3.7, 7.9, 0.8), 0.08, 8)
    wood(yard, along="x")
    cols = []
    for i in range(15):  # a full square sail, bellied forward, its foot well over your head
        u = -1 + i / 7
        cols.append([(u * 3.5 * (1 - 0.05 * v), 7.85 - 4.0 * v, 0.88 + 1.25 * math.sin(math.pi * min(1, v * 0.85 + 0.1)) * (1 - 0.55 * u * u)) for v in [k / 9 for k in range(10)]])
    front = loft(cols, uid("sail"), closed=False)
    back = loft([[(x, y, z - 0.03) for x, y, z in reversed(c)] for c in cols], uid("sailb"), closed=False)
    for s in (front, back):
        solid(s, 0xe4d8b8, 0.06, 3, seed)
        repaint(s, lambda p, c: lin(0x35607a) if 0.35 < (p.x * 0.5 + 10) % 1 < 0.6 else c)
    parts += [mast, yard, front, back]
    # What holds the mast up, and the sheets from the corners of the sail.
    for a, b in [((0, 8.8, 0.6), (s * 2.1, 1.45, z)) for s in (-1, 1) for z in (-0.6, 1.9)] + [((0, 8.9, 0.6), (0, 2.4, 6.8)), ((0, 8.9, 0.6), (0, 2.4, -6.8))] + [((s * 3.32, 3.9, 0.95), (s * 1.9, 1.6, -3.4)) for s in (-1, 1)]:
        r = rod(a, b, 0.022, 5)
        solid(r, 0xb09a6c, 0.1, 6)
        parts.append(r)
    # The steering oars, over either quarter, and the bar between them.
    for s in (-1, 1):
        shaft = rod((s * 1.35, 2.35, -5.1), (s * 1.95, -0.5, -6.0), 0.055, 8)
        wood(shaft)
        blade = box(0.07, 1.25, 0.42, bevel=0.02)
        at(blade, s * 2.02, -0.75, -6.1, rx=0.3, rz=s * 0.2)
        wood(blade, seed=s)
        parts += [shaft, blade]
    post = loft([[(math.cos(a) * r, y + math.sin(a) * r * 0.4, z + math.sin(a) * r) for a in [k / 8 * math.tau for k in range(8)]]
                 for y, z, r in ((0.3, -6.7, 0.16), (1.9, -7.05, 0.15), (3.0, -7.05, 0.12), (3.7, -6.6, 0.1), (3.9, -6.1, 0.07))], uid("post"))
    wood(recalc(post))
    stem = rod((0, 0.2, 6.7), (0, 3.1, 7.35), 0.15, 8, 0.09)
    wood(stem)
    parts += [post, stem]
    for s in (-1, 1):
        for i in range(2):
            bale = box(0.75, 0.55, 0.62, bevel=0.1)
            at(bale, s * 1.4, DECK + 0.27, -3.4 + i * 0.72, ry=rnd.uniform(-0.15, 0.15))
            solid(bale, 0xc8b48a, 0.12, 5, i)
            parts.append(bale)
    done("voyager", parts, ao=(8, 0.7, 0.45), hard=45)


def gangway(seed=12):
    """Boards from the shore up to a pier: hinged at the origin (their top, y 0), lying along -z, 1.5 m."""
    parts = []
    for i in range(5):
        b = box(0.42, 0.06, 1.5, bevel=0.01)
        at(b, -0.88 + i * 0.44, -0.03, -0.75)
        wood(b, 0x6a5034, 0x8f7048, along="z", seed=seed + i)
        parts.append(b)
    for z in (-0.35, -0.75, -1.15):
        c = box(2.1, 0.04, 0.07, bevel=0)
        at(c, 0, 0.015, z)
        wood(c, 0x5a432c, 0x7a5c3a, along="x", seed=seed)
        parts.append(c)
    done("gangway", parts, ao=(6, 0.4, 0.4), hard=45)


# ------------------------------------------------------------------ 48 BCE: what the years build (City5.plan)

def aqueduct():
    """One bay, 6 m along +x, to be set end to end. y 0 is the top of the channel: the pier under x 0 goes down 13 m, into whatever ground there is."""
    parts, STONE, D = [], 0xc9b48c, 1.7
    def blocks(w, h, d, x, y, z, sub, seed):
        b = box(w, h, d, bevel=0.02)
        S.subdiv(b, sub)
        at(b, x, y, z)
        coursed(b, STONE, seed, course=0.55, block=1.1, gap=0.07, var=0.14)
        parts.append(b)
    blocks(1.5, 9.6, D, 0, -8.4, 0, 5, 1)
    blocks(1.5, 2.8, D, 0, -2.2, 0, 4, 2)
    N, M_, verts, faces = 14, 4, [], []
    for i in range(N + 1):                            # the arch: its two faces, and the curve underneath
        a = math.pi * i / N
        x, y = 3 - 2.25 * math.cos(a), -3.6 + 2.25 * math.sin(a)
        for z in (D / 2 - 0.03, -D / 2 + 0.03):
            for k in range(M_ + 1):
                verts.append(C @ Vector((x, y + (-0.85 - y) * k / M_, z)))
    W = 2 * (M_ + 1)
    for i in range(N):
        a, b = i * W, (i + 1) * W
        for k in range(M_):
            faces.append((a + k, b + k, b + k + 1, a + k + 1))
            faces.append((a + M_ + 1 + k, a + M_ + 2 + k, b + M_ + 2 + k, b + M_ + 1 + k))
        faces.append((a, a + M_ + 1, b + M_ + 1, b))
    arch = B.mesh_from(verts, faces, uid("arch"))
    recalc(arch)
    c0 = lin(STONE)

    def f(co, n):                                     # the ring of wedge stones round the curve, and courses above it
        p = v3(co)
        r = math.hypot(p.x - 3, p.y + 3.6)
        if r < 2.95:
            t = (math.atan2(p.y + 3.6, p.x - 3) / math.pi * 13) % 1
            return tuple(c0 * (1.08 if t > 0.12 else 0.7))
        return tuple(c0 * (0.98 + 0.1 * noise.noise(co * 1.3)) * (0.72 if (p.y / 0.55) % 1 < 0.1 else 1))
    B.paint(arch, f)
    parts.append(arch)
    for y, h, d in ((-3.55, 0.22, D + 0.3), (-0.78, 0.2, D + 0.36)):
        w = 1.8 if y < -2 else 6
        b = box(w, h, d, bevel=0.03)
        at(b, 0 if y < -2 else 2.25, y, 0)
        solid(b, 0xd8c6a0, 0.08, 2)
        parts.append(b)
    for z in (-0.72, 0.72):
        b = box(6, 0.7, 0.42, bevel=0.03)
        S.subdiv(b, 2)
        at(b, 2.25, -0.35, z)
        solid(b, STONE, 0.1, 1.5, z)
        parts.append(b)
    w = box(6, 0.06, 1.04, bevel=0)
    at(w, 2.25, -0.34, 0)
    solid(w, 0x3f6f7c, 0.06, 1)
    parts.append(w)
    done("aqueduct", parts, ao=(8, 1.4, 0.45), hard=40)


def aqueduct_end():
    """The tower the last bay runs into, and the basin it falls to. y 0 is the ground, the water comes in at the top (7 m), the spout is at +z."""
    parts = []
    t = box(2.3, 7.4, 2.3, bevel=0.03)
    S.subdiv(t, 5)
    at(t, 0, 3.4, 0)
    coursed(t, 0xc9b48c, 5, course=0.55, block=1.0, gap=0.07, var=0.14)
    cap = box(2.7, 0.3, 2.7, bevel=0.04)
    at(cap, 0, 7.2, 0)
    solid(cap, 0xd8c6a0, 0.08, 2)
    parts += [t, cap]
    for x, z, w, d in ((0, 2.7, 2.6, 0.3), (-1.3, 1.95, 0.3, 1.7), (1.3, 1.95, 0.3, 1.7)):
        b = box(w, 0.8, d, bevel=0.03)
        at(b, x, 0.3, z)
        solid(b, 0xd8c6a0, 0.08, 2, x + z)
        parts.append(b)
    water = box(2.3, 0.05, 1.5, bevel=0)
    at(water, 0, 0.55, 1.9)
    solid(water, 0x4f8290, 0.08, 2)
    fall = rod((0, 1.75, 1.12), (0, 0.55, 1.75), 0.07, 6)
    solid(fall, 0xa9cbd0, 0.05, 6)
    head = sph(0.26, 10, 7)
    at(head, 0, 1.8, 1.14)
    solid(head, BRONZE, 0.15, 8)
    parts += [water, fall, head]
    done("aqueduct_end", parts, ao=(8, 1, 0.45), hard=40)


def library():
    """A house for scrolls, 11 x 9: a porch of six columns, and through its three tall openings the shelves, full."""
    parts, W, D, H = [], 10.0, 8.0, 4.6
    for i in range(3):
        st = box(W + 1.2 - i * 0.5, 0.2, D + 1.4 - i * 0.5, bevel=0.02)
        at(st, 0, 0.1 + i * 0.2, 0)
        solid(st, 0xcdc5b2, 0.07, 1.4, i)
        parts.append(st)
    y0 = 0.6
    def wall(w, h, d, x, y, z, seed):
        b = box(w, h, d, bevel=0.01)
        S.subdiv(b, 5)
        at(b, x, y0 + y, z)
        coursed(b, LIME, seed, course=0.45, block=0.95, gap=0.04, var=0.06)
        repaint(b, lambda p, c: lin(RED) * 0.9 if p.y < y0 + 0.7 else c)
        parts.append(b)
    wall(W, H, 0.4, 0, H / 2, -D / 2 + 0.2, 1)
    for s in (-1, 1):
        wall(0.4, H, D - 2.2, s * (W / 2 - 0.2), H / 2, -1.1, 2 + s)
    zf = D / 2 - 2.3                                  # the front wall, with three openings in it
    for x in (-4.35, -1.55, 1.55, 4.35):
        wall(1.0, H, 0.4, x, H / 2, zf, 5 + x)
    wall(W, H - 3.3, 0.38, 0, 3.3 + (H - 3.3) / 2, zf, 9)
    rnd = random.Random(48)
    for q, x0 in enumerate((-2.95, 0, 2.95)):         # the shelves stand just inside
        back = box(2.1, 3.3, 0.1, bevel=0)
        at(back, x0, y0 + 1.65, zf - 0.95)
        solid(back, 0x2a1a10, 0.1, 3)
        parts.append(back)
        for k in range(6):
            sh = box(2.1, 0.07, 0.6, bevel=0)
            at(sh, x0, y0 + 0.2 + k * 0.6, zf - 0.68)
            wood(sh, 0x5a3b22, 0x7a5434, along="x", seed=k + q)
            parts.append(sh)
            if k == 5:
                break
            for j in range(9):                        # rolls lying in heaps, their ends toward you
                if rnd.random() < 0.12:
                    continue
                r = rnd.uniform(0.075, 0.1)
                for up in range(2 if rnd.random() < 0.75 else 1):
                    a = Vector((x0 - 0.92 + j * 0.225 + up * 0.09, y0 + 0.235 + k * 0.6 + r + up * r * 1.75, zf - 0.7))
                    roll = rod(a, a + Vector((0, 0, 0.3 + rnd.uniform(0, 0.1))), r, 6)
                    solid(roll, rnd.choice((0xe0cf9e, 0xd2bc84, 0xead9b0, 0xc4a870)), 0.1, 8, j)
                    parts.append(roll)
    for i in range(6):
        parts.append(column(-4.5 + i * 1.8, D / 2 - 0.45, y0, y0 + H, 0.27, i, 12))
    beam = box(W + 0.3, 0.5, D + 0.2, bevel=0.02)
    at(beam, 0, y0 + H + 0.25, 0)
    S.subdiv(beam, 4)
    solid(beam, LIME, 0.04, 2)
    repaint(beam, lambda p, c: lin(BLUE) if abs((p.x * 0.9) % 1 - 0.5) < 0.18 and y0 + H + 0.12 < p.y < y0 + H + 0.42 else c)
    parts.append(beam)
    top, X, Z, up = y0 + H + 0.5, W / 2 + 0.35, D / 2 + 0.35, 1.75
    for s in (-1, 1):                                 # the ridge runs from front to back: a gable over the porch
        parts.append(tiles(slab(((s * X, top, s * Z), (s * X, top, -s * Z), (0, top + up, -s * Z), (0, top + up, s * Z)), 0.12, 4), "z", 3 + s))
        z = s * (Z - 0.35)
        tri = [(-X + 0.3, top, z), (X - 0.3, top, z), (0, top + up - 0.12, z)]
        g = B.mesh_from([C @ Vector(p) for p in tri], [(0, 1, 2) if s > 0 else (0, 2, 1)], uid("tri"))
        solid(g, 0x35607a if s > 0 else LIME, 0.05)
        parts.append(g)
    disc_ = cyl(0.55, 0.55, 0.12, 16)
    at(disc_, 0, top + 0.72, Z - 0.3, rx=math.pi / 2)
    solid(disc_, 0xd9b45a, 0.1, 4)
    parts.append(disc_)
    done("library", parts, ao=(12, 1.2, 0.5), hard=40)


def warehouse():
    """A long shed for the harbour, 9 x 5: thick walls, two wide doors at +z, and what came off the last ship stacked against them."""
    parts, W, D, H = [], 8.6, 4.8, 3.1
    body = box(W, H + 0.3, D, bevel=0.02)
    S.subdiv(body, 6)
    at(body, 0, H / 2 - 0.15, 0)
    coursed(body, 0xc8b28a, 3, course=0.4, block=0.8, gap=0.06, var=0.12)
    parts.append(body)
    for x in (-2.2, 2.2):
        hole = box(1.9, 2.2, 0.06, bevel=0)
        at(hole, x, 1.1, D / 2 + 0.005)
        solid(hole, 0x1a120c, 0.05)
        parts.append(hole)
        for k in (-1, 1):
            leaf = box(0.95, 2.15, 0.09, bevel=0.01)
            at(leaf, x + k * 1.35, 1.1, D / 2 + 0.33, ry=-k * 0.75)
            wood(leaf, 0x5a3b22, 0x7a5434, along="y", seed=x + k)
            parts.append(leaf)
        lin_ = box(2.4, 0.26, 0.3, bevel=0.02)
        at(lin_, x, 2.34, D / 2)
        solid(lin_, 0xd8c6a0, 0.08, 2, x)
        parts.append(lin_)
    X, Z = W / 2 + 0.4, D / 2 + 0.4
    for s in (-1, 1):
        parts.append(tiles(slab(((-s * X, H, s * Z), (s * X, H, s * Z), (s * X, H + 1.35, 0), (-s * X, H + 1.35, 0)), 0.12, 4), "x", 5 + s))
        tri = B.mesh_from([C @ Vector(p) for p in ((s * W / 2, H - 0.02, D / 2), (s * W / 2, H - 0.02, -D / 2), (s * W / 2, H + 1.25, 0))], [(0, 1, 2) if s > 0 else (0, 2, 1)], uid("tri"))
        solid(tri, 0xc8b28a, 0.08)
        parts.append(tri)
    rnd = random.Random(9)
    for i in range(11):                               # two-handled jars for oil and wine, leaned on each other
        j = lathe([(0.03, 0), (0.1, 0.16), (0.2, 0.5), (0.21, 0.72), (0.09, 0.92), (0.08, 1.06), (0.11, 1.1)], 9)
        at(j, -0.95 + (i % 6) * 0.38, 0, D / 2 + 0.3 + (i // 6) * 0.36, rx=-0.16, rz=rnd.uniform(-0.09, 0.09))
        solid(j, rnd.choice((CLAY, 0xc27a4a, 0xa8573a)), 0.12, 5, i)
        parts.append(j)
    for i, (x, y) in enumerate(((3.75, 0), (4.05, 0.42), (3.45, 0.42), (3.75, 0.84))[:3]):
        sack = sph(0.42, 9, 6)
        at(sack, x, 0.26 + y, D / 2 + 0.75, s=(1.05, 0.62, 0.8))
        solid(sack, (0xc6ad7c, 0xb89c68, 0xd2bc90)[i], 0.12, 6, i)
        parts.append(sack)
    done("warehouse", parts, ao=(10, 1, 0.5), hard=40)


def road_slab():
    """Two metres of the empire's road along z, 3 m wide: many-sided stones fitted close, and a kerb each side."""
    rnd, parts = random.Random(312), []
    for i in range(3):
        for j in range(4):
            x, z = -1.05 + j * 0.7 + (i % 2) * 0.18 - 0.09, -0.68 + i * 0.68
            n, a0 = rnd.choice((5, 6, 6)), rnd.uniform(0, 3)
            pts = [(x + math.cos(a0 + k / n * math.tau) * rnd.uniform(0.36, 0.42), z + math.sin(a0 + k / n * math.tau) * rnd.uniform(0.35, 0.4)) for k in range(n)]
            y = 0.1 + rnd.uniform(-0.012, 0.014)
            vs = [C @ Vector((px, y, pz)) for px, pz in pts] + [C @ Vector((x + (px - x) * 1.05, -0.1, z + (pz - z) * 1.05)) for px, pz in pts]
            o = B.mesh_from(vs, [tuple(range(n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], uid("flag"))
            recalc(o)
            solid(o, rnd.choice((0x8c867a, 0x9a9486, 0x7e786c)), 0.1, 3, i + j)
            parts.append(o)
    bed = box(3.0, 0.16, 2.06, bevel=0)
    at(bed, 0, -0.02, 0)
    solid(bed, 0x6e6250, 0.12, 4)
    parts.append(bed)
    for s in (-1, 1):
        k = box(0.24, 0.3, 2.04, bevel=0.03)
        at(k, s * 1.5, 0.05, 0)
        solid(k, 0xa8a294, 0.1, 2, s)
        parts.append(k)
    done("road_slab", parts, ao=(6, 0.2, 0.35), hard=40)


def milestone():
    """A column by the road with a number cut in it: how far it is to the city that built the road."""
    base = box(0.8, 0.5, 0.8, bevel=0.03)
    at(base, 0, 0.12, 0)
    solid(base, 0xb8ae98, 0.1, 3)
    col = lathe([(0.27, 0.3), (0.26, 1.2), (0.25, 1.95), (0.2, 2.02), (0, 2.04)], 14)
    solid(col, 0xc8bfa8, 0.1, 3, 2)
    pics, on = [], lambda u, v: (math.sin(u / 0.262) * 0.272, v, math.cos(u / 0.262) * 0.272)
    marks = [stroke((-0.16 + i * 0.075, 1.62), (-0.16 + i * 0.075 + (0.03 if i % 2 else 0), 1.76), 0.018) for i in range(5)]
    marks += [stroke((-0.15 + i * 0.06, 1.38), (-0.15 + i * 0.06, 1.5), 0.016) for i in range(6)]
    marks += [stroke((-0.12, 1.02), (0.0, 1.24), 0.024), stroke((0.0, 1.02), (-0.12, 1.24), 0.024), stroke((0.06, 1.02), (0.06, 1.24), 0.024), stroke((0.12, 1.02), (0.12, 1.24), 0.024)]
    pics.append(decal(marks, on, 0x5a2a20, 0.05))
    done("milestone", [base, col, *pics], ao=(8, 0.4, 0.4), hard=40)


JOBS = {
    "aqueduct": aqueduct, "aqueduct_end": aqueduct_end, "library": library, "warehouse": warehouse, "road_slab": road_slab, "milestone": milestone,
    "hall_court": hall_court, "acropolis": acropolis, "temple": temple, "stoa": stoa, "fountain": fountain, "cistern": cistern, "ward_roof": ward,
    "pyre": pyre, "bema": bema, "gate_tower": gate_tower, "quay": quay, "shack0": lambda: shack("shack0", 31), "shack1": lambda: shack("shack1", 47),
    "tent0": lambda: tent("tent0", 61, 0xcbbf9e, 0x8a4a38), "tent1": lambda: tent("tent1", 73, 0x8a7a62, 0xd2c6a8), "farm_burnt": farm_burnt,
    "jar_black": lambda: jar("jar_black", CLAY, BLACK), "jar_red": lambda: jar("jar_red", BLACK, 0xc06a3c),
    "shield_hoplite": lambda: bowl_shield("shield_hoplite", 81, OWL), "shield_laconian": lambda: bowl_shield("shield_laconian", 82, LAMBDA, 0x8a2418),
    "helm_hoplite": helm_hoplite, "helm_laconian": helm_laconian, "spear_long": spear_long,
    "handcart": handcart, "shutter": shutters, "voyager": voyager, "gangway": gangway,
}


def main():
    B.reset()
    for k, fn in JOBS.items():
        if not ONLY or k in ONLY:
            fn()
    for n in ("hall_court", "acropolis", "temple", "stoa", "fountain", "farm_burnt", "gate_tower", "ward_roof", "shack0", "shack1", "tent0", "tent1", "quay", "jar_black", "jar_red", "handcart", "shield_hoplite", "shield_laconian", "helm_hoplite", "voyager", "aqueduct", "aqueduct_end", "library", "warehouse"):
        if not ONLY:
            S.add_lo(n, ratio=0.25)

    if B.PREVIEW:
        def show(name, items, dist, cy, angles=(-30, 35)):
            if not any(o.name in items for o in built):
                return
            for o in built:
                o.hide_render = o.name not in items
                p = items.get(o.name, 0)
                o.location = p if isinstance(p, tuple) else (p, 0, 0)
            B.preview(name, center=(0, 0, cy), dist=dist, angles=angles)
        show("court", {"hall_court": 0}, 46, 1.8, (-25, 150))
        show("rock", {"acropolis": 0, "temple": (0, 0, 7)}, 120, 5, (-28, 60))
        show("temple", {"temple": 0}, 60, 3, (-28, 5))
        show("stoa", {"stoa": 0}, 48, 2, (-20, 25))
        show("water", {"fountain": -1.6, "cistern": 3, "cistern_lid": (3, -3.4, 0)}, 32, 1.4, (-15, 25))
        show("ward", {"ward_roof": 0, "sickbed": 0}, 48, 1.5, (-20, 40))
        show("small", {"pyre": -3, "bema": 0, "jar_black": (2, -0.5, 0), "jar_red": (2.7, -0.5, 0)}, 28, 0.7, (-10, 25))
        show("jars", {"jar_black": -0.35, "jar_red": 0.35}, 5, 0.3, (0, 40))
        show("poor", {"shack0": -4.6, "tent0": -1.4, "tent1": 1.6, "shack1": 5}, 48, 1, (-15, 30))
        show("gate", {"gate_tower": -4, "farm_burnt": 3}, 48, 2.6, (-20, 30))
        show("quay", {"quay": 0}, 50, 0, (0,))
        show("carts", {"handcart": 0, "handcart_wheel": (1.4, 0, 0.5), "doorleaf": 2.2, "shutter": 3.4}, 26, 0.9, (-35, 40))
        show("ship", {"voyager": 0}, 74, 3.2, (-35, 35, 90, 180))
        show("arms", {"shield_hoplite": -0.5, "shield_laconian": 0.5, "spear_long": 1.05}, 8, 0.1, (0, 40))
        show("helms", {"helm_hoplite": -0.25, "helm_laconian": 0.25}, 3.4, 0.03, (0, 40, 160))
        show("later", {"library": -7, "warehouse": 6}, 84, 3, (-28, 30))
        show("bays", {"aqueduct": (-3, 0, 7), "aqueduct_end": (6, 0, 0)}, 60, 2, (-25, 25))
        show("road", {"road_slab": 0, "milestone": 2.2}, 16, 0.7, (-25, 40))
        for o in built:
            o.location = (0, 0, 0)
            o.hide_render = False
    if not ONLY:
        B.export(os.path.join(OUT, "epoch5.glb"))


if __name__ == "__main__":
    main()
