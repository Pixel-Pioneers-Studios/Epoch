"""Builds the animals people keep (ox, goat, dog) and the yoke for a pair of oxen, in Blender.

    blender -b --factory-startup -P art/build_beasts.py -- public/models [preview_dir] [ox,goat,dog,harness]

Same toolkit and conventions as art/build_models.py (Z up, facing -Y; bone suffix L = -X). All three share one set of
bone names, so one gait in the game drives them (src/models.ts makeBeast).

ox      longhorned and humpless, as the first cattle of the river lands were. Meshes: ox, horns, eyes.
goat    close to the wild bezoar it was tamed from: scimitar horns, beard, dark stripe. The kid hides `horns` and `beard`.
dog     a village dog: lean, prick-eared, tail curled over its back, so nobody takes it for a wolf.
harness static props for the cart that moves, all in three.js space with the cart's origin: `yoke` (the beam, the pins
        either side of each neck and the pole back; the oxen stand at x = +-0.5, z = 3), `wagon` (the bed without wheels),
        `wagonwheel` (about its own middle, axle along x) and `wagonload` (the sacks).
"""
import math, os, sys
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_models as B  # noqa: E402
from build_models import Sculpt, armature, bake_ao, decimate, displace, export, join, material, paint, preview, push, reset, set_mat, skin, smooth, sphere, srgb  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
B.PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] else None
ONLY = argv[2].split(",") if len(argv) > 2 else None
V = Vector
BLACK = V((0.02, 0.018, 0.016))


def C(h):
    return V(srgb(h))


def ramp(a, b, x):
    return max(0.0, min(1.0, (x - a) / (b - a)))


def bones(H, L, fx, bx, knee, hock, neck0, head0, nose, tail0, tail1, back=0.1):
    b = [("body", (0, L + 0.1 * H, H * 1.12), (0, -L, H * 1.12), None),
         ("neck", neck0, head0, "body"), ("head", head0, nose, "neck"), ("tail", tail0, tail1, "body")]
    for sfx, s in (("L", -1), ("R", 1)):
        b += [(f"frontUpper.{sfx}", (s * fx, -L, H), (s * fx, -L + 0.02 * H, knee), "body"),
              (f"frontLower.{sfx}", (s * fx, -L + 0.02 * H, knee), (s * fx, -L, 0.02), f"frontUpper.{sfx}"),
              (f"backUpper.{sfx}", (s * bx, L, H), (s * bx, L + back * H * 1.3, hock), "body"),
              (f"backLower.{sfx}", (s * bx, L + back * H * 1.3, hock), (s * bx, L + back * H * 0.6, 0.02), f"backUpper.{sfx}")]
    return b


def legs(S, J, H, up, low, foot, thigh):
    """up/low: leg radii, foot: hoof or paw semi-axes, thigh: semi-axes of the haunch."""
    for sfx, s in (("L", -1), ("R", 1)):
        hip, knee = J[f"frontUpper.{sfx}"]
        paw = J[f"frontLower.{sfx}"][1]
        S.ell(hip + V((-s * up * 0.1, 0, H * 0.14)), (up * 1.0, up * 1.6, H * 0.27), axis=(0, 0.3, 1))   # shoulder blade
        S.seg(hip, knee + V((0, 0, low)), up, up * 1.15)
        S.ell(knee, (low * 1.2, low * 1.25, low * 1.35))
        S.seg(knee, paw + V((0, 0, foot[2])), low, low * 1.08, extend=low * 0.4)
        S.ell(paw + V((0, 0, foot[2] * 2)), (low * 1.15, low * 1.25, low))                                # fetlock
        S.ell(paw + V((0, -foot[1] * 0.3, foot[2] * 0.7)), foot)
        hip, hock = J[f"backUpper.{sfx}"]
        paw = J[f"backLower.{sfx}"][1]
        stifle = hip.lerp(hock, 0.5) + V((0, -H * 0.13, 0))
        S.ell(hip + V((-s * thigh[0] * 0.2, H * 0.02, -H * 0.02)), thigh, axis=(0, -0.25, 1))
        S.seg(hip, stifle, up * 1.05, up * 1.35)
        S.seg(stifle, hock, low * 1.35, low * 1.7, extend=low * 0.3)
        S.ell(hock, (low * 1.1, low * 1.4, low * 1.4))
        S.seg(hock, paw + V((0, 0, foot[2])), low, low * 1.12, extend=low * 0.4)
        S.ell(paw + V((0, 0, foot[2] * 2)), (low * 1.15, low * 1.25, low))
        S.ell(paw + V((0, -foot[1] * 0.3, foot[2] * 0.7)), foot)


