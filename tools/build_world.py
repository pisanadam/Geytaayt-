#!/usr/bin/env python3
"""Tüm Keçiören: OSM karoları + Terrarium DEM -> game/data/
Kullanım: python3 tools/build_world.py <osm_karo_klasoru> <dem_klasoru> <boundary.geojson>
Veri: © OpenStreetMap katkıcıları (ODbL) · Yükseklik: AWS Terrain Tiles (SRTM)."""
import base64
import sys, os, glob, json, math, re, hashlib
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image

OSM, DEM, BND = sys.argv[1], sys.argv[2], sys.argv[3]
OUT = os.path.join(os.path.dirname(__file__), '..', 'game', 'data')
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(OUT + '/*'): os.remove(f)

poly_ll = json.load(open(BND))['coordinates'][0]  # [lon, lat]
S = min(p[1] for p in poly_ll) - 0.004; N = max(p[1] for p in poly_ll) + 0.004
W = min(p[0] for p in poly_ll) - 0.004; E = max(p[0] for p in poly_ll) + 0.004
LAT0, LON0 = (S + N) / 2, (W + E) / 2
MY = 111132.0
MX = 111320.0 * math.cos(math.radians(LAT0))
def xy(lat, lon): return ((lon - LON0) * MX, -(lat - LAT0) * MY)
poly = [xy(p[1], p[0]) for p in poly_ll]
x_min, z_min = xy(N, W); x_max, z_max = xy(S, E)

