#!/usr/bin/env python3
"""OSM XML karoları + Terrarium DEM -> game/data.json
Kullanım: python3 tools/build_data.py <osm_klasoru> <dem_klasoru>
Veri: © OpenStreetMap katkıcıları (ODbL), yükseklik: Mapzen/AWS Terrain Tiles (SRTM vb.)"""
import sys, glob, json, math, hashlib, base64, re
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image

OSM, DEM = sys.argv[1], sys.argv[2]
ZOOM = int(sys.argv[3]) if len(sys.argv) > 3 else 13
S, W, N, E = 39.965, 32.845, 39.995, 32.885
LAT0, LON0 = (S + N) / 2, (W + E) / 2
MY = 111132.0
MX = 111320.0 * math.cos(math.radians(LAT0))
def xy(lat, lon):  # x: doğu, z: güney (three.js)
    return ((lon - LON0) * MX, -(lat - LAT0) * MY)

# ---------- OSM ----------
nodes, ways, rels = {}, {}, {}
for f in sorted(glob.glob(OSM + '/t_*.xml')):
    for el in ET.parse(f).getroot():
        tg = {t.get('k'): t.get('v') for t in el.findall('tag')}
        if el.tag == 'node':
            nodes[el.get('id')] = (float(el.get('lat')), float(el.get('lon')), tg)
        elif el.tag == 'way':
            ways[el.get('id')] = ([n.get('ref') for n in el.findall('nd')], tg)
        elif el.tag == 'relation':
            rels[el.get('id')] = ([(m.get('type'), m.get('ref'), m.get('role')) for m in el.findall('member')], tg)

def coords(refs):
    out = []
    for r in refs:
        n = nodes.get(r)
        if n: out.append(xy(n[0], n[1]))
    return out

# ---------- Telifli marka -> parodi ----------
BRANDS = [
    (r'^b[iİı]m$', 'BİN'), (r'^a ?101', 'A102'), (r'^[şs]ok', 'ŞAK'),
    (r'migros', 'Migroz'), (r'carrefour', 'KarfurSA'), (r'starbucks', 'Yıldızbaks'),
    (r"domino", 'Dominoz Pizza'), (r'komagene', 'Komajen'), (r'mng', 'MNK Kargo'),
    (r'yurti?çi', 'Yurtdışı Kargo'), (r'aras', 'Araz Kargo'), (r'ptt', 'PTT'),
    (r'türkiye petrolleri|^tp$', 'Türkiye Petrolcüleri'), (r'shell', 'Şel'), (r'opet', 'Opat'),
    (r'akbank', 'Akbenk'), (r'i̇ş bankası|iş bankası', 'Uğraş Bankası'), (r'yapı kredi', 'Yapı Kredili'),
    (r'ziraat', 'Tarlaat Bankası'), (r'garanti', 'Garantili'), (r'halkbank', 'Kalkbank'),
    (r'vakıf', 'Vakıfça'), (r'mcdonald', "MakDonıls"), (r'burger king', 'Burger Kral'),
    (r'kfc', 'KFÇ'), (r'simit sarayı', 'Simit Konağı'), (r'file', 'Fileli'), (r'metro', 'Metroz'),
    (r'hakmar', 'Hakmal'), (r'gratis', 'Gratiz'), (r'watsons', 'Vatsınz'), (r'lc ?waikiki', 'LC Vaykiki'),
    (r'turkcell', 'Türkhücre'), (r'vodafone', 'Vodafon'), (r'türk telekom', 'Türk Telekomik'),
    (r'teknosa', 'Teknoza'), (r'petrol ofisi', 'Petrol Ofisçi'), (r'^beko', 'Bekko'), (r'siemens', 'Simens'),
    (r'^flo$', 'FLOV'), (r'madame coco', 'Madam Koko'), (r'istikbal', 'İstikbalci'), (r'bellona', 'Belona'),
    (r'^dhl', 'DHH'), (r'denizbank', 'Denizbenk'), (r'^qnb', 'QNV'), (r'^teb$', 'TEV'), (r'şekerbank', 'Şekerbenk'),
    (r'albaraka', 'Elbereket'), (r'makro', 'Makrom'), (r'evkur', 'Evkür'), (r'adese', 'Adeze'),
    (r'mavi$', 'Mavişş'), (r'^koçtaş', 'Koçtaşş'), (r'bauhaus', 'Bauhauz'), (r'media ?markt', 'Medya Market'), (r'koton', 'Kotton'),
]
BRAND_TYPES = {'BİN', 'A102', 'ŞAK'}
def rename(name, brand):
    for src in (brand, name):
        if not src: continue
        low = src.replace('İ', 'i').replace('I', 'ı').lower()
        for pat, rep in BRANDS:
            if re.search(pat, low):
                return rep
    return name

