"""Trees and bushes: the picture of leaves and needles they wear, and the branches that carry it. Used by build_props.py.

The picture is not painted: real twigs are modelled here (every needle and leaf a mesh), looked at from straight above,
and rendered. A tree is then a wooden skeleton with bent cards of that picture on its twigs. The game cuts the cards out
along the leaves (src/surface.ts, kind `leaves`).

The picture is two squares side by side, so it survives any decoder that throws away colour under clear pixels:
left, R = brightness, G and B = which way the leaf faces (across, up the card); right, white where there is a leaf.
Cells of a square (u, v from the bottom left): a conifer's bough fills the left half, 1 wide by 2 tall; broad leaves the
top right quarter, a bush's the bottom right. Stems enter at the middle of a cell's bottom edge.
"""
import bpy, math, os, random, tempfile
import numpy as np
from mathutils import Matrix, Quaternion, Vector, noise

SIZE = 1024
PAD = 0.012
#        u0   v0   u1   v1   (bottom left origin)
CELLS = {"bough": (0.0, 0.0, 0.5, 1.0), "spray": (0.5, 0.5, 1.0, 1.0), "bush": (0.5, 0.0, 1.0, 0.5)}
UP = Vector((0, 0, 1))


# ------------------------------------------------------------------ the picture

class Twig:
    """Flat geometry in the picture's plane: x across, y up the card, z toward the eye. Colour = (tone, nx, ny)."""

    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def tri(self, pts, faces, cols):
        o = len(self.v)
        self.v += pts
        self.c += cols
        self.f += [tuple(o + i for i in t) for t in faces]

    def needle(self, p, ang, length, wide, tone, z):
        d = (math.cos(ang), math.sin(ang))
        s = (-d[1] * wide, d[0] * wide)
        x, y = p
        ex, ey = x + d[0] * length, y + d[1] * length
        mx, my = x + d[0] * length * 0.55, y + d[1] * length * 0.55
        nx, ny = s[0] / wide * 0.6, s[1] / wide * 0.6
        # Two halves facing apart, so a needle has a lit side and a dark one; paler at the tip.
        for k in (1, -1):
            col = lambda t: (t, 0.5 + 0.5 * nx * k, 0.5 + 0.5 * ny * k)
            self.tri([(x, y, z), (x + s[0] * k, y + s[1] * k, z), (mx + s[0] * k, my + s[1] * k, z + 0.01), (ex, ey, z), (mx, my, z + 0.014)],
                     [(0, 1, 2, 4), (4, 2, 3)], [col(tone * 0.7), col(tone * 0.75), col(tone), col(tone * 1.25), col(tone * 1.1)])

    def stem(self, pts, r0, r1, tone, z):
        for i in range(len(pts) - 1):
            a, b = Vector(pts[i]), Vector(pts[i + 1])
            d = (b - a).normalized()
            s = Vector((-d.y, d.x))
            n = len(pts) - 1
            ra, rb = r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n
            self.tri([(*(a - s * ra), z), (*a, z + ra), (*(a + s * ra), z), (*(b - s * rb), z), (*b, z + rb), (*(b + s * rb), z)],
                     [(0, 3, 4, 1), (1, 4, 5, 2)],
                     [(tone, 0.5 - 0.4 * s.x, 0.5 - 0.4 * s.y), (tone * 1.2, 0.5, 0.5), (tone, 0.5 + 0.4 * s.x, 0.5 + 0.4 * s.y)] * 2)

    def leaf(self, p, ang, length, wide, tone, z, tilt, fold, shape):
        """One leaf, folded along its midrib and tilted a little its own way. `shape`: half width along it."""
        d, s = Vector((math.cos(ang), math.sin(ang))), Vector((-math.sin(ang), math.cos(ang)))
        n = len(shape) - 1
        b = Vector(p)
        pts, cols, faces = [], [], []
        for i, w in enumerate(shape):
            f = i / n
            c = b + d * length * f
            for k in (-1, 0, 1):
                q = c + s * (k * w * wide)
                pts.append((q.x, q.y, z + (0.0 if k == 0 else fold * w * wide) + 0.02 * math.sin(f * 3.1)))
                nv = Vector(tilt) + s * (-k * fold * 0.9) + d * (f - 0.5) * 0.35
                t = tone * (1.16 if k == 0 else 0.92 + 0.1 * f)
                cols.append((t, min(1, max(0, 0.5 + 0.5 * nv.x)), min(1, max(0, 0.5 + 0.5 * nv.y))))
        for i in range(n):
            o = i * 3
            faces += [(o, o + 3, o + 4, o + 1), (o + 1, o + 4, o + 5, o + 2)]
        self.tri(pts, faces, cols)


