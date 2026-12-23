"""Builds Epoch's buildings and the intro's machines in Blender and exports them to one GLB.

    blender -b --factory-startup -P art/build_structures.py -- public/models [preview_dir]

Same toolkit as the characters and props (art/build_models.py, art/build_props.py): bevelled and subdivided
shapes, noise for lumps and wear, booleans for doorways, ray-traced AO and paint baked into vertex colours.

Everything here is authored in three.js space (Y up, fronts and doorways toward +Z) and converted to Blender's
(Z up, -Y forward) as it's built, so the glTF export lands back where the game expects it.

Buildings are whole meshes: hut0-2, rack, stake0-1, quern, granary, house0-2, storehouse, furnace, cart0-1,
pot, ziggurat, archive, and the elders' houses of the later lands (roundhouse, hall_mud, hall_stone). The intro's machines are exported part by part, each modelled around its joint so the
game's pivots animate them: robot_pelvis / robot_torso / robot_gun / robot_arm / robot_thigh / robot_shin,
walker_hull / walker_thigh / walker_shin, drone_body; and whole: jet, rifle.
"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Matrix, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402
import build_props as P  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
B.PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 else None
os.makedirs(OUT, exist_ok=True)

built = []
_n = [0]


def uid(p="o"):
    _n[0] += 1
    return f"{p}{_n[0]}"


# ------------------------------------------------------------------ three.js-space modelling

C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # three (x, y, z) -> blender (x, -z, y)
Ci = C.inverted()


def T(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def R(rx=0, ry=0, rz=0):
    """three.js Euler 'XYZ'."""
    return Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rz, 4, "Z")


def S(x=1, y=1, z=1):
    return Matrix.Diagonal((x, y, z, 1))


def tf(ob, m):
    """Transform a mesh by a three.js-space matrix."""
    ob.data.transform(C @ m @ Ci)
    ob.data.update()
    return ob


def at(ob, x=0, y=0, z=0, rx=0, ry=0, rz=0, s=None):
    m = T(x, y, z) @ R(rx, ry, rz)
    if s:
        m = m @ S(*s)
    return tf(ob, m)


def v3(co):
    """Blender coordinate -> three.js coordinate."""
    return Vector((co.x, co.z, -co.y))


def box(sx, sy, sz, bevel=0.02, sub=0):
    ob = B.rbox(uid("box"), (0, 0, 0), (sx, sz, sy), bevel=bevel)
    if sub:
        subdiv(ob, sub)
    return ob


def subdiv(ob, levels, simple=True):
    m = ob.modifiers.new("sub", "SUBSURF")
    m.levels = levels
    m.subdivision_type = "SIMPLE" if simple else "CATMULL_CLARK"
    B.apply_mods(ob)
    return ob


def cyl(rt, rb, h, segs=8, caps=True, rings=1):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=rb, radius2=rt, depth=h)
    if rings > 1:
        side = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1e-6]
        bmesh.ops.subdivide_edges(bm, edges=side, cuts=rings - 1, use_grid_fill=False)
    return P.bm_object(bm, uid("cyl"))


def sph(r, segs=12, rings=8):
    return B.sphere(uid("sph"), (0, 0, 0), r, segs, rings)


def lathe(pts, segs=12, close_top=False):
    """Revolve (radius, height) points about three.js Y."""
    verts, faces = [], []
    n = len(pts)
    for i in range(segs):
        a = i / segs * math.tau
        for r, y in pts:
            verts.append(Vector((math.cos(a) * r, y, math.sin(a) * r)))
    for i in range(segs):
        j = (i + 1) % segs
        for k in range(n - 1):
            faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    ob = B.mesh_from([C @ v for v in verts], faces, uid("lathe"))
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return ob


def sharp(ob, angle=35):
    """Hard edges stay hard, curved faces stay smooth (exported as split normals)."""
    B.smooth(ob)
    m = ob.modifiers.new("es", "EDGE_SPLIT")
    m.split_angle = math.radians(angle)
    B.apply_mods(ob)
    return ob


def carve(ob, x, y, z, sx, sy, sz):
    """Cut a box (three.js space) out of `ob`: doorways, windows, mouths."""
    c = box(sx, sy, sz, bevel=0.005)
    at(c, x, y, z)
    m = ob.modifiers.new("bool", "BOOLEAN")
    m.operation = "DIFFERENCE"
    m.object = c
    try:
        m.solver = "EXACT"
    except TypeError:
        pass
    c.hide_set(True)
    B.apply_mods(ob)
    bpy.data.objects.remove(c)
    return ob


def lumps(ob, amp, freq, seed=0.0):
    B.displace(ob, amp, freq, seed=seed)
    return ob


# ------------------------------------------------------------------ paint

def lin(h):
    return Vector(B.srgb(h))


def solid(ob, hex_, var=0.08, freq=4.0, seed=0.0):
    c = lin(hex_)

    def f(co, n):
        k = 1 + var * noise.noise(co * freq + Vector((seed, 0, 0)))
        return tuple(c * k)
    B.paint(ob, f)
    return ob


def mud(ob, hex_, seed=0.0, course=0.24, holes=()):
    """Mud brick: courses of slightly different bricks, mortar lines, damp darkening near the ground,
    near-black inside any of `holes` (three.js boxes: cx, cy, cz, sx, sy, sz)."""
    c = lin(hex_)

    def f(co, n):
        p = v3(co)
        for hx, hy, hz, sx, sy, sz in holes:
            if abs(p.x - hx) < sx / 2 + 0.02 and abs(p.y - hy) < sy / 2 + 0.02 and abs(p.z - hz) < sz / 2 + 0.02:
                return tuple(lin(0x140e0a))
        row = math.floor(p.y / course)
        brick = noise.noise(Vector((math.floor((p.x + p.z + row * 0.17) / 0.42), row, seed))) * 0.07
        mortar = 0.9 if (p.y / course) % 1 < 0.14 else 1.0
        damp = 0.82 + 0.18 * min(1, max(0, p.y / 0.6))
        k = (1 + brick + 0.06 * noise.noise(co * 3 + Vector((seed, 1, 0)))) * mortar * damp
        return tuple(c * k)
    B.paint(ob, f)
    return ob


def wood(ob, c0=0x5a3b22, c1=0x7a5434, along="y", seed=0.0):
    a, b = lin(c0), lin(c1)

    def f(co, n):
        p = v3(co)
        g = {"x": (p.y, p.z), "y": (p.x, p.z), "z": (p.x, p.y)}[along]
        grain = noise.noise(Vector((g[0] * 18, g[1] * 18, seed)))
        return tuple(a.lerp(b, 0.5 + 0.5 * grain))
    B.paint(ob, f)
    return ob


def thatch(ob, c0=0x9a7e3e, c1=0xd8bc6a, seed=0.0):
    a, b = lin(c0), lin(c1)

    def f(co, n):
        p = v3(co)
        ang = math.atan2(p.z, p.x)
        streak = noise.noise(Vector((ang * 14, p.y * 1.5, seed)))
        return tuple(a.lerp(b, 0.55 + 0.45 * streak))
    B.paint(ob, f)
    return ob


def metal(ob, hex_, panel=0.12, seed=0.0, rust=0.0):
    """Machine plating: big panels of slightly different shades, darker seams, a little grime low down."""
    c = lin(hex_)
    rc = lin(0x5a3426)

    def f(co, n):
        p = v3(co)
        cell = Vector((math.floor(p.x / 0.6), math.floor(p.y / 0.6), math.floor(p.z / 0.6)))
        k = 1 + panel * noise.noise(cell * 1.7 + Vector((seed, 0, 0)))
        fr = [abs((v / 0.6) % 1 - 0.5) for v in (p.x, p.y, p.z)]
        if max(fr) > 0.47:
            k *= 0.7
        col = c * k
        if rust:
            r = max(0, noise.noise(co * 2.3 + Vector((seed, 2, 0))) - 0.2) * rust
            col = col.lerp(rc, min(1, r))
        return tuple(col)
    B.paint(ob, f)
    return ob


# ------------------------------------------------------------------ finishing

BUDGET = {"hall_mud": 8000, "rack": 700, "house0": 2200, "house1": 2200, "house2": 2200, "storehouse": 4000, "ziggurat": 6000,
          "archive": 3500, "quern": 500, "robot_torso": 900}


def done(name, parts, ao=(12, 0.5, 0.5), hard=0):
    ob = P.join(parts, name) if len(parts) > 1 else parts[0]
    if name in BUDGET:
        B.decimate(ob, BUDGET[name])
    if hard:
        sharp(ob, hard)
    else:
        B.smooth(ob)
    B.bake_ao([ob], rays=ao[0], dist=ao[1], strength=ao[2])
    ob.name = ob.data.name = name
    B.set_mat(ob, B.material("prop", (1, 1, 1)))
    built.append(ob)
    print("BUILT", name, len(ob.data.polygons), "faces")
    return ob


def stone(r, seed, color=0x7a7268, sq=0.6):
    rnd = random.Random(seed)
    s = sph(r, 8, 6)
    lumps(s, r * 0.25, 2.2 / r, seed)
    at(s, s=(1 + rnd.random() * 0.3, sq, 1 + rnd.random() * 0.3))
    solid(s, color, 0.12, 3, seed)
    return s


# ------------------------------------------------------------------ settlement

def hut(name, seed, hide):
    """Pole-and-hide tent: a cone of stitched hides with the doorway (+z) left open, poles through the top,
    a stone ring holding the edge down, and a dark interior."""
    rnd = random.Random(seed)
    H, Rr, gap = 3.1, 2.1, 0.75
    a0, a1 = math.pi / 2 + gap / 2, math.pi / 2 + math.tau - gap / 2
    segs, rings = 22, 8
    verts, faces = [], []
    for i in range(segs + 1):
        a = a0 + (a1 - a0) * i / segs
        for k in range(rings + 1):
            t = k / rings
            r = Rr * (1 - t) + 0.12 * t
            # three.js: cone around Y, angle measured like ConeGeometry (x = sin, z = cos).
            verts.append(C @ Vector((math.sin(a) * r, t * H, math.cos(a) * r)))
    for i in range(segs):
        for k in range(rings):
            p = i * (rings + 1) + k
            faces.append((p, p + 1, p + rings + 2, p + rings + 1))
    cover = B.mesh_from(verts, faces, uid("hide"))
    lumps(cover, 0.06, 1.6, seed)
    sol = cover.modifiers.new("sol", "SOLIDIFY")
    sol.thickness = 0.05
    B.apply_mods(cover)
    hc = lin(hide)

    def hide_paint(co, n):
        p = v3(co)
        ang = math.atan2(p.x, p.z)
        seam = 0.82 if abs(math.sin(ang * 4.5)) < 0.08 else 1.0  # stitched seams between the hides
        k = (0.92 + 0.12 * noise.noise(co * 2.5 + Vector((seed, 0, 0)))) * seam
        return tuple(hc * k)
    B.paint(cover, hide_paint)
    parts = [cover]
    for i in range(6):
        a = i / 6 * math.tau + 0.3
        pole = cyl(0.035, 0.05, 1.3, 5)
        at(pole, math.cos(a) * 0.14, H + 0.2, math.sin(a) * 0.14, rx=math.sin(a) * 0.35, rz=-math.cos(a) * 0.35)
        wood(pole, seed=i)
        parts.append(pole)
    # Inside: the dark shows through the door.
    back = cyl(Rr * 0.85, Rr * 0.85, 0.02, 12)
    at(back, 0, 0.02, 0)
    solid(back, 0x1a130e, 0.1)
    parts.append(back)
    door = box(1.0, 1.6, 0.02, bevel=0.002)
    at(door, 0, 0.8, Rr * 0.35)
    solid(door, 0x0c0907, 0.05)
    parts.append(door)
    for i in range(11):
        a = i / 11 * math.tau
        if abs(math.atan2(math.sin(a), math.cos(a))) < 0.45:
            continue
        s = stone(0.17 + rnd.random() * 0.06, seed + i)
        at(s, math.sin(a) * Rr * 0.98, 0.07, math.cos(a) * Rr * 0.98)
        parts.append(s)
    return done(name, parts, ao=(14, 0.8, 0.6))


def rack(name, seed):
    parts = []
    for x in (-0.8, 0.8):
        p = cyl(0.05, 0.065, 1.95, 6)
        at(p, x, 0.97, 0, rz=x * 0.03)
        wood(p, seed=x)
        parts.append(p)
    bar = cyl(0.04, 0.04, 1.85, 6)
    at(bar, 0, 1.8, 0, rz=math.pi / 2)
    wood(bar, along="x")
    parts.append(bar)
    # The hide: a lumpy stretched sheet, lashed at the corners.
    sheet = box(1.3, 1.2, 0.035, bevel=0.0)
    subdiv(sheet, 3)
    lumps(sheet, 0.035, 3, seed)
    at(sheet, 0, 1.15, 0)
    solid(sheet, 0xa8875c, 0.12, 3, seed)
    parts.append(sheet)
    for x, y in ((-0.66, 1.76), (0.66, 1.76), (-0.72, 0.6), (0.72, 0.6)):
        l = cyl(0.012, 0.012, 0.22, 4)
        at(l, x * 0.96 if y > 1 else x * 1.05, y, 0, rz=0.9 if x < 0 else -0.9)
        solid(l, 0x3a2a1a)
        parts.append(l)
    return done(name, parts, ao=(10, 0.3, 0.5))


# ------------------------------------------------------------------ Sovereign's sabotage in Epoch II (src/sovereign2.ts)

def meat_colour(ob, seed):
    """Meat cut thin and drying: dark red going brown and glossy at the edges, a pale streak of fat here and there."""
    red, brown, fat = lin(0x6a1c18), lin(0x3e1a12), lin(0xc9a47e)

    def f(co, n):
        k = noise.noise(co * 9 + Vector((seed, 0, 0)))
        c = red.lerp(brown, min(1, max(0, 0.45 + 0.6 * k)))
        if noise.noise(co * 4 + Vector((0, seed, 3))) > 0.42:
            c = c.lerp(fat, 0.55)
        return tuple(c)
    B.paint(ob, f)
    return ob


def ribbon(pts, w, seed, name):
    """A strip of meat along (x, y, z) points: a little uneven in width, as a knife leaves it, thickened to 1.2 cm."""
    rnd = random.Random(seed)
    verts, faces = [], []
    for k, p in enumerate(pts):
        hw = w / 2 * (0.85 + rnd.random() * 0.3)
        verts += [Vector((p[0] - hw, p[1], p[2])), Vector((p[0] + hw, p[1], p[2]))]
        if k:
            faces.append((2 * k - 2, 2 * k - 1, 2 * k + 1, 2 * k))
    ob = B.mesh_from([C @ v for v in verts], faces, uid(name))
    m = ob.modifiers.new("thick", "SOLIDIFY")
    m.thickness = 0.012
    B.apply_mods(ob)
    return meat_colour(ob, seed)


def drape(x, h, l1, l2, w, seed):
    """A strip hung over a pole at height h along X: l1 down the front, l2 down the back, curling a little as it dries."""
    pts = []
    for i in range(9):
        d = l1 * (1 - i / 8)
        pts.append((x + 0.01 * math.sin(d * 7 + seed), h - d, 0.045 + 0.012 * math.sin(d * 11 + seed)))
    for i in range(1, 6):
        a = i / 6 * math.pi
        pts.append((x, h + 0.045 * math.sin(a), 0.045 * math.cos(a)))
    for i in range(9):
        d = l2 * i / 8
        pts.append((x + 0.01 * math.sin(d * 5 - seed), h - d, -0.045 - 0.012 * math.sin(d * 9 - seed)))
    return ribbon(pts, w, seed, "drape")


def forked_post(x, seed):
    """A post with a fork at the top for the pole to lie in."""
    p = cyl(0.05, 0.065, 1.95, 6)
    at(p, x, 0.97, 0, rz=x * 0.03)
    wood(p, seed=x)
    out = [p]
    for s in (-1, 1):
        f = cyl(0.025, 0.035, 0.22, 5)
        at(f, x + s * 0.05, 2.0, 0, rz=-s * 0.45)
        wood(f, seed=x + s)
        out.append(f)
    return out


def meatrack(name, seed):
    """Two forked posts, a pole across, and strips of meat hung over it to dry in the sun and the smoke."""
    rnd = random.Random(seed)
    parts = forked_post(-0.8, seed) + forked_post(0.8, seed)
    bar = cyl(0.04, 0.04, 1.85, 6)
    at(bar, 0, 1.92, 0, rz=math.pi / 2)
    wood(bar, along="x")
    parts.append(bar)
    for i in range(9):
        x = -0.62 + i * 0.155 + (rnd.random() - 0.5) * 0.04
        parts.append(drape(x, 1.96, 0.35 + rnd.random() * 0.25, 0.3 + rnd.random() * 0.25, 0.07 + rnd.random() * 0.03, seed + i))
    return done(name, parts, ao=(10, 0.3, 0.5))


def cut_face(r, at_x, at_y, at_z, rx=0, ry=0, rz=0):
    """The end of a pole cut straight through: pale fresh wood, as flat as glass. No blade of this age does that."""
    d = cyl(r * 1.02, r * 1.02, 0.006, 10)
    at(d, at_x, at_y, at_z, rx, ry, rz)
    solid(d, 0xe0c99c, 0.03, 2)
    return d


def meatrack_cut(name, seed):
    """The same rack after he has been at it: the posts stand empty, and the pole lies under them in two halves, cut
    through in the middle with one dead-straight, dead-flat cut."""
    parts = forked_post(-0.8, seed) + forked_post(0.8, seed)
    for sx, x, z, yaw in ((-1, -0.42, 0.18, 0.12), (1, 0.46, -0.22, -0.2)):
        half = cyl(0.04, 0.04, 0.92, 6)
        at(half, x, 0.04, z, ry=yaw, rz=math.pi / 2)
        wood(half, along="x")
        parts.append(half)
        # The cut end is the one towards the middle.
        ex, ez = x - sx * 0.46 * math.cos(yaw), z + sx * 0.46 * math.sin(yaw)
        parts.append(cut_face(0.04, ex, 0.04, ez, ry=yaw, rz=math.pi / 2))
    return done(name, parts, ao=(10, 0.3, 0.5))


def meatstrip(name, seed):
    """One strip of the meat, dropped on the ground: lying slack, one end curled over."""
    pts = []
    for i in range(12):
        t = i / 11
        pts.append((0.015 * math.sin(t * 6 + seed), 0.008 + 0.012 * max(0, math.sin(t * 9)) + (0.05 * (t - 0.8) / 0.2 if t > 0.8 else 0), -0.3 + t * 0.6))
    return done(name, [ribbon(pts, 0.085, seed, "strip")], ao=(8, 0.15, 0.4))


def brands(name, seed):
    """The camp's fire, dragged out of its hearth: four half-burnt brands laid side by side, exactly a hand apart and their
    burnt ends in a dead-straight line. Black and cracked at that end, still glowing in the cracks; bark at the other."""
    rnd = random.Random(seed)
    bark0, bark1, char, ember = lin(0x5a3b22), lin(0x7a5434), lin(0x141010), lin(0xd2501a)
    parts = []
    for i in range(4):
        l = 0.55 + rnd.random() * 0.25
        r = 0.04 + rnd.random() * 0.018
        log = cyl(r * 0.8, r, l, 7, rings=6)
        lumps(log, 0.006, 14, seed + i)
        # The burnt ends all at z = +0.3; the logs reach back from there.
        at(log, -0.27 + i * 0.18, r, 0.3 - l / 2, rx=math.pi / 2)

        def f(co, n, l=l, i=i):
            p = v3(co)
            burnt = min(1, max(0, (p.z - (0.3 - l * 0.55)) / (l * 0.2)))
            crack = noise.noise(co * 22 + Vector((i, seed, 0)))
            c = bark0.lerp(bark1, 0.5 + 0.5 * noise.noise(co * 18))
            c = c.lerp(char, burnt)
            if burnt > 0.8 and crack > 0.35:
                c = c.lerp(ember, min(1, (crack - 0.35) * 4))
            return tuple(c)
        B.paint(log, f)
        parts.append(log)
    return done(name, parts, ao=(8, 0.2, 0.5))


def chord(ob, c):
    """Clip a flat disc to a dead-straight edge at three.js x = c."""
    for v in ob.data.vertices:
        if v.co.x > c:
            v.co.x = c
    ob.data.update()
    return ob


def low_fork(x, seed, h=0.62):
    """A short stake with a fork at the top, cut for a shaft to lie in while it is worked."""
    p = cyl(0.028, 0.036, h, 6)
    at(p, x, h / 2, 0, rz=x * 0.04)
    wood(p, seed=seed + x)
    out = [p]
    for s in (-1, 1):
        f = cyl(0.014, 0.02, 0.13, 5)
        at(f, x + s * 0.03, h + 0.05, 0, rz=-s * 0.5)
        wood(f, seed=seed + x + s)
        out.append(f)
    return out


def spearhead(x, y, z, ry=0, rz=0):
    """A knapped flint point bound on with sinew."""
    h = cyl(0.0, 0.032, 0.16, 6)
    at(h, x, y, z, ry=ry, rz=rz, s=(1, 1, 0.35))
    lumps(h, 0.004, 30, x)
    solid(h, 0x6e6a62, 0.18, 14)
    b = cyl(0.022, 0.022, 0.07, 7)
    return [h, b]


def shafttrestle(name, seed):
    """Where the hunters are taught to make a spear: a long straight shaft laid across two forked stakes, its flint point
    bound on, and the pale curls of bark and wood scraped off it lying underneath."""
    rnd = random.Random(seed)
    parts = low_fork(-0.6, seed) + low_fork(0.6, seed)
    shaft = cyl(0.017, 0.019, 2.0, 7)
    at(shaft, 0.1, 0.66, 0, rz=math.pi / 2)
    wood(shaft, 0x8a6a44, 0xb08c5c, along="x")
    parts.append(shaft)
    head, bind = spearhead(1.18, 0.66, 0, rz=-math.pi / 2)
    at(bind, 1.07, 0.66, 0, rz=math.pi / 2)
    solid(bind, 0xb8a07a, 0.1, 30)
    parts += [head, bind]
    for i in range(14):
        c = cyl(0.008, 0.008, 0.05 + rnd.random() * 0.05, 4)
        at(c, (rnd.random() - 0.5) * 1.4, 0.01, (rnd.random() - 0.5) * 0.5, ry=rnd.random() * 6, rz=math.pi / 2)
        solid(c, 0xd8c09a, 0.1, 9)
        parts.append(c)
    return done(name, parts, ao=(8, 0.2, 0.5))


def shafttrestle_cut(name, seed):
    """The same after he has been at it: the butt half of the shaft fallen under the stakes, its end cut off dead flat
    and pale. The half with the point is gone."""
    parts = low_fork(-0.6, seed) + low_fork(0.6, seed)
    half = cyl(0.017, 0.019, 1.0, 7)
    at(half, -0.35, 0.02, 0.12, ry=0.15, rz=math.pi / 2)
    wood(half, 0x8a6a44, 0xb08c5c, along="x")
    parts.append(half)
    parts.append(cut_face(0.019, -0.35 + 0.5 * math.cos(0.15), 0.02, 0.12 - 0.5 * math.sin(0.15), ry=0.15, rz=math.pi / 2))
    return done(name, parts, ao=(8, 0.2, 0.5))


def shafthead(name, seed):
    """The pointed half of the shaft, pushed point down into the ground dead upright, the flat cut on top."""
    s = cyl(0.017, 0.017, 0.85, 7)
    at(s, 0, 0.42, 0)
    wood(s, 0x8a6a44, 0xb08c5c, along="y")
    return done(name, [s, cut_face(0.017, 0, 0.85, 0)], ao=(6, 0.2, 0.5))


def rim_stones(n, skip=()):
    out = []
    for i in range(n):
        if i in skip:
            continue
        a = i / n * math.tau
        s = sph(0.13, 8, 6)
        lumps(s, 0.03, 5, i)
        at(s, math.cos(a) * 0.92, 0.04, math.sin(a) * 0.92, ry=a, s=(1.3, 0.7, 1))
        solid(s, 0x8a8478, 0.15, 6, i)
        out.append(s)
    return out


def waterhole(name, seed):
    """The village's water hole: a hollow dug down to the seep, lined round with stones, clear water standing in it."""
    bank = cyl(0.95, 1.05, 0.04, 20)
    at(bank, 0, 0.0, 0)
    solid(bank, 0x4a3a28, 0.15, 5)
    water = cyl(0.84, 0.84, 0.01, 24)
    at(water, 0, 0.035, 0)
    solid(water, 0x3a5a5e, 0.08, 3)
    return done(name, [bank, water] + rim_stones(12), ao=(8, 0.2, 0.4))


