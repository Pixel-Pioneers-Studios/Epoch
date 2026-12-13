"""Builds Epoch's people in Blender and exports rigged GLBs.

    blender -b --factory-startup -P art/build_people.py -- public/models [preview_dir] [traveler,traveler_hide,tribe_m,tribe_f]

The body is sculpted with signed distance fields (sdf.py), so a face has lids, lips and nostrils with real edges, and
hands have fingers. Clothes are the same sculpt grown outward, so they fit. Hair and beards are grown lock by lock from
the scalp. Animals, and the helpers shared with them, are in build_models.py.

The face moves: besides the body's bones there are `jaw`, `lid`, `eye`, `brow` and `corner` (of the mouth), each turning
about a point inside the head, and `fingers` and `tips` that close a hand. `nose` and `jaw` are also scaled a little per
person in the game, so a tribe is not one face eight times. The mouth is sculpted slightly open and then closed
(`close_mouth`), so the lips are truly two lips.

Axes as in build_models.py: Z up, faces look along -Y, +X is the character's own left and the bones' `.R`.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, math, random
import numpy as np
from mathutils import Vector, Matrix, Quaternion, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from build_models import (OUT, PREVIEW, ONLY, reset, srgb, apply_mods, smooth, cut, push, displace, mesh_from, rbox, strip_on, material,
                          set_mat, paint, bake_ao, armature, skin, skin_from, export, preview, join,
                          human_joints, human_bones, mirror)
from sdf import Sdf

EYE = Vector((0.0315, -0.0735, 1.781))
EYE_R = 0.0122
MOUTH = Vector((0.0, -0.095, 1.7135))      # middle of the line between the lips
CORNER = Vector((0.0245, -0.083, 1.7135))
TMJ = Vector((0.0, 0.004, 1.752))          # the jaw's hinge
BLUE = (0.10, 0.15, 0.17)                    # the traveler's eyes
GAP = 0.035                                 # radians the jaw is open as sculpted
OPEN_W, OPEN_U, OPEN_L = 0.0148, 0.0050, 0.0038   # the eye's opening: half width, height above and below


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ the figure

def torso(S, f):
    S.ell((0, 0.008, 1.33), (0.140 if f else 0.162, 0.100 if f else 0.112, 0.190), k=0)                           # ribcage
    S.cone((0.0, 0.012, 1.462), (0.135 if f else 0.152, 0.018, 1.484), 0.074, 0.056, k=0.06)                        # shoulder girdle
    S.ell((0, 0.002, 1.11), (0.118 if f else 0.134, 0.086 if f else 0.095, 0.14), k=0.07)                          # waist
    S.ell((0, 0.01, 0.965), (0.168 if f else 0.155, 0.112, 0.10), k=0.07)                                          # pelvis
    S.ell((0.072, 0.056, 0.905), (0.084 if f else 0.076, 0.074, 0.088), k=0.04)                                     # seat
    S.ell((0.118 if f else 0.134, 0.04, 1.33), (0.034, 0.058, 0.13), k=0.05)                                      # lats
    S.cone((0.016, 0.050, 1.625), (0.140, 0.030, 1.520), 0.016, 0.028, k=0.045)                                       # trapezius
    if f:
        S.ell((0.066, -0.088, 1.352), (0.054, 0.05, 0.055), k=0.022)
    else:
        S.ell((0.074, -0.082, 1.402), (0.080, 0.030, 0.056), k=0.032, axis=(0.12, -0.12, 1))                       # pecs
        for z, w in ((1.235, 0.03), (1.175, 0.029), (1.112, 0.028)):
            S.ell((0.031, -0.092, z), (w, 0.016, 0.027), k=0.013)                                                   # stomach
        S.cone((0.0, -0.126, 1.30), (0.0, -0.122, 1.44), 0.005, k=0.03, neg=True)                                   # breastbone
    S.cone((0.0, 0.136, 1.0), (0.0, 0.138, 1.48), 0.012, k=0.05, neg=True)                                        # the hollow of the spine
    S.ell((0, -0.103, 1.065), (0.005, 0.01, 0.007), k=0.012, neg=True)                                            # navel
    S.cone((0.016, -0.062, 1.503), (0.145 if f else 0.16, -0.014, 1.532), 0.0075, 0.009, k=0.022)                  # collarbones
    S.ell((0, -0.074, 1.508), (0.012, 0.016, 0.012), k=0.02, neg=True)                                            # the notch between them


def neck(S, f):
    r = 0.045 if f else 0.053
    S.cone((0, 0.030, 1.49), (0, 0.020, 1.70), r + 0.006, r, k=0.035)
    S.cone((0.06, 0.028, 1.735), (0.016, -0.048, 1.512), 0.0105, 0.0095, k=0.028)                                  # the cord from ear to breastbone
    if not f:
        S.ell((0, -0.037, 1.615), (0.009, 0.010, 0.014), k=0.02)                                                   # Adam's apple


def head(S, f, tribe, mouth=True):
    """Every number here is a landmark on a 23 cm head: eyes at mid-height, an eye's width between the eyes."""
    wide = 1.0 if not f else 0.95
    S.ell((0, 0.018, 1.806), (0.077 * wide, 0.096, 0.089), k=0.03)                                                # braincase
    S.ell((0, -0.026, 1.825), (0.063, 0.063, 0.056 if not tribe else 0.05), k=0.03)                              # forehead
    S.ell((0, -0.022, 1.748), (0.059 * wide, 0.062, 0.076), k=0.03)                                               # face
    S.cone((0.056 * wide, 0.002, 1.722), (0.013, -0.074, 1.679), 0.0165, 0.0155, k=0.028)                          # jawbone
    S.ell((0, -0.079 if not tribe else -0.075, 1.677), (0.020 if not f else 0.015, 0.016, 0.0135), k=0.016)     # chin
    S.cone((0.069 * wide, -0.016, 1.762), (0.044, -0.070, 1.752), 0.010, 0.0125, k=0.024)                          # cheekbone
    S.ell((0.037, -0.071, 1.737), (0.018, 0.013, 0.018), k=0.022)                                                  # the front of the cheek
    S.ell((0.07, -0.03, 1.80), (0.012, 0.028, 0.026), k=0.03, neg=True)                                           # temple
    b = 0.0118 if tribe and not f else 0.0088 if not f else 0.007
    S.rope([(0.007, -0.0885, 1.797), (0.028, -0.0885, 1.8035), (0.053, -0.066, 1.800)], [b, b, b * 0.8], k=0.016)    # brow
    S.ell((0.0315, -0.100, 1.782), (0.0195, 0.016, 0.0125), k=0.013, neg=True)                                    # sockets
    # nose
    n = (1.0 if f else 1.16) if tribe else 1.0
    S.rope([(0, -0.085, 1.796), (0, -0.0975, 1.772), (0, -0.109, 1.749)], [0.0068 * n, 0.0072 * n, 0.0088 * n], k=0.011)
    S.ell((0, -0.1105, 1.7455), (0.0108 * n, 0.0105, 0.0092), k=0.007)
    S.ell((0.0122 * n, -0.098, 1.7415), (0.0070 * n, 0.0112, 0.0075), k=0.006)
    S.ell((0.0062 * n, -0.1065, 1.7345), (0.0034, 0.0052, 0.0042), k=0.003, neg=True)
    S.cone((0.0215 * n, -0.0915, 1.7445), (0.033, -0.0800, 1.720), 0.0012, 0.0010, k=0.010, neg=True)              # the fold from nose to mouth
    # mouth
    S.ell((0, -0.068, 1.7135), (0.034, 0.0265, 0.026), k=0.016)
    S.cone((0.0042, -0.0945, 1.733), (0.0042, -0.0965, 1.7235), 0.0022, 0.0026, k=0.006)                          # philtrum
    full = 1.0 if f else 0.86
    S.rope([(0, -0.0945, 1.7196), (0.0065, -0.0948, 1.7202), (0.0235, -0.0835, 1.7150)], [0.0050 * full, 0.0053 * full, 0.0022], k=0.0045)
    S.rope([(0, -0.0935, 1.7070), (0.011, -0.0925, 1.7074), (0.0225, -0.0835, 1.7118)], [0.0062 * full, 0.0058 * full, 0.0024], k=0.0045)
    S.ell((0, -0.0975, 1.6955), (0.0135, 0.006, 0.0042), k=0.011, neg=True)                                       # under the lip
    if mouth:
        S.ell((0, -0.080, 1.7135), (0.0245, 0.030, 0.0021), k=0.0012, neg=True)
        S.ell((0, -0.066, 1.7135), (0.0215, 0.0215, 0.011), k=0.004, neg=True)                                    # room for teeth
    # lids: a ball around the eye with an almond cut out of it
    S.ell(tuple(EYE), (EYE_R + 0.0023,) * 3, k=0.006)
    if mouth:
        ru, rl = (OPEN_W ** 2 + OPEN_U ** 2) / (2 * OPEN_U), (OPEN_W ** 2 + OPEN_L ** 2) / (2 * OPEN_L)
        def almond(x, y, z):
            dx, dz = x - EYE.x, z - EYE.z - (x - EYE.x) * 0.07
            d = np.maximum(np.hypot(dx, dz - OPEN_U + ru) - ru, np.hypot(dx, dz + OPEN_L - rl) - rl)
            return np.maximum(d, y - (EYE.y - 0.001))
        S.add(almond, (EYE.x - 0.016, EYE.y - 0.03, EYE.z - 0.008), (EYE.x + 0.016, EYE.y, EYE.z + 0.008), k=0.0012, neg=True, one=False)
    # ears
    S.ell((0.079 * wide, 0.014, 1.768), (0.0065, 0.0185, 0.0305), k=0.006, axis=(0.18, 0.22, 1))
    S.ell((0.0865 * wide, 0.011, 1.767), (0.0052, 0.0098, 0.0165), k=0.005, axis=(0.18, 0.22, 1), neg=True)
    S.cone((0.079 * wide, -0.003, 1.762), (0.077 * wide, -0.001, 1.750), 0.0042, 0.0046, k=0.005)                 # the flap and lobe


