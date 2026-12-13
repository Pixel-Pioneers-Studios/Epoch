"""Builds the birds in Blender and exports them to one GLB.

    blender -b --factory-startup -P art/build_birds.py -- public/models [preview_dir]

Same toolkit and conventions as art/build_structures.py (three.js space, Y up, facing +Z).

Each species comes as two light meshes, drawn instanced and animated in the vertex shader (src/birds.ts):
  <name>_sit  standing with folded wings, feet at y 0. The game tips everything above the hips forward to peck.
  <name>_fly  wings spread flat along X, body centred on the origin. The game bends the wings at the shoulder and the
              wrist by distance from the midline, so nothing but the wings may reach past the shoulder (SHOULDER).

crow, gull, sparrow, heron. Keep the hip and shoulder numbers in step with SPECIES in src/birds.ts.
"""
import math, os, sys
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402
import build_structures as S  # noqa: E402
from build_structures import at, sph, lin, done, v3, uid, built  # noqa: E402
from build_epoch4 import rod, loft, recalc  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
B.PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] else None


def tube(path, segs=10):
    """A tapering body along a path in the YZ plane: [(y, z, half width, half height)], rings square to the path."""
    rings = []
    for i, (y, z, rx, ry) in enumerate(path):
        a, b = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        d = Vector((0, b[0] - a[0], b[1] - a[1])).normalized()
        up = Vector((0, d.z, -d.y))
        rings.append([tuple(Vector((math.cos(t) * rx, y, z)) + up * math.sin(t) * ry) for t in [k * math.tau / segs for k in range(segs)]])
    ob = loft(rings, uid("tube"))
    # Close the ends.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(ob.data)
    bm.free()
    return recalc(ob)


def plate(sections, name="plate"):
    """A thin wing or tail: [(x, y, z front, z back, thickness)] lofted as flat diamonds."""
    rings = [[(x, y, zf), (x, y + th, zf * 0.65 + zb * 0.35), (x, y, zb), (x, y - th * 0.4, zf * 0.65 + zb * 0.35)] for x, y, zf, zb, th in sections]
    ob = loft(rings, uid(name))
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(ob.data)
    bm.free()
    return recalc(ob)


def colour(ob, fn):
    B.paint(ob, lambda co, n: tuple(fn(v3(co), v3(n))))
    return ob


def flat(hex_):
    c = lin(hex_)
    return lambda p, n: c


def fan(y, z0, length, w0, w1, n, fn, droop=0.0):
    """A tail: one plate across, from the rump (z0) back, with a notched edge."""
    cols = []
    for i in range(n * 2 + 1):
        u = -1 + i / n
        L = length * (1 - 0.14 * u * u) * (0.93 if i % 2 else 1.0)
        cols.append([(u * w0, y, z0), (u * w1, y - droop, z0 - L)])
    th = 0.006
    top = [[(a[0], a[1] + th, a[2]), (b[0], b[1] + th * 0.4, b[2]), (b[0], b[1] - th * 0.4, b[2]), (a[0], a[1] - th, a[2])] for a, b in cols]
    ob = recalc(loft(top, uid("fan")))
    return colour(ob, fn)


def head(y, z, r, beak, fn, beak_hex, eye_hex=0x0c0a08, tip_hex=None, down=0.12, flatten=1.0):
    """A round head with a tapering beak of (length, half width, half height), facing +z."""
    h = sph(r, 10, 7)
    at(h, 0, y, z, s=(0.86, 0.9, 1.08))
    colour(h, fn)
    L, bw, bh = beak
    bk = tube([(y - 0.05 * r, z + r * 0.7, bw, bh), (y - 0.08 * r - L * down * 0.3, z + r * 0.8 + L * 0.5, bw * 0.75, bh * 0.8 * flatten), (y - 0.1 * r - L * down, z + r * 0.8 + L, bw * 0.12, bh * 0.15)], 6)
    bc, tc = lin(beak_hex), lin(tip_hex if tip_hex is not None else beak_hex)
    colour(bk, lambda p, n: tc if p.z > z + r * 0.8 + L * 0.72 else bc)
    parts = [h, bk]
    for s in (-1, 1):
        e = sph(r * 0.17, 6, 4)
        at(e, s * r * 0.72, y + r * 0.2, z + r * 0.42)
        colour(e, flat(eye_hex))
        parts.append(e)
    return parts


