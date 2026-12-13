"""The body Epoch's people are made from: MakeHuman's base mesh (CC0, art/makehuman), shaped by people.py and posed onto
Epoch's own skeleton (build_models.human_joints), so every animation and everything worn keeps working.

`Human(who)` gives points, faces, texture coordinates, weights for Epoch's bones and the landmarks of the face. Its parts
can also be used as strokes in an Sdf (`region`), which is how clothes are cut to fit it.
"""
import os, sys, json, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "makehuman")
sys.path.insert(0, HERE)
from people import PEOPLE, expand

EYE_Z = 1.781            # the game's cameras, helmets and talk all aim at eyes this high
FINGERS = (2, 3, 4, 5)


def unit(v):
    return v / np.linalg.norm(v)


def between(a, b):
    """The smallest turn that takes direction a to b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def about(axis, ang):
    x, y, z = unit(np.asarray(axis, float))
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * K @ K


def stretch(axis, s):
    a = unit(axis)[:, None]
    return np.eye(3) + (s - 1) * a @ a.T


class Human:
    def __init__(self, who, joints):
        d = np.load(os.path.join(HERE, "body.npz"))
        X = d["v"].astype(float).copy()
        for k, w in expand(PEOPLE[who]["shape"]).items():
            if "ti:" + k in d:
                X[d["ti:" + k]] += w * d["td:" + k]
        gn = list(d["gnames"])
        body = d["f"][d["g"] == gn.index("body")]
        used = np.unique(body)
        # decimetres, Y up, facing +Z -> metres, Z up, facing -Y. +X is their left in both.
        X = np.stack([X[:, 0], -X[:, 2], X[:, 1]], 1)
        X[:, 2] -= X[used, 2].min()
        helper = lambda n: np.unique(d["f"][d["g"] == gn.index(n)])
        eye = X[helper("helper-l-eye")]
        X *= EYE_Z / ((eye[:, 2].min() + eye[:, 2].max()) / 2)
        self.bones, self.jv = json.loads(str(d["bones"])), json.loads(str(d["joints"]))
        self.W = {k[3:]: (d[k], d["ww:" + k[3:]]) for k in d.files if k.startswith("wi:")}
        self.X = X
        X[:, 1] += 0.030
        self.pose(joints)

        n = len(used)
        remap = np.full(len(X), -1); remap[used] = np.arange(n)
        self.used, self.P, self.F = used, self.X[used], remap[body]
        self.uv, self.FT = d["vt"].astype(float), d["ft"][d["g"] == gn.index("body")]
        self.helper = {g: self.X[helper(g)] for g in gn if g.startswith("helper")}
        self.hf = {g: (lambda f: np.searchsorted(np.unique(f), f))(d["f"][d["g"] == gn.index(g)]) for g in gn if g.startswith("helper")}
        self.remap = remap
        self.landmarks()

    def joint(self, name):
        return self.X[self.jv[name]].mean(0)

    def head(self, b): return self.joint(self.bones[b][0])
    def tail(self, b): return self.joint(self.bones[b][1])

    # ---- from their pose (arms out, feet apart) to ours (arms down)
    def pose(self, J):
        ours = {k: np.array(v, float) for k, v in J.items()}
        T = {}                                                          # bone -> (3x3, from, to): x' = R (x - from) + to
        keep = (np.eye(3), np.zeros(3), np.zeros(3))
        back = np.array([0, 0.018, 0])                                  # they carry the head a little further forward than our rig does
        T.update({"head": (np.eye(3), np.zeros(3), back), "neck01": (np.eye(3), np.zeros(3), back * 0.25),
                  "neck02": (np.eye(3), np.zeros(3), back * 0.5), "neck03": (np.eye(3), np.zeros(3), back * 0.8)})
        def limb(a0, a1, b0, b1):
            R = between(a1 - a0, b1 - b0) @ stretch(a1 - a0, np.linalg.norm(b1 - b0) / np.linalg.norm(a1 - a0))
            return R, a0, b0
        for side, s in (("L", 1), ("R", -1)):
            O = {k: v * [s, 1, 1] for k, v in ours.items()}
            h = lambda b: self.head(f"{b}.{side}")
            # legs
            hip, kn, an = h("upperleg01"), h("lowerleg01"), h("foot")
            to_hip = hip * [0.95, 1, 1]
            th, sn = limb(hip, kn, to_hip, O["kn"]), limb(kn, an, O["kn"], O["an"])
            ft = (np.diag([1, 1, O["an"][2] / an[2]]), an, O["an"])
            for b, t in (("upperleg01", th), ("upperleg02", th), ("lowerleg01", sn), ("lowerleg02", sn), ("foot", ft)): T[f"{b}.{side}"] = t
            # arms
            sh, el, wr, kn3 = h("upperarm01"), h("lowerarm01"), h("wrist"), h("finger3-1")
            to_sh = O["sh"] + [0.012 * s, 0, 0.004]
            up, fo = limb(sh, el, to_sh, O["el"]), limb(el, wr, O["el"], O["wr"])
            T[f"upperarm01.{side}"] = T[f"upperarm02.{side}"] = up
            Rs = between(sh - h("clavicle"), to_sh - h("clavicle"))
            T[f"clavicle.{side}"] = (Rs, h("clavicle"), h("clavicle"))
            T[f"shoulder01.{side}"] = (about([0, 1, 0], s * 0.5 * math.acos(np.clip(unit(el - sh) @ unit(O["el"] - to_sh), -1, 1))), sh, to_sh)
            # the hand: fingers down, back of it outward, thumb forward
            def frame(down, fwd):
                d = unit(down); f = unit(fwd - d * (fwd @ d))
                return np.stack([d, f, np.cross(d, f)], 1)
            across = h("finger2-1") - h("finger5-1")
            A = frame(kn3 - wr, across)
            B = frame(O["hand"] - O["wr"], np.array([-0.12 * s, -1, 0]))
            Rh = B @ A.T
            T[f"wrist.{side}"] = (Rh, wr, O["wr"])
            for m in (1, 2, 3, 4): T[f"metacarpal{m}.{side}"] = T[f"wrist.{side}"]
            t0 = h("finger1-1")
            Rt = about(B[:, 2], -0.18) @ about(B[:, 0], 0.06 * s) @ Rh                                                # the thumb lies along the hand
            for m in (1, 2, 3): T[f"finger1-{m}.{side}"] = (Rt, t0, Rh @ (t0 - wr) + O["wr"])
            # the forearm turns with the hand, more and more toward the wrist
            ax = unit(O["wr"] - O["el"])
            R0 = between(wr - el, O["wr"] - O["el"])
            fa = R0 @ A[:, 1]; fa = unit(fa - ax * (fa @ ax)); fb = unit(B[:, 1] - ax * (B[:, 1] @ ax))
            tw = math.atan2(np.cross(fa, fb) @ ax, fa @ fb)
            self.twist = math.degrees(tw)
            T[f"lowerarm01.{side}"] = (about(ax, tw * 0.25) @ fo[0], el, O["el"])
            T[f"lowerarm02.{side}"] = (about(ax, tw * 0.70) @ fo[0], el, O["el"])
            T[f"upperarm02.{side}"] = (about(O["el"] - to_sh, tw * 0.08) @ up[0], sh, to_sh)
            # fingers hang a little curled
            for f in FINGERS:
                p = h(f"finger{f}-1")
                # theirs are spread wide; bring them nearly together
                along = Rh @ (h(f"finger{f}-2") - p)
                lean = math.atan2(along @ B[:, 1], along @ B[:, 0])
                R = about(B[:, 2], -(lean - (0.05, 0.02, -0.02, -0.06)[f - 2]) * 0.85) @ Rh
                q = Rh @ (p - wr) + O["wr"]
                bend = -(B[:, 1]) * 1.0
                for m, a in ((1, 0.06), (2, 0.16), (3, 0.12)):
                    p2 = h(f"finger{f}-{m}")
                    q = R @ (p2 - p) + q if m > 1 else q
                    p = p2
                    R = about(bend * s, a) @ R
                    T[f"finger{f}-{m}.{side}"] = (R, p, q)
        # fill in: face bones go with the head, the rest with their parent
        def get(b):
            while b and b not in T: b = self.bones[b][2]
            return T[b] if b else keep
        acc, tot = np.zeros_like(self.X), np.zeros(len(self.X))
        for b, (i, w) in self.W.items():
            R, p, q = get(b)
            acc[i] += w[:, None] * ((self.X[i] - p) @ R.T + q); tot[i] += w
        ok = tot > 1e-4
        # joints and helpers carry no weights: each goes with the bone it is the head of
        old = self.X.copy()
        self.X[ok] = acc[ok] / tot[ok, None]
        for b, (hd, tl, par) in self.bones.items():
            R, p, q = get(b)
            for name, only in ((tl, True), (hd, False)):
                i = np.array(self.jv[name]); i = i[~ok[i]]
                self.X[i] = (old[i] - p) @ R.T + q

    # ---- what is where on the face
    def landmarks(self):
        e = self.helper["helper-l-eye"]
        c = (e.min(0) + e.max(0)) / 2
        self.EYE = Vector(c); self.EYE_R = float((e.max(0) - e.min(0))[[0, 2]].mean() / 2)
        self.TMJ = Vector(self.head("jaw")); self.TMJ.x = 0.0
        jaw = self.jaw()
        P = self.P
        mid = np.nonzero((np.abs(P[:, 0]) < 1e-4) & (P[:, 2] > 1.62) & (P[:, 2] < 1.80))[0]
        front = P[mid, 1].min()
        near = [i for i in mid if P[i, 1] < front + 0.035]
        up, lo = [i for i in near if jaw[i] < 0.5 and P[i, 2] < self.EYE.z - 0.045], [i for i in near if jaw[i] >= 0.5]
        a, b = min(up, key=lambda i: P[i, 2] + 0 * P[i, 1]), max(lo, key=lambda i: P[i, 2])
        self.lips = (a, b)
        self.MOUTH = Vector((P[a] + P[b]) / 2); self.MOUTH.x = 0
        self.NOSE = Vector(P[min((i for i in mid if P[i, 2] > self.MOUTH.z + 0.015), key=lambda i: P[i, 1])])

    def jaw(self):
        """0..1: how much each point of the body goes with the jaw."""
        return self.share(lambda b: self.under(b, "jaw"))

    def under(self, b, top):
        while b:
            if b == top: return True
            b = self.bones[b][2]
        return False

    def share(self, pick):
        n = len(self.X); a, t = np.zeros(n), np.zeros(n)
        for b, (i, w) in self.W.items():
            t[i] += w
            k = pick(b)
            if k: a[i] += w * float(k)
        return (a / np.maximum(t, 1e-6))[self.used]

    # ---- the rig
    def weights(self):
        """{Epoch's bone: weights of the body's points}. MakeHuman's `.L` is +X, which our models call `.R`."""
        out = {}
        for mh in self.W:
            base, _, side = mh.partition(".")
            s = {"L": ".R", "R": ".L"}.get(side, "")
            if base in ("root", "pelvis"): to = {"hips": 1}
            elif base == "spine05": to = {"hips": 0.65, "spine": 0.35}
            elif base == "spine04": to = {"hips": 0.15, "spine": 0.85}
            elif base.startswith(("spine", "breast", "clavicle")) or base == "neck01": to = {"spine": 1}
            elif base == "shoulder01": to = {"spine": 0.55, "upperarm" + s: 0.45}
            elif base == "neck02": to = {"spine": 0.5, "head": 0.5}
            elif base == "neck03": to = {"spine": 0.15, "head": 0.85}
            elif base.startswith("upperarm"): to = {"upperarm" + s: 1}
            elif base.startswith("lowerarm"): to = {"forearm" + s: 1}
            elif base.startswith(("wrist", "metacarpal", "finger1")): to = {"hand" + s: 1}
            elif base.startswith("finger"): to = {("fingers" if base.endswith("-1") else "tips") + s: 1}
            elif base.startswith("upperleg"): to = {"thigh" + s: 1}
            elif base.startswith("lowerleg"): to = {"shin" + s: 1}
            elif base.startswith(("foot", "toe")): to = {"foot" + s: 1}
            elif base == "orbicularis03": to = {"lid" + s: 1}
            elif self.under(mh, "jaw"): to = {"jaw": 1}
            else: to = {"head": 1}
            w = self.share(lambda b: b == mh)
            for k, a in to.items():
                out[k] = out.get(k, 0) + a * w
        return out

    # ---- parts of it as strokes
    def region(self, name):
        """torso | legs | arms | sleeves (arms without hands) | all: a field (see Field) around that part of the skin."""
        if not hasattr(self, "_fields"): self._fields = {}
        if name not in self._fields:
            w = self.weights()
            z = np.zeros(len(self.P))
            s = lambda *ks: sum((w.get(k + e, z) for k in ks for e in (".L", ".R", "")), z)
            hand, arm, leg = s("hand", "fingers", "tips"), s("upperarm", "forearm", "hand", "fingers", "tips"), s("thigh", "shin", "foot")
            pick = {"all": z + 1, "arms": arm, "sleeves": arm * (hand < 0.5), "legs": leg,
                    "torso": (arm < 0.65) * (leg < 0.65) * (self.P[:, 2] < 1.60)}[name]
            self._fields[name] = Field(self.P, self.F, pick > (0.35 if name != "all" else 0))
        return self._fields[name]


