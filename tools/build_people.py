#!/usr/bin/env python3
"""İnsan modellerini üretir: game/data/insan.txt (ağ + iskelet; base64 metin, çünkü bazı sunucular .bin sunmaz) ve game/data/insan.webp (doku atlası).

Kaynak: MakeHuman temel ağı, hedefleri, kıyafetleri, saçları ve ten dokuları. Hepsi CC0 1.0 (kamu malı).
  python3 tools/build_people.py <makehuman/data> <sistem_paketi_klasörü> <ek_paketler_klasörü>

Gerekenler: numpy, scipy, pillow, meshoptimizer
"""
import base64, json, multiprocessing as mp, os, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
import ctypes
import meshoptimizer as mo
from meshoptimizer.simplifier import lib as _ml
_u, _f, _z = np.ctypeslib.ndpointer(np.uint32), np.ctypeslib.ndpointer(np.float32), ctypes.c_size_t
_sa, _sp = _ml.meshopt_simplifyWithAttributes, _ml.meshopt_simplify
_sa.argtypes = [_u, _u, _z, _f, _z, _z, _f, _z, _f, _z, ctypes.c_void_p, _z, ctypes.c_float, ctypes.c_uint, ctypes.c_void_p]; _sp.argtypes = [_u, _u, _z, _f, _z, _z, _z, ctypes.c_float, ctypes.c_uint, ctypes.c_void_p]; _sa.restype = _sp.restype = _z

MH, AS, EX = [p.rstrip('/') + '/' for p in sys.argv[1:4]]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'game', 'data') + '/'
ATLAS = 2048

# ------------------------------------------------------------------ iskelet
BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'clL', 'upL', 'loL', 'haL', 'fiL', 'clR', 'upR', 'loR', 'haR', 'fiR',
         'thL', 'shL', 'ftL', 'toL', 'thR', 'shR', 'ftR', 'toR']
PAR = {'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for s in 'LR':
    PAR.update({'cl' + s: 'chest', 'up' + s: 'cl' + s, 'lo' + s: 'up' + s, 'ha' + s: 'lo' + s, 'fi' + s: 'ha' + s,
                'th' + s: 'hips', 'sh' + s: 'th' + s, 'ft' + s: 'sh' + s, 'to' + s: 'ft' + s})
BI = {b: i for i, b in enumerate(BONES)}


def bone_of(n):
    s = n[-1] if n.endswith(('.L', '.R')) else ''
    k = n[:-2] if s else n
    if k in ('root', 'spine05', 'pelvis'): return 'hips'
    if k in ('spine04', 'spine03'): return 'spine'
    if k in ('spine02', 'spine01', 'breast'): return 'chest'
    if k.startswith('neck'): return 'neck'
    if k in ('clavicle', 'shoulder01'): return 'cl' + s
    if k.startswith('upperarm'): return 'up' + s
    if k.startswith('lowerarm'): return 'lo' + s
    if k == 'wrist' or k.startswith('metacarpal') or k.startswith('finger1'): return 'ha' + s
    if k.startswith('finger'): return 'fi' + s
    if k.startswith('upperleg'): return 'th' + s
    if k.startswith('lowerleg'): return 'sh' + s
    if k == 'foot': return 'ft' + s
    if k.startswith('toe'): return 'to' + s
    return 'head'


# ------------------------------------------------------------------ dosya okuma
def load_obj(path):
    V, T, F, G, g = [], [], [], [], ''
    for ln in open(path, encoding='utf8', errors='replace'):
        p = ln.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': T.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1] if len(p) > 1 else ''
        elif p[0] == 'f':
            q = [(int(a.split('/')[0]) - 1, int(a.split('/')[1]) - 1 if '/' in a and a.split('/')[1] else 0) for a in p[1:]]
            for i in range(1, len(q) - 1): F.append((q[0], q[i], q[i + 1])); G.append(g)
    F = np.array(F, np.int64)
    return np.array(V, float), np.array(T or [[0, 0]], float), F[:, :, 0], F[:, :, 1], np.array(G)


_tg = {}
def target(rel):
    if rel not in _tg:
        p = MH + 'targets/' + rel + '.target'
        a = np.array([[float(x) for x in l.split()] for l in open(p) if l.strip() and l[0] != '#']) if os.path.exists(p) else np.zeros((0, 4))
        if p and not os.path.exists(p): print('  hedef yok:', rel)
        _tg[rel] = a
    return _tg[rel]


BV, BT, BF, BFT, BG = load_obj(MH + '3dobjs/base.obj')
SK = json.load(open(MH + 'rigs/default.mhskel'))
MW = json.load(open(MH + 'rigs/default_weights.mhw'))['weights']
W0 = np.zeros((len(BV), len(BONES)))
FW = {}  # parmak kemiklerinin ham ağırlıkları (el duruşu için)
for b, l in MW.items():
    a = np.array(l); np.add.at(W0[:, BI[bone_of(b)]], a[:, 0].astype(int), a[:, 1])
    if b.startswith('finger'): FW[b] = a
W0 /= np.maximum(W0.sum(1, keepdims=True), 1e-9)
BODY = BG == 'body'


def tri3(x): lo, hi = max(0, 1 - 2 * x), max(0, 2 * x - 1); return {'min': lo, 'average': 1 - lo - hi, 'max': hi}


MILD = {'mouth/mouth-angles-up': .45, 'eyebrows/eyebrows-trans-up': .45, 'eyebrows/eyebrows-angle-up': .25, 'eyes/*eye-height2-incr': .35}  # yüz ifadesi asık durmasın


def shape(sex, age, mus, wei, hei, extra):
    """MakeHuman'ın yaş/kas/kilo/boy karışımı + yüz ayrıntıları → temel ağ köşeleri (dm)"""
    V = BV.copy()
    def ap(rel, k):
        t = target(rel)
        if k and len(t): V[t[:, 0].astype(int)] += t[:, 1:] * k
    A = {'child': np.clip((25 - age) / 15, 0, 1) if age >= 10 else 1 - (10 - age) / 9, 'baby': np.clip((10 - age) / 9, 0, 1), 'old': np.clip((age - 25) / 65, 0, 1)}
    A['young'] = 1 - A['child'] - A['baby'] - A['old']
    for a, ka in A.items():
        if ka < 1e-4: continue
        ap(f'macrodetails/caucasian-{sex}-{a}', ka)
        for m, km in tri3(mus).items():
            for w, kw in tri3(wei).items():
                k = ka * km * kw
                if k < 1e-4: continue
                ap(f'macrodetails/universal-{sex}-{a}-{m}muscle-{w}weight', k)
                if abs(hei - .5) > .01: ap(f"macrodetails/height/{sex}-{a}-{m}muscle-{w}weight-{'max' if hei > .5 else 'min'}height", k * abs(hei - .5) * 2)
    for rel, k in {**MILD, **extra}.items():
        for r in ([rel.replace('*', 'l-'), rel.replace('*', 'r-')] if '*' in rel else [rel]): ap(r, k)
    return V


def joint(V, n): return V[SK['joints'][n]].mean(0)


def rot(axis, a):
    x, y, z = axis / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def relax_fingers(V):
    """parmakları doğal, hafif kıvrık duruşa getirir (ağ dümdüz açık el ile gelir)"""
    V = V.copy()
    for s in 'LR':
        J = lambda n: joint(V0, n + '.' + s + '____head'); V0 = V.copy()
        ix, pk, wr = J('finger2-1'), J('finger5-1'), J('wrist')
        across = ix - pk; across /= np.linalg.norm(across); along = (ix + pk) / 2 - wr
        # avuç yönü: MakeHuman'da avuç aşağı bakar
        nrm = np.cross(across, along); nrm *= -np.sign(nrm[1]) if abs(nrm[1]) > 1e-6 else 1
        sg = np.sign(np.dot(np.cross(across, along), nrm))
        sw = np.sign(np.dot(np.cross(nrm, along), across)); acc = np.zeros((len(V), 4, 4)); tot = np.zeros(len(V))
        for f, ang in {2: (.24, .66, .44), 3: (.33, .74, .48), 4: (.4, .78, .5), 5: (.46, .78, .5)}.items():
            M = np.eye(4)
            for j, a in enumerate(ang):
                p = J(f'finger{f}-{j + 1}'); q = (M @ [*p, 1])[:3]; R = np.eye(4); R[:3, :3] = rot(across, sg * a) @ (rot(nrm, sw * {2: -.09, 3: 0, 4: .06, 5: .15}[f]) if j == 0 else np.eye(3)); R[:3, 3] = q - R[:3, :3] @ q; M = R @ M
                w = FW[f'finger{f}-{j + 1}.{s}']; i = w[:, 0].astype(int); acc[i] += w[:, 1, None, None] * M; tot[i] += w[:, 1]
        M = np.eye(4); p1, p3 = J('finger1-1'), J('finger1-3'); ax = np.cross(p3 - p1, nrm)
        for j, a in enumerate((.05, .22, .34)):  # başparmak avuca doğru
            p = J(f'finger1-{j + 1}'); q = (M @ [*p, 1])[:3]; R = np.eye(4); R[:3, :3] = rot(ax, a) @ (rot(nrm, -sw * .78) if j == 0 else np.eye(3)); R[:3, 3] = q - R[:3, :3] @ q; M = R @ M
            w = FW[f'finger1-{j + 1}.{s}']; i = w[:, 0].astype(int); acc[i] += w[:, 1, None, None] * M; tot[i] += w[:, 1]
        T = acc + np.eye(4) * (1 - np.minimum(tot, 1))[:, None, None]
        V = np.einsum('nij,nj->ni', T, np.c_[V, np.ones(len(V))])[:, :3]
    return V


def G(V, y0): return (V * [-1, 1, -1]) * .1 - [0, y0, 0]


# ------------------------------------------------------------------ kıyafet oturtma (.mhclo)
def load_clo(path):
    d = {'ref': [], 'del': set(), 'scale': {}}; mode = ''
    base = os.path.dirname(path) + '/'
    for ln in open(path, encoding='utf8', errors='replace'):
        p = ln.split()
        if not p or p[0] == '#': continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'): d['scale'][p[0][0]] = (int(p[1]), int(p[2]), float(p[3])); continue
        if p[0] == 'obj_file': d['obj'] = base + ' '.join(p[1:]); continue
        if p[0] == 'verts': mode = 'v'; continue
        if p[0] == 'delete_verts': mode = 'd'; continue
        if not (p[0][0].isdigit() or p[0][0] == '-'): continue
        if mode == 'v':
            if len(p) == 1: d['ref'].append([int(p[0])] * 3 + [1, 0, 0, 0, 0, 0])
            else: d['ref'].append([int(x) for x in p[:3]] + [float(x) for x in p[3:]] + [0] * (9 - len(p)))
        elif mode == 'd':
            i = 0
            while i < len(p):
                if i + 2 < len(p) and p[i + 1] == '-': d['del'].update(range(int(p[i]), int(p[i + 2]) + 1)); i += 3
                else: d['del'].add(int(p[i])); i += 1
    d['ref'] = np.array(d['ref'], float)
    d['V'], d['T'], d['F'], d['FT'], _ = load_obj(d['obj'])
    return d


def fit(c, V):
    r = c['ref']; i = r[:, :3].astype(int); w = r[:, 3:6]
    s = np.array([abs(V[a, k] - V[b, k]) / q if q else .1 for k, (a, b, q) in ((k, c['scale'].get('xyz'[k], (0, 0, 0))) for k in range(3))])
    return (V[i] * w[..., None]).sum(1) + r[:, 6:9] * s, (W0[i] * w[..., None]).sum(1).clip(0)


# ------------------------------------------------------------------ doku atlası
class Atlas:
    def __init__(s): s.img = np.zeros((ATLAS, ATLAS, 4), np.float32); s.img[..., :3] = .5; s.img[..., 3] = 1; s.x = s.y = s.h = 0; s.c = {}
    def put(s, name, px):
        h, w = px.shape[:2]
        if s.x + w > ATLAS: s.x = 0; s.y += s.h; s.h = 0
        if s.y + h > ATLAS: raise SystemExit(f'atlas doldu: {name}')
        s.img[s.y:s.y + h, s.x:s.x + w] = px; s.c[name] = (s.x, s.y, w, h); s.x += w; s.h = max(s.h, h)


AT = Atlas()


def coverage(uv, F, size, grow=0):
    im = Image.new('L', (size, size)); d = ImageDraw.Draw(im)
    for t in F: d.polygon([(uv[k, 0] * size, (1 - uv[k, 1]) * size) for k in t], fill=255)
    m = np.asarray(im) > 0
    return ndimage.binary_dilation(m, iterations=grow) if grow else m


def dilate(a, m):
    """boş yerleri en yakın dolu renkle doldurur: dikişlerde siyah çizgi çıkmaz"""
    i = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True); return a[i[0], i[1]]