def legs(S, f):
    J = human_joints(f)
    hip, kn, an = (Vector(J[q]) for q in ("hip", "kn", "an"))
    g = 1.03 if f else 1.0
    S.rope([hip + Vector((-0.004, 0.004, 0.02)), hip.lerp(kn, 0.4), kn], [0.089 * g, 0.074 * g, 0.051], k=0.035)
    S.ell(hip.lerp(kn, 0.42) + Vector((0.018, -0.026, 0)), (0.048, 0.046, 0.15), k=0.03, axis=kn - hip)              # front of the thigh
    S.ell(hip.lerp(kn, 0.80) + Vector((-0.026, -0.022, 0)), (0.026, 0.024, 0.048), k=0.025)                         # inner bulge over the knee
    S.ell(hip.lerp(kn, 0.48) + Vector((-0.004, 0.034, 0)), (0.046, 0.038, 0.15), k=0.03, axis=kn - hip)              # back of the thigh
    S.ell(kn + Vector((0, -0.036, 0.006)), (0.027, 0.019, 0.03), k=0.016)                                          # kneecap
    S.rope([kn, kn.lerp(an, 0.35), an + Vector((0, 0, 0.02))], [0.048, 0.042, 0.029], k=0.02)
    S.ell(kn.lerp(an, 0.30) + Vector((0.014, 0.030, 0)), (0.033, 0.034, 0.10), k=0.022, axis=an - kn)              # calf, outer and inner
    S.ell(kn.lerp(an, 0.34) + Vector((-0.018, 0.028, 0)), (0.031, 0.034, 0.105), k=0.022, axis=an - kn)
    S.ell(an + Vector((0.026, 0.004, 0.012)), (0.011, 0.013, 0.014), k=0.012)
    S.ell(an + Vector((-0.026, 0.0, 0.016)), (0.011, 0.013, 0.014), k=0.012)
    ax, ay, _ = an
    S.cone((ax, ay + 0.028, 0.034), (ax + 0.004, ay - 0.135, 0.022), 0.034, 0.022, k=0.02)                         # foot
    S.ell((ax, ay - 0.06, 0.045), (0.044, 0.095, 0.034), k=0.02)


def arms(S, f, hands=True):
    J = human_joints(f)
    sh, el, wr, ha = (Vector(J[q]) for q in ("sh", "el", "wr", "hand"))
    g = 0.84 if f else 1.0
    t = dict(tag=1)
    S.ell(sh + Vector((0.004, 0, -0.022)), (0.058 * g, 0.062 * g, 0.078), k=0.026, axis=(0.10, 0, 1), **t)         # deltoid
    S.rope([sh, sh.lerp(el, 0.5), el], [0.046 * g, 0.041 * g, 0.034 * g], k=0.03, **t)
    S.ell(sh.lerp(el, 0.56) + Vector((-0.004, -0.021, 0)), (0.030 * g, 0.027 * g, 0.082), k=0.018, axis=el - sh, **t)   # biceps
    S.ell(sh.lerp(el, 0.45) + Vector((0.006, 0.022, 0)), (0.032 * g, 0.027 * g, 0.095), k=0.02, axis=el - sh, **t)      # triceps
    S.ell(el + Vector((0.002, 0.018, 0)), (0.020, 0.019, 0.024), k=0.018, **t)                                    # elbow
    S.rope([el, el.lerp(wr, 0.28), el.lerp(wr, 0.7), wr], [0.036 * g, 0.041 * g, 0.032 * g, 0.0255 * g], k=0.02, **t)
    S.ell(el.lerp(wr, 0.26) + Vector((0.010, -0.014, 0)), (0.026 * g, 0.028 * g, 0.080), k=0.018, axis=wr - el, **t)
    if not hands:
        return
    d = (ha - wr).normalized()
    s = 0.93 if f else 1.0
    at = lambda down, inward, fwd: wr + d * down * s + Vector((-inward * s, -fwd * s, 0))
    S.cone(wr, at(0.02, 0, 0.002), 0.0250 * g, 0.0235 * g, k=0.014, **t)
    fingers = [(0.030, 0.090, (0.043, 0.026, 0.021), 0.0090), (0.0098, 0.094, (0.047, 0.030, 0.022), 0.0092),
               (-0.0103, 0.090, (0.043, 0.028, 0.021), 0.0087), (-0.0290, 0.081, (0.034, 0.021, 0.018), 0.0077)]
    for fwd, down, _, r in fingers:                                                                                  # the palm, bone by bone
        S.cone(at(0.012, 0.001, fwd * 0.5), at(down, 0.0, fwd), 0.0140 * s, (r + 0.0026) * s, k=0.012, **t)
    S.ell(at(0.046, 0.012, 0.022), (0.013, 0.018, 0.028), k=0.014, axis=(0, 0.45, 1), **t)                            # heel of the thumb
    S.ell(at(0.048, 0.010, -0.020), (0.010, 0.013, 0.030), k=0.014, **t)
    for fwd, down, lens, r in fingers:
        p, a = at(down - 0.004, 0.001, fwd), 0.16
        for i, l in enumerate(lens):
            a += (0.10, 0.30, 0.20)[i]
            q = p + (d * math.cos(a) + Vector((-math.sin(a), -fwd * 0.9, 0))) * l * s
            S.cone(p, q, (r - 0.0004 * i) * s, (r - 0.0004 * (i + 1) - (0.0008 if i == 2 else 0)) * s, k=0.0035, **t)
            p = q
    S.rope([at(0.018, 0.012, 0.024), at(0.056, 0.021, 0.047), at(0.086, 0.026, 0.056), at(0.110, 0.027, 0.058)],
           [0.0140 * s, 0.0112 * s, 0.0098 * s, 0.0080 * s], k=0.006, **t)                                            # thumb


def figure(f, tribe, mouth=True):
    S = Sdf()
    torso(S, f)
    neck(S, f)
    head(S, f, tribe, mouth)
    legs(S, f)
    arms(S, f)
    return S


def points(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3).astype(float)


def slim(ob, tris):
    """Decimate to so many triangles (what surface nets makes are quads)."""
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n > tris:
        m = ob.modifiers.new("dec", "DECIMATE")
        m.ratio = tris / n
        apply_mods(ob)
    return ob


def thin(ob, faces, keep=None):
    """Decimate to `faces`, holding on to more of them where `keep` (0..1 per vertex) is high."""
    n = len(ob.data.polygons) * 2
    if n <= faces:
        return ob
    if keep is None:
        return slim(ob, faces)
    g = ob.vertex_groups.new(name="thin")
    for lv in np.unique(np.round(keep, 2)):
        g.add(np.nonzero(np.round(keep, 2) == lv)[0].tolist(), float(1 - lv), "REPLACE")
    m = ob.modifiers.new("dec", "DECIMATE")
    m.ratio = faces / n
    m.vertex_group = "thin"
    m.vertex_group_factor = 6.0
    apply_mods(ob)
    ob.vertex_groups.clear()
    return ob