def bough(rnd):
    """A spruce's branch from above: a stem, shoots off both sides, and needles all along every one."""
    T = Twig()

    def shoot(a, ang, length, r, z, depth):
        n = max(3, int(length / 0.05))
        pts, d = [Vector(a)], ang
        for i in range(n):
            d += rnd.uniform(-0.05, 0.05) - (ang - math.pi / 2) * 0.035          # shoots sweep round toward the tip
            pts.append(pts[-1] + Vector((math.cos(d), math.sin(d))) * length / n)
        T.stem(pts, r, r * 0.4, 0.20, z)
        step = 0.0085
        for i in range(int(length / step)):
            t = i * step / length * n
            k = min(n - 1, int(t))
            p = pts[k].lerp(pts[k + 1], t - k)
            g = pts[k + 1] - pts[k]
            g = math.atan2(g.y, g.x)
            end = min(1.0, (1 - i * step / length) * 5 + 0.55)
            for side in (-1, 1):
                T.needle(p, g + side * rnd.uniform(0.55, 1.05), rnd.uniform(0.042, 0.062) * end, 0.0042, rnd.uniform(0.36, 0.60), z + rnd.uniform(-0.02, 0.02))
            if i % 2:
                T.needle(p, g + rnd.uniform(-0.45, 0.45), rnd.uniform(0.03, 0.05), 0.0042, rnd.uniform(0.5, 0.72), z + 0.03)
        return pts

    main = shoot((0.5, 0.0), math.pi / 2, 1.90, 0.016, 0.1, 0)
    y = 0.10
    side = 1
    while y < 1.80:
        f = y / 1.9
        L = 0.46 * min(1, 0.55 + f * 2.2) * (1 - f) ** 0.62 * rnd.uniform(0.82, 1.1) + 0.05
        k = min(len(main) - 2, int(f * (len(main) - 1)))
        ang = math.pi / 2 + side * rnd.uniform(0.80, 1.02)
        pts = shoot(main[k], ang, L, 0.008, 0.06 + rnd.uniform(-0.04, 0.04), 1)
        if L > 0.2:                                                               # and small ones off those
            for j in range(int(L / 0.085)):
                q = pts[min(len(pts) - 1, 2 + int((j + 0.5) * 0.085 / L * len(pts)))]
                shoot(q, ang + (1 if j % 2 else -1) * rnd.uniform(0.6, 0.85), rnd.uniform(0.07, 0.13) * (1 - 0.4 * f), 0.004, rnd.uniform(-0.04, 0.04), 2)
        side = -side
        y += rnd.uniform(0.042, 0.062)
    return T


OVAL = [0.04, 0.62, 0.95, 1.0, 0.80, 0.42, 0.0]
ROUND = [0.05, 0.75, 1.0, 0.95, 0.62, 0.0]


def spray(rnd, bush=False):
    """The end of a branch: twigs forking off a stem, a leaf at every joint."""
    T = Twig()
    L0, shape = (0.086, ROUND) if bush else (0.102, OVAL)

    def leaf(p, ang, z):
        q = Vector((math.cos(ang), math.sin(ang)))
        T.stem([p, p + q * 0.02], 0.002, 0.002, 0.3, z)
        n = rnd.uniform(0.72, 1.12)
        T.leaf(p + q * 0.016, ang, L0 * n, L0 * n * (0.36 if bush else 0.31), rnd.uniform(0.34, 0.62), z, (rnd.uniform(-0.45, 0.45), rnd.uniform(-0.45, 0.45)), rnd.uniform(0.15, 0.5), shape)

    def twig(a, ang, length, r, depth, z):
        n = max(3, int(length / 0.045))
        p, d = Vector(a), ang
        pts = [p.copy()]
        for i in range(n):
            d += rnd.uniform(-0.16, 0.16)
            q = p + Vector((math.cos(d), math.sin(d))) * length / n
            if not (0.16 < q.x < 0.84 and q.y < 0.84):                            # every leaf stays whole
                break
            p = q
            pts.append(p.copy())
            s = 1 if i % 2 else -1
            if depth or i > n * 0.25:
                for side in (s, -s) if depth and rnd.random() < 0.25 else (s,):
                    leaf(p, d + side * rnd.uniform(0.6, 1.2), z + rnd.uniform(-0.04, 0.10))
            if depth < 2 and 1 <= i < n - 1 and (i % 3 == 0 if depth else i % 4 != 3):
                twig(p, d + s * rnd.uniform(0.65, 1.05), length * (0.50 if depth == 0 else 0.42) * rnd.uniform(0.8, 1.15), r * 0.55, depth + 1, z + rnd.uniform(-0.05, 0.05))
        if depth:
            leaf(p, d, z + 0.08)
        if len(pts) > 1:
            T.stem(pts, r, r * 0.4, 0.2, z - 0.01)

    twig((0.5, 0.0), math.pi / 2, 0.80, 0.011, 0, 0.0)
    if bush:
        twig((0.5, 0.0), math.pi / 2 + 0.6, 0.55, 0.008, 1, -0.05)
        twig((0.5, 0.0), math.pi / 2 - 0.6, 0.55, 0.008, 1, -0.05)
    return T