def load_px(path, size=None):
    im = Image.open(path).convert('RGBA')
    if size and im.size != (size, size): im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


def resize(a, w, h):
    ch = [np.asarray(Image.fromarray(a[..., k]).resize((w, h), Image.LANCZOS if a.shape[1] > w else Image.BICUBIC)) for k in range(a.shape[2])]
    return np.stack(ch, -1).clip(0, 1)


LUM = np.array([.3, .59, .11])


# ------------------------------------------------------------------ bedenler
RIG = {  # cinsiyet, yaş, kas, kilo, boy, yüz ayrıntıları (ilk yüz gövdeyle aynı; ötekiler yalnız baş)
    'M': ('male', 31, .58, .55, .52, [{'nose/nose-hump-incr': .35, 'eyebrows/eyebrows-trans-forward': .3, 'chin/chin-width-incr': .2, 'head/head-oval': .3},
                                       {'nose/nose-scale-vert-incr': .4, 'nose/nose-scale-horiz-incr': .4, 'head/head-square': .55, 'chin/chin-jaw-drop-incr': .35, 'cheek/*cheek-bones-incr': .5, 'head/head-fat-incr': .35}]),
    'E': ('male', 67, .4, .66, .44, [{'nose/nose-scale-vert-incr': .4, 'nose/nose-hump-incr': .4, 'ears/*ear-scale-incr': .4, 'eyes/*eye-bag-incr': .5}]),
    'W': ('female', 28, .45, .48, .52, [{'head/head-oval': .4, 'breast/breast-point-decr': .9, 'breast/nipple-point-decr': 1, 'breast/nipple-size-decr': 1, 'breast/female-young-averagemuscle-averageweight-mincup-averagefirmness': .55}, {'breast/breast-point-decr': .9, 'breast/nipple-point-decr': 1, 'breast/nipple-size-decr': 1, 'breast/female-young-averagemuscle-averageweight-mincup-averagefirmness': .55, 'nose/nose-hump-incr': .25, 'head/head-round': .4, 'cheek/*cheek-volume-incr': .4, 'mouth/mouth-scale-horiz-incr': .3}]),
    'G': ('female', 66, .35, .74, .42, [{'cheek/*cheek-volume-incr': .3, 'eyes/*eye-bag-incr': .4, 'breast/breast-point-decr': .9, 'breast/nipple-point-decr': 1, 'breast/nipple-size-decr': 1, 'breast/female-old-averagemuscle-averageweight-mincup-averagefirmness': .55}]),
    'K': ('male', 9, .45, .5, .5, [{}]),
}


class Rig:
    def __init__(s, k):
        s.k = k; sex, age, mus, wei, hei, faces = RIG[k]; s.sex = sex
        s.V = [relax_fingers(shape(sex, age, mus, wei, hei, f)) for f in faces]
        V = s.V[0]; sole, _ = fit(load_clo(AS + 'clothes/shoes03/shoes03.mhclo'), V); s.y0 = sole[:, 1].min() * .1
        J = lambda n: G(joint(V, n + '____head'), s.y0)
        b = {'hips': (J('upperleg01.L') + J('upperleg01.R')) / 2 + [0, .035, 0], 'spine': J('spine04'), 'chest': J('spine02') * .5 + J('spine01') * .5, 'neck': J('neck01'), 'head': J('head')}
        for d in 'LR':
            b['cl' + d] = J('clavicle.' + d); b['up' + d] = J('upperarm01.' + d); b['lo' + d] = J('lowerarm01.' + d); b['ha' + d] = J('wrist.' + d)
            b['fi' + d] = np.mean([J(f'finger{f}-1.{d}') for f in (2, 3, 4, 5)], 0)
            b['th' + d] = J('upperleg01.' + d); b['sh' + d] = J('lowerleg01.' + d); b['ft' + d] = J('foot.' + d); b['to' + d] = np.mean([J(f'toe{f}-1.{d}') for f in (1, 2, 3, 4)], 0)
        Q = {n: np.eye(3) for n in BONES}
        nz = lambda v: v / np.linalg.norm(v)
        fr = lambda d, f: np.stack([np.cross(-d, -f), -d, -f], 1)  # duruş eksenleri: -y kemik yönü, -z öne bükülme
        for d in 'LR':
            u, l = nz(b['lo' + d] - b['up' + d]), nz(b['ha' + d] - b['lo' + d]); Q['up' + d] = fr(u, nz(l - l @ u * u)); Q['lo' + d] = fr(l, nz(-u + u @ l * l))
            h = nz(b['fi' + d] - b['ha' + d]); t = J('finger2-1.' + d) - J('finger5-1.' + d); Q['ha' + d] = Q['fi' + d] = fr(h, nz(t - t @ h * h))
            for a, c in (('th', 'sh'), ('sh', 'ft')): q = nz(b[c + d] - b[a + d]); f = np.array([0, 0, -1.]); Q[a + d] = fr(q, nz(f - f @ q * q))
        s.j, s.Q = b, Q
        s.loc = {}
        for n in BONES:
            p = PAR.get(n); v = b[n] - (b[p] if p else 0)
            if n[:2] in ('lo', 'ha', 'sh', 'ft') and p: v = np.array([0, -np.linalg.norm(v), 0])
            if n[:2] == 'fi': v = Q['ha' + n[2]].T @ v
            s.loc[n] = v
        L = 'L'; ft = b['ft' + L]; so = G(sole, s.y0); so = so[(so[:, 0] < 0) & (so[:, 1] < .03)]
        s.foot = {'h': float(ft[1]), 'heel': float(so[:, 2].max() - ft[2]), 'ball': float(b['to' + L][2] - ft[2]), 'tip': float(so[:, 2].min() - ft[2]), 'x': float(ft[0])}


class Part:
    """üçgen ağı: konum, normal, uv (atlas pikseli), yuva, kemik ağırlığı, yüz biçimleri"""
    def __init__(s, P, F, UV, FT, W, slot, cell, morph=None, nrm=None):
        key, inv = np.unique(np.stack([F.ravel(), FT.ravel()], 1), axis=0, return_inverse=True); v, t = key.T
        s.P = P[v]; s.F = inv.reshape(-1, 3); n = np.zeros_like(P); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        for k in range(3): np.add.at(n, F[:, k], f)
        s.N = (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12) if nrm is None else nrm)[v]; s.UV = cell(UV[t]); s.W = W[v]
        s.S = np.full(len(v), slot) if np.isscalar(slot) else slot[v]; s.M = np.zeros((len(v), 4)) if morph is None else morph[v]; s.A = np.ones(len(v))


def join(ps):
    q = object.__new__(Part); o = 0; Fs = []
    for p in ps: Fs.append(p.F + o); o += len(p.P)
    q.F = np.concatenate(Fs)
    for k in ('P', 'N', 'UV', 'W', 'S', 'M', 'A'): setattr(q, k, np.concatenate([getattr(p, k) for p in ps]))
    return q


def simp(p, tris, F=None, err=.08):
    F = p.F if F is None else F
    if len(F) <= tris: return F
    pos = p.P.astype(np.float32); mx = np.ptp(pos, 0).max()
    att = np.ascontiguousarray(np.c_[p.N * .35, p.UV / 90, p.M * 12, p.A * .2].astype(np.float32)); wt = np.full(att.shape[1], .5, np.float32); pos = np.ascontiguousarray(pos)
    def plain(ix, e): ix = np.ascontiguousarray(ix.astype(np.uint32).ravel()); o = np.zeros(ix.size, np.uint32); n = _sp(o, ix, ix.size, pos, len(pos), 12, int(tris) * 3, e, 0, None); return o[:n].reshape(-1, 3).astype(np.int64)
    ix = np.ascontiguousarray(F.astype(np.uint32).ravel()); out = np.zeros(ix.size, np.uint32); n = _sa(out, ix, ix.size, pos, len(pos), 12, att, att.shape[1] * 4, wt, len(wt), None, int(tris) * 3, err, 0, None); r = out[:n].reshape(-1, 3).astype(np.int64)
    if len(r) > tris * 1.35:  # dikişler yüzünden inemedi: yalnız konuma bakarak sadeleştir
        r2 = plain(F, .5)
        if len(r2) < len(r): r = r2
    if len(r) > tris * 1.5:
        # aynı konumdaki köşeleri kaynakla
        _, i, inv = np.unique(np.round(pos * 5e3).astype(int), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); W = i[inv[F]]; W = W[(W[:, 0] != W[:, 1]) & (W[:, 1] != W[:, 2]) & (W[:, 0] != W[:, 2])]; r2 = plain(W, .6)
        if len(r2) < len(r): r = r2
    return r


