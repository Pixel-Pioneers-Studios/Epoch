"""Packs the parts of MakeHuman that Epoch's people use into body.npz (base mesh, the shapes named in people.py, weights).

    python3 -m venv / any python with numpy, or:  blender -b --factory-startup -P art/makehuman/pack.py -- <makehuman/data>

Only data is read, all of it CC0 (see README.md here); none of MakeHuman's code is used. Run it again after naming a new
shape in people.py. Get the data from https://github.com/makehumancommunity/makehuman (folder makehuman/data).
"""
import os, sys, json
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from people import PEOPLE, expand

data = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else sys.argv[1]
V, VT, F, FT, G, names, g = [], [], [], [], [], [], 0
for line in open(os.path.join(data, "3dobjs/base.obj")):
    t = line.split()
    if not t: continue
    if t[0] == "v": V.append([float(x) for x in t[1:4]])
    elif t[0] == "vt": VT.append([float(x) for x in t[1:3]])
    elif t[0] == "g":
        if t[1] not in names: names.append(t[1])
        g = names.index(t[1])
    elif t[0] == "f":
        q = [x.split("/") for x in t[1:5]]
        if len(q) == 3: q.append(q[0])
        F.append([int(x[0]) - 1 for x in q]); FT.append([int(x[1]) - 1 for x in q]); G.append(g)
out = dict(v=np.array(V, np.float32), vt=np.array(VT, np.float32), f=np.array(F, np.int32), ft=np.array(FT, np.int32),
           g=np.array(G, np.int16), gnames=np.array(names))

want = sorted({k for p in PEOPLE.values() for k in expand(p["shape"])})
for k in want:
    rows = np.array([[float(x) for x in l.split()] for l in open(os.path.join(data, "targets", k + ".target")) if l.strip() and l[0] != "#"])
    if not len(rows): continue
    out["ti:" + k], out["td:" + k] = rows[:, 0].astype(np.int32), rows[:, 1:].astype(np.float32)

w = json.load(open(os.path.join(data, "rigs/default_weights.mhw")))["weights"]
for k, v in w.items():
    a = np.array(v)
    out["wi:" + k], out["ww:" + k] = a[:, 0].astype(np.int32), a[:, 1].astype(np.float32)
sk = json.load(open(os.path.join(data, "rigs/default.mhskel")))
out["bones"] = np.array(json.dumps({k: [b["head"], b["tail"], b["parent"]] for k, b in sk["bones"].items()}))
out["joints"] = np.array(json.dumps(sk["joints"]))
np.savez_compressed(os.path.join(HERE, "body.npz"), **out)
print("PACKED", len(want), "shapes,", os.path.getsize(os.path.join(HERE, "body.npz")) // 1024, "KB")