def render_cell(T, w, h):
    """Colour and coverage of a twig over a w x h picture whose width is one unit. Rows run upward."""
    sc = bpy.data.scenes.new("foliage")
    me = bpy.data.meshes.new("twig")
    me.from_pydata(T.v, [], T.f)
    a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.hstack([np.array(T.c, dtype=np.float32), np.ones((len(T.c), 1), dtype=np.float32)]).ravel())
    ob = bpy.data.objects.new("twig", me)
    sc.collection.objects.link(ob)
    m = bpy.data.materials.new("twig")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    col = nt.nodes.new("ShaderNodeVertexColor"); col.layer_name = "Col"
    sep, com = nt.nodes.new("ShaderNodeSeparateColor"), nt.nodes.new("ShaderNodeCombineColor")
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion"); ao.inputs["Distance"].default_value = 0.09; ao.samples = 8
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
    em, out = nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeOutputMaterial")
    L = nt.links.new
    L(col.outputs["Color"], sep.inputs[0]); L(sep.outputs[0], mul.inputs[0]); L(ao.outputs["AO"], mul.inputs[1])
    L(mul.outputs[0], com.inputs[0]); L(sep.outputs[1], com.inputs[1]); L(sep.outputs[2], com.inputs[2])
    L(com.outputs[0], em.inputs["Color"]); L(em.outputs[0], out.inputs["Surface"])
    me.materials.append(m)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(1.0, h / w)
    cam.location = (0.5, h / w / 2, 5)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = 48, False, 0
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Raw"
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_depth = "32"
    sc.render.image_settings.color_mode = "RGBA"
    path = os.path.join(tempfile.mkdtemp(), "cell.exr")
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=sc.name)
    im = bpy.data.images.load(path)
    px = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    alpha = px[..., 3:4]
    rgb = np.where(alpha > 1e-3, px[..., :3] / np.maximum(alpha, 1e-3), 0)   # EXR holds it premultiplied
    bpy.data.images.remove(im)
    bpy.data.scenes.remove(sc)
    for d, c in ((me, bpy.data.meshes), (m, bpy.data.materials)):
        c.remove(d)
    return rgb, alpha[..., 0]


def spread(rgb, a):
    """Fill what lies between the leaves with the colour of the nearest leaf, so edges never blend toward black."""
    c, w = rgb * a[..., None], a.copy()
    out, done = rgb.copy(), a > 0.35
    mean = (c.sum((0, 1)) / max(1e-6, w.sum()))
    cur_c, cur_w, r = c, w, 1
    for _ in range(7):
        for ax in (0, 1):
            cur_c = cur_c + np.roll(cur_c, r, ax) + np.roll(cur_c, -r, ax)
            cur_w = cur_w + np.roll(cur_w, r, ax) + np.roll(cur_w, -r, ax)
        fill = ~done & (cur_w > 1e-3)
        out[fill] = cur_c[fill] / cur_w[fill][:, None]
        done |= fill
        r *= 2
    out[~done] = mean
    return out


def picture(preview=None):
    """Render the cells and lay them out. Returns the Blender image (2 SIZE x SIZE)."""
    full = np.zeros((SIZE, SIZE * 2, 4), dtype=np.float32)
    full[..., 3] = 1
    for name, T in (("bough", bough(random.Random(11))), ("spray", spray(random.Random(8))), ("bush", spray(random.Random(31), True))):
        u0, v0, u1, v1 = CELLS[name]
        w, h = round((u1 - u0) * SIZE), round((v1 - v0) * SIZE)
        rgb, a = render_cell(T, w, h)
        a[-3:, :] = a[:, :3] = a[:, -3:] = 0
        tone = rgb[..., 0]
        mid = (tone * a).sum() / a.sum()
        rgb[..., 0] = tone * 0.5 / mid                                             # brightness averages to a half
        print("CELL", name, len(T.f), "faces, covers", round(float((a > 0.5).mean()), 2))
        x, y = round(u0 * SIZE), round(v0 * SIZE)
        full[y:y + h, x:x + w, :3] = np.clip(spread(rgb, a), 0, 1)
        full[y:y + h, SIZE + x:SIZE + x + w, :3] = a[..., None]
    im = bpy.data.images.new("foliage", SIZE * 2, SIZE, alpha=False)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.clip(full, 0, 1).ravel())
    im.update()
    im.pack()
    if preview:
        im.filepath_raw = os.path.join(preview, "foliage.png")
        im.file_format = "PNG"
        im.save()
    return im