def legs(hip_y, z, gap, r, hex_, foot, knee=0.0):
    """Two thin legs to the ground, with three toes forward and one back."""
    parts = []
    c = flat(hex_)
    for s in (-1, 1):
        x = s * gap
        if knee:
            parts.append(rod((x, hip_y, z), (x, hip_y * 0.5, z - knee), r, 5, r))
            parts.append(rod((x, hip_y * 0.5, z - knee), (x, 0.01, z), r, 5, r * 0.9))
        else:
            parts.append(rod((x, hip_y, z), (x, 0.01, z), r, 5, r * 0.9))
        for a in (-0.5, 0, 0.5, math.pi):
            L = foot * (0.6 if a == math.pi else 1)
            parts.append(rod((x, 0.008, z), (x + math.sin(a) * L, 0.004, z + math.cos(a) * L), r * 0.9, 4, r * 0.5))
    for p in parts:
        colour(p, c)
    return parts


def folded(x, y, z, length, h, pitch, fn, tip=0.0):
    """A folded wing laid along the flank: a flat leaf, deepest near the shoulder, its tip reaching over the tail."""
    parts = []
    for s in (-1, 1):
        rings = []
        for t, w, d in ((0, 0.25, 0.4), (0.12, 0.8, 1.0), (0.35, 1.0, 1.0), (0.62, 0.72, 0.7), (0.85, 0.36, 0.4), (1.0, 0.06, 0.12)):
            zz = z - t * length
            yy = y - t * length * math.tan(pitch)
            xx = x * (1 - 0.55 * t) + tip * t
            rings.append([(s * (xx + d * 0.16 * h), yy, zz), (s * xx, yy + w * h * 0.55, zz), (s * (xx - d * 0.16 * h), yy, zz), (s * xx, yy - w * h * 0.5, zz)])
        ob = loft(rings, uid("fold"))
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bm.to_mesh(ob.data)
        bm.free()
        recalc(ob)
        S.subdiv(ob, 1)
        parts.append(colour(ob, fn))
    return parts


def wing(sections, fn, fingers=None):
    """Both wings from one set of sections; `fingers` adds separated primaries: [(x, z) from, (x, z) to, width]."""
    parts = []
    for s in (-1, 1):
        w = plate([(s * x, y, zf, zb, th) for x, y, zf, zb, th in sections])
        S.subdiv(w, 1)
        parts.append(colour(w, fn))
        for (x0, z0), (x1, z1), wd in fingers or []:
            f = recalc(loft([[(s * x0, 0.0, z0 + wd), (s * x0, 0.006, z0), (s * x0, 0.0, z0 - wd), (s * x0, -0.004, z0)],
                             [(s * (x0 + x1) / 2, 0.0, (z0 + z1) / 2 + wd * 0.95), (s * (x0 + x1) / 2, 0.005, (z0 + z1) / 2), (s * (x0 + x1) / 2, 0.0, (z0 + z1) / 2 - wd * 0.95), (s * (x0 + x1) / 2, -0.003, (z0 + z1) / 2)],
                             [(s * x1, 0.0, z1 + wd * 0.25), (s * x1, 0.002, z1), (s * x1, 0.0, z1 - wd * 0.25), (s * x1, -0.002, z1)]], uid("fing")))
            parts.append(colour(f, fn))
    return parts


def finish(name, parts):
    done(name, parts, ao=(8, 0.12, 0.35), hard=55)


# ------------------------------------------------------------------ crow (0.5 m, span 1.0 m)