def waterhole_foul(name, seed):
    """The same, fouled: half its lining pulled out, the water gone grey-brown with mud and dung churned in, and over it a
    scum that ends in an edge as straight as a cord, as if somebody had laid a board on the water."""
    bank = cyl(0.95, 1.05, 0.04, 20)
    at(bank, 0, 0.0, 0)
    solid(bank, 0x4a3a28, 0.15, 5)
    water = cyl(0.84, 0.84, 0.01, 24)
    at(water, 0, 0.035, 0)
    solid(water, 0x4e4232, 0.12, 6)
    scum = chord(cyl(0.83, 0.83, 0.006, 32), 0.18)
    at(scum, 0, 0.045, 0)
    solid(scum, 0x6a5a36, 0.22, 9)
    return done(name, [bank, water, scum] + rim_stones(12, skip=(0, 1, 2, 3, 10, 11)), ao=(8, 0.2, 0.4))


def rimstone(name, seed):
    s = sph(0.13, 8, 6)
    lumps(s, 0.03, 5, seed)
    at(s, 0, 0.06, 0, s=(1.3, 0.7, 1))
    solid(s, 0x8a8478, 0.15, 6, seed)
    return done(name, [s], ao=(6, 0.15, 0.4))


def weave(ob, seed):
    a, b = lin(0xc8a868), lin(0x7a5a30)

    def f(co, n):
        p = v3(co)
        ang = math.atan2(p.z, p.x)
        row = math.floor(p.y / 0.035)
        k = (math.floor(ang * 12 / math.pi) + row) % 2
        return tuple(a.lerp(b, 0.1 + 0.7 * k + 0.1 * noise.noise(co * 20)))
    B.paint(ob, f)
    return ob


