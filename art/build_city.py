"""Builds the parts of the city of 2879 in Blender and exports them to one GLB.

    blender -b --factory-startup -P art/build_city.py -- public/models

A kit, not buildings: src/citykit.ts stacks these into as many different buildings as it likes. Authored in three.js space
(Y up, the street toward +Z), one bay wide and one floor high:

    a bay is 3 m wide (x -1.5 .. 1.5), an upper floor 3.4 m, the ground floor 4.2 m; the wall's face is at z = 0 and the
    building is behind it (-z). Anything that stands out from the wall (balconies, awnings) is at +z.

Every part is split by what it is made of, and the game gives each its own surface:
    brick, stone, concrete   walls, painted near white: the building's colour is multiplied in
    metal, dark, trim        painted as they are
    pane                     glass; the game draws the room behind it
    neon                     lit signs and strips

`gut0-2` are what is behind a wall that has been blown off: floor, ceiling, back wall, bent rods. `*_torn*` are walls with a
piece missing, bitten out brick by brick.
"""
import bpy, math, os, random, sys
from mathutils import Vector, Matrix, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
B.PREVIEW = None

W, FL, GF = 3.0, 3.4, 4.2
HW = W / 2
WALL = 0xE8E4DE
SILL = 0xF4F0E8


class Kit:
    """Faces with their own corners (so edges stay crisp), each with a material and a colour."""

    def __init__(self, name):
        self.name, self.v, self.f, self.mats, self.cols = name, [], [], [], []

    def quad(self, pts, mat, hex_, var=0.07, seed=0.0):
        i = len(self.v)
        c = Vector(B.srgb(hex_))
        for p in pts:
            p = Vector(p)
            self.v.append(p)
            self.cols.append(c * (1 + var * noise.noise(p * 1.3 + Vector((seed, 3.1, 0)))))
        self.f.append(tuple(range(i, i + len(pts))))
        self.mats.append(mat)

    def box(self, x, y, z, sx, sy, sz, mat, hex_, m=None, ch=0.0, skip=""):
        """A box centred on (x, y, z); `ch` chamfers the edges that run along x on the street side, where light catches."""
        a, b, c = sx / 2, sy / 2, sz / 2
        prof = [(-c, -b), (c - ch, -b), (c, -b + ch), (c, b - ch), (c - ch, b), (-c, b)] if ch else [(-c, -b), (c, -b), (c, b), (-c, b)]
        self.extrude(prof, x - a, x + a, mat, hex_, at=(y, z), m=m, skip=skip)

    def extrude(self, prof, x0, x1, mat, hex_, at=(0, 0), m=None, skip="", caps=True):
        """A (z, y) outline, counter-clockwise seen from +x... carried from x0 to x1: cornices, sills, ledges, bars."""
        y0, z0 = at
        M = m or Matrix()
        P = lambda x, q: M @ Vector((x, q[1] + y0, q[0] + z0))
        n = len(prof)
        for i in range(n):
            p, q = prof[i], prof[(i + 1) % n]
            if "b" in skip and abs(p[0] - q[0]) < 1e-6 and p[0] == min(t[0] for t in prof):
                continue
            self.quad([P(x0, p), P(x0, q), P(x1, q), P(x1, p)][::-1], mat, hex_)
        if caps:
            self.quad([P(x1, q) for q in prof][::-1], mat, hex_)
            self.quad([P(x0, q) for q in prof], mat, hex_)

    def rod(self, a, b, r, mat, hex_, segs=5):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        u = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized()
        w = d.cross(u)
        ring = [u * math.cos(i / segs * math.tau) * r + w * math.sin(i / segs * math.tau) * r for i in range(segs)]
        for i in range(segs):
            j = (i + 1) % segs
            self.quad([a + ring[i], a + ring[j], b + ring[j], b + ring[i]], mat, hex_, 0.03)

    def drum(self, x, y, z, r0, r1, h, mat, hex_, segs=12, lid=True):
        P = lambda i, r, yy: (x + math.cos(i / segs * math.tau) * r, yy, z + math.sin(i / segs * math.tau) * r)
        for i in range(segs):
            self.quad([P(i, r0, y), P(i, r1, y + h), P(i + 1, r1, y + h), P(i + 1, r0, y)], mat, hex_, 0.12)
        if lid and r1 > 0.02:
            self.quad([P(i, r1, y + h) for i in range(segs)][::-1], mat, hex_)

    def panel(self, xs, ys, solid, depth, mat, hex_, back=False, z=0.0, edge=False):
        """A wall as a grid of cells. Where one is missing, the wall shows how thick it is."""
        nx, ny = len(xs) - 1, len(ys) - 1
        S = [[solid((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2) for j in range(ny)] for i in range(nx)]
        for i in range(nx):
            for j in range(ny):
                if not S[i][j]:
                    continue
                x0, x1, y0, y1 = xs[i], xs[i + 1], ys[j], ys[j + 1]
                self.quad([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], mat, hex_, 0.09)
                if back:
                    self.quad([(x1, y0, z - depth), (x0, y0, z - depth), (x0, y1, z - depth), (x1, y1, z - depth)], "trim", 0x9a9288, 0.1)
                gone = lambda a, b: (not S[a][b]) if 0 <= a < nx and 0 <= b < ny else edge
                zb = z - depth
                if gone(i - 1, j): self.quad([(x0, y0, zb), (x0, y0, z), (x0, y1, z), (x0, y1, zb)], mat, hex_)
                if gone(i + 1, j): self.quad([(x1, y0, z), (x1, y0, zb), (x1, y1, zb), (x1, y1, z)], mat, hex_)
                if gone(i, j + 1): self.quad([(x0, y1, z), (x1, y1, z), (x1, y1, zb), (x0, y1, zb)], mat, hex_)
                if gone(i, j - 1): self.quad([(x0, y0, zb), (x1, y0, zb), (x1, y0, z), (x0, y0, z)], mat, hex_)

    def pane(self, x0, x1, y0, y1, z):
        self.quad([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], "pane", 0xFFFFFF, 0)

    def done(self, rays=14, dist=0.7, strength=0.65):
        me = bpy.data.meshes.new(self.name)
        C = lambda p: (p.x, -p.z, p.y)
        me.from_pydata([C(p) for p in self.v], [], self.f)
        slots = sorted(set(self.mats))
        for s in slots:
            me.materials.append(B.material(s, (1, 1, 1)))
        for p, s in zip(me.polygons, self.mats):
            p.material_index = slots.index(s)
            p.use_smooth = False
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(self.cols):
            a.data[i].color = (*c, 1)
        me.color_attributes.active_color = a
        # Glass is left out of the shadows: it gets none and throws none.
        B.bake_ao([ob], rays=rays, dist=dist, strength=strength)
        for p, s in zip(me.polygons, self.mats):
            if s in ("pane", "neon"):
                for i in p.vertices:
                    a.data[i].color = (*self.cols[i], 1)
        print("BUILT", self.name, sum(len(f) - 2 for f in self.f), "tris")


def lines(a, b, step, *extra):
    n = max(1, round((b - a) / step))
    pts = [a + (b - a) * i / n for i in range(n + 1)]
    pts = [p for p in pts if all(abs(p - e) > step * 0.45 for e in extra) or p in (a, b)]
    return sorted(set(pts + list(extra)))


def grid(h, *ops):
    """Lines through every edge of every opening, and enough between them for shade and soot to show."""
    xs = [e for o in ops for e in (o[0], o[1])]
    ys = [e for o in ops for e in (o[2], o[3])]
    return lines(-HW, HW, 0.75, *sorted(set(xs))), lines(0, h, 0.7, *sorted(set(ys)))


def holes(*ops):
    return lambda x, y: not any(a < x < b and c < y < d for a, b, c, d in ops)


def window(k, x0, x1, y0, y1, z, cols=2, rows=2, hex_=0x2A2C2E, t=0.06):
    """Frame, glazing bars and glass filling an opening, set back at z."""
    w, h, cx, cy = x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2
    for y in (y0 + t / 2, y1 - t / 2):
        k.box(cx, y, z, w, t, 0.1, "metal", hex_, skip="b")
    for x in (x0 + t / 2, x1 - t / 2):
        k.box(x, cy, z, t, h, 0.1, "metal", hex_, skip="b")
    for i in range(1, cols):
        k.box(x0 + w * i / cols, cy, z, t * 0.8, h, 0.08, "metal", hex_, skip="b")
    for i in range(1, rows):
        k.box(cx, y0 + h * i / rows, z + 0.005, w, t * 0.7, 0.06, "metal", hex_, skip="b")
    k.pane(x0, x1, y0, y1, z - 0.02)


CORNICE = [(0, 0), (0.1, 0), (0.1, 0.1), (0.2, 0.22), (0.2, 0.3), (0.38, 0.42), (0.38, 0.56), (0, 0.56)]
LEDGE = [(0, 0), (0.1, 0.04), (0.14, 0.1), (0.14, 0.2), (0, 0.24)]


# ------------------------------------------------------------------ walls, one bay by one floor

def brick_bay(name, op=(-0.65, 0.65, 0.85, 2.75), sash=True):
    k = Kit(name)
    xs, ys = grid(FL, op)
    k.panel(xs, ys, holes(op), 0.28, "brick", WALL)
    x0, x1, y0, y1 = op
    k.extrude([(-0.2, 0), (0.12, 0), (0.14, 0.04), (0.14, 0.1), (-0.2, 0.14)], x0 - 0.12, x1 + 0.12, "stone", SILL, at=(y0 - 0.14, 0))
    # A flat arch: a keystone between splayed stones.
    for i in range(5):
        t = (i - 2) / 2
        k.box(t * 0.62, y1 + 0.17, 0.02, 0.29, 0.34 if i != 2 else 0.44, 0.1, "stone", SILL, ch=0.02, m=None)
    window(k, x0, x1, y0, y1, -0.2, 2, 2 if sash else 3)
    k.done()


def brick_blank():
    k = Kit("brick_blank")
    xs, ys = grid(FL)
    k.panel(xs, ys, holes(), 0.28, "brick", WALL)
    k.done()


def stone_bay(name, balcony):
    k = Kit(name)
    op = (-0.7, 0.7, 0.3 if balcony else 0.75, 2.8)
    xs, ys = grid(FL, op)
    k.panel(xs, ys, holes(op), 0.3, "stone", WALL)
    x0, x1, y0, y1 = op
    for s in (-1, 1):                                                  # moulded surround
        k.box(s * 0.8, (y0 + y1) / 2, 0.03, 0.2, y1 - y0, 0.1, "stone", SILL, ch=0.0)
        k.box(s * 0.8, y1 + 0.02, 0.08, 0.24, 0.16, 0.2, "stone", SILL, ch=0.03)     # brackets
    k.extrude([(0, 0), (0.16, 0), (0.22, 0.08), (0.22, 0.16), (0, 0.24)], -1.0, 1.0, "stone", SILL, at=(y1 + 0.1, 0))
    window(k, x0, x1, y0, y1, -0.22, 2, 3)
    if balcony:
        k.extrude([(0, 0), (0.75, 0.05), (0.85, 0.1), (0.85, 0.2), (0, 0.2)], -1.2, 1.2, "stone", SILL, at=(0.06, 0))
        for s in (-1, 1):
            k.extrude([(0, 0), (0.12, 0), (0.6, 0.34), (0, 0.34)], s * 0.85 - 0.1, s * 0.85 + 0.1, "stone", SILL, at=(-0.28, 0))
        for i in range(15):
            x = -1.12 + i * 0.16
            k.box(x, 0.75, 0.78, 0.025, 0.95, 0.025, "dark", 0x1C1D20)
        for s in (-1, 1):
            for i in range(4):
                k.box(s * 1.12, 0.75, 0.12 + i * 0.18, 0.025, 0.95, 0.025, "dark", 0x1C1D20)
            k.box(s * 1.12, 1.24, 0.4, 0.05, 0.05, 0.8, "dark", 0x1C1D20)
        k.box(0, 1.24, 0.78, 2.3, 0.05, 0.06, "dark", 0x1C1D20)
        k.box(0, 0.36, 0.78, 2.3, 0.03, 0.04, "dark", 0x1C1D20)
    else:
        k.extrude([(0, 0), (0.12, 0), (0.18, 0.06), (0.18, 0.14), (0, 0.16)], -0.95, 0.95, "stone", SILL, at=(y0 - 0.16, 0))
    k.done()


def ribbon_bay():
    """Cast concrete: a deep band of windows between slabs, with a fin at each joint."""
    k = Kit("concrete_bay")
    op = (-1.36, 1.36, 1.05, 2.75)
    xs, ys = grid(FL, op)
    k.panel(xs, ys, holes(op), 0.45, "concrete", WALL)
    window(k, *op, -0.38, 4, 1, 0x3A3E42)
    k.extrude([(0, 0), (0.22, 0.02), (0.3, 0.1), (0.3, 0.86), (0.24, 0.94), (0, 0.98)], -1.34, 1.34, "concrete", WALL, at=(0.03, 0))
    for s in (-1, 1):
        k.box(s * 1.43, FL / 2, 0.18, 0.14, FL, 0.36, "concrete", WALL)
    for i in range(3):                                                 # water stains' drip slots
        k.box(-0.9 + i * 0.9, 0.16, 0.3, 0.1, 0.05, 0.03, "dark", 0x151515)
    k.done()


def concrete_blank():
    k = Kit("concrete_blank")
    xs, ys = grid(FL)
    k.panel(xs, ys, holes(), 0.3, "concrete", WALL)
    k.box(0, 0.06, 0.03, W, 0.12, 0.06, "concrete", WALL, ch=0.02)
    k.done()


def glass_bay():
    """The newest of them: glass from floor to floor, hung on metal fins, a line of light at each floor."""
    k = Kit("glass_bay")
    k.pane(-HW, HW, 0.5, 3.3, -0.12)
    k.box(0, 0.24, -0.02, W, 0.5, 0.2, "metal", 0x4C5660, ch=0.03)     # spandrel
    k.box(0, 3.34, -0.02, W, 0.12, 0.2, "metal", 0x4C5660)
    k.box(0, 0.515, 0.05, W, 0.03, 0.04, "neon", 0x9FE8FF)
    for x in (-HW, -0.5, 0.5, HW):
        deep = abs(x) > 1
        k.box(x, FL / 2, 0.12 if deep else -0.04, 0.09 if deep else 0.05, FL, 0.44 if deep else 0.12, "metal", 0x68737C, ch=0.02)
    k.box(0, 1.35, -0.06, W, 0.05, 0.1, "metal", 0x4C5660)
    k.done()


# ------------------------------------------------------------------ the ground floor, 4.2 m

def shop(name, hex_, wall):
    """A shop: piers, a sign board, big panes over a tiled riser, the door set back between them."""
    k = Kit(name)
    op = (-1.28, 1.28, 0.0, 3.0)
    xs, ys = grid(GF, op)
    k.panel(xs, ys, holes(op), 0.4, wall, WALL)
    for s in (-1, 1):
        k.box(s * 1.39, 1.6, 0.05, 0.2, 3.2, 0.12, "trim", hex_, ch=0.02)
        k.box(s * 1.39, 0.2, 0.09, 0.24, 0.4, 0.2, "trim", hex_, ch=0.03)
    k.box(0, 3.42, 0.08, W - 0.02, 0.62, 0.18, "trim", hex_, ch=0.03)    # sign board (the sign itself is the game's)
    k.extrude(LEDGE, -HW, HW, "trim", hex_, at=(3.74, 0))
    # Left: the window. Right: the door, deeper.
    k.box(-0.42, 0.25, -0.2, 1.72, 0.5, 0.14, "trim", hex_, ch=0.03)
    window(k, -1.28, 0.44, 0.5, 2.98, -0.22, 2, 1, 0x1E2022)
    k.quad([(0.44, 0, -0.16), (0.44, 0, -1.0), (0.44, 3.0, -1.0), (0.44, 3.0, -0.16)], "trim", hex_)
    k.quad([(1.28, 0, -1.0), (1.28, 0, -0.2), (1.28, 3.0, -0.2), (1.28, 3.0, -1.0)], "trim", hex_)
    k.quad([(0.44, 3.0, -0.2), (0.44, 3.0, -1.0), (1.28, 3.0, -1.0), (1.28, 3.0, -0.2)], "trim", hex_)
    window(k, 0.48, 1.26, 0.06, 2.3, -0.95, 1, 1, 0x1E2022, 0.09)
    window(k, 0.48, 1.26, 2.36, 2.98, -0.95, 1, 1, 0x1E2022)
    k.rod((0.62, 0.85, -0.84), (0.62, 1.35, -0.84), 0.02, "metal", 0x9A8A5A)
    k.done()


def shutter():
    k = Kit("shutter")
    op = (-1.28, 1.28, 0.0, 3.0)
    xs, ys = grid(GF, op)
    k.panel(xs, ys, holes(op), 0.4, "concrete", WALL)
    n = 22
    for i in range(n):                                                 # slats, with a dent where something hit it
        y0, y1 = 3.0 * i / n, 3.0 * (i + 1) / n
        for j in range(6):
            x0, x1 = -1.28 + 2.56 * j / 6, -1.28 + 2.56 * (j + 1) / 6
            d = lambda x, y: -0.2 - 0.16 * math.exp(-((x - 0.4) ** 2 + (y - 1.0) ** 2) * 2.2)
            ym = (y0 + y1) / 2
            c = 0x5C6468 if i > 6 else 0x50565A
            k.quad([(x0, y0, d(x0, y0)), (x1, y0, d(x1, y0)), (x1, ym, d(x1, ym) + 0.035), (x0, ym, d(x0, ym) + 0.035)], "metal", c)
            k.quad([(x0, ym, d(x0, ym) + 0.035), (x1, ym, d(x1, ym) + 0.035), (x1, y1, d(x1, y1)), (x0, y1, d(x0, y1))], "metal", c)
    k.box(0, 3.14, 0.1, 2.7, 0.34, 0.3, "metal", 0x3C4246, ch=0.05)
    k.box(0, 3.95, 0.03, W, 0.2, 0.1, "concrete", WALL, ch=0.03)
    k.done()


def lobby():
    """The way up to the flats: two steps, tall doors, a canopy with a light under it."""
    k = Kit("lobby")
    op = (-0.95, 0.95, 0.0, 3.3)
    xs, ys = grid(GF, op)
    k.panel(xs, ys, holes(op), 0.6, "stone", WALL)
    for s in (-1, 1):
        k.box(s * 1.12, 1.65, 0.08, 0.3, 3.3, 0.2, "stone", SILL, ch=0.0)
        k.box(s * 1.12, 2.1, 0.24, 0.1, 0.5, 0.1, "neon", 0xFFD9A0)
    k.box(0, 0.08, 0.2, 2.4, 0.16, 0.7, "stone", SILL, ch=0.02)
    k.box(0, 0.22, -0.1, 2.0, 0.16, 0.8, "stone", SILL, ch=0.02)
    for s in (-1, 1):
        window(k, min(0, s * 0.95), max(0, s * 0.95), 0.3, 2.5, -0.5, 1, 1, 0x6A5A3A, 0.1)
        k.rod((s * 0.12, 1.0, -0.4), (s * 0.12, 1.7, -0.4), 0.025, "metal", 0xA8925A)
    window(k, -0.95, 0.95, 2.56, 3.3, -0.5, 3, 1, 0x6A5A3A)
    k.box(0, 3.45, 0.6, 2.7, 0.18, 1.5, "metal", 0x34302A, ch=0.05)
    k.box(0, 3.345, 0.6, 2.2, 0.03, 0.08, "neon", 0xFFE0B0)
    for s in (-1, 1):
        k.rod((s * 1.2, 3.5, 1.25), (s * 1.2, 4.15, 0.02), 0.02, "dark", 0x202022)
    k.done()


# ------------------------------------------------------------------ what has been hit

def fine(h):
    """Brick by brick."""
    return lines(-HW, HW, 0.25), lines(0, h, 0.17)


def rag(x, y, seed):
    return noise.noise(Vector((x * 1.1, y * 1.1, seed))) * 0.75 + noise.noise(Vector((x * 4, y * 4, seed + 9))) * 0.3


def torn(name, wall, keep, h=FL, op=None, seed=0.0):
    """What is left of a bay: cells for which keep(x, y) + noise > 0, less its window."""
    k = Kit(name)
    xs, ys = fine(h)
    if op:
        xs = lines(-HW, HW, 0.25, op[0], op[1])
        ys = lines(0, h, 0.17, op[2], op[3])
    hole = holes(op) if op else (lambda x, y: True)
    ok = lambda x, y: hole(x, y) and keep(x, y) + rag(x, y, seed) > 0
    k.panel(xs, ys, ok, 0.28, wall, WALL, back=True)
    # Rods left sticking out of the break.
    rnd = random.Random(int(seed * 7) + 3)
    tries = 0
    while tries < 60:
        tries += 1
        x, y = rnd.uniform(-1.4, 1.4), rnd.uniform(0.1, h - 0.1)
        if ok(x, y) and not ok(x, y + 0.3) and hole(x, y + 0.3) and rnd.random() < 0.45:
            b = (x + rnd.uniform(-0.15, 0.15), y + rnd.uniform(0.4, 0.75), -0.14 + rnd.uniform(-0.1, 0.25))
            k.rod((x, y, -0.14), b, 0.013, "dark", 0x3A2018, 4)
    k.done()


def gut(v):
    """The room behind a missing wall: torn floor and ceiling, stained walls, a doorway, a lamp on its wire, what was in it."""
    k = Kit(f"gut{v}")
    D = 4.2
    rnd = random.Random(5 + v * 13)
    g = (1, -1, 1)[v]                                                  # the second is laid out the other way round
    n = 10
    front = [0.05 - 0.75 * abs(noise.noise(Vector((i * 0.7, 2 + v * 3, 0)))) - 0.2 * rnd.random() for i in range(n + 1)]
    front[0] = front[n] = -0.3
    for i in range(n):
        x0, x1, a, b = -HW + W * i / n, -HW + W * (i + 1) / n, front[i], front[i + 1]
        k.quad([(x0, 0, a), (x1, 0, b), (x1, 0, -D), (x0, 0, -D)], "trim", 0x6E5C48)                    # floor
        k.quad([(x0, -0.3, a), (x1, -0.3, b), (x1, 0, b), (x0, 0, a)], "concrete", 0xB8B0A4)                # broken edge
        k.quad([(x0, -0.3, -D), (x1, -0.3, -D), (x1, -0.3, b), (x0, -0.3, a)], "trim", 0x8C867C)        # ceiling below
        if i % 2:
            p = (x0, -0.12, a)
            q = (x0 + rnd.uniform(-0.1, 0.1), -0.12 - rnd.uniform(0.0, 0.5), a + rnd.uniform(0.3, 0.8))
            k.rod((x0, -0.12, a - 0.2), p, 0.014, "dark", 0x3A2018, 4)
            k.rod(p, q, 0.014, "dark", 0x3A2018, 4)
    paper = (0x8A7A62, 0x66756C, 0x8C6A58)[v]
    d0, d1 = sorted((g * 0.2, g * 1.1))
    xs, ys = lines(-HW, HW, 0.5, d0, d1), lines(0, FL - 0.3, 0.6, 2.1)
    k.panel(xs, ys, holes((d0, d1, 0, 2.1)), 0.15, "trim", paper, z=-D)                                 # back wall, a doorway
    k.quad([(d0, 0, -D - 0.14), (d1, 0, -D - 0.14), (d1, 2.1, -D - 0.14), (d0, 2.1, -D - 0.14)], "dark", 0x0A0908)
    k.box(d0 - 0.04, 1.05, -D + 0.03, 0.08, 2.1, 0.06, "trim", 0x5A4A38)
    k.box(d1 + 0.04, 1.05, -D + 0.03, 0.08, 2.1, 0.06, "trim", 0x5A4A38)
    # A cupboard, a table on its side, a mattress half out over the edge.
    if v < 2:
        k.box(g * -0.95, 0.9, -D + 0.3, 0.9, 1.8, 0.5, "trim", (0x4A382A, 0x5A5E58)[v])
        k.box(g * -0.95, 0.9, -D + 0.56, 0.03, 1.7, 0.02, "dark", 0x1A1410)
    else:                                                              # shelves, half empty
        for i in range(5):
            k.box(-0.8, 0.3 + i * 0.42, -D + 0.16, 1.1, 0.04, 0.3, "trim", 0x5A422C)
            x = -1.3
            while x < -0.35 - 0.2 * i:
                w, h = rnd.uniform(0.03, 0.09), rnd.uniform(0.18, 0.32)
                k.box(x + w / 2, 0.32 + i * 0.42 + h / 2, -D + 0.16, w, h, 0.2, "trim", rnd.choice([0x7A3A2E, 0x3A5060, 0x8A7A50, 0x44543C, 0x2E2C34]))
                x += w + rnd.choice([0.005, 0.005, 0.12])
        for s in (-1.35, -0.25):
            k.box(s, 1.1, -D + 0.16, 0.04, 2.2, 0.3, "trim", 0x5A422C)
    tip = Matrix.Translation((g * 0.5, 0.45, -2.2)) @ Matrix.Rotation(0.5 * g, 4, "Y") @ Matrix.Rotation((1.25, 0.0, 1.9)[v], 4, "X")
    if v == 1:
        tip = Matrix.Translation((-0.55, 0.62, -2.5)) @ Matrix.Rotation(0.2, 4, "Y")
    k.box(0, 0, 0, 1.2, 0.05, 0.8, "trim", 0x6A4E34, m=tip)
    for sx in (-0.5, 0.5):
        for sz in (-0.3, 0.3):
            k.box(sx, -0.3, sz, 0.05, 0.6, 0.05, "trim", 0x6A4E34, m=tip)
    if v == 0:
        bed = Matrix.Translation((-0.75, 0.14, -0.95)) @ Matrix.Rotation(0.3, 4, "Y") @ Matrix.Rotation(0.1, 4, "X")
        k.box(0, 0, 0, 0.9, 0.2, 1.7, "trim", 0x6E6A64, m=bed, ch=0.05)
    elif v == 1:                                                       # a sofa, facing the street that is not there any more
        so = Matrix.Translation((0.55, 0, -2.0)) @ Matrix.Rotation(-0.25, 4, "Y")
        k.box(0, 0.3, 0, 1.5, 0.3, 0.8, "trim", 0x5A3A34, m=so, ch=0.06)
        k.box(0, 0.65, -0.34, 1.5, 0.6, 0.2, "trim", 0x5A3A34, m=so, ch=0.06)
        for s in (-1, 1):
            k.box(s * 0.72, 0.42, 0.02, 0.16, 0.5, 0.8, "trim", 0x4E322C, m=so, ch=0.05)
    else:                                                              # a bath, hanging on by its pipes
        ba = Matrix.Translation((0.7, 0.3, -1.3)) @ Matrix.Rotation(0.15, 4, "X")
        for s in (-1, 1):
            k.box(s * 0.36, 0, 0, 0.07, 0.55, 1.6, "trim", 0xB8B4AC, m=ba)
            k.box(0, 0, s * 0.77, 0.72, 0.55, 0.07, "trim", 0xB8B4AC, m=ba)
        k.box(0, -0.24, 0, 0.7, 0.07, 1.55, "trim", 0x8A867E, m=ba)
        k.rod((1.3, 0, -2.0), (1.3, 2.6, -2.05), 0.03, "metal", 0x8A6A4A)
        k.rod((1.3, 0.9, -2.0), (0.75, 0.7, -2.0), 0.02, "metal", 0x8A6A4A)
    k.rod((0.1, FL - 0.3, -1.6), (0.18, FL - 1.1, -1.5), 0.01, "dark", 0x151515, 4)
    k.drum(0.18, FL - 1.3, -1.5, 0.16, 0.05, 0.2, "metal", 0x6A6A60, 8)
    for i in range(16):
        s = rnd.uniform(0.06, 0.24)
        m = Matrix.Translation((rnd.uniform(-1.3, 1.3), s * 0.35, rnd.uniform(-2.6, -0.5))) @ Matrix.Rotation(rnd.uniform(0, 3), 4, "Y") @ Matrix.Rotation(rnd.uniform(-0.5, 0.5), 4, "X")
        k.box(0, 0, 0, s * 1.6, s, s, "concrete", 0x9A948A, m=m)
    k.done(dist=1.4, strength=0.8)


def party():
    """The wall between two ruined rooms, from inside: 4.2 m deep, in the x = 0 plane, broken back at the street end."""
    k = Kit("party")
    D = 4.2
    for j in range(12):
        y0, y1 = (FL - 0.3) * j / 12, (FL - 0.3) * (j + 1) / 12
        f = -0.25 - 0.7 * abs(noise.noise(Vector((1, (j // 2) * 0.9, 4))))
        for s in (-1, 1):
            q = [(s * 0.08, y0, f), (s * 0.08, y0, -D), (s * 0.08, y1, -D), (s * 0.08, y1, f)]
            k.quad(q if s > 0 else q[::-1], "trim", 0x94836A)
        k.quad([(-0.08, y0, f), (0.08, y0, f), (0.08, y1, f), (-0.08, y1, f)], "brick", 0xA8A090)
    k.done()


def rubble():
    k = Kit("rubble")
    rnd = random.Random(11)
    for i in range(70):
        a, r = rnd.uniform(0, math.tau), abs(rnd.gauss(0, 1.1))
        h = max(0.0, 1.1 * math.exp(-r * r / 1.6))
        s = rnd.uniform(0.12, 0.5) * (1.25 if r < 1 else 0.8)
        m = Matrix.Translation((math.cos(a) * r * 1.3, h * rnd.uniform(0.5, 1) + s * 0.2, math.sin(a) * r * 0.8))
        m = m @ Matrix.Rotation(rnd.uniform(0, 6), 4, "Y") @ Matrix.Rotation(rnd.uniform(-0.8, 0.8), 4, "X") @ Matrix.Rotation(rnd.uniform(-0.6, 0.6), 4, "Z")
        slab = rnd.random() < 0.3
        k.box(0, 0, 0, s * (2.6 if slab else 1.4), s * (0.4 if slab else 0.9), s * 1.3, rnd.choice(["concrete", "brick", "concrete", "stone"]), 0x968C7E, m=m)
    for i in range(9):
        a = rnd.uniform(0, math.tau)
        p = Vector((math.cos(a) * 0.8, 0.5, math.sin(a) * 0.6))
        k.rod(p, p + Vector((rnd.uniform(-0.7, 0.7), rnd.uniform(0.4, 1.2), rnd.uniform(-0.5, 0.7))), 0.016, "dark", 0x3A2018, 4)
    k.done(dist=0.8, strength=0.8)


def chunks():
    """Pieces that fly when a wall goes."""
    for i, (a, b, c) in enumerate(((0.5, 0.34, 0.28), (0.9, 0.28, 0.6), (0.24, 0.1, 0.12))):
        k = Kit(f"chunk{i}")
        rnd = random.Random(40 + i)
        pts = {}
        for x in (-1, 1):
            for y in (-1, 1):
                for z in (-1, 1):
                    j = 0.28 if i < 2 else 0.05
                    pts[(x, y, z)] = (x * a / 2 * (1 - rnd.random() * j), y * b / 2 * (1 - rnd.random() * j), z * c / 2 * (1 - rnd.random() * j))
        P = lambda *q: [pts[t] for t in q]
        for f in (P((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)), P((1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)),
                  P((1, -1, 1), (1, -1, -1), (1, 1, -1), (1, 1, 1)), P((-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)),
                  P((-1, 1, 1), (1, 1, 1), (1, 1, -1), (-1, 1, -1)), P((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1))):
            k.quad(f, "trim", 0x8A8074)
        k.done()


# ------------------------------------------------------------------ what hangs on them and stands on top

def trims():
    k = Kit("cornice")
    k.extrude(CORNICE, -HW, HW, "stone", SILL)
    for i in range(6):
        k.box(-1.25 + i * 0.5, 0.34, 0.24, 0.16, 0.14, 0.2, "stone", SILL)
    k.box(0, 0.86, -0.12, W, 0.6, 0.24, "stone", SILL)
    k.box(0, 1.2, -0.12, W, 0.09, 0.34, "stone", SILL, ch=0.03)
    k.done()
    k = Kit("coping")                                                  # a plain parapet
    k.box(0, 0.4, -0.12, W, 0.8, 0.24, "concrete", WALL)
    k.box(0, 0.84, -0.12, W, 0.09, 0.36, "metal", 0x55595C, ch=0.02)
    k.done()
    k = Kit("ledge")
    k.extrude(LEDGE, -HW, HW, "stone", SILL)
    k.done()
    k = Kit("pier")                                                    # covers the corner of a building, one floor high
    for i in range(8):
        wide = 0.5 if i % 2 else 0.36
        k.box(-wide / 2 + 0.06, FL * (i + 0.5) / 8, -wide / 2 + 0.06, wide, FL / 8 - 0.03, wide, "stone", SILL, ch=0.02)
    k.done()


def escape():
    """One floor of fire escape: a grating, rails, and a ladder down to the next."""
    k = Kit("escape")
    I = 0x26221F
    for i in range(9):
        k.box(0, 0.55, 0.1 + i * 0.125, 2.7, 0.03, 0.04, "dark", I)
    for x in (-1.35, 0, 1.35):
        k.box(x, 0.52, 0.6, 0.05, 0.06, 1.15, "dark", I)
        k.rod((x, 0.5, 1.1), (x, -0.1, 0.02), 0.02, "dark", I, 4)
        k.box(x, 1.05, 1.16, 0.04, 1.0, 0.04, "dark", I)
    for y in (0.85, 1.2, 1.55):
        k.box(0, y, 1.16, 2.7, 0.03, 0.03, "dark", I)
        for s in (-1, 1):
            k.box(s * 1.35, y, 0.6, 0.03, 0.03, 1.12, "dark", I)
    a, b = Vector((-1.0, 0.55, 0.85)), Vector((1.0, -2.85, 0.85))
    for dz in (-0.22, 0.22):
        k.rod(a + Vector((0, 0, dz)), b + Vector((0, 0, dz)), 0.025, "dark", I, 4)
    for i in range(1, 11):
        p = a.lerp(b, i / 11)
        k.box(p.x, p.y, p.z, 0.2, 0.025, 0.44, "dark", I)
    k.done(rays=8)


def bits():
    k = Kit("aircon")
    k.box(0, 0, 0.28, 0.8, 0.55, 0.5, "metal", 0x8E9492, ch=0.04)
    k.drum(0, 0, 0, 0.001, 0.001, 0.001, "dark", 0x101010, 3, False)
    for i in range(5):
        k.box(0, -0.18 + i * 0.09, 0.535, 0.62, 0.035, 0.02, "dark", 0x141618)
    for s in (-1, 1):
        k.box(s * 0.3, -0.32, 0.25, 0.04, 0.1, 0.5, "dark", 0x202020)
    k.done()

    k = Kit("awning")                                                  # a torn cloth on an iron frame
    n, m = 12, 4
    z = lambda i, j: 0.1 + 1.35 * j / m
    y = lambda i, j: 3.02 - 0.75 * (j / m) - (0.05 * math.sin(i * 1.9) if j == m else 0) - 0.03 * math.sin(i / n * math.pi) * j / m
    for i in range(n):
        if i in (7, 8):
            stop = 2
        else:
            stop = m
        for j in range(stop):
            x0, x1 = -1.42 + 2.84 * i / n, -1.42 + 2.84 * (i + 1) / n
            q = [(x0, y(i, j + 1), z(i, j + 1)), (x1, y(i + 1, j + 1), z(i + 1, j + 1)), (x1, y(i + 1, j), z(i + 1, j)), (x0, y(i, j), z(i, j))]
            c = 0xE4DCCC if (i // 2) % 2 else 0x8A3A30
            k.quad(q, "trim", c, 0.15)
            k.quad([(a, b - 0.015, d) for a, b, d in q][::-1], "trim", c, 0.15)
        if stop == m:
            x0, x1, yy = -1.42 + 2.84 * i / n, -1.42 + 2.84 * (i + 1) / n, y(i, m)
            q = [(x0, yy - 0.22, z(i, m)), (x1, yy - 0.22, z(i, m)), (x1, y(i + 1, m), z(i, m)), (x0, yy, z(i, m))]
            k.quad(q, "trim", c, 0.15)
    for s in (-1, 1):
        k.rod((s * 1.42, 2.2, 0.05), (s * 1.42, 2.24, 1.45), 0.02, "dark", 0x202022, 4)
        k.rod((s * 1.42, 3.0, 0.08), (s * 1.42, 2.24, 1.45), 0.02, "dark", 0x202022, 4)
    k.rod((-1.42, 2.24, 1.45), (1.42, 2.24, 1.45), 0.02, "dark", 0x202022, 4)
    k.done()

    k = Kit("blade_sign")                                              # its face is the game's
    k.box(0, 1.3, 0.65, 0.22, 2.7, 0.9, "metal", 0x2A2D32, ch=0.0)
    for y_ in (0.4, 2.2):
        k.box(0, y_, 0.1, 0.06, 0.06, 0.25, "dark", 0x1A1A1C)
    k.done()

    k = Kit("tank")                                                    # a water tank: staves, hoops, a tin hat
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        k.rod((math.cos(a) * 1.15, 0, math.sin(a) * 1.15), (math.cos(a) * 0.95, 2.3, math.sin(a) * 0.95), 0.07, "dark", 0x2A2624, 5)
        b = a + math.tau / 4
        k.rod((math.cos(a) * 1.13, 0.2, math.sin(a) * 1.13), (math.cos(b) * 0.97, 2.1, math.sin(b) * 0.97), 0.025, "dark", 0x2A2624, 4)
    k.drum(0, 2.3, 0, 1.35, 1.25, 2.6, "trim", 0x6A4C36, 18)
    for y_ in (2.5, 3.1, 3.8, 4.5):
        k.drum(0, y_, 0, 1.37 - (y_ - 2.3) * 0.035, 1.37 - (y_ - 2.3) * 0.035, 0.05, "dark", 0x1C1A1A, 18, False)
    k.drum(0, 4.9, 0, 1.45, 0.05, 0.9, "metal", 0x50565A, 18)
    k.rod((1.3, 0.1, 0), (1.3, 4.9, 0), 0.03, "dark", 0x2A2624, 4)
    k.done(dist=1.2)

    k = Kit("plant")                                                   # fans and ducts
    k.box(0, 0.75, 0, 2.6, 1.3, 1.7, "metal", 0x7C8486, ch=0.05)
    for s in (-1, 1):
        k.drum(s * 0.65, 1.4, 0, 0.5, 0.5, 0.25, "metal", 0x5C6466, 14, False)
        k.drum(s * 0.65, 1.42, 0, 0.48, 0.48, 0.06, "dark", 0x0C0D0E, 14)
        for i in range(3):
            m = Matrix.Translation((s * 0.65, 1.56, 0)) @ Matrix.Rotation(i * math.pi / 3, 4, "Y")
            k.box(0, 0, 0, 0.95, 0.02, 0.1, "metal", 0x9AA0A2, m=m)
    for i in range(7):
        k.box(0, 0.35 + i * 0.13, 0.86, 2.2, 0.05, 0.04, "dark", 0x1A1C1E)
    k.box(1.9, 0.5, 0.2, 1.4, 0.45, 0.45, "metal", 0x8A9092, ch=0.03)
    k.box(2.55, 0.25, 0.2, 0.45, 0.6, 0.45, "metal", 0x8A9092, ch=0.03)
    k.done(dist=1.0)

    k = Kit("mast")
    for i in range(3):
        a = i / 3 * math.tau
        k.rod((math.cos(a) * 0.4, 0, math.sin(a) * 0.4), (math.cos(a) * 0.06, 7, math.sin(a) * 0.06), 0.03, "dark", 0x3A2A28, 4)
        for j in range(9):
            b = a + math.tau / 3
            r0, r1 = 0.4 - 0.34 * j / 9, 0.4 - 0.34 * (j + 1) / 9
            k.rod((math.cos(a) * r0, 7 * j / 9, math.sin(a) * r0), (math.cos(b) * r1, 7 * (j + 1) / 9, math.sin(b) * r1), 0.015, "dark", 0x3A2A28, 4)
    k.rod((0, 7, 0), (0, 9, 0), 0.02, "dark", 0x3A2A28, 4)
    for y_ in (4.6, 5.6):
        k.drum(0.1, y_, 0.3, 0.35, 0.35, 0.12, "metal", 0x9AA0A2, 10)
    k.done(rays=8)


def main():
    B.reset()
    brick_bay("brick_bay")
    brick_blank()
    stone_bay("stone_bay", False)
    stone_bay("stone_balcony", True)
    ribbon_bay()
    concrete_blank()
    glass_bay()
    shop("shop_green", 0x2A4238, "brick")
    shop("shop_red", 0x5A2A26, "stone")
    shop("shop_dark", 0x26282C, "concrete")
    shutter()
    lobby()
    WIN = (-0.7, 0.7, 0.75, 2.8)
    RIB = (-1.36, 1.36, 1.05, 2.75)
    for wall, op in (("stone", WIN), ("concrete", RIB)):
        torn(f"{wall}_torn_r", wall, lambda x, y: (-0.35 - x) * 1.1, op=None if wall == "concrete" else op, seed=1.5)      # its right side gone
        torn(f"{wall}_torn_l", wall, lambda x, y: (x - 0.35) * 1.1, op=None if wall == "concrete" else op, seed=4.5)       # its left side gone
        torn(f"{wall}_torn_top", wall, lambda x, y: (1.0 - y) * 1.1, op=op if wall == "stone" else None, seed=7.5)          # only the foot of it left
        torn(f"{wall}_torn_foot", wall, lambda x, y: (y - 2.5) * 1.1, op=None, seed=2.5)                                  # only the head of it left
    for v in range(3):
        gut(v)
    party()
    rubble()
    chunks()
    trims()
    escape()
    bits()
    B.add_lods = lambda *a, **k: None
    B.export(os.path.join(OUT, "city.glb"))


main()