def compact(p, lods):
    """yalnız kullanılan köşeler, önbellek sırasında"""
    order = np.unique(lods[0].ravel()); used = np.unique(np.concatenate([l.ravel() for l in lods])); used = np.concatenate([order, np.setdiff1d(used, order)]); mp = np.full(len(p.P), -1); mp[used] = np.arange(len(used))
    q = object.__new__(Part)
    for k in ('P', 'N', 'UV', 'W', 'S', 'M', 'A'): setattr(q, k, getattr(p, k)[used])
    out = []
    for l in lods:
        a = mp[l].astype(np.uint32).ravel(); d = np.zeros_like(a)
        if len(a): mo.optimize_vertex_cache(d, a, len(a), len(used))
        out.append(d.reshape(-1, 3).astype(np.int64))
    q.F = out[0]; return q, out


# ------------------------------------------------------------------ doku hücreleri
SLOT = {'raw': 0, 'skin': 1, 'hair': 2, 'top': 3, 'bottom': 4, 'shoe': 5, 'acc': 6, 'eye': 7}


def cell_map(uvbox, name, warp=None):
    u0, v0, u1, v1 = uvbox
    def f(uv):
        x, y, w, h = AT.c[name]; a = (uv[:, 0] - u0) / (u1 - u0); b = ((1 - uv[:, 1]) - v0) / (v1 - v0)
        if warp: a, b = np.interp(a, *warp[0]), np.interp(b, *warp[1])
        return np.c_[x + a * w, y + b * h]
    return f


def cloth_cell(name, img, UV, FT, w, h, ao=None, mode='gray', fix=None, gain=1., sat=0.):
    """kıyafet dokusunun kullanılan bölgesini atlasa koyar. gray: kişiye göre boyanabilsin diye rengi çıkarılır"""
    uv = UV[np.unique(FT)] % 1.0000001; m = .006; box = (max(0, uv[:, 0].min() - m), max(0, 1 - uv[:, 1].max() - m), min(1, uv[:, 0].max() + m), min(1, 1 - uv[:, 1].min() + m))
    N = 1024; a = load_px(img, N)[..., :3] if isinstance(img, str) else img; cov = coverage(UV % 1.0000001, FT, N)
    if fix is not None: a = fix(a, cov)
    if ao: a = a * (.35 + .65 * load_px(ao, N)[..., :1])
    if mode == 'gray':
        L = (a * LUM).sum(-1); mean = np.median(L[cov]); L = np.clip(.72 + (L / max(mean, .02) - 1) * .72 * gain, .04, 1); a = L[..., None] * (1 - sat) + np.clip(a * (.72 / max(mean, .02)), 0, 1) * sat
    a = dilate(a, cov); x0, y0, x1, y1 = [int(round(q * N)) for q in box]
    px = resize(a[y0:y1, x0:x1], w, h); AT.put(name, np.dstack([px, np.ones((h, w))])); return cell_map((x0 / N, y0 / N, x1 / N, y1 / N), name)


def hair_cell(name, img, w, h, UV, FT):
    a = load_px(img, 1024); al = a[..., 3]; rgb = dilate(a[..., :3], al > .5); L = (rgb * LUM).sum(-1); mean = np.median(L[al > .5]); L = np.clip(.5 + (L / max(mean, .01) - 1) * .3, .05, 1)
    lo = ndimage.gaussian_filter(L, 14); L = np.clip(.5 + (L - lo) * 1.5 + (lo - .5) * .35, .05, 1)
    uv = UV[np.unique(FT)].clip(0, 1); box = [max(0, uv[:, 0].min() - .004), max(0, 1 - uv[:, 1].max() - .004), min(1, uv[:, 0].max() + .004), min(1, 1 - uv[:, 1].min() + .004)]; x0, y0, x1, y1 = [int(q * 1024) for q in box]
    px = resize(np.dstack([L, L, L, al])[y0:y1, x0:x1], w, h); AT.put(name, px); return cell_map((x0 / 1024, y0 / 1024, x1 / 1024, y1 / 1024), name)


def comps(n, F):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    return connected_components(coo_matrix((np.ones(len(F) * 3), (F.ravel(), F[:, [1, 2, 0]].ravel())), (n, n)), False)[1]


# baş, uv'de tek ada: burun ucunun bağlı olduğu bileşen
_ci = comps(len(BT), BFT[BODY])[BFT[BODY][:, 0]]; _nose = np.nonzero((BF[BODY] == BF[BODY].ravel()[np.argmax(np.where(np.abs(BV[BF[BODY].ravel(), 0]) < .15, BV[BF[BODY].ravel(), 2] * (BV[BF[BODY].ravel(), 1] > 6.5), 0))]).any(1))[0][0]
_m = _ci == _ci[_nose]; hd_uv = np.zeros((len(BV), 2)); hd_uv[BF[BODY][_m]] = BT[BFT[BODY][_m]]  # köşe → yüz uv'si
_t = BV[BF[BODY]].mean(1); _neck = _ci == _ci[np.argmin(np.linalg.norm(_t - (BV[BF[BODY][:, 0]][np.argmax(np.where((np.abs(_t[:, 0]) < .3) & (np.abs(_t[:, 1] - 5.2) < .3), _t[:, 2], -9))]), axis=1))]  # boğazın bulunduğu ada
HEADV = np.zeros(len(BV), bool); HEADV[BF[BODY][_m]] = True


def raster(uv, F, att, N):
    """uv uzayında üçgenleri doldurur → (N,N,k) ara değer, maske"""
    out = np.zeros((N, N, att.shape[1]), np.float32); m = np.zeros((N, N), bool); p = np.c_[uv[:, 0] * N, (1 - uv[:, 1]) * N]
    for t in F:
        a, b, c = p[t]; lo = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int).clip(0, N - 1); hi = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int).clip(0, N - 1)
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + .5, np.arange(lo[1], hi[1] + 1) + .5); d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9: continue
        w0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d; w1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; w2 = 1 - w0 - w1; k = (w0 > -.02) & (w1 > -.02) & (w2 > -.02)
        if not k.any(): continue
        yy, xx = np.nonzero(k); q = w0[k][:, None] * att[t[0]] + w1[k][:, None] * att[t[1]] + w2[k][:, None] * att[t[2]]; out[yy + lo[1], xx + lo[0]] = q; m[yy + lo[1], xx + lo[0]] = True
    return out, m


S0 = np.array([.80, .615, .505])  # ortak ten: kişinin ton çarpanı bunun üstüne gelir
SKINS = ['young_caucasian_male2', 'young_caucasian_male', 'middleage_caucasian_male', 'old_caucasian_male', 'young_caucasian_female', 'young_caucasian_female2', 'middleage_caucasian_female', 'old_caucasian_female']
BROW = ['eyebrow012', 'eyebrow009', 'eyebrow008', 'eyebrow009', 'eyebrow002', 'eyebrow011', 'eyebrow003', 'eyebrow005']
FACE = (.622, .172, .998, .862); FW_, FH_ = 280, 512
WARP = (([0, .4, 1], [0, .2, 1]), ([0, .22, .78, 1], [0, .11, .89, 1]))

def skin_file(n): d = AS + 'skins/' + n + '/'; return d + [f for f in os.listdir(d) if f.endswith('.png')][0]


def face_cells(R):
    N = 1024; P = G(R.V[0], R.y0); f = BF[BODY][_m]; ft = BFT[BODY][_m]
    att = np.zeros((len(BT), 3)); att[ft.ravel()] = P[f.ravel()]; pos, cov = raster(BT, ft, att, N)
    J = lambda n: G(joint(R.V[0], n), R.y0); mouth = J('oris05____tail'); chin = J('jaw____tail'); nose = P[np.unique(f)]; nose = nose[np.argmin(nose[:, 2])]
    x, y, z = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]; ss = lambda a, b, q: (lambda t: t * t * (3 - 2 * t))(np.clip((q - a) / (b - a), 0, 1))
    k = (nose[1] - chin[1]) / .078  # yüz ölçüsü
    line = np.interp(x, np.array([0, .024, .045, .062, .074, .2]) * k, mouth[1] + np.array([.006, .008, .012, .028, .062, .062]) * k)
    beard = ss(0, .012 * k, line - y) * ss(chin[1] - .045 * k, chin[1] - .012 * k, y) * ss(-.028, -.052, z)
    lips = ss(1.25, .8, np.hypot(x / (.0275 * k), (y - mouth[1] + .001) / (.0098 * k)))
    under = ss(1.4, .8, np.hypot((x - .017 * k) / (.009 * k), (y - mouth[1] + .017 * k) / (.007 * k)))
    st = ss(mouth[1] + .001, mouth[1] + .006 * k, y) * ss(nose[1] - .0045 * k, nose[1] - .0105 * k, y) * ss(.036 * k, .028 * k, x) * (z < -.1)
    beard = np.maximum(beard * (1 - st), 0) * (1 - lips) * (1 - under * .75); st = st * (1 - lips)
    rng = np.random.default_rng(3); no = rng.random((N, N)); no = ndimage.gaussian_filter(no, (.6, 1.3)); no = np.clip((no - no.mean()) / no.std() * .13 + .8, 0, 1)
    hair_mask = np.clip((beard + st) * 1.25, 0, 1) * no
    H = {}; yy, xx = np.nonzero(st > .4); u0, v0, u1, v1 = FACE
    loc = lambda uu, vv: (float(np.interp((uu / N - u0) / (u1 - u0), *WARP[0])), float(np.interp((vv / N - v0) / (v1 - v0), *WARP[1])))
    a, b = loc(xx.min(), yy.min()), loc(xx.max(), yy.max()); H['stache'] = [a[0], a[1], b[0], b[1]]
    ey = J('orbicularis03.L____tail'); q = P[np.unique(f)]; e = np.unique(f)[np.argmin(np.linalg.norm(q - (ey - [0, .012, 0]), axis=1))]; H['brow'] = loc(hd_uv[e, 0] * N, (1 - hd_uv[e, 1]) * N)[0]  # bu çizginin üstü kaş
    front = ((pos[..., 2] < -.09) & (y > mouth[1]) & (y < mouth[1] + .06 * k) & cov)
    for i, (sk, br) in enumerate(zip(SKINS, BROW)):
        a = load_px(skin_file(sk), N)[..., :3]; m = np.median(a[front], 0); a = np.clip(a / m * S0, 0, 1)
        # saç dibi sakallı görünmesin: kafa derisindeki koyu benekleri yumuşat
        c = load_clo(f'{AS}eyebrows/{br}/{br}.mhclo'); r = c['ref']; ii = r[:, :3].astype(int); uv = (hd_uv[ii] * r[:, 3:6, None]).sum(1)
        t = np.zeros((len(uv), 2)); t[c['F'].ravel()] = c['T'][c['FT'].ravel()]; q, qm = raster(uv, c['F'], t, N); tex = load_px(f'{AS}eyebrows/{br}/{br}.png', 512)[..., 3]
        bm = np.where(qm, ndimage.map_coordinates(tex, [(1 - q[..., 1]) * 511, q[..., 0] * 511], order=1), 0)
        mask = np.maximum(np.clip(bm * 1.15, 0, 1), hair_mask if i < 4 else 0)
        rgb = dilate(a, cov); full = np.dstack([rgb, 1 - mask * .94]); u0, v0, u1, v1 = [int(round(t * N)) for t in FACE]; full = full[v0:v1, u0:u1]
        gx = np.interp((np.arange(FW_ * 2) + .5) / (FW_ * 2), WARP[0][1], WARP[0][0]) * full.shape[1] - .5; gy = np.interp((np.arange(FH_ * 2) + .5) / (FH_ * 2), WARP[1][1], WARP[1][0]) * full.shape[0] - .5
        Y, X = np.meshgrid(gy, gx, indexing='ij'); big = np.stack([ndimage.map_coordinates(full[..., k], [Y, X], order=1, mode='nearest') for k in range(4)], -1); AT.put(f'face{i}', resize(big, FW_, FH_))
    # el ve düz ten
    a = load_px(skin_file(SKINS[0]), 1024)[..., :3]; f = BF[BODY]; t = BFT[BODY]; h = (W0[f][..., [BI['haL'], BI['haR'], BI['fiL'], BI['fiR']]].sum(-1).max(1) > .02); cov = coverage(BT, t[h], 1024); m = np.median(a[cov], 0); hw = np.zeros((len(BT), 1)); hw[t.ravel(), 0] = W0[f][..., [BI['haL'], BI['haR'], BI['fiL'], BI['fiR']]].sum(-1).ravel(); hw, _ = raster(BT, t[h], hw, 1024); m = np.median(a[cov & (hw[..., 0] > .9)], 0); a = np.clip(a / m * S0, 0, 1); hw = ss(.55, .98, hw[..., :1]); a = dilate(a * hw + S0 * (1 - hw), cov); uv = BT[np.unique(t[h])]
    global HANDBOX; HANDBOX = (uv[:, 0].min() - .004, 1 - uv[:, 1].max() - .004, uv[:, 0].max() + .004, min(1, 1 - uv[:, 1].min() + .004)); u0, v0, u1, v1 = [int(round(q * 1024)) for q in HANDBOX]
    AT.put('hand', np.dstack([resize(a[v0:v1, u0:u1], 256, 128), np.ones((128, 256))]))
    AT.put('skin', np.dstack([np.tile(S0, (48, 48, 1)) * (1 + ndimage.gaussian_filter(rng.standard_normal((48, 48)), 2)[..., None] * .06), np.ones((48, 48))]))
    e = load_px(AS + 'eyes/materials/brown_eye.png', 512); AT.put('eye', np.dstack([resize(e[..., :3], 96, 96), np.ones((96, 96))]))
    return H


