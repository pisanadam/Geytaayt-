// Mahalleler: resmî sınırlar (OSM), hangi mahalledeyiz sorgusu ve ana yollardaki mahalle tabelaları.
import * as THREE from 'three';
import { pip } from './world.js';

export const hoodLabel = (h) => (/mah(allesi|\.)?$/i.test(h.n) ? h.n : h.n + ' Mahallesi');
const upTR = (s) => s.toLocaleUpperCase('tr');

export class Hoods {
  constructor(world, scene) {
    this.w = world; this.scene = scene; this.list = world.meta.hoods || []; this.last = null;
    for (const h of this.list) {
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
      for (let i = 0; i < h.p.length; i += 2) { a = Math.min(a, h.p[i]); c = Math.max(c, h.p[i]); b = Math.min(b, h.p[i + 1]); d = Math.max(d, h.p[i + 1]); }
      h.bb = [a, b, c, d];
    }
    this.signs = null; this.live = new Map(); this.T = 0;
  }
  at(x, z) {
    const hit = (h) => x >= h.bb[0] && x <= h.bb[2] && z >= h.bb[1] && z <= h.bb[3] && pip(x, z, h.p);
    if (this.last && hit(this.last)) return this.last;
    for (const h of this.list) if (hit(h)) return (this.last = h);
    return null;
  }
  find(name) { return this.list.find((h) => h.n === name) || null; }

  // ana yolların mahalle sınırını kestiği yerler
  plan() {
    const out = [], w = this.w;
    for (const r of w.roads) {
      if (!r.flat || r.w < 8 || r.t === 'service' || r.t === 'pedestrian') continue;
      let prev = this.at(r.p[0], r.p[1]);
      for (let i = 0; i < r.p.length - 2; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], cur = this.at(bx, bz);
        if (cur !== prev) {
          let lo = 0, hi = 1; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (this.at(ax + (bx - ax) * m, az + (bz - az) * m) === prev) lo = m; else hi = m; }
          const x = ax + (bx - ax) * hi, z = az + (bz - az) * hi, L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L;
          if (cur) out.push({ x, z, ux, uz, r, h: cur });
          if (prev && !r.o) out.push({ x, z, ux: -ux, uz: -uz, r, h: prev });
        }
        prev = cur;
      }
    }
    // aynı mahallenin tabelaları birbirine yakın olmasın (bölünmüş yol, sınır boyunca giden yol)
    const keep = [];
    for (const s of out) if (!keep.some((k) => k.h === s.h && Math.hypot(k.x - s.x, k.z - s.z) < 130)) keep.push(s);
    this.signs = keep;
  }
  update(dt, px, pz) {
    this.T -= dt; if (this.T > 0) return; this.T = 0.8;
    if (!this.signs) this.plan();
    const w = this.w;
    this.signs.forEach((s, k) => {
      const d = Math.hypot(s.x - px, s.z - pz), m = this.live.get(k);
      if (m && d > 330) { m.userData.free(); this.live.delete(k); }
      else if (!m && d < 260 && !s.bad) {
        // yolun sağında, gelen sürücüye dönük
        const rx = -s.uz, rz = s.ux; let ok = null;
        for (const along of [6, 14, 24, -6]) {
          const o = s.r.w / 2 + 1.1, x = s.x + s.ux * along + rx * o, z = s.z + s.uz * along + rz * o;
          if (w.insideBuilding(x, z) || w.nearestRoad(x, z, 0.4, (q) => q !== s.r && q.drive && !q.tu)) continue;
          ok = [x, z]; break;
        }
        if (!ok) { s.bad = true; return; }
        this.live.set(k, this.make(s, ok));
      }
    });
  }
  make(s, [x, z]) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d');
    g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#12479c'; g.fillRect(8, 8, 496, 144);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let f = 64; const t = upTR(s.h.n) + ' MAH.'; do { g.font = `800 ${f}px system-ui, sans-serif`; f -= 3; } while (g.measureText(t).width > 470 && f > 20);
    g.fillText(t, 256, 66); g.font = '600 30px system-ui, sans-serif'; g.fillText(s.h.in ? 'KEÇİÖREN' : 'ANKARA', 256, 122);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const face = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: 0.12, roughness: 0.6 });
    const grp = new THREE.Group(), y = this.w.ground(x, z);
    const geoP = new THREE.PlaneGeometry(2.5, 0.78), geoB = new THREE.BoxGeometry(2.56, 0.84, 0.04), geoS = new THREE.CylinderGeometry(0.045, 0.045, 3, 6);
    const p = new THREE.Mesh(geoP, face); p.position.set(0, 2.65, 0.03);
    const b = new THREE.Mesh(geoB, postMat); b.position.set(0, 2.65, 0); b.castShadow = true;
    grp.add(p, b); for (const k of [-0.9, 0.9]) { const q = new THREE.Mesh(geoS, postMat); q.position.set(k, 1.5, -0.05); q.castShadow = true; grp.add(q); }
    grp.position.set(x, y, z); grp.rotation.y = Math.atan2(-s.ux, -s.uz);
    grp.userData.free = () => { grp.removeFromParent(); geoP.dispose(); geoB.dispose(); geoS.dispose(); tex.dispose(); face.dispose(); };
    this.scene.add(grp); return grp;
  }
}
const postMat = new THREE.MeshStandardMaterial({ color: '#8b9196', roughness: 0.5, metalness: 0.4 });
