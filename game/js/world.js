// Dünya verisi: yükseklik, yollar, alanlar, bina karoları ve uzamsal ızgaralar.
export const DRIVE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);
export const WALK = new Set(['footway', 'pedestrian', 'path', 'steps', 'cycleway', 'living_street', 'residential', 'tertiary', 'secondary', 'primary', 'unclassified']);
export const CHUNK = 250;
const RG = 50;

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// büyüyen Float32 tampon (geometri biriktiricileri için; JS dizisi + kopya yerine)
export class FBuf {
  constructor(cap = 3072) { this.d = new Float32Array(cap); this.l = 0; }
  need(m) { if (this.l + m > this.d.length) { const nd = new Float32Array(Math.max(this.d.length * 2, this.l + m)); nd.set(this.d.subarray(0, this.l)); this.d = nd; } }
  p2(a, b) { this.need(2); const d = this.d, l = this.l; d[l] = a; d[l + 1] = b; this.l = l + 2; }
  p3(a, b, c) { this.need(3); const d = this.d, l = this.l; d[l] = a; d[l + 1] = b; d[l + 2] = c; this.l = l + 3; }
  // doluysa kopyalamadan görünüm ver
  out() { return this.l > this.d.length * 0.7 ? this.d.subarray(0, this.l) : this.d.slice(0, this.l); }
}
// tek geçişte kutu + kutudan küre (computeBoundingSphere'in iki yavaş geçişi yerine)
export function fastBounds(g, THREE) {
  const a = g.attributes.position.array;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i], y = a[i + 1], z = a[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2);
}
export const lerp = (a, b, t) => a + (b - a) * t;
export function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }
export function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
export function pip(x, z, p) {
  let ins = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}
export function closestOnSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return [ax + dx * t, az + dz * t, t];
}
const smooth = (t) => t * t * (3 - 2 * t);
const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));

// hmd.txt: desimetre cinsinden yükseklikler; satır içi fark kodlu baytlar, base64 metin olarak (bkz. tools/build_world.py)
function decodeHM(buf, W, H) {
  const b = new Uint8Array(buf), out = new Uint16Array(W * H);
  for (let j = 0, k = 0, p = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
    const c = b[p++];
    if (c) out[k] = (i > 0 ? out[k - 1] : j > 0 ? out[k - W] : 0) + c - 128;
    else { out[k] = b[p] | (b[p + 1] << 8); p += 2; }
  }
  return out;
}
export function fromB64(t) {
  t = t.trim();
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(t).buffer;
  const s = atob(t), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}

async function fetchProgress(url, onBytes) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  if (!r.body || !onBytes) return r;
  const reader = r.body.getReader(); const chunks = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; onBytes(n); }
  return new Response(new Blob(chunks));
}

export class World {
  static async load(base, progress) {
    const w = new World();
    let got = 0; const total = 5.7e6;
    const onB = (k) => { let last = 0; return (n) => { got += n - last; last = n; progress(Math.min(0.5, got / total * 0.5), `Harita indiriliyor… ${(got / 1e6).toFixed(1)} MB`); }; };
    const [meta, hmBuf, roads, areas] = await Promise.all([
      fetchProgress(base + 'meta.json', onB()).then((r) => r.json()),
      fetchProgress(base + 'hmd.txt', onB()).then((r) => r.text()).then(fromB64),
      fetchProgress(base + 'roads.json', onB()).then((r) => r.json()),
      fetchProgress(base + 'areas.json', onB()).then((r) => r.json()),
    ]);
    w.base = base; w.meta = meta;
    const hm = meta.hm; w.GW = hm.w; w.GH = hm.h; w.X0 = hm.x0; w.Z0 = hm.z0; w.STEP = hm.step; w.HMIN = hm.min;
    w.X1 = w.X0 + (w.GW - 1) * w.STEP; w.Z1 = w.Z0 + (w.GH - 1) * w.STEP;
    const u16 = decodeHM(hmBuf, w.GW, w.GH); w.hm = new Float32Array(u16.length); for (let i = 0; i < u16.length; i++) w.hm[i] = u16[i] / 10;
    w.roads = roads.roads; w.water = roads.water; w.areas = areas.areas; w.treesOSM = areas.trees;
    w.pois = meta.pois; w.boundary = meta.boundary;
    w.CW = Math.ceil((w.X1 - w.X0) / CHUNK); w.CH = Math.ceil((w.Z1 - w.Z0) / CHUNK);
    w.index();
    return w;
  }