def material(image):
    m = bpy.data.materials.new("foliage")
    m.use_nodes = True
    nt = m.node_tree
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = image
    nt.links.new(t.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return m


# ------------------------------------------------------------------ meshes

class Mesh:
    """Triangles with a normal and a colour per vertex, and for cards a place in the picture."""

    def __init__(self):
        self.v, self.n, self.c, self.uv, self.f = [], [], [], [], []

    def build(self, name, mat):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", [x for c in self.c for x in (*c, 1.0)])
        me.color_attributes.active_color = a
        if self.uv:
            uv = me.uv_layers.new(name="UVMap")
            uv.data.foreach_set("uv", [x for lp in me.loops for x in self.uv[lp.vertex_index]])
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.normals_split_custom_set_from_vertices([tuple(Vector(n).normalized()) for n in self.n])
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob

    def tube(self, pts, radii, segs, color, flare=0.0, seed=0.0):
        """A branch through `pts`. `color(p, t)`; `flare`: the first ring grows roots."""
        x = (pts[1] - pts[0]).normalized().orthogonal().normalized()
        o = len(self.v)
        n = len(pts)
        for i, p in enumerate(pts):
            d = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
            x = (x - d * x.dot(d)).normalized()
            y = d.cross(x)
            for k in range(segs):
                a = k / segs * math.tau
                u = x * math.cos(a) + y * math.sin(a)
                r = radii[i]
                if flare and i < 3:
                    r *= 1 + flare * (1, 0.35, 0.08)[i] * (0.65 + 0.6 * noise.noise(Vector((math.cos(a) * 1.7, math.sin(a) * 1.7, seed))) + 0.35 * math.cos(a * 4 + seed))
                self.v.append(p + u * r)
                self.n.append(u)
                self.c.append(color(p + u * r, i / (n - 1)))
        for i in range(n - 1):
            for k in range(segs):
                a, b = o + i * segs + k, o + i * segs + (k + 1) % segs
                self.f += [(a, b, b + segs), (a, b + segs, a + segs)]

    def card(self, cell, root, d, face, length, width, droop, normal, light, tones, rows=2, cols=2, fold=0.0, mirror=False, curl=0.0):
        """A bent card of the picture: from `root` along `d`, its front toward `face`. `droop` bends it down along its length,
        `fold` drops its sides, `normal(p)` is how it takes light, `light(f, p)` 0 deep in the tree .. 1 at a sunlit tip."""
        u0, v0, u1, v1 = CELLS[cell]
        u0, u1, v1 = u0 + PAD, u1 - PAD, v1 - PAD
        side = d.cross(face).normalized()
        face = side.cross(d).normalized()
        o = len(self.v)
        for i in range(rows + 1):
            f = i / rows
            c = root + d * (length * f) - UP * (droop * f * f) + face * (curl * math.sin(f * math.pi))
            for j in range(cols + 1):
                s = j / cols * 2 - 1
                p = c + side * (s * width / 2) - face * (abs(s) * fold * width / 2)
                self.v.append(p)
                self.n.append(normal(p))
                k = max(0, min(1, light(f, p)))
                self.c.append(tuple(tones[0].lerp(tones[1], k) * (0.66 + 0.34 * min(1, k + 0.2))))
                su = (1 - s if mirror else 1 + s) / 2
                self.uv.append((u0 + (u1 - u0) * su, v0 + (v1 - v0) * f))
        w = cols + 1
        for i in range(rows):
            for j in range(cols):
                a = o + i * w + j
                if j < cols / 2:
                    self.f += [(a, a + 1, a + w + 1), (a, a + w + 1, a + w)]
                else:
                    self.f += [(a, a + 1, a + w), (a + 1, a + w + 1, a + w)]


def bark(lin, c0, c1, seed):
    a, b = lin(c0), lin(c1)
    return lambda p, t: tuple(a.lerp(b, 0.5 + 0.5 * noise.noise(Vector((p.x * 9, p.y * 9, p.z * 2.5 + seed)))))


def along(pts, t):
    x = max(0.0, min(0.9999, t)) * (len(pts) - 1)
    k = int(x)
    return pts[k].lerp(pts[k + 1], x - k), (pts[k + 1] - pts[k]).normalized()


def grow(rnd, a, d, length, n, up, wobble):
    """A branch's line: starts along `d`, bends toward the light by `up`, wanders by `wobble`."""
    pts, d = [a.copy()], d.normalized()
    for _ in range(n):
        d = (d + UP * up / n + Vector([rnd.gauss(0, wobble) for _ in range(3)])).normalized()
        pts.append(pts[-1] + d * length / n)
    return pts


# ------------------------------------------------------------------ the plants

def pine(name, seed, detail, lin, keep):
    rnd = random.Random(seed)
    H = 8.2 + rnd.random() * 2.2
    wood, leaf = Mesh(), Mesh()
    lean = Vector((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), 0))
    line = [Vector((0, 0, -0.15)), Vector((0, 0, 0.12)), Vector((0, 0, 0.5))] + [Vector((0, 0, 0.5 + (H - 0.5) * k / 5)) + lean * math.sin(k / 5 * 3.1) for k in range(1, 6)]
    R = 0.17
    paint = bark(lin, 0x43371b, 0x6c582d, seed)
    pick = range(len(line)) if detail else (1, 4, 7)
    wood.tube([line[i] for i in pick], [[R, R, R * 0.88, R * 0.74, R * 0.56, R * 0.38, R * 0.2, 0.008][i] for i in pick], 8 if detail else 4, paint, 0.9 if detail else 0.0, seed)
    tones = lin(0x2c4130), lin(0x71905f)
    whorls = 23
    z0 = 1.25 + rnd.random() * 0.45
    turn = 0.0
    for i in range(whorls):
        f = i / (whorls - 1)
        z = z0 + (H - 0.55 - z0) * f ** 0.95
        n = 7 - round(2.6 * f)
        reach = (2.25 * (1 - f) ** 0.8 + 0.42) * (0.82 + 0.18 * min(1, f * 7))
        turn += 2.4
        for k in range(n):
            a = turn + (k + rnd.uniform(-0.3, 0.3)) / n * math.tau
            r = reach * rnd.uniform(0.70, 1.15)
            # Low boughs hang and turn up at the tip, high ones reach up.
            pitch = -0.30 + 0.95 * f + rnd.uniform(-0.10, 0.10)
            d = Vector((math.cos(a) * math.cos(pitch), math.sin(a) * math.cos(pitch), math.sin(pitch)))
            zz = z + rnd.uniform(-0.14, 0.14)
            root = along(line[2:], (zz - 0.5) / (H - 0.5))[0]
            roll = rnd.uniform(-0.45, 0.45)
            mirror = rnd.random() < 0.5
            skip = not detail and (i % 2 == 1 or k % 4 == 3)
            hang = rnd.random()
            if skip:
                continue
            side = d.cross(UP).normalized()
            face = (side.cross(d) + side * roll).normalized()
            hub = Vector((0, 0, zz - 0.7 - 0.5 * (1 - f)))
            normal = lambda p: (p - hub).normalized() * 0.75 + UP * 0.45
            lit = 0.26 + 0.26 * f + rnd.uniform(-0.07, 0.07)
            light = lambda t, p: lit - 0.26 + 0.62 * t
            wide = r * (0.56 if detail else 0.95) + 0.12
            leaf.card("bough", root, d, face, r, wide, r * (0.20 - 0.26 * f), normal, light, tones, 3 if detail else 1, 2, 0.42, mirror, -0.07 * r)
            # What hangs under a bough: the same again, shorter, on its edge.
            if detail and hang < 0.62 and k % 2 == 0 and f < 0.8:
                e = (face * 0.35 + side * (1 if hang < 0.31 else -1)).normalized()
                leaf.card("bough", root + d * r * 0.10 - UP * 0.04, (d - UP * 0.22).normalized(), e, r * 0.8, wide * 0.8, r * 0.16, normal,
                          lambda t, p: lit - 0.34 + 0.5 * t, tones, 2, 2, 0.2, not mirror)
    top = along(line, 1.0)[0]
    for k in range(3 if detail else 2):                                               # the leader
        a = k / 3 * math.tau
        leaf.card("bough", top - UP * 0.75, UP, Vector((math.cos(a), math.sin(a), 0)), 1.05, 0.42, 0.0, lambda p: Vector((p.x, p.y, 0.4)) + UP * 0.3, lambda t, p: 0.6 + 0.2 * t, tones, 1, 2, 0.5)
    keep(wood, name)
    keep(leaf, name + "_leaf")