# ---------------- sınır (300 m tampon) ----------------
BUF = 300.0
PG = 100.0
pgw = int((x_max - x_min) / PG) + 2; pgh = int((z_max - z_min) / PG) + 2
def pip(x, z, p):
    ins = False; j = len(p) - 1
    for i in range(len(p)):
        xi, zi = p[i]; xj, zj = p[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: ins = not ins
        j = i
    return ins
def seg_dist(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az; l2 = dx * dx + dz * dz
    t = 0 if l2 == 0 else max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - ax - dx * t, pz - az - dz * t)
inside_grid = np.zeros((pgh, pgw), dtype=bool)
for j in range(pgh):
    for i in range(pgw):
        x = x_min + (i + 0.5) * PG; z = z_min + (j + 0.5) * PG
        if pip(x, z, poly): inside_grid[j, i] = True
        else:
            d = min(seg_dist(x, z, *poly[k], *poly[k - 1]) for k in range(len(poly)))
            inside_grid[j, i] = d < BUF + PG * 0.71
def in_area(x, z):
    i = int((x - x_min) / PG); j = int((z - z_min) / PG)
    return 0 <= i < pgw and 0 <= j < pgh and inside_grid[j, i]
print('sınır ızgarası hazır', inside_grid.sum(), 'hücre')

# ---------------- OSM ----------------
nodes, ntags, ways, rels = {}, {}, {}, {}
for f in sorted(glob.glob(OSM + '/*.osm')):
    for ev, el in ET.iterparse(f, events=('end',)):
        if el.tag == 'node':
            i = int(el.get('id'))
            nodes[i] = (float(el.get('lat')), float(el.get('lon')))
            tg = {t.get('k'): t.get('v') for t in el.findall('tag')}
            if tg: ntags[i] = tg
            el.clear()
        elif el.tag == 'way':
            ways[int(el.get('id'))] = ([int(n.get('ref')) for n in el.findall('nd')], {t.get('k'): t.get('v') for t in el.findall('tag')})
            el.clear()
        elif el.tag == 'relation':
            rels[int(el.get('id'))] = ([(m.get('type'), int(m.get('ref')), m.get('role')) for m in el.findall('member')], {t.get('k'): t.get('v') for t in el.findall('tag')})
            el.clear()
print('osm', len(nodes), len(ways), len(rels))
def coords(refs): return [xy(*nodes[r]) for r in refs if r in nodes]

# ---------------- telifli markalar -> parodi ----------------
BRANDS = [
    (r'^bim\b|^b[iı]m$', 'BİN'), (r'^a ?101', 'A102'), (r'^[şs]ok\b|^şok market', 'ŞAK'),
    (r'migros', 'Migroz'), (r'carrefour', 'KarfurSA'), (r'starbucks', 'Yıldızbaks'),
    (r'domino', 'Dominoz Pizza'), (r'komagene', 'Komajen'), (r'^mng', 'MNK Kargo'),
    (r'yurti?çi', 'Yurtdışı Kargo'), (r'^aras', 'Araz Kargo'),
    (r'türkiye petrolleri|^tp$', 'Türkiye Petrolcüleri'), (r'shell', 'Şel'), (r'opet', 'Opat'), (r'petrol ofisi|^po$', 'Petrol Ofisçi'),
    (r'akbank', 'Akbenk'), (r'iş bankası|türkiye iş', 'Uğraş Bankası'), (r'yapı kredi', 'Yapı Kredili'),
    (r'ziraat', 'Tarlaat Bankası'), (r'garanti', 'Garantili'), (r'halkbank|halk bankası', 'Kalkbank'),
    (r'vakıf', 'Vakıfça'), (r'mcdonald', 'MakDonıls'), (r'burger king', 'Burger Kral'),
    (r'kfc', 'KFÇ'), (r'simit sarayı', 'Simit Konağı'), (r'^file\b', 'Fileli'), (r'^metro\b', 'Metroz'),
    (r'hakmar', 'Hakmal'), (r'gratis', 'Gratiz'), (r'watsons', 'Vatsınz'), (r'lc ?waikiki', 'LC Vaykiki'),
    (r'turkcell', 'Türkhücre'), (r'vodafone', 'Vodafon'), (r'türk telekom', 'Türk Telekomik'),
    (r'teknosa', 'Teknoza'), (r'media ?markt', 'Medya Market'), (r'koton', 'Kotton'), (r'^beko', 'Bekko'),
    (r'siemens', 'Simens'), (r'^flo$', 'FLOV'), (r'madame coco', 'Madam Koko'), (r'istikbal', 'İstikbalci'),
    (r'bellona', 'Belona'), (r'^dhl', 'DHH'), (r'denizbank', 'Denizbenk'), (r'^qnb', 'QNV'), (r'^teb$', 'TEV'),
    (r'şekerbank', 'Şekerbenk'), (r'albaraka', 'Elbereket'), (r'makro', 'Makrom'), (r'evkur', 'Evkür'),
    (r'adese', 'Adeze'), (r'koçtaş', 'Koçtaşş'), (r'bauhaus', 'Bauhauz'), (r'popeyes', 'Popayz'),
    (r'little caesars', 'Küçük Sezar'), (r'pizza hut', 'Pizza Kulübe'), (r'burger ?king', 'Burger Kral'),
    (r'kahve dünyası', 'Kahve Evreni'), (r'mado', 'Madoş'), (r'english home', 'İnglış Hom'),
    (r'boyner', 'Boynır'), (r'decathlon', 'Dekatlon'), (r'a ?101', 'A102'), (r'ptt', 'PTT'),
    # ikinci tur: oyunda içine girilen dükkânlarda gerçek marka adı kalmasın
    (r"^arby", "Arbi's"), (r'sbarro', 'Zbarro'), (r'köfteci yusuf', 'Köfteci Yunus Usta'), (r'köfteci ramiz', 'Köfteci Remzi'), (r'maydanoz döner', 'Dereotu Döner'),
    (r'tavuk dünyası', 'Tavuk Evreni'), (r'pizza time', 'Pizza Vakti'), (r'öncü döner', 'Önden Döner'), (r'^bp$', 'BiPi'), (r'aytemiz', 'Aytemuz'), (r'lukoil', 'Lukoyul'), (r'^total', 'Totaal'),
    (r'^kiler$', 'Kiley'), (r'^hsbc', 'HSBÇ'), (r'finansbank', 'Finansbenk'), (r'kuveyt', 'Küveyt Türk'), (r'türkiye finans', 'Türkiye Finanz'), (r'^ykb', 'YKP ATM'), (r'halk banks', 'Kalkbank'), (r'tarım kredi', 'Tarım Kredili Market'),
    (r'deichmann', 'Dayhman'), (r'hummel', 'Hammal Spor'), (r'defakto|defacto', 'DeFiko'), (r'fenerium', 'Fenerimsi'), (r'^mavi$', 'Mavimsi'), (r'polo assn', 'U.S. Bolo'), (r'adidas', 'Adibas'), (r'^nike', 'Nayk'), (r'penti', 'Pentik'), (r'istinye park', 'Esenboğa Park'),
    (r'cineverse|cinemaximum', 'Sinevers'), (r'macfit', 'MAKFit'), (r'renault', 'Röno'), (r'hyundai', 'Hündür Oto'), (r'medical park', 'Medikal Bahçe Hastanesi'), (r'lokman hekim.*hastane', 'Lokman Dede Hastanesi'), (r'lokman hekim', 'Lokman Dede'), (r'arçelik', 'Arçenik Servis'), (r'golden gross', 'Altın Gros'), (r'samsung', 'Samsun G'), (r'^reeder', 'Okur Telefon'), (r'vestel', 'Vestil Servis'), (r'^karaca$', 'Karacan'), (r'atasun optik', 'Atagün Optik'), (r'^mondi$', 'Mondu'), (r'^nt$', 'Entel Kitap'),
]
def norm(s): return s.replace('İ', 'i').replace('I', 'ı').lower().strip()
def rename(name, brand):
    for src in (brand, name):
        if not src: continue
        low = norm(src)
        for pat, rep in BRANDS:
            if re.search(pat, low): return rep
    return name

# ---------------- yükseklik ----------------
tiles = {}
ZOOM = None
for f in glob.glob(DEM + '/*.png'):
    z, x, y = map(int, os.path.basename(f)[:-4].split('_'))
    ZOOM = z
    a = np.asarray(Image.open(f).convert('RGB')).astype(np.float64)
    tiles[(x, y)] = a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
txs = sorted({k[0] for k in tiles}); tys = sorted({k[1] for k in tiles})
mos = np.zeros((len(tys) * 256, len(txs) * 256))
for (x, y), a in tiles.items():
    mos[(y - tys[0]) * 256:(y - tys[0] + 1) * 256, (x - txs[0]) * 256:(x - txs[0] + 1) * 256] = a
assert mos.min() > 0, 'DEM boşluğu var'
def elev_ll(lat, lon):
    n = 2 ** ZOOM
    px = ((lon + 180) / 360 * n - txs[0]) * 256 - .5
    py = ((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - tys[0]) * 256 - .5
    # bikübik (Catmull-Rom)
    x0, y0 = int(math.floor(px)), int(math.floor(py)); fx, fy = px - x0, py - y0
    def cr(p0, p1, p2, p3, t): return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))
    rows = [cr(*mos[y0 + k, x0 - 1:x0 + 3], fx) for k in (-1, 0, 1, 2)]
    return cr(*rows, fy)