def fill(name, rgb, w=16, h=16, noise=0): r = np.random.default_rng(5).standard_normal((h, w, 1)); AT.put(name, np.dstack([np.clip(np.tile(np.array(rgb, float), (h, w, 1)) + r * noise, 0, 1), np.ones((h, w))]))


face_map = cell_map(FACE, 'face0', WARP)
def flat(name):
    def f(uv): x, y, w, h = AT.c[name]; return np.c_[x + 2 + (uv[:, 0] % 1) * (w - 4), y + 2 + (uv[:, 1] % 1) * (h - 4)]
    return f


# ------------------------------------------------------------------ ağ araçları
def clip(p, f):
    """f(köşe) > 0 olan kısmı bırakır, kenarı düzgün keser"""
    d = f(p.P); out = []; new = {}; add = {k: [] for k in ('P', 'N', 'UV', 'W', 'S', 'M', 'A')}; n = len(p.P)
    def mid(i, j):
        k = (min(i, j), max(i, j))
        if k not in new:
            t = d[k[0]] / (d[k[0]] - d[k[1]]); new[k] = n + len(new)
            for q in add: v = getattr(p, q); add[q].append(v[k[0]] if q == 'S' else v[k[0]] * (1 - t) + v[k[1]] * t)
        return new[k]
    for t in p.F:
        s = [d[i] > 0 for i in t]; c = sum(s)
        if c == 3: out.append(t)
        elif c:
            while not (s[0] and (c == 1 or not s[2]) if c == 1 else (s[0] and s[1])): t = np.roll(t, -1); s = [d[i] > 0 for i in t]
            a, b, e = t
            if c == 1: out.append([a, mid(a, b), mid(a, e)])
            else: m1, m2 = mid(b, e), mid(a, e); out += [[a, b, m1], [a, m1, m2]]
    q = object.__new__(Part); q.F = np.array(out, np.int64).reshape(-1, 3)
    for k in add: setattr(q, k, np.concatenate([getattr(p, k), np.array(add[k]).reshape(-1, *getattr(p, k).shape[1:])]) if add[k] else getattr(p, k))
    return q


def norms(P, F):
    n = np.zeros_like(P); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def lap(P, F, it, k=.5, fix=None):
    from scipy.sparse import coo_matrix
    n = len(P); e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1; d = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    for _ in range(it):
        Q = P + ((A @ P) / d[:, None] - P) * k
        P = Q if fix is None else fix(Q)
    return P


def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