def broadleaf(name, seed, detail, lin, keep, height=6.2, tone=(0x35491f, 0x8da257), bole_r=0.21, spread_k=1.0):
    rnd = random.Random(seed)
    H = height + rnd.random() * 1.2
    wood, leaf = Mesh(), Mesh()
    paint = bark(lin, 0x43371c, 0x6e5b30, seed)
    bole = [Vector((0, 0, -0.15)), Vector((0, 0, 0.10))] + grow(rnd, Vector((0, 0, 0.45)), Vector((rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1), 1)), H * 0.72, 6, 0.3, 0.07)
    R = bole_r
    n = len(bole)
    radii = [R, R, R * 0.9] + [R * (0.86 - 0.72 * k / (n - 3)) for k in range(1, n - 2)]
    pick = range(n) if detail else (1, 4, n - 1)
    wood.tube([bole[i] for i in pick], [radii[i] for i in pick], 9 if detail else 5, paint, 1.0 if detail else 0.0, seed)
    tones = lin(tone[0]), lin(tone[1])
    cards = []                                                                        # (where, which way, size)
    limbs = 9
    for k in range(limbs):
        t = 0.36 + 0.62 * k / (limbs - 1)
        a, _ = along(bole[2:], t)
        az = k * 2.4 + rnd.uniform(-0.35, 0.35) + seed
        el = 0.35 + 0.75 * (k / (limbs - 1)) + rnd.uniform(-0.12, 0.12)
        L = (2.35 - 0.95 * (k / (limbs - 1))) * rnd.uniform(0.82, 1.12) * spread_k
        d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
        limb = grow(rnd, a, d, L, 5, 0.45, 0.10)
        r0 = 0.085 - 0.045 * k / limbs
        if detail:
            wood.tube(limb, [r0 * (1 - 0.8 * i / 5) for i in range(6)], 6, paint, 0, seed + k)
        elif k < 7:
            wood.tube([limb[0], limb[3], limb[5]], [r0, r0 * 0.6, r0 * 0.2], 3, paint, 0, seed + k)
        for j in range(5):
            b, e = along(limb, 0.34 + 0.16 * j)
            out = Quaternion(e, j * 2.4 + rnd.uniform(-0.4, 0.4)) @ e.orthogonal().normalized()
            d2 = (e * 0.75 + out * 0.95 + UP * 0.12).normalized()
            sub = grow(rnd, b, d2, L * rnd.uniform(0.30, 0.46), 3, 0.25, 0.14)
            if detail:
                wood.tube(sub, [0.026, 0.02, 0.014, 0.006], 3, paint, 0, seed + j)
            for q in (0.30, 0.65, 0.98):
                c, g = along(sub, q)
                cards.append((c, g, rnd.uniform(0.80, 1.15)))
                if q > 0.5 and (j + (q > 0.9)) % 2:
                    cards.append((c, (g + Vector([rnd.uniform(-1, 1) for _ in range(3)])).normalized(), rnd.uniform(0.7, 1.0)))
        c, g = along(limb, 0.99)
        cards += [(c, (g + Vector([rnd.uniform(-0.7, 0.7) for _ in range(3)])).normalized(), 1.0) for _ in range(3)]
    for _ in range(4):
        cards.append((bole[-1], (UP + Vector([rnd.uniform(-0.8, 0.8) for _ in range(3)])).normalized(), 1.05))
    foliage(leaf, cards, "spray", tones, rnd, detail, 4, 1.0)
    keep(wood, name)
    keep(leaf, name + "_leaf")