HS = 15.0
GW = int((x_max - x_min) / HS) + 2; GH = int((z_max - z_min) / HS) + 2
hm = np.zeros((GH, GW))
for j in range(GH):
    for i in range(GW):
        x = x_min + i * HS; z = z_min + j * HS
        hm[j, i] = elev_ll(LAT0 - z / MY, LON0 + x / MX)
k = np.array([1, 2, 1]) / 4.0
for _ in range(1):
    hm = np.apply_along_axis(lambda r: np.convolve(np.pad(r, 1, mode='edge'), k, 'valid'), 1, hm)
    hm = np.apply_along_axis(lambda r: np.convolve(np.pad(r, 1, mode='edge'), k, 'valid'), 0, hm)
hmin = float(hm.min())
# yükseklik: desimetre (uint16). Satır içi fark kodlaması: her örnek soldakine (satır başı üsttekine) göre
# 1 bayt (fark+128, 1..255); sığmazsa 0 kaçış baytı + 2 bayt mutlak değer (little-endian). Sonra base64 metin.
def enc_hm(q):
    H_, W_ = q.shape
    pred = np.zeros_like(q, dtype=np.int32); pred[:, 1:] = q[:, :-1]; pred[1:, 0] = q[:-1, 0]
    d = (q.astype(np.int32) - pred).ravel(); flat = q.ravel()
    out = bytearray()
    for k, v in enumerate(d.tolist()):
        if -127 <= v <= 127: out.append(v + 128)
        else: out += bytes((0, int(flat[k]) & 255, int(flat[k]) >> 8))
    return base64.b64encode(bytes(out)).decode('ascii')
with open(OUT + '/hmd.txt', 'w') as fh:
    fh.write(enc_hm(np.round((hm - hmin) * 10).astype(np.uint16)))
def H(x, z):
    fi = min(max((x - x_min) / HS, 0), GW - 1.001); fj = min(max((z - z_min) / HS, 0), GH - 1.001)
    i, j = int(fi), int(fj); fx, fy = fi - i, fj - j
    return ((hm[j, i] * (1 - fx) + hm[j, i + 1] * fx) * (1 - fy) + (hm[j + 1, i] * (1 - fx) + hm[j + 1, i + 1] * fx) * fy) - hmin
print('yükseklik', GW, 'x', GH, round(hmin), '-', round(float(hm.max())))

R1 = lambda v: round(v, 1)
def q(pts): return [R1(c) for p in pts for c in p]
def area(p): return 0.5 * sum(p[i][0] * p[i - 1][1] - p[i - 1][0] * p[i][1] for i in range(len(p)))
def rnd(s, lo, hi): return lo + (hi - lo) * (int(hashlib.md5(str(s).encode()).hexdigest()[:8], 16) / 0xffffffff)

# ---------------- yollar ----------------
ROADW = {'motorway': 15, 'trunk': 14, 'primary': 12, 'secondary': 10, 'tertiary': 8.5, 'unclassified': 6.5,
         'residential': 6.5, 'living_street': 5, 'service': 4.5, 'pedestrian': 5, 'footway': 2.2,
         'path': 1.8, 'steps': 2.4, 'cycleway': 2, 'track': 3.2}