def build_body(f, tribe, faces=20000):
    S = figure(f, tribe)
    ha = human_joints(f)["hand"]
    ob = S.build("body", res=0.0055, fine=[(0.0013, (0.0, 0.056), (-0.125, -0.055), (1.665, 1.812)),
                                           (0.0016, (ha[0] - 0.05, ha[0] + 0.03), (-0.075, 0.045), (0.755, 0.93))])
    P = points(ob)
    front = ss(0.0, -0.05, P[:, 1]) * ss(1.64, 1.665, P[:, 2]) * ss(1.85, 1.815, P[:, 2])
    r_eye = np.linalg.norm(np.abs(P * [1, 1, 1]) * [1, 1, 1] - [EYE.x, -EYE.y, EYE.z], axis=1)
    r_mouth = np.linalg.norm((P - np.array(MOUTH)) / [1.5, 1, 1], axis=1)
    fine = np.maximum(ss(0.026, 0.014, r_eye), ss(0.028, 0.014, r_mouth)) * front
    hand = ss(0.95, 0.92, P[:, 2]) * (np.abs(P[:, 0]) > ha[0] - 0.06) * (P[:, 2] > 0.7)
    thin(ob, faces, np.maximum.reduce([0.72 * front, 0.97 * fine, 0.55 * hand, 0.45 * ss(1.5, 1.6, P[:, 2])]))
    ob.name = ob.data.name = "body"
    close_mouth(ob)
    smooth(ob)
    part = ob.data.attributes.new("armpart", "FLOAT", "POINT")
    P = points(ob)
    armF, coreF = Sdf(), Sdf()
    arms(armF, f)
    torso(coreF, f); legs(coreF, f)
    part.data.foreach_set("value", (armF.near(P) < coreF.near(P)).astype(np.float32))
    print("BODY", len(ob.data.vertices), "verts", len(ob.data.polygons), "faces; face", int((front > 0.5).sum()), "before thinning")
    return ob


# ------------------------------------------------------------------ what moves the face

def jaw_weight(P):
    """How much each point goes with the jaw: all of the lower lip and chin, none of the upper lip, shared in the cheeks."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    line = MOUTH.z + (y - MOUTH.y) * (TMJ.z - 0.006 - MOUTH.z) / (TMJ.y - MOUTH.y)
    line = np.where(y < MOUTH.y + 0.02, MOUTH.z, line)
    band = 0.0002 + 0.030 * ss(0.0225, 0.05, x) + 0.02 * ss(-0.072, -0.03, y)
    w = np.clip((line - z) / band + 0.5 * (band > 0.004), 0, 1)
    w = np.where(band > 0.004, ss(0, 1, w), w)
    throat = ss(-0.048, 0.0, y - (1.70 - z) * 0.35)                                                                 # the neck stays
    return w * np.where(z < 1.70, 1 - throat, 1 - 0.8 * ss(-0.03, 0.012, y)) * (z > 1.6)


def turn(P, pivot, ang):
    """Rotate about the x axis through `pivot`; positive lifts the front."""
    c, s = math.cos(ang), math.sin(ang)
    y, z = P[:, 1] - pivot.y, P[:, 2] - pivot.z
    return np.stack([P[:, 0], pivot.y + y * c + z * s, pivot.z - y * s + z * c], 1)


def close_mouth(ob):
    """Bring the jaw up by the GAP it was sculpted open. Which lip a point belongs to can only be told while the mouth is
    open, so that is remembered in `jaw`."""
    P = points(ob)
    w = jaw_weight(P)
    ob.data.attributes.new("jaw", "FLOAT", "POINT").data.foreach_set("value", w.astype(np.float32))
    w = w[:, None]
    ob.data.vertices.foreach_set("co", (P * (1 - w) + turn(P, TMJ, GAP) * w).astype(np.float32).ravel())
    ob.data.update()


def jaw_of(ob):
    a = np.empty(len(ob.data.vertices), np.float32)
    ob.data.attributes["jaw"].data.foreach_get("value", a)
    return a.astype(float)


def face_weights(P, jw):
    """{bone: weight} arrays for the face's bones, at points of the closed face. What is left over belongs to the head."""
    out = {}
    left = np.ones(len(P))
    for sfx, s in (("L", -1), ("R", 1)):
        Q = P * [s, 1, 1]
        side = Q[:, 0] > 0
        # corner of the mouth, and the cheek beside it
        d = np.linalg.norm((Q - np.array(CORNER)) / [1, 1.3, 1], axis=1)
        out[f"corner.{sfx}"] = 0.85 * ss(0.024, 0.003, d) * side
        # upper lid: rolls about the middle of the eye; less toward the corners, where there is less to cover
        e = Q - np.array(EYE)
        r = np.linalg.norm(e, axis=1)
        dz = e[:, 2] - e[:, 0] * 0.07
        up = np.degrees(np.arctan2(dz, -e[:, 1]))
        arc = np.clip(1 - (e[:, 0] / OPEN_W) ** 2, 0, 1)
        out[f"lid.{sfx}"] = arc * ss(0.0235, 0.0165, r) * ss(64, 34, up) * (dz > 0.0004) * (e[:, 1] < -0.002) * side
        # brow
        b = np.hypot((Q[:, 0] - 0.031) / 0.034, (Q[:, 2] - 1.805) / np.where(Q[:, 2] > 1.805, 0.030, 0.012))
        out[f"brow.{sfx}"] = 0.95 * ss(1.0, 0.25, b) * (Q[:, 1] < -0.03) * np.where(side, 1, 0) * ss(-0.002, 0.012, Q[:, 0])
    out["nose"] = 0.9 * ss(0.024, 0.008, np.linalg.norm((P - [0, -0.105, 1.7465]) / [1.1, 1.2, 1.0], axis=1)) * (P[:, 2] > 1.7275)
    for k in out:
        left = left - out[k]
    out["jaw"] = jw * np.clip(left, 0, 1)
    return out


def face_bones(f):
    b = [("jaw", tuple(TMJ), (0, -0.07, 1.69), "head"), ("nose", (0, -0.088, 1.768), (0, -0.11, 1.745), "head")]
    J = human_joints(f)
    wr, ha = Vector(J["wr"]), Vector(J["hand"])
    d = (ha - wr).normalized()
    for sfx, s in (("L", -1), ("R", 1)):
        m = lambda p: (p[0] * s, p[1], p[2])
        b += [(f"eye.{sfx}", m(EYE), m(EYE + Vector((0, -0.02, 0))), "head"),
              (f"lid.{sfx}", m(EYE), m(EYE + Vector((0, -0.02, 0.005))), "head"),
              (f"brow.{sfx}", m((0.031, 0.0, 1.80)), m((0.031, -0.05, 1.80)), "head"),
              (f"corner.{sfx}", m((0.0245, 0.0, 1.7135)), m((0.0245, -0.05, 1.7135)), "head"),
              (f"fingers.{sfx}", m(wr + d * 0.088), m(wr + d * 0.13), f"hand.{sfx}"),
              (f"tips.{sfx}", m(wr + d * 0.132 + Vector((-0.011, 0, 0))), m(wr + d * 0.17 + Vector((-0.02, 0, 0))), f"fingers.{sfx}")]
    return b


def hand_weights(P, f):
    J = human_joints(f)
    wr, ha = np.array(J["wr"]), np.array(J["hand"])
    d = (ha - wr) / np.linalg.norm(ha - wr)
    s = 0.93 if f else 1.0
    out = {}
    for sfx, sg in (("L", -1), ("R", 1)):
        Q = P * [sg, 1, 1] - wr
        down = Q @ d / s
        near = (np.abs(Q[:, 0]) < 0.07) & (down > 0.06) & (down < 0.22)
        thumb = (Q[:, 1] < -0.0405 * s) & (down < 0.135) & (Q[:, 0] < -0.010 * s)
        pinky = ss(-0.01, 0.03, Q[:, 1]) * 0.008                                                                    # its knuckle sits higher
        a = ss(0.080, 0.096, down + pinky) * near * ~thumb
        t = ss(0.126, 0.140, down + pinky * 1.5) * near * ~thumb
        out[f"tips.{sfx}"], out[f"fingers.{sfx}"] = t, a * (1 - t)
    return out


def regroup(ob, extra, host):
    """Give the vertices of `ob` the weights in `extra`, taken from what their `host` bones held."""
    tot = sum(extra.values())
    hosts = {g.index for g in ob.vertex_groups if g.name.startswith(host)}
    vs = ob.data.vertices
    for i in np.nonzero(tot > 0.01)[0]:
        for g in vs[i].groups:
            if g.group in hosts:
                g.weight *= max(0.0, 1 - tot[i])
    for name, w in extra.items():
        g = ob.vertex_groups.get(name) or ob.vertex_groups.new(name=name)
        for i in np.nonzero(w > 0.01)[0]:
            g.add([int(i)], float(w[i]), "REPLACE")


def skin_body(ob, arm, bones, f):
    skin(ob, arm, bones)
    P = points(ob)
    # The skull is one thing: no bending inside it, only in the neck.
    up = ss(1.60, 1.672, P[:, 2])
    hd, sp = ob.vertex_groups["head"], ob.vertex_groups["spine"]
    for i in np.nonzero((P[:, 2] > 1.555) & (np.abs(P[:, 0]) < 0.12))[0]:
        for g in list(ob.data.vertices[i].groups):
            ob.vertex_groups[g.group].remove([int(i)])
        if up[i] > 0.01: hd.add([int(i)], float(up[i]), "REPLACE")
        if up[i] < 0.99: sp.add([int(i)], float(1 - up[i]), "REPLACE")
    fw = face_weights(P, jaw_of(ob))
    for k in fw:
        fw[k] = fw[k] * (P[:, 2] > 1.62)
    regroup(ob, fw, "head")
    regroup(ob, hand_weights(P, f), "hand.")


