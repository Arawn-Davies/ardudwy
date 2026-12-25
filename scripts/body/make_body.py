"""
The player's body, one continuous surface from the jaw to the ankles, from MakeHuman's HM08 mesh (CC0).

    docker run --rm -v <makehuman checkout>/makehuman/data:/mh:ro -v $PWD:/w ardudwy-pipeline:latest \
        python /w/scripts/body/make_body.py /mh /w

writes src/npc/body.json (read by src/npc/body.ts). The head stays the painted one in portraits.json, which is the same
mesh smoothed once: the body's own neck runs into it point for point. For both sexes and the five builds:
  * the A-pose's arms brought down to hang and its elbows straightened, its legs brought under the hips;
  * scaled to the figure's joints (human.ts): sole 0, ankle, knee 0.45, hip 0.9, and the neck where the head has it;
  * the chest, seat and groin relaxed to a smooth form: it's what clothes are cut from, and is never seen bare;
  * how far each point goes with each joint (torso, head, upper arm, forearm, thigh, shin, foot).
Only one half is kept, and mirrored when read.
"""
import base64, json, sys
import numpy as np

MH, REPO = sys.argv[1].rstrip("/") + "/", sys.argv[2].rstrip("/") + "/"
RACES = ("caucasian", "african", "asian")
BUILDS = {  # how much of each of MakeHuman's own body types
    "Regular": {"averagemuscle-averageweight": 1},
    "Slim": {"averagemuscle-averageweight": 0.35, "averagemuscle-minweight": 0.65},
    "Athletic": {"averagemuscle-averageweight": 0.4, "maxmuscle-averageweight": 0.6},
    "Broad": {"averagemuscle-averageweight": 0.4, "maxmuscle-averageweight": 0.2, "maxmuscle-maxweight": 0.4},
    "Full": {"averagemuscle-averageweight": -0.45, "averagemuscle-maxweight": 1.45},
}
# the painted head's place over the smoothed mesh (found by fitting it: 0.02 mm)
HEAD = {"female": ((0.114, 0.115, 0.112), (-0.6339, 0.04995)), "male": ((0.114, 0.107, 0.112), (-0.72552, 0.06855))}
NECK_PIVOT, HIP, KNEE, ANKLE = 1.52, 0.9, 0.45, 0.085
REACH = {"female": 1.03, "male": 1.0}  # (its arms as long for its height as its legs have been made)
JOINTS = ("torso", "head", "arm", "forearm", "thigh", "shin", "foot")


def load():
    v, faces, g = [], {}, None
    for l in open(MH + "3dobjs/base.obj"):
        if l.startswith("v "): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith("g "): g = l.split()[1]; faces.setdefault(g, [])
        elif l.startswith("f "): faces[g].append([int(t.split("/")[0]) - 1 for t in l.split()[1:]])
    return np.array(v), np.array(faces["body"])


def target(name, n):
    d = np.zeros((n, 3))
    for l in open(MH + "targets/macrodetails/" + name + ".target"):
        if l.startswith("#") or not l.strip(): continue
        a = l.split(); d[int(a[0])] = [float(x) for x in a[1:4]]
    return d


def turn(axis, angle):
    """Rotation matrices about a unit axis, one for each angle."""
    a = np.asarray(axis, float); a = a / np.linalg.norm(a)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    s, c = np.sin(angle)[:, None, None], np.cos(angle)[:, None, None]
    return np.eye(3)[None] + s * K[None] + (1 - c) * (K @ K)[None]


def bend(p, at, frm, to, share):
    """Points turned about `at` as far as takes direction `frm` to `to`, each by its own share of it."""
    f, t = frm / np.linalg.norm(frm), to / np.linalg.norm(to)
    axis = np.cross(f, t); s = np.linalg.norm(axis)
    if s < 1e-9: return p
    R = turn(axis / s, np.arctan2(s, f @ t) * share)
    return at + np.einsum("nij,nj->ni", R, p - at)