def eyes_at(pts, r, iris):
    obs = []
    for i, p in enumerate(pts):
        o = sphere(f"eye{i}", p, r, 10, 6)
        paint(o, lambda co, n: tuple(iris))
        set_mat(o, material("deyes", (1, 1, 1)))
        obs.append(o)
    return join(obs, "eyes")


def finish(name, arm, bn, body, rigid, ao, shots, power=6, bias=None):
    """rigid: {mesh: bone}."""
    bake_ao([body, *rigid], rays=16, dist=ao, strength=0.55)
    skin(body, arm, bn, power=power, bias=bias)
    for ob, b in rigid.items():
        skin(ob, arm, bn, rigid=b)
    for n, c, d, a in shots:
        preview(n, center=c, dist=d, angles=a)
    export(os.path.join(OUT, f"{name}.glb"))


# ------------------------------------------------------------------ ox

def build_ox():
    reset()
    H, L = 0.92, 0.58
    bn = bones(H, L, 0.2, 0.19, 0.46, 0.5, (0, -0.74, 1.2), (0, -1.1, 1.29), (0, -1.5, 0.97), (0, 0.84, 1.27), (0, 0.91, 0.5), back=0.12)
    J = {n: (V(h), V(t)) for n, h, t, _ in bn}
    arm = armature(bn)
    S = Sculpt()
    S.ell((0, 0.02, 1.03), (0.35, 0.62, 0.34))                      # barrel
    S.ell((0, -0.34, 1.0), (0.3, 0.36, 0.38))                       # ribs and brisket
    S.ell((0, -0.56, 1.1), (0.23, 0.25, 0.31))                      # shoulders
    S.ell((0, -0.46, 1.36), (0.1, 0.32, 0.1))                       # withers
    S.ell((0, 0.26, 1.29), (0.14, 0.5, 0.08))                       # the back, dipping between withers and hips
    S.ell((0, 0.58, 1.1), (0.25, 0.27, 0.27))                       # rump
    S.ell((0, 0.02, 0.83), (0.27, 0.36, 0.18))                      # belly, deepest behind the forelegs
    for s in (-1, 1):
        S.ell((s * 0.2, 0.44, 1.31), (0.08, 0.1, 0.06))             # hooks of the hips
        S.ell((s * 0.09, 0.77, 1.25), (0.055, 0.07, 0.055))         # pin bones
        S.ell((s * 0.33, 0.33, 1.1), (0.07, 0.1, 0.17), neg=True)   # hollow of the flank
    h0 = J["head"][0]
    S.seg((0, -0.54, 1.16), h0 + V((0, 0.06, -0.02)), 0.17, 0.25)   # neck, deep and thick
    S.ell((0, -0.78, 1.35), (0.09, 0.26, 0.08))                      # crest
    S.ell((0, -0.8, 0.88), (0.045, 0.23, 0.2))                      # dewlap
    S.ell((0, -0.95, 1.02), (0.035, 0.15, 0.13))
    S.ell(h0 + V((0, 0, 0.0)), (0.135, 0.15, 0.15))                 # poll and forehead
    S.ell(h0 + V((0, -0.12, -0.06)), (0.125, 0.14, 0.13))
    S.seg(h0 + V((0, -0.12, -0.08)), h0 + V((0, -0.38, -0.28)), 0.09, 0.105)   # the long face
    S.ell(h0 + V((0, -0.38, -0.29)), (0.092, 0.1, 0.075), axis=(0, 0.75, 1))   # muzzle: broad, square-ended
    for s in (-1, 1):
        S.ell(h0 + V((s * 0.08, -0.06, -0.14)), (0.05, 0.12, 0.1), axis=(0, -0.5, 1))   # jowl
        S.ell(h0 + V((s * 0.052, -0.465, -0.275)), (0.018, 0.025, 0.02), neg=True)         # nostrils
        e = h0 + V((s * 0.13, 0.05, 0.02))                          # ears out sideways, leaf-shaped
        S.chain([e, e + V((s * 0.09, 0.02, -0.01)), e + V((s * 0.17, 0.02, -0.04)), e + V((s * 0.23, 0.01, -0.07))], [0.035, 0.055, 0.045, 0.015], step=0.014)
    eye_c = [h0 + V((s * 0.118, -0.13, -0.03)) for s in (-1, 1)]
    for e in eye_c:
        S.ell(e + V((0, 0, 0.035)), (0.035, 0.05, 0.025))           # brow
    t0, t1 = J["tail"]
    S.curve([t0 + V((0, -0.06, 0.02)), t0 + V((0, 0.05, -0.05)), t0.lerp(t1, 0.5), t1 + V((0, 0, 0.08))], [0.05, 0.045, 0.03, 0.025], step=0.02)
    S.ell(t1, (0.045, 0.045, 0.13))                                 # switch
    legs(S, J, H, 0.105, 0.058, (0.078, 0.1, 0.055), (0.12, 0.25, 0.34))
    body = S.build("mb_ox", res=0.02)
    decimate(body, 7500)
    smooth(body, 1, 0.3)
    displace(body, 0.006, 9, stretch=(1, 0.6, 1), seed=4)

    red, dark, pale = C(0x9a6440), C(0x4a2c1c), C(0xd8c3a2)

    def p(co, n):
        c = red * (0.9 + 0.16 * noise.noise(co * 5) + 0.06 * noise.noise(V((co.x * 40, co.y * 14, co.z * 40))))
        c = c.lerp(dark, 0.55 * ramp(-0.3, -0.85, co.y) * ramp(1.5, 0.8, co.z + 0.1))   # darker neck and shoulders
        c = c.lerp(dark, 0.6 * ramp(0.55, 0.2, co.z))                                    # and points
        c = c.lerp(pale, 0.55 * ramp(-0.1, -0.8, n.z) * ramp(0.5, 0.7, co.z))             # pale underneath
        c = c.lerp(pale, 0.4 * ramp(1.3, 1.42, co.z) * ramp(-0.5, 0.0, co.y))              # a light line along the back
        m = (co - (h0 + V((0, -0.49, -0.3)))).length
        c = c.lerp(pale, 0.85 * ramp(0.23, 0.15, m))                                      # the pale ring round the muzzle
        c = c.lerp(BLACK * 1.6, ramp(0.1, 0.075, m))
        for e in eye_c:
            c = c.lerp(BLACK, 0.7 * ramp(0.06, 0.03, (co - e).length))
        if co.z < 0.1:
            c = BLACK * 1.8                                                              # hooves
        if co.y > 0.84 and co.z < 0.62:
            c = dark * 0.5                                                               # switch
        return tuple(c)
    paint(body, p)
    set_mat(body, material("ox", (1, 1, 1)))

    S = Sculpt()
    for s in (-1, 1):
        o = h0 + V((s * 0.08, 0.03, 0.1))
        S.curve([o, o + V((s * 0.15, 0.0, 0.05)), o + V((s * 0.31, -0.06, 0.13)), o + V((s * 0.38, -0.12, 0.3)), o + V((s * 0.35, -0.13, 0.46))],
                [0.046, 0.043, 0.035, 0.022, 0.012], step=0.012)
    horns = S.build("mb_horns", res=0.012)
    decimate(horns, 1300)
    smooth(horns)
    bone_c = C(0xd9cba8)
    paint(horns, lambda co, n: tuple(bone_c.lerp(BLACK * 2, ramp(1.62, 1.8, co.z) * 0.9) * (0.92 + 0.08 * math.sin(co.z * 160))))
    set_mat(horns, material("horn", (1, 1, 1)))
    eyes = eyes_at(eye_c, 0.024, V((0.018, 0.012, 0.01)))
    finish("ox", arm, bn, body, {horns: "head", eyes: "head"}, 0.45,
           [("ox", (0, -0.2, 0.85), 8.5, (-90, -40, 25, 150)), ("ox_face", (0, -1.35, 1.15), 3.4, (-35, 10))], bias={"body": 1.8})