def olive(name, seed, detail, lin, keep):
    """Low, wide and silver-grey on a thick twisted bole."""
    broadleaf(name, seed, detail, lin, keep, height=3.6, tone=(0x4a5540, 0xa9b494), bole_r=0.3, spread_k=0.92)


def cypress(name, seed, detail, lin, keep):
    """A tall dark flame: short boughs held tight against the bole, all pointing up."""
    rnd = random.Random(seed)
    H = 8.5 + rnd.random() * 2.5
    wood, leaf = Mesh(), Mesh()
    line = [Vector((0, 0, -0.15)), Vector((0, 0, 0.12)), Vector((0, 0, 0.5))] + [Vector((rnd.uniform(-0.04, 0.04), rnd.uniform(-0.04, 0.04), 0.5 + (H - 0.9) * k / 4)) for k in range(1, 5)]
    pick = range(7) if detail else (1, 4, 6)
    wood.tube([line[i] for i in pick], [[0.17, 0.17, 0.15, 0.12, 0.09, 0.05, 0.01][i] for i in pick], 8 if detail else 4, bark(lin, 0x4a3b2a, 0x75624a, seed), 0.6 if detail else 0.0, seed)
    tones = lin(0x1f3022), lin(0x56704a)
    rows = 26
    for i in range(rows):
        f = i / (rows - 1)
        z = 0.35 + (H - 1.5) * f
        girth = 0.62 * (0.55 + 0.45 * min(1, f * 4)) * (1 - f ** 2.2) + 0.12                   # widest a third of the way up
        for k in range(6):
            a = i * 2.4 + (k + rnd.uniform(-0.25, 0.25)) / 6 * math.tau
            el = 1.22 + rnd.uniform(-0.08, 0.1)
            flat = Vector((math.cos(a), math.sin(a), 0))
            d = (flat * math.cos(el) + UP * math.sin(el)).normalized()
            L = rnd.uniform(1.15, 1.55) * (1 - 0.35 * f)
            lit, mirror = 0.2 + 0.25 * f + rnd.uniform(-0.1, 0.12), rnd.random() < 0.5
            if not detail and (i % 3 or k % 2):
                continue
            root = flat * girth * 0.55 + UP * z
            leaf.card("bough", root, d, flat, L * (1 if detail else 1.5), L * (0.5 if detail else 0.95), -0.05, lambda p: Vector((p.x, p.y, 0.12)), lambda t, p: lit + 0.4 * t, tones, 2 if detail else 1, 2, 0.5, mirror)
    top = Vector((0, 0, H - 1.25))
    for k in range(3 if detail else 2):
        a = k / 3 * math.tau
        leaf.card("bough", top, UP, Vector((math.cos(a), math.sin(a), 0)), 1.3, 0.5, 0.0, lambda p: Vector((p.x, p.y, 0.4)), lambda t, p: 0.5 + 0.2 * t, tones, 1, 2, 0.5)
    keep(wood, name)
    keep(leaf, name + "_leaf")