def grainbasket(name, seed):
    """The village's grain store: a tall coiled basket on a ring of flat stones, a hide tied over its mouth."""
    body = cyl(0.36, 0.3, 0.75, 48, rings=22)
    at(body, 0, 0.45, 0)
    weave(body, seed)
    lid = cyl(0.33, 0.39, 0.05, 18)
    at(lid, 0, 0.845, 0)
    solid(lid, 0x9a7650, 0.15, 6)
    cord = cyl(0.37, 0.37, 0.02, 18, caps=False)
    at(cord, 0, 0.79, 0)
    solid(cord, 0xb8a07a, 0.08, 20)
    parts = [body, lid, cord]
    for i in range(6):
        a = i / 6 * math.tau
        st = box(0.22, 0.06, 0.16, bevel=0.02)
        at(st, math.cos(a) * 0.3, 0.03, math.sin(a) * 0.3, ry=-a)
        solid(st, 0x8a8478, 0.12, 6, i)
        parts.append(st)
    return done(name, parts, ao=(10, 0.3, 0.5))


def grainbasket_cut(name, seed):
    """The same, opened: the hide over its mouth cut through in one straight line, both halves laid back, the cord cut flat
    as glass, and the basket inside empty to the bottom."""
    body = cyl(0.36, 0.3, 0.75, 48, rings=22)
    at(body, 0, 0.45, 0)
    weave(body, seed)
    inside = cyl(0.33, 0.33, 0.01, 16)
    at(inside, 0, 0.12, 0)
    solid(inside, 0x2a2016, 0.1, 6)
    parts = [body, inside]
    for s in (-1, 1):
        h = chord(cyl(0.39, 0.39, 0.03, 32), 0.0)
        at(h, s * 0.5, 0.015, 0.1 * s, ry=(0 if s < 0 else math.pi))
        solid(h, 0x7a5a3a, 0.12, 6)
        parts.append(h)
    for i in range(6):
        a = i / 6 * math.tau
        st = box(0.22, 0.06, 0.16, bevel=0.02)
        at(st, math.cos(a) * 0.3, 0.03, math.sin(a) * 0.3, ry=-a)
        solid(st, 0x8a8478, 0.12, 6, i)
        parts.append(st)
    return done(name, parts, ao=(10, 0.3, 0.5))


def grainheap(name, seed):
    """The grain, poured out into a cone as true as a spun pot: no hand pours like that."""
    c = cyl(0.0, 0.34, 0.26, 32, rings=4)
    at(c, 0, 0.13, 0)
    a, b = lin(0xc8a868), lin(0x9a7a42)

    def f(co, n):
        return tuple(a.lerp(b, 0.5 + 0.5 * noise.noise(co * 60)))
    B.paint(c, f)
    return done(name, [c], ao=(6, 0.2, 0.4))


def stake(name, seed, h):
    """One sharpened log: bark, an axe-cut point, pale wood at the cut."""
    log = P.tapered(uid("log"), (0, 0, 0), (0, 0, h), 0.15, 0.13, segs=7, rings=4, wobble=0.02, seed=seed)
    P.paint_bark(log, 0x4e3624, 0x74543a, seed)
    tip = cyl(0.0, 0.13, 0.4, 7)
    at(tip, 0, h + 0.2, 0)
    solid(tip, 0xb89a6a, 0.1, 6)
    return done(name, [log, tip], ao=(8, 0.3, 0.4), hard=50)


def quern(name, seed):
    base = box(1.0, 0.24, 0.56, bevel=0.08)
    subdiv(base, 2)
    lumps(base, 0.03, 4, seed)
    # Worn hollow on top, where the grain is ground.
    for v in base.data.vertices:
        p = v3(v.co)
        if p.y > 0.05:
            d = (p.x / 0.45) ** 2 + (p.z / 0.22) ** 2
            if d < 1:
                v.co.z -= 0.06 * (1 - d)
    at(base, 0, 0.12, 0)
    solid(base, 0x8a857c, 0.1, 5, seed)
    hand = sph(0.1, 10, 6)
    at(hand, 0.1, 0.27, 0, s=(1.9, 0.75, 1))
    solid(hand, 0x6d6a66, 0.1, 6)
    return done(name, [base, hand], ao=(12, 0.3, 0.5))


def granary(name, seed):
    wall = cyl(1.05, 1.2, 2.0, 18, rings=6)
    subdiv(wall, 1)
    lumps(wall, 0.04, 2.5, seed)
    at(wall, 0, 1.0, 0)
    hatch_box = (0, 1.3, 1.1, 0.5, 0.6, 0.3)
    carve(wall, 0, 1.3, 1.12, 0.5, 0.6, 0.3)
    mud(wall, 0xa8805a, seed, holes=[hatch_box])
    roof = cyl(0.05, 1.5, 1.4, 24, rings=5)
    lumps(roof, 0.06, 3, seed + 1)
    at(roof, 0, 2.6, 0)
    thatch(roof, seed=seed)
    knot = sph(0.14, 8, 6)
    at(knot, 0, 3.3, 0, s=(1, 1.4, 1))
    thatch(knot, 0x7a5e2c, 0xa8883e)
    lintel = box(0.7, 0.1, 0.12)
    at(lintel, 0, 1.65, 1.15)
    wood(lintel, along="x")
    return done(name, [wall, roof, knot, lintel], ao=(12, 0.6, 0.55))