class Dress:
    """bir bedenin parçalarını üretir"""
    def __init__(s, R): s.R = R; s.P = [G(v, R.y0) for v in R.V]; s.N = [norms(p, BF[BODY]) for p in s.P]; s.ARM = [BI[b + d] for b in ('up', 'lo', 'ha', 'fi') for d in 'LR']
    # ---- vücut bölgesi
    def body(s, sel, cell, slot, v=0, morph=None):
        f, t = BF[BODY][sel], BFT[BODY][sel]; return Part(s.P[v], f, BT, t, W0, SLOT[slot], cell, morph, s.N[v])
    def head(s, v):
        f, t = BF[BODY], BFT[BODY]; P = s.P[v]; hw = (W0[:, BI['head']] + W0[:, BI['neck']])[f].min(1); c = P[f].mean(1); jn = s.R.j
        k = s.R.j['head'][1] / 1.65; main = _m
        # boyun + yaka açıklığı: göğüs üstünün orta bölümü
        neck = (c[:, 1] > jn['neck'][1] - .115 * k) & (np.abs(c[:, 0]) < .135 * k + np.maximum(0, c[:, 1] - jn['neck'][1] + .02) * 1.2) & (W0[f][..., s.ARM].sum(-1).max(1) < .4)
        V = s.R.V[v]; mo_ = np.zeros((len(BV), 4)); s.P[v] = P = P - s.N[v] * (.013 * ss(jn['neck'][1] - .015 * k, jn['neck'][1] - .07 * k, P[:, 1]) * ss(.19 * k, .155 * k, np.abs(P[:, 0])))[:, None]
        for r in ('eye-left-closure', 'eye-right-closure'): a = target('expression/units/caucasian/' + r); i = a[:, 0].astype(int); mo_[i, 0] += a[:, 2] * .1; mo_[i, 1] += -a[:, 3] * .1
        a = target('expression/units/caucasian/mouth-open'); i = a[:, 0].astype(int); mo_[i, 2] += a[:, 2] * .1 * .55; mo_[i, 3] += -a[:, 3] * .1 * .55
        low_ = neck & ~_neck & ~main & (c[:, 1] < jn['neck'][1] + .03 * k); p = join([s.body(((hw > .5) | neck) & main, face_map, 'skin', v, mo_), s.body((((hw > .5) | neck) & _neck & ~main) | low_, flat('skin'), 'skin', v, mo_)])
        ins = (hw > .5) & ~main & ~_neck & (np.linalg.norm(c - G(joint(V, 'oris05____tail'), s.R.y0), axis=1) < .05); q = s.body(ins, flat('mouth'), 'raw', v, mo_); s.mo = mo_
        c = load_clo(AS + 'eyes/low-poly/low-poly.mhclo'); Q, W = fit(c, V); W[:] = 0; W[:, BI['head']] = 1; e = Part(G(Q, s.R.y0), c['F'], c['T'], c['FT'], W, SLOT['raw'], cell_map((0, 0, 1, 1), 'eye'))
        return join([p, q, e])
    def covered(s, p):
        """örtü altında kalan kulak, kafa ve ense yüzlerini at"""
        J = lambda n: G(joint(s.R.V[0], n), s.R.y0); chin = J('jaw____tail'); eye = J('eye.L____head'); k = s.R.j['head'][1] / 1.65; mid = (chin[1] + eye[1]) / 2; hh = (eye[1] - chin[1]) / 2 + .04 * k
        return clip(p, lambda X: np.minimum(1.22 - np.hypot(X[:, 0] / (.059 * k), (X[:, 1] - mid - .012 * k) / hh), eye[2] + .075 * k - X[:, 2]))
    def limb(s, dele, bones, ymin=-1, long=False):
        """kıyafetin örtmediği kol/el/bacak"""
        f = BF[BODY]; t = BFT[BODY]; w = W0[f][..., [BI[b + d] for b in bones for d in 'LR']].sum(-1).mean(1); hid = np.isin(f, list(dele)).all(1); c = s.P[0][f].mean(1); sel = (w > .5) & ~hid & (c[:, 1] > ymin)
        if long: d = np.min([((c - s.R.j['lo' + k]) @ (s.R.j['ha' + k] - s.R.j['lo' + k])) / np.sum((s.R.j['ha' + k] - s.R.j['lo' + k]) ** 2) + 9 * (np.sign(c[:, 0]) != (-1 if k == 'L' else 1)) for k in 'LR'], 0); sel &= (d > .8) & (d < 5)
        hand = W0[f][..., [BI[b + d] for b in ('ha', 'fi') for d in 'LR']].sum(-1).max(1) > .02; out = []
        if (sel & hand).any() and 'ha' in bones: out.append(s.body(sel & hand, cell_map(HANDBOX, 'hand'), 'skin'))
        if (sel & ~hand).any(): out.append(s.body(sel & ~hand, flat('skin'), 'skin'))
        return join(out) if out else None
    # ---- hazır kıyafet
    def clo(s, path, pick, cell, slot, v=0):
        c = load_clo(path); Q, W = fit(c, s.R.V[v]); P = G(Q, s.R.y0); F, FT = c['F'], c['FT']; m = pick(c, P) if pick else np.ones(len(F), bool); W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
        sl = slot(c, P) if callable(slot) else SLOT[slot]; return Part(P, F[m], c['T'], FT[m], W, sl, cell), c['del']
    def over(s, p, under, off=.007):
        """üst giysinin eteğini pantolonun dışında tut"""
        from scipy.sparse import coo_matrix
        y0, y1 = s.R.j['hips'][1] - .12, s.R.j['chest'][1] - .05; m = np.nonzero((p.P[:, 1] < y1) & (p.W[:, s.ARM].sum(1) < .3))[0]; D = np.zeros(len(p.P)); U = np.zeros((len(p.P), 3))
        for q in under:
            K = q.P[q.P[:, 1] > y0 - .05]; cz = np.median(K[:, 2])
            for i in m:
                a = p.P[i]; k = K[np.abs(K[:, 1] - a[1]) < .035]
                if not len(k): continue
                d = np.array([a[0], a[2] - cz]); r = np.linalg.norm(d); d /= r; e = np.c_[k[:, 0], k[:, 2] - cz]; al = e @ d; pr = np.abs(e @ np.array([-d[1], d[0]])); al = al[(pr < .035) & (al > 0)]; U[i] = [d[0], 0, d[1]]
                if len(al): D[i] = max(D[i], al.max() + off - r)
        key, inv = np.unique(np.round(p.P, 5), axis=0, return_inverse=True); inv = inv.ravel(); n = len(key); g = np.zeros(n); np.maximum.at(g, inv, D); e = inv[np.concatenate([p.F[:, [0, 1]], p.F[:, [1, 2]], p.F[:, [2, 0]]])]; e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1; w = np.maximum(np.asarray(A.sum(1)).ravel(), 1); h = g.copy()
        for _ in range(12): h = np.maximum(g, h * .4 + (A @ h) / w * .6)
        p.P = p.P + U * h[inv][:, None]; return p
    # ---- gövde çevresini saran yüzey (etek, önlük, kemer): polar yarıçap
    def tube(s, ys, off, seg=28, a0=0, a1=2 * np.pi, src=None, mono=False, legs=True):
        P = np.concatenate([s.P[0][np.unique(BF[BODY])]] + [q.P for q in (src or [])]); W = np.concatenate([W0[np.unique(BF[BODY])]] + [q.W for q in (src or [])]); keep = W[:, s.ARM].sum(1) < .25; P = P[keep]; jn = s.R.j; B = 72; rows = []
        cz = lambda y: np.interp(y, [jn['shL'][1], jn['hips'][1], jn['chest'][1], jn['neck'][1]], [jn['shL'][2] + .01, .0, -.02, -.01]); prev = None
        for i, y in enumerate(ys):
            q = P[np.abs(P[:, 1] - y) < .03]; a = np.arctan2(q[:, 0], -(q[:, 2] - cz(y))); r = np.hypot(q[:, 0], q[:, 2] - cz(y)); b = ((a / (2 * np.pi)) % 1 * B).astype(int) % B; R = np.zeros(B); np.maximum.at(R, b, r)
            ang = np.arange(B) / B * 2 * np.pi; pts = np.c_[np.sin(ang), np.cos(ang)] * R[:, None]; sup = (pts @ np.c_[np.sin(ang), np.cos(ang)].T).max(0)  # destek → dışbükey kabuk
            R = np.min([sup[(np.arange(B) + k) % B] / max(np.cos(k / B * 2 * np.pi), .2) for k in range(-14, 15)], 0); R = ndimage.gaussian_filter1d(R, 1.5, mode='wrap') + (off(y) if callable(off) else off)
            if mono and prev is not None: R = np.maximum(R, prev + mono * (ys[i - 1] - y))
            prev = R; A = np.linspace(a0, a1, seg + 1); rr = np.interp(A % (2 * np.pi), np.arange(B + 1) / B * 2 * np.pi, np.r_[R, R[0]]); rows.append(np.c_[np.sin(A) * rr, np.full(seg + 1, y), cz(y) - np.cos(A) * rr])
        Q = np.array(rows).reshape(-1, 3); n = seg + 1; F = []
        for i in range(len(ys) - 1):
            for k in range(seg): a, b = i * n + k, i * n + k + 1; F += [[a, a + n, b], [b, a + n, b + n]]
        F = np.array(F)[:, ::-1]; y = Q[:, 1]; hy, ky = jn['thL'][1], jn['shL'][1]; W = np.zeros((len(Q), len(BONES)))
        up = np.interp(y, [jn['spine'][1], jn['chest'][1]], [0, 1]); hp = ss(jn['spine'][1] + .05, jn['spine'][1] - .06, y); W[:, BI['hips']] = hp; W[:, BI['chest']] = (1 - hp) * up; W[:, BI['spine']] = (1 - hp) * (1 - up)
        if legs:
            t = ss(hy + .03, hy - .22, y) * .88; sh = ss(ky + .12, ky - .16, y) * .7; sd = ss(-.11, .11, Q[:, 0]); W *= (1 - t)[:, None]
            for d, k in (('L', 1 - sd), ('R', sd)): W[:, BI['th' + d]] += t * k * (1 - sh); W[:, BI['sh' + d]] += t * k * sh
        uv = np.c_[np.tile(np.linspace(0, 1, n), len(ys)), np.repeat(np.linspace(1, 0, len(ys)), n)]; return Q, F, uv, W
    # ---- başörtüsü: vücut yüzeyinden gerilen kumaş
    def scarf(s, tops):
        from scipy.spatial import cKDTree
        P = s.P[0]; jn = s.R.j; f = BF[BODY]; k = jn['head'][1] / 1.65; J = lambda n: G(joint(s.R.V[0], n), s.R.y0); chin = J('jaw____tail'); eye = J('eye.L____head')
        uq = np.unique(f); hw_ = np.abs(P[uq][np.abs(P[uq][:, 1] - eye[1] - .05 * k) < .012][:, 0]).max(); uq = uq[~((np.abs(P[uq][:, 0]) > hw_ * .97) & (P[uq][:, 1] < eye[1] + .05 * k) & (P[uq][:, 1] > chin[1] + .01))]
        q = P[uq]; q = q[(q[:, 1] > jn['neck'][1] - .26 * k) & (W0[uq][:, s.ARM].sum(1) < .5)]; pts = np.concatenate([q + norms(P, f)[uq][(P[uq][:, 1] > jn['neck'][1] - .26 * k) & (W0[uq][:, s.ARM].sum(1) < .5)] * .009] + [t.P + t.N * .007 for t in tops]); pts = pts[pts[:, 1] > jn['neck'][1] - .26 * k]
        # ışın ızgarası: tepede küre, göz hizasından aşağıda silindir
        n = 48; hd_ = q[q[:, 1] > eye[1]]; yc = eye[1] + .01; zc = (hd_[:, 2].min() + hd_[:, 2].max()) / 2; el = np.linspace(np.pi / 2, 0, 13); ys = np.linspace(yc, jn['neck'][1] - .17 * k, 26)[1:]; an = np.linspace(-np.pi, np.pi, n + 1)
        O = np.array([[[0, yc, zc]] * (n + 1)] * len(el) + [[[0, y, zc]] * (n + 1) for y in ys]); D = np.array([[[np.cos(e) * np.sin(a), np.sin(e), -np.cos(e) * np.cos(a)] for a in an] for e in el] + [[[np.sin(a), 0, -np.cos(a)] for a in an]] * len(ys)); m, w = O.shape[:2]; H = np.zeros((m, w))
        for r in range(m):
            for c in range(w): d = pts - O[r, c]; t = d @ D[r, c]; u = np.linalg.norm(d - t[:, None] * D[r, c], axis=1); g = (u < .017 * k) & (t > 0); H[r, c] = t[g].max() if g.any() else 0
        yy = O[..., 1]; dn = ss(chin[1] - .012, jn['neck'][1] - .03 * k, yy); wa = hw_ + .008 + .028 * dn; wb = np.where(np.abs(an) < np.pi / 2, .060 * k + .045 * dn, .075 * k + .02 * dn); mn = 1 / np.sqrt((np.sin(an) / wa) ** 2 + (np.cos(an) / wb) ** 2) * (yy < yc - 1e-6); H = np.minimum(np.maximum(H, mn), .150 * k); Rr = H.copy()
        for it in range(26):
            Rr[:, 0] = Rr[:, -1] = (Rr[:, 0] + Rr[:, -1]) / 2; e = np.c_[Rr[:, -2], Rr, Rr[:, 1]]; e = np.r_[e[:1], e, e[-1:]]; a_ = (e[1:-1, :-2] + e[1:-1, 2:] + e[:-2, 1:-1] + e[2:, 1:-1]) / 4; Rr = Rr * .4 + a_ * .6; Rr[0] = Rr[0].mean()
            if it < 22: Rr = np.maximum(Rr, H - .0015)
        X = (O + D * Rr[..., None]).reshape(-1, 3); I = np.arange(m * w).reshape(m, w); a_, b_, c_, d_ = I[:-1, :-1].ravel(), I[:-1, 1:].ravel(), I[1:, :-1].ravel(), I[1:, 1:].ravel(); F = np.r_[np.c_[a_, b_, d_], np.c_[a_, d_, c_]]; F = F[np.linalg.norm(np.cross(X[F[:, 1]] - X[F[:, 0]], X[F[:, 2]] - X[F[:, 0]]), axis=1) > 1e-9]
        if (norms(X, F) * D.reshape(-1, 3)).sum() < 0: F = F[:, ::-1]
        v = uq[cKDTree(P[uq]).query(X)[1]]
        # çene altı–göğüs arası dökümlü kıvrımlar
        a = np.arctan2(X[:, 0], -X[:, 2]); low = ss(chin[1] + .02, chin[1] - .07, X[:, 1]); fold = np.sin(a * 5 + X[:, 1] * 46 + np.abs(X[:, 0]) * 40) * .0045 * low; X = X + norms(X, F) * fold[:, None]; NX = norms(X, F)
        W = W0[v].copy(); hd = ss(chin[1] - .035, chin[1] + .02, X[:, 1]); W *= (1 - hd)[:, None]; W[:, BI['head']] += hd; W /= W.sum(1, keepdims=True)
        uv = np.c_[np.tile(np.linspace(0, 1, w), m) * .98 + .01, (X[:, 1] - X[:, 1].min()) / np.ptp(X[:, 1]) * .98 + .01]; mid = (chin[1] + eye[1]) / 2; p = Part(X, F, uv, F, W, SLOT['acc'], flat('fold'))
        hw, ht, hb = .060 * k, (eye[1] - chin[1]) / 2 + .050 * k, (eye[1] - chin[1]) / 2 + .012 * k
        def keep(X): dy = X[:, 1] - mid; e = np.hypot(X[:, 0] / hw, dy / np.where(dy > 0, ht, hb)) - 1; return np.where(X[:, 2] < eye[2] + .055 * k, e, 1)
        p = clip(p, keep); low = lambda X: X[:, 1] - (jn['neck'][1] - .13 * k + .055 * k * np.minimum(np.abs(X[:, 0]) / .12, 1.4) + .02 * k * np.sin(np.arctan2(X[:, 0], -X[:, 2]) * 3)); return clip(p, low)