# ------------------------------------------------------------------ goat

def build_goat():
    reset()
    H, L = 0.46, 0.27
    bn = bones(H, L, 0.085, 0.085, 0.24, 0.25, (0, -0.35, 0.61), (0, -0.5, 0.83), (0, -0.68, 0.74), (0, 0.38, 0.66), (0, 0.45, 0.75), back=0.14)
    J = {n: (V(h), V(t)) for n, h, t, _ in bn}
    arm = armature(bn)
    S = Sculpt()
    S.ell((0, 0.03, 0.52), (0.15, 0.32, 0.165))                     # barrel, round with grass
    S.ell((0, -0.2, 0.52), (0.125, 0.18, 0.17))                     # chest
    S.ell((0, 0.05, 0.64), (0.07, 0.36, 0.05))                      # spine
    S.ell((0, -0.24, 0.65), (0.06, 0.12, 0.07))                     # withers
    S.ell((0, 0.29, 0.55), (0.11, 0.13, 0.125))                     # rump
    S.ell((0, 0.02, 0.42), (0.11, 0.26, 0.07))                      # hair along the belly
    h0 = J["head"][0]
    S.seg((0, -0.26, 0.56), h0 + V((0, 0.02, -0.03)), 0.072, 0.1)   # neck
    S.ell((0, -0.36, 0.55), (0.055, 0.075, 0.11))                   # shaggy throat
    S.ell(h0, (0.058, 0.07, 0.06))
    S.ell(h0 + V((0, -0.05, -0.012)), (0.05, 0.06, 0.05))
    S.seg(h0 + V((0, -0.05, -0.03)), h0 + V((0, -0.17, -0.085)), 0.036, 0.042)
    S.ell(h0 + V((0, -0.18, -0.088)), (0.033, 0.03, 0.033))
    for s in (-1, 1):
        e = h0 + V((s * 0.05, 0.03, 0.0))
        S.chain([e, e + V((s * 0.045, 0.01, -0.012)), e + V((s * 0.09, 0.0, -0.04)), e + V((s * 0.105, -0.005, -0.065))], [0.014, 0.024, 0.02, 0.007], step=0.006)
    eye_c = [h0 + V((s * 0.049, -0.055, 0.002)) for s in (-1, 1)]
    t0, t1 = J["tail"]
    S.chain([t0 + V((0, -0.03, -0.01)), t0.lerp(t1, 0.5), t1], [0.03, 0.032, 0.012], step=0.01)
    legs(S, J, H, 0.05, 0.024, (0.03, 0.036, 0.024), (0.06, 0.11, 0.15))
    body = S.build("mb_goat", res=0.0085)
    decimate(body, 6000)
    smooth(body, 1, 0.3)
    push(body, lambda co, n: noise.noise(V((co.x * 30, co.y * 26, co.z * 7))) * (0.012 if 0.36 < co.z < 0.66 and co.y > -0.42 else 0.002))   # long hair, hanging

    tan, dark, pale = C(0xa8835a), C(0x3a2a20), C(0xe0d3bb)

    def p(co, n):
        c = tan * (0.88 + 0.22 * noise.noise(V((co.x * 34, co.y * 30, co.z * 9))))
        c = c.lerp(pale, 0.7 * ramp(-0.1, -0.7, n.z) * ramp(0.3, 0.42, co.z))
        c = c.lerp(dark, 0.85 * ramp(0.04, 0.015, abs(co.x)) * ramp(0.6, 0.68, co.z) * ramp(-0.5, -0.35, co.y))   # stripe down the back
        c = c.lerp(dark, 0.75 * ramp(0.06, 0.02, abs(co.y + L + 0.06)) * ramp(0.4, 0.48, co.z) * ramp(0.72, 0.6, co.z))   # and across the shoulder
        c = c.lerp(dark, 0.75 * ramp(0.36, 0.2, co.z) * ramp(0.3, -0.4, n.y))                                     # fronts of the legs
        if co.y < h0.y - 0.02:
            c = c.lerp(dark, 0.6 * ramp(0.02, -0.12, co.y - h0.y) * ramp(-0.3, 0.6, n.z))
            c = c.lerp(pale, 0.5 * ramp(-0.12, -0.2, co.y - h0.y))
        if (co - (h0 + V((0, -0.21, -0.08)))).length < 0.02 or co.z < 0.045:
            c = BLACK * 1.6
        if co.y > 0.4 and co.z > 0.66:
            c = dark
        return tuple(c)
    paint(body, p)
    set_mat(body, material("goat", (1, 1, 1)))

    S = Sculpt()
    for s in (-1, 1):
        o = h0 + V((s * 0.026, 0.0, 0.045))
        S.curve([o, o + V((s * 0.012, 0.0, 0.1)), o + V((s * 0.035, 0.07, 0.2)), o + V((s * 0.07, 0.18, 0.24)), o + V((s * 0.1, 0.29, 0.2))],
                [0.024, 0.024, 0.02, 0.014, 0.008], step=0.005)
    horns = S.build("mb_horns", res=0.007)
    decimate(horns, 1100)
    smooth(horns)
    hc = C(0x6e5f4c)
    paint(horns, lambda co, n: tuple(hc * (0.85 + 0.25 * math.sin((co - h0).length * 210))))      # ridged
    set_mat(horns, material("horn", (1, 1, 1)))
    S = Sculpt()
    ch = h0 + V((0, -0.14, -0.115))
    S.curve([ch, ch + V((0, 0.0, -0.06)), ch + V((0, 0.012, -0.13))], [0.022, 0.02, 0.004], step=0.007)
    beard = S.build("mb_beard", res=0.007)
    decimate(beard, 300)
    smooth(beard)
    paint(beard, lambda co, n: tuple(dark))
    set_mat(beard, material("goat", (1, 1, 1)))
    eyes = eyes_at(eye_c, 0.0125, C(0x9a7a30) * 0.6)
    finish("goat", arm, bn, body, {horns: "head", beard: "head", eyes: "head"}, 0.22,
           [("goat", (0, -0.1, 0.5), 4.6, (-90, -40, 25, 150)), ("goat_face", (0, -0.56, 0.85), 1.9, (-35, 10))])