def house(name, seed, w, d, color):
    """Mud-brick house: rendered walls with a recessed doorway (+z) and a small window, a flat roof of poles
    and packed earth with the joist ends sticking out, a low parapet."""
    h = 2.3
    wall = box(w, h, d, bevel=0.06)
    subdiv(wall, 3)
    lumps(wall, 0.025, 2.2, seed)
    at(wall, 0, h / 2, 0)
    door = (0, 0.82, d / 2, 0.85, 1.65, 0.5)
    win = (w / 2 - 0.8, 1.45, d / 2, 0.45, 0.4, 0.5)
    carve(wall, *door)
    carve(wall, *win)
    mud(wall, color, seed, holes=[door, win])
    roof = box(w + 0.25, 0.22, d + 0.25, bevel=0.04)
    subdiv(roof, 2)
    lumps(roof, 0.02, 3, seed + 2)
    at(roof, 0, h + 0.1, 0)
    solid(roof, 0x7a5a3c, 0.12, 3, seed)
    parts = [wall, roof]
    for side in (-1, 1):
        par = box(w + 0.25, 0.25, 0.18, bevel=0.03)
        at(par, 0, h + 0.33, side * (d / 2 + 0.03))
        mud(par, color, seed + side)
        parts.append(par)
    n = max(4, int(w / 0.8))
    for i in range(n):
        beam = cyl(0.06, 0.07, 0.45, 6)
        at(beam, -w / 2 + 0.35 + i * (w - 0.7) / (n - 1), h - 0.12, d / 2 + 0.15, rx=math.pi / 2)
        wood(beam, along="z", seed=i)
        parts.append(beam)
    lintel = box(1.1, 0.12, 0.16)
    at(lintel, 0, 1.72, d / 2 + 0.03)
    wood(lintel, along="x")
    parts.append(lintel)
    return done(name, parts, ao=(12, 0.7, 0.55))


# ------------------------------------------------------------------ the elders' houses (one per land after the valley)

def coursed(ob, hex_, seed=0.0, course=0.32, block=0.55, gap=0.1, holes=(), var=0.16, base=None, ring=0.0):
    """Laid stone: courses of blocks of different shades with dark joints, damp low down, near-black in any of `holes`.
    `base` (height, hex): a rougher, darker footing below that height. `ring`: the radius of a round wall, laid around it."""
    c = lin(hex_)
    bc = lin(base[1]) if base else c

    def f(co, n):
        p = v3(co)
        for hx, hy, hz, sx, sy, sz in holes:
            if abs(p.x - hx) < sx / 2 + 0.02 and abs(p.y - hy) < sy / 2 + 0.02 and abs(p.z - hz) < sz / 2 + 0.02:
                return tuple(lin(0x120c08))
        foot = base and p.y < base[0]
        cr, bl = (course * 0.75, block * 0.6) if foot else (course, block)
        row = math.floor(p.y / cr)
        along = math.atan2(p.z, p.x) * ring if ring else p.x + p.z
        col = math.floor((along + row * bl * 0.5) / bl)
        k = 1 + var * noise.noise(Vector((col * 1.7, row * 2.3, seed)))
        fy, fx = (p.y / cr) % 1, ((along + row * bl * 0.5) / bl) % 1
        joint = gap * (1.4 if foot else 1)
        if fy < joint or fx < joint * cr / bl:
            k *= 0.62
        k *= 0.8 + 0.2 * min(1, max(0, p.y / 0.7))
        k *= 1 + 0.06 * noise.noise(co * 4 + Vector((seed, 3, 0)))
        return tuple((bc if foot else c) * k)
    B.paint(ob, f)
    return ob


def dense(pts, n=4):
    """A lathe profile with `n` points put in along each of its edges, so paint laid on it in courses has vertices to sit on."""
    out = []
    for (r0, y0), (r1, y1) in zip(pts, pts[1:]):
        for k in range(n):
            t = k / n
            out.append((r0 + (r1 - r0) * t, y0 + (y1 - y0) * t))
    return out + [pts[-1]]


def roundhouse(name, seed):
    """The Golden Hills (about 10,000 BCE): a round house sunk a little into the slope, a ring of dry-stone wall, a cone of
    reed thatch on one central post, a stone sill and a step at the doorway (+z), grinding stones and reeds by the door."""
    rnd = random.Random(seed)
    R, h = 4.4, 1.7
    wall = lathe(dense([(R - 0.5, -0.05), (R + 0.12, -0.05), (R, h), (R - 0.45, h), (R - 0.5, -0.05)], 12), 128)
    lumps(wall, 0.05, 2.4, seed)
    door = (0, 0.75, R - 0.2, 1.15, 1.6, 1.4)
    carve(wall, *door)
    coursed(wall, 0x9a8a70, seed, course=0.22, block=0.42, gap=0.13, holes=[door], var=0.22, ring=R)
    parts = [wall]
    # A coat of mud plaster over the top courses, where the roof sits on the wall.
    lip = lathe([(R - 0.52, h - 0.05), (R + 0.06, h - 0.05), (R + 0.02, h + 0.12), (R - 0.48, h + 0.12), (R - 0.52, h - 0.05)], 40)
    lumps(lip, 0.03, 3, seed + 1)
    carve(lip, 0, h, R - 0.2, 1.4, 0.6, 1.4)
    solid(lip, 0x8d6c48, 0.1, 4, seed)
    parts.append(lip)
    roof = lathe([(R + 0.55, h - 0.15), (R * 0.6, h + 1.45), (R * 0.25, h + 2.55), (0.18, h + 3.15), (0.001, h + 3.2)], 36)
    lumps(roof, 0.09, 1.3, seed + 2)
    sol = roof.modifiers.new("sol", "SOLIDIFY")
    sol.thickness = 0.16
    B.apply_mods(roof)
    thatch(roof, 0x8a7238, 0xc9ab5e, seed)
    parts.append(roof)
    # Bands of twisted rope holding the reeds down, and the post through the top.
    for k, (r, y) in enumerate(((R * 0.82, h + 0.55), (R * 0.5, h + 1.75))):
        band = lathe([(r + 0.06, y - 0.05), (r + 0.08, y + 0.05)], 30)
        solid(band, 0x5e4a2c, 0.1, 8, seed + k)
        parts.append(band)
    post = cyl(0.12, 0.15, 1.1, 7)
    at(post, 0, h + 3.4, 0)
    wood(post, seed=seed)
    parts.append(post)
    # The doorway: a jamb stone either side, a lintel of wood, a dark way in and a worn step down.
    for sx in (-1, 1):
        j = stone(0.32, seed + 10 + sx, 0x8a7c66, sq=1.6)
        at(j, sx * 0.72, 0.6, R + 0.05)
        parts.append(j)
    lintel = cyl(0.09, 0.1, 1.7, 7)
    at(lintel, 0, 1.6, R + 0.02, rz=math.pi / 2)
    wood(lintel, along="x", seed=seed)
    parts.append(lintel)
    dark = box(1.05, 1.5, 0.02, bevel=0.002)
    at(dark, 0, 0.75, R - 0.55)
    solid(dark, 0x0c0907, 0.05)
    parts.append(dark)
    floor = cyl(R - 0.5, R - 0.5, 0.02, 24)
    at(floor, 0, 0.01, 0)
    solid(floor, 0x1a130e, 0.1)
    parts.append(floor)
    step = box(1.2, 0.16, 0.5, bevel=0.05)
    subdiv(step, 1)
    lumps(step, 0.03, 4, seed + 3)
    at(step, 0, 0.08, R + 0.45)
    solid(step, 0x8a7c66, 0.12, 5, seed)
    parts.append(step)
    # Grinding stones and a sheaf of reeds left by the door.
    for k, x in enumerate((-1.7, 1.6)):
        q = box(0.8, 0.2, 0.46, bevel=0.07)
        subdiv(q, 2)
        lumps(q, 0.03, 4, seed + 20 + k)
        at(q, x, 0.1, R + 0.55, ry=rnd.uniform(-0.5, 0.5))
        solid(q, 0x8a857c, 0.1, 5, seed + k)
        parts.append(q)
    for i in range(14):
        reed = cyl(0.012, 0.02, 2.2, 4)
        at(reed, -2.5 + rnd.uniform(-0.12, 0.12), 1.05, R + 0.05 + rnd.uniform(-0.1, 0.1), rx=rnd.uniform(-0.25, -0.12), rz=rnd.uniform(-0.2, 0.2))
        solid(reed, 0xb59a58, 0.12, 9, seed + i)
        parts.append(reed)
    return done(name, parts, ao=(14, 1.2, 0.6))