def crow():
    base, sheen = lin(0x17181d), lin(0x2c3350)

    def feathers(p, n):
        return base.lerp(sheen, max(0, n.y) * 0.75)
    body = [(0.0, -0.17, 0.02, 0.015), (0.005, -0.12, 0.05, 0.04), (0.0, -0.02, 0.078, 0.072), (0.005, 0.07, 0.074, 0.07), (0.03, 0.14, 0.048, 0.05), (0.045, 0.19, 0.034, 0.036)]
    b = colour(tube(body), feathers)
    parts = [b] + head(0.052, 0.21, 0.05, (0.075, 0.015, 0.019), feathers, 0x101012, 0x2c2622) + [fan(0.0, -0.13, 0.17, 0.028, 0.085, 4, feathers)]
    w = [(0.05, 0.02, 0.1, -0.1, 0.02), (0.2, 0.025, 0.12, -0.11, 0.016), (0.3, 0.02, 0.11, -0.1, 0.012), (0.4, 0.01, 0.07, -0.08, 0.008)]
    fingers = [((0.36, 0.045), (0.54, 0.0), 0.017), ((0.36, 0.01), (0.545, -0.055), 0.017), ((0.35, -0.025), (0.52, -0.105), 0.017), ((0.33, -0.055), (0.47, -0.14), 0.017)]
    finish("crow_fly", parts + wing(w, feathers, fingers))

    sit = [(0.145, -0.15, 0.02, 0.016), (0.16, -0.11, 0.05, 0.042), (0.185, -0.02, 0.078, 0.075), (0.215, 0.06, 0.07, 0.07), (0.262, 0.105, 0.048, 0.05), (0.292, 0.125, 0.04, 0.04)]
    parts = [colour(tube(sit), feathers)] + head(0.312, 0.14, 0.05, (0.078, 0.015, 0.019), feathers, 0x101012, 0x2c2622)
    parts += [fan(0.148, -0.11, 0.17, 0.026, 0.05, 3, feathers, 0.035)] + folded(0.072, 0.212, 0.075, 0.31, 0.12, 0.2, feathers, 0.0)
    parts += legs(0.15, 0.0, 0.035, 0.008, 0x15151a, 0.045)
    finish("crow_sit", parts)


# ------------------------------------------------------------------ gull (0.55 m, span 1.35 m)

def gull():
    white, grey, black = lin(0xf2f1ec), lin(0x9aa6b0), lin(0x1c1e22)

    def bodyc(p, n):
        return white

    def wings(p, n):
        x = abs(p.x)
        if x > 0.56:
            return white if 0.6 < x < 0.625 else black
        return grey if n.y > -0.15 else white
    body = [(0.0, -0.2, 0.02, 0.015), (0.004, -0.14, 0.052, 0.04), (0.0, -0.02, 0.08, 0.075), (0.004, 0.08, 0.075, 0.07), (0.02, 0.15, 0.05, 0.05), (0.03, 0.19, 0.04, 0.04)]
    hd = dict(beak_hex=0xe0a526, eye_hex=0x14120e, tip_hex=0xc8622a, down=0.2)
    parts = [colour(tube(body), bodyc)] + head(0.035, 0.21, 0.052, (0.07, 0.012, 0.016), bodyc, **hd) + [fan(0.0, -0.15, 0.15, 0.03, 0.08, 4, bodyc)]
    w = [(0.05, 0.02, 0.1, -0.08, 0.02), (0.2, 0.03, 0.13, -0.06, 0.016), (0.34, 0.03, 0.13, -0.05, 0.012), (0.5, 0.02, 0.07, -0.07, 0.009), (0.62, 0.01, -0.01, -0.1, 0.006), (0.7, 0.0, -0.1, -0.13, 0.003)]
    finish("gull_fly", parts + wing(w, wings))

    def folded_c(p, n):
        return grey if p.z > -0.16 else black
    sit = [(0.17, -0.17, 0.02, 0.016), (0.18, -0.12, 0.05, 0.04), (0.19, -0.02, 0.08, 0.075), (0.21, 0.08, 0.072, 0.07), (0.26, 0.125, 0.045, 0.048), (0.3, 0.14, 0.038, 0.038)]
    parts = [colour(tube(sit), bodyc)] + head(0.325, 0.152, 0.052, (0.07, 0.012, 0.016), bodyc, **hd)
    parts += [fan(0.168, -0.13, 0.13, 0.026, 0.045, 3, bodyc)] + folded(0.072, 0.222, 0.09, 0.38, 0.115, 0.1, folded_c)
    parts += legs(0.16, 0.0, 0.036, 0.008, 0xd08a4a, 0.04)
    finish("gull_sit", parts)