# ------------------------------------------------------------------ dog

def build_dog():
    reset()
    H, L = 0.38, 0.23
    bn = bones(H, L, 0.06, 0.06, 0.2, 0.15, (0, -0.28, 0.48), (0, -0.385, 0.6), (0, -0.58, 0.56), (0, 0.28, 0.48), (0, 0.33, 0.68), back=0.2)
    J = {n: (V(h), V(t)) for n, h, t, _ in bn}
    arm = armature(bn)
    S = Sculpt()
    S.ell((0, -0.11, 0.4), (0.098, 0.19, 0.135))                    # deep chest
    S.ell((0, -0.24, 0.42), (0.08, 0.09, 0.115))
    S.ell((0, 0.08, 0.435), (0.075, 0.2, 0.085))                    # tucked-up waist
    S.ell((0, 0.21, 0.44), (0.075, 0.1, 0.09))                      # rump
    S.ell((0, -0.02, 0.485), (0.05, 0.26, 0.035))
    h0 = J["head"][0]
    S.seg((0, -0.23, 0.46), h0 + V((0, 0.02, -0.02)), 0.058, 0.068)
    S.ell(h0 + V((0, -0.01, 0.01)), (0.066, 0.068, 0.057))          # skull
    S.ell(h0 + V((0, -0.06, -0.005)), (0.05, 0.045, 0.04))          # stop
    S.seg(h0 + V((0, -0.06, -0.018)), h0 + V((0, -0.15, -0.034)), 0.033, 0.039)
    S.ell(h0 + V((0, -0.152, -0.034)), (0.031, 0.024, 0.029))
    S.ell(h0 + V((0, -0.178, -0.018)), (0.015, 0.012, 0.012))       # nose
    for s in (-1, 1):
        S.ell(h0 + V((s * 0.036, -0.03, -0.028)), (0.024, 0.04, 0.026))
        e = h0 + V((s * 0.037, 0.02, 0.045))                        # prick ears
        S.chain([e, e + V((s * 0.012, 0.002, 0.035)), e + V((s * 0.02, 0.0, 0.075))], [0.023, 0.017, 0.004], step=0.005)
    eye_c = [h0 + V((s * 0.036, -0.074, 0.018)) for s in (-1, 1)]
    t0 = J["tail"][0]
    S.curve([t0 + V((0, -0.03, -0.01)), t0 + V((0, 0.05, 0.06)), t0 + V((0.01, 0.05, 0.16)), t0 + V((0.03, -0.03, 0.2)), t0 + V((0.04, -0.09, 0.15))],
            [0.024, 0.03, 0.036, 0.034, 0.012], step=0.008)         # carried curled over the back
    legs(S, J, H, 0.036, 0.021, (0.026, 0.036, 0.018), (0.045, 0.085, 0.115))
    body = S.build("mb_dog", res=0.0065)
    decimate(body, 6000)
    smooth(body, 1, 0.3)
    displace(body, 0.004, 36, stretch=(1, 0.35, 1), seed=6)

    tan, pale, dark = C(0xc08d55), C(0xf0e6d4), C(0x5a3c24)

    def p(co, n):
        c = tan * (0.92 + 0.14 * noise.noise(V((co.x * 45, co.y * 16, co.z * 45))))
        c = c.lerp(dark, 0.4 * ramp(0.46, 0.53, co.z) * ramp(-0.3, -0.1, co.y) * ramp(0.0, 0.6, n.z))
        c = c.lerp(pale, 0.9 * ramp(0.0, -0.6, n.z) * ramp(0.24, 0.3, co.z))           # belly and throat
        c = c.lerp(pale, 0.9 * ramp(-0.27, -0.32, co.y) * ramp(0.54, 0.46, co.z))        # shirt front
        c = c.lerp(pale, 0.95 * ramp(0.13, 0.07, co.z + 0.02 * noise.noise(co * 30)))  # socks
        if co.y < h0.y - 0.02:
            c = c.lerp(pale, 0.9 * ramp(0.014, 0.006, abs(co.x)) * ramp(0.0, 0.04, h0.y - co.y))   # blaze
            c = c.lerp(pale, 0.85 * ramp(0.02, -0.02, co.z - h0.z + 0.03))
        if co.z > h0.z + 0.07:
            c = c.lerp(dark, 0.5)
        if co.y > 0.1 and co.z > 0.62:
            c = c.lerp(pale, 0.8 * ramp(0.32, 0.24, co.y))                             # white end to the tail
        if (co - (h0 + V((0, -0.186, -0.016)))).length < 0.017:
            c = BLACK
        for e in eye_c:
            c = c.lerp(BLACK, 0.8 * ramp(0.02, 0.011, (co - e).length))
        return tuple(c)
    paint(body, p)
    set_mat(body, material("dog", (1, 1, 1)))
    eyes = eyes_at(eye_c, 0.0095, C(0x3a2010))
    finish("dog", arm, bn, body, {eyes: "head"}, 0.18,
           [("dog", (0, -0.1, 0.38), 3.6, (-90, -40, 25, 150)), ("dog_face", (0, -0.46, 0.6), 1.5, (-35, 10))])