# ------------------------------------------------------------------ skin, eyes, teeth, brows

def face_paint(ob, f, tribe, lashes=0.5, stubble=0.0):
    """Skin is never one colour: blood near the surface in the nose, lips, cheeks, ears and knuckles, shadow round the
    eyes, stubble on a jaw, dirt on people who sleep on the ground."""
    flat = figure(f, tribe, mouth=False)
    P = points(ob)
    w = jaw_of(ob)[:, None]
    back = P * (1 - w) + turn(P, TMJ, -GAP) * w                                                                    # as it was sculpted, mouth open
    deep = -flat.near(back)
    C = np.ones((len(P), 3))
    def mix(a, col):
        a = np.clip(a, 0, 1)[:, None]
        C[:] = C * (1 - a) + np.array(col) * a
    ax = np.abs(P[:, 0])
    blob = lambda c, r: ss(1, 0.2, np.sqrt(((ax - c[0]) / r[0]) ** 2 + ((P[:, 1] - c[1]) / r[1]) ** 2 + ((P[:, 2] - c[2]) / r[2]) ** 2))
    n1 = np.array([noise.noise(Vector(p) * 22) for p in P]); n2 = np.array([noise.noise(Vector(p) * 70 + Vector((3, 1, 7))) for p in P])
    C *= (1 + 0.10 * n1 + 0.05 * n2)[:, None]
    red = (1.10, 0.74, 0.66)
    mix(0.50 * blob((0.043, -0.072, 1.744), (0.028, 0.03, 0.022)), red)
    mix(0.55 * blob((0, -0.112, 1.746), (0.018, 0.02, 0.014)), red)
    mix(0.45 * blob((0.082, 0.012, 1.768), (0.014, 0.03, 0.04)), red)
    mix(0.28 * blob((EYE.x, EYE.y - 0.012, EYE.z - 0.007), (0.021, 0.02, 0.012)), (0.80, 0.62, 0.60))                    # tired shade under the eye
    mix(0.08 * blob((EYE.x, EYE.y - 0.010, EYE.z + 0.010), (0.022, 0.02, 0.010)), (0.80, 0.64, 0.58))
    # lips: their edge is a line, not a blur
    up = 1.7238 - 0.0011 * np.exp(-(ax / 0.0028) ** 2) - 0.0075 * (ax / 0.0245) ** 2
    lo = 1.7015 + 0.0115 * (ax / 0.0245) ** 2
    lip = ss(0.0010, -0.0006, back[:, 2] - up) * ss(-0.0010, 0.0006, back[:, 2] - lo) * ss(0.0255, 0.0235, ax) * (P[:, 1] < -0.070)
    mix(0.85 * lip, (0.90, 0.42, 0.40) if f else (0.80, 0.52, 0.48))
    if stubble or (tribe and not f):
        beard = beard_mask(P) * (1 - lip)
        mix((stubble or 0.85) * beard * (0.8 + 0.5 * n2), (0.40, 0.36, 0.35) if stubble else (0.06, 0.045, 0.04))
    scalp = ss(-0.006, 0.0, hairline(P)) * (P[:, 2] > 1.6)
    mix(0.95 * scalp, (0.045, 0.036, 0.03))                                                                               # what shows between the locks
    # lash lines
    e = np.stack([ax - EYE.x, P[:, 1] - EYE.y, P[:, 2] - EYE.z - (ax - EYE.x) * 0.07], 1)
    edge_u = OPEN_U * np.clip(1 - (e[:, 0] / OPEN_W) ** 2, 0, 1)
    near = (np.abs(e[:, 0]) < OPEN_W + 0.001) & (e[:, 1] < -0.004)
    mix(lashes * 1.5 * near * ss(0.0016, 0.0004, np.abs(e[:, 2] - edge_u)), (0.10, 0.07, 0.06))
    edge_l = -OPEN_L * np.clip(1 - (e[:, 0] / OPEN_W) ** 2, 0, 1)
    mix(lashes * 0.7 * near * ss(0.0012, 0.0003, np.abs(e[:, 2] - edge_l)), (0.35, 0.2, 0.17))
    inside = (P[:, 2] > 1.69) & (P[:, 2] < 1.735) & (ax < 0.026) & (P[:, 1] > -0.1) & (P[:, 1] < -0.03)
    mix(ss(0.0022, 0.0045, deep) * inside, (0.20, 0.045, 0.04))
    socket = (np.linalg.norm(e, axis=1) < 0.0165) & (deep > 0.0016)
    mix(0.8 * socket, (0.55, 0.22, 0.18))
    mix(0.7 * ss(0.001, 0.003, deep) * (np.hypot(ax - 0.007, P[:, 2] - 1.7365) < 0.007), (0.25, 0.1, 0.08))           # nostrils
    ha = human_joints(f)["hand"]
    mix(0.35 * ss(0.9, 0.82, P[:, 2]) * (ax > ha[0] - 0.06) * (P[:, 2] > 0.7), (1.02, 0.80, 0.72))
    if tribe:
        dirt = np.clip(np.array([noise.noise(Vector(p) * 9 + Vector((5, 2, 1))) for p in P]) * 2.2 - 0.15, 0, 1)
        low = 0.35 + 0.65 * ss(1.0, 0.2, P[:, 2]) + 0.3 * ss(1.0, 0.85, P[:, 2]) * (ax > 0.17)
        mix(0.5 * dirt * np.clip(low, 0, 1), (0.55, 0.47, 0.40))
    C = np.clip(C, 0, 1.2)
    a = ob.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.concatenate([C, np.ones((len(P), 1))], 1).astype(np.float32).ravel())
    ob.data.color_attributes.active_color = a