# ------------------------------------------------------------------ sparrow (a little larger than life, so it reads)

def sparrow():
    brown, dark, pale, crown = lin(0x8a5c34), lin(0x3c2a1c), lin(0xcabfa6), lin(0x6a6158)

    def bodyc(p, n):
        if n.y < -0.1:
            return pale
        return brown.lerp(dark, 0.5 + 0.5 * math.sin(p.x * 190)) if n.y > 0.3 else brown.lerp(pale, 0.45)

    def headc(p, n):
        return crown if n.y > 0.45 else (dark if n.y < -0.35 and n.z > -0.2 else pale.lerp(brown, 0.35))

    def wings(p, n):
        return brown.lerp(dark, 0.55 + 0.45 * math.sin(p.x * 120)) if n.y > 0 else pale
    body = [(0.0, -0.075, 0.01, 0.008), (0.0, -0.05, 0.026, 0.022), (0.0, 0.0, 0.037, 0.035), (0.004, 0.04, 0.034, 0.033), (0.012, 0.065, 0.026, 0.026)]
    parts = [colour(tube(body, 8), bodyc)] + head(0.018, 0.082, 0.03, (0.022, 0.009, 0.01), headc, 0x3a3028) + [fan(0.0, -0.06, 0.08, 0.013, 0.032, 2, wings)]
    w = [(0.022, 0.01, 0.045, -0.035, 0.009), (0.09, 0.012, 0.045, -0.045, 0.006), (0.15, 0.006, 0.02, -0.05, 0.004), (0.2, 0.0, -0.03, -0.06, 0.002)]
    finish("sparrow_fly", parts + wing(w, wings))

    sit = [(0.05, -0.06, 0.012, 0.01), (0.055, -0.045, 0.026, 0.022), (0.065, 0.0, 0.039, 0.037), (0.083, 0.03, 0.035, 0.035), (0.102, 0.045, 0.027, 0.027)]
    parts = [colour(tube(sit, 8), bodyc)] + head(0.12, 0.052, 0.031, (0.022, 0.009, 0.01), headc, 0x3a3028)
    parts += [fan(0.052, -0.045, 0.08, 0.012, 0.02, 2, wings, -0.012)] + folded(0.034, 0.08, 0.03, 0.115, 0.05, 0.2, wings)
    parts += legs(0.045, 0.0, 0.015, 0.0035, 0x9a7a5c, 0.022)
    finish("sparrow_sit", parts)


# ------------------------------------------------------------------ heron (stands 0.95 m, span 1.8 m)