def dresser(R, H):
    """bedenin parça tablosu: ad → (Part, [yakın, orta] üçgen sayıları)"""
    LONG = {'kot', 'uzun', 'kazak', 'takim', 'mont', 'cizgili', 'gomlek'}; bots = []; D = Dress(R); K = R.k; out = {}; C = AS + 'clothes/'; dele = {}
    kk = R.j['head'][1] / 1.65
    big = lambda c, P: (lambda l: np.array([np.bincount(l)[l[t[0]]] for t in c['F']]))(comps(len(P), c['F']))
    def ycomp(c, P): l = comps(len(P), c['F']); return np.array([P[l == l[t[0]]][:, 1].min() for t in c['F']])
    jeansF = lambda c, P: big(c, P) == 886
    notJ = lambda c, P: big(c, P) != 886
    hipy = R.j['hips'][1]
    def with_arms(p, de, long=False):
        a = D.limb(() if long else de, ('up', 'lo', 'ha', 'fi'), long=long); return join([p, a]) if a else p
    def top(name, path, cell, pick, slot='top', hi=1500, mid=420):
        p, de = D.clo(path, pick, cell, slot); dele[name] = de; p = D.over(p, bots); out['t_' + name] = (with_arms(p, de, name in LONG), (hi + 700, mid + 170)); return p
    def shoes(n, socks): return D.clo(f'{C}{n}/{n}.mhclo', None if socks else lambda c, P: big(c, P) > 200, CELL[n], lambda c, P: np.where(np.bincount(comps(len(P), c['F']))[comps(len(P), c['F'])] > 200, SLOT['shoe'], SLOT['raw']))[0]
    def bottom(name, p, sh, hi=900, mid=260, socks=False, ex=None): q = [p, shoes(sh, socks)] + ([ex] if ex is not None else []); out['b_' + name] = (join(q), (hi + 700, mid + 160))
    def hair(name, f=None, hi=1300, mid=420):
        path = f'{AS}hair/{name}/{name}.mhclo'; p, _ = D.clo(path, None, CELL[name], 'hair'); c = R.j['head'] + [0, .07, -.03]; q = p.P - c; p.P = p.P + q * (GROW.get(name, 0) * ss(-.02, .06, q[:, 1]))[:, None]; q /= np.linalg.norm(q, axis=1, keepdims=True); p.N = p.N * .55 + q * .6; p.N /= np.linalg.norm(p.N, axis=1, keepdims=True)
        W = np.zeros_like(p.W); W[:, BI['head']] = 1; lo = ss(R.j['neck'][1] + .05, R.j['neck'][1] - .06, p.P[:, 1])[:, None]; p.W = W * (1 - lo) + p.W * lo
        if f: p = clip(p, f)
        return p, (hi, mid)
    J = lambda n: G(joint(R.V[0], n), R.y0); eye = J('eye.L____head'); topy = D.P[0][np.unique(BF[BODY])][:, 1].max()
    for v in range(len(R.V)): out[f'h_{v}'] = (D.head(v), (2300, 620))
    if K in 'GW':
        for v in range(len(R.V)): out[f'h_{v + (2 if K == "W" else 0)}'] = (D.covered(out[f'h_{v}'][0]), (1500, 420))
    def cap(name, path, cell): p, _ = D.clo(path, None, flat(cell), 'acc'); W = np.zeros_like(p.W); W[:, BI['head']] = 1; p.W = W; out['x_' + name] = (p, (700, 200)); return p
    def under(cp):  # şapkanın altından görünen saç
        rim = np.percentile(cp.P[:, 1], 8); fr, bk = cp.P[cp.P[:, 2] < eye[2] + .06][:, 1].min(), cp.P[cp.P[:, 2] > R.j['head'][2] + .05][:, 1].min(); return lambda X: np.interp(X[:, 2], [eye[2], R.j['head'][2] + .1], [fr, bk]) + .012 - X[:, 1]
    def specs():
        P, F = [], []; n0 = 0; er = J('eye.R____head')
        def bar(a, b, r):
            nonlocal n0; a, b = np.array(a), np.array(b); d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, [0, 1, .01]); u /= np.linalg.norm(u); w = np.cross(d, u); q = [c + (u * x + w * y) * r for c in (a, b) for x, y in ((1, 1), (-1, 1), (-1, -1), (1, -1))]; P.extend(q); F.extend([[n0 + i, n0 + (i + 1) % 4, n0 + 4 + i] for i in range(4)] + [[n0 + (i + 1) % 4, n0 + 4 + (i + 1) % 4, n0 + 4 + i] for i in range(4)]); n0 += 8
        z = eye[2] - .034 * kk; r = .021 * kk
        for e in (eye, er):
            pt = [np.array([e[0] + np.cos(t) * r * 1.12, e[1] - .002 + np.sin(t) * r * .85, z]) for t in np.linspace(0, 2 * np.pi, 13)]
            for a, b in zip(pt, pt[1:]): bar(a, b, .0014)
            sx = np.sign(e[0]); bar([e[0] + sx * r * 1.12, e[1] + .004, z], [sx * .076 * kk, e[1] + .006, R.j['head'][2] + .01], .0014)
        bar([er[0] * .36, eye[1] + .004, z], [eye[0] * .36, eye[1] + .004, z], .0014); P = np.array(P); F = np.array(F); W = np.zeros((len(P), len(BONES))); W[:, BI['head']] = 1; out['x_gozluk'] = (Part(P, F, P[:, :2] * 0 + .5, F, W, SLOT['raw'], flat('dark')), (999, 90))
    def shell(ycut):
        """pardösü üstü: yardımcı tayt ağından bol kesim"""
        m = BG == 'helper-tights'; F = BF[m]; P = D.P[0]; w = W0[F][..., D.ARM].sum(-1).mean(1); c = P[F].mean(1); wr = R.j['haL'][1]; sel = (c[:, 1] > ycut) | (w > .5); hand = W0[F][..., [BI[b + d] for b in ('ha', 'fi') for d in 'LR']].sum(-1).mean(1) < .35; F = F[sel & hand]; v, F = np.unique(F, return_inverse=True); F = F.reshape(-1, 3)
        X = P[v] + norms(P, BF[m])[v] * .013; X = lap(X, F, 6, .5); X += norms(X, F) * .005; return X, F, W0[v] / W0[v].sum(1, keepdims=True)
    def coat():
        yc = R.j['chest'][1] - .02; X, F, W = shell(yc - .03); a = W[:, D.ARM].sum(1); ang = np.arctan2(X[:, 0], -X[:, 2]) / (2 * np.pi) + .5
        uv = np.where((a > .5)[:, None], np.c_[.03 + ((X[:, 2] * 3) % 1) * .2, .1 + X[:, 1] * .4], np.c_[ang, .62 + (X[:, 1] - yc) * .9]); p = Part(X, F, uv, F, W, SLOT['top'], flat('coat')); p = clip(p, lambda Q: np.where(W0.shape[0] and np.abs(Q[:, 0]) > .2 * kk, 1, Q[:, 1] - yc + .004))
        ys = [yc, yc - .03, yc - .08, yc - .14] + list(np.linspace(hipy + .02, R.j['ftL'][1] + .16 * kk, 9)); body = clip(p, lambda Q: np.where(np.abs(Q[:, 0]) > .19 * kk, -1, 1)); Q, G_, u2, W2 = D.tube(ys, lambda y: .004 if y > yc - .01 else .009 if y > hipy + .1 else .016 + .02 * ss(.75 * kk, .35 * kk, y), 30, src=[body], mono=.075)
        a = np.arctan2(Q[:, 0], -Q[:, 2]); low = ss(hipy, R.j['shL'][1], Q[:, 1]); Q = Q + np.c_[np.sin(a), a * 0, -np.cos(a)] * (np.sin(a * 7) * .010 * low)[:, None]; u2 = np.c_[(u2[:, 0] + .5), .62 * u2[:, 1]]; u2[:, 0] = np.where(u2[:, 0] > 1, u2[:, 0] - 1, u2[:, 0]); t = Part(Q, G_, np.c_[np.abs(u2[:, 0]), u2[:, 1]], G_, W2, SLOT['top'], flat('coat'))
        q = join([p, t]); ar = D.limb({i for i in range(13380) if W0[i, [BI['haL'], BI['haR'], BI['fiL'], BI['fiR']]].sum() < .5}, ('up', 'lo', 'ha', 'fi')); out['t_pardosu'] = (join([q, ar]), (2300, 640)); return q
    TR = lambda: D.clo(C + 'male_elegantsuit01/male_elegantsuit01.mhclo', lambda c, P: big(c, P) < 3000, CELL['kumas'], 'bottom')[0]
    JE = lambda: D.clo(C + 'male_casualsuit04/male_casualsuit04.mhclo', jeansF, CELL['jean'], 'bottom')[0]
    if K == 'M':
        bots = [TR(), JE()]
        T = {n: top(n, *a) for n, a in {
            'kot': (C + 'male_casualsuit01/male_casualsuit01.mhclo', CELL['kot'], DENIM), 'uzun': (C + 'male_casualsuit02/male_casualsuit02.mhclo', CELL['uzun'], notJ), 'cizgili': (C + 'male_casualsuit03/male_casualsuit03.mhclo', CELL['cizgili'], notJ),
            'tisort': (C + 'male_casualsuit04/male_casualsuit04.mhclo', CELL['tisort'], notJ), 'mont': (C + 'male_casualsuit05/male_casualsuit05.mhclo', CELL['mont'], notJ, MONT), 'polo': (POLO, CELL['polo'], None), 'kazak': (KAZAK, CELL['kazak'], None),
            'takim': (C + 'male_elegantsuit01/male_elegantsuit01.mhclo', CELL['takim'], lambda c, P: big(c, P) > 3000, SUIT, 2100, 560), 'tulum': (C + 'male_worksuit01/male_worksuit01.mhclo', CELL['tulum'], None, WORK, 1900, 520)}.items()}
        bottom('kot', D.clo(C + 'male_casualsuit04/male_casualsuit04.mhclo', jeansF, CELL['jean'], 'bottom')[0], 'shoes05'); bottom('kumas', D.clo(C + 'male_elegantsuit01/male_elegantsuit01.mhclo', lambda c, P: big(c, P) < 3000, CELL['kumas'], 'bottom')[0], 'shoes03')
        out['b_yok'] = (shoes('shoes03', False), (700, 160))
        for h in ('short01', 'short02', 'short04'): out['s_' + h] = hair(h)
        cp = cap('kasket', EX + 'hats01/clothes/jujube_newsboy_cap/jujube_newsboy_cap.mhclo', 'white'); out['s_alt'] = hair('short04', under(cp), 700, 200); cap('polis', EX + 'hats01/clothes/toigo_maga_hat/toigo_maga_hat.mhclo', 'white'); specs()
        # polis: kemer, telsiz, sırt/göğüs yazısı
        sh = T['polo']; y = hipy + .05; Q, F, uv, W = D.tube([y + .024, y - .022], .017, 24, src=[sh], legs=False); belt = [Part(Q, F, uv, F, W, SLOT['raw'], flat('dark'))]
        def box(c, d, b, cell='dark', slot='raw'):
            P = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) * d / 2 + c; f = np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]]); P = P[f.ravel()]; f = np.arange(36).reshape(-1, 3); W = np.zeros((36, len(BONES))); W[:, BI[b]] = 1; return Part(P, f, P[:, :2] * 0 + .5, f, W, SLOT[slot], flat(cell))
        r = np.abs(Q[:, 0]).max(); belt += [box([r + .01, y - .06, .01], [.035, .15, .07], 'hips'), box([-r - .008, y - .01, -.03], [.03, .07, .05], 'hips'), box([-.07, y - .005, np.abs(Q[:, 2]).max() * .95 + .0], [.05, .06, .03], 'hips')]
        for back, yy, hh, hw in ((1, 1.36 * kk, .032, .115), (0, 1.375 * kk, .016, .048)):
            cx = 0 if back else .075; q = clip(clip(clip(clip(clip(sh, lambda X: X[:, 1] - yy + hh), lambda X: yy + hh - X[:, 1]), lambda X: X[:, 0] - cx + hw), lambda X: cx + hw - X[:, 0]), lambda X: (X[:, 2] - R.j['chest'][2]) * (1 if back else -1)); u = np.unique(q.F); q.P = q.P + q.N * .003; q.S = np.full(len(q.P), SLOT['raw']); x, y_, w, h = AT.c['polis']; k = (q.P[:, 0] - cx) / hw * (.5 if back else -.5) + .5; q.UV = np.c_[x + 1 + k.clip(0, 1) * (w - 2), y_ + 1 + ((yy + hh - q.P[:, 1]) / (2 * hh)).clip(0, 1) * (h - 2)]; belt.append(q)
        out['x_polis_kemer'] = (join(belt), (600, 200))
        ys = np.linspace(1.33 * kk, .58 * kk, 8); Q, F, uv, W = D.tube(ys, .013, 12, -1.15, 1.15, src=[T['tisort'], T['kazak'], *bots], mono=1e-6); out['x_onluk'] = (Part(Q, F, uv, F, W, SLOT['raw'], flat('onluk')), (300, 100))
    if K == 'E':
        bots = [TR()]
        top('takim', C + 'male_elegantsuit01/male_elegantsuit01.mhclo', CELL['takim'], lambda c, P: big(c, P) > 3000, SUIT, 2100, 560); top('kazak', KAZAK, CELL['kazak'], None); top('cizgili', C + 'male_casualsuit03/male_casualsuit03.mhclo', CELL['cizgili'], notJ)
        bottom('kumas', D.clo(C + 'male_elegantsuit01/male_elegantsuit01.mhclo', lambda c, P: big(c, P) < 3000, CELL['kumas'], 'bottom')[0], 'shoes03')
        cp = cap('kasket', EX + 'hats01/clothes/jujube_newsboy_cap/jujube_newsboy_cap.mhclo', 'white'); out['s_alt'] = hair('short04', under(cp), 700, 200); out['s_kel'] = hair('short02', lambda X: np.minimum(topy - .066 - X[:, 1] + .012 * np.sin(X[:, 0] * 90), X[:, 2] - (R.j['head'][2] - .012) + .01 * np.sin(X[:, 1] * 160)), 800, 240); specs()
    if K == 'W':
        bots = [D.clo(C + 'female_casualsuit01/female_casualsuit01.mhclo', jeansF, CELL['wjean'], 'bottom')[0]]
        top('wtisort', C + 'female_casualsuit01/female_casualsuit01.mhclo', CELL['wtisort'], notJ); e, de = D.clo(ETEK, None, CELL['etek'], 'bottom'); bots.append(e); g = top('gomlek', C + 'female_elegantsuit01/female_elegantsuit01.mhclo', CELL['gomlek'], lambda c, P: big(c, P) > 900); kz = top('kazak', KAZAK, CELL['kazak'], None); ct = coat()
        jn = D.clo(C + 'female_casualsuit01/female_casualsuit01.mhclo', jeansF, CELL['wjean'], 'bottom')[0]; bottom('kot', jn, 'shoes05'); bottom('etek', e, 'shoes03', 1100, 320, True); out['b_yok'] = (join([clip(jn, lambda X: R.j['shL'][1] + .02 - X[:, 1]), shoes('shoes03', False)]), (900, 220))
        for h in ('long01', 'ponytail01', 'braid01'): out['s_' + h] = hair(h, (lambda X: X[:, 1] - R.j['chest'][1] - .05 - .03 * np.sin(X[:, 0] * 45) - np.abs(X[:, 0]) * .25) if h == 'long01' else None, 1500, 480)
        out['x_ortu'] = (D.scarf([kz, ct]), (1500, 420)); specs();
    if K == 'G':
        e, de = D.clo(ETEK, None, CELL['etek'], 'bottom'); bots = [e]; kz = top('kazak', KAZAK, CELL['kazak'], None); ct = coat(); bottom('etek', e, 'shoes03', 1100, 320, True); jn = D.clo(C + 'female_casualsuit01/female_casualsuit01.mhclo', jeansF, CELL['wjean'], 'bottom')[0]; out['b_yok'] = (join([clip(jn, lambda X: R.j['shL'][1] + .02 - X[:, 1]), shoes('shoes03', False)]), (900, 220))
        out['x_ortu'] = (D.scarf([kz, ct]), (1500, 420)); specs();
    if K == 'K':
        bots = [JE()]
        top('tisort', C + 'male_casualsuit04/male_casualsuit04.mhclo', CELL['tisort'], notJ); top('uzun', C + 'male_casualsuit02/male_casualsuit02.mhclo', CELL['uzun'], notJ); top('kazak', KAZAK, CELL['kazak'], None)
        bottom('kot', D.clo(C + 'male_casualsuit04/male_casualsuit04.mhclo', jeansF, CELL['jean'], 'bottom')[0], 'shoes05'); out['s_short01'] = hair('short01'); out['s_ponytail01'] = hair('ponytail01'); out['s_short02'] = hair('short02');
    return D, out