  index() {
    // yol ızgarası
    this.rgrid = new Map();
    for (const r of this.roads) {
      const p = r.p; r.len = 0;
      let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
      for (let i = 0; i < p.length - 2; i += 2) {
        const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); r.len += L;
        const pad = r.w / 2 + 8;
        const a0 = Math.floor((Math.min(p[i], p[i + 2]) - pad - this.X0) / RG), a1 = Math.floor((Math.max(p[i], p[i + 2]) + pad - this.X0) / RG);
        const b0 = Math.floor((Math.min(p[i + 1], p[i + 3]) - pad - this.Z0) / RG), b1 = Math.floor((Math.max(p[i + 1], p[i + 3]) + pad - this.Z0) / RG);
        for (let gz = b0; gz <= b1; gz++) for (let gx = a0; gx <= a1; gx++) { const k = gz * 4096 + gx; let a = this.rgrid.get(k); if (!a) this.rgrid.set(k, a = []); a.push(r, i); }
      }
      for (let i = 0; i < p.length; i += 2) { mnx = Math.min(mnx, p[i]); mxx = Math.max(mxx, p[i]); mnz = Math.min(mnz, p[i + 1]); mxz = Math.max(mxz, p[i + 1]); }
      r.bb = [mnx, mnz, mxx, mxz];
      r.drive = DRIVE.has(r.t);
      r.flat = (r.drive || r.t === 'pedestrian') && !r.br && !r.tu;
    }
    // köprü tablaları
    this.decks = [];
    for (const r of this.roads) {
      if (!r.br || !r.drive) continue;
      const p = r.p, n = p.length / 2;
      const h0 = this.hs(p[0], p[1]), h1 = this.hs(p[p.length - 2], p[p.length - 1]);
      const ds = [0]; for (let i = 1; i < n; i++) ds.push(ds[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
      const L = ds[n - 1] || 1;
      r.deckH = ds.map((d) => lerp(h0, h1, d / L) + 0.3);
      this.decks.push(r);
    }
    // alan ızgarası (chunk bazında)
    this.agrid = new Map();
    for (const a of this.areas) {
      const p = a.p; let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
      for (let i = 0; i < p.length; i += 2) { mnx = Math.min(mnx, p[i]); mxx = Math.max(mxx, p[i]); mnz = Math.min(mnz, p[i + 1]); mxz = Math.max(mxz, p[i + 1]); }
      a.bb = [mnx, mnz, mxx, mxz];
      for (let cz = Math.floor((mnz - this.Z0) / CHUNK); cz <= Math.floor((mxz - this.Z0) / CHUNK); cz++)
        for (let cx = Math.floor((mnx - this.X0) / CHUNK); cx <= Math.floor((mxx - this.X0) / CHUNK); cx++) {
          const k = this.ckey(cx, cz); let l = this.agrid.get(k); if (!l) this.agrid.set(k, l = []); l.push(a);
        }
    }
    // araç yol ağı
    this.gnodes = new Map();
    for (const r of this.roads) {
      if (!r.drive || !r.id || r.id.length * 2 !== r.p.length) continue;
      for (let i = 0; i < r.id.length; i++) if (!this.gnodes.has(r.id[i])) this.gnodes.set(r.id[i], { id: r.id[i], x: r.p[i * 2], z: r.p[i * 2 + 1], e: [], deg: 0, maxw: 0 });
      for (let i = 0; i < r.id.length - 1; i++) {
        const a = this.gnodes.get(r.id[i]), b = this.gnodes.get(r.id[i + 1]);
        a.e.push({ to: b, road: r, i: i * 2, dir: 1 }); a.deg++; b.deg++;
        a.maxw = Math.max(a.maxw, r.w); b.maxw = Math.max(b.maxw, r.w);
        if (!r.o) b.e.push({ to: a, road: r, i: i * 2, dir: -1 });
      }
    }
    this.gnodeArr = [...this.gnodes.values()].filter((n) => n.e.length);
    this.ngrid = new Map();
    for (const n of this.gnodeArr) { const k = Math.floor((n.z - this.Z0) / 100) * 4096 + Math.floor((n.x - this.X0) / 100); let a = this.ngrid.get(k); if (!a) this.ngrid.set(k, a = []); a.push(n); }
    // bina durumları
    this.tileState = new Map(); this.bchunks = new Map(); this.bgrid = new Map(); this.chunkH = new Map();
    this.landmarks = [];
  }

  ckey(cx, cz) { return cz * 1024 + cx; }
  chunkOf(x, z) { return [Math.floor((x - this.X0) / CHUNK), Math.floor((z - this.Z0) / CHUNK)]; }
  inWorld(x, z) { return x > this.X0 + 20 && x < this.X1 - 20 && z > this.Z0 + 20 && z < this.Z1 - 20; }

  // ham bilineer yükseklik
  h0(x, z) {
    const fi = clamp((x - this.X0) / this.STEP, 0, this.GW - 1.001), fj = clamp((z - this.Z0) / this.STEP, 0, this.GH - 1.001);
    const i = fi | 0, j = fj | 0, fx = fi - i, fy = fj - j, k = j * this.GW + i, h = this.hm, W = this.GW;
    return (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fy) + (h[k + W] * (1 - fx) + h[k + W + 1] * fx) * fy;
  }
  // yumuşak bikübik yükseklik
  hs(x, z) {
    const fi = clamp((x - this.X0) / this.STEP, 1, this.GW - 3.001), fj = clamp((z - this.Z0) / this.STEP, 1, this.GH - 3.001);
    const i = fi | 0, j = fj | 0, fx = fi - i, fy = fj - j, h = this.hm, W = this.GW;
    let k = (j - 1) * W + i;
    const r0 = cr(h[k - 1], h[k], h[k + 1], h[k + 2], fx); k += W;
    const r1 = cr(h[k - 1], h[k], h[k + 1], h[k + 2], fx); k += W;
    const r2 = cr(h[k - 1], h[k], h[k + 1], h[k + 2], fx); k += W;
    const r3 = cr(h[k - 1], h[k], h[k + 1], h[k + 2], fx);
    return cr(r0, r1, r2, r3, fy);
  }
  roadsNear(x, z) { return this.rgrid.get(Math.floor((z - this.Z0) / RG) * 4096 + Math.floor((x - this.X0) / RG)); }
  // yolları düzleştirilmiş zemin (terrain vertex'leri için)
  hFlat(x, z) {
    const base = this.hs(x, z);
    const list = this.roadsNear(x, z); if (!list) return base;
    let best = 1e9, bqx = 0, bqz = 0;
    for (let k = 0; k < list.length; k += 2) {
      const r = list[k], i = list[k + 1]; if (!r.flat) continue;
      const p = r.p, ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t, qz = az + dz * t;
      const d = Math.sqrt((qx - x) * (qx - x) + (qz - z) * (qz - z)) - (r.w / 2 + 2.6);
      if (d < best) { best = d; bqx = qx; bqz = qz; }
    }
    if (best >= 7) return base;
    const bh = this.hs(bqx, bqz);
    if (best <= 0) return bh;
    if (best < 7) return lerp(bh, base, smooth(best / 7));
    return base;
  }
  nearestRoad(x, z, maxD = 12, filter) {
    const list = this.roadsNear(x, z); if (!list) return null;
    let best = null, bd = maxD;
    for (let k = 0; k < list.length; k += 2) {
      const r = list[k], i = list[k + 1]; if (filter && !filter(r)) continue;
      const [qx, qz, t] = closestOnSeg(x, z, r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3]);
      const d = Math.hypot(qx - x, qz - z) - r.w / 2;
      if (d < bd) { bd = d; best = { r, i, t, qx, qz, d }; }
    }
    return best;
  }
  // fizik zemini: chunk ağı varsa onun üçgenleri
  H(x, z) {
    const cx = Math.floor((x - this.X0) / CHUNK), cz = Math.floor((z - this.Z0) / CHUNK);
    const c = this.chunkH.get(this.ckey(cx, cz));
    if (!c) return this.hFlat(x, z);
    const N = c.n, fi = clamp((x - c.x0) / c.step, 0, N - 0.0001), fj = clamp((z - c.z0) / c.step, 0, N - 0.0001);
    const i = fi | 0, j = fj | 0, fx = fi - i, fy = fj - j, W = N + 1, k = j * W + i, h = c.h;
    const a = h[k], b = h[k + 1], cc = h[k + W], d = h[k + W + 1];
    if (fx + fy <= 1) return a + (b - a) * fx + (cc - a) * fy;
    return d + (cc - d) * (1 - fx) + (b - d) * (1 - fy);
  }
  // köprüler dahil zemin
  ground(x, z, y) {
    const g = this.H(x, z);
    const list = this.roadsNear(x, z); if (!list) return g;
    let best = g;
    for (let k = 0; k < list.length; k += 2) {
      const r = list[k], i = list[k + 1]; if (!r.deckH) continue;
      const p = r.p, [qx, qz, t] = closestOnSeg(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]);
      if (Math.hypot(qx - x, qz - z) > r.w / 2 + 0.6) continue;
      const dh = lerp(r.deckH[i / 2], r.deckH[i / 2 + 1], t);
      if (dh > best && (y === undefined || y > dh - 2.5)) best = dh;
    }
    return best;
  }

  // ---------- binalar ----------
  tilesFor(x, z, R) {
    const T = this.meta.tile, out = [];
    for (const [i, j] of this.meta.tiles) {
      const x0 = this.X0 + i * T, z0 = this.Z0 + j * T;
      const dx = Math.max(x0 - x, 0, x - (x0 + T)), dz = Math.max(z0 - z, 0, z - (z0 + T));
      if (Math.hypot(dx, dz) < R) out.push(i + '_' + j);
    }
    return out;
  }
  async loadTile(key) {
    if (this.tileState.has(key)) return this.tileState.get(key);
    const pr = fetch(this.base + 'b_' + key + '.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((list) => {
      for (const b of list) this.addBuilding(b);
      return true;
    });
    pr.catch(() => this.tileState.delete(key)); // yeniden denenebilsin
    this.tileState.set(key, pr);
    return pr;
  }
  addBuilding(b) {
    let p = b.p; const n = p.length / 2;
    let cx = 0, cz = 0, minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, A = 0;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      cx += p[i]; cz += p[i + 1]; minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]); minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]);
      A += p[j] * p[i + 1] - p[i] * p[j + 1];
    }
    cx /= n; cz /= n;
    // saat yönünde sıra (dışarıdan bakınca u ekseni sağa doğru): işaretli alan negatif olsun
    let shops = b.s ? new Set(b.s) : null;
    if (A > 0) {
      const q = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); p = q;
      if (shops) { const s2 = new Set(); for (const e of shops) s2.add((n - 2 - e + n) % n); shops = s2; }
    }
    const bd = { p: new Float32Array(p), minx, maxx, minz, maxz, cx, cz, base: b.b, top: b.b + b.h, h: b.h, lv: b.lv, k: b.k, n: b.n, rf: b.rf, shops, area: Math.abs(A) / 2, // kimlik konumdan türer: karolar hangi sırayla inerse insin bina her açılışta aynı renkte olur
      id: (Math.imul(Math.round(cx * 10), 73856093) ^ Math.imul(Math.round(cz * 10), 19349663)) >>> 12 };
    const [ccx, ccz] = this.chunkOf(cx, cz), ck = this.ckey(ccx, ccz);
    let ch = this.bchunks.get(ck); if (!ch) this.bchunks.set(ck, ch = []); ch.push(bd);
    // saçağın altından geçilir: çarpışma ızgarasına girmez
    if (bd.k !== 'o') for (let gz = Math.floor((minz - this.Z0) / 25); gz <= Math.floor((maxz - this.Z0) / 25); gz++)
      for (let gx = Math.floor((minx - this.X0) / 25); gx <= Math.floor((maxx - this.X0) / 25); gx++) {
        const k = gz * 8192 + gx; let a = this.bgrid.get(k); if (!a) this.bgrid.set(k, a = []); a.push(bd);
      }
    if (bd.k === 'a' || bd.k === 'm' || bd.k === 'h' || bd.k === 's') if (bd.n) this.landmarks.push(bd);
  }
  // bina olmayan sabit engel (metro girişi): çarpışma ızgarasına eklenir, çizilmez
  addCollider(p, base, top) {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); }
    const o = { p: new Float32Array(p), minx: a, maxx: c, minz: b, maxz: d, cx: (a + c) / 2, cz: (b + d) / 2, base, top, h: top - base, lv: 1, k: 'mt', area: 0, id: 0 };
    for (let gz = Math.floor((b - this.Z0) / 25); gz <= Math.floor((d - this.Z0) / 25); gz++) for (let gx = Math.floor((a - this.X0) / 25); gx <= Math.floor((c - this.X0) / 25); gx++) { const k = gz * 8192 + gx; let l = this.bgrid.get(k); if (!l) this.bgrid.set(k, l = []); l.push(o); }
  }
  buildingsNear(x, z) { return this.bgrid.get(Math.floor((z - this.Z0) / 25) * 8192 + Math.floor((x - this.X0) / 25)) || []; }
  insideBuilding(x, z) { for (const b of this.buildingsNear(x, z)) if (x > b.minx && x < b.maxx && z > b.minz && z < b.maxz && pip(x, z, b.p)) return b; return null; }
  nodesNear(x, z, R) {
    const out = [];
    for (let gz = Math.floor((z - R - this.Z0) / 100); gz <= Math.floor((z + R - this.Z0) / 100); gz++)
      for (let gx = Math.floor((x - R - this.X0) / 100); gx <= Math.floor((x + R - this.X0) / 100); gx++) {
        const a = this.ngrid.get(gz * 4096 + gx); if (a) for (const n of a) out.push(n);
      }
    return out;
  }
  nearestNode(x, z, R = 300) {
    let best = null, bd = 1e9;
    for (const n of this.nodesNear(x, z, R)) { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  // A* rota (GPS) — ikili yığın ile
  // maxIt: kısa yol arayanlar (polis) için üst sınır; ulaşılamayan hedefte bütün ilçeyi taramasın
  route(ax, az, bx, bz, maxIt = 200000) {
    const s = this.nearestNode(ax, az), t = this.nearestNode(bx, bz, 600);
    if (!s || !t) return null;
    const g = new Map([[s, 0]]), came = new Map(), closed = new Set();
    const hf = (n) => Math.hypot(n.x - t.x, n.z - t.z);
    const heap = [[hf(s), s]];
    const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    let it = 0;
    while (heap.length && it++ < maxIt) {
      const [, cur] = pop();
      if (cur === t) break;
      if (closed.has(cur)) continue; closed.add(cur);
      const gc = g.get(cur);
      for (const e of cur.e) {
        if (closed.has(e.to)) continue;
        const L = Math.hypot(e.to.x - cur.x, e.to.z - cur.z) * (e.road.w >= 10 ? 0.8 : e.road.t === 'service' ? 1.6 : 1);
        const ng = gc + L;
        if (ng < (g.get(e.to) ?? 1e18)) { g.set(e.to, ng); came.set(e.to, cur); push([ng + hf(e.to) * 0.8, e.to]); }
      }
    }
    if (!came.has(t)) return null;
    const nodes = []; let c = t; while (c) { nodes.push(c); c = came.get(c); }
    nodes.reverse(); const path = []; for (const n of nodes) path.push(n.x, n.z);
    return path;
  }
}