def hall_mud(name, seed):
    """Between the Rivers (about 3500 BCE): the elders' house of an Uruk town. Sun-dried brick on a low plinth, the walls
    broken into buttresses and recesses as the temples were, washed white, a flat roof of palm trunks and packed earth
    with the ends showing, a reed awning on poles over the door (+z), and storage jars along the front."""
    rnd = random.Random(seed)
    w, d, h = 8.6, 6.4, 3.3
    plinth = box(w + 0.6, 0.4, d + 0.6, bevel=0.06)
    subdiv(plinth, 2)
    lumps(plinth, 0.02, 2, seed)
    at(plinth, 0, 0.2, 0)
    mud(plinth, 0x9c7a56, seed)
    wall = box(w, h, d, bevel=0.06)
    subdiv(wall, 3)
    lumps(wall, 0.025, 2.2, seed + 1)
    at(wall, 0, 0.4 + h / 2, 0)
    door = (0, 1.4, d / 2, 1.2, 2.0, 0.6)
    wins = [(sx * 2.7, 2.9, d / 2, 0.5, 0.4, 0.6) for sx in (-1, 1)]
    carve(wall, *door)
    for wd in wins:
        carve(wall, *wd)
    mud(wall, 0xd8c8a4, seed, course=0.2, holes=[door] + wins)
    parts = [plinth, wall]
    # Buttresses: the stepped face of Uruk's buildings, on the front and the sides.
    for i in range(7):
        x = -w / 2 + 0.25 + i * (w - 0.5) / 6
        if abs(x) < 1.0:
            continue
        b = box(0.42, h, 0.26, bevel=0.04)
        subdiv(b, 1)
        at(b, x, 0.4 + h / 2, d / 2 + 0.12)
        mud(b, 0xdccdaa, seed + i, course=0.2)
        parts.append(b)
    for side in (-1, 1):
        for i in range(4):
            z = -d / 2 + 0.6 + i * (d - 1.2) / 3
            b = box(0.26, h, 0.42, bevel=0.04)
            subdiv(b, 1)
            at(b, side * (w / 2 + 0.12), 0.4 + h / 2, z)
            mud(b, 0xdccdaa, seed + 10 + i, course=0.2)
            parts.append(b)
    roof = box(w + 0.5, 0.26, d + 0.5, bevel=0.04)
    subdiv(roof, 2)
    lumps(roof, 0.02, 3, seed + 2)
    at(roof, 0, 0.4 + h + 0.13, 0)
    solid(roof, 0x7a5a3c, 0.12, 3, seed)
    parts.append(roof)
    for side in (-1, 1):
        par = box(w + 0.5, 0.3, 0.2, bevel=0.03)
        at(par, 0, 0.4 + h + 0.4, side * (d / 2 + 0.15))
        mud(par, 0xd8c8a4, seed + side)
        parts.append(par)
    for i in range(10):
        beam = cyl(0.08, 0.09, 0.5, 6)
        at(beam, -w / 2 + 0.4 + i * (w - 0.8) / 9, 0.4 + h - 0.1, d / 2 + 0.2, rx=math.pi / 2)
        wood(beam, 0x6a4a2a, 0x8a6a44, along="z", seed=i)
        parts.append(beam)
    lintel = box(1.5, 0.16, 0.22)
    at(lintel, 0, 2.48, d / 2 + 0.04)
    wood(lintel, along="x")
    parts.append(lintel)
    # The awning: four palm poles and a reed mat.
    for sx in (-1, 1):
        for k, z in enumerate((d / 2 + 0.3, d / 2 + 2.0)):
            pole = cyl(0.06, 0.08, 2.6, 6)
            at(pole, sx * 1.4, 0.4 + 1.3 - k * 0.05, z)
            wood(pole, seed=sx + k * 3)
            parts.append(pole)
    mat = box(3.2, 0.06, 2.1, bevel=0.01)
    subdiv(mat, 2)
    lumps(mat, 0.03, 2, seed + 4)
    at(mat, 0, 0.4 + 2.62, d / 2 + 1.15, rx=-0.06)
    thatch(mat, 0x9a8248, 0xc8ac68, seed)
    parts.append(mat)
    for i in range(3):
        st = box(1.6, 0.14, 0.36, bevel=0.03)
        at(st, 0, 0.07 + i * 0.14, d / 2 + 0.95 - i * 0.3)
        mud(st, 0x9c7a56, seed + 30 + i)
        parts.append(st)
    for i in range(5):
        side = -1 if i < 3 else 1
        jar = lathe([(0.001, 0), (0.2, 0.03), (0.3, 0.26), (0.27, 0.5), (0.15, 0.62), (0.17, 0.68)], 12)
        at(jar, side * (2.2 + (i % 3) * 0.62), 0.4, d / 2 + 0.55, ry=rnd.random() * 6)
        solid(jar, [0xa8643f, 0x9a5a3a, 0xb8734a][i % 3], 0.06, 6)
        parts.append(jar)
    return done(name, parts, ao=(12, 1.0, 0.55))


def hall_stone(name, seed):
    """The Bright Coast (about 1200 BCE): a house of Ugarit. A footing of rough rubble, walls of dressed limestone above it,
    a timber beam laced through the masonry, an upper storey of plastered brick under a flat roof, stone jambs and a lintel
    at the door (+z), a bench beside it and amphorae against the wall."""
    rnd = random.Random(seed)
    w, d, h1, h2 = 8.4, 6.6, 2.9, 1.7
    low = box(w, h1, d, bevel=0.05)
    subdiv(low, 2)
    at(low, 0, h1 / 2, 0)
    door = (0, 1.05, d / 2, 1.2, 2.1, 0.6)
    wins = [(sx * 2.6, 2.0, d / 2, 0.5, 0.5, 0.6) for sx in (-1, 1)]
    carve(low, *door)
    for wd in wins:
        carve(low, *wd)
    # Cut first, then dense enough for the courses to be painted on (a boolean on the dense mesh came out empty).
    subdiv(low, 2)
    lumps(low, 0.015, 2.4, seed)
    assert len(low.data.vertices) > 2000, "hall_stone: the ground floor came out empty"
    coursed(low, 0xd6ccb4, seed, course=0.36, block=0.7, gap=0.06, holes=[door] + wins, var=0.1, base=(0.9, 0x9a907c))
    parts = [low]
    # The ground-floor windows: the subdivision rounds the cut, so a dressed stone frame (sill, lintel, jambs) squares
    # it off again, with the dark of the room behind.
    for wx, wy, wz, wsx, wsy, _ in wins:
        back = box(wsx + 0.1, wsy + 0.1, 0.04, bevel=0.005)
        at(back, wx, wy, wz - 0.2)
        solid(back, 0x120c08, 0.05)
        parts.append(back)
        for k, (fx, fy, fsx, fsy) in enumerate(((0, wsy / 2 + 0.08, wsx + 0.5, 0.16), (0, -wsy / 2 - 0.08, wsx + 0.6, 0.16),
                                               (-wsx / 2 - 0.08, 0, 0.16, wsy), (wsx / 2 + 0.08, 0, 0.16, wsy))):
            f = box(fsx, fsy, 0.34, bevel=0.025)
            at(f, wx + fx, wy + fy, wz + 0.02)
            solid(f, 0xcfc4aa, 0.1, 4, seed + k)
            parts.append(f)
    beam = box(w + 0.06, 0.2, d + 0.06, bevel=0.02)
    at(beam, 0, h1 + 0.1, 0)
    wood(beam, 0x5a3b22, 0x7a5434, along="x", seed=seed)
    parts.append(beam)
    up = box(w - 0.1, h2, d - 0.1, bevel=0.05)
    subdiv(up, 2)
    lumps(up, 0.02, 2, seed + 1)
    at(up, 0, h1 + 0.2 + h2 / 2, 0)
    mud(up, 0xe2d8c2, seed, course=0.5)
    parts.append(up)
    # Small windows upstairs: a dark opening in a timber frame, set into the plaster.
    for sx in (-1, 0, 1):
        hole = box(0.5, 0.55, 0.04, bevel=0.005)
        at(hole, sx * 1.9, h1 + 0.2 + 0.85, (d - 0.1) / 2 + 0.01)
        solid(hole, 0x120c08, 0.05)
        parts.append(hole)
        for dy in (-1, 1):
            bar = box(0.66, 0.08, 0.1)
            at(bar, sx * 1.9, h1 + 0.2 + 0.85 + dy * 0.31, (d - 0.1) / 2 + 0.04)
            wood(bar, along="x", seed=sx + dy)
            parts.append(bar)
    top = h1 + 0.2 + h2
    roof = box(w + 0.3, 0.24, d + 0.3, bevel=0.04)
    subdiv(roof, 2)
    at(roof, 0, top + 0.12, 0)
    solid(roof, 0x8a7458, 0.1, 3, seed)
    parts.append(roof)
    for side in (-1, 1):
        par = box(w + 0.3, 0.3, 0.2, bevel=0.03)
        at(par, 0, top + 0.38, side * (d / 2 + 0.05))
        mud(par, 0xe2d8c2, seed + side, course=0.5)
        parts.append(par)
    for i in range(9):
        j = cyl(0.07, 0.08, 0.4, 6)
        at(j, -w / 2 + 0.45 + i * (w - 0.9) / 8, top - 0.1, d / 2 + 0.1, rx=math.pi / 2)
        wood(j, along="z", seed=i)
        parts.append(j)
    for sx in (-1, 1):
        jamb = box(0.32, 2.2, 0.36, bevel=0.03)
        at(jamb, sx * 0.76, 1.1, d / 2 + 0.05)
        coursed(jamb, 0xcfc4aa, seed + sx, course=0.55, block=0.4, gap=0.04)
        parts.append(jamb)
    lintel = box(1.9, 0.32, 0.4, bevel=0.03)
    at(lintel, 0, 2.3, d / 2 + 0.06)
    solid(lintel, 0xc8bea6, 0.08, 4, seed)
    parts.append(lintel)
    sill = box(1.4, 0.12, 0.5, bevel=0.03)
    at(sill, 0, 0.06, d / 2 + 0.2)
    solid(sill, 0xb0a690, 0.1, 4, seed)
    parts.append(sill)
    bench = box(1.8, 0.42, 0.5, bevel=0.04)
    subdiv(bench, 1)
    lumps(bench, 0.02, 4, seed + 5)
    at(bench, -2.4, 0.21, d / 2 + 0.35)
    coursed(bench, 0xbcb29c, seed + 6, course=0.21, block=0.6, gap=0.05)
    parts.append(bench)
    for i in range(4):
        amph = lathe([(0.001, -0.08), (0.06, 0.02), (0.2, 0.3), (0.23, 0.55), (0.16, 0.8), (0.07, 0.9), (0.08, 1.0)], 12)
        at(amph, 2.0 + i * 0.5, 0.08, d / 2 + 0.3, rx=rnd.uniform(-0.12, -0.04), ry=rnd.random() * 6)
        solid(amph, [0xb8734a, 0xa8643f, 0xc28456][i % 3], 0.06, 6)
        parts.append(amph)
    return done(name, parts, ao=(12, 1.0, 0.55), hard=40)


def pot(name, seed):
    """Clay storage jar (painted light so the game can tint it), with a slip band round the shoulder."""
    pts = [(0.001, 0), (0.2, 0.02), (0.29, 0.18), (0.3, 0.26), (0.26, 0.42), (0.16, 0.51), (0.15, 0.55), (0.185, 0.6), (0.17, 0.61)]
    ob = lathe(pts, 16)
    lumps(ob, 0.006, 8, seed)

    def f(co, n):
        p = v3(co)
        band = 0.82 if 0.36 < p.y < 0.4 or 0.42 < p.y < 0.44 else 1.0
        return tuple(Vector((0.86, 0.8, 0.76)) * band * (1 + 0.05 * noise.noise(co * 9)))
    B.paint(ob, f)
    return done(name, [ob], ao=(10, 0.2, 0.4))