# ------------------------------------------------------------------ harness

def build_harness():
    import build_structures as S
    from build_structures import at, cyl, wood, solid, done
    reset()
    parts = []
    a, b = V((0, 0.62, 0.75)), V((0, 1.56, 3.76))                    # from under the cart's bed up between the pair
    pole = cyl(0.045, 0.038, (b - a).length, 8)
    at(pole, 0, (a.y + b.y) / 2, (a.z + b.z) / 2, rx=math.pi / 2 - math.atan2(b.y - a.y, b.z - a.z))
    wood(pole, along="y")
    parts.append(pole)
    beam = cyl(0.055, 0.055, 1.75, 8)
    at(beam, 0, 1.56, 3.76, rz=math.pi / 2)
    wood(beam, along="x")
    parts.append(beam)
    for x in (-0.5, 0.5):
        for s in (-1, 1):
            pin = cyl(0.018, 0.018, 0.62, 6)
            at(pin, x + s * 0.2, 1.3, 3.76)
            wood(pin, along="y")
            parts.append(pin)
        strap = cyl(0.014, 0.014, 0.42, 6)                          # tied under the throat
        at(strap, x, 1.0, 3.76, rz=math.pi / 2)
        solid(strap, 0x8a6a48)
        parts.append(strap)
    lash = cyl(0.075, 0.075, 0.12, 8)
    at(lash, 0, 1.56, 3.74, rz=math.pi / 2)
    solid(lash, 0x9a7a50)
    parts.append(lash)
    done("yoke", parts, ao=(8, 0.3, 0.4))
    S.cart("wagon", 4, False, wheels=False)
    wh = cyl(0.48, 0.48, 0.1, 18)
    at(wh, 0, 0, 0, rz=math.pi / 2)
    wood(wh, 0x4e3620, 0x6e5034, along="y", seed=3)
    col = wh.data.color_attributes["Col"]
    for v in wh.data.vertices:                                       # three planks: the joints show it turning
        z = S.v3(v.co).z
        if abs((z + 0.08) % 0.32 - 0.16) < 0.03:
            c = col.data[v.index].color
            col.data[v.index].color = (c[0] * 0.55, c[1] * 0.55, c[2] * 0.55, 1)
    hub = cyl(0.09, 0.09, 0.2, 8)
    at(hub, 0, 0, 0, rz=math.pi / 2)
    solid(hub, 0x3a2818)
    batten = [wh, hub]
    for s in (-1, 1):                                                # battens across the planks, both faces
        b = S.box(0.03, 0.09, 0.78, bevel=0.008)
        at(b, s * 0.06, 0.16, 0)
        wood(b, 0x5e4228, 0x7a5a3a, along="z", seed=s)
        batten.append(b)
    done("wagonwheel", batten, ao=(8, 0.2, 0.4))
    sacks = []
    for i, (x, z) in enumerate([(-0.27, -0.55), (0.25, -0.5), (-0.24, 0.02), (0.28, 0.08), (-0.02, 0.5), (0.02, -0.25)]):
        k = S.sph(0.27, 10, 6)
        S.lumps(k, 0.04, 6, 7 + i)
        at(k, x, 0.95 if i < 5 else 1.28, z, s=(1, 0.8, 1.15))
        solid(k, 0xc9b08a, 0.1, 5)
        sacks.append(k)
    done("wagonload", sacks, ao=(8, 0.3, 0.4))
    S.B.PREVIEW = B.PREVIEW
    import bpy
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "harness.glb"), export_format="GLB", export_yup=True, export_animations=False, export_vertex_color="ACTIVE")


JOBS = {"ox": build_ox, "goat": build_goat, "dog": build_dog, "harness": build_harness}
if __name__ == "__main__":
    for k, fn in JOBS.items():
        if not ONLY or k in ONLY:
            print("BUILD", k)
            fn()