def cc(F, n):
    """One Catmull-Clark pass over quads (body.ts does the same): applied to any per-point values, and the new quads."""
    e = np.stack([F, np.roll(F, -1, 1)], 2).reshape(-1, 2); s = np.sort(e, 1)
    u, inv, cnt = np.unique(s, axis=0, return_inverse=True, return_counts=True); inv = inv.reshape(F.shape)
    E = len(u); val = np.bincount(F.ravel(), minlength=n); border = cnt == 1
    bv = np.zeros(n, bool); bv[u[border].ravel()] = True

    def apply(X):
        X = np.asarray(X, float); fp = X[F].mean(1); mid = X[u].mean(1)
        es = np.zeros((E, X.shape[1])); np.add.at(es, inv.ravel(), np.repeat(fp, 4, 0))
        ep = np.where(border[:, None], mid, (X[u].sum(1) + es) / 4)
        Q = np.zeros_like(X); np.add.at(Q, F.ravel(), np.repeat(fp, 4, 0))
        R = np.zeros_like(X); ne = np.zeros(n)
        for k in (0, 1): np.add.at(R, u[:, k], mid); np.add.at(ne, u[:, k], 1)
        v = np.maximum(val, 1)[:, None]; m = np.maximum(ne, 1)[:, None]
        inner = (Q / v + 2 * R / m + (v - 3) * X) / v
        B = np.zeros_like(X)
        for k in (0, 1): np.add.at(B, u[border][:, k], mid[border])
        return np.vstack([np.where((val > 0)[:, None], np.where(bv[:, None], (B + 2 * X) / 4, inner), X), ep, fp])
    ed = inv + n; f = np.arange(len(F)) + n + E
    return apply, np.stack([np.stack([F[:, k], ed[:, k], f, ed[:, (k + 3) % 4]], 1) for k in range(4)], 1).reshape(-1, 4)


def shares(n):
    """How far each point goes with each joint, left and right apart: {name: n}."""
    W = json.load(open(MH + "rigs/default_weights.mhw"))["weights"]
    out = {k: np.zeros(n) for k in ("torso", "head", "breast")}
    for side in "LR":
        for k in ("arm", "forearm", "thigh", "shin", "foot"): out[k + side] = np.zeros(n)
    def into(k, w, share=1.0):
        a = np.array([x for x in w if x[0] < n])
        if len(a): out[k][a[:, 0].astype(int)] += a[:, 1] * share
    HEADS = ("head", "jaw", "eye", "orbicularis", "oculi", "oris", "levator", "risorius", "special", "temporalis", "tongue")
    for bone, w in W.items():
        side = bone[-1] if bone[-2:] in (".L", ".R") else ""
        if bone.startswith("neck"):
            share = {"neck01": 0.25, "neck02": 0.6, "neck03": 0.9}[bone[:6]]
            into("head", w, share); into("torso", w, 1 - share)
        elif bone.startswith(HEADS): into("head", w)
        elif bone.startswith("shoulder01"): into("arm" + side, w, 0.5); into("torso", w, 0.5)
        elif bone.startswith("upperarm"): into("arm" + side, w)
        elif bone.startswith(("lowerarm", "wrist", "finger", "metacarpal")): into("forearm" + side, w)
        elif bone.startswith("upperleg"): into("thigh" + side, w)
        elif bone.startswith("lowerleg"): into("shin" + side, w)
        elif bone.startswith(("foot", "toe")): into("foot" + side, w)
        else:
            into("torso", w)
            if bone.startswith("breast"): into("breast", w)
    total = sum(v for k, v in out.items() if k != "breast"); total[total == 0] = 1
    return {k: v / total for k, v in out.items()}


def ladder(y, frm, to, last):
    """y taken through matching heights, bending gently at each (a monotone cubic), at slope `last` from the top one on."""
    frm, to = np.array(frm, float), np.array(to, float)
    h = np.diff(frm); d = np.diff(to) / h
    m = np.concatenate([[d[0]], np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / (d[:-1] + d[1:]), 0), [last]])
    k = np.clip(np.searchsorted(frm, y) - 1, 0, len(h) - 1); t = (y - frm[k]) / h[k]
    out = ((1 + 2 * t) * (1 - t) ** 2 * to[k] + t * (1 - t) ** 2 * h[k] * m[k] + t * t * (3 - 2 * t) * to[k + 1] + t * t * (t - 1) * h[k] * m[k + 1])
    return np.where(y < frm[0], to[0] + (y - frm[0]) * d[0], np.where(y > frm[-1], to[-1] + (y - frm[-1]) * last, out))


smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

V, F = load(); N = len(V); M = F.max() + 1
SK = json.load(open(MH + "rigs/default.mhskel"))
W = shares(M)
arms, fore, legs = (W["armL"] + W["armR"] + W["forearmL"] + W["forearmR"], W["forearmL"] + W["forearmR"],
                    W["thighL"] + W["thighR"] + W["shinL"] + W["shinR"] + W["footL"] + W["footR"])
near = [set() for _ in range(M)]
for q in F:
    for k in range(4): near[q[k]] |= {q[(k + 1) % 4], q[(k + 3) % 4]}
NB = [np.array(sorted(s)) for s in near]
adj = np.zeros((M, max(len(x) for x in NB)), int); cnt = np.array([len(x) for x in NB])
for i, x in enumerate(NB): adj[i, :len(x)] = x
mask = (np.arange(adj.shape[1])[None] < cnt[:, None])[..., None]


def relax(p, how, times):
    for _ in range(times): p = p + how[:, None] * ((p[adj] * mask).sum(1) / cnt[:, None] - p)
    return p


def plain(p, how):
    """The surface as a dressmaker's form has it: each point where `how` goes to the average of all the surface within a
    hand's breadth of it (by area, so close-set points count no more than others), and so with no small shapes at all."""
    a, b, c, d = (p[F[:, k]] for k in range(4))
    area = np.zeros(M); each = np.linalg.norm(np.cross(c - a, d - b), axis=1) / 8
    for k in range(4): np.add.at(area, F[:, k], each)
    at = np.where(how > 0.02)[0]; trunk = np.where((arms < 0.5) & (W["head"] < 0.5))[0]
    front = lambda q: np.stack([q[:, 0], q[:, 1]], 1)
    normal = np.zeros((M, 3)); n = np.cross(c - a, d - b)
    for k in range(4): np.add.at(normal, F[:, k], n)
    face = trunk[normal[trunk, 2] > 0]  # (the front of it: not the back, through the chest)
    out = p.copy()
    for i in at:
        w = area[face] * np.exp(-((front(p[face]) - front(p[i][None])) ** 2).sum(1) / (2 * 0.42 ** 2))
        # (a plane through what's round it, so a slope stays one)
        A = np.stack([np.ones(len(face)), p[face, 0] - p[i, 0], p[face, 1] - p[i, 1]], 1)
        z = np.linalg.solve(A.T @ (w[:, None] * A) + 1e-9 * np.eye(3), A.T @ (w * p[face, 2]))[0]
        out[i, 2] += min(1, how[i] * 1.5) * (z - p[i, 2])
    return relax(out, 0.5 * how, 10)