def storehouse(name, seed):
    base = box(6.4, 0.5, 4.8, bevel=0.06)
    subdiv(base, 2)
    lumps(base, 0.025, 2, seed)
    at(base, 0, 0.25, 0)
    mud(base, 0x9c7a56, seed)
    wall = box(5.6, 2.8, 4.0, bevel=0.06)
    subdiv(wall, 3)
    lumps(wall, 0.03, 2, seed + 1)
    at(wall, 0, 1.9, 0)
    door = (0, 1.45, 2.0, 1.1, 1.9, 0.6)
    carve(wall, *door)
    wins = [(sx, 2.6, 2.0, 0.5, 0.35, 0.6) for sx in (-1.9, 1.9)]
    for wd in wins:
        carve(wall, *wd)
    mud(wall, 0xb89268, seed, holes=[door] + wins)
    roof = box(6.0, 0.3, 4.4, bevel=0.05)
    subdiv(roof, 2)
    lumps(roof, 0.02, 3, seed + 2)
    at(roof, 0, 3.45, 0)
    solid(roof, 0x7a5a3c, 0.1, 3)
    parts = [base, wall, roof]
    for i in range(8):
        beam = cyl(0.07, 0.08, 0.5, 6)
        at(beam, -2.6 + i * 0.74, 3.2, 2.15, rx=math.pi / 2)
        wood(beam, along="z", seed=i)
        parts.append(beam)
    for i in range(3):
        st = box(1.6, 0.17, 0.4, bevel=0.03)
        at(st, 0, 0.085 + i * 0.17, 2.4 + 0.75 - i * 0.35)
        mud(st, 0x9c7a56, seed + 10 + i)
        parts.append(st)
    lintel = box(1.4, 0.14, 0.18)
    at(lintel, 0, 2.47, 2.04)
    wood(lintel, along="x")
    parts.append(lintel)
    rnd = random.Random(seed)
    for i in range(4):
        side = -1 if i < 2 else 1
        jar = lathe([(0.001, 0), (0.22, 0.03), (0.33, 0.24), (0.3, 0.46), (0.18, 0.57), (0.2, 0.64)], 12)
        at(jar, side * (1.4 + (i % 2) * 0.7), 0.5, 2.15, ry=rnd.random() * 6)
        solid(jar, [0xa8643f, 0x9a5a3a, 0xb8734a][i % 3], 0.06, 6)
        parts.append(jar)
    for i in range(3):
        sack = sph(0.26, 10, 6)
        lumps(sack, 0.04, 6, seed + i)
        at(sack, -2.5 + i * 0.4, 0.72, 1.75 - (i % 2) * 0.35, s=(1, 1.15, 0.9))
        solid(sack, 0xc9b08a, 0.1, 5)
        parts.append(sack)
    return done(name, parts, ao=(12, 0.8, 0.55))


def furnace(name, seed):
    """Clay dome furnace with a chimney; the mouth (+z) is an arched opening, dark inside.
    The game puts its own glow in the mouth (at y 0.32, z 0.84)."""
    body = sph(0.9, 20, 10)
    for v in body.data.vertices:
        if v.co.z < 0:
            v.co.z = 0
    lumps(body, 0.04, 3, seed)
    at(body, s=(1, 1.25, 1))
    mouth = (0, 0.3, 0.8, 0.62, 0.6, 0.5)
    carve(body, *mouth)
    mud(body, 0x9a5a3a, seed, course=0.18, holes=[mouth])
    # Soot above the mouth.
    col = body.data.color_attributes["Col"]
    for v in body.data.vertices:
        p = v3(v.co)
        if p.z > 0.4 and 0.5 < p.y < 1.2 and abs(p.x) < 0.45:
            c = col.data[v.index].color
            k = 0.55 + 0.45 * min(1, abs(p.x) / 0.45)
            col.data[v.index].color = (c[0] * k, c[1] * k, c[2] * k, 1)
    chim = cyl(0.22, 0.32, 0.8, 12, caps=False, rings=3)
    sol = chim.modifiers.new("sol", "SOLIDIFY")
    sol.thickness = 0.06
    B.apply_mods(chim)
    lumps(chim, 0.02, 5, seed + 1)
    at(chim, 0, 1.35, 0)
    mud(chim, 0x8c5034, seed + 1, course=0.16)
    inner = sph(0.6, 12, 6)
    at(inner, 0, 0.62, 0, s=(1, 0.9, 1))
    solid(inner, 0x1a0d08, 0.05)
    return done(name, [body, chim, inner], ao=(12, 0.5, 0.55))


def cart(name, seed, loaded, wheels=True):
    """`wheels=False`: the bed alone, for the cart that moves (art/build_beasts.py), whose wheels turn."""
    rnd = random.Random(seed)
    parts = []
    for i in range(5):
        plank = box(0.23, 0.08, 1.8, bevel=0.012)
        at(plank, -0.48 + i * 0.24, 0.7, 0)
        wood(plank, 0x6b4a2f, 0x8a6440, along="z", seed=i)
        parts.append(plank)
    for x in (-0.62, 0.62):
        rail = box(0.07, 0.3, 1.8, bevel=0.015)
        at(rail, x, 0.88, 0)
        wood(rail, along="z", seed=x)
        parts.append(rail)
        if not wheels:
            continue
        # Solid wheel of three planks with a hub.
        wh = cyl(0.48, 0.48, 0.1, 18)
        at(wh, x * 1.12, 0.48, 0, rz=math.pi / 2)
        wood(wh, 0x4e3620, 0x6e5034, along="y", seed=x + 3)
        col = wh.data.color_attributes["Col"]
        for v in wh.data.vertices:
            p = v3(v.co)
            if abs((p.z + 0.08) % 0.32 - 0.16) < 0.012:
                c = col.data[v.index].color
                col.data[v.index].color = (c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, 1)
        parts.append(wh)
        hub = cyl(0.09, 0.09, 0.2, 8)
        at(hub, x * 1.12, 0.48, 0, rz=math.pi / 2)
        solid(hub, 0x3a2818)
        parts.append(hub)
    axle = cyl(0.04, 0.04, 1.5, 6)
    at(axle, 0, 0.48, 0, rz=math.pi / 2)
    solid(axle, 0x3a2818)
    parts.append(axle)
    if not wheels:
        return done(name, parts, ao=(12, 0.4, 0.5))
    pole = cyl(0.04, 0.05, 1.7, 6)
    at(pole, 0, 0.5, 1.55, rx=math.pi / 2 - 0.25)
    wood(pole, along="z")
    parts.append(pole)
    if loaded:
        for i in range(3):
            sack = sph(0.27, 10, 6)
            lumps(sack, 0.04, 6, seed + i)
            at(sack, (rnd.random() - 0.5) * 0.5, 0.95, -0.5 + i * 0.5, s=(1, 0.8, 1.15))
            solid(sack, 0xc9b08a, 0.1, 5)
            parts.append(sack)
    return done(name, parts, ao=(12, 0.4, 0.5))


def ziggurat(name, seed):
    """Four stepped mud-brick tiers, a real staircase up the front (+z) with side ramps, and a shrine on top."""
    tiers = [(13, 2.2), (9.5, 2.0), (6.5, 1.8), (3.6, 1.8)]
    cols = [0xb08a62, 0xa47e58, 0xbc9670, 0xc9a27a]
    parts, y = [], 0
    for i, (w, h) in enumerate(tiers):
        t = box(w, h, w * 0.85, bevel=0.1)
        subdiv(t, 3)
        lumps(t, 0.05, 1.2, seed + i)
        # Battered walls: each tier leans in a little.
        for v in t.data.vertices:
            p = v3(v.co)
            k = 1 - 0.05 * (p.y / h + 0.5)
            v.co.x *= k
            v.co.y *= k
        at(t, 0, y + h / 2, 0)
        parts.append(t)
        y += h
    top = y
    shrine_door = (0, top - 1.8 + 0.7, 3.6 * 0.85 / 2, 1.0, 1.4, 0.6)
    carve(parts[-1], *shrine_door)
    for i, t in enumerate(parts):
        mud(t, cols[i], seed + i, course=0.3, holes=[shrine_door] if i == 3 else [])
    # The stair: real steps from the ground at the front up to the shrine's tier.
    front = 13 * 0.85 / 2
    run = 7.5
    n = 22
    rise = (top - 1.8) / n
    for i in range(n):
        st = box(1.9, rise + 0.02, run / n + 0.05, bevel=0.02)
        z = front + run - (i + 0.5) * run / n
        at(st, 0, i * rise + rise / 2, z - run * 0.62 * (i / n))
        mud(st, 0x9c7a56, seed + 20 + i, course=1.0)
        parts.append(st)
    for side in (-1, 1):
        ramp = box(0.35, 0.5, run * 1.08, bevel=0.03)
        ang = math.atan2(top - 1.8, run * 1.0)
        at(ramp, side * 1.12, (top - 1.8) / 2 + 0.1, front + run * 0.19, rx=ang)
        mud(ramp, 0x8c6a48, seed + side)
        parts.append(ramp)
    # Poles and a hanging banner on the shrine.
    for side in (-1, 1):
        pole = cyl(0.05, 0.06, 2.6, 6)
        at(pole, side * 1.5, top + 1.3, 1.2)
        wood(pole)
        parts.append(pole)
    banner = box(2.8, 0.7, 0.03, bevel=0.005)
    subdiv(banner, 2)
    lumps(banner, 0.03, 4, seed)
    at(banner, 0, top + 2.2, 1.2)
    solid(banner, 0x8a2a1e, 0.1, 4)
    parts.append(banner)
    ob = done(name, parts, ao=(12, 2.0, 0.55))
    ob["height"] = top
    return ob