def palm(name, seed, detail, lin, keep):
    """A date palm: a leaning bole ringed with the stubs of old fronds, and a crown of feathers. One mesh, no picture:
    every leaflet is a blade of its own (the light version has whole fronds as folded strips)."""
    rnd = random.Random(seed)
    H = 6.4 + rnd.random() * 2.4
    m = Mesh()
    az = rnd.random() * math.tau
    lean = Vector((math.cos(az), math.sin(az), 0)) * rnd.uniform(0.5, 1.2)
    n = 22 if detail else 4
    pts = [Vector((0, 0, -0.2))] + [lean * (k / n) ** 1.8 + UP * (H * k / n) for k in range(1, n + 1)]
    # Rings: each one flares, like the cut ends of the fronds that grew there.
    radii = [0.27] + [(0.2 + 0.05 * (1 - k / n)) * (1.0 + (0.16 if detail and k % 2 else 0)) for k in range(1, n + 1)]
    m.tube(pts, radii, 10 if detail else 5, bark(lin, 0x6a563c, 0xa08a66, seed), 0.5 if detail else 0.0, seed)
    top = pts[-1]
    dark, pale, dead, rib = lin(0x3e5226), lin(0x93a45a), lin(0xa58a55), lin(0x9a8a50)

    def both(a, b, c, nv, col):
        o = len(m.v)
        for q, t in ((a, 0.75), (b, 0.9), (c, 1.15)):
            for s in (1, -1):
                m.v.append(q); m.n.append((nv * s + UP * 0.5).normalized()); m.c.append(tuple(col * t))
        m.f.append((o, o + 2, o + 4)); m.f.append((o + 1, o + 5, o + 3))

    fronds = 34
    for k in range(fronds):
        f = k / (fronds - 1)                                                         # 0 the oldest, hanging; 1 the newest, upright
        a = k * 2.39996 + rnd.uniform(-0.2, 0.2)
        el = -0.75 + 2.0 * f + rnd.uniform(-0.12, 0.12)
        L = rnd.uniform(2.5, 3.1) * (0.82 + 0.18 * min(1, f * 4))
        old = f < 0.12
        tone = dead if old else dark.lerp(pale, 0.15 + 0.7 * f * rnd.uniform(0.7, 1.1))
        if not detail and k % 2:
            continue
        flat = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-flat.y, flat.x, 0))
        bend, N = rnd.uniform(0.9, 1.35), 9 if detail else 4
        line, p = [top.copy()], top.copy()
        for i in range(N):
            e = max(-1.35, el - bend * ((i + 0.5) / N) ** 1.4)
            p = p + (flat * math.cos(e) + UP * math.sin(e)) * (L / N)
            line.append(p.copy())
        if detail:
            m.tube(line, [0.035 * (1 - 0.85 * i / N) for i in range(N + 1)], 3, lambda q, t: tuple(rib * (0.8 + 0.3 * t)))
            for i in range(30):
                t = 0.14 + 0.85 * i / 29
                q, g = along(line, t)
                up = side.cross(g).normalized()
                if up.z < 0:
                    up = -up
                ll = 0.62 * math.sin(min(1, t * 1.25 + 0.12) * math.pi * 0.86) ** 0.7 + 0.1
                for s in (1, -1):
                    out = (side * s * 0.82 + g * 0.62 + up * 0.28).normalized()
                    tip = q + out * ll * rnd.uniform(0.85, 1.12) - UP * ll * 0.22
                    both(q - g * 0.028, q + g * 0.028, tip, (out.cross(g) * s).normalized(), tone * rnd.uniform(0.85, 1.12))
        else:
            for i in range(N):
                w0, w1 = [0.5 * math.sin(min(1, x * 1.1 + 0.1) * math.pi * 0.9) + 0.04 for x in (i / N, (i + 1) / N)]
                for s in (1, -1):
                    a0, a1 = line[i], line[i + 1]
                    b0, b1 = a0 + side * s * w0 - UP * w0 * 0.25, a1 + side * s * w1 - UP * w1 * 0.25
                    both(a0, b0, a1, UP, tone * 0.8); both(b0, b1, a1, UP, tone * 0.8)
    if detail:                                                                       # dates, hanging under the crown
        for k in range(5):
            a = k * 1.3 + seed
            c = top + Vector((math.cos(a) * 0.4, math.sin(a) * 0.4, -0.45))
            m.tube([top, top + Vector((math.cos(a) * 0.34, math.sin(a) * 0.34, 0.02)), c + UP * 0.12, c, c - UP * 0.32], [0.02, 0.02, 0.07, 0.13, 0.04], 6, lambda q, t: tuple(lin(0x8a5524) * (0.8 + 0.4 * t)))
    keep(m, name)