def eyes(iris):
    """Balls with crisp irises: rings of vertices sit right at the edges of pupil and iris."""
    rings = [(0.0, 0), (0.17, 0), (0.185, 1), (0.30, 1), (0.43, 1), (0.465, 2), (0.50, 2), (0.56, 3), (0.8, 3), (1.15, 4), (1.6, 4), (2.2, 4), (math.pi, 4)]
    iris = Vector(iris)
    cols = [Vector((0.004, 0.004, 0.004)), iris, iris * 0.18, Vector((0.62, 0.58, 0.53)), Vector((0.46, 0.36, 0.32))]
    out, N = [], 18
    for s in (-1, 1):
        vs, cs, fs = [], [], []
        for ri, (a, c) in enumerate(rings):
            for k in range(N):
                t = k / N * math.tau
                bulge = 1 + 0.045 * max(0, math.cos(min(1, a / 0.56) * math.pi / 2))                                 # cornea
                vs.append((EYE.x * s + math.sin(a) * math.cos(t) * EYE_R, EYE.y - math.cos(a) * EYE_R * bulge, EYE.z + math.sin(a) * math.sin(t) * EYE_R))
                v = cols[c]
                if c == 1:
                    v = v * (1.0 + 0.35 * math.sin(k * 2.7) * (a > 0.2)) * (1.35 if a < 0.35 else 0.85)
                cs.append(v)
            if ri:
                for k in range(N):
                    b, d = (ri - 1) * N, ri * N
                    fs.append((b + k, b + (k + 1) % N, d + (k + 1) % N, d + k))
        ob = mesh_from(vs, fs, f"eye{s}")
        smooth(ob)
        bm = bmesh.new(); bm.from_mesh(ob.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
        a = ob.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(cs):
            a.data[i].color = (*c, 1)
        ob.data.color_attributes.active_color = a
        set_mat(ob, material("eye", (1, 1, 1)))
        out.append((ob, "eye.R" if s > 0 else "eye.L"))
    return out


def teeth():
    out = []
    for name, bone, z0, z1 in (("teeth_u", "head", 1.7240, 1.7150), ("teeth_l", "jaw", 1.7052, 1.7128)):
        vs, fs, n = [], [], 13
        for i in range(n):
            a = (i / (n - 1) - 0.5) * 2.5
            x, y = 0.0195 * math.sin(a), -0.0835 + 0.0215 * (1 - math.cos(a))
            k = 0.0 if i % 2 else 0.0005
            vs += [(x, y, z0), (x, y + k - 0.0004, z1), (x * 0.82, y + 0.006, z1), (x * 0.82, y + 0.006, z0)]
            if i:
                b, d = (i - 1) * 4, i * 4
                for j in range(4):
                    fs.append((b + j, b + (j + 1) % 4, d + (j + 1) % 4, d + j))
        ob = mesh_from(vs, fs, name)
        bm = bmesh.new(); bm.from_mesh(ob.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
        smooth(ob)
        paint(ob, lambda co, n, z0=z0, z1=z1: (0.50, 0.42, 0.30) if abs(co.z - z1) < 0.002 else (0.38, 0.16, 0.13))
        set_mat(ob, material("eye", (1, 1, 1)))
        out.append((ob, bone))
    return out


def brows(body, f, tribe, seed=2):
    """Short hairs laid over each other along the brow, thick at the nose and thinning to a tail."""
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    rnd = random.Random(seed)
    vs, fs = [], []
    n = 120 if tribe and not f else 70
    for s in (-1, 1):
        for i in range(n):
            t = (i + rnd.random()) / n
            x = 0.0105 + 0.043 * t
            z = 1.8005 + 0.0062 * math.sin(min(1, t * 1.25) * math.pi * 0.62) - 0.007 * max(0, t - 0.6) + rnd.uniform(-1, 1) * (0.0042 if tribe and not f else 0.0030 if not f else 0.0022) * (1 - t * 0.75)
            hit = bvh.ray_cast(Vector((s * x, -0.3, z)), Vector((0, 1, 0)))
            if not hit[0]:
                continue
            p, nor = hit[0], hit[1]
            up = (1 - t) * 0.9 - 0.15
            d = Vector((s * (0.35 + t), 0, up)).normalized()
            d = (d - nor * d.dot(nor)).normalized()
            L = (0.0100 if not f else 0.007) * rnd.uniform(0.8, 1.2)
            side = nor.cross(d).normalized() * (0.0012 if not f else 0.0008) * rnd.uniform(0.8, 1.3)
            b = len(vs)
            vs += [p - nor * 0.0006 - side, p - nor * 0.0006 + side, p + nor * 0.0016 + d * L * 0.35, p + nor * 0.0004 + d * L]
            fs += [(b, b + 1, b + 2), (b + 1, b + 3, b + 2), (b + 3, b, b + 2)]
    ob = mesh_from(vs, fs, "brows")
    smooth(ob)
    paint(ob, lambda co, n: (1, 1, 1))
    set_mat(ob, bpy.data.materials["hair"])
    return ob


# ------------------------------------------------------------------ hair

def hairline(P):
    """Positive where hair grows: a plane that runs from the forehead, round the temple and down behind the ear."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    front = (z - 1.852) + (y + 0.075) * 0.9 - 0.10 * (x / 0.07) ** 2 * 0.06
    side = (y + 0.012) - 0.5 * np.maximum(0, z - 1.80) * -1.0                                                        # in front of the ear
    low = z - (1.70 - 0.35 * np.maximum(0, y - 0.03))
    ear = np.hypot(y - 0.012, (z - 1.768) / 1.6) - 0.022
    return np.minimum(np.maximum(front, np.minimum(side, z - 1.765)), np.minimum(low, np.where(x > 0.06, ear, 1)))


def beard_mask(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    top = 1.7245 + (y + 0.085) * 0.42 + 0.006 * ss(0.03, 0.045, x)                                                    # cheek line, rising to the ear
    cheeks = ss(0.004, -0.004, z - top)
    tache = ss(0.030, 0.024, x) * ss(1.7225, 1.7245, z) * ss(1.7375, 1.7345, z) * (y < -0.08)
    lips = ss(1.2, 0.95, np.hypot(x / 0.0255, (z - 1.7135) / np.where(z > 1.7135, 0.0105, 0.0120))) * (y < -0.065)
    under = ss(1.640, 1.655, z) * ss(0.022, 0.004, y)
    return np.maximum(cheeks * under, tache) * (1 - lips)


def locks(S, body, roots, flow, length, r0, r1, rnd, steps=4, lift=0.008, k=0.004):
    """Grow a lock from each root (point, normal). `flow(p, n, i)` is which way it wants to go; it slides over the body."""
    P = np.array([p for p, _ in roots]); N = np.array([n for _, n in roots])
    L = np.array([length(Vector(p)) * rnd.uniform(0.75, 1.2) for p in P])
    wob = np.array([[rnd.uniform(-1, 1) for _ in range(3)] for _ in P])
    pts = [P - N * 0.004]
    cur = P + N * lift * 0.5
    for i in range(steps):
        d = np.array([flow(Vector(p), Vector(n), i) for p, n in zip(cur, N)]) + wob * 0.30
        d /= np.linalg.norm(d, axis=1)[:, None]
        cur = cur + d * (L / steps)[:, None]
        e = 0.002
        for _ in range(2):                                                                                            # keep it outside the body
            f0 = body.near(cur)
            g = np.stack([body.near(cur + np.eye(3)[a] * e) - f0 for a in range(3)], 1) / e
            g /= np.maximum(np.linalg.norm(g, axis=1)[:, None], 1e-6)
            cur = cur + g * np.maximum(0, lift * (1 + 0.5 * (i / steps)) - f0)[:, None]
            N = g
        pts.append(cur.copy())
    for j in range(len(P)):
        w = rnd.uniform(0.75, 1.25)
        for i in range(steps):
            ra, rb = (r0 + (r1 - r0) * (q / steps) ** 1.4 for q in (i, i + 1))
            S.cone(pts[i][j], pts[i + 1][j], ra * w, rb * w, k=k, one=True)
    return S


def roots_on(body, mask, count, rnd, gap):
    """`count` points spread over the faces of `body` where mask > 0.5, no two closer than `gap`."""
    me = body.data
    P = points(body)
    m = mask(P)
    tris = [p for p in me.polygons if all(m[i] > 0.5 for i in p.vertices)]
    areas = np.cumsum([p.area for p in tris])
    out, kd = [], []
    tries = 0
    while len(out) < count and tries < count * 30:
        tries += 1
        p = tris[int(np.searchsorted(areas, rnd.random() * areas[-1]))]
        a, b = rnd.random(), rnd.random()
        if a + b > 1: a, b = 1 - a, 1 - b
        v = [me.vertices[i].co for i in p.vertices[:3]]
        q = v[0] + (v[1] - v[0]) * a + (v[2] - v[0]) * b
        if all((q - r).length > gap for r in kd):
            kd.append(q.copy()); out.append((tuple(q), tuple(p.normal)))
    return out


def hair_tone(ob, seed=0, k=1.0):
    """Locks differ a little from each other, and are darkest at the root."""
    paint(ob, lambda co, n: tuple(Vector((1, 1, 1)) * k * (1.25 + 0.8 * max(0, noise.noise(co * Vector((55, 55, 12)) + Vector((seed, 0, 0)))) + 0.25 * noise.noise(co * 20))))


# ------------------------------------------------------------------ putting one together

def rig_face(objs, arm, bones):
    for ob, bone in objs:
        skin(ob, arm, bones, rigid=bone)


def skin_to_face(ob, arm, bones, body):
    """Beards and brows go with the skin under them."""
    skin_from(ob, arm, body, k=3)


def skin_hair(ob, arm, bones, long=False):
    skin(ob, arm, bones, rigid="head")
    if not long:
        return
    sp, hd = ob.vertex_groups.new(name="spine"), ob.vertex_groups["head"]
    for v in ob.data.vertices:
        w = float(ss(1.66, 1.50, v.co.z)) * 0.9
        if w > 0.01:
            sp.add([v.index], w, "REPLACE"); hd.add([v.index], 1 - w, "REPLACE")


LIGHT = {"body": 2700, "eye1": 60, "eye-1": 60, "teeth_u": 12, "teeth_l": 12, "belt": 90, "wrap": 900, "footwraps": 220, "brows": 90}


def light_parts():
    """Light versions made by hand where a fifth of the full one (build_models.add_lods) is still far too much: a town
    draws fifty people this way, twice over with their shadows."""
    for ob in list(bpy.context.scene.objects):
        want = LIGHT.get(ob.name.split(".")[0])
        if ob.type != "MESH" or want is None or ob.name + "_lo" in bpy.data.objects:
            continue
        arm = next((m.object for m in ob.modifiers if m.type == "ARMATURE"), None)
        if not arm:
            continue
        lo = ob.copy()
        lo.data = ob.data.copy()
        bpy.context.scene.collection.objects.link(lo)
        lo.name = lo.data.name = ob.name + "_lo"
        lo.hide_render = True
        lo.modifiers.clear()
        slim(lo, want)
        lo.modifiers.new("Armature", "ARMATURE").object = arm


def far_hair(ob, faces, arm, bones, body=None):
    """Hair for far away. Hundreds of separate locks cannot be thinned out, so they are fused into one shape first."""
    lo = ob.copy()
    lo.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(lo)
    lo.name = lo.data.name = ob.name + "_lo"
    lo.modifiers.clear()
    lo.vertex_groups.clear()
    m = lo.modifiers.new("fuse", "REMESH")
    m.mode, m.voxel_size = "VOXEL", 0.0065
    apply_mods(lo)
    slim(lo, faces)
    smooth(lo)
    hair_tone(lo, 1, 0.8)
    set_mat(lo, ob.data.materials[0])
    lo.hide_render = True
    if body: skin_from(lo, arm, body, k=3)
    else: skin_hair(lo, arm, bones, long=True)


def hide_paint(co, n):
    v = 0.86 + 0.28 * noise.noise(co * Vector((9, 9, 4)) * 2) + 0.14 * noise.noise(co * 60)
    return (v, v * (0.97 + 0.05 * noise.noise(co * 7)), v * 0.95)


def fringe(ob, plane_z=None, count=90, length=0.035, seed=1, r=0.006):
    """Tufts of fur hanging from the open edges of a hide."""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    ed = [e for e in bm.edges if e.is_boundary]
    rnd = random.Random(seed)
    L = np.cumsum([e.calc_length() for e in ed]) if ed else np.array([0.0])
    vs, fs = [], []
    for _ in range(count if ed else 0):
        e = ed[int(np.searchsorted(L, rnd.random() * L[-1]))]
        t = rnd.random()
        p = e.verts[0].co.lerp(e.verts[1].co, t)
        n = (e.verts[0].normal + e.verts[1].normal).normalized()
        inner = (e.link_faces[0].calc_center_median() - p)
        along = (e.verts[1].co - e.verts[0].co).normalized()
        out = -(inner - along * inner.dot(along)).normalized()
        d = (out * 0.6 + Vector((rnd.uniform(-0.35, 0.35), rnd.uniform(-0.35, 0.35), -0.75))).normalized()
        l, w = length * rnd.uniform(0.6, 1.3), along * r * rnd.uniform(0.7, 1.4)
        b = len(vs)
        base = p - out * 0.010 + n * 0.0025
        vs += [base - w, base + w, p + d * l * 0.45 + n * 0.004 + w * 0.5, p + d * l * 0.45 + n * 0.004 - w * 0.5, p + d * l]
        fs += [(b, b + 1, b + 2, b + 3), (b + 3, b + 2, b + 4)]
    bm.free()
    if not fs:
        return None
    o = mesh_from(vs, fs, "fringe")
    smooth(o)
    return o


def wrist_link(J):
    """The device grown into the traveler's own left forearm (+x)."""
    boot_mat, glow_mat = material("boot", srgb(0x15171c)), material("glow", srgb(0x5ff3ff), emit=3.0)
    wr, el = Vector(J["wr"]), Vector(J["el"])
    c = wr.lerp(el, 0.3)
    d = (wr - el).normalized()
    S = Sdf()
    S.cone(c - d * 0.028, c + d * 0.028, 0.050, 0.047, k=0, one=True)
    device = S.build("device", res=0.005)
    cut(device, c + d * 0.030, d); cut(device, c - d * 0.030, -d)
    smooth(device)
    set_mat(device, boot_mat); paint(device, lambda co, n: (1, 1, 1))
    screen = rbox("screen", c + Vector((0.049, 0, 0)), (0.012, 0.05, 0.04), bevel=0.004)
    set_mat(screen, glow_mat); paint(screen, lambda co, n: (1, 1, 1))
    return [device, screen]


def short_hair(body, flesh):
    """The traveler's: cut short, swept back and to one side."""
    rnd = random.Random(11)
    S = Sdf()
    S.ell((0, 0.020, 1.808), (0.0825, 0.1035, 0.0950), k=0)
    S.ell((0, 0.045, 1.757), (0.076, 0.075, 0.062), k=0.03)
    S.ell((0, -0.025, 1.826), (0.069, 0.0695, 0.060), k=0.02)
    S.cut(lambda x, y, z: -((z - 1.846) + (y + 0.075) * 0.9 + 0 * x) * 0.75, k=0.003)
    S.cut(lambda x, y, z: 1.705 - z + 0 * x + 0 * y, k=0.006)
    rt = roots_on(body, lambda P: (hairline(P) > -0.001).astype(float), 330, rnd, 0.0062)
    def flow(p, n, i):
        top = float(ss(1.80, 1.86, p.z))
        return Vector((0.55, 0.75, 0.30 - 0.35 * i)) * top + Vector((p.x * 1.5, 0.45, -0.8)) * (1 - top) + n * 0.12
    locks(S, flesh, rt, flow, lambda p: 0.024 + 0.040 * float(ss(1.80, 1.87, p.z)), 0.0068, 0.0020, rnd, steps=4, lift=0.0075, k=0.003)
    hair = S.build("hair", res=0.0025)
    displace(hair, 0.0012, 190, stretch=(1, 0.3, 0.5), seed=3)
    slim(hair, 8500)
    smooth(hair)
    hair_tone(hair, 3)
    return hair


def build_tribe(f, you=False):
    """`you`: the traveler, with the same face as in build_traveler, dressed in hides."""
    reset()
    base = human_bones(f)
    bones = base + face_bones(f)
    J = human_joints(f)
    arm = armature(bones)
    tag = "traveler_hide" if you else "tribe_f" if f else "tribe_m"
    flesh = figure(f, not you, mouth=False)

    body = build_body(f, not you)
    face_paint(body, f, not you, lashes=0.75 if f else 0.5, stubble=0.42 if you else 0.0)
    set_mat(body, material("skin", srgb(0xb07a52)))
    hair_mat = material("hair", srgb(0x2a1e16))
    ball = eyes(BLUE if you else (0.085, 0.036, 0.012))
    bite = teeth()
    br = brows(body, f, not you)

    if you:
        hair = short_hair(body, flesh)
    else:
        # --- hair: never cut, pushed back from the face, hanging in locks
        rnd = random.Random(3 if f else 4)
        S = Sdf()
        S.ell((0, 0.020, 1.806), (0.0845, 0.104, 0.0960), k=0)
        S.ell((0, 0.045, 1.752), (0.076, 0.070, 0.066), k=0.03)
        S.ell((0, -0.024, 1.826), (0.070, 0.0705, 0.060), k=0.02)                                                      # over the top of the forehead
        S.cut(lambda x, y, z: -((z - 1.843) + (y + 0.075) * 0.9 + 0 * x) * 0.75, k=0.004)
        def flow(p, n, i):
            away = Vector((p.x * 1.6, 0.10 if p.y < 0 else 0.22, 0)) * (1 if p.z > 1.74 else 0.15)
            fall = Vector((0, 0.10, -0.7 - 0.5 * i))
            part = Vector((0.5 if p.x > 0 else -0.5, 0.55, 0.1)) * max(0.0, 1 - i * 0.6) * (1 if p.z > 1.83 else 0.2)
            return away + fall + part
        rt = roots_on(body, lambda P: (hairline(P) > -0.001).astype(float), 330 if f else 290, rnd, 0.0065)
        def length(p):
            if f:
                return 0.30 if p.y > 0.0 else 0.24
            return 0.15 if p.y > 0.0 else 0.115
        locks(S, flesh, rt, flow, length, 0.0082, 0.0022, rnd, steps=7 if f else 6, lift=0.0075, k=0.003)
        hair = S.build("hair", res=0.0026)
        displace(hair, 0.0022, 130, stretch=(1, 1, 0.22), seed=2)
        slim(hair, 11000 if f else 9500)
        smooth(hair)
        hair_tone(hair, 1)
    set_mat(hair, hair_mat)

    beard = None
    if not f and not you:
        S = Sdf()
        rb = roots_on(body, lambda P: beard_mask(P) * (np.abs(P[:, 0]) < 0.09) * ((P[:, 2] < 1.712) | (np.abs(P[:, 0]) > 0.0045)), 520, rnd, 0.0030)
        rb += roots_on(body, lambda P: ((np.abs(P[:, 0]) < 0.029) & (np.abs(P[:, 0]) > 0.0035) & (P[:, 2] > 1.7235) & (P[:, 2] < 1.7345) & (P[:, 1] < -0.078)).astype(float), 150, rnd, 0.0014)
        bf = lambda p, n, i: Vector(((1.0 if p.x > 0 else -1.0) * (0.5 + 18 * abs(p.x)), 0.35, -0.35 - 0.15 * i)) if p.z > 1.7225 and p.y < -0.08 else Vector((p.x * 1.5, -0.25 + 0.1 * i, -1.0))
        bl = lambda p: 0.013 if p.z > 1.722 and p.y < -0.085 else 0.020 + 0.022 * float(ss(1.73, 1.67, p.z))
        locks(S, flesh, rb, bf, bl, 0.0036, 0.0010, rnd, steps=3, lift=0.0022, k=0.0015)
        beard = S.build("beard", res=0.0014)
        slim(beard, 7000)
        smooth(beard)
        hair_tone(beard, 5, 0.95)
        set_mat(beard, hair_mat)
        beard.name = "beard"

    # --- hide clothing: the body itself, grown outward
    fur_mat = material("fur", srgb(0x6e4a2e))
    if f:
        S = Sdf(0.016)
        torso(S, True)
        S.ell((0, 0.01, 0.82), (0.172, 0.130, 0.20), k=0.05)
        S.ell((0, 0.01, 0.68), (0.196, 0.155, 0.10), k=0.05)
        wrap = S.build("wrap", res=0.0065)
        cut(wrap, (0, 0, 1.395), (0.38, 0, 1), ragged=0.010, freq=20, seed=3)
        cut(wrap, (0, 0, 0.62), (0, 0, -1), ragged=0.025, freq=14, seed=4)
        S = Sdf(0.017)
        torso(S, True)
        arms(S, True, hands=False)
        strap = S.build("strap", res=0.0065, box=((-0.23, -0.14, 1.30), (-0.03, 0.15, 1.60)))
        cut(strap, (-0.085, 0, 1.4), (1, 0, 0.12), ragged=0.006, freq=30)
        cut(strap, (-0.168, 0, 1.4), (-1, 0, -0.1), ragged=0.006, freq=30, seed=2)
        cut(strap, (0, 0, 1.345), (0, 0, -1))
        wrap = join([wrap, strap], "wrap")
    else:
        S = Sdf(0.022)
        torso(S, False)
        S.ell((0.09, 0.0, 0.83), (0.105, 0.108, 0.17), k=0.05)
        wrap = S.build("wrap", res=0.0065, box=((-0.26, -0.22, 0.62), (0.26, 0.24, 1.12)))
        cut(wrap, (0, 0, 1.055), (0, 0, 1), ragged=0.008, freq=25, seed=2)
        cut(wrap, (0, 0, 0.72), (0, 0, -1), ragged=0.03, freq=12, seed=6)
        S = Sdf(0.017)
        torso(S, False)
        arms(S, False, hands=False)
        pelt = S.build("pelt", res=0.0065, box=((-0.27, -0.17, 0.99), (0.21, 0.19, 1.61)))
        c, n = Vector((0, 0, 1.275)), Vector((0.55, 0, 0.32)).normalized()
        cut(pelt, c + n * 0.085, n, ragged=0.012, freq=18, seed=7)
        cut(pelt, c - n * 0.085, -n, ragged=0.012, freq=18, seed=9)
        cut(pelt, (0, 0, 1.03), (0, 0, -1))
        displace(pelt, 0.006, 30, seed=3)
        wrap = join([wrap, pelt], "wrap")
    displace(wrap, 0.006, 13, seed=5)
    displace(wrap, 0.0035, 38, seed=1)
    slim(wrap, 5000)
    smooth(wrap)
    fr = fringe(wrap, count=240, seed=4)
    if fr:
        wrap = join([wrap, fr], "wrap")
    paint(wrap, hide_paint)
    set_mat(wrap, fur_mat)

    # a cord at the waist, and a thong with a tooth on it
    cord_mat = fur_mat
    belt = strip_on(wrap, [((math.sin(a) * 0.6, -math.cos(a) * 0.6, 1.03 + 0.006 * math.sin(a * 3)), (-math.sin(a), math.cos(a), 0)) for a in [i / 44 * math.tau for i in range(44)]], 0.020, 0.005, "belt", closed=True)
    paint(belt, lambda co, n: tuple(Vector((1, 0.92, 0.82)) * (0.50 + 0.22 * math.sin(math.atan2(co.x, co.y) * 70 + co.z * 400))))
    set_mat(belt, cord_mat)

    # foot wraps
    S = Sdf(0.010)
    legs(S, f)
    fw = S.build("footwraps", res=0.0065, box=((-0.2, -0.2, -0.02), (0.2, 0.12, 0.23)))
    cut(fw, (0, 0, 0.19), (0, 0, 1), ragged=0.01, freq=30)
    displace(fw, 0.004, 40, seed=4)
    slim(fw, 1400)
    smooth(fw)
    fr = fringe(fw, count=70, length=0.02, seed=9, r=0.005)
    if fr: fw = join([fw, fr], "footwraps")
    paint(fw, lambda co, n: tuple(Vector((1, 1, 1)) * ((0.62 if co.z > 0.012 else 0.4) * (1 + 0.3 * noise.noise(co * 30)))))
    set_mat(fw, fur_mat)

    # cloak (hidden until the hide-worker teaches cloaks)
    S = Sdf(0.036)
    torso(S, f)
    arms(S, f, hands=False)
    S.ell((0, 0.04, 1.2), (0.2, 0.14, 0.25), k=0.05)
    cloak = S.build("cloak", res=0.010)
    cut(cloak, (0, 0, 1.06), (0, 0, -1), ragged=0.03, freq=10, seed=11)
    for s in (-1, 1):
        cut(cloak, (s * 0.255, 0, 1.2), (s * 1, 0, -0.9), ragged=0.015, freq=20, radius=0.3)
    cut(cloak, (0, -0.06, 1.2), (0, -1, -0.15), ragged=0.0)
    S = Sdf()
    rnd = random.Random(12)
    for i in range(70):                                                                                               # fur collar, tuft by tuft
        a = i / 70 * math.tau * 3
        z = 1.545 + (i % 3) * 0.013
        p = Vector((math.cos(a) * 0.105, math.sin(a) * 0.095 + 0.014, z))
        q = p + Vector((math.cos(a) * 0.045, math.sin(a) * 0.045, rnd.uniform(-0.035, -0.005)))
        S.cone(p, q, 0.026, 0.008, k=0.008, one=True)
    collar = S.build("collar", res=0.006)
    displace(collar, 0.005, 60, seed=12)
    cloak = join([cloak, collar], "cloak")
    displace(cloak, 0.006, 16, seed=10)
    slim(cloak, 3600)
    smooth(cloak)
    paint(cloak, lambda co, n: tuple(Vector((1, 1, 1)) * ((0.65 if co.z > 1.51 else 1.0) * (0.85 + 0.25 * noise.noise(co * 12)))))
    set_mat(cloak, material("cloak", srgb(0x8a6a48)))

    link = wrist_link(J) if you else []
    allp = [body, hair, wrap, belt, fw, cloak, br] + link + ([beard] if beard else []) + [o for o, _ in ball + bite]
    cloak_hidden = [o for o in allp if o is not cloak]
    bake_ao(cloak_hidden, rays=24, dist=0.22, strength=0.55)
    bake_ao([cloak])

    skin_body(body, arm, base, f)
    rig_face(ball + bite, arm, bones)
    skin_to_face(br, arm, bones, body)
    if beard: skin_to_face(beard, arm, bones, body)
    skin_hair(hair, arm, bones, long=f)
    far_hair(hair, 900, arm, bones)
    if beard: far_hair(beard, 400, arm, bones, body)
    if you:                                                                                                           # the link on your wrist, half hidden
        for o in link: skin(o, arm, bones, rigid="forearm.R")
    skin_from(wrap, arm, body, skirt=(0.95, 0.62, 0.6))
    skin_from(belt, arm, body, skirt=(0.95, 0.62, 0.6))
    skin_from(fw, arm, body)
    skin(cloak, arm, base, allow={"spine", "head", "upperarm.L", "upperarm.R", "hips"}, bias={"upperarm.L": 0.6, "upperarm.R": 0.6, "hips": 0.4})

    cloak.hide_render = True
    shots(tag, arm)
    cloak.hide_render = False
    preview(tag + "_cloak", center=(0, 0, 1.2), dist=4.0, angles=(30,))
    light_parts()
    export(os.path.join(OUT, f"{tag}.glb"))


def shots(tag, arm):
    """Previews: the figure, the face, and the face and hands doing something."""
    if not PREVIEW:
        return
    preview(tag, center=(0, 0, 1.0), dist=5.0)
    preview(tag + "_face", center=(0, -0.02, 1.765), dist=1.15, angles=(-28, 4, 80))
    pb = arm.pose.bones
    def rot(name, ang, axis=(1, 0, 0)):
        b = pb[name]
        q = b.bone.matrix_local.to_quaternion()
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = q.inverted() @ Quaternion(Vector(axis), ang) @ q
    rot("jaw", 0.22)
    for s in "LR":
        rot(f"lid.{s}", 0.35); rot(f"brow.{s}", -0.09); rot(f"corner.{s}", -0.06)
    preview(tag + "_talk", center=(0, -0.02, 1.765), dist=1.15, angles=(-20,))
    for s, sg in (("L", -1), ("R", 1)):
        rot(f"lid.{s}", 0.68)
        rot(f"fingers.{s}", 1.1, (0, sg, 0)); rot(f"tips.{s}", 1.2, (0, sg, 0))
    rot("jaw", 0)
    preview(tag + "_shut", center=(0, -0.02, 1.765), dist=1.15, angles=(-20,))
    preview(tag + "_fist", center=(0.25, 0, 0.87), dist=1.3, angles=(-30, 90))
    for b in pb:
        b.rotation_quaternion = (1, 0, 0, 0)
    preview(tag + "_hand", center=(0.25, 0, 0.87), dist=1.3, angles=(-30, 90))


def build_traveler():
    reset()
    f = False
    base = human_bones(f)
    bones = base + face_bones(f)
    J = human_joints(f)
    arm = armature(bones)
    flesh = figure(f, False, mouth=False)

    body = build_body(f, False)
    face_paint(body, f, False, stubble=0.42)
    set_mat(body, material("skin", srgb(0xd9a77c)))
    hair_mat = material("hair", srgb(0x1c1a18))
    ball = eyes(BLUE)
    bite = teeth()
    br = brows(body, f, False)

    hair = short_hair(body, flesh)
    set_mat(hair, hair_mat)

    coat_mat = material("coat", srgb(0x2c3442))
    pants_mat = material("pants", srgb(0x262b36))
    boot_mat = material("boot", srgb(0x15171c))
    glow_mat = material("glow", srgb(0x5ff3ff), emit=3.0)
    pack_mat = material("pack", srgb(0x1d222c))

    # coat
    S = Sdf(0.016)
    torso(S, False)
    S.ell((0, 0.012, 0.82), (0.168, 0.126, 0.24), k=0.05)
    S.ell((0, 0.018, 0.56), (0.196, 0.150, 0.26), k=0.05)
    coat = S.build("coat", res=0.0065)
    cut(coat, (0, 0, 0.57), (0, 0, -1))
    cut(coat, (0, 0.01, 1.575), (0, 0, 1), radius=0.085)
    S = Sdf(0.017)
    arms(S, False, hands=False)
    sleeves = S.build("sleeves", res=0.0065)
    for s_ in (-1, 1):
        wr, el = Vector(mirror(J["wr"], s_)), Vector(mirror(J["el"], s_))
        d = (wr - el).normalized()
        cut(sleeves, wr - d * 0.015, d, radius=0.2)
    # Cloth gathers where a sleeve bends and where a belt holds it.
    def gathers(co, n):
        w = math.exp(-((co.z - 1.18) / 0.06) ** 2) + 0.7 * math.exp(-((co.z - 1.0) / 0.04) ** 2)
        return 0.0020 * w * (0.5 + abs(noise.noise(co * 9)) * 1.6) * math.sin(co.z * 260 + math.sin(math.atan2(co.y, abs(co.x) - 0.22) * 2) * 2.2) + 0.002 * noise.noise(co * 25)
    def folds(co, n):
        w = float(ss(1.03, 0.75, co.z)) + 0.6 * math.exp(-((co.z - 1.07) / 0.05) ** 2)
        return 0.0065 * w * math.sin(math.atan2(co.x, -co.y) * 11 + 2 * noise.noise(co * 4)) + 0.003 * noise.noise(co * Vector((14, 14, 8)))
    push(sleeves, gathers)
    push(coat, folds)
    sleeves.vertex_groups.new(name="sleeve").add(range(len(sleeves.data.vertices)), 1.0, "REPLACE")
    coat = join([coat, sleeves], "coat")
    S = Sdf(0.013)
    S.cone((0, 0.026, 1.49), (0, 0.016, 1.68), 0.092, 0.066, k=0)
    collar = S.build("collar", res=0.006)
    cut(collar, (0, 0, 1.640), (0, 0.45, 1))
    cut(collar, (0, 0, 1.505), (0, 0, -1))
    coat = join([coat, collar], "coat")
    slim(coat, 7500)
    smooth(coat)
    paint(coat, lambda co, n: tuple(Vector((1, 1, 1)) * (0.88 + 0.14 * noise.noise(co * 6) + 0.10 * noise.noise(co * 30) - 0.22 * float(ss(0.72, 0.58, co.z)))))
    set_mat(coat, coat_mat)

    trim = strip_on(coat, [((0.045, -0.5, z / 100), (0, 1, 0)) for z in range(62, 155, 3)], 0.012, 0.004, "trim")
    set_mat(trim, glow_mat)
    paint(trim, lambda co, n: (1, 1, 1))
    belt = strip_on(coat, [((math.sin(a) * 0.6, -math.cos(a) * 0.6, 1.02), (-math.sin(a), math.cos(a), 0)) for a in [i / 48 * math.tau for i in range(48)]], 0.045, 0.007, "belt", closed=True)
    set_mat(belt, boot_mat)
    paint(belt, lambda co, n: (1, 1, 1))
    straps = []
    for s in (-1, 1):
        pts = [((s * 0.1, -0.06, 1.70), (0, 0, -1))] + [((s * 0.11, -0.6, z / 100), (0, 1, 0)) for z in range(146, 102, -3)]
        straps.append(strip_on(coat, pts, 0.036, 0.007, f"strap{s}"))
    straps = join(straps, "straps")
    set_mat(straps, boot_mat)
    paint(straps, lambda co, n: (1, 1, 1))

    S = Sdf(0.013)
    legs(S, False)
    S.ell((0, 0.01, 0.965), (0.155, 0.112, 0.10), k=0.04)
    S.ell((0.072, 0.056, 0.905), (0.076, 0.074, 0.088), k=0.04)
    pants = S.build("pants", res=0.0075)
    cut(pants, (0, 0, 1.05), (0, 0, 1))
    cut(pants, (0, 0, 0.2), (0, 0, -1))
    push(pants, lambda co, n: 0.0022 * (math.exp(-((co.z - 0.5) / 0.08) ** 2) + math.exp(-((co.z - 0.3) / 0.06) ** 2))
         * math.sin(co.z * 170 + 1.5 * math.sin(math.atan2(co.y, abs(co.x) - 0.1) * 2)))
    slim(pants, 3600)
    smooth(pants)
    paint(pants, lambda co, n: tuple(Vector((1, 1, 1)) * (0.9 + 0.2 * noise.noise(co * 12))))
    set_mat(pants, pants_mat)

    S = Sdf(0.014)
    legs(S, False)
    S.cone((J["an"][0], J["an"][1] + 0.03, 0.022), (J["an"][0] + 0.004, J["an"][1] - 0.13, 0.018), 0.036, 0.030, k=0.02)
    boots = S.build("boots", res=0.006, box=((-0.22, -0.22, -0.03), (0.22, 0.14, 0.34)))
    cut(boots, (0, 0, 0.3), (0, 0, 1))
    slim(boots, 2400)
    smooth(boots)
    for v in boots.data.vertices:
        v.co.z = max(v.co.z, 0.0)
    paint(boots, lambda co, n: (0.45, 0.45, 0.45) if co.z < 0.02 else (0.7, 0.7, 0.7) if co.z > 0.28 else (1, 1, 1))
    set_mat(boots, boot_mat)

    # pack + wrist device (on the traveler's own left wrist, +x: tools and weapons go in the right hand)
    pack = rbox("pack", (0, 0.215, 1.28), (0.32, 0.15, 0.42), bevel=0.04, rot=(0.08, 0, 0))
    set_mat(pack, pack_mat); paint(pack, lambda co, n: (1, 1, 1))
    roll = rbox("roll", (0, 0.215, 1.55), (0.36, 0.1, 0.1), bevel=0.045)
    set_mat(roll, coat_mat); paint(roll, lambda co, n: (0.8, 0.8, 0.8))
    packglow = rbox("packglow", (0, 0.293, 1.4), (0.2, 0.01, 0.022), bevel=0.004, rot=(0.08, 0, 0))
    set_mat(packglow, glow_mat); paint(packglow, lambda co, n: (1, 1, 1))
    device, screen = wrist_link(J)

    bake_ao([body, hair, coat, trim, belt, straps, pants, boots, pack, roll, packglow, device, screen, br] + [o for o, _ in ball + bite], rays=24, dist=0.22, strength=0.55)

    skin_body(body, arm, base, f)
    rig_face(ball + bite, arm, bones)
    skin_to_face(br, arm, bones, body)
    skin_hair(hair, arm, bones)
    far_hair(hair, 700, arm, bones)
    skin_from(coat, arm, body, skirt=(0.95, 0.57, 0.65), arms="sleeve")
    for o in (trim, belt, straps):
        skin_from(o, arm, body, skirt=(0.95, 0.57, 0.65))
    skin_from(pants, arm, body)
    skin_from(boots, arm, body)
    for o in (pack, roll, packglow):
        skin(o, arm, bones, rigid="spine")
    for o in (device, screen):
        skin(o, arm, bones, rigid="forearm.R")

    shots("traveler", arm)
    light_parts()
    export(os.path.join(OUT, "traveler.glb"))


JOBS = {"traveler": build_traveler, "tribe_m": lambda: build_tribe(False), "tribe_f": lambda: build_tribe(True),
        "traveler_hide": lambda: build_tribe(False, you=True)}
if __name__ == "__main__":
    for k, fn in JOBS.items():
        if ONLY and k not in ONLY:
            continue
        print("BUILD", k)
        fn()