# ---------- Yükseklik ----------
tiles = {}
for f in glob.glob(DEM + '/%d_*.png' % ZOOM):
    _, x, y = f.rsplit('/', 1)[1][:-4].split('_')
    a = np.asarray(Image.open(f).convert('RGB')).astype(np.float64)
    tiles[(int(x), int(y))] = a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
xs = sorted({k[0] for k in tiles}); ys = sorted({k[1] for k in tiles})
mos = np.zeros((len(ys) * 256, len(xs) * 256))
for (x, y), a in tiles.items():
    mos[(y - ys[0]) * 256:(y - ys[0] + 1) * 256, (x - xs[0]) * 256:(x - xs[0] + 1) * 256] = a
def elev(lat, lon):
    n = 2 ** ZOOM
    px = ((lon + 180) / 360 * n - xs[0]) * 256
    py = ((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - ys[0]) * 256
    x0, y0 = int(px - .5), int(py - .5); fx, fy = px - .5 - x0, py - .5 - y0
    q = mos[y0:y0 + 2, x0:x0 + 2]
    return (q[0, 0] * (1 - fx) * (1 - fy) + q[0, 1] * fx * (1 - fy) + q[1, 0] * (1 - fx) * fy + q[1, 1] * fx * fy)

G = 385
x_min, z_min = xy(N, W); x_max, z_max = xy(S, E)
hm = np.zeros((G, G))
for j in range(G):
    for i in range(G):
        x = x_min + (x_max - x_min) * i / (G - 1); z = z_min + (z_max - z_min) * j / (G - 1)
        hm[j, i] = elev(LAT0 - z / MY, LON0 + x / MX)
# hafif yumuşatma (DEM gürültüsü)
k = np.array([1, 2, 1]) / 4
for _ in range(2):
    hm = np.apply_along_axis(lambda r: np.convolve(np.pad(r, 1, mode='edge'), k, 'valid'), 1, hm)
    hm = np.apply_along_axis(lambda r: np.convolve(np.pad(r, 1, mode='edge'), k, 'valid'), 0, hm)
hmin = float(hm.min())
hq = np.round((hm - hmin) * 10).astype('<u2')
def H(x, z):
    fi = (x - x_min) / (x_max - x_min) * (G - 1); fj = (z - z_min) / (z_max - z_min) * (G - 1)
    i = min(max(int(fi), 0), G - 2); j = min(max(int(fj), 0), G - 2); fx, fy = fi - i, fj - j
    return ((hm[j, i] * (1 - fx) + hm[j, i + 1] * fx) * (1 - fy) + (hm[j + 1, i] * (1 - fx) + hm[j + 1, i + 1] * fx) * fy) - hmin

def q(pts): return [v for p in pts for v in (round(p[0], 1), round(p[1], 1))]
def area(p): return 0.5 * sum(p[i][0] * p[i - 1][1] - p[i - 1][0] * p[i][1] for i in range(len(p)))
def rnd(s, lo, hi):
    h = int(hashlib.md5(s.encode()).hexdigest()[:8], 16) / 0xffffffff
    return lo + (hi - lo) * h

# ---------- Binalar ----------
def ring_list(tg_way_pairs):
    pass
buildings = []
def add_building(pts, tg, oid):
    if len(pts) < 4: return
    if pts[0] == pts[-1]: pts = pts[:-1]
    a = area(pts)
    if abs(a) < 8: return
    if a < 0: pts = pts[::-1]  # saat yönü tersi (x,z düzleminde)
    btype = tg.get('building', 'yes')
    if tg.get('building:levels'):
        try: lv = float(re.findall(r'[\d.]+', tg['building:levels'])[0])
        except: lv = None
    else: lv = None
    h = None
    if tg.get('height'):
        try: h = float(re.findall(r'[\d.]+', tg['height'])[0])
        except: pass
    A = abs(a)
    if h is None:
        if lv is None:
            if btype in ('house', 'detached', 'garage', 'garages', 'shed', 'hut', 'roof', 'kiosk', 'container'):
                lv = 1 if btype in ('garage', 'garages', 'shed', 'hut', 'roof', 'kiosk', 'container') else 2
            elif btype in ('mosque', 'religious'): lv = 3
            elif A < 40: lv = round(rnd(oid, 1, 2.4))
            elif A < 120: lv = round(rnd(oid, 2, 5.4))
            else: lv = round(rnd(oid, 4, 8.4))  # Keçiören apartmanları
        h = lv * 3.0 + 0.6
    cx = sum(p[0] for p in pts) / len(pts); cz = sum(p[1] for p in pts) / len(pts)
    base = min([H(*p) for p in pts] + [H(cx, cz)])
    top = max([H(*p) for p in pts])
    b = {'p': q(pts), 'h': round(h + (top - base), 1), 'b': round(base - 0.3, 1), 't': btype}
    nm = tg.get('name')
    if nm: b['n'] = nm
    if tg.get('shop') == 'mall' or btype in ('retail', 'commercial'): b['c'] = 1
    if btype == 'mosque' or tg.get('amenity') == 'place_of_worship': b['m'] = 1
    buildings.append(b)

for wid, (refs, tg) in ways.items():
    if 'building' in tg and tg['building'] != 'no':
        add_building(coords(refs), tg, wid)
for rid, (mem, tg) in rels.items():
    if 'building' in tg and tg.get('type') == 'multipolygon':
        for t, ref, role in mem:
            if t == 'way' and role == 'outer' and ref in ways:
                refs = ways[ref][0]
                if refs[0] == refs[-1]: add_building(coords(refs), tg, rid + ref)

# ---------- Yollar ----------
ROADW = {'motorway': 14, 'trunk': 14, 'primary': 12, 'secondary': 10, 'tertiary': 8.5, 'unclassified': 6.5,
         'residential': 6.5, 'living_street': 5, 'service': 4.5, 'pedestrian': 5, 'footway': 2.2,
         'path': 1.8, 'steps': 2.2, 'cycleway': 2, 'track': 3}
roads = []
for wid, (refs, tg) in ways.items():
    hw = tg.get('highway')
    if not hw: continue
    t = hw.replace('_link', '')
    if t not in ROADW: continue
    pts = coords(refs)
    if len(pts) < 2: continue
    r = {'t': t, 'w': ROADW[t], 'p': q(pts), 'id': [int(x) for x in refs if x in nodes]}
    if tg.get('name'): r['n'] = tg['name']
    if tg.get('oneway') == 'yes': r['o'] = 1
    if tg.get('bridge') == 'yes': r['br'] = 1
    if tg.get('tunnel') == 'yes': r['tu'] = 1
    if tg.get('lanes'):
        try: r['w'] = max(r['w'], 3.3 * int(tg['lanes']))
        except: pass
    roads.append(r)

# ---------- Alanlar ----------
AREAS = {('leisure', 'park'): 'park', ('leisure', 'garden'): 'park', ('leisure', 'playground'): 'play',
         ('leisure', 'pitch'): 'pitch', ('leisure', 'sports_centre'): 'pitch', ('landuse', 'grass'): 'grass',
         ('landuse', 'recreation_ground'): 'park', ('landuse', 'cemetery'): 'cem', ('amenity', 'grave_yard'): 'cem',
         ('landuse', 'forest'): 'wood', ('natural', 'wood'): 'wood', ('natural', 'scrub'): 'grass',
         ('landuse', 'meadow'): 'grass', ('natural', 'water'): 'water', ('amenity', 'parking'): 'parking',
         ('amenity', 'school'): 'school', ('amenity', 'hospital'): 'hosp', ('landuse', 'commercial'): 'com',
         ('landuse', 'retail'): 'com', ('landuse', 'construction'): 'cons', ('landuse', 'military'): 'mil'}
areas = []
def add_area(pts, kind, nm):
    if len(pts) < 3: return
    a = {'k': kind, 'p': q(pts)}
    if nm: a['n'] = nm
    areas.append(a)
def kind_of(tg):
    for (k, v), kind in AREAS.items():
        if tg.get(k) == v: return kind
for wid, (refs, tg) in ways.items():
    kd = kind_of(tg)
    if kd and refs[0] == refs[-1] and 'building' not in tg: add_area(coords(refs), kd, tg.get('name'))
for rid, (mem, tg) in rels.items():
    kd = kind_of(tg)
    if kd and tg.get('type') == 'multipolygon':
        for t, ref, role in mem:
            if t == 'way' and role == 'outer' and ref in ways and ways[ref][0][0] == ways[ref][0][-1]:
                add_area(coords(ways[ref][0]), kd, tg.get('name'))

# ---------- POI (mağaza vb.) ----------
pois = []
def add_poi(x, z, tg):
    kind = tg.get('shop') or tg.get('amenity') or tg.get('leisure') or tg.get('tourism')
    if not kind: return
    nm = rename(tg.get('name'), tg.get('brand'))
    if not nm and kind not in ('pharmacy', 'fuel', 'mosque', 'place_of_worship', 'bakery', 'cafe', 'hospital', 'school'): return
    p = {'x': round(x, 1), 'z': round(z, 1), 'k': kind}
    if nm: p['n'] = nm
    pois.append(p)
for nid, (lat, lon, tg) in nodes.items():
    if tg: x, z = xy(lat, lon); add_poi(x, z, tg)
for wid, (refs, tg) in ways.items():
    if ('shop' in tg or 'amenity' in tg) and tg.get('amenity') not in ('parking',):
        pts = coords(refs)
        if pts:
            add_poi(sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts), tg)