# ------------------------------------------------------------------ kıyafet hücreleri
C_ = AS + 'clothes/'; KAZAK = EX + 'shirts01/clothes/toigo_fisherman_sweater/toigo_fisherman_sweater.mhclo'; POLO = EX + 'shirts01/clothes/namuhekam_male_polo_shirt/namuhekam_male_polo_shirt.mhclo'; ETEK = EX + 'skirts01/clothes/toigo_long_full_skirt/toigo_long_full_skirt.mhclo'
CELL = {}
sizes = lambda c: (lambda l: np.array([np.bincount(l)[l[t[0]]] for t in c['F']]))(comps(len(c['V']), c['F']))


def uv_islands(c): l = comps(len(c['T']), c['FT']); return l


def DENIM(c, P):  # kot gömlek takımı tek ağ: gömleği uv adalarının yüksekliğinden ayır
    l = uv_islands(c); hy = np.array([P[c['F'][l[c['FT'][:, 0]] == k].ravel()][:, 1].mean() if (l[c['FT'][:, 0]] == k).any() else 0 for k in range(l.max() + 1)]); H = np.ptp(P[:, 1]); return hy[l[c['FT'][:, 0]]] > P[:, 1].min() + H * .63


def MONT(c, P): n = np.bincount(comps(len(P), c['F']))[comps(len(P), c['F'])]; return np.where(n > 1000, SLOT['top'], SLOT['raw'])
def WORK(c, P): n = np.bincount(comps(len(P), c['F']))[comps(len(P), c['F'])]; return np.where((n > 900) & (n < 1300), SLOT['raw'], SLOT['top'])


def SUIT(c, P):  # gömlek, kravat ve düğmeler kendi renginde
    l = uv_islands(c); n = np.bincount(l)[l[c['FT'][:, 0]]]; o = np.full(len(P), SLOT['top']); o[c['F'][(n < 200) | (n == 593)].ravel()] = SLOT['raw']; return o


def delogo(kind):
    def f(a, cov):
        mx, mn = a.max(-1), a.min(-1)
        if kind == 'mavi': bad = ~((a[..., 2] > a[..., 0] * 1.25) & (a[..., 2] > .2))
        else: bad = (mx - mn) > .08
        bad = ndimage.binary_dilation(bad & cov, iterations=5); ok = cov & ~bad; w = ndimage.gaussian_filter(ok.astype(float), 9) + 1e-4; b = np.stack([ndimage.gaussian_filter(a[..., k] * ok, 9) / w for k in range(3)], -1); return np.where(bad[..., None], b, a)
    return f


def even(a, cov): L = (a * LUM).sum(-1); w = ndimage.gaussian_filter(cov.astype(float), 14) + 1e-4; return np.clip(a / np.maximum(ndimage.gaussian_filter(L * cov, 14) / w, .01)[..., None] * .3, 0, 1)  # geniş gölgeleri sil, dokuyu bırak


def rawmix(name, path, UV, FT, w, h, ao, raw, gain=1.):
    """boyanacak kumaş griye çevrilir, gömlek/kravat gibi kısımlar kendi renginde kalır"""
    a = load_px(path, 1024)[..., :3]; L = (a * LUM).sum(-1); cov = coverage(UV, FT, 1024); r = raw(a, L); m = np.median(L[cov & ~r]); g = np.clip(.72 + (L / m - 1) * .72 * gain, .04, 1)[..., None]; return cloth_cell(name, np.where(r[..., None], a, g), UV, FT, w, h, ao, 'color')