def archive(name, seed):
    """House of tablets: a long low hall behind a colonnade, shelves of clay tablets either side of the door."""
    wall = box(9, 3, 5, bevel=0.08)
    subdiv(wall, 3)
    lumps(wall, 0.03, 1.6, seed)
    at(wall, 0, 1.5, 0)
    door = (0, 1.0, 2.5, 1.2, 2.0, 0.6)
    carve(wall, *door)
    mud(wall, 0xc0a07a, seed, holes=[door])
    roof = box(10.4, 0.35, 7.2, bevel=0.05)
    subdiv(roof, 2)
    lumps(roof, 0.02, 2, seed + 1)
    at(roof, 0, 3.2, 0.9)
    solid(roof, 0x7a5a3c, 0.1, 3)
    parts = [wall, roof]
    for i in range(6):
        post = cyl(0.12, 0.15, 3.0, 8)
        at(post, -4.6 + i * 1.84, 1.5, 4.2)
        wood(post, seed=i)
        parts.append(post)
        cap = box(0.45, 0.12, 0.45, bevel=0.02)
        at(cap, -4.6 + i * 1.84, 3.0, 4.2)
        wood(cap, along="x")
        parts.append(cap)
    rnd = random.Random(seed)
    for i in range(4):
        sx, row = (-2.4 if i < 2 else 2.4), i % 2
        shelf = box(3.2, 0.08, 0.5, bevel=0.01)
        at(shelf, sx, 0.9 + row * 0.8, 2.75)
        wood(shelf, along="x")
        parts.append(shelf)
        for k in range(6):
            t = box(0.28, 0.36, 0.08, bevel=0.02)
            at(t, sx - 1.3 + k * 0.52, 1.13 + row * 0.8, 2.75, rz=(rnd.random() - 0.5) * 0.2)
            solid(t, 0xa8784e, 0.12, 9)
            parts.append(t)
        for x in (sx - 1.55, sx + 1.55):
            leg = box(0.08, 1.7, 0.08)
            at(leg, x, 0.85, 2.75)
            wood(leg)
            parts.append(leg)
    lintel = box(1.5, 0.15, 0.2)
    at(lintel, 0, 2.08, 2.55)
    wood(lintel, along="x")
    parts.append(lintel)
    return done(name, parts, ao=(12, 0.9, 0.55))


# ------------------------------------------------------------------ the intro's machines and kit

GUN = 0x2e3036
DARK = 0x1a1b20


def robot_parts():
    """Machine infantry, part by part. Pivots match makeRobot in cutscene-props.ts."""
    # Pelvis (root space).
    pel = box(0.72, 0.28, 0.38, bevel=0.05)
    at(pel, 0, 2.05, 0)
    metal(pel, DARK, seed=1)
    for side in (-1, 1):
        j = sph(0.13, 10, 6)
        at(j, side * 0.28, 2.05, 0)
        metal(j, GUN, seed=2)
        pel = P.join([pel, j], "robot_pelvis")
    done("robot_pelvis", [pel], hard=40)

    # Torso (torso space): tapered chest, shoulder plates, spine, neck, head with a visor slot.
    chest = box(1.0, 1.1, 0.62, bevel=0.06, sub=2)
    for v in chest.data.vertices:
        p = v3(v.co)
        k = 0.62 + 0.38 * (p.y / 1.1 + 0.5)
        v.co.x *= k
        v.co.y *= 0.8 + 0.2 * k
    at(chest, 0, 0.45, 0)
    metal(chest, GUN, seed=3)
    parts = [chest]
    for side in (-1, 1):
        pad = box(0.36, 0.22, 0.46, bevel=0.05)
        at(pad, side * 0.62, 0.95, 0, rz=side * -0.25)
        metal(pad, DARK, seed=4 + side)
        parts.append(pad)
        vent = box(0.22, 0.32, 0.04, bevel=0.01)
        at(vent, side * 0.22, 0.55, 0.31)
        solid(vent, 0x0c0c0e)
        parts.append(vent)
    spine = cyl(0.11, 0.13, 0.55, 8)
    at(spine, 0, -0.2, 0)
    metal(spine, DARK)
    neck = cyl(0.08, 0.1, 0.25, 8)
    at(neck, 0, 1.0, 0)
    metal(neck, DARK)
    head = box(0.34, 0.3, 0.46, bevel=0.05, sub=1)
    at(head, 0, 1.15, 0.05)
    metal(head, GUN, seed=6)
    slot = box(0.32, 0.1, 0.06, bevel=0.01)
    at(slot, 0, 1.17, 0.27)
    solid(slot, 0x060606)
    ant = cyl(0.01, 0.015, 0.3, 4)
    at(ant, 0.12, 1.42, -0.1, rz=-0.2)
    solid(ant, DARK)
    done("robot_torso", parts + [spine, neck, head, slot, ant], hard=40)

    # Gun arm (pivot at the shoulder, hanging along -y; the game raises it).
    up = box(0.15, 0.7, 0.15, bevel=0.03)
    at(up, 0, -0.35, 0)
    metal(up, DARK)
    elbow = sph(0.11, 10, 6)
    at(elbow, 0, -0.68, 0)
    metal(elbow, GUN)
    barrel = box(0.22, 1.1, 0.22, bevel=0.04)
    at(barrel, 0, -1.2, 0)
    metal(barrel, GUN, seed=7)
    fins = []
    for i in range(4):
        f = cyl(0.15, 0.15, 0.05, 8)
        at(f, 0, -1.25 - i * 0.12, 0)
        solid(f, 0x0e0e10)
        fins.append(f)
    done("robot_gun", [up, elbow, barrel] + fins, hard=40)

    # Free arm with a three-fingered claw.
    arm = box(0.12, 1.3, 0.12, bevel=0.03)
    at(arm, 0, -0.65, 0)
    metal(arm, DARK)
    claw = []
    for k in range(3):
        c = box(0.04, 0.22, 0.05, bevel=0.01)
        at(c, (k - 1) * 0.05, -1.38, 0.02, rx=0.25)
        metal(c, GUN)
        claw.append(c)
    done("robot_arm", [arm] + claw, hard=40)

    # Thigh (hip space) and shin + foot (knee space): the backward knee.
    th = box(0.2, 1.05, 0.24, bevel=0.04)
    tf(th, R(-0.35) @ T(0, -0.5, 0))
    metal(th, GUN, seed=8)
    piston = cyl(0.04, 0.04, 0.8, 6)
    tf(piston, R(-0.35) @ T(0, -0.5, -0.14))
    solid(piston, 0x5a5c60)
    kj = sph(0.11, 10, 6)
    at(kj, 0, -0.98, 0.36)
    metal(kj, DARK)
    done("robot_thigh", [th, piston, kj], hard=40)
    sh = box(0.15, 1.15, 0.15, bevel=0.03)
    tf(sh, R(0.55) @ T(0, -0.55, 0))
    metal(sh, DARK)
    foot = box(0.3, 0.09, 0.62, bevel=0.03)
    at(foot, 0, -1.0, -0.42)
    metal(foot, GUN)
    toes = []
    for k in (-1, 1):
        t = box(0.08, 0.06, 0.25, bevel=0.01)
        at(t, k * 0.1, -1.02, -0.05, ry=k * 0.25)
        metal(t, DARK)
        toes.append(t)
    done("robot_shin", [sh, foot] + toes, hard=40)


def walker_parts():
    """Siege walker. Pivots match makeWalker in cutscene-props.ts."""
    hull = cyl(3.2, 4.6, 4.2, 6, rings=3)
    tf(hull, S(1, 0.75, 1.5) @ R(math.pi / 2))
    metal(hull, GUN, seed=11, rust=0.4)
    nose = cyl(0.5, 2.6, 3, 6)
    at(nose, 0, 0, 4.3, rx=math.pi / 2)
    metal(nose, DARK, seed=12)
    slot = box(2.5, 0.35, 0.2, bevel=0.02)
    at(slot, 0, 0.4, 5.7)
    solid(slot, 0x050505)
    parts = [hull, nose, slot]
    for side in (-1, 1):
        pod = box(1.3, 1.3, 3.2, bevel=0.12)
        at(pod, side * 4, -0.6, 1.5)
        metal(pod, DARK, seed=13 + side, rust=0.3)
        bar = cyl(0.25, 0.32, 4.5, 10)
        at(bar, side * 4, -0.6, 4.5, rx=math.pi / 2)
        metal(bar, GUN)
        brake = cyl(0.36, 0.36, 0.6, 10)
        at(brake, side * 4, -0.6, 6.5, rx=math.pi / 2)
        solid(brake, 0x101012)
        arm = box(1.6, 0.5, 0.8, bevel=0.06)
        at(arm, side * 3.1, -0.6, 1.5)
        metal(arm, DARK)
        parts += [pod, bar, brake, arm]
    for i in range(3):
        a = cyl(0.07, 0.1, 3 + i, 6)
        at(a, -1 + i, 3.2 + i * 0.5, -2 - i)
        solid(a, DARK)
        parts.append(a)
    for i in range(4):
        vent = box(0.9, 0.12, 0.5, bevel=0.02)
        at(vent, -1.5 + i, 2.35, -2.2)
        solid(vent, 0x0c0c0e)
        parts.append(vent)
    lamp = cyl(0.6, 0.8, 0.6, 12)
    at(lamp, 0, -1.6, 4, rx=0.0)
    metal(lamp, DARK)
    parts.append(lamp)
    done("walker_hull", parts, ao=(10, 2.0, 0.5), hard=40)

    th = box(1.2, 8, 1.4, bevel=0.15)
    tf(th, R(-0.5) @ T(0, -4, 0))
    metal(th, GUN, seed=15, rust=0.3)
    hip = sph(1.0, 12, 8)
    metal(hip, DARK)
    pist = cyl(0.18, 0.18, 6, 8)
    tf(pist, R(-0.5) @ T(0, -4, -0.9))
    solid(pist, 0x606266)
    kn = sph(0.85, 12, 8)
    at(kn, 0, -7, 3.8)
    metal(kn, DARK)
    done("walker_thigh", [th, hip, pist, kn], ao=(10, 1.5, 0.5), hard=40)
    sh = box(1.0, 8.5, 1.0, bevel=0.12)
    tf(sh, R(0.62) @ T(0, -4.2, 0))
    metal(sh, DARK, seed=16, rust=0.3)
    foot = box(2.4, 0.55, 4.2, bevel=0.15)
    at(foot, 0, -7.4, -4.6)
    metal(foot, GUN, rust=0.5)
    claws = []
    for k in (-1, 0, 1):
        c = box(0.4, 0.4, 1.4, bevel=0.06)
        at(c, k * 0.85, -7.5, -2.2 + abs(k) * 0.3, ry=k * 0.2)
        metal(c, DARK)
        claws.append(c)
    done("walker_shin", [sh, foot] + claws, ao=(10, 1.5, 0.5), hard=40)


