// Sokak donatısı: ağaçlar, sokak lambaları (gece ışık havuzları), bordürler, köprüler.
import { snowy } from './terrain.js';
import * as THREE from 'three';
import { CHUNK, DRIVE, hash, pip, closestOnSeg, FBuf, fastBounds } from './world.js';
import { mulberry } from './textures.js';

class Acc {
  constructor(uv) { this.p = new FBuf(); this.n = new FBuf(); this.c = new FBuf(); this.uv = uv ? new FBuf() : null; }
  v(x, y, z, nx, ny, nz, c, u, w) { this.p.p3(x, y, z); this.n.p3(nx, ny, nz); if (c) this.c.p3(c.r, c.g, c.b); if (this.uv) this.uv.p2(u, w); }
  geo() {
    if (!this.p.l) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.out(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.n.out(), 3));
    if (this.c.l) g.setAttribute('color', new THREE.BufferAttribute(this.c.out(), 3));
    if (this.uv) g.setAttribute('uv', new THREE.BufferAttribute(this.uv.out(), 2));
    fastBounds(g, THREE); return g;
  }
  // önceden yapılmış geometriyi dönüşümle ekle
  addGeo(src, m, col, jitter) {
    const P = src.attributes.position.array, N = src.attributes.normal.array, e = m.elements, q = _nm.getNormalMatrix(m).elements;
    const idx = src.index ? src.index.array : null, cnt = idx ? idx.length : P.length / 3, hx = e[12] * 13 | 0;
    this.p.need(cnt * 3); this.n.need(cnt * 3); if (col) this.c.need(cnt * 3);
    for (let k = 0; k < cnt; k++) {
      const i = idx ? idx[k] : k, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], a = N[i * 3], b = N[i * 3 + 1], c = N[i * 3 + 2];
      const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
      this.p.p3(e[0] * x + e[4] * y + e[8] * z + e[12], vy, e[2] * x + e[6] * y + e[10] * z + e[14]);
      let nx = q[0] * a + q[3] * b + q[6] * c, ny = q[1] * a + q[4] * b + q[7] * c, nz = q[2] * a + q[5] * b + q[8] * c;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; this.n.p3(nx / l, ny / l, nz / l);
      if (!col) continue;
      if (jitter) { const s = 0.75 + 0.5 * ((vy - e[13]) / jitter) + (hash(i * 7 + hx) - 0.5) * 0.15; this.c.p3(col.r * s, col.g * s, col.b * s); }
      else this.c.p3(col.r, col.g, col.b);
    }
  }
}
const LIN = new Map(); // salt okunur renk önbelleği
const lin = (h) => { let c = LIN.get(h); if (!c) LIN.set(h, c = new THREE.Color(h)); return c; };
const _nm = new THREE.Matrix3();