def build_cells():
    H = face_cells(RIGS['M'])
    fill('white', [.72] * 3, noise=.01); fill('dark', [.045, .045, .05], noise=.008); fill('mouth', [.36, .1, .05]); fill('cane', [.4, .25, .14], noise=.02)
    a = load_clo(C_ + 'male_casualsuit04/male_casualsuit04.mhclo'); s = sizes(a); d = C_ + 'male_casualsuit04/male_casualsuit04_'
    CELL['jean'] = cloth_cell('jean', d + 'diffuse.png', a['T'], a['FT'][s == 886], 320, 288, d + 'ao.png', gain=.9); CELL['tisort'] = cloth_cell('tisort', d + 'diffuse.png', a['T'], a['FT'][s != 886], 288, 224, d + 'ao.png', fix=delogo('mavi'))
    def cl(n, f, w, h, pick, kind=None, **k):
        a = load_clo(f'{C_}{f}/{f}.mhclo'); d = f'{C_}{f}/{f}_'; ao = d + 'ao.png'; P = fit(a, RIGS['W' if f[0] == 'f' else 'M'].V[0])[0]; CELL[n] = cloth_cell(n, d + 'diffuse.png', a['T'], a['FT'][pick(a, G(P, 0))], w, h, ao if os.path.exists(ao) else None, fix=delogo(kind) if kind else None, **k)
    nj = lambda c, P: sizes(c) != 886; jn = lambda c, P: sizes(c) == 886
    cl('uzun', 'male_casualsuit02', 288, 256, nj, 'mavi'); cl('cizgili', 'male_casualsuit03', 320, 256, nj, gain=.8); cl('kot', 'male_casualsuit01', 320, 288, DENIM, gain=1.5)
    cl('wtisort', 'female_casualsuit01', 288, 160, nj, 'mavi'); cl('wjean', 'female_casualsuit01', 288, 256, jn, gain=.9); cl('gomlek', 'female_elegantsuit01', 288, 224, lambda c, P: sizes(c) > 900, gain=.8)
    a = load_clo(C_ + 'male_elegantsuit01/male_elegantsuit01.mhclo'); s = sizes(a); p = C_ + 'male_elegantsuit01/male_elegantsuit01_diffuse.png'; yy, xx = np.mgrid[0:1024, 0:1024] / 1024
    CELL['takim'] = rawmix('takim', p, a['T'], a['FT'][s > 3000], 352, 288, None, lambda A, L: (xx > .325) & (xx < .5) & (yy < .47) & ndimage.binary_dilation(L > .2, iterations=3), 1.2); CELL['kumas'] = cloth_cell('kumas', p, a['T'], a['FT'][s < 3000], 224, 192, None, gain=.8, fix=even)
    a = load_clo(C_ + 'male_casualsuit05/male_casualsuit05.mhclo'); s = sizes(a); d = C_ + 'male_casualsuit05/male_casualsuit05_'; CELL['mont'] = rawmix('mont', d + 'diffuse.png', a['T'], a['FT'][s != 886], 352, 256, d + 'ao.png', lambda A, L: ndimage.binary_dilation(ndimage.uniform_filter((A[..., 0] > A[..., 1] * 1.25).astype(float), 25) > .18, iterations=3), 1.2)
    a = load_clo(C_ + 'male_worksuit01/male_worksuit01.mhclo'); d = C_ + 'male_worksuit01/male_worksuit01_'; CELL['tulum'] = rawmix('tulum', d + 'diffuse.png', a['T'], a['FT'], 320, 288, d + 'ao.png', lambda A, L: (yy < .34) & (xx > .28) & (xx < .72), 1.)
    a = load_clo(KAZAK); CELL['kazak'] = cloth_cell('kazak', os.path.dirname(KAZAK) + '/shirt-knit.png', a['T'], a['FT'], 288, 288, gain=1.6); a = load_clo(POLO); CELL['polo'] = cloth_cell('polo', os.path.dirname(POLO) + '/Polo_Base_Color.png', a['T'], a['FT'], 224, 224, gain=2.)
    a = load_clo(ETEK); CELL['etek'] = cloth_cell('etek', os.path.dirname(ETEK) + '/skirtFullLong.png', a['T'], a['FT'], 256, 256, gain=.05, sat=.15)
    for n in ('shoes03', 'shoes05'): a = load_clo(f'{C_}{n}/{n}.mhclo'); CELL[n] = cloth_cell(n, f'{C_}{n}/{n}_diffuse.png', a['T'], a['FT'], 160, 160, gain=.8)
    for n, w, h in (('short01', 224, 224), ('short02', 192, 192), ('short04', 224, 160), ('long01', 224, 288), ('ponytail01', 256, 256), ('braid01', 224, 224)): a = load_clo(f'{AS}hair/{n}/{n}.mhclo'); d = f'{AS}hair/{n}/'; CELL[n] = hair_cell(n, d + [f for f in os.listdir(d) if 'diffuse' in f][0], w, h, a['T'], a['FT'])
    r = np.random.default_rng(2); X = np.arange(128) / 128 * 2 * np.pi; w = ndimage.gaussian_filter(r.standard_normal((128, 128)), (9, 1.5), mode='wrap'); w /= w.std(); g = .72 + w * .035 + .03 * np.sin(X * 9 + 1.5 * np.sin(np.arange(128) / 128 * 6)[:, None]) + r.standard_normal((128, 128)) * .012; AT.put('fold', np.dstack([g, g, g, g * 0 + 1]).clip(0, 1))
    h, w_ = 256, 192; w = ndimage.gaussian_filter(r.standard_normal((h, w_)), (22, 2), mode='wrap'); w /= w.std(); g = .72 + w * .03 + r.standard_normal((h, w_)) * .014; cx = w_ // 2; g[:, cx + 5:cx + 7] *= .62; g[:, cx - 1:cx + 4] *= 1.05
    for y in range(18, 170, 24): yy_, xx_ = np.mgrid[0:h, 0:w_]; g[np.hypot(yy_ - y, xx_ - cx) < 2.4] = .3
    for sx in (-1, 1): g[118:120, cx + sx * 26 - 9:cx + sx * 26 + 9] *= .6
    AT.put('coat', np.dstack([g, g, g, g * 0 + 1]).clip(0, 1)); g = .86 + r.standard_normal((64, 64)) * .015; g[:, ::16] *= .9; AT.put('onluk', np.dstack([g, g, g * .98, g * 0 + 1]).clip(0, 1))
    from PIL import ImageFont
    im = Image.new('L', (480, 120)); d = ImageDraw.Draw(im); fnt = [f for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf') if os.path.exists(f)]; ft = ImageFont.truetype(fnt[0], 118) if fnt else ImageFont.load_default(118); b = d.textbbox((0, 0), 'POLİS', font=ft); d.text((240 - (b[0] + b[2]) / 2, 60 - (b[1] + b[3]) / 2), 'POLİS', fill=255, font=ft); t = np.asarray(im.resize((128, 32), Image.LANCZOS), np.float32) / 255; AT.put('polis', np.dstack([np.full((32, 128, 3), .9), t]))
    return H


# ------------------------------------------------------------------ köşe başına ortam gölgesi
def bake_ao(p, P, F, n=72, dist=.22):
    import trimesh
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    V = np.concatenate([P, p.P]); f = np.concatenate([F, p.F + len(P)]); R = RayMeshIntersector(trimesh.Trimesh(V, f, process=False)); rng = np.random.default_rng(1)
    d = rng.standard_normal((n, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); A = np.zeros(len(p.P)); T = np.zeros(len(p.P)); O = p.P + p.N * .0035
    for k in d:
        c = p.N @ k; i = np.nonzero(c > .05)[0]
        if not len(i): continue
        h = R.intersects_any(O[i], np.tile(k, (len(i), 1))) if dist is None else np.zeros(len(i), bool)
        loc, ri, _ = R.intersects_location(O[i], np.tile(k, (len(i), 1)), multiple_hits=False); dd = np.linalg.norm(loc - O[i][ri], axis=1); h = np.zeros(len(i)); h[ri] = np.clip(1.3 - dd / dist, 0, 1); A[i] += c[i] * h; T[i] += c[i]
    p.A = 1 - A / np.maximum(T, 1e-9)


# ------------------------------------------------------------------ yazma
GROW = {'braid01': .07, 'long01': .015}  # tepede saçı kafatasından uzaklaştır
FAR = {'t': 200, 'b': 130, 'h': 150, 's': 110, 'x': 110}  # uzak görünüşte parça başına üçgen


def work(k):
    """bir bedenin bütün parçaları (ayrı süreçte)"""
    R = RIGS[k]; D, out = dresser(R, HH); P = D.P[0]; F = BF[BODY]; res = []
    for n, (p, (hi, mid)) in out.items():
        bake_ao(p, D.P[1] if n in ('h_1', 'h_3') else P, F); a = simp(p, hi); b = simp(p, mid, a, .25); f = simp(p, FAR.get(n[0], 90), b, .6); res.append((n, *compact(p, [a, b, f])))
    Q = lambda n: np.c_[R.Q[n].T, -R.Q[n].T @ R.j[n]].round(5).ravel().tolist()
    return k, res, {'loc': [np.round(R.loc[b], 5).tolist() for b in BONES], 'inv': [Q(b) for b in BONES], 'foot': {a: round(b, 4) for a, b in R.foot.items()}, 'tall': round(float(P[np.unique(F)][:, 1].max()), 3), 'eye': [round(float(q), 4) for q in G(joint(R.V[0], 'eye.R____head'), R.y0)]}


def main():
    global RIGS
    RIGS = {k: Rig(k) for k in RIG}; H = build_cells(); print('atlas dolu:', AT.y + AT.h, 'satır')
    head = {'bones': BONES, 'par': [BI[PAR[b]] if b in PAR else -1 for b in BONES], 'atlas': ATLAS, 'face': {**H, 'cells': [list(AT.c[f'face{i}']) for i in range(len(SKINS))]}, 'cell': {k: list(AT.c[k]) for k in ('white', 'dark', 'skin', 'fold', 'mouth', 'cane')}, 'rigs': {}, 'pieces': []}; blob = bytearray()
    def put(a):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.tobytes()); return o
    stat = {}
    def emit(name, rig, p, lods):
        i = np.argsort(-p.W, 1)[:, :4]; w = np.take_along_axis(p.W, i, 1); w /= w.sum(1, keepdims=True); q = np.floor(w * 255); q[:, 0] += 255 - q.sum(1)
        pos = np.c_[np.round(p.P * 16000), p.S].astype(np.int16); nr = np.c_[np.round(p.N / np.maximum(np.linalg.norm(p.N, axis=1, keepdims=True), 1e-9) * 127), np.round(p.A.clip(0, 1) * 127)].astype(np.int8); e = {'n': name, 'r': rig, 'v': len(p.P), 'o': [put(pos), put(nr), put(np.round(p.UV / ATLAS * 65535).clip(0, 65535).astype(np.uint16)), put(i.astype(np.uint8)), put(q.astype(np.uint8)), put(np.round(p.M / .02 * 127).clip(-127, 127).astype(np.int8)) if np.abs(p.M).max() > 1e-4 else 0], 'l': []}
        for l in lods: e['l'].append([put(l.astype(np.uint16)), int(l.size)])
        head['pieces'].append(e); stat[rig + ':' + name] = (len(p.P), [len(l) for l in lods])
    global HH; HH = H
    with mp.get_context('fork').Pool(min(4, os.cpu_count())) as pool:
        for k, res, rig in pool.imap(work, list(RIGS)):
            head['rigs'][k] = rig
            for n, p, lods in res: emit(n, k, p, lods)
    for a, b in sorted(stat.items()): print(a, b)
    js = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode(); js += b' ' * (-len(js) % 4)
    open(OUT + 'insan.txt', 'w').write(base64.b64encode(struct.pack('<I', len(js)) + js + blob).decode())
    im = Image.fromarray((AT.img.clip(0, 1) * 255 + .5).astype(np.uint8), 'RGBA'); im.save(OUT + 'insan.webp', quality=86, alpha_quality=80, method=6, exact=True)
    print('insan.txt', os.path.getsize(OUT + 'insan.txt'), 'insan.webp', os.path.getsize(OUT + 'insan.webp'))


if __name__ == '__main__': main()