roads = []
for wid, (refs, tg) in ways.items():
    hw = tg.get('highway')
    if not hw: continue
    t = hw.replace('_link', '')
    if t not in ROADW: continue
    if tg.get('area') == 'yes': continue
    ids = [r for r in refs if r in nodes]
    pts = [xy(*nodes[r]) for r in ids]
    if len(pts) < 2 or not any(in_area(*p) for p in pts): continue
    w = ROADW[t]
    if tg.get('lanes'):
        try: w = max(w, 3.25 * int(tg['lanes']) + (0 if tg.get('oneway') == 'yes' else 0.6))
        except: pass
    if hw.endswith('_link'): w = min(w, 7)
    r = {'t': t, 'w': round(w, 1), 'p': q(pts), 'id': ids}
    if tg.get('name'): r['n'] = tg['name']
    if tg.get('oneway') in ('yes', '1') or hw in ('motorway', 'motorway_link') or tg.get('junction') == 'roundabout': r['o'] = 1
    if tg.get('bridge') and tg['bridge'] != 'no': r['br'] = 1
    if tg.get('tunnel') and tg['tunnel'] != 'no': r['tu'] = 1
    if tg.get('layer'):
        try: r['l'] = int(tg['layer'])
        except: pass
    roads.append(r)
print('yol', len(roads))

