"""Who Epoch's people are, as MakeHuman shapes: {path under data/targets: how much}. `?-` means both the l- and r- one."""

M = "macrodetails/"


def expand(shape):
    out = {}
    for k, v in shape.items():
        for s in ("l-", "r-") if "?-" in k else ("",):
            out[k.replace("?-", s)] = v
    return out


def build(sex, race, muscle, weight, ideal):
    """Macro shapes. race: {name: share}; muscle and weight -1..1; ideal 0..1."""
    out = {f"{M}{r}-{sex}-young": w for r, w in race.items()}
    ms = {"averagemuscle": 1 - abs(muscle), "maxmuscle" if muscle > 0 else "minmuscle": abs(muscle)}
    ws = {"averageweight": 1 - abs(weight), "maxweight" if weight > 0 else "minweight": abs(weight)}
    for m, a in ms.items():
        for w, b in ws.items():
            if a * b < 0.01: continue
            if (m, w) != ("averagemuscle", "averageweight"):
                out[f"{M}universal-{sex}-young-{m}-{w}"] = a * b
            out[f"{M}proportions/{sex}-young-{m}-{w}-idealproportions"] = a * b * ideal
    return out


OPEN = {"eyes/?-eye-height1-incr": 0.45, "eyes/?-eye-height2-incr": 0.45, "eyes/?-eye-height3-incr": 0.45}    # awake


def strong(a):
    """Arms, chest and back of somebody who works with them."""
    return {"armslegs/?-upperarm-muscle-incr": a, "armslegs/?-upperarm-shoulder-muscle-incr": a * 0.6, "armslegs/?-lowerarm-muscle-incr": a,
            "armslegs/?-upperleg-muscle-incr": a * 0.6, "armslegs/?-lowerleg-muscle-incr": a * 0.6,
            "torso/torso-muscle-pectoral-incr": a * 0.8, "torso/torso-muscle-dorsi-incr": a * 0.6}


PEOPLE = {
    # a soldier of 2879: fit, square-jawed, worn
    "traveler": dict(shape={**build("male", {"caucasian": 0.8, "asian": 0.2}, 0.75, -0.05, 0.6),
                            "head/head-rectangular": 0.25, "cheek/?-cheek-bones-incr": 0.3, "head/head-fat-decr": 0.35, **strong(0.6), "chin/chin-width-incr": 0.2, **OPEN}),
    # people of the first epochs: lean and hard from walking, broad in the face and nose, heavy in the brow
    "tribe_m": dict(shape={**build("male", {"caucasian": 0.5, "asian": 0.25, "african": 0.25}, 0.9, -0.25, 0.5),
                           "nose/nose-scale-horiz-incr": 0.35, "eyebrows/eyebrows-trans-forward": 0.5, **OPEN,
                           "head/head-fat-decr": 0.5, **strong(0.8), "cheek/?-cheek-bones-incr": 0.5, "chin/chin-jaw-drop-incr": 0.1, "head/head-age-incr": 0.35}),
    # Sovereign's human form (PLAN.md section 4): built like the men of the tribe, so their clothes fit him, but too even in
    # the face: high cheekbones, a square jaw, nothing heavy in the brow, and no age on him at all. The same man in every age.
    "sovereign": dict(shape={**build("male", {"caucasian": 0.5, "asian": 0.25, "african": 0.25}, 0.9, -0.25, 0.5),
                             "head/head-rectangular": 0.45, "cheek/?-cheek-bones-incr": 0.8, "chin/chin-width-incr": 0.25, "head/head-fat-decr": 0.7,
                             "eyebrows/eyebrows-trans-forward": 0.1, **strong(0.8), **OPEN}),
    "tribe_f": dict(shape={**build("female", {"caucasian": 0.45, "asian": 0.3, "african": 0.25}, 0.4, -0.15, 0.5),
                           "nose/nose-scale-horiz-incr": 0.2, "cheek/?-cheek-bones-incr": 0.4, "head/head-fat-decr": 0.25, "head/head-age-incr": 0.15}),
}
