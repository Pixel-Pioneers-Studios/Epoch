"""Evens out MakeHuman's CC0 skin textures so the game can lay any skin tone over them: skin_<who>.jpg.

    blender -b --factory-startup -P art/makehuman/skins.py -- <who>=<diffuse.png> ...

Each channel is divided by its average over the face and chest, which is stored as MID (build_people.SKIN_MID).
"""
import bpy, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
MID, SIZE = 0.5, 2048
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)
d = np.load(os.path.join(HERE, "body.npz"))
for a in sys.argv[sys.argv.index("--") + 1:]:
    who, path = a.split("=", 1)
    im = bpy.data.images.load(path)
    im.scale(SIZE, SIZE)
    px = np.array(im.pixels[:], np.float32).reshape(SIZE, SIZE, 4)[..., :3]
    px = lin(px)
    i = np.unique(d["ft"][np.isin(d["f"], np.concatenate([d["wi:head"], d["wi:spine02"]])).all(1) & (d["g"] == list(d["gnames"]).index("body"))])
    uv = (d["vt"][i] * (SIZE - 1)).astype(int)
    mid = np.median(px[uv[:, 1], uv[:, 0]], 0)
    print("SKIN", who, "average", mid)
    px = enc(np.clip(px / mid * MID, 0, 1))
    out = bpy.data.images.new("o", SIZE, SIZE)
    out.pixels.foreach_set(np.concatenate([px, np.ones((SIZE, SIZE, 1))], 2).astype(np.float32).ravel())
    out.filepath_raw = os.path.join(HERE, f"skin_{who}.jpg"); out.file_format = "JPEG"
    bpy.context.scene.render.image_settings.quality = 88
    out.save(quality=88)
    print(os.path.getsize(out.filepath_raw) // 1024, "KB")