# yol yakınlık ızgarası (ana caddeye bakan cepheler için)
RG = 40.0
rgrid = {}
for ri, r in enumerate(roads):
    if r['t'] not in ('trunk', 'primary', 'secondary', 'tertiary', 'motorway'): continue
    p = r['p']
    for i in range(0, len(p) - 2, 2):
        for gx in range(int((min(p[i], p[i + 2]) - x_min) // RG) - 1, int((max(p[i], p[i + 2]) - x_min) // RG) + 2):
            for gz in range(int((min(p[i + 1], p[i + 3]) - z_min) // RG) - 1, int((max(p[i + 1], p[i + 3]) - z_min) // RG) + 2):
                rgrid.setdefault((gx, gz), []).append((ri, i))
def main_road_dist(x, z):
    best = 1e9
    for ri, i in rgrid.get((int((x - x_min) // RG), int((z - z_min) // RG)), ()):
        p = roads[ri]['p']
        d = seg_dist(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]) - roads[ri]['w'] / 2
        if d < best: best = d
    return best

# ---------------- POI ----------------
pois = []
def add_poi(x, z, tg):
    kind = tg.get('shop') or tg.get('amenity') or tg.get('leisure') or tg.get('tourism') or tg.get('office')
    if not kind or not in_area(x, z): return
    if kind in ('parking', 'parking_entrance', 'bench', 'waste_basket', 'parking_space', 'vending_machine', 'toilets', 'bicycle_parking', 'recycling', 'waste_disposal', 'drinking_water', 'shelter', 'clock', 'telephone'): return
    nm = rename(tg.get('name'), tg.get('brand'))
    p = {'x': R1(x), 'z': R1(z), 'k': kind}
    if nm: p['n'] = nm
    pois.append(p)
for nid, tg in ntags.items():
    if nid in nodes:
        x, z = xy(*nodes[nid]); add_poi(x, z, tg)
for wid, (refs, tg) in ways.items():
    if ('shop' in tg or 'amenity' in tg) and refs:
        pts = coords(refs)
        if pts: add_poi(sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts), tg)
for rid, (mem, tg) in rels.items():
    if ('shop' in tg or 'amenity' in tg):
        pts = [pt for t, ref, role in mem if t == 'way' and role == 'outer' and ref in ways for pt in coords(ways[ref][0])]
        if pts: add_poi(sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts), tg)
print('poi', len(pois))
PG2 = 30.0
poigrid = {}
for pi, p in enumerate(pois): poigrid.setdefault((int(p['x'] // PG2), int(p['z'] // PG2)), []).append(pi)

# ---------------- binalar ----------------
def obb(pts):
    # en küçük alanlı dikdörtgen (dışbükey zarf kenarları üzerinden)
    P = sorted(set(pts))
    if len(P) < 3: return None
    def cross(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in P:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    hull = lo[:-1] + up[:-1]
    best = None
    for i in range(len(hull)):
        ax, az = hull[i]; bx, bz = hull[(i + 1) % len(hull)]
        ang = math.atan2(bz - az, bx - ax); c, s = math.cos(ang), math.sin(ang)
        us = [x * c + z * s for x, z in hull]; vs = [-x * s + z * c for x, z in hull]
        a = (max(us) - min(us)) * (max(vs) - min(vs))
        if best is None or a < best[0]:
            cu, cv = (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2
            best = (a, cu * c - cv * s, cu * s + cv * c, ang, max(us) - min(us), max(vs) - min(vs))
    return best

buildings = []
def add_building(pts, tg, oid):
    if len(pts) < 4: return
    if pts[0] == pts[-1]: pts = pts[:-1]
    if len(pts) < 3: return
    a = area(pts); A = abs(a)
    if A < 10: return
    cx = sum(p[0] for p in pts) / len(pts); cz = sum(p[1] for p in pts) / len(pts)
    if not in_area(cx, cz): return
    bt = tg.get('building', 'yes')
    if bt in ('construction', 'ruins', 'no', 'roof') and A < 30: return
    # yer altı yapıları (metro istasyonu vb.) yüzeye bina olarak kurulmasın: caddeleri kapatıyordu
    try: layer = int(float(tg.get('layer', '0').split(';')[0]))
    except ValueError: layer = 0
    if tg.get('location') == 'underground' or (layer < 0 and bt in ('train_station', 'transportation', 'ruins')): return
    if bt == 'roof':  # duvarsız saçak: akaryakıt, pazar yeri, giriş saçağı
        if a < 0: pts = pts[::-1]
        ys = [H(*p) for p in pts] + [H(cx, cz)]
        try: hh = float(re.findall(r'[\d.]+', tg['height'])[0])
        except (KeyError, IndexError): hh = 4.4 if A < 900 else 6.2
        buildings.append({'p': q(pts), 'h': R1(hh + max(ys) - min(ys) + 0.6), 'b': R1(min(ys) - 0.6), 'lv': 1, 'k': 'o'})
        return
    lv = None; h = None
    try:
        if tg.get('building:levels'): lv = float(re.findall(r'[\d.]+', tg['building:levels'])[0])
    except: pass
    try:
        if tg.get('height'): h = float(re.findall(r'[\d.]+', tg['height'])[0])
    except: pass
    mrd = main_road_dist(cx, cz)
    if h is None:
        if lv is None:
            if bt in ('garage', 'garages', 'shed', 'hut', 'kiosk', 'container', 'carport', 'service', 'toilets'): lv = 1
            elif bt in ('house', 'detached', 'semidetached_house', 'bungalow', 'farm', 'cabin', 'barn', 'stable', 'greenhouse'): lv = round(rnd(oid, 1, 2.4))
            elif bt in ('mosque', 'religious', 'church'): lv = 2.5
            elif bt in ('industrial', 'warehouse', 'manufacture', 'hangar'): lv = 2.3
            elif bt in ('school', 'university', 'college', 'kindergarten'): lv = round(rnd(oid, 2, 4.4))
            elif bt in ('hospital',): lv = round(rnd(oid, 5, 9.4))
            elif bt in ('retail', 'commercial', 'office', 'supermarket'): lv = round(rnd(oid, 2, 5.4)) if A > 400 else round(rnd(oid, 3, 6.4))
            elif A < 70: lv = round(rnd(oid, 1, 2.4))                 # gecekondu
            elif A < 140: lv = round(rnd(oid, 2, 5.4))
            elif A < 600: lv = round(rnd(oid, 4, 7.4))                # tipik apartman
            else: lv = round(rnd(oid, 5, 10.4))                       # site blokları
            if bt in ('yes', 'apartments', 'residential') and A >= 100 and mrd < 25: lv += round(rnd(oid + 1, 0, 2.4))
        lv = max(1, lv)
        h = lv * 3.0 + (0.8 if lv > 1 else 0.3)
    else:
        lv = max(1, round(h / 3.0))
    if a < 0: pts = pts[::-1]
    base = min([H(*p) for p in pts] + [H(cx, cz)])
    top = max(H(*p) for p in pts)
    b = {'p': q(pts), 'h': R1(h + (top - base)), 'b': R1(base - 0.6), 'lv': int(lv)}
    nm = tg.get('name')
    if nm: b['n'] = rename(nm, tg.get('brand'))
    kind = 'r'
    if tg.get('shop') == 'mall' or bt in ('retail', 'commercial', 'office', 'supermarket') or tg.get('shop'): kind = 'c'
    if bt in ('mosque',) or tg.get('amenity') == 'place_of_worship': kind = 'm'
    if bt in ('industrial', 'warehouse', 'manufacture', 'hangar'): kind = 'i'
    if bt in ('school', 'university', 'college', 'kindergarten') or tg.get('amenity') == 'school': kind = 's'
    if bt == 'hospital' or tg.get('amenity') == 'hospital': kind = 'h'
    if bt in ('house', 'detached', 'semidetached_house', 'bungalow', 'farm', 'cabin', 'barn', 'stable') or (kind == 'r' and lv <= 2 and A < 150): kind = 'g'
    if bt in ('garage', 'garages', 'shed', 'hut', 'kiosk', 'container', 'carport', 'greenhouse'): kind = 'x'
    if tg.get('shop') == 'mall' or re.search(r'avm|alışveriş', norm(nm or '')): kind = 'a'
    b['k'] = kind
    # çatı
    o = obb(pts)
    if o and o[4] > 3 and o[5] > 3:
        rect = A / o[0]
        hipped_chance = {'g': 0.85, 'r': 0.45 if lv <= 6 else 0.1, 's': 0.3}.get(kind, 0)
        if rect > 0.86 and A < 900 and rnd(oid + 7, 0, 1) < hipped_chance:
            b['rf'] = [R1(o[1]), R1(o[2]), round(o[3], 3), R1(o[4]), R1(o[5])]
    # dükkan cepheleri: ana caddeye ya da dükkan POI'sine bakan kenarlar
    shops = []
    n = len(pts)
    if kind in ('r', 'c', 'a') and lv >= 2:
        for i in range(n):
            ax, az = pts[i]; bx, bz = pts[(i + 1) % n]
            if math.hypot(bx - ax, bz - az) < 4: continue
            mx, mz = (ax + bx) / 2, (az + bz) / 2
            near = main_road_dist(mx, mz) < 14
            if not near:
                for pi in poigrid.get((int(mx // PG2), int(mz // PG2)), ()):
                    p = pois[pi]
                    if 'shop' not in p['k'] and p['k'] not in ('supermarket', 'pharmacy', 'bakery', 'cafe', 'restaurant', 'fast_food', 'bank', 'convenience', 'butcher', 'hairdresser', 'clothes'):
                        pass
                    if seg_dist(p['x'], p['z'], ax, az, bx, bz) < 10: near = True; break
            if near: shops.append(i)
    if shops: b['s'] = shops
    buildings.append(b)

for wid, (refs, tg) in ways.items():
    if 'building' in tg and tg['building'] != 'no':
        add_building(coords(refs), tg, wid)
for rid, (mem, tg) in rels.items():
    if 'building' in tg and tg.get('type') == 'multipolygon':
        for t, ref, role in mem:
            if t == 'way' and role == 'outer' and ref in ways:
                refs = ways[ref][0]
                if refs and refs[0] == refs[-1]: add_building(coords(refs), {**ways[ref][1], **tg}, rid * 7 + ref)
print('bina', len(buildings))

# ---------------- alanlar ----------------
AREAS = [(('natural', 'water'), 'water'), (('waterway', 'riverbank'), 'water'), (('landuse', 'reservoir'), 'water'), (('landuse', 'basin'), 'water'),
         (('leisure', 'park'), 'park'), (('leisure', 'garden'), 'park'), (('leisure', 'playground'), 'play'),
         (('leisure', 'pitch'), 'pitch'), (('leisure', 'sports_centre'), 'pitch'), (('leisure', 'stadium'), 'pitch'), (('landuse', 'grass'), 'grass'),
         (('landuse', 'recreation_ground'), 'park'), (('landuse', 'village_green'), 'grass'), (('landuse', 'cemetery'), 'cem'), (('amenity', 'grave_yard'), 'cem'),
         (('landuse', 'forest'), 'wood'), (('natural', 'wood'), 'wood'), (('natural', 'scrub'), 'scrub'), (('natural', 'grassland'), 'field'),
         (('landuse', 'meadow'), 'field'), (('landuse', 'farmland'), 'farm'), (('landuse', 'orchard'), 'orchard'), (('landuse', 'vineyard'), 'orchard'),
         (('landuse', 'allotments'), 'orchard'), (('amenity', 'parking'), 'parking'), (('amenity', 'school'), 'school'),
         (('amenity', 'university'), 'school'), (('amenity', 'kindergarten'), 'school'), (('amenity', 'hospital'), 'hosp'),
         (('landuse', 'commercial'), 'com'), (('landuse', 'retail'), 'com'), (('landuse', 'construction'), 'cons'), (('landuse', 'brownfield'), 'cons'),
         (('landuse', 'military'), 'mil'), (('landuse', 'industrial'), 'ind'), (('landuse', 'quarry'), 'cons'), (('natural', 'bare_rock'), 'cons'),
         (('landuse', 'residential'), 'res')]
def kind_of(tg):
    for (k, v), kind in AREAS:
        if tg.get(k) == v: return kind
areas = []
def add_area(pts, kind, nm):
    if len(pts) < 3 or not any(in_area(*p) for p in pts[::max(1, len(pts) // 20)]): return
    if abs(area(pts)) < 20: return
    a = {'k': kind, 'p': q(pts)}
    if nm: a['n'] = nm
    areas.append(a)
def rings_of(mem):
    """İlişkinin dış yollarını kapalı halkalara birleştirir."""
    segs = [list(ways[ref][0]) for t, ref, role in mem if t == 'way' and role in ('outer', '') and ref in ways]
    rings = []
    while segs:
        cur = segs.pop(0)
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, sg in enumerate(segs):
                if sg[0] == cur[-1]: cur = cur + sg[1:]
                elif sg[-1] == cur[-1]: cur = cur + sg[::-1][1:]
                elif sg[-1] == cur[0]: cur = sg[:-1] + cur
                elif sg[0] == cur[0]: cur = sg[::-1][:-1] + cur
                else: continue
                segs.pop(i); changed = True; break
        if cur[0] == cur[-1]: rings.append(cur)
    return rings
for wid, (refs, tg) in ways.items():
    kd = kind_of(tg)
    if kd and refs and refs[0] == refs[-1] and 'building' not in tg: add_area(coords(refs), kd, tg.get('name'))
for rid, (mem, tg) in rels.items():
    kd = kind_of(tg)
    if kd and tg.get('type') == 'multipolygon':
        rings = rings_of(mem)
        for r in rings: add_area(coords(r), kd, tg.get('name'))
waterways = []
for wid, (refs, tg) in ways.items():
    if tg.get('waterway') in ('river', 'stream', 'canal', 'ditch', 'drain'):
        pts = coords(refs)
        if len(pts) > 1 and any(in_area(*p) for p in pts): waterways.append({'t': tg['waterway'], 'p': q(pts)})
rails = []
for wid, (refs, tg) in ways.items():
    if tg.get('railway') in ('rail', 'light_rail', 'subway') and tg.get('tunnel') != 'yes':
        pts = coords(refs)
        if len(pts) > 1 and any(in_area(*p) for p in pts): rails.append({'t': tg['railway'], 'p': q(pts)})
print('alan', len(areas), 'dere', len(waterways), 'ray', len(rails))

places = []
for nid, tg in ntags.items():
    if tg.get('place') in ('suburb', 'neighbourhood', 'quarter', 'village', 'hamlet', 'town') and tg.get('name') and nid in nodes:
        x, z = xy(*nodes[nid])
        if in_area(x, z): places.append({'x': R1(x), 'z': R1(z), 'n': tg['name'], 't': tg['place']})
print('mahalle/yer', len(places))

# ---------------- mahalle sınırları (OSM admin_level=8) ----------------
def simplify(pts, tol):
    """Douglas-Peucker"""
    if len(pts) < 3: return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True; st = [(0, len(pts) - 1)]
    while st:
        a, b = st.pop(); best, bi = 0, -1
        for i in range(a + 1, b):
            d = seg_dist(*pts[i], *pts[a], *pts[b]) if pts[a] != pts[b] else math.hypot(pts[i][0] - pts[a][0], pts[i][1] - pts[a][1])
            if d > best: best, bi = d, i
        if best > tol: keep[bi] = True; st += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]
def centroid(p):
    A = cx = cz = 0.0
    for i in range(len(p)):
        c = p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1]; A += c; cx += (p[i - 1][0] + p[i][0]) * c; cz += (p[i - 1][1] + p[i][1]) * c
    return cx / (3 * A), cz / (3 * A)
hoods = []
for rid, (mem, tg) in rels.items():
    if tg.get('admin_level') != '8' or tg.get('boundary') != 'administrative' or not tg.get('name'): continue
    rs = rings_of(mem)
    if not rs: continue
    ring = max((coords(r) for r in rs), key=lambda r: abs(area(r)))
    if not any(in_area(*p) for p in ring): continue
    ring = simplify(ring, 2.0)
    if ring[0] == ring[-1]: ring = ring[:-1]
    if len(ring) < 3: continue
    cx, cz = centroid(ring)
    # etiket noktası: merkez dışarıda kalırsa mahallenin yer düğümü
    if not pip(cx, cz, ring):
        nm0 = tg['name'].replace(' Mahallesi', '')
        cand = [p for p in places if p['n'] == nm0 and pip(p['x'], p['z'], ring)]
        if cand: cx, cz = cand[0]['x'], cand[0]['z']
    h = {'n': tg['name'].replace(' Mahallesi', ''), 'c': [R1(cx), R1(cz)], 'p': q(ring)}
    if pip(cx, cz, poly): h['in'] = 1   # Keçiören ilçesinde (diğerleri komşu ilçe)
    hoods.append(h)
hoods.sort(key=lambda h: h['n'])
print('mahalle sınırı', len(hoods), 'ilçe içi', sum(1 for h in hoods if h.get('in')))

# ---------------- metro: M4 hattının Keçiören kesimi ----------------
def chain(name):
    segs = [coords(refs) for refs, tg in ways.values() if tg.get('railway') == 'subway' and tg.get('name') == name]
    cur = segs.pop(0)
    while segs:
        best = None
        for i, sg in enumerate(segs):
            for rev in (0, 1):
                g = sg[::-1] if rev else sg
                for end in (0, 1):
                    d = math.dist(cur[-1], g[0]) if end else math.dist(cur[0], g[-1])
                    if best is None or d < best[0]: best = (d, i, rev, end)
        d, i, rev, end = best
        if d > 5: break
        g = segs.pop(i); g = g[::-1] if rev else g
        cur = cur + g[1:] if end else g[:-1] + cur
    return cur
def on_line(line, x, z):
    best = None; s0 = 0.0
    for i in range(len(line) - 1):
        (ax, az), (bx, bz) = line[i], line[i + 1]; dx, dz = bx - ax, bz - az; L = math.hypot(dx, dz)
        t = 0 if L == 0 else max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (L * L)))
        qx, qz = ax + dx * t, az + dz * t; d = math.hypot(qx - x, qz - z)
        if best is None or d < best[0]: best = (d, s0 + L * t, qx, qz)
        s0 += L
    return best
metro = None
l1, l2 = chain('M4 Line 1'), chain('M4 Line 2')
if l1 and l2:
    mid = []
    for x, z in l1:
        d, _, qx, qz = on_line(l2, x, z)
        mid.append(((x + qx) / 2, (z + qz) / 2) if d < 40 else (x, z))
    st = []
    for nid, tg in ntags.items():
        if tg.get('railway') == 'station' and tg.get('name') and nid in nodes:
            x, z = xy(*nodes[nid]); d, sp, qx, qz = on_line(mid, x, z)
            if d < 60: st.append({'n': tg['name'], 's': sp, 'x': R1(qx), 'z': R1(qz), 'e': []})
    for nid, tg in ntags.items():
        if tg.get('railway') == 'subway_entrance' and nid in nodes:
            x, z = xy(*nodes[nid]); near = min(st, key=lambda q_: math.hypot(q_['x'] - x, q_['z'] - z))
            if math.hypot(near['x'] - x, near['z'] - z) < 300: near['e'].append([R1(x), R1(z)])
    st.sort(key=lambda q_: q_['s'])
    lo, hi = st[0]['s'] - 160, st[-1]['s'] + 160
    out_, s0 = [], 0.0
    for i, p in enumerate(mid):
        if i: s0 += math.dist(mid[i - 1], p)
        if lo <= s0 <= hi: out_.append(p)
    for t in st: del t['s']
    metro = {'line': 'M4', 'p': q(out_), 'st': st}
    print('metro', len(out_), 'nokta', [(t['n'], len(t['e'])) for t in st])
trees = []
for nid, tg in ntags.items():
    if tg.get('natural') == 'tree' and nid in nodes:
        x, z = xy(*nodes[nid])
        if in_area(x, z): trees += [R1(x), R1(z)]

# ---------------- yazma: 2 km karolar ----------------
T = 2000.0
TW = int((x_max - x_min) // T) + 1; TH = int((z_max - z_min) // T) + 1
tb = {}
for b in buildings:
    p = b['p']; cx = sum(p[0::2]) / (len(p) / 2); cz = sum(p[1::2]) / (len(p) / 2)
    tb.setdefault((int((cx - x_min) // T), int((cz - z_min) // T)), []).append(b)
tile_list = []
for (i, j), bl in tb.items():
    with open(f'{OUT}/b_{i}_{j}.json', 'w', encoding='utf-8') as f:
        json.dump(bl, f, ensure_ascii=False, separators=(',', ':'))
    tile_list.append([i, j, len(bl)])
with open(OUT + '/roads.json', 'w', encoding='utf-8') as f:
    json.dump({'roads': roads, 'water': waterways, 'rails': rails}, f, ensure_ascii=False, separators=(',', ':'))
with open(OUT + '/areas.json', 'w', encoding='utf-8') as f:
    json.dump({'areas': areas, 'trees': trees}, f, ensure_ascii=False, separators=(',', ':'))
meta = {
    'info': 'Veri © OpenStreetMap katkıcıları (ODbL). Yükseklik: AWS Terrain Tiles (SRTM). Mağaza adları parodidir.',
    'origin': [LAT0, LON0], 'bbox': [S, W, N, E],
    'hm': {'w': GW, 'h': GH, 'x0': R1(x_min), 'z0': R1(z_min), 'step': HS, 'min': round(hmin, 2), 'max': round(float(hm.max()), 2)},
    'tile': T, 'tiles': tile_list, 'boundary': q(poly), 'pois': pois, 'places': places, 'hoods': hoods, 'metro': metro,
    'counts': {'buildings': len(buildings), 'roads': len(roads), 'areas': len(areas), 'pois': len(pois)},
}
with open(OUT + '/meta.json', 'w', encoding='utf-8') as f:
    json.dump(meta, f, ensure_ascii=False, separators=(',', ':'))
print('karo', len(tile_list))
brand_counts = {}
for p in pois:
    if p.get('n') in ('BİN', 'A102', 'ŞAK', 'Migroz', 'KarfurSA'): brand_counts[p['n']] = brand_counts.get(p['n'], 0) + 1
print('markalar', brand_counts)
left = sorted({p['n'] for p in pois if p.get('n') and re.search(r'^(bim|a101|şok)\b', norm(p['n']))})
print('kalan gerçek marka:', left)