class Field:
    """Signed distance to part of a closed skin, on a grid: inside the skin *and* nearest to that part is negative."""
    BAND, RES = 0.07, 0.006

    def __init__(self, P, F, mask):
        tri = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
        tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 2] != tri[:, 0])]
        pts = [Vector(p) for p in P]
        mine = mask[tri].sum(1) >= 2
        whole = BVHTree.FromPolygons(pts, tri.tolist())
        part = whole if mine.all() else BVHTree.FromPolygons(pts, tri[mine].tolist())
        N = np.zeros_like(P)
        fn = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
        for k in range(3): np.add.at(N, tri[:, k], fn)
        N /= np.maximum(np.linalg.norm(N, axis=1)[:, None], 1e-12)
        Q = P[np.unique(tri[mine])]
        self.lo, self.hi = Q.min(0) - self.BAND, Q.max(0) + self.BAND
        self.n = np.ceil((self.hi - self.lo) / self.RES).astype(int) + 1
        g = np.full(self.n, self.BAND, np.float32)
        ax = [self.lo[a] + np.arange(self.n[a]) * self.RES for a in range(3)]
        for i, x in enumerate(ax[0]):
            for j, y in enumerate(ax[1]):
                for k, z in enumerate(ax[2]):
                    p = Vector((x, y, z))
                    q, _, _, d = part.find_nearest(p, self.BAND)
                    if q is None: continue
                    q2, _, t, d2 = (q, None, None, d) if part is whole else whole.find_nearest(p, self.BAND)
                    if t is None: q2, _, t, d2 = whole.find_nearest(p, self.BAND)
                    if not mine[t]: g[i, j, k] = d; continue
                    T = tri[t]; o = np.array(p - q2)
                    b = 1 / (np.linalg.norm(P[T] - np.array(q2), axis=1) + 1e-5)     # a normal that turns smoothly across the skin
                    g[i, j, k] = -d if o @ (b @ N[T]) < 0 else d
        self.g = g

    def __call__(self, x, y, z):
        c = []
        for a, v in enumerate((x, y, z)):
            t = np.clip((np.asarray(v, float) - self.lo[a]) / self.RES, 0, self.n[a] - 1.001)
            i = t.astype(int); c.append((i, t - i))
        (i, u), (j, v), (k, w) = c
        g, out = self.g, 0
        for a in (0, 1):
            for b in (0, 1):
                for e in (0, 1):
                    out = out + g[i + a, j + b, k + e] * (u if a else 1 - u) * (v if b else 1 - v) * (w if e else 1 - w)
        return out

    def onto(self, S, k=0.02, grow=0.0):
        """Add it to an Sdf."""
        S.add(lambda x, y, z: self(x, y, z) - grow, self.lo + self.BAND, self.hi - self.BAND, k=k)
        return S