// ağaç parçaları
function crownGeo(seed) {
  const r = mulberry(seed), parts = [];
  const g = new THREE.IcosahedronGeometry(1, 1);
  const n = 4 + Math.floor(r() * 2);
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = g.clone(); const s = 0.9 + r() * 0.7;
    const p = c.attributes.position;
    for (let k = 0; k < p.count; k++) { const d = 1 + (r() - 0.5) * 0.35; p.setXYZ(k, p.getX(k) * d, p.getY(k) * d, p.getZ(k) * d); }
    c.scale(s, s * 0.85, s); c.translate((r() - 0.5) * 2.2, (r() - 0.3) * 1.4, (r() - 0.5) * 2.2);
    out.push(c);
  }
  const m = mergeSimple(out); m.computeVertexNormals();
  // yuvarlak normal (yumuşak yaprak ışığı)
  const p = m.attributes.position, nn = m.attributes.normal;
  for (let k = 0; k < p.count; k++) { const v = new THREE.Vector3(p.getX(k), p.getY(k) - 0.2, p.getZ(k)).normalize(); const o = new THREE.Vector3(nn.getX(k), nn.getY(k), nn.getZ(k)); o.lerp(v, 0.6).normalize(); nn.setXYZ(k, o.x, o.y, o.z); }
  return m;
}
function mergeSimple(list) {
  const pos = [], nor = [];
  for (const g of list) { const q = g.index ? g.toNonIndexed() : g; pos.push(...q.attributes.position.array); nor.push(...(q.attributes.normal ? q.attributes.normal.array : new Float32Array(q.attributes.position.count * 3))); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const CROWNS = [crownGeo(1), crownGeo(2), crownGeo(3)];
const TRUNK = new THREE.CylinderGeometry(0.14, 0.24, 3.2, 6).translate(0, 1.6, 0).toNonIndexed();
const PINE = (() => { const a = []; for (let i = 0; i < 4; i++) { const c = new THREE.ConeGeometry(2.2 - i * 0.45, 2.4, 8).toNonIndexed(); c.translate(0, 3 + i * 1.5, 0); a.push(c); } return mergeSimple(a); })();
const CYPRESS = new THREE.ConeGeometry(0.85, 7.5, 8).translate(0, 4.6, 0).toNonIndexed();
const POLE = new THREE.CylinderGeometry(0.07, 0.11, 8, 8).translate(0, 4, 0).toNonIndexed();

// ışık havuzu dokusu
function poolTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,200,130,1)'); gr.addColorStop(0.4, 'rgba(255,170,90,.45)'); gr.addColorStop(1, 'rgba(255,150,70,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Props {
  constructor(world, scene, Q) {
    this.w = world; this.scene = scene; this.Q = Q;
    this.night = { value: 0 };
    this.treeMat = new THREE.MeshStandardMaterial({ name: 'p_treeMat', vertexColors: true, roughness: 0.9 });
    this.barkMat = new THREE.MeshStandardMaterial({ name: 'p_barkMat', vertexColors: true, roughness: 0.95 });
    this.metalMat = new THREE.MeshStandardMaterial({ name: 'p_metalMat', vertexColors: true, roughness: 0.45, metalness: 0.6 });
    this.concreteMat = new THREE.MeshStandardMaterial({ name: 'p_concreteMat', vertexColors: true, roughness: 0.9 });
    this.lampMat = new THREE.MeshStandardMaterial({ name: 'p_lampMat', color: '#fff4dd', emissive: '#ffd9a0', emissiveIntensity: 0.1, roughness: 0.3 });
    snowy(this.treeMat); snowy(this.concreteMat);
    this.poolMat = new THREE.MeshBasicMaterial({ name: 'p_poolMat', map: poolTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: true });
    this.deckMat = new THREE.MeshStandardMaterial({ name: 'p_deckMat', color: '#4a4a4c', roughness: 0.9 });
    this.markMat = new THREE.MeshStandardMaterial({ name: 'p_markMat', color: '#dcdcd2', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.makeDecks();
  }
  setNight(v) { this.lampMat.emissiveIntensity = 0.1 + v * 4; this.poolMat.opacity = v * 0.5; }

  makeDecks() {
    const A = new Acc(), C = lin('#8d8a84'), D = lin('#505052');
    for (const r of this.w.decks) {
      const p = r.p, n = p.length / 2;
      for (let i = 0; i < n - 1; i++) {
        const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2], bz = p[i * 2 + 3], L = Math.hypot(bx - ax, bz - az); if (L < 0.1) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux, ha = r.deckH[i], hb = r.deckH[i + 1], hw = r.w / 2 + 0.6;
        const q = (s, t, y) => [ax + (bx - ax) * t + nx * s, y, az + (bz - az) * t + nz * s];
        const quad = (v, nn, c) => { for (const k of [0, 1, 2, 0, 2, 3]) A.v(...v[k], ...nn, c); };
        quad([q(-hw, 0, ha), q(hw, 0, ha), q(hw, 1, hb), q(-hw, 1, hb)].reverse(), [0, 1, 0], D);
        quad([q(-hw, 0, ha - 1.2), q(-hw, 1, hb - 1.2), q(hw, 1, hb - 1.2), q(hw, 0, ha - 1.2)].reverse(), [0, -1, 0], C);
        for (const s of [-1, 1]) {
          const w = s * hw;
          const v = [q(w, 0, ha - 1.2), q(w, 1, hb - 1.2), q(w, 1, hb + 1.0), q(w, 0, ha + 1.0)];
          quad(s > 0 ? v : [v[0], v[3], v[2], v[1]], [nx * s, 0, nz * s], C);
          const v2 = [q(w - s * 0.3, 0, ha), q(w - s * 0.3, 1, hb), q(w - s * 0.3, 1, hb + 1.0), q(w - s * 0.3, 0, ha + 1.0)];
          quad(s > 0 ? [v2[0], v2[3], v2[2], v2[1]] : v2, [-nx * s, 0, -nz * s], C);
        }
      }
    }
    const g = A.geo(); if (!g) return;
    const m = new THREE.Mesh(g, this.concreteMat); m.castShadow = m.receiveShadow = true; this.scene.add(m);
  }

  // ---------- chunk ----------
  build(cx, cz, level) { const it = this.buildIter(cx, cz, level, { until: Infinity }); let r; while (!(r = it.next()).done); return r.value; }
  // zaman dilimli inşa (bkz. Buildings.buildIter)
  *buildIter(cx, cz, level, ctl) {
    const over = () => performance.now() > ctl.until;
    const w = this.w, x0 = w.X0 + cx * CHUNK, z0 = w.Z0 + cz * CHUNK, x1 = x0 + CHUNK, z1 = z0 + CHUNK;
    const r = mulberry(cx * 7919 + cz * 104729);
    const T = new Acc(), B = new Acc(), M = new Acc(), K = new Acc(), L = new Acc(), PL = new Acc(true);
    const inChunk = (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1;
    const blocked = (x, z, m = 1.5) => {
      if (w.insideBuilding(x, z)) return true;
      const nr = w.nearestRoad(x, z, m, (rr) => rr.t !== 'path' && rr.t !== 'track'); return !!nr && nr.d < m;
    };
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pv = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    const tree = (x, z, kind, scale) => {
      const y = w.H(x, z) - 0.15;
      q.setFromAxisAngle(Y, r() * 6.28); s.setScalar(scale); pv.set(x, y, z); mtx.compose(pv, q, s);
      B.addGeo(TRUNK, mtx, lin('#5b4636'));
      if (kind === 0) {
        const hue = 0.2 + r() * 0.09, col = new THREE.Color().setHSL(hue, 0.42 + r() * 0.15, 0.17 + r() * 0.08);
        const m2 = mtx.clone().multiply(new THREE.Matrix4().makeTranslation(0, 4.3, 0));
        T.addGeo(CROWNS[Math.floor(r() * 3)], m2, col, 4 * scale);
      } else if (kind === 1) T.addGeo(PINE, mtx, lin(r() < 0.5 ? '#2c4a2a' : '#34502e'), 9 * scale);
      else T.addGeo(CYPRESS, mtx, lin('#2a4428'), 9 * scale);
    };
    if (level >= 1) {
      // alan ağaçları
      for (const a of w.agrid.get(w.ckey(cx, cz)) || []) {
        const dens = { park: 140, wood: 55, cem: 120, orchard: 70, grass: 400, play: 300, scrub: 500 }[a.k]; if (!dens) continue;
        const bx0 = Math.max(a.bb[0], x0), bx1 = Math.min(a.bb[2], x1), bz0 = Math.max(a.bb[1], z0), bz1 = Math.min(a.bb[3], z1);
        if (bx1 <= bx0 || bz1 <= bz0) continue;
        const cnt = Math.min(500, (bx1 - bx0) * (bz1 - bz0) / dens * this.Q.treeDensity);
        for (let i = 0; i < cnt; i++) {
          const x = bx0 + (bx1 - bx0) * r(), z = bz0 + (bz1 - bz0) * r();
          if (!pip(x, z, a.p) || blocked(x, z, 2)) continue;
          const kind = a.k === 'cem' ? (r() < 0.7 ? 2 : 0) : a.k === 'wood' ? (r() < 0.7 ? 1 : 0) : a.k === 'orchard' ? 0 : r() < 0.18 ? 1 : r() < 0.08 ? 2 : 0;
          tree(x, z, kind, a.k === 'orchard' ? 0.55 + r() * 0.2 : 0.75 + r() * 0.55);
          if (over()) yield;
        }
        if (over()) yield;
      }
      // bahçe ağaçları (gecekondu/konut aralarında)
      for (let i = 0; i < 40 * this.Q.treeDensity; i++) {
        const x = x0 + r() * CHUNK, z = z0 + r() * CHUNK;
        const nb = w.buildingsNear(x, z); if (!nb.length) continue;
        if (blocked(x, z, 3)) continue;
        tree(x, z, r() < 0.12 ? 2 : 0, 0.6 + r() * 0.5);
        if (over()) yield;
      }
      // OSM ağaçları
      const ot = w.treesOSM;
      for (let i = 0; i < ot.length; i += 2) if (inChunk(ot[i], ot[i + 1])) { tree(ot[i], ot[i + 1], 0, 0.8 + r() * 0.4); if (over()) yield; }
    }
    // yollar boyunca: ağaç, lamba, bordür
    const seen = new Set();
    for (let gz = Math.floor((z0 - w.Z0) / 50); gz < Math.ceil((z1 - w.Z0) / 50); gz++)
      for (let gx = Math.floor((x0 - w.X0) / 50); gx < Math.ceil((x1 - w.X0) / 50); gx++) {
        const l = w.rgrid.get(gz * 4096 + gx); if (!l) continue;
        for (let k = 0; k < l.length; k += 2) seen.add(l[k]);
      }
    for (const rd of seen) {
      if (!rd.drive || rd.tu || rd.br) continue;
      const p = rd.p, main = ['trunk', 'primary', 'secondary', 'tertiary'].includes(rd.t), res = rd.t === 'residential' || rd.t === 'unclassified';
      if (!main && !res) continue;
      let acc = 0;
      for (let i = 0; i < p.length - 2; i += 2) {
        const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], Ls = Math.hypot(bx - ax, bz - az); if (Ls < 0.5) { continue; }
        const ux = (bx - ax) / Ls, uz = (bz - az) / Ls, nx = -uz, nz = ux;
        // bordür
        if (level >= 2 && rd.t !== 'motorway') {
          for (const sd of [-1, 1]) {
            const off = rd.w / 2 + 0.12;
            for (let t = 0; t < Ls; t += 3) {
              const t2 = Math.min(Ls, t + 3), mx = ax + ux * (t + t2) / 2 + nx * off * sd, mz = az + uz * (t + t2) / 2 + nz * off * sd;
              if (!inChunk(mx, mz)) continue;
              const other = w.nearestRoad(mx, mz, 0.5, (rr) => rr !== rd && rr.drive && !rr.br && !rr.tu);
              if (other && other.d < 0.3) continue;
              const h0 = w.H(ax + ux * t + nx * off * sd, az + uz * t + nz * off * sd), h1 = w.H(ax + ux * t2 + nx * off * sd, az + uz * t2 + nz * off * sd);
              curb(K, ax + ux * t + nx * off * sd, az + uz * t + nz * off * sd, ax + ux * t2 + nx * off * sd, az + uz * t2 + nz * off * sd, h0, h1, nx * sd, nz * sd);
            }
          }
        }
        // lambalar ve cadde ağaçları
        const spacing = main ? 30 : 42;
        let t = (spacing - acc % spacing) % spacing;
        for (; t < Ls; t += spacing) {
          const idx = Math.floor((acc + t) / spacing);
          for (const sd of main && rd.w >= 10 ? [-1, 1] : [idx % 2 ? -1 : 1]) {
            const off = rd.w / 2 + 1.0, x = ax + ux * t + nx * off * sd, z = az + uz * t + nz * off * sd;
            if (!inChunk(x, z) || w.insideBuilding(x, z)) continue;
            // bölünmüş yollarda şeritler üst üste biner: direk karşı yolun ortasına dikilmesin
            if (w.nearestRoad(x, z, 0.5, (rr) => rr !== rd && rr.drive && !rr.tu && !rr.br)) continue;
            if (level >= 2) lamp(M, L, PL, w, x, z, -nx * sd, -nz * sd);
            if (level >= 1 && main && r() < 0.7) {
              const tx = x + ux * spacing / 2, tz = z + uz * spacing / 2;
              if (!blocked(tx, tz, 1.4)) tree(tx, tz, r() < 0.15 ? 2 : 0, 0.7 + r() * 0.3);
            }
          }
        }
        acc += Ls;
        if (over()) yield;
      }
    }
    // yol çizgileri ve yaya geçitleri (gerçek geometri, her mesafede net)
    const MK = new Acc();
    for (const rd of seen) if (rd.drive && !rd.tu && rd.t !== 'service' && rd.w >= 7.5 && (level >= 2 || rd.w >= 9)) { this.markRoad(MK, rd, inChunk); if (over()) yield; }
    if (level >= 2) this.crosswalks(MK, x0, z0, inChunk);
    if (over()) yield;
    const group = new THREE.Group(); group.matrixAutoUpdate = false;
    const add = (acc, mat, shadow = true) => { const g = acc.geo(); if (!g) return; const m = new THREE.Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); };
    for (const [acc, mat, sh] of [[T, this.treeMat], [B, this.barkMat], [M, this.metalMat], [K, this.concreteMat], [L, this.lampMat, false], [MK, this.markMat, false]]) { add(acc, mat, sh); if (over()) yield; }
    const pg = PL.geo(); if (pg) { const pm = new THREE.Mesh(pg, this.poolMat); pm.renderOrder = 2; group.add(pm); }
    this.scene.add(group);
    return group;
  }
  markRoad(MK, rd, inChunk) {
    const w = this.w, p = rd.p, lines = [];
    if (!rd.o) {
      if (rd.w >= 12) lines.push([0.15, null], [-0.15, null]);
      else lines.push([0, [3, 5]]);
    }
    if (rd.w >= 12 || (rd.o && rd.w >= 7)) {
      const lanes = Math.max(2, Math.round(rd.w / 3.3)), half = rd.o ? lanes : lanes / 2;
      for (let k = 1; k < half; k++) {
        const off = rd.o ? -rd.w / 2 + k * rd.w / lanes : k * rd.w / lanes;
        lines.push([off, [3, 6]]); if (!rd.o) lines.push([-off, [3, 6]]);
      }
      if (rd.w >= 12) lines.push([rd.w / 2 - 0.4, null], [-rd.w / 2 + 0.4, null]);
    }
    const hw = 0.075, lift = 0.035;
    // başka bir yolun asfaltı içinde kalan çizgiyi atla: kavşakta her çizgi; yan yana (bölünmüş) yolda kenar çizgileri,
    // karşılıklı iki kenardan yalnız biri kalır ki ortada tek refüj çizgisi olsun
    const buried = (x, z, ux, uz, d) => {
      const o = w.nearestRoad(x, z, -0.3, (rr) => rr !== rd && rr.drive && !rr.tu && !rr.br && rr.t !== 'service');
      if (!o) return false;
      const q = o.r.p, i = o.i, L = Math.hypot(q[i + 2] - q[i], q[i + 3] - q[i + 1]) || 1;
      const par = Math.abs(((q[i + 2] - q[i]) * ux + (q[i + 3] - q[i + 1]) * uz) / L) > 0.88;
      return par ? Math.abs(d) > rd.w / 2 - 1 && (o.d < -1.2 || rd.p[0] > q[0]) : true;
    };
    for (const [d, dash] of lines) {
      let s0 = 0;
      for (let i = 0; i < p.length - 2; i += 2) {
        const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], L = Math.hypot(bx - ax, bz - az);
        if (L < 0.05) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
        // kavşak uçlarında çizgiyi kes
        const cut0 = i === 0 ? 4 : 0, cut1 = i === p.length - 4 ? 4 : 0;
        const ivs = [];
        if (!dash) ivs.push([cut0, L - cut1]);
        else {
          const P = dash[0] + dash[1];
          for (let k = Math.floor(s0 / P); k * P < s0 + L; k++) { const a = Math.max(k * P - s0, cut0), b = Math.min(k * P + dash[0] - s0, L - cut1); if (b > a) ivs.push([a, b]); }
        }
        for (const [t0, t1] of ivs) {
          for (let t = t0; t < t1 - 0.01; t += 2) {
            const ta = t, tb = Math.min(t1, t + 2), mx = ax + ux * (ta + tb) / 2 + nx * d, mz = az + uz * (ta + tb) / 2 + nz * d;
            if (!inChunk(mx, mz) || buried(mx, mz, ux, uz, d)) continue;
            const P0 = [ax + ux * ta + nx * d, az + uz * ta + nz * d], P1 = [ax + ux * tb + nx * d, az + uz * tb + nz * d];
            const y0 = w.ground(P0[0], P0[1]) + lift, y1 = w.ground(P1[0], P1[1]) + lift;
            const v = [[P0[0] - nx * hw, y0, P0[1] - nz * hw], [P1[0] - nx * hw, y1, P1[1] - nz * hw], [P1[0] + nx * hw, y1, P1[1] + nz * hw], [P0[0] + nx * hw, y0, P0[1] + nz * hw]];
            upQuad(MK, v);
          }
        }
        s0 += L;
      }
    }
  }
  crosswalks(MK, x0, z0, inChunk) {
    const w = this.w, done = [];
    for (const n of w.nodesNear(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK * 0.75)) {
      if (!inChunk(n.x, n.z) || n.deg < 3 || n.maxw < 8 || n.maxw > 15) continue;
      if (done.some((q) => Math.hypot(q[0] - n.x, q[1] - n.z) < 25)) continue;
      done.push([n.x, n.z]);
      for (const e of n.e) {
        const r = e.road; if (r.w < 6.5 || r.w > 15 || r.t === 'trunk' || r.t === 'motorway' || r.br || r.tu) continue;
        const dx = e.to.x - n.x, dz = e.to.z - n.z, L = Math.hypot(dx, dz); if (L < 10) continue;
        const ux = dx / L, uz = dz / L, px = -uz, pz = ux, d0 = n.maxw / 2 + 2.2;
        for (let k = -r.w / 2 + 0.5; k < r.w / 2 - 0.4; k += 1.0) {
          for (const [a, b] of [[0, 1.5], [1.5, 3]]) {
            const cx0 = n.x + ux * (d0 + a) + px * k, cz0 = n.z + uz * (d0 + a) + pz * k, cx1 = n.x + ux * (d0 + b) + px * k, cz1 = n.z + uz * (d0 + b) + pz * k;
            const y0 = w.ground(cx0, cz0) + 0.035, y1 = w.ground(cx1, cz1) + 0.035;
            upQuad(MK, [[cx0 - px * 0.25, y0, cz0 - pz * 0.25], [cx1 - px * 0.25, y1, cz1 - pz * 0.25], [cx1 + px * 0.25, y1, cz1 + pz * 0.25], [cx0 + px * 0.25, y0, cz0 + pz * 0.25]]);
          }
        }
      }
    }
  }
  dispose(g) { this.scene.remove(g); g.traverse((o) => o.geometry && o.geometry.dispose()); }
}

// yukarı bakan dörtgen (sarma yönünü kendisi ayarlar)
function upQuad(A, v) {
  const cr = (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]);
  const ord = cr >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  for (const k of ord) A.v(v[k][0], v[k][1], v[k][2], 0, 1, 0);
}
function curb(K, ax, az, bx, bz, h0, h1, nx, nz) {
  const c = lin('#b9b6ae'), top = 0.16, W = 0.25;
  const q = (x, y, z) => [x, y, z];
  const quad = (v, n) => { for (const k of [0, 1, 2, 0, 2, 3]) K.v(...v[k], ...n, c); };
  const ix = -nx * W / 2, iz = -nz * W / 2, ox = nx * W / 2, oz = nz * W / 2;
  // üst
  const top4 = [q(ax + ix, h0 + top, az + iz), q(ax + ox, h0 + top, az + oz), q(bx + ox, h1 + top, bz + oz), q(bx + ix, h1 + top, bz + iz)];
  orient(top4, [0, 1, 0], quad);
  const inner = [q(ax + ix, h0 - 0.3, az + iz), q(ax + ix, h0 + top, az + iz), q(bx + ix, h1 + top, bz + iz), q(bx + ix, h1 - 0.3, bz + iz)];
  orient(inner, [-nx, 0, -nz], quad);
}
function orient(v, n, quad) {
  const e1 = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], e2 = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  quad(cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? v : [v[0], v[3], v[2], v[1]], n);
}
function lamp(M, L, PL, w, x, z, dx, dz) {
  const y = w.H(x, z), mc = lin('#5c6166');
  const m = new THREE.Matrix4().makeTranslation(x, y, z);
  M.addGeo(POLE, m, mc);
  // kol
  const ax = x + dx * 1.2, az = z + dz * 1.2;
  boxV(M, (x + ax) / 2, y + 7.9, (z + az) / 2, dx, dz, 2.4, 0.08, 0.08, mc);
  boxV(M, ax + dx * 0.4, y + 7.85, az + dz * 0.4, dx, dz, 0.9, 0.16, 0.36, mc);
  boxV(L, ax + dx * 0.4, y + 7.75, az + dz * 0.4, dx, dz, 0.75, 0.05, 0.28, null);
  // ışık havuzu (yerde)
  const px = ax + dx * 0.4, pz = az + dz * 0.4, R = 9, gy = w.H(px, pz) + 0.06;
  const v = [[px - R, gy, pz - R, 0, 0], [px + R, gy, pz - R, 1, 0], [px + R, gy, pz + R, 1, 1], [px - R, gy, pz + R, 0, 1]];
  for (const k of [0, 2, 1, 0, 3, 2]) { const yy = w.H(v[k][0], v[k][2]) + 0.08; PL.v(v[k][0], Math.max(yy, gy), v[k][2], 0, 1, 0, null, v[k][3], v[k][4]); }
}
function boxV(A, cx, cy, cz, ux, uz, sx, sy, sz, col) {
  const wx = -uz, wz = ux, hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const P = (a, b, c) => [cx + ux * a * hx + wx * c * hz, cy + b * hy, cz + uz * a * hx + wz * c * hz];
  const faces = [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], [ux, 0, uz]], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1], [-ux, 0, -uz]],
    [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1], [0, 1, 0]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [0, -1, 0]],
    [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [wx, 0, wz]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], [-wx, 0, -wz]]];
  for (const f of faces) orient(f.slice(0, 4).map((q) => P(...q)), f[4], (v, n) => { for (const k of [0, 1, 2, 0, 2, 3]) A.v(...v[k], ...n, col); });
}
