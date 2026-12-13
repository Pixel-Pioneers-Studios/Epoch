"""Builds Epoch's character models in Blender and exports rigged GLBs.

    blender -b --factory-startup -P art/build_models.py -- public/models [preview_dir]

Bodies are sculpted from metaballs (so joints blend like clay), converted to meshes, decimated,
and dressed with clothing/hair "shells" (inflated copies of body parts cut by planes). Everything is
skinned to a simple armature with distance-based weights, and ambient occlusion plus paint
(lips, blush, deer markings) is baked into vertex colours. Materials are named so the game can tint
them per character (skin / hair / fur / cloak).

Blender axes: Z up, characters face -Y. glTF export turns that into three.js Y up, facing +Z.
Bone suffix L = -X side, R = +X side. Characters face +Z in the game, so for people that is the mirror of their own
left and right: `hand.L` is the right hand. makeHuman (src/models.ts) swaps them, so its armR is the true right arm.
"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Quaternion, Matrix, noise
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models")
PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] else None  # "" = no previews
ONLY = argv[2].split(",") if len(argv) > 2 else None
os.makedirs(OUT, exist_ok=True)

K = 0.574  # surface radius of an isolated stiffness-2 metaball of radius 1


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb(h):
    """0xRRGGBB -> linear RGB tuple."""
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# ------------------------------------------------------------------ metaball sculpting

class Sculpt:
    """Collects metaball elements; `inflate` grows every element (for clothing shells)."""

    def __init__(self, inflate=0.0):
        self.els = []
        self.inflate = inflate

    def ell(self, c, semi, axis=None, neg=False, stiff=2.0):
        self.els.append(("E", Vector(c), Vector(semi), axis, neg, stiff))
        return self

    def seg(self, a, b, r, r2=None, extend=0.0, neg=False):
        """Ellipsoid spanning a->b with radial radius r (and r2 on the second radial axis)."""
        a, b = Vector(a), Vector(b)
        half = (b - a).length / 2 + extend
        return self.ell((a + b) / 2, (r, r2 or r, half), axis=(b - a), neg=neg)

    def chain(self, pts, radii, step=0.02):
        """Tapered tube through points: overlapping small balls (used for antlers)."""
        for (a, ra), (b, rb) in zip(zip(pts, radii), zip(pts[1:], radii[1:])):
            a, b = Vector(a), Vector(b)
            n = max(2, int((b - a).length / step))
            for i in range(n + 1):
                t = i / n
                r = ra + (rb - ra) * t
                self.els.append(("B", a.lerp(b, t), Vector((r, r, r)), None, False, 2.0))
        return self

    def curve(self, pts, radii, step=0.02, sub=6):
        """Like chain, through a Catmull-Rom curve, so bends are round (tusks, tails)."""
        P = [Vector(p) for p in pts]
        P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
        out, rad = [], []
        for i in range(1, len(P) - 2):
            p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
            for k in range(sub):
                t = k / sub
                out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
                rad.append(radii[i - 1] + (radii[i] - radii[i - 1]) * t)
        out.append(P[-2]); rad.append(radii[-1])
        return self.chain(out, rad, step)

    def build(self, name, res=0.01, thr=0.6):
        mb = bpy.data.metaballs.new(name)
        mb.resolution = res
        mb.render_resolution = res
        mb.threshold = thr
        ob = bpy.data.objects.new(name, mb)
        bpy.context.scene.collection.objects.link(ob)
        for kind, c, semi, axis, neg, stiff in self.els:
            e = mb.elements.new(type="ELLIPSOID")
            e.co = c
            e.radius = 1.0
            e.stiffness = stiff
            e.use_negative = neg
            g = 0.0 if neg else self.inflate
            # Chain balls overlap heavily, so shrink them to keep the tube close to the asked radius.
            f = 0.62 if kind == "B" else 1.0
            e.size_x, e.size_y, e.size_z = ((semi.x * f + g) / K, (semi.y * f + g) / K, (semi.z * f + g) / K)
            if axis is not None:
                e.rotation = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        bpy.data.objects.remove(ob)
        out = bpy.data.objects.new(name.replace("mb_", ""), me)
        bpy.context.scene.collection.objects.link(out)
        return out


def decimate(ob, faces):
    n = len(ob.data.polygons)
    if n <= faces:
        return ob
    m = ob.modifiers.new("dec", "DECIMATE")
    m.ratio = faces / n
    apply_mods(ob)
    return ob


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)


def smooth(ob, iters=0, factor=0.5):
    if iters:
        m = ob.modifiers.new("sm", "SMOOTH")
        m.iterations = iters
        m.factor = factor
        apply_mods(ob)
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    ob.data.update()


def cut(ob, co, no, ragged=0.0, freq=18.0, seed=0.0, radius=None):
    """Remove everything on the +normal side of the plane (only within `radius` of `co` if given).
    `ragged` frays the new edge."""
    co, no = Vector(co), Vector(no).normalized()
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    if radius:
        near = lambda v: (v.co - co).length < radius
        geom = [v for v in bm.verts if near(v)] + [e for e in bm.edges if all(near(v) for v in e.verts)] + \
               [f for f in bm.faces if all(near(v) for v in f.verts)]
    else:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=True, dist=0.0005)
    if ragged:
        for v in bm.verts:
            d = (v.co - co).dot(no)
            if d > -ragged * 2.5:
                w = 1 - min(1, -d / (ragged * 2.5))
                n = noise.noise(v.co * freq + Vector((seed, seed * 2, 0)))
                v.co -= no * (abs(n) * ragged * 2.2 + ragged * 0.3) * w
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def displace(ob, amp, freq, stretch=(1, 1, 1), seed=0.0, mask=None):
    """Push vertices along their normals by noise (hair clumps, fur, lumps)."""
    me = ob.data
    me.update()
    s = Vector(stretch)
    for v in me.vertices:
        if mask and not mask(v.co):
            continue
        p = Vector((v.co.x * freq * s.x, v.co.y * freq * s.y, v.co.z * freq * s.z)) + Vector((seed, 0, seed))
        v.co += v.normal * noise.noise(p) * amp
    me.update()


def mesh_from(verts, faces, name):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def sphere(name, c, r, segs=12, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for v in me.vertices:
        v.co += Vector(c)
    smooth(ob)
    return ob


def rbox(name, c, size, bevel=0.03, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel, segments=3, affect="EDGES", profile=0.5)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    R = Matrix.Rotation(rot[0], 4, "X") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[2], 4, "Z")
    me.transform(Matrix.Translation(Vector(c)) @ R)
    smooth(ob)
    return ob


def strip_on(target, pts_dir, width, thick, name, closed=False):
    """A band lying on `target`'s surface: rays (origin, direction) are cast at it and a
    flat ribbon is laid through the hits (belts, straps, trims). Faces in a "sleeve" vertex group are
    ignored: a belt goes round the coat, not out over the arms hanging beside it."""
    g = target.vertex_groups.get("sleeve")
    if g:
        me = target.data
        sleeve = {v.index for v in me.vertices if any(x.group == g.index and x.weight > 0.5 for x in v.groups)}
        polys = [list(p.vertices) for p in me.polygons if not any(i in sleeve for i in p.vertices)]
        bvh = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], polys)
    else:
        bvh = BVHTree.FromObject(target, bpy.context.evaluated_depsgraph_get())
    hits = []
    for o, d in pts_dir:
        loc, nor, _, _ = bvh.ray_cast(Vector(o), Vector(d).normalized(), 2.0)
        if loc:
            hits.append((loc + nor * thick, nor))
    verts, faces = [], []
    n = len(hits)
    for i, (p, nor) in enumerate(hits):
        a = hits[(i + 1) % n][0] if (closed or i < n - 1) else p
        b = hits[i - 1][0] if (closed or i > 0) else p
        t = (a - b).normalized()
        side = nor.cross(t).normalized() * (width / 2)
        verts += [p + side, p - side, p + side - nor * thick * 2, p - side - nor * thick * 2]
    m = n if closed else n - 1
    for i in range(m):
        j = (i + 1) % n
        a, b = i * 4, j * 4
        faces += [(a, b, b + 1, a + 1), (a + 2, a + 3, b + 3, b + 2), (a, a + 2, b + 2, b), (a + 1, b + 1, b + 3, a + 3)]
    ob = mesh_from(verts, faces, name)
    smooth(ob)
    return ob


# ------------------------------------------------------------------ materials, colours, AO

def material(name, color, emit=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = 0.85
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*color, 1)
        bsdf.inputs["Emission Strength"].default_value = emit
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    mix.inputs[6].default_value = (*color, 1)
    nt.links.new(attr.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    return m


def set_mat(ob, mat):
    ob.data.materials.clear()
    ob.data.materials.append(mat)


def paint(ob, fn):
    """Per-vertex colour (linear RGB) stored in 'Col'; fn(co, normal) -> (r,g,b)."""
    me = ob.data
    me.update()
    a = me.color_attributes.get("Col") or me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    for v in me.vertices:
        c = fn(v.co, v.normal)
        a.data[v.index].color = (*c, 1.0)
    me.color_attributes.active_color = a


def bake_ao(objs, rays=20, dist=0.3, strength=0.5):
    """Ray-traced ambient occlusion over the whole character, multiplied into 'Col'."""
    dg = bpy.context.evaluated_depsgraph_get()
    verts, polys, off = [], [], 0
    for ob in objs:
        me = ob.data
        verts += [v.co.copy() for v in me.vertices]
        polys += [[i + off for i in p.vertices] for p in me.polygons]
        off += len(me.vertices)
    bvh = BVHTree.FromPolygons(verts, polys)
    rnd = random.Random(7)
    dirs = []
    for i in range(rays):  # cosine-weighted hemisphere around +Z
        u, v = (i + rnd.random()) / rays, rnd.random()
        r, th = math.sqrt(u), 2 * math.pi * v
        dirs.append(Vector((r * math.cos(th), r * math.sin(th), math.sqrt(max(0, 1 - u)))))
    for ob in objs:
        me = ob.data
        a = me.color_attributes["Col"]
        for v in me.vertices:
            n = v.normal
            q = Vector((0, 0, 1)).rotation_difference(n)
            o = v.co + n * 0.003
            hit = 0
            for d in dirs:
                if bvh.ray_cast(o, q @ d, dist)[0] is not None:
                    hit += 1
            ao = 1 - strength * (hit / rays)
            c = a.data[v.index].color
            a.data[v.index].color = (c[0] * ao, c[1] * ao, c[2] * ao, 1.0)


# ------------------------------------------------------------------ skinning

def armature(bones):
    """bones: list of (name, head, tail, parent)."""
    arm = bpy.data.armatures.new("Armature")
    ob = bpy.data.objects.new("Armature", arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for name, h, t, parent in bones:
        b = arm.edit_bones.new(name)
        b.head, b.tail = Vector(h), Vector(t)
        b.roll = 0
        if parent:
            b.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


ARM_BONES = ("upperarm.", "forearm.", "hand.")


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


def skin(ob, arm_ob, bones, allow=None, rigid=None, bias=None, power=7):
    """Distance-to-bone weights. `allow` limits bones, `rigid` binds everything to one bone,
    `bias` scales a bone's pull (e.g. coat skirt half-follows the thighs).
    A mesh with an `armpart` attribute (build_body) keeps arm bones on the arms: torso vertices take only the upper
    arm, and only around the shoulder joint; arm vertices never take hip or leg bones."""
    segs = [(n, Vector(h), Vector(t)) for n, h, t, _ in bones if allow is None or n in allow]
    vg = {n: ob.vertex_groups.new(name=n) for n, _, _ in segs} if not rigid else {rigid: ob.vertex_groups.new(name=rigid)}
    part = ob.data.attributes.get("armpart")
    shoulders = [Vector(h) for n, h, _, _ in bones if n.startswith("upperarm.")]
    for v in ob.data.vertices:
        if rigid:
            vg[rigid].add([v.index], 1.0, "REPLACE")
            continue
        ok = None
        if part is not None:
            on_arm = part.data[v.index].value > 0.5
            near_sh = min((v.co - c).length for c in shoulders) < 0.11
            if on_arm:
                ok = lambda n: not n.startswith(("hips", "thigh.", "shin.", "foot."))
            elif near_sh:
                ok = lambda n: not n.startswith(("forearm.", "hand."))
            else:
                ok = lambda n: not n.startswith(ARM_BONES)
        ws = []
        for n, a, b in segs:
            if ok and not ok(n):
                continue
            d = seg_dist(v.co, a, b) + 0.01
            w = (1 / d) ** power * ((bias or {}).get(n, 1.0))
            ws.append((w, n))
        ws.sort(reverse=True)
        ws = ws[:3]
        tot = sum(w for w, _ in ws)
        for w, n in ws:
            if w / tot > 0.02:
                vg[n].add([v.index], w / tot, "REPLACE")
    ob.parent = arm_ob
    m = ob.modifiers.new("Armature", "ARMATURE")
    m.object = arm_ob


def skin_from(ob, arm_ob, src, skirt=None, k=4, arms=False):
    """Copy weights from the nearest `src` (body) vertices so clothing moves exactly with the skin.
    skirt=(z_top, z_hem, amount): below z_top, blend toward the hips bone so hems swing as one piece
    instead of splitting with the legs.
    arms: which clothing vertices may copy arm weights. The arms hang beside the torso at rest, so a coat's
    sides, hem and belt are often nearest to a hand or forearm and would swing with it. False: none (torso,
    leg and head weights only); a vertex-group name: only vertices in that group (sleeves); True: all."""
    from mathutils.kdtree import KDTree
    sv = src.data.vertices
    names = {g.index: g.name for g in src.vertex_groups}
    wts = [{names[g.group]: g.weight for g in v.groups} for v in sv]

    def tree(keep):
        idx = [v.index for v in sv if keep(v.index)]
        kd = KDTree(len(idx))
        for i in idx:
            kd.insert(sv[i].co, i)
        kd.balance()
        return kd

    def armish(i):
        # Mostly arm. Shoulder and armpit skin carries some arm weight and must keep it, or the skin there
        # moves out from under the coat.
        return sum(w for n, w in wts[i].items() if n.startswith(ARM_BONES)) > 0.5

    kd_all = tree(lambda i: True)
    kd_body = kd_all if arms is True else tree(lambda i: not armish(i))
    sleeve = None
    if isinstance(arms, str) and arms in ob.vertex_groups:
        gi = ob.vertex_groups[arms].index
        sleeve = {v.index for v in ob.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)}
        ob.vertex_groups.remove(ob.vertex_groups[arms])
    groups = {}
    for v in ob.data.vertices:
        acc = {}
        kd = kd_all if arms is True or (sleeve is not None and v.index in sleeve) else kd_body
        hits = kd.find_n(v.co, k)
        tot = 0.0
        for co, i, d in hits:
            f = 1 / (d + 0.004)
            tot += f
            for n, w in wts[i].items():
                acc[n] = acc.get(n, 0) + w * f
        acc = {n: w / tot for n, w in acc.items()}
        if skirt and v.co.z < skirt[0]:
            t = min(1, (skirt[0] - v.co.z) / (skirt[0] - skirt[1])) * skirt[2]
            acc = {n: w * (1 - t) for n, w in acc.items()}
            acc["hips"] = acc.get("hips", 0) + t
        for n, w in acc.items():
            if w > 0.01:
                if n not in groups:
                    groups[n] = ob.vertex_groups.new(name=n)
                groups[n].add([v.index], w, "REPLACE")
    ob.parent = arm_ob
    m = ob.modifiers.new("Armature", "ARMATURE")
    m.object = arm_ob


def add_lods(ratio=0.2, floor=300):
    """A decimated `<name>_lo` copy of every skinned part big enough to matter, on the same armature.

    The game draws the `_lo` set for characters far from the camera; small parts (eyes, brows, straps)
    are shared by both sets. Decimation keeps vertex groups and colours (interpolated), so the copy
    skins and shades like the original.
    """
    for ob in list(bpy.context.scene.objects):
        if ob.type != "MESH" or ob.name.endswith("_lo"):
            continue
        arm = next((m for m in ob.modifiers if m.type == "ARMATURE"), None)
        n = len(ob.data.polygons)
        if not arm or n < floor * 2:
            continue
        lo = ob.copy()
        lo.data = ob.data.copy()
        for c in ob.users_collection:
            c.objects.link(lo)
        lo.name = lo.data.name = ob.name + "_lo"
        lo.hide_render = ob.hide_render
        arm_ob = arm.object
        lo.modifiers.clear()
        decimate(lo, max(floor, int(n * ratio)))
        m = lo.modifiers.new("Armature", "ARMATURE")
        m.object = arm_ob
        print("LOD", lo.name, n, "->", len(lo.data.polygons), "faces,", len(lo.vertex_groups), "groups")


def export(path, hidden=()):
    add_lods()
    for ob in bpy.context.scene.objects:
        ob.select_set(True)
    kw = dict(filepath=path, export_format="GLB", use_selection=False, export_apply=False,
              export_skins=True, export_animations=False, export_morph=False,
              export_materials="EXPORT", export_yup=True)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color="ACTIVE")
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_colors=True)
    print("EXPORTED", path, os.path.getsize(path) // 1024, "KB")


def preview(name, center=(0, 0, 1.0), dist=4.2, angles=(-25, 35, 180)):
    if not PREVIEW:
        return
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    try:
        sc.render.engine = "BLENDER_EEVEE"
    except TypeError:
        sc.render.engine = "BLENDER_EEVEE_NEXT"
    sc.render.resolution_x, sc.render.resolution_y = 560, 720
    sc.render.film_transparent = False
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.68, 0.8, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sc.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 85
    sc.collection.objects.link(cam)
    sc.camera = cam
    c = Vector(center)
    for i, a in enumerate(angles):
        r = math.radians(a)
        cam.location = c + Vector((math.sin(r) * -dist, -math.cos(r) * dist, 0.25))
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(PREVIEW, f"{name}_{i}.png")
        bpy.ops.render.render(write_still=True)
    for o in (sun, cam):
        bpy.data.objects.remove(o)


# ------------------------------------------------------------------ humans

def human_joints(f):
    s = 0.17 if f else 0.19        # shoulder joint
    h = 0.105 if f else 0.1        # hip joint
    return dict(
        sh=(s, 0.015, 1.455), el=(s + 0.04, 0.035, 1.18), wr=(s + 0.065, 0.0, 0.95), hand=(s + 0.07, -0.01, 0.84),
        hip=(h, 0.0, 0.93), kn=(h + 0.005, -0.012, 0.52), an=(h + 0.01, 0.02, 0.095), toe=(h + 0.015, -0.13, 0.02),
    )


def mirror(p, side):
    return (p[0] * side, p[1], p[2])


def human_bones(f):
    J = human_joints(f)
    b = [("hips", (0, 0, 0.88), (0, 0, 1.06), None),
         ("spine", (0, 0, 1.06), (0, 0, 1.5), "hips"),
         ("head", (0, 0, 1.58), (0, 0, 1.94), "spine")]
    for sfx, s in (("L", -1), ("R", 1)):
        m = lambda k: mirror(J[k], s)
        b += [(f"upperarm.{sfx}", m("sh"), m("el"), "spine"),
              (f"forearm.{sfx}", m("el"), m("wr"), f"upperarm.{sfx}"),
              (f"hand.{sfx}", m("wr"), m("hand"), f"forearm.{sfx}"),
              (f"thigh.{sfx}", m("hip"), m("kn"), "hips"),
              (f"shin.{sfx}", m("kn"), m("an"), f"thigh.{sfx}"),
              (f"foot.{sfx}", m("an"), m("toe"), f"shin.{sfx}")]
    return b


def torso(S, f, g=0.0):
    """Pelvis, waist, ribcage, shoulders. g = extra inflate used by a few parts only."""
    S.ell((0, 0.01, 0.975), (0.165 if f else 0.15, 0.11, 0.115))                      # pelvis
    S.ell((0, 0.035, 0.93), (0.13 if f else 0.11, 0.08, 0.07))                         # seat
    for s in (-1, 1):
        S.ell((s * 0.07, 0.06, 0.9), (0.075 if f else 0.07, 0.06, 0.085))               # glutes
    S.ell((0, 0.0, 1.11), (0.13 if f else 0.135, 0.095, 0.12))                          # waist
    S.ell((0, 0.005, 1.3), (0.155 if f else 0.18, 0.115, 0.16))                         # ribcage
    S.ell((0, 0.03, 1.33), (0.12 if f else 0.14, 0.07, 0.12))                           # back
    for s in (-1, 1):
        S.ell((s * 0.12, 0.015, 1.465), (0.09 if f else 0.105, 0.07, 0.06), axis=(s, 0, -0.35))  # trapezius
        if f:
            S.ell((s * 0.06, -0.075, 1.33), (0.052, 0.05, 0.05))                       # breasts
        else:
            S.ell((s * 0.075, -0.07, 1.36), (0.075, 0.04, 0.065))                     # pecs


def neck_head(S, f, tribe):
    S.seg((0, 0.015, 1.45), (0, 0.0, 1.66), 0.057 if f else 0.066)                     # neck
    S.ell((0, 0.012, 1.785), (0.098, 0.112, 0.118))                                     # cranium
    S.ell((0, -0.035, 1.72), (0.072 if f else 0.08, 0.075, 0.06))                       # jaw
    S.ell((0, -0.075, 1.685), (0.034, 0.03, 0.026))                                     # chin
    for s in (-1, 1):
        S.ell((s * 0.05, -0.07, 1.745), (0.035, 0.03, 0.025))                          # cheekbones
        S.ell((s * 0.098, 0.012, 1.765), (0.012, 0.026, 0.036), axis=(0, 0.3, 1))      # ears
        S.ell((s * 0.04, -0.1, 1.785), (0.018, 0.012, 0.013), neg=True)               # eye sockets
    S.seg((0, -0.1, 1.79), (0, -0.118, 1.752), 0.012, 0.015)                            # nose bridge
    S.ell((0, -0.117, 1.75), (0.019 if f else 0.021, 0.016, 0.015))                     # nose tip
    for s in (-1, 1):
        S.ell((s * 0.014, -0.11, 1.748), (0.009, 0.01, 0.008))                         # nostrils
        S.ell((s * 0.04, -0.1, 1.797), (0.021, 0.012, 0.007), axis=(0, -0.4, 1))       # upper lids
    S.ell((0, -0.112, 1.722), (0.027, 0.01, 0.007))                                     # upper lip
    S.ell((0, -0.108, 1.708), (0.024, 0.011, 0.007))                                    # lower lip
    if tribe and not f:
        S.ell((0, -0.098, 1.81), (0.082, 0.028, 0.02))                                  # heavy brow ridge
    else:
        S.ell((0, -0.096, 1.81), (0.07, 0.02, 0.014))


def limbs(S, f, legs=True, arms=True, g=0.0):
    J = human_joints(f)
    for s in (-1, 1):
        m = lambda k: mirror(J[k], s)
        if arms:
            S.ell(m("sh"), (0.068 if f else 0.078,) * 3)                                 # deltoid
            S.seg(m("sh"), m("el"), 0.05 if f else 0.058, extend=0.01)                   # upper arm
            S.seg(m("el"), m("wr"), 0.043 if f else 0.05, 0.038 if f else 0.044)         # forearm
            S.seg(mirror((J["el"][0] * 1.0, 0.03, 1.12), s), m("el"), 0.045 if f else 0.052)
        if legs:
            # Tapered chains, not one ellipsoid per bone: an ellipsoid is fattest mid-bone and pinches at both
            # joints, which read as drumstick thighs on stick knees and ankles ("chicken legs"). Real legs are widest
            # at the top of the thigh, narrow steadily to the knee, swell again at the calf's upper third, then taper.
            hip, kn, an = Vector(m("hip")), Vector(m("kn")), Vector(m("an"))
            k = 1.0 if f else 1.06                                                          # men a little heavier
            S.chain([hip + Vector((0, 0, 0.02)), hip.lerp(kn, 0.35), hip.lerp(kn, 0.7), kn],
                    [0.122 * k, 0.108 * k, 0.088 * k, 0.068 * k], step=0.012)             # thigh
            S.ell(hip.lerp(kn, 0.4) + Vector((s * 0.01, -0.028, 0)), (0.07 * k, 0.066 * k, 0.17), axis=(kn - hip))  # quads
            S.ell(hip.lerp(kn, 0.42) + Vector((0, 0.03, 0)), (0.064 * k, 0.056 * k, 0.17), axis=(kn - hip))  # hamstrings
            S.ell(hip.lerp(kn, 0.78) + Vector((-s * 0.022, -0.018, 0)), (0.04 * k, 0.04, 0.06))  # inner quad above the knee
            S.ell(kn + Vector((0, -0.038, 0.005)), (0.034, 0.022, 0.036))                 # kneecap
            S.chain([kn, kn.lerp(an, 0.3), kn.lerp(an, 0.65), an + Vector((0, 0, 0.03))],
                    [0.064 * k, 0.06 * k, 0.047 * k, 0.038], step=0.012)                 # shin
            S.ell(kn.lerp(an, 0.32) + Vector((0, 0.022, 0)), (0.056 * k, 0.05 * k, 0.15), axis=(an - kn))   # calf, long and low
            S.ell(kn.lerp(an, 0.35) + Vector((-s * 0.014, 0.018, -0.01)), (0.042 * k, 0.04, 0.11))           # inner calf
            for d in (-1, 1):
                S.ell(an + Vector((d * 0.026, 0.004, 0.012)), (0.014, 0.016, 0.016))     # ankle bones


def extremities(S, f, hands=True, feet=True):
    J = human_joints(f)
    for s in (-1, 1):
        m = lambda k: mirror(J[k], s)
        if hands:
            w, h = Vector(m("wr")), Vector(m("hand"))
            S.seg(w + Vector((0, 0, 0.03)), w - Vector((0, 0, 0.02)), 0.036, 0.032)       # wrist
            c = w.lerp(h, 0.55)
            S.ell(c, (0.03, 0.05, 0.068), axis=(h - w))                                    # palm + fingers
            S.ell(c + Vector((-s * 0.008, -0.04, 0.03)), (0.017, 0.022, 0.034), axis=(0, -0.6, -1))  # thumb
        if feet:
            ax, ay, az = m("an")
            S.ell((ax, ay - 0.06, 0.045), (0.048, 0.11, 0.042))                         # foot
            S.ell((ax, ay + 0.02, 0.07), (0.04, 0.045, 0.05))                             # heel


def body_sculpt(f, tribe, inflate=0.0):
    S = Sculpt(inflate)
    torso(S, f)
    neck_head(S, f, tribe)
    limbs(S, f)
    extremities(S, f)
    return S


def build_body(f, tribe, res=0.0075):
    """The body as two metaball surfaces, core (torso, head, legs) and arms, unioned into one mesh.

    One field for everything fuses the hanging hands and forearms into the hips and thighs (they are ~3 cm apart
    at rest), which stretches a web of skin whenever an arm swings. Built apart, they only meet where they truly
    overlap, at the shoulders. Each vertex keeps an `armpart` attribute (1 = arm) for skin()."""
    core = Sculpt()
    torso(core, f)
    neck_head(core, f, tribe)
    limbs(core, f, arms=False)
    extremities(core, f, hands=False)
    arms = Sculpt()
    limbs(arms, f, legs=False)
    extremities(arms, f, feet=False)
    body = core.build("mb_core", res=res)
    arm_ob = arms.build("mb_arms", res=res)
    dg = bpy.context.evaluated_depsgraph_get()
    t_core, t_arm = BVHTree.FromObject(body, dg), BVHTree.FromObject(arm_ob, dg)
    m = body.modifiers.new("arms", "BOOLEAN")
    m.operation = "UNION"
    m.solver = "EXACT"
    m.object = arm_ob
    apply_mods(body)
    bpy.data.objects.remove(arm_ob)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(body.data)
    bm.free()
    # The union keeps no trace of which surface a vertex came from, so ask which one it lies on.
    part = body.data.attributes.new("armpart", "FLOAT", "POINT")
    vals = []
    for v in body.data.vertices:
        da = t_arm.find_nearest(v.co)[3]
        dc = t_core.find_nearest(v.co)[3]
        vals.append(1.0 if da < dc else 0.0)
    part.data.foreach_set("value", vals)
    print("BODY", len(body.data.vertices), "verts,", int(sum(vals)), "on the arms")
    body.name = body.data.name = "body"
    return body


def face_paint(skin_k=1.0, tribe=False):
    lips = (0.78, 0.55, 0.52)

    def fn(co, n):
        c = Vector((1, 1, 1))
        if co.z > 1.66:
            # lips, cheek blush, nose tip, a slightly darker brow
            d = (co - Vector((0, -0.11, 1.712))).length
            if d < 0.03:
                t = 1 - d / 0.03
                c = c.lerp(Vector(lips), min(1, t * 1.6))
            for s in (-1, 1):
                d = (co - Vector((s * 0.06, -0.085, 1.74))).length
                if d < 0.04:
                    c = c.lerp(Vector((1.0, 0.8, 0.78)), (1 - d / 0.04) * 0.5)
            d = (co - Vector((0, -0.135, 1.75))).length
            if d < 0.025:
                c = c.lerp(Vector((1.0, 0.8, 0.78)), (1 - d / 0.025) * 0.45)
        if co.z < 0.012:
            c *= 0.75                                                                     # soles
        return tuple(c)
    return fn


def eyes(f):
    out = []
    for s in (-1, 1):
        ob = sphere(f"eye{s}", (s * 0.04, -0.088, 1.786), 0.0135, 14, 10)
        paint(ob, lambda co, n, s=s: (
            (0.01, 0.008, 0.006) if n.dot(Vector((0, -1, 0))) > 0.94 else
            (0.09, 0.05, 0.025) if n.dot(Vector((0, -1, 0))) > 0.7 else (0.78, 0.74, 0.68)))
        out.append(ob)
    return out


def brows(f, color_obj_name="brows"):
    """Two arched hair strips on the brow ridge."""
    head = bpy.data.objects["body"]
    obs = []
    for s in (-1, 1):
        pts = [((s * x, -0.3, 1.806 + 0.012 * math.sin(x / 0.068 * math.pi)), (0, 1, 0)) for x in
               [0.016 + i * 0.0045 for i in range(13)]]
        obs.append(strip_on(head, pts, 0.0065 if f else 0.009, 0.003, f"brow{s}"))
    return obs


def shell(parts, inflate, name, res=0.012):
    S = Sculpt(inflate)
    for p in parts:
        p(S)
    return S.build("mb_" + name, res=res)


def build_tribe(f):
    reset()
    bones = human_bones(f)
    J = human_joints(f)
    arm = armature(bones)
    tag = "f" if f else "m"

    body = build_body(f, True)
    decimate(body, 9000)
    smooth(body, 1, 0.3)
    paint(body, face_paint(tribe=True))
    set_mat(body, material("skin", srgb(0xb07a52)))

    parts = [body]
    eye_obs = eyes(f)
    for e in eye_obs:
        set_mat(e, material("eye", (1, 1, 1)))
    br = brows(f)
    for b in br:
        set_mat(b, material("hair", srgb(0x2a1e16)))
        paint(b, lambda co, n: (1, 1, 1))

    # --- hair: shaggy mop
    def hair_parts(S):
        S.ell((0, 0.02, 1.8), (0.112, 0.125, 0.128))
        S.ell((0, 0.06, 1.74), (0.1, 0.08, 0.1))
        rnd = random.Random(3 if f else 4)
        for i in range(26):
            a = rnd.uniform(0, math.tau)
            el = rnd.uniform(-0.2, 1.2)
            d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)))
            p = Vector((0, 0.02, 1.79)) + Vector((d.x * 0.11, d.y * 0.12, d.z * 0.12))
            S.ell(p, (0.035, 0.035, 0.045))
        if f:
            S.ell((0, 0.075, 1.6), (0.105, 0.065, 0.17))                                # long back
            for s in (-1, 1):
                S.seg((s * 0.07, 0.05, 1.75), (s * 0.12, 0.06, 1.5), 0.04, extend=0.01)   # side locks
        else:
            S.ell((0, 0.075, 1.68), (0.1, 0.06, 0.09))
    hair = shell([hair_parts], 0.0, "hair", res=0.009)
    cut(hair, (0, -0.07, 1.815), (0, -0.82, -0.57), ragged=0.012, freq=40, seed=1)      # hairline
    for s in (-1, 1):                                                                    # clear the face sides
        cut(hair, (s * 0.06, -0.085, 1.76), (s * 0.25, -1, -0.15), ragged=0.008, freq=50, seed=s)
    if not f:
        cut(hair, (0, 0.0, 1.6), (0, 0, -1), ragged=0.015, freq=30, seed=5)
    else:
        cut(hair, (0, 0.0, 1.36), (0, 0, -1), ragged=0.02, freq=30, seed=5)
    displace(hair, 0.018, 22, stretch=(1.6, 1.6, 0.35), seed=2)
    decimate(hair, 3500)
    smooth(hair)
    paint(hair, lambda co, n: tuple(Vector((1, 1, 1)) * (0.85 + 0.3 * max(0, noise.noise(co * 60)))))
    set_mat(hair, material("hair", srgb(0x2a1e16)))
    parts.append(hair)

    beard = None
    if not f:
        S = Sculpt()
        S.ell((0, -0.045, 1.695), (0.085, 0.07, 0.06))
        S.ell((0, -0.085, 1.665), (0.05, 0.04, 0.05))
        for s in (-1, 1):
            S.seg((s * 0.088, -0.0, 1.76), (s * 0.06, -0.07, 1.7), 0.022)
        S.ell((0, -0.112, 1.728), (0.04, 0.012, 0.012))                                   # moustache
        beard = S.build("mb_beard", res=0.006)
        cut(beard, (0, -0.104, 1.708), (0, -0.4, 0.15), ragged=0.0)                       # open the mouth
        cut(beard, (0, -0.12, 1.736), (0, 0, 1), ragged=0.004, freq=60)
        cut(beard, (0, 0.0, 1.785), (0, 0, 1))
        displace(beard, 0.01, 40, stretch=(2, 2, 0.4), seed=8)
        decimate(beard, 1200)
        smooth(beard)
        paint(beard, lambda co, n: tuple(Vector((1, 1, 1)) * (0.85 + 0.3 * max(0, noise.noise(co * 70)))))
        set_mat(beard, material("hair", srgb(0x2a1e16)))
        beard.name = "beard"
        parts.append(beard)

    # --- hide clothing
    fur_mat = material("fur", srgb(0x6e4a2e))
    hide_paint = lambda co, n: tuple(Vector((1, 1, 1)) * (0.95 + 0.12 * noise.noise(co * Vector((9, 9, 3)) * 3)))
    if f:
        def dress(S):
            torso(S, True)
            S.ell((0, 0.01, 0.8), (0.19, 0.15, 0.2))
            S.ell((0, 0.01, 0.68), (0.21, 0.17, 0.08))
        wrap = shell([dress], 0.022, "wrap")
        cut(wrap, (0, 0, 1.385), (0.38, 0, 1), ragged=0.01, freq=20, seed=3)
        cut(wrap, (0, 0, 0.62), (0, 0, -1), ragged=0.025, freq=14, seed=4)
        # one shoulder strap
        S = Sculpt(0.02)
        S.ell((-0.13, 0.015, 1.45), (0.07, 0.075, 0.06), axis=(-1, 0, -0.25))
        strap = S.build("mb_strap", res=0.01)
        cut(strap, (-0.08, 0, 1.4), (1, 0, 0))
        cut(strap, (-0.19, 0, 1.4), (-1, 0, 0), ragged=0.008)
        wrap = join([wrap, strap], "wrap")
    else:
        def loin(S):
            S.ell((0, 0.01, 0.975), (0.15, 0.11, 0.115))
            S.ell((0, 0.035, 0.93), (0.11, 0.08, 0.07))
            S.ell((0, -0.07, 0.84), (0.12, 0.04, 0.12))
            S.ell((0, 0.08, 0.84), (0.13, 0.045, 0.12))
            for s in (-1, 1):
                S.ell((s * 0.12, 0.0, 0.88), (0.07, 0.09, 0.09))
        wrap = shell([loin], 0.03, "wrap")
        cut(wrap, (0, 0, 1.07), (0, 0, 1), ragged=0.008, freq=25, seed=2)
        cut(wrap, (0, 0, 0.73), (0, 0, -1), ragged=0.03, freq=12, seed=6)
        # pelt slung over the -X shoulder, diagonal across the torso
        def pelt_p(S):
            torso(S, False)
        pelt = shell([pelt_p], 0.026, "pelt")
        c = Vector((0, 0, 1.25))
        n = Vector((0.55, 0, 0.32)).normalized()
        cut(pelt, c + n * 0.085, n, ragged=0.012, freq=18, seed=7)
        cut(pelt, c - n * 0.085, -n, ragged=0.012, freq=18, seed=9)
        cut(pelt, (0, 0, 1.03), (0, 0, -1))
        displace(pelt, 0.006, 30, seed=3)
        wrap = join([wrap, pelt], "wrap")
    displace(wrap, 0.004, 25, seed=1)
    decimate(wrap, 3000)
    smooth(wrap)
    paint(wrap, hide_paint)
    set_mat(wrap, fur_mat)
    parts.append(wrap)

    # foot wraps
    def feetw(S):
        for s in (-1, 1):
            ax, ay, az = mirror(J["an"], s)
            S.ell((ax, ay - 0.05, 0.05), (0.05, 0.1, 0.045))
            S.ell((ax, ay + 0.02, 0.08), (0.043, 0.048, 0.06))
            S.seg((ax, ay + 0.01, 0.08), (ax - 0.002 * s, ay, 0.2), 0.046)
    fw = shell([feetw], 0.012, "footwraps")
    cut(fw, (0, 0, 0.19), (0, 0, 1), ragged=0.01, freq=30)
    displace(fw, 0.004, 40, seed=4)
    decimate(fw, 900)
    smooth(fw)
    paint(fw, lambda co, n: tuple(Vector((1, 1, 1)) * (0.62 if co.z > 0.012 else 0.4)))
    set_mat(fw, fur_mat)
    parts.append(fw)

    # cloak (hidden until the hide-worker teaches cloaks)
    def cloak_p(S):
        torso(S, f)
        limbs(S, f, legs=False)
        S.ell((0, 0.04, 1.2), (0.2, 0.14, 0.25))
    cloak = shell([cloak_p], 0.05, "cloak", res=0.014)
    cut(cloak, (0, 0, 1.06), (0, 0, -1), ragged=0.03, freq=10, seed=11)
    for s in (-1, 1):
        cut(cloak, (s * 0.255, 0, 1.2), (s * 1, 0, -0.9), ragged=0.015, freq=20, radius=0.3)
    cut(cloak, (0, -0.06, 1.2), (0, -1, -0.15), ragged=0.0)                               # open front
    S = Sculpt()
    rnd = random.Random(12)
    for i in range(16):                                                                   # fur collar
        a = i / 16 * math.tau
        S.ell((math.cos(a) * 0.11, math.sin(a) * 0.1 + 0.01, 1.5 + rnd.uniform(-0.01, 0.015)), (0.045, 0.045, 0.035))
    collar = S.build("mb_collar", res=0.01)
    displace(collar, 0.012, 30, seed=12)
    cloak = join([cloak, collar], "cloak")
    displace(cloak, 0.005, 18, seed=10)
    decimate(cloak, 2600)
    smooth(cloak)
    paint(cloak, lambda co, n: tuple(Vector((1, 1, 1)) * ((0.65 if co.z > 1.45 else 1.0) * (0.85 + 0.2 * noise.noise(co * 12)))))
    set_mat(cloak, material("cloak", srgb(0x8a6a48)))
    parts.append(cloak)

    allp = parts + eye_obs + br
    bake_ao(allp)

    # skinning
    torso_bones = {"hips", "spine", "head", "upperarm.L", "upperarm.R", "thigh.L", "thigh.R"}
    skin(body, arm, bones)
    for e in eye_obs + br + [hair] + ([beard] if beard else []):
        skin(e, arm, bones, rigid="head")
    skin_from(wrap, arm, body, skirt=(0.95, 0.62, 0.6))
    skin_from(fw, arm, body)
    skin(cloak, arm, bones, allow={"spine", "head", "upperarm.L", "upperarm.R", "hips"}, bias={"upperarm.L": 0.6, "upperarm.R": 0.6, "hips": 0.4})

    cloak.hide_render = True
    preview(f"tribe_{tag}", center=(0, 0, 1.0), dist=5.0)
    cloak.hide_render = False
    preview(f"tribe_{tag}_cloak", center=(0, 0, 1.2), dist=4.0, angles=(30,))
    export(os.path.join(OUT, f"tribe_{tag}.glb"))
    if PREVIEW:  # close-up of the face
        preview(f"tribe_{tag}_face", center=(0, -0.02, 1.74), dist=1.2, angles=(-20, 30))


def join(obs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def build_traveler():
    reset()
    f = False
    bones = human_bones(f)
    J = human_joints(f)
    arm = armature(bones)

    body = build_body(f, False)
    decimate(body, 9000)
    smooth(body, 1, 0.3)
    paint(body, face_paint())
    set_mat(body, material("skin", srgb(0xd9a77c)))
    eye_obs = eyes(f)
    for e in eye_obs:
        set_mat(e, material("eye", (1, 1, 1)))
    br = brows(f)
    hair_mat = material("hair", srgb(0x1c1a18))
    for b in br:
        set_mat(b, hair_mat)
        paint(b, lambda co, n: (1, 1, 1))

    # neat short hair with a swept fringe
    def hair_p(S):
        S.ell((0, 0.018, 1.8), (0.108, 0.122, 0.124))
        S.ell((0.01, -0.02, 1.885), (0.09, 0.09, 0.05))
        S.ell((0.035, -0.07, 1.86), (0.06, 0.05, 0.035), axis=(1, 0, 0.3))
        S.ell((0, 0.07, 1.74), (0.095, 0.06, 0.07))
    hair = shell([hair_p], 0.0, "hair", res=0.007)
    cut(hair, (0, -0.075, 1.835), (0.15, -0.75, -0.62), ragged=0.004, freq=60)
    for s in (-1, 1):
        cut(hair, (s * 0.07, -0.06, 1.77), (s * 0.3, -1, -0.5), ragged=0.0)
        cut(hair, (s * 0.1, 0.0, 1.745), (s * 0.4, -0.3, -1), ragged=0.0)
    cut(hair, (0, 0.05, 1.66), (0, 0.1, -1), ragged=0.004, freq=60)
    displace(hair, 0.006, 30, stretch=(1, 3, 0.4), seed=3)
    decimate(hair, 2600)
    smooth(hair)
    paint(hair, lambda co, n: tuple(Vector((1, 1, 1)) * (0.9 + 0.25 * max(0, noise.noise(co * Vector((30, 120, 30)))))))
    set_mat(hair, hair_mat)

    coat_mat = material("coat", srgb(0x2c3442))
    pants_mat = material("pants", srgb(0x262b36))
    boot_mat = material("boot", srgb(0x15171c))
    glow_mat = material("glow", srgb(0x5ff3ff), emit=3.0)
    pack_mat = material("pack", srgb(0x1d222c))

    # coat
    def coat_p(S):
        torso(S, False)
        S.ell((0, 0.012, 0.82), (0.17, 0.128, 0.24))
        S.ell((0, 0.018, 0.66), (0.19, 0.145, 0.14))
    coat = shell([coat_p], 0.015, "coat", res=0.011)
    cut(coat, (0, 0, 0.57), (0, 0, -1), ragged=0.0)
    cut(coat, (0, 0.01, 1.53), (0, 0, 1), radius=0.085)
    def sleeve_p(S):
        limbs(S, False, legs=False)
    sleeves = shell([sleeve_p], 0.017, "sleeves", res=0.01)
    for s_ in (-1, 1):
        wx, wy, wz = mirror(J["wr"], s_)
        ex, ey, ez = mirror(J["el"], s_)
        d = Vector((wx - ex, wy - ey, wz - ez)).normalized()
        cut(sleeves, Vector((wx, wy, wz)) - d * 0.015, d, radius=0.2)
    sleeves.vertex_groups.new(name="sleeve").add(range(len(sleeves.data.vertices)), 1.0, "REPLACE")  # survives join + decimate
    coat = join([coat, sleeves], "coat")
    # high collar
    S = Sculpt(0.03)
    S.seg((0, 0.015, 1.44), (0, 0.005, 1.66), 0.058)
    collar = S.build("mb_collar", res=0.009)
    cut(collar, (0, 0, 1.62), (0, 0.35, 1))
    cut(collar, (0, 0, 1.47), (0, 0, -1))
    coat = join([coat, collar], "coat")
    decimate(coat, 4200)
    smooth(coat)
    paint(coat, lambda co, n: tuple(Vector((1, 1, 1)) * (0.92 + 0.08 * noise.noise(co * 6))))
    set_mat(coat, coat_mat)

    # trims & belt laid on the coat
    trim = strip_on(coat, [((0.045, -0.5, z / 100), (0, 1, 0)) for z in range(62, 152, 3)], 0.012, 0.004, "trim")
    set_mat(trim, glow_mat)
    paint(trim, lambda co, n: (1, 1, 1))
    belt = strip_on(coat, [((math.sin(a) * 0.6, -math.cos(a) * 0.6, 1.02), (-math.sin(a), math.cos(a), 0))
                           for a in [i / 40 * math.tau for i in range(40)]], 0.05, 0.006, "belt", closed=True)
    set_mat(belt, boot_mat)
    paint(belt, lambda co, n: (1, 1, 1))
    straps = []
    for s in (-1, 1):
        pts = [((s * 0.11, -0.6, z / 100), (0, 1, 0)) for z in range(140, 102, -4)]
        pts = [((s * 0.1, -0.2, 1.62), (0, 0, -1))] + pts
        st = strip_on(coat, pts, 0.04, 0.007, f"strap{s}")
        straps.append(st)
    straps = join(straps, "straps")
    set_mat(straps, boot_mat)
    paint(straps, lambda co, n: (1, 1, 1))

    # pants & boots
    def pants_p(S):
        limbs(S, False, arms=False)
        S.ell((0, 0.01, 0.975), (0.15, 0.11, 0.115))
        S.ell((0, 0.035, 0.93), (0.11, 0.08, 0.07))
    pants = shell([pants_p], 0.012, "pants", res=0.011)
    cut(pants, (0, 0, 1.05), (0, 0, 1))
    cut(pants, (0, 0, 0.2), (0, 0, -1))
    decimate(pants, 2400)
    smooth(pants)
    paint(pants, lambda co, n: (1, 1, 1))
    set_mat(pants, pants_mat)

    def boots_p(S):
        for s in (-1, 1):
            ax, ay, az = mirror(J["an"], s)
            S.ell((ax, ay - 0.06, 0.048), (0.054, 0.12, 0.048))
            S.ell((ax, ay + 0.02, 0.075), (0.045, 0.05, 0.06))
            S.seg((ax, ay + 0.01, 0.08), (ax - 0.002 * s, ay, 0.32), 0.056)
    boots = shell([boots_p], 0.014, "boots", res=0.009)
    cut(boots, (0, 0, 0.3), (0, 0, 1))
    decimate(boots, 1600)
    smooth(boots)
    paint(boots, lambda co, n: (0.45, 0.45, 0.45) if co.z < 0.02 else (0.7, 0.7, 0.7) if co.z > 0.28 else (1, 1, 1))
    set_mat(boots, boot_mat)

    # pack + wrist device (on the traveler's own left wrist, +x: tools and weapons go in the right hand)
    pack = rbox("pack", (0, 0.2, 1.28), (0.32, 0.15, 0.42), bevel=0.04, rot=(0.08, 0, 0))
    set_mat(pack, pack_mat)
    paint(pack, lambda co, n: (1, 1, 1))
    roll = rbox("roll", (0, 0.2, 1.53), (0.36, 0.1, 0.1), bevel=0.045)
    set_mat(roll, coat_mat)
    paint(roll, lambda co, n: (0.8, 0.8, 0.8))
    packglow = rbox("packglow", (0, 0.278, 1.4), (0.2, 0.01, 0.022), bevel=0.004, rot=(0.08, 0, 0))
    set_mat(packglow, glow_mat)
    paint(packglow, lambda co, n: (1, 1, 1))
    wx, wy, wz = mirror(J["wr"], 1)
    ex, ey, ez = mirror(J["el"], 1)
    band_c = Vector((wx, wy, wz)).lerp(Vector((ex, ey, ez)), 0.3)
    S = Sculpt(0.0)
    S.seg(band_c + Vector((-0.003, -0.002, 0.03)), band_c - Vector((0.003, 0.002, 0.03)), 0.06)
    device = S.build("mb_device", res=0.006)
    set_mat(device, boot_mat)
    paint(device, lambda co, n: (1, 1, 1))
    screen = rbox("screen", band_c + Vector((0.062, 0, 0)), (0.012, 0.05, 0.04), bevel=0.004)
    set_mat(screen, glow_mat)
    paint(screen, lambda co, n: (1, 1, 1))

    allp = [body, hair, coat, trim, belt, straps, pants, boots, pack, roll, packglow, device, screen] + eye_obs + br
    bake_ao(allp)

    torso_bones = {"hips", "spine", "head", "upperarm.L", "upperarm.R", "forearm.L", "forearm.R", "thigh.L", "thigh.R"}
    skin(body, arm, bones)
    for e in eye_obs + br + [hair]:
        skin(e, arm, bones, rigid="head")
    skin_from(coat, arm, body, skirt=(0.95, 0.57, 0.65), arms="sleeve")
    for o in (trim, belt, straps):
        skin_from(o, arm, body, skirt=(0.95, 0.57, 0.65))
    skin_from(pants, arm, body)
    skin_from(boots, arm, body)
    for o in (pack, roll, packglow):
        skin(o, arm, bones, rigid="spine")
    for o in (device, screen):
        skin(o, arm, bones, rigid="forearm.R")

    preview("traveler", center=(0, 0, 1.0), dist=5.0)
    export(os.path.join(OUT, "traveler.glb"))
    if PREVIEW:
        preview("traveler_face", center=(0, -0.02, 1.76), dist=1.2, angles=(-20, 30))


# ------------------------------------------------------------------ deer

def deer_joints():
    j = {}
    for sfx, s in (("L", -1), ("R", 1)):
        j[f"fs{sfx}"] = (s * 0.115, -0.42, 0.98)   # front shoulder
        j[f"fk{sfx}"] = (s * 0.11, -0.45, 0.5)     # knee (carpus)
        j[f"ff{sfx}"] = (s * 0.11, -0.44, 0.13)    # fetlock
        j[f"fh{sfx}"] = (s * 0.11, -0.48, 0.0)     # hoof
        j[f"bs{sfx}"] = (s * 0.12, 0.44, 1.0)      # hip
        j[f"bk{sfx}"] = (s * 0.11, 0.56, 0.5)      # hock
        j[f"bf{sfx}"] = (s * 0.11, 0.5, 0.13)
        j[f"bh{sfx}"] = (s * 0.11, 0.47, 0.0)
    return j


def deer_bones():
    j = deer_joints()
    b = [("body", (0, 0.6, 1.05), (0, -0.45, 1.05), None),
         ("neck", (0, -0.5, 1.12), (0, -0.72, 1.56), "body"),
         ("head", (0, -0.72, 1.56), (0, -1.02, 1.5), "neck")]
    for sfx in "LR":
        for p, nm in (("f", "front"), ("b", "back")):
            b += [(f"{nm}Upper.{sfx}", j[f"{p}s{sfx}"], j[f"{p}k{sfx}"], "body"),
                  (f"{nm}Lower.{sfx}", j[f"{p}k{sfx}"], j[f"{p}h{sfx}"], f"{nm}Upper.{sfx}")]
    return b


def build_deer(stag):
    reset()
    bones = deer_bones()
    j = deer_joints()
    arm = armature(bones)
    S = Sculpt()
    S.ell((0, 0.02, 1.0), (0.2, 0.52, 0.24))                       # barrel
    S.ell((0, -0.33, 1.02), (0.165, 0.2, 0.24))                    # chest / shoulders
    S.ell((0, 0.38, 1.06), (0.17, 0.2, 0.21))                      # haunch
    S.ell((0, -0.05, 1.14), (0.12, 0.42, 0.1))                     # back line
    S.ell((0, 0.08, 0.84), (0.16, 0.34, 0.1))                      # belly
    S.seg((0, -0.48, 1.08), (0, -0.7, 1.52), 0.08, 0.1)            # neck
    S.ell((0, -0.52, 1.0), (0.09, 0.08, 0.12))                     # brisket
    S.ell((0, -0.79, 1.585), (0.085, 0.1, 0.085))                  # cranium
    S.seg((0, -0.82, 1.575), (0, -1.03, 1.49), 0.05, 0.058)        # muzzle
    S.ell((0, -1.03, 1.485), (0.04, 0.035, 0.038))                 # nose
    for s in (-1, 1):
        S.ell((s * 0.06, -0.86, 1.6), (0.02, 0.018, 0.018), neg=True)   # eye sockets
        S.ell((s * 0.1, -0.74, 1.69), (0.022, 0.048, 0.085), axis=(s * 0.9, 0.25, 0.7))  # ears
        S.ell((s * 0.12, -0.38, 0.88), (0.06, 0.09, 0.12))             # shoulder blade
        S.ell((s * 0.13, 0.45, 0.88), (0.075, 0.13, 0.16))             # thigh
        S.seg(j["fs" + ("L" if s < 0 else "R")], j["fk" + ("L" if s < 0 else "R")], 0.06, 0.075)
        sfx = "L" if s < 0 else "R"
        S.seg(j[f"fk{sfx}"], j[f"ff{sfx}"], 0.026, 0.03)
        S.seg(j[f"ff{sfx}"], j[f"fh{sfx}"], 0.026, 0.03, extend=-0.01)
        S.ell(j[f"fk{sfx}"], (0.032, 0.035, 0.03))
        S.seg(j[f"bs{sfx}"], j[f"bk{sfx}"], 0.07, 0.095)
        S.seg(j[f"bk{sfx}"], j[f"bf{sfx}"], 0.027, 0.032)
        S.seg(j[f"bf{sfx}"], j[f"bh{sfx}"], 0.026, 0.03, extend=-0.01)
        S.ell(j[f"bk{sfx}"], (0.03, 0.045, 0.03))
        for p in "fb":
            h = Vector(j[f"{p}h{sfx}"])
            S.ell(h + Vector((0, -0.015, 0.03)), (0.032, 0.04, 0.035))   # hoof
    S.ell((0, 0.6, 1.13), (0.04, 0.03, 0.07), axis=(0, 0.6, 1))       # tail
    body = S.build("mb_deer", res=0.011)
    decimate(body, 7000)
    smooth(body, 1, 0.25)

    coat = Vector(srgb(0xa8743f))
    dark = Vector(srgb(0x6a4524))
    cream = Vector(srgb(0xead8b8))
    white = Vector(srgb(0xf4efe4))
    black = Vector((0.02, 0.018, 0.016))

    def deer_paint(co, n):
        c = coat * (0.92 + 0.12 * noise.noise(co * 7))
        if co.z > 1.12 and abs(co.x) < 0.07 and co.y > -0.5:                     # dorsal stripe
            c = c.lerp(dark, 0.55)
        if n.z < -0.4 and co.z < 1.0 and co.y > -0.45 and co.y < 0.4:             # belly
            c = c.lerp(cream, 0.8)
        d = (co - Vector((0, 0.6, 1.06))).length
        if d < 0.17 and n.y > 0.1:                                               # rump patch
            c = c.lerp(white, 0.85 * min(1, (0.17 - d) / 0.05))
        if co.y < -0.62 and 1.25 < co.z < 1.5 and n.y < -0.4 and n.z < 0.1:      # throat
            c = c.lerp(cream, 0.4)
        if co.z < 0.5:                                                           # legs: lighter inside, dark lower
            c = c.lerp(cream if (co.x * n.x) < 0 else c, 0.35)
        if co.z < 0.06:
            c = black.lerp(dark, 0.2)                                            # hooves
        if co.y < -1.0 and co.z < 1.53:
            c = black                                                            # nose
        if co.y < -0.97 and co.z < 1.47:
            c = c.lerp(white, 0.7)                                               # chin
        for s in (-1, 1):
            d = (co - Vector((s * 0.06, -0.86, 1.6))).length
            if d < 0.04:
                c = c.lerp(cream, 0.5 * (1 - d / 0.04))                           # eye ring
            if (co - Vector((s * 0.13, -0.73, 1.67))).length < 0.06 and n.y < -0.3:
                c = c.lerp(cream, 0.6)                                            # inner ear
        return tuple(c)
    paint(body, deer_paint)
    set_mat(body, material("deer", (1, 1, 1)))
    parts = [body]

    eye_obs = []
    for s in (-1, 1):
        e = sphere(f"deye{s}", (s * 0.06, -0.865, 1.6), 0.02, 12, 8)
        paint(e, lambda co, n: (0.25, 0.25, 0.25) if n.dot(Vector((0, -0.4, 0.3)).normalized()) > 0.92 else (0.015, 0.012, 0.01))
        set_mat(e, material("deyes", (1, 1, 1)))
        eye_obs.append(e)

    antlers = None
    if stag:
        S = Sculpt()
        for s in (-1, 1):
            base = Vector((s * 0.06, -0.78, 1.66))
            beam = [base, base + Vector((s * 0.07, 0.03, 0.12)), base + Vector((s * 0.15, 0.06, 0.26)),
                    base + Vector((s * 0.19, 0.04, 0.42)), base + Vector((s * 0.17, -0.02, 0.56))]
            beam = [base + (p - base) * 0.85 for p in beam]
            S.chain(beam, [0.036, 0.03, 0.025, 0.019, 0.012], step=0.01)
            S.ell(base + Vector((0, 0, 0.012)), (0.03, 0.03, 0.02))                  # burr
            for k, (i, off) in enumerate([(1, (0.0, -0.17, 0.06)), (2, (0.02, -0.15, 0.1)), (3, (-0.04, -0.12, 0.08)), (3, (0.05, 0.05, 0.12))]):
                p = beam[i]
                tip = p + Vector((s * off[0], off[1], off[2]))
                mid = p.lerp(tip, 0.5) + Vector((0, 0, 0.025))
                S.chain([p, mid, tip], [0.022, 0.016, 0.009], step=0.008)
        antlers = S.build("mb_antlers", res=0.006)
        decimate(antlers, 2200)
        smooth(antlers)
        a0 = Vector(srgb(0x8a7458))
        a1 = Vector(srgb(0xe8dcc4))
        paint(antlers, lambda co, n: tuple(a0.lerp(a1, min(1, max(0, (co.z - 1.66) / 0.3)))))
        set_mat(antlers, material("antler", (1, 1, 1)))
        parts.append(antlers)

    bake_ao(parts + eye_obs, rays=16, dist=0.35, strength=0.6)
    skin(body, arm, bones, power=6)
    for e in eye_obs + ([antlers] if antlers else []):
        skin(e, arm, bones, rigid="head")
    name = "deer_stag" if stag else "deer_doe"
    preview(name, center=(0, 0, 0.9), dist=5.5, angles=(-60, 30, 120))
    export(os.path.join(OUT, f"{name}.glb"))


# ------------------------------------------------------------------ predators (wolf, sabre-tooth)

# The game's rest pose for each tail (rotation about x, three.js axes): the tail is modelled hanging that way, and
# models.ts subtracts it again when it drives the bone. Keep the two in step.
TAIL_REST = {"wolf": -2.35, "cat": -1.9}


def pred_dims(kind):
    """Hip height H, half the shoulder-to-hip distance L, leg spacing: as the old procedural rigs, so the gait still fits."""
    if kind == "wolf":
        return dict(H=0.66, L=0.42, fx=0.085, bx=0.095)
    return dict(H=0.78, L=0.5, fx=0.15, bx=0.14)


def pred_bones(kind):
    d = pred_dims(kind)
    H, L, wolf = d["H"], d["L"], kind == "wolf"
    x0 = TAIL_REST[kind]
    tdir = Vector((0, -math.sin(x0), math.cos(x0)))           # three (0, cos, sin) -> Blender (0, -sin, cos)
    tail0 = Vector((0, L + (0.07 if wolf else 0.11), H + (0.17 if wolf else 0.16)))     # root inside the rump
    neck0 = Vector((0, -(L + (0.18 if wolf else 0.24)), H + (0.24 if wolf else 0.3)))
    head0 = neck0 + Vector((0, -(0.14 if wolf else 0.12), 0.1 if wolf else 0.04))
    b = [("body", (0, L + 0.1, H + 0.1), (0, -L, H + 0.12), None),
         ("neck", tuple(neck0), tuple(head0), "body"),
         ("head", tuple(head0), tuple(head0 + Vector((0, -0.3 if wolf else 0.22, -0.03))), "neck"),
         ("jaw", tuple(head0 + Vector((0, -0.06 if wolf else -0.08, -0.08))),
          tuple(head0 + Vector((0, -0.28 if wolf else -0.2, -0.1))), "head"),
         ("tail", tuple(tail0), tuple(tail0 + tdir * (0.5 if wolf else 0.24)), "body")]
    for sfx, s in (("L", -1), ("R", 1)):
        for front in (True, False):
            nm = "front" if front else "back"
            x = s * (d["fx"] if front else d["bx"])
            y = -L if front else L
            hip = (x, y, H)
            knee = (x, y + (-0.01 if front else 0.04), H * 0.5)
            paw = (x, y + (-0.03 if front else 0.01), 0.02)
            b += [(f"{nm}Upper.{sfx}", hip, knee, "body"), (f"{nm}Lower.{sfx}", knee, paw, f"{nm}Upper.{sfx}")]
    return b


def build_predator(kind):
    """A grey wolf or a sabre-tooth cat, facing -Y, jointed like the old procedural rig (see pred_bones)."""
    reset()
    wolf = kind == "wolf"
    d = pred_dims(kind)
    H, L = d["H"], d["L"]
    bones = pred_bones(kind)
    B = {n: (Vector(h), Vector(t)) for n, h, t, _ in bones}
    arm = armature(bones)
    S = Sculpt()
    if wolf:
        S.ell((0, -0.2, H + 0.08), (0.14, 0.27, 0.18))             # ribcage, deep
        S.ell((0, -L + 0.02, H + 0.14), (0.15, 0.14, 0.19))        # shoulders under the ruff
        S.ell((0, 0.12, H + 0.1), (0.11, 0.24, 0.12))              # loin, tucked up
        S.ell((0, L - 0.04, H + 0.1), (0.12, 0.13, 0.14))          # haunch
        S.ell((0, -0.22, H - 0.04), (0.1, 0.16, 0.1))              # brisket
        S.ell((0, -L - 0.08, H + 0.2), (0.15, 0.13, 0.17))         # ruff
    else:
        S.ell((0, -0.22, H + 0.1), (0.2, 0.32, 0.23))              # ribcage
        S.ell((0, -L + 0.02, H + 0.17), (0.22, 0.18, 0.26))        # massive shoulders
        S.ell((0, 0.16, H + 0.06), (0.16, 0.28, 0.16))             # loin
        S.ell((0, L - 0.02, H + 0.03), (0.17, 0.16, 0.18))         # haunch, lower than the shoulders
        S.ell((0, -0.2, H - 0.08), (0.15, 0.24, 0.12))             # belly
    nk0, hd0 = B["neck"][0], B["head"][0]
    S.seg(nk0 + Vector((0, 0.1, -0.05)), hd0, 0.1 if wolf else 0.14, 0.12 if wolf else 0.16)   # neck
    if wolf:
        cr = hd0 + Vector((0, -0.02, 0.01))
        S.ell(cr, (0.095, 0.1, 0.085))                                                  # cranium
        S.seg(cr + Vector((0, -0.05, -0.02)), cr + Vector((0, -0.3, -0.06)), 0.036, 0.042)  # long, narrow muzzle
        S.ell(cr + Vector((0, -0.08, 0.0)), (0.06, 0.07, 0.05))                          # stop, between the eyes
        S.ell(cr + Vector((0, -0.31, -0.05)), (0.02, 0.016, 0.017))                     # nose
        for s in (-1, 1):
            S.ell(cr + Vector((s * 0.06, 0.01, 0.1)), (0.035, 0.014, 0.065), axis=(s * 0.35, 0.15, 1))  # ears
            S.ell(cr + Vector((s * 0.085, 0.0, -0.03)), (0.04, 0.06, 0.05))           # cheek ruff
        eye_c = [cr + Vector((s * 0.05, -0.09, 0.025)) for s in (-1, 1)]
        nose_c = cr + Vector((0, -0.325, -0.05))
    else:
        cr = hd0 + Vector((0, 0.0, 0.02))
        S.ell(cr, (0.13, 0.12, 0.105))                                                  # broad skull
        S.ell(cr + Vector((0, -0.11, -0.04)), (0.1, 0.08, 0.075))                       # short muzzle
        S.ell(cr + Vector((0, -0.165, -0.015)), (0.026, 0.018, 0.018))                  # nose
        for s in (-1, 1):
            S.ell(cr + Vector((s * 0.1, 0.03, 0.09)), (0.035, 0.015, 0.033), axis=(s * 0.3, 0.2, 1))  # round ears
            S.ell(cr + Vector((s * 0.1, -0.06, -0.04)), (0.05, 0.06, 0.055))          # jowls
        eye_c = [cr + Vector((s * 0.068, -0.1, 0.035)) for s in (-1, 1)]
        nose_c = cr + Vector((0, -0.18, -0.015))
    for e in eye_c:
        S.ell(e, (0.018 if wolf else 0.022, 0.014, 0.012), neg=True)
    # tail: wolves carry a thick brush, the cat a short bob
    t0, t1 = B["tail"]
    if wolf:
        S.chain([t0, t0.lerp(t1, 0.35), t0.lerp(t1, 0.75), t1], [0.05, 0.06, 0.065, 0.04], step=0.015)
    else:
        S.chain([t0, t0.lerp(t1, 0.5), t1], [0.065, 0.05, 0.04], step=0.015)
    # legs
    for sfx in "LR":
        s = -1 if sfx == "L" else 1
        for nm in ("front", "back"):
            hip, knee = B[f"{nm}Upper.{sfx}"]
            _, paw = B[f"{nm}Lower.{sfx}"]
            front = nm == "front"
            ru = (0.05 if wolf else 0.085) if front else (0.06 if wolf else 0.09)
            rl = 0.028 if wolf else 0.05
            if front:
                S.ell(hip + Vector((s * 0.03, 0.02, 0.04)), (0.05 if wolf else 0.08, 0.09 if wolf else 0.12, 0.15 if wolf else 0.18))  # shoulder blade
                S.seg(hip, knee, ru, ru * 1.15)
            else:
                S.ell(hip + Vector((s * 0.02, 0.03, -0.05)), (0.07 if wolf else 0.1, 0.12 if wolf else 0.15, 0.17 if wolf else 0.2))  # thigh
                S.seg(hip, knee + Vector((0, 0.02, 0)), ru * 0.8, ru)
            S.seg(knee, paw + Vector((0, 0, 0.02)), rl, rl * 1.1, extend=0.01)
            S.ell(knee, (rl * 1.15, rl * 1.25, rl * 1.1))
            pw = (0.036, 0.05, 0.032) if wolf else (0.064, 0.074, 0.045)
            S.ell(paw + Vector((0, -0.022, 0.012)), pw)                                     # paw
    body = S.build("mb_" + kind, res=0.008 if wolf else 0.01)
    decimate(body, 6500)
    smooth(body, 1, 0.25)
    if wolf:
        displace(body, 0.006, 26, stretch=(1, 0.4, 1), seed=2, mask=lambda co: co.z > H * 0.55)  # coarse fur

    if wolf:
        coat, pale, dark = Vector(srgb(0xa49c8e)), Vector(srgb(0xe2dacc)), Vector(srgb(0x4a4640))  # reads mid-grey in game (AO and tone mapping darken it)
    else:
        coat, pale, dark = Vector(srgb(0xb88548)), Vector(srgb(0xe4c99c)), Vector(srgb(0x6b4a28))
    black = Vector((0.02, 0.018, 0.016))

    def pred_paint(co, n):
        c = coat * (0.9 + 0.14 * noise.noise(co * 9))
        sm = lambda a, b, x: max(0.0, min(1.0, (x - a) / (b - a)))
        if co.y > -L - 0.15 and co.y < L + 0.15:                          # darker saddle along the back
            c = c.lerp(dark, 0.5 * sm(H + 0.08, H + 0.28, co.z) * (1 if wolf else 0.6))
        c = c.lerp(pale, 0.7 * sm(0.0, -0.6, n.z) * sm(H * 0.45, H * 0.65, co.z))   # pale belly and throat
        if co.y < -L - 0.2:                                                # pale lower face and muzzle
            c = c.lerp(pale, 0.6 * sm(0.4, -0.3, n.z))
        c = c.lerp(pale, 0.3 * sm(H * 0.55, H * 0.3, co.z) * (1 if (co.x * n.x) < 0 else 0.4))  # legs: paler inside
        c = c.lerp(dark, 0.6 * sm(0.07, 0.02, co.z))                       # paws
        if wolf and co.y > L + 0.42:
            c = c.lerp(black, 0.7)                                         # tail tip
        if not wolf and co.z > H * 0.5:                                    # faint spots
            sp = noise.noise(co * Vector((14, 9, 14)))
            c = c.lerp(dark, 0.4 * sm(0.3, 0.5, sp))
        if (co - nose_c).length < 0.045:
            c = black
        for e in eye_c:
            de = (co - e).length
            if de < 0.04:
                c = c.lerp(black if wolf else pale, 0.6 * (1 - de / 0.04))  # dark (wolf) / pale (cat) eye rims
        return tuple(c)
    paint(body, pred_paint)
    set_mat(body, material(kind, (1, 1, 1)))

    # lower jaw: its own piece, so it can open without tearing the skull
    j0, j1 = B["jaw"]
    S = Sculpt()
    S.seg(j0 + Vector((0, -0.02, 0.02)), j1, 0.035 if wolf else 0.06, 0.02 if wolf else 0.03)
    jaw = S.build("mb_jaw", res=0.006)
    decimate(jaw, 900)
    smooth(jaw)
    mouth = Vector((0.12, 0.03, 0.03))
    paint(jaw, lambda co, n: tuple(mouth if n.z > 0.5 else pale * 0.9))
    set_mat(jaw, material(kind, (1, 1, 1)))
    jaw.name = jaw.data.name = "jaw"

    eye_obs = []
    for i, e in enumerate(eye_c):
        ob = sphere(f"peye{i}", e + Vector((0, 0.004, 0)), 0.014 if wolf else 0.018, 10, 6)
        for v in ob.data.vertices:
            v.co.z = e.z + (v.co.z - e.z) * 0.7                                          # almond, not round
        iris = Vector(srgb(0xe9d45a if wolf else 0xf2b13a))
        paint(ob, lambda co, n, e=e: tuple(Vector((0.02, 0.02, 0.02)) if abs(co.x - e.x) < 0.004 else iris))
        set_mat(ob, material("peye", (1, 1, 1)))
        eye_obs.append(ob)
    eyes = join(eye_obs, "peyes")

    parts = [body, jaw]
    fangs = None
    if not wolf:
        S = Sculpt()
        h0 = B["head"][0]
        for s in (-1, 1):
            a = h0 + Vector((s * 0.05, -0.17, -0.03))
            S.chain([a, a + Vector((s * 0.003, -0.025, -0.1)), a + Vector((s * 0.006, -0.01, -0.2))], [0.022, 0.017, 0.006], step=0.006)
        fangs = S.build("mb_fangs", res=0.005)
        decimate(fangs, 800)
        smooth(fangs)
        ivory = Vector(srgb(0xf1e8d0))
        paint(fangs, lambda co, n: tuple(ivory * (0.75 + 0.25 * min(1, (h0.z - co.z) / 0.12))))
        set_mat(fangs, material("fang", (1, 1, 1)))
        parts.append(fangs)

    bake_ao(parts + [eyes], rays=16, dist=0.25, strength=0.55)
    skin(body, arm, bones, allow={n for n, *_ in bones if n != "jaw"}, power=6)
    skin(jaw, arm, bones, rigid="jaw")
    skin(eyes, arm, bones, rigid="head")
    if fangs:
        skin(fangs, arm, bones, rigid="head")
    name = "wolf" if wolf else "sabrecat"
    preview(name, center=(0, -0.1, H * 0.7), dist=7.0, angles=(-60, 30, 120))
    if PREVIEW:
        preview(name + "_face", center=(0, -L - 0.4, H + 0.3), dist=1.6, angles=(-30, 20))
    export(os.path.join(OUT, f"{name}.glb"))


# ------------------------------------------------------------------ mammoth

def mammoth_bones():
    trunk = [(0, -1.96, 2.62), (0, -2.06, 2.05), (0, -2.07, 1.5), (0, -2.0, 1.05), (0, -2.2, 0.72)]
    b = [("body", (0, 1.7, 2.1), (0, -1.0, 2.5), None),
         ("head", (0, -1.15, 2.75), (0, -1.9, 2.75), "body"),
         ("tail", (0, 1.72, 2.05), (0, 1.95, 1.45), "body")]
    parent = "head"
    for i in range(4):
        b.append((f"trunk{i}", trunk[i], trunk[i + 1], parent))
        parent = f"trunk{i}"
    for sfx, s in (("L", -1), ("R", 1)):
        for nm, y, ky in (("front", -0.85, -0.82), ("back", 0.95, 1.0)):
            b += [(f"{nm}Upper.{sfx}", (s * 0.6, y, 1.6), (s * 0.6, ky, 0.8), "body"),
                  (f"{nm}Lower.{sfx}", (s * 0.6, ky, 0.8), (s * 0.6, y - 0.03, 0.0), f"{nm}Upper.{sfx}")]
    return b


def build_mammoth():
    """A woolly mammoth facing -Y: domed head, shoulder hump, sloping back, a skirt of long hair, curling tusks.
    The long hair is sculpted into the body (a separate shell read as a hole in the flank).
    One model for the herd: the calf hides `tusks`; the game tints `mammoth` per animal."""
    reset()
    bones = mammoth_bones()
    B = {n: (Vector(h), Vector(t)) for n, h, t, _ in bones}
    arm = armature(bones)
    S = Sculpt()
    S.ell((0, 0.15, 2.1), (1.05, 1.5, 0.95), axis=(0, 0.12, 1))     # barrel, back sloping to the tail
    S.ell((0, -0.55, 2.6), (0.85, 0.8, 0.8))                         # shoulder hump
    S.ell((0, 1.05, 2.05), (0.85, 0.6, 0.75))                        # rump
    S.ell((0, 0.1, 1.55), (0.95, 1.35, 0.45))                        # the long hair hanging from flanks and belly
    S.ell((0, -0.75, 1.75), (0.8, 0.55, 0.5))                        # and from the chest
    S.ell((0, -1.4, 2.85), (0.55, 0.5, 0.62))                        # head
    S.ell((0, -1.32, 3.35), (0.4, 0.38, 0.35))                       # the high dome
    S.seg((0, -1.75, 2.75), B["trunk0"][0], 0.3, 0.26)               # face into the trunk
    for s in (-1, 1):
        S.ell((s * 0.5, -1.25, 2.8), (0.08, 0.16, 0.2))              # small ears
        S.ell((s * 0.32, -1.72, 2.92), (0.06, 0.06, 0.05), neg=True)  # eye sockets
    tr = [B[f"trunk{i}"][0] for i in range(4)] + [B["trunk3"][1]]
    S.chain(tr, [0.26, 0.2, 0.15, 0.11, 0.07], step=0.04)
    t0, t1 = B["tail"]
    S.chain([t0, t1], [0.08, 0.05], step=0.03)
    for sfx in "LR":
        for nm in ("front", "back"):
            hip, knee = B[f"{nm}Upper.{sfx}"]
            _, foot = B[f"{nm}Lower.{sfx}"]
            S.seg(hip + Vector((0, 0, 0.2)), knee, 0.36, 0.38, extend=0.12)
            S.seg(knee, foot + Vector((0, 0, 0.12)), 0.32, 0.33, extend=0.1)
            S.ell(foot + Vector((0, 0, 0.1)), (0.34, 0.34, 0.12))    # broad foot
    body = S.build("mb_mammoth", res=0.035)
    decimate(body, 6000)
    smooth(body, 1, 0.3)
    displace(body, 0.03, 4.5, stretch=(1, 1, 0.35), seed=5, mask=lambda co: co.z > 0.35 and co.y > -1.9)  # shaggy
    displace(body, 0.07, 7, stretch=(1, 1, 0.12), seed=9, mask=lambda co: 0.9 < co.z < 2.0 and co.y > -1.3 and (abs(co.x) > 0.45 or co.z < 1.3))  # hanging locks

    fur = Vector(srgb(0x7a5230))
    shag = Vector(srgb(0x45301f))
    skin_c = Vector(srgb(0x2e2520))

    def m_paint(co, n):
        c = fur * (0.85 + 0.25 * noise.noise(co * Vector((3, 3, 9))))
        c = c.lerp(shag, max(0.0, min(0.85, (2.1 - co.z) * 0.9)) * (0.6 + 0.4 * abs(noise.noise(co * Vector((9, 9, 1.2))))))  # darker, streaky, lower down
        if co.y < -1.95 and co.z < 2.2:
            c = c.lerp(skin_c, 0.55)                                  # bare-ish trunk
        if co.z < 0.18:
            c = skin_c * 0.8                                          # feet
        return tuple(c)
    paint(body, m_paint)
    set_mat(body, material("mammoth", (1, 1, 1)))


    # Tusks: leave the face pointing down, sweep forward and out, then curl up and in.
    S = Sculpt()
    for s in (-1, 1):
        pts = [(s * 0.3, -1.85, 2.45), (s * 0.45, -2.05, 1.9), (s * 0.55, -2.5, 1.5), (s * 0.48, -3.0, 1.6), (s * 0.25, -3.2, 2.0)]
        S.curve(pts, [0.1, 0.095, 0.08, 0.06, 0.03], step=0.025)
    tusks = S.build("mb_tusks", res=0.02)
    decimate(tusks, 1600)
    smooth(tusks)
    ivory = Vector(srgb(0xe6d9bb))
    paint(tusks, lambda co, n: tuple(ivory * (0.7 if co.y > -1.95 else 0.95 + 0.05 * noise.noise(co * 8))))
    set_mat(tusks, material("tusk", (1, 1, 1)))

    eye_obs = []
    for s in (-1, 1):
        e = sphere(f"meye{s}", (s * 0.32, -1.74, 2.92), 0.045, 10, 6)
        paint(e, lambda co, n: (0.02, 0.018, 0.016))
        set_mat(e, material("deyes", (1, 1, 1)))
        eye_obs.append(e)
    eyes = join(eye_obs, "meyes")

    bake_ao([body, tusks, eyes], rays=16, dist=0.9, strength=0.55)
    skin(body, arm, bones, power=6, bias={"body": 2.5})
    skin(tusks, arm, bones, rigid="head")
    skin(eyes, arm, bones, rigid="head")
    preview("mammoth", center=(0, -0.4, 1.8), dist=13, angles=(-60, 30, 120))
    export(os.path.join(OUT, "mammoth.glb"))


JOBS = {
    "wolf": lambda: build_predator("wolf"),
    "sabrecat": lambda: build_predator("cat"),
    "mammoth": build_mammoth,
    "traveler": build_traveler,
    "tribe_m": lambda: build_tribe(False),
    "tribe_f": lambda: build_tribe(True),
    "deer_stag": lambda: build_deer(True),
    "deer_doe": lambda: build_deer(False),
}
if __name__ == "__main__":
    for k, fn in JOBS.items():
        if ONLY and k not in ONLY:
            continue
        print("BUILD", k)
        fn()