def heron():
    grey, pale, black, under = lin(0x8794a0), lin(0xe8e6de), lin(0x20242a), lin(0x6b7782)

    def bodyc(p, n):
        return pale if n.y < -0.25 else grey

    def neckc(p, n):
        return pale.lerp(grey, 0.25 + 0.2 * n.y)

    def headc(p, n):
        return black if n.y > 0.5 or (abs(n.x) > 0.7 and n.y > 0.2) else pale

    def wings(p, n):
        return black if p.z < -0.06 - 0.02 * abs(p.x) or abs(p.x) > 0.66 else (grey if n.y > 0 else under)
    bill = dict(beak_hex=0xd0a03a, eye_hex=0xd8b020, down=0.02)
    # Flying: the neck folded back against the shoulders, the legs trailing.
    parts = [colour(tube([(0.0, -0.26, 0.02, 0.02), (0.0, -0.16, 0.06, 0.055), (0.0, 0.0, 0.088, 0.09), (0.01, 0.12, 0.075, 0.085), (0.0, 0.2, 0.04, 0.06)]), bodyc),
             colour(tube([(0.0, 0.17, 0.035, 0.04), (-0.05, 0.26, 0.032, 0.036), (-0.015, 0.31, 0.028, 0.03), (0.05, 0.27, 0.026, 0.028), (0.075, 0.3, 0.026, 0.026)], 8), neckc)]
    parts += head(0.08, 0.34, 0.038, (0.16, 0.011, 0.014), headc, **bill) + [fan(0.0, -0.21, 0.13, 0.035, 0.075, 3, bodyc)]
    for s in (-1, 1):
        leg = rod((s * 0.025, -0.02, -0.18), (s * 0.02, -0.05, -0.66), 0.011, 5, 0.008)
        toe = rod((s * 0.02, -0.05, -0.66), (s * 0.025, -0.055, -0.76), 0.009, 4, 0.004)
        parts += [colour(leg, flat(0x8a7a4a)), colour(toe, flat(0x8a7a4a))]
    w = [(0.06, 0.03, 0.14, -0.15, 0.026), (0.28, 0.05, 0.18, -0.16, 0.02), (0.5, 0.045, 0.17, -0.15, 0.015), (0.68, 0.025, 0.1, -0.13, 0.01)]
    fingers = [((0.64, 0.06), (0.92, -0.02), 0.026), ((0.64, 0.01), (0.91, -0.1), 0.026), ((0.62, -0.04), (0.86, -0.17), 0.026), ((0.58, -0.08), (0.78, -0.21), 0.026)]
    finish("heron_fly", parts + wing(w, wings, fingers))

    # Standing: an S of neck over a hunched back, on long legs.
    parts = [colour(tube([(0.5, -0.2, 0.02, 0.02), (0.53, -0.12, 0.058, 0.055), (0.57, 0.0, 0.085, 0.092), (0.61, 0.09, 0.066, 0.08), (0.64, 0.14, 0.04, 0.05)]), bodyc),
             colour(tube([(0.62, 0.11, 0.038, 0.045), (0.64, 0.19, 0.032, 0.036), (0.71, 0.2, 0.027, 0.03), (0.78, 0.14, 0.025, 0.027), (0.85, 0.13, 0.024, 0.026), (0.91, 0.17, 0.026, 0.026)], 8), neckc)]
    parts += head(0.93, 0.2, 0.038, (0.16, 0.011, 0.014), headc, **bill)
    crest = rod((0, 0.945, 0.17), (0, 0.9, 0.03), 0.007, 4, 0.002)
    parts += [colour(crest, flat(0x20242a)), fan(0.505, -0.16, 0.12, 0.03, 0.04, 2, bodyc, 0.05)]
    parts += folded(0.08, 0.6, 0.1, 0.4, 0.16, 0.3, lambda p, n: black if p.z < -0.14 or p.y < 0.5 else grey)
    parts += legs(0.52, 0.0, 0.03, 0.011, 0x8a7a4a, 0.09, 0.03)
    finish("heron_sit", parts)


def main():
    B.reset()
    for f in (crow, gull, sparrow, heron):
        f()
    if B.PREVIEW:
        def show(name, items, dist, cy):
            for o in built:
                o.hide_render = o.name not in items
                x, y = items.get(o.name, (0, 0))
                o.location = (x, 0, y)
            B.preview(name, center=(0, 0, cy), dist=dist, angles=(-40, 60, 160))
        show("crow", {"crow_fly": (0, 0.75), "crow_sit": (0, 0)}, 6, 0.4)
        show("gull", {"gull_fly": (0, 0.75), "gull_sit": (0, 0)}, 7, 0.4)
        show("sparrow", {"sparrow_fly": (0, 0.28), "sparrow_sit": (0, 0)}, 2.2, 0.14)
        show("heron", {"heron_fly": (0, 1.4), "heron_sit": (0, 0)}, 11, 0.75)
        for o in built:
            o.location = (0, 0, 0)
            o.hide_render = False
    B.export(os.path.join(OUT, "birds.glb"))


if __name__ == "__main__":
    main()