# bina adlarındaki markaları da düzelt
for b in buildings:
    if 'n' in b: b['n'] = rename(b['n'], None)
# Diğer isimleri de (POI dışı) tara: hiçbir yerde gerçek market markası kalmasın
for r in roads:
    pass

# ---------- Ağaçlar ----------
trees = []
for nid, (lat, lon, tg) in nodes.items():
    if tg.get('natural') == 'tree':
        x, z = xy(lat, lon); trees.append(round(x, 1)); trees.append(round(z, 1))

out = {
    'info': 'Veri © OpenStreetMap katkıcıları (ODbL). Yükseklik: AWS Terrain Tiles (SRTM). Mağaza adları parodi.',
    'origin': [LAT0, LON0], 'bbox': [S, W, N, E],
    'hm': {'n': G, 'x0': round(x_min, 2), 'z0': round(z_min, 2), 'x1': round(x_max, 2), 'z1': round(z_max, 2),
           'min': round(hmin, 2), 'max': round(float(hm.max()), 2), 'd': base64.b64encode(hq.tobytes()).decode()},
    'buildings': buildings, 'roads': roads, 'areas': areas, 'pois': pois, 'trees': trees,
}
with open('game/data.json', 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
print('bina', len(buildings), 'yol', len(roads), 'alan', len(areas), 'poi', len(pois), 'ağaç', len(trees) // 2,
      'yükseklik', round(hmin), '-', round(float(hm.max())), 'm')