def figure(sex, build):
    q = V + sum(target(f"{r}-{sex}-young", N) for r in RACES) / 3
    base = q + target(f"universal-{sex}-young-averagemuscle-averageweight", N)
    q = q + sum(w * target(f"universal-{sex}-young-{t}", N) for t, w in BUILDS[build].items())
    joint = lambda p, bone, end="head": p[SK["joints"][SK["bones"][bone][end]]].mean(0)
    J = {k: joint(q, b) for k, b in dict(shoulder="upperarm01.L", elbow="lowerarm01.L", wrist="wrist.L", hip="upperleg01.L", knee="lowerleg01.L", ankle="foot.L", neck="neck01").items()}
    p, sole = q[:M].copy(), q[:M, 1].min()
    # the head's own shape at the neck, whatever the build: the painted head is the average one's
    hb = base[:M]
    up = smooth(p[:, 1], J["neck"][1] - 0.15, J["neck"][1] + 0.55) * (1 - np.clip(arms * 2, 0, 1))
    p = p + up[:, None] * (hb - p)
    # smooth forms, never seen bare
    soft = np.clip(1.6 * W["breast"], 0, 1)
    low = np.exp(-(((p[:, 1] - J["hip"][1] + 0.35) / 0.75) ** 2)) * np.exp(-((p[:, 0] / 0.8) ** 2)) * (1 - np.clip(arms * 4, 0, 1))
    p = relax(p, 0.6 * low, 14)
    p = plain(p, soft)
    p = relax(p, 0.25 * (1 - fore) * (p[:, 1] < J["neck"][1]), 2)
    p[:, 2] *= -1
    for k in J: J[k] = J[k] * [1, 1, -1]
    flip = np.array([-1, 1, 1]); was = {k: v.copy() for k, v in J.items()}
    for side, s in (("L", 1), ("R", -1)):
        at = {k: v if s > 0 else v * flip for k, v in was.items()}
        down = np.array([s * 0.115, -1, 0.0])  # (hanging a little out from the body)
        a, f = W["arm" + side] + W["forearm" + side], W["forearm" + side]
        p = bend(p, at["shoulder"], at["elbow"] - at["shoulder"], down, a)
        arm = lambda v: bend(v[None], at["shoulder"], at["elbow"] - at["shoulder"], down, np.ones(1))[0]
        elbow, wrist = arm(at["elbow"]), arm(at["wrist"])
        p = bend(p, elbow, wrist - elbow, np.array([s * 0.07, -1, -0.17]), f)
        straight = np.array([s * 0.004, -1, 0.0]) if s else None
        leg = W["thigh" + side] + W["shin" + side] + W["foot" + side]
        p = bend(p, at["hip"], at["knee"] - at["hip"], straight, leg)
        thigh = lambda v: bend(v[None], at["hip"], at["knee"] - at["hip"], straight, np.ones(1))[0]
        knee, ankle = thigh(at["knee"]), thigh(at["ankle"])
        p = bend(p, knee, ankle - knee, np.array([0.0, -1, 0.03]), W["shin" + side] + W["foot" + side])
        if s > 0: J.update(elbow=elbow, wrist=bend(wrist[None], elbow, wrist - elbow, np.array([0.07, -1, -0.17]), np.ones(1))[0], knee=knee, ankle=ankle)
    # to the figure's joints
    (sx, sy, sz), (ty, tz) = HEAD[sex]
    j = lambda k: J[k][1]
    top, chest = j("neck") + 0.55, j("neck") - 0.45
    head_y = lambda y: NECK_PIVOT + ty + sy * y
    frm = [sole, j("ankle"), j("knee"), j("hip"), chest, top]
    rise = (head_y(top) - HIP) / (top - j("hip"))
    to = [0, ANKLE, KNEE, HIP, HIP + rise * (chest - j("hip")), head_y(top)]
    y = ladder(p[:, 1], frm, to, sy)
    wide = 0.1 * (1.08 if sex == "female" else 1.04)
    t = smooth(p[:, 1], j("neck") - 0.5, top) * (1 - np.clip(arms * 2, 0, 1))
    back = tz * smooth(p[:, 1], j("hip") + 0.6, top)
    place = lambda P, Y, T, B: np.stack([P[:, 0] * (wide + (sx - wide) * T), Y, P[:, 2] * (wide + (sz - wide) * T) + B + 0.012 * (1 - T)], 1)
    out = place(p, y, t, back)
    # an arm keeps its own proportions, whatever the trunk is stretched by
    for side in ("L", "R"):
        a = W["arm" + side] + W["forearm" + side]
        s = 1 if side == "L" else -1
        sh = J["shoulder"] * [s, 1, 1]
        here = place(sh[None], ladder(np.array([sh[1]]), frm, to, sy), np.zeros(1), np.array([float(tz * smooth(sh[1], j("hip") + 0.6, top))]))[0]
        own = here + (p - sh) * wide * [1, REACH[sex], 1]
        out = out + (a ** 0.8)[:, None] * (own - out)
    joints = {}
    for k in ("shoulder", "elbow", "wrist"):
        sh = J["shoulder"]
        here = place(sh[None], ladder(np.array([sh[1]]), frm, to, sy), np.zeros(1), np.array([float(tz * smooth(sh[1], j("hip") + 0.6, top))]))[0]
        joints[k] = (here + (J[k] - sh) * wide * [1, REACH[sex], 1]).round(4).tolist()
    b = W["breast"] * (p[:, 0] > 0)
    joints["chest"] = ((out * b[:, None]).sum(0) / b.sum()).round(4).tolist()  # (the middle of one side of it)
    return out, joints