def drone_parts():
    body = cyl(0.0, 2.2, 1, 4)
    tf(body, R(math.pi / 2) @ S(1, 1, 0.4) @ R(0, math.pi / 4, 0))
    tf(body, S(1, 1, 1.8))
    metal(body, 0x16161a, seed=21)
    parts = [body]
    for side in (-1, 1):
        boom = box(1.8, 0.12, 0.25, bevel=0.03)
        at(boom, side * 1.3, 0, -0.6)
        metal(boom, DARK)
        ring = cyl(0.55, 0.55, 0.22, 16, caps=False)
        sol = ring.modifiers.new("sol", "SOLIDIFY")
        sol.thickness = 0.08
        B.apply_mods(ring)
        at(ring, side * 2.2, 0, -0.6)
        metal(ring, GUN)
        hub = cyl(0.12, 0.12, 0.25, 8)
        at(hub, side * 2.2, 0, -0.6)
        solid(hub, 0x0c0c0e)
        parts += [boom, ring, hub]
    gun = cyl(0.08, 0.1, 0.9, 8)
    at(gun, 0, -0.4, 1.2, rx=math.pi / 2)
    metal(gun, DARK)
    parts.append(gun)
    done("drone_body", parts, ao=(10, 0.8, 0.5), hard=40)


def jet():
    """Human strike fighter, nose +z: blended fuselage, delta wing, twin canted tails, canards, intakes,
    stores, two nozzles. Grey-blue with darker panels, amber identification bands."""
    hull = 0x5a6470
    fus = cyl(0.9, 1.15, 11, 12, rings=6)
    tf(fus, R(math.pi / 2) @ S(1.1, 1, 0.8))
    for v in fus.data.vertices:
        p = v3(v.co)
        # Flatten the underside a touch, swell the spine.
        if p.y < 0:
            v.co.z *= 0.8
    metal(fus, hull, panel=0.06, seed=31)
    nose = cyl(0.0, 0.9, 4.5, 12, rings=3)
    tf(nose, T(0, 0, 7.7) @ R(math.pi / 2) @ S(1.1, 1, 0.8))
    metal(nose, 0x4a525c, panel=0.03)
    radome = cyl(0.0, 0.35, 0.9, 10)
    at(radome, 0, 0, 9.55, rx=math.pi / 2)
    solid(radome, 0x2a2e34)
    canopy = sph(0.75, 16, 10)
    at(canopy, 0, 0.62, 3.9, s=(0.8, 0.62, 2.4))
    solid(canopy, 0x0c2a34, 0.05)
    parts = [fus, nose, radome, canopy]
    # Delta wing: apex forward, swept leading edge, straight trailing edge; thin, with a little dihedral.
    for side in (-1, 1):
        pts = [(0.6, 4.4), (7.6, -2.9), (7.6, -3.9), (0.6, -4.4)]
        verts = []
        for x, z in pts:
            for y in (-0.12, 0.08):
                verts.append(Vector((side * x, y - 0.25 + 0.05 * x, z - 0.4)))
        # quad faces for a thin slab: top (y high), bottom, edges
        idx = lambda i, top: i * 2 + (1 if top else 0)
        faces = [tuple(idx(i, True) for i in range(4)), tuple(idx(i, False) for i in reversed(range(4)))]
        for i in range(4):
            j = (i + 1) % 4
            faces.append((idx(i, False), idx(j, False), idx(j, True), idx(i, True)))
        w = B.mesh_from([C @ v for v in verts], faces, uid("wing"))
        bm = bmesh.new()
        bm.from_mesh(w.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(w.data)
        bm.free()
        metal(w, hull, panel=0.08, seed=32 + side)
        parts.append(w)
        tail = box(0.14, 2.7, 2.5, bevel=0.03)
        tf(tail, T(side * 1.3, 0.4, -4.5) @ R(0.35, 0, side * -0.35) @ T(0, 1.35, 0))
        metal(tail, 0x4a525c, seed=34)
        tcol = tail.data.color_attributes["Col"]
        for v in tail.data.vertices:
            if v3(v.co).y > 2.5:
                tcol.data[v.index].color = (*lin(0xc8902a), 1)
        can = box(2.2, 0.07, 1.0, bevel=0.02)
        tf(can, T(side * 0.9, 0.1, 4.8) @ R(0, side * 0.3, 0) @ T(side * 1.1, 0, 0))
        metal(can, 0x4a525c)
        intake = box(0.7, 0.8, 2.6, bevel=0.08)
        at(intake, side * 1.05, -0.25, 1.8)
        metal(intake, 0x4e5864)
        mouth = box(0.5, 0.6, 0.1)
        at(mouth, side * 1.05, -0.25, 3.12)
        solid(mouth, 0x08090a)
        noz = cyl(0.55, 0.45, 1.1, 12, caps=False)
        sol = noz.modifiers.new("sol", "SOLIDIFY")
        sol.thickness = 0.06
        B.apply_mods(noz)
        at(noz, side * 0.6, 0, -5.9, rx=math.pi / 2)
        solid(noz, 0x2a2c30, 0.1, 6)
        parts += [tail, can, intake, mouth, noz]
        for k in (3.2, 5.2):
            m = cyl(0.12, 0.12, 2.4, 8)
            at(m, side * k, -0.55, -1.2, rx=math.pi / 2)
            solid(m, 0xd8d8d0)
            mt = cyl(0.0, 0.12, 0.35, 8)
            at(mt, side * k, -0.55, 0.17, rx=math.pi / 2)
            solid(mt, 0x8a2a20)
            pylon = box(0.06, 0.3, 1.2)
            at(pylon, side * k, -0.35, -1.2)
            solid(pylon, 0x3a4048)
            parts += [m, mt, pylon]
    done("jet", parts, ao=(10, 1.5, 0.5), hard=35)


def rifle():
    """Rifle in hand space: barrel along -y (where the forearm points), stock toward +y."""
    m = 0x1c1e20
    body = box(0.07, 0.55, 0.12, bevel=0.01)
    at(body, 0, -0.1, 0.03)
    metal(body, m, panel=0.02)
    barrel = cyl(0.02, 0.022, 0.45, 8)
    at(barrel, 0, -0.58, 0.05)
    solid(barrel, 0x101112)
    shroud = cyl(0.035, 0.035, 0.22, 8)
    at(shroud, 0, -0.43, 0.05)
    solid(shroud, 0x2a2c2e)
    mag = box(0.05, 0.12, 0.17, bevel=0.01)
    at(mag, 0, -0.12, -0.09, rx=0.2)
    solid(mag, 0x2a2a26)
    stock = box(0.06, 0.28, 0.11, bevel=0.015)
    at(stock, 0, 0.28, 0.0)
    solid(stock, 0x3a3f2c)
    scope = cyl(0.025, 0.025, 0.16, 8)
    at(scope, 0, -0.12, 0.13)
    solid(scope, 0x101112)
    strip = box(0.075, 0.18, 0.02)
    at(strip, 0, -0.15, 0.1)
    solid(strip, 0xe0b04a)
    done("rifle", [body, barrel, shroud, mag, stock, scope, strip], ao=(8, 0.08, 0.4), hard=40)


# ------------------------------------------------------------------ distance versions

BUILDINGS = ["hut0", "hut1", "hut2", "rack", "quern", "granary", "house0", "house1", "house2", "pot", "storehouse",
             "furnace", "cart0", "cart1", "ziggurat", "archive", "roundhouse", "hall_mud", "hall_stone"]


def add_lo(name, ratio=0.18, floor=120, hard=40):
    """`<name>_lo`: the same building decimated for the far tiles (the game swaps it in past ~64 m).

    The hard-edge seams are welded first so decimation works on one surface, then split again.
    AO and paint are point colours, so they carry over (interpolated).
    """
    ob = next(o for o in built if o.name == name)
    lo = ob.copy()
    lo.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(lo)
    bm = bmesh.new()
    bm.from_mesh(lo.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(lo.data)
    bm.free()
    n = len(lo.data.polygons)
    B.decimate(lo, max(floor, int(n * ratio)))
    sharp(lo, hard)
    lo.name = lo.data.name = name + "_lo"
    built.append(lo)
    print("LOD", lo.name, n, "->", len(lo.data.polygons), "faces")


# ------------------------------------------------------------------ build all

def main():
    B.reset()
    for i, h in enumerate((0x8a6a48, 0x7a5a3c, 0x96764e)):
        hut(f"hut{i}", 800 + i, h)
    rack("rack", 810)
    meatrack("meatrack", 811)
    meatrack_cut("meatrack_cut", 811)
    meatstrip("meatstrip", 812)
    brands("brands", 813)
    shafttrestle("shafttrestle", 814)
    shafttrestle_cut("shafttrestle_cut", 814)
    shafthead("shafthead", 815)
    waterhole("waterhole", 816)
    waterhole_foul("waterhole_foul", 816)
    rimstone("rimstone", 817)
    grainbasket("grainbasket", 818)
    grainbasket_cut("grainbasket_cut", 818)
    grainheap("grainheap", 819)
    stake("stake0", 820, 2.3)
    stake("stake1", 821, 2.6)
    quern("quern", 830)
    granary("granary", 840)
    for i, (w, d, c) in enumerate(((3.8, 3.1, 0xb08a62), (4.4, 3.5, 0xa47e58), (4.8, 3.7, 0xbc9670))):
        house(f"house{i}", 850 + i, w, d, c)
    roundhouse("roundhouse", 920)
    hall_mud("hall_mud", 930)
    hall_stone("hall_stone", 940)
    pot("pot", 860)
    storehouse("storehouse", 870)
    furnace("furnace", 880)
    cart("cart0", 890, True)
    cart("cart1", 891, False)
    ziggurat("ziggurat", 900)
    archive("archive", 910)
    robot_parts()
    walker_parts()
    drone_parts()
    jet()
    rifle()
    for name in BUILDINGS:
        add_lo(name)

    if B.PREVIEW:
        show = ["hut0", "house1", "granary", "storehouse", "furnace", "cart0", "archive", "jet"]
        for o in built:
            o.hide_render = o.name not in show
        xs = {"hut0": -16, "house1": -10, "granary": -5, "storehouse": 1, "furnace": 6, "cart0": 9, "archive": 16, "jet": 0}
        for o in built:
            if o.name in xs:
                o.location = (xs[o.name], 0 if o.name != "jet" else 14, 0 if o.name != "jet" else 4)
        B.preview("structures", center=(0, 4, 2), dist=48, angles=(0, 40))
        xs = {"roundhouse": -11, "hall_mud": 0, "hall_stone": 11}
        for o in built:
            o.hide_render = o.name not in xs
            o.location = (xs.get(o.name, 0), 0, 0)
        B.preview("elders", center=(0, 0, 2.5), dist=75, angles=(0, 35, 160))
        for o in built:
            o.location = (0, 0, 0)
            o.hide_render = False
    B.export(os.path.join(OUT, "structures.glb"))


if __name__ == "__main__":
    main()
