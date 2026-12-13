"""A small sculpting tool for build_people.py: shapes as signed distance fields, turned into a mesh by surface nets.

Metaballs (build_models.py) melt everything into clay: there is one blending radius, and nothing thinner than a thumb
survives. Here every stroke says how softly it joins what is already there (`k`, metres), so an eyelid can have an edge
and a cheek none. The grid is finer wherever detail is asked for, so a face is sampled every 1.3 mm and a thigh every 4.

Strokes are applied in order. All of them are mirrored unless `one` is set (give the +X side).
"""
import numpy as np
import bpy
from mathutils import Vector

FAR = 0.2


def _smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def _frame(axis):
    """Rows: the axes of a frame whose z is `axis`."""
    z = np.array(Vector(axis).normalized())
    q = Vector((0, 0, 1)).rotation_difference(Vector(z))
    return np.array(q.to_matrix()).T


class Sdf:
    def __init__(self, inflate=0.0):
        self.ops = []
        self.inflate = inflate

    # ---- strokes
    def ell(self, c, semi, k=0.02, axis=None, neg=False, one=False, tag=0):
        """An ellipsoid; `axis` is where its z radius points."""
        r = max(semi)
        c = np.array(c, float)
        self.ops.append(dict(t="ell", c=c, s=np.array(semi, float), R=None if axis is None else _frame(axis), k=k, neg=neg, one=one, tag=tag,
                             lo=c - r, hi=c + r))
        return self

    def cone(self, a, b, ra, rb=None, k=0.02, neg=False, one=False, tag=0):
        """A tapering rod with round ends."""
        rb = ra if rb is None else rb
        a, b, r = np.array(a, float), np.array(b, float), max(ra, rb)
        self.ops.append(dict(t="cone", a=a, b=b, ra=ra, rb=rb, k=k, neg=neg, one=one, tag=tag,
                             lo=np.minimum(a, b) - r, hi=np.maximum(a, b) + r))
        return self

    def rope(self, pts, radii, k=0.01, **kw):
        for (a, ra), (b, rb) in zip(zip(pts, radii), zip(pts[1:], radii[1:])):
            self.cone(a, b, ra, rb, k=k, **kw)
        return self

    def cut(self, fn, k=0.0):
        """Keep only where fn(x, y, z) <= 0 (metres, roughly a distance)."""
        self.ops.append(dict(t="cut", fn=fn, k=k))
        return self

    def add(self, fn, lo, hi, k=0.01, neg=False, one=True, tag=0):
        """A stroke given as its own distance function."""
        self.ops.append(dict(t="fn", fn=fn, k=k, neg=neg, one=one, tag=tag, lo=np.array(lo, float), hi=np.array(hi, float)))
        return self

    # ---- evaluation
    @staticmethod
    def _dist(o, x, y, z):
        if o["t"] == "fn":
            return o["fn"](x, y, z)
        if o["t"] == "ell":
            p = [x - o["c"][0], y - o["c"][1], z - o["c"][2]]
            if o["R"] is not None:
                R = o["R"]
                p = [R[i, 0] * p[0] + R[i, 1] * p[1] + R[i, 2] * p[2] for i in range(3)]
            s = o["s"]
            k0 = np.sqrt(sum((p[i] / s[i]) ** 2 for i in range(3)))
            k1 = np.sqrt(sum((p[i] / s[i] ** 2) ** 2 for i in range(3)))
            return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        a, ba = o["a"], o["b"] - o["a"]
        px, py, pz = x - a[0], y - a[1], z - a[2]
        t = np.clip((px * ba[0] + py * ba[1] + pz * ba[2]) / max(1e-12, ba @ ba), 0, 1)
        dx, dy, dz = px - ba[0] * t, py - ba[1] * t, pz - ba[2] * t
        r = o["ra"] + (o["rb"] - o["ra"]) * t
        return np.sqrt(dx * dx + dy * dy + dz * dz) - r

    def grid(self, xs, ys, zs):
        """The field on a grid."""
        f = np.full((len(xs), len(ys), len(zs)), FAR, np.float32)
        for o in self.ops:
            if o["t"] == "cut":
                X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij", sparse=True)
                g = np.broadcast_to(o["fn"](X, Y, Z), f.shape).astype(np.float32)
                f = -_smin(-f, -g, o["k"])
                continue
            pad = o["k"] + self.inflate + 0.03
            for s in ((1,) if o["one"] else (1, -1)):
                lo, hi = o["lo"] - pad, o["hi"] + pad
                if s < 0:
                    lo, hi = np.array([-hi[0], lo[1], lo[2]]), np.array([-lo[0], hi[1], hi[2]])
                i = [slice(*np.searchsorted(v, (lo[a], hi[a]))) for a, v in enumerate((xs, ys, zs))]
                if any(q.stop <= q.start for q in i):
                    continue
                X, Y, Z = np.meshgrid(xs[i[0]] * s, ys[i[1]], zs[i[2]], indexing="ij", sparse=True)
                d = self._dist(o, X, Y, Z)
                part = f[i[0], i[1], i[2]]
                if o["neg"]:
                    part[...] = -_smin(-part, d, o["k"])
                else:
                    part[...] = _smin(part, d, o["k"])
        return f - self.inflate

    def near(self, P):
        """The field at single points (N x 3)."""
        P = np.asarray(P, float)
        f = np.full(len(P), FAR)
        for o in self.ops:
            for s in ((1,) if o.get("one", True) else (1, -1)):
                if o["t"] == "cut":
                    f = -_smin(-f, -o["fn"](P[:, 0], P[:, 1], P[:, 2]), o["k"])
                    continue
                d = self._dist(o, P[:, 0] * s, P[:, 1], P[:, 2])
                f = -_smin(-f, d, o["k"]) if o["neg"] else _smin(f, d, o["k"])
        return f - self.inflate

    def build(self, name, res=0.004, fine=(), box=None):
        """Mesh it. `fine`: (res, (x0, x1), (y0, y1), (z0, z1)) areas sampled more closely (x is mirrored)."""
        if box is None:
            o = [q for q in self.ops if q["t"] != "cut" and not q.get("neg")]
            lo = np.min([q["lo"] for q in o], 0) - self.inflate - res * 2
            hi = np.max([q["hi"] for q in o], 0) + self.inflate + res * 2
            if any(not q["one"] for q in o):
                m = max(abs(lo[0]), abs(hi[0]))
                lo[0], hi[0] = -m, m
        else:
            lo, hi = np.array(box[0], float), np.array(box[1], float)
        axes = []
        for a in range(3):
            spans = []
            for f in fine:
                s = f[1 + a]
                spans.append((f[0], s[0], s[1]))
                if a == 0:
                    spans.append((f[0], -s[1], -s[0]))
            v, out = lo[a], [lo[a]]
            while v < hi[a]:
                st = res
                for r, s0, s1 in spans:
                    d = max(0.0, s0 - v, v - s1)        # grow the cells gradually away from the fine part
                    st = min(st, r + d * 0.25)
                v += st
                out.append(v)
            axes.append(np.array(out))
        f = self.grid(*axes)
        v, q = nets(f, *axes)
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(v)); me.vertices.foreach_set("co", v.astype(np.float32).ravel())
        me.loops.add(len(q) * 4); me.loops.foreach_set("vertex_index", q.astype(np.int32).ravel())
        me.polygons.add(len(q))
        me.polygons.foreach_set("loop_start", np.arange(0, len(q) * 4, 4, dtype=np.int32))
        me.update(calc_edges=True)
        me.validate()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        print("SDF", name, f.shape, len(v), "verts")
        return ob