def foliage(leaf, cards, cell, tones, rnd, detail, every, size):
    """Cards on a round crown. The light version keeps one in `every`, larger."""
    lo, hi = min(c.z for c, *_ in cards), max(c.z for c, *_ in cards)
    mid = sum((c for c, *_ in cards), Vector()) / len(cards)
    hub = Vector((mid.x, mid.y, lo + (hi - lo) * 0.30))
    far = max((c - mid).length for c, *_ in cards)
    for i, (c, g, s) in enumerate(cards):
        spin, mirror, jit = [rnd.uniform(-1, 1) for _ in range(3)], rnd.random() < 0.5, rnd.uniform(-0.08, 0.08)
        if not detail and i % every:
            continue
        s *= size * (1.0 if detail else 1.75)
        out = (c - hub).normalized()
        face = (UP * 0.55 + out * 0.45 + Vector(spin) * 0.75).normalized()
        if abs(face.dot(g)) > 0.93:
            face = g.orthogonal()
        depth = min(1, (c - mid).length / far)
        up = (c.z - lo) / max(0.01, hi - lo)
        lit = 0.02 + 0.34 * up + 0.42 * depth + jit
        root = c - g * s * (0.18 if detail else 0.35)
        leaf.card(cell, root, g, face, s, s * 1.02, s * 0.16, lambda p: (p - hub).normalized() * 0.85 + face * 0.25 * (1 if face.dot(out) > 0 else -1) + UP * 0.12,
                  lambda t, p: lit - 0.06 + 0.16 * t, tones, 2 if detail else 1, 2 if detail else 1, 0.22 if detail else 0, mirror)


def bush(name, seed, detail, lin, keep):
    rnd = random.Random(seed)
    wood, leaf = Mesh(), Mesh()
    paint = bark(lin, 0x43371c, 0x6a5730, seed)
    cards = []
    for k in range(11):
        a = k * 2.4 + rnd.uniform(-0.3, 0.3)
        el = rnd.uniform(0.35, 1.25)
        d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)))
        st = grow(rnd, Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, -0.04)), d, rnd.uniform(0.42, 0.66), 3, 0.3, 0.12)
        if detail or k % 4 == 0:
            wood.tube(st if detail else [st[0], st[3]], [0.013, 0.010, 0.007, 0.004] if detail else [0.013, 0.004], 4 if detail else 3, paint, 0, seed)
        for q in (0.35, 0.6, 0.8, 0.98):
            c, g = along(st, q)
            c.z = max(0.08, c.z)
            cards.append((c, (g + Vector([rnd.uniform(-0.8, 0.8), rnd.uniform(-0.8, 0.8), rnd.uniform(-0.2, 0.6)])).normalized(), rnd.uniform(0.8, 1.15)))
    foliage(leaf, cards, "bush", (lin(0x35491f), lin(0x8ca058)), rnd, detail, 3, 0.44)
    keep(wood, name)
    keep(leaf, name + "_leaf")