def main():
    # the painted head's points in the smoothed mesh, and so where the body stops
    up1, G = cc(F, M)
    keep = None
    seams = {}
    for sex in ("female", "male"):
        b = base64.b64decode(json.load(open(REPO + "src/npc/portraits.json"))[sex]["head"]); n = int.from_bytes(b[:2], "little")
        r = np.frombuffer(b[2:2 + 9 * n], np.uint8).reshape(n, 9); head = r[:, :6].copy().view("<i2").reshape(n, 3) / 20000
        seams[sex] = head
    # the head's quads: all their points go wholly (or as good as) with the head
    whole = W["head"] > 0.86
    H = whole[F].all(1)
    # (one loop: anything cut off from the biggest piece goes back)
    plain = figure("female", "Regular")[0]
    foot = plain[F][:, :, 1].mean(1) < 0.07  # (inside the shoe)
    parts = ~H & ~foot
    ring = np.zeros(M, bool); ring[F[parts].ravel()] = True
    ghost = ~parts & ring[F].any(1)  # (one more round, for the smoothing at the edges: dropped after it)
    # one half: quads whose middle is on +x, and their mirror images
    ref = V[:M]
    key = {tuple(np.round(p, 3)): i for i, p in enumerate(ref)}
    twin = np.array([key.get(tuple(np.round(p * [-1, 1, 1], 3) + 0.0), -1) for p in ref])
    miss = (twin < 0)
    if miss.any():
        for i in np.where(miss)[0]: twin[i] = np.argmin(((ref - ref[i] * [-1, 1, 1]) ** 2).sum(1))
    half = ref[F][:, :, 0].mean(1) > 0
    sel = np.where((parts | ghost) & half)[0]
    used = np.unique(F[sel].ravel()); number = -np.ones(M, int); number[used] = np.arange(len(used))
    middle = twin[used] == used
    print("points in the half", len(used), "quads", len(sel), "of them for smoothing only", int(ghost[sel].sum()), "on the middle line", int(middle.sum()), "no twin", int(miss.sum()))
    order = sel[np.argsort(ghost[sel], kind="stable")]  # (the ghosts last)
    out = {"points": len(used), "quads": len(order), "ghosts": int(ghost[order].sum()), "joints": list(JOINTS), "at": {}, "shape": {}}
    enc = lambda a, t: base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()
    out["quad"] = enc(number[F[order]], "<u2"); out["middle"] = enc(np.where(middle)[0], "<u2")
    w = np.stack([W["torso"]] + [W["head"]] + [W[k + "L"] + 0 for k in ("arm", "forearm", "thigh", "shin", "foot")], 1)[used]
    far = np.stack([W[k + "R"] for k in ("arm", "forearm", "thigh", "shin", "foot")], 1)[used]
    w[:, 0] += far.sum(1); w /= w.sum(1, keepdims=True)
    out["weight"] = enc(np.round(w * 255), "u1")
    check = {}
    for sex in ("female", "male"):
        for build in BUILDS:
            p, joints = figure(sex, build)
            p = (p + p[twin] * [-1, 1, 1]) / 2
            check[sex, build] = p
            h = p[used]; h[middle, 0] = 0
            out["shape"][f"{sex} {build}"] = enc(np.round((h - [0, HIP, 0]) * 20000), "<i2"); out["at"][f"{sex} {build}"] = joints
        q = up1(check[sex, "Regular"]); hp = seams[sex] + [0, NECK_PIVOT, 0]
        rim = np.where((np.bincount(G[np.repeat(H, 4)].ravel(), minlength=len(q)) > 0) & (np.bincount(G[np.repeat(parts, 4)].ravel(), minlength=len(q)) > 0))[0]
        d = np.array([np.sqrt(((hp - q[i]) ** 2).sum(1).min()) for i in rim])
        print(sex, "where the painted head meets the body:", len(rim), "points, mm apart: median", (np.median(d) * 1000).round(3), "worst", (d.max() * 1000).round(3))
    json.dump(out, open(REPO + "src/npc/body.json", "w"), separators=(",", ":"))
    np.savez("/tmp/body.npz", F=F, parts=parts, H=H, G=G, **{f"{s}_{b}": v for (s, b), v in check.items()})
    return check


if __name__ == "__main__":
    main()