def nets(f, xs, ys, zs):
    """Surface nets on a grid of uneven spacing: one vertex per cell the surface crosses, one quad per crossed edge."""
    s = f < 0
    nx, ny, nz = f.shape
    c = np.zeros((nx - 1, ny - 1, nz - 1), np.uint8)
    for i in (0, 1):
        for j in (0, 1):
            for k in (0, 1):
                c += s[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k]
    I, J, K = np.nonzero((c > 0) & (c < 8))
    idx = np.full(c.shape, -1, np.int64)
    idx[I, J, K] = np.arange(len(I))
    acc, cnt = np.zeros((len(I), 3)), np.zeros(len(I))
    ax = (xs, ys, zs)
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    for p in corners:
        for a in range(3):
            if p[a]:
                continue
            q = list(p); q[a] = 1
            fa, fb = f[I + p[0], J + p[1], K + p[2]], f[I + q[0], J + q[1], K + q[2]]
            m = (fa < 0) != (fb < 0)
            t = np.where(m, fa / np.where(m, fa - fb, 1), 0)
            pa = np.stack([ax[d][(I, J, K)[d] + p[d]] for d in range(3)], 1)
            pb = np.stack([ax[d][(I, J, K)[d] + q[d]] for d in range(3)], 1)
            acc += np.where(m[:, None], pa + (pb - pa) * t[:, None], 0)
            cnt += m
    v = acc / cnt[:, None]
    quads = []
    for a in range(3):
        b, d = (a + 1) % 3, (a + 2) % 3
        sl0, sl1 = [slice(1, -1)] * 3, [slice(1, -1)] * 3
        sl0[a], sl1[a] = slice(0, -1), slice(1, None)
        s0, s1 = s[tuple(sl0)], s[tuple(sl1)]
        for inside, flip in ((s0 & ~s1, False), (~s0 & s1, True)):
            e = np.nonzero(inside)
            g = [e[0].copy(), e[1].copy(), e[2].copy()]
            for d2 in range(3):
                if d2 != a:
                    g[d2] += 1
            def cell(db, dd):
                h = [x.copy() for x in g]
                h[b] -= db; h[d] -= dd
                return idx[h[0], h[1], h[2]]
            q = np.stack([cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)], 1)
            quads.append(q[:, ::-1] if flip else q)
    return v, np.concatenate(quads)
