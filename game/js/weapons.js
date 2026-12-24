// Silahlar: kuşanma, nişan, ateş, mermi hesabı, bombalar, patlama ve silah çarkı.
// Mermiler çocuklara hiçbir zaman değmez; vurulan yetişkin yere yığılır, kan gösterilmez.
import * as THREE from 'three';
import { clamp, closestOnSeg } from './world.js';
import { PAIN } from './lines.js';

const rnd = (a, b) => a + Math.random() * (b - a), hyp = Math.hypot;
// one: arabadan/tek elle kullanılır; hold: duruş; mag: şarjör; rate: atışlar arası sn; kick: geri tepme; kit: dükkândan alınan mermi [adet, fiyat]
export const WEAPONS = {
  yumruk: { t: 'Yumruk', melee: 1 },
  sopa: { t: 'Sopa', melee: 2, price: 250, hold: 'bat' },
  tabanca: { t: 'Tabanca', mag: 12, rate: 0.24, dmg: 28, spread: 0.011, range: 90, kick: 0.5, one: true, hold: 'pistol', snd: 'tabanca', price: 1200, kit: [36, 120] },
  makineli: { t: 'Hafif makineli', mag: 30, rate: 0.085, dmg: 17, spread: 0.03, range: 75, kick: 0.3, auto: true, one: true, hold: 'pistol', snd: 'makineli', price: 2800, kit: [90, 240] },
  pompali: { t: 'Pompalı', mag: 7, rate: 0.85, dmg: 16, pel: 8, spread: 0.055, range: 38, kick: 1.5, hold: 'rifle', snd: 'pompali', price: 3200, kit: [21, 210] },
  tufek: { t: 'Tüfek', mag: 30, rate: 0.115, dmg: 27, spread: 0.014, range: 170, kick: 0.45, auto: true, hold: 'rifle', snd: 'tufek', price: 6500, kit: [90, 420] },
  durbunlu: { t: 'Dürbünlü tüfek', mag: 5, rate: 1.25, dmg: 130, spread: 0.0012, range: 380, kick: 2, scope: true, hold: 'rifle', snd: 'durbun', price: 9000, kit: [15, 450] },
  bomba: { t: 'El bombası', toss: 'bomba', mag: 1, rate: 1, hold: 'ball', price: 350, kit: [3, 900], stack: true },
  molotof: { t: 'Molotof', toss: 'molotof', mag: 1, rate: 1, hold: 'ball', price: 200, kit: [3, 500], stack: true },
  roket: { t: 'Roketatar', mag: 1, rate: 1.6, rocket: true, hold: 'rpg', kick: 2.2, range: 260, snd: 'roket', price: 18000, kit: [3, 2400] },
};
export const ORDER = Object.keys(WEAPONS);
// yan görünüş (100 × 44 kutuda): çark ve göstergede kullanılır
const S = { yumruk: 'M29 12q0-5 5-5t5 5v9H29zM41 9q0-5 5-5t5 5v12H41zM53 9q0-5 5-5t5 5v12H53zM65 12q0-5 5-5t5 5v9H65zM27 24h28q6 0 6 5t-6 5H44v2h13q6-2 6-7 0-3-2-5h14v6q0 11-12 11H41q-14 0-14-12z', sopa: 'M8 34l4 5 26-13 48-14q7-3 5-8t-9-3L34 20z', tabanca: 'M22 11h56v11H46l-3 3h-5l-5 15H20l5-17h-5z', makineli: 'M12 11h68v4h8v3h-8v5H56v17h-9V23h-7l-4 13h-9l3-13H12z', pompali: 'M2 23l18-6h30v-4h46v4H78v5H52v-2H32l-6 6L5 34z', tufek: 'M2 17h18l3-3h34v-3h6v3h30v4H72v4H58l5 16-8 2-6-17h-7l-4 11h-8l3-11H22L4 30z', durbunlu: 'M2 21h20l4-3h12v-3h-4V8h26v7h-4v3h38v4H52l-3 4h-8l-4 10h-7l3-10H24L4 32z', bomba: 'M44 6h12v4h8l3 10h-4l-3-6h-3q11 5 11 15 0 13-18 13T32 29q0-11 12-15z', molotof: 'M47 2l6 3-1 8 4 8v19q0 2-2 2H42q-2 0-2-2V21l4-8zM43 26v10h10V26z', roket: 'M2 16h14l4-3h46l4-4h12l14 9-14 9H70l-4-4H52l3 15h-7l-4-15h-9l3 13h-7l-4-13H16L2 24z' };
export const weaponIcon = (id) => `<svg viewBox="0 0 100 44" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${S[id] || S.yumruk}"/></svg>`;

// ---------------------------------------------------------------- modeller: [en, boy, uzunluk, x, y, z, renk, x dönüşü]; kabza başlangıçta, namlu −z yönünde
const K = '#1c1d20', M = '#34373c', W = '#6b4526', L = '#8d9298', G = '#4c5238', PARTS = {
  tabanca: [[0.028, 0.034, 0.19, 0, 0.055, -0.06, M], [0.026, 0.02, 0.15, 0, 0.032, -0.05, K], [0.027, 0.105, 0.045, 0, -0.012, 0.012, K, 0.22], [0.012, 0.03, 0.045, 0, 0.012, -0.045, K]],
  makineli: [[0.045, 0.06, 0.26, 0, 0.055, -0.07, K], [0.02, 0.02, 0.1, 0, 0.06, -0.25, M], [0.03, 0.11, 0.042, 0, -0.015, 0.02, K, 0.2], [0.026, 0.17, 0.036, 0, -0.04, -0.11, M, -0.08], [0.02, 0.018, 0.16, 0, 0.06, 0.13, L], [0.02, 0.09, 0.018, 0, 0.03, 0.21, L]],
  pompali: [[0.045, 0.065, 0.22, 0, 0.045, -0.1, M], [0.026, 0.026, 0.58, 0, 0.062, -0.48, K], [0.024, 0.024, 0.46, 0, 0.032, -0.42, K], [0.046, 0.044, 0.18, 0, 0.032, -0.42, W], [0.04, 0.085, 0.21, 0, 0.005, 0.13, W, 0.14], [0.034, 0.09, 0.05, 0, -0.005, 0.02, W, 0.5]],
  tufek: [[0.045, 0.075, 0.3, 0, 0.05, -0.12, G], [0.05, 0.055, 0.22, 0, 0.055, -0.38, K], [0.02, 0.02, 0.24, 0, 0.065, -0.6, K], [0.03, 0.11, 0.045, 0, -0.02, 0.02, K, 0.25], [0.032, 0.17, 0.06, 0, -0.06, -0.15, K, -0.2], [0.036, 0.1, 0.18, 0, 0.025, 0.15, K, 0.05], [0.014, 0.05, 0.02, 0, 0.115, -0.44, K], [0.03, 0.03, 0.13, 0, 0.115, -0.1, M]],
  durbunlu: [[0.045, 0.06, 0.34, 0, 0.045, -0.13, W], [0.022, 0.022, 0.62, 0, 0.07, -0.58, K], [0.04, 0.09, 0.21, 0, 0.015, 0.145, W, 0.1], [0.034, 0.09, 0.05, 0, -0.01, 0.02, W, 0.4], [0.042, 0.042, 0.26, 0, 0.13, -0.1, K], [0.056, 0.056, 0.05, 0, 0.13, -0.24, K], [0.028, 0.06, 0.07, 0, -0.005, -0.14, K]],
  roket: [[0.085, 0.085, 0.95, 0, 0.09, -0.05, G], [0.12, 0.12, 0.1, 0, 0.09, 0.44, K], [0.13, 0.13, 0.2, 0, 0.09, -0.6, '#5b3f2a'], [0.07, 0.07, 0.12, 0, 0.09, -0.75, '#5b3f2a'], [0.034, 0.12, 0.045, 0, -0.01, 0.01, K, 0.15], [0.03, 0.1, 0.04, 0, 0, -0.22, K], [0.02, 0.09, 0.03, 0.06, 0.16, -0.1, K]],
  bomba: [[0.07, 0.09, 0.07, 0, 0.02, 0, G], [0.03, 0.035, 0.03, 0, 0.08, 0, L]],
  molotof: [[0.07, 0.15, 0.07, 0, 0.0, 0, '#2f5a34'], [0.03, 0.08, 0.03, 0, 0.11, 0, '#2f5a34'], [0.035, 0.04, 0.035, 0, 0.16, 0, '#d8cfb8']],
};
const geos = {}, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.35 });
export function gunGeo(id) {
  if (geos[id]) return geos[id]; const P = [], N = [], C = [], col = new THREE.Color(), add = (g, c) => { const q = g.toNonIndexed(); P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); col.set(c); for (let i = 0; i < q.attributes.position.count; i++) C.push(col.r, col.g, col.b); };
  if (id === 'sopa') { add(new THREE.CylinderGeometry(0.036, 0.017, 0.8, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.33), '#a5753f'); add(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 8).rotateX(Math.PI / 2).translate(0, 0, 0.08), '#5a3a1e'); }
  else for (const [w, h, l, x, y, z, c, rx = 0] of PARTS[id]) add(new THREE.BoxGeometry(w, h, l).rotateX(rx).translate(x, y, z), c);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return (geos[id] = g);
}
const TIP = { tabanca: 0.16, makineli: 0.31, pompali: 0.78, tufek: 0.73, durbunlu: 0.9, roket: 0.82 };
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), M0 = new THREE.Matrix4(), Q0 = new THREE.Quaternion(), E0 = new THREE.Euler();

export class Arsenal {
  // G: ortak oyun nesnesi (main.js)
  constructor(G) {
    this.G = G; this.own = { yumruk: { mag: 0, amm: 0 } }; this.id = 'yumruk'; this.cool = 0; this.rel = 0; this.aim = false; this.aimT = 0; this.k = 0; this.trig = false; this.rec = 0; this.heat = 0; this.hot = 0; this.shots = []; this.fires = []; this.sw = 0;
    this.mesh = new THREE.Mesh(gunGeo('tabanca'), mat); this.mesh.castShadow = true; this.mesh.visible = false; G.scene.add(this.mesh);
    this.npcGuns = new THREE.InstancedMesh(gunGeo('tabanca'), mat, 24); this.npcGuns.count = 0; this.npcGuns.frustumCulled = false; G.scene.add(this.npcGuns); this.proj = {};
  }
  get W() { return WEAPONS[this.id]; } get gun() { return !this.W.melee; } get armed() { return this.id !== 'yumruk'; }
  get aiming() { const W = this.W; return !W.melee && (this.aim || this.aimT > 0) && this.G.free(); }
  give(id, ammo = 0, eq) { const W = WEAPONS[id], o = this.own[id]; if (!o) this.own[id] = { mag: W.stack ? 0 : W.mag || 0, amm: ammo }; else o.amm += ammo; if (W.stack && !this.own[id].mag && this.own[id].amm) { this.own[id].mag = 1; this.own[id].amm--; } if (eq) this.equip(id); this.G.hud(); }
  equip(id) { if (!this.own[id] || id === this.id) return; this.id = id; this.rel = 0; this.cool = 0.25; this.sw = 0.25; this.aimT = 0; this.trig = false; this.G.snd.ui('kusan', 0.5); this.G.hud(); }
  step(d) { const L = ORDER.filter((i) => this.own[i]), i = L.indexOf(this.id); this.equip(L[(i + d + L.length) % L.length]); }
  save() { return { own: this.own, id: this.id }; }
  load(s) { if (!s?.own) return; for (const k of ORDER) { const o = s.own[k]; if (o) this.own[k] = { mag: clamp(o.mag | 0, 0, WEAPONS[k].mag || 0), amm: clamp(o.amm | 0, 0, 9999) }; } if (this.own[s.id]) this.id = s.id; }
  drop() { this.own = { yumruk: { mag: 0, amm: 0 } }; this.id = 'yumruk'; this.G.hud(); }

  // ---------------------------------------------------------------- ışın: ilk çarpılan kişi, araç, duvar ya da yer
  // o: { from: bu mesafeden önce sayma, skip: araç, noPed, foe: kişi (kendisi), heli }
  ray(x, y, z, dx, dy, dz, max, o = {}) {
    const G = this.G, w = G.w, r = { t: max, kind: '' }, from = o.from || 0;
    if (!o.noPed) for (const p of G.peds.list) {
      if (p.knock > 0 || p.look.kid || p === o.me) continue; const ex = p.x - x, ez = p.z - z, a = dx * dx + dz * dz; if (a < 1e-6) continue; const t = (ex * dx + ez * dz) / a; if (t < from || t > r.t) continue; const mx = ex - dx * t, mz = ez - dz * t, d2 = mx * mx + mz * mz; if (d2 > 0.13) continue;
      const hy = y + dy * t - p.y, H = p.look.tall || 1.72; if (hy < 0 || hy > H + 0.06) continue; r.t = Math.max(0, t - 0.2); r.kind = 'ped'; r.o = p; r.head = hy > H * 0.86;
    }
    for (const v of G.traffic.list) {
      if (v === o.skip || v.gone) continue; const ex = v.x - x, ez = v.z - z, R = v.T.L * 0.5 + 0.6, tc = ex * dx + ez * dz; if (tc < -R || tc - R > r.t || ex * ex + ez * ez - tc * tc > R * R + 1) continue;
      const [fx, fz] = v.fwd(), lx = -(ex * -fz + ez * fx), lz = -(ex * fx + ez * fz), ux = dx * -fz + dz * fx, uz = dx * fx + dz * fz, hw = v.T.W / 2, hl = v.T.L / 2, top = v.y + (v.H || v.T.H || 1.45), low = v.y + 0.18; let t0 = 0, t1 = r.t, ok = true, ax = 0;
      for (const [p, d, a, b, k] of [[lx, ux, -hw, hw, 1], [lz, uz, -hl, hl, 2], [y, dy, low, top, 3]]) { if (Math.abs(d) < 1e-7) { if (p < a || p > b) ok = false; continue; } let q0 = (a - p) / d, q1 = (b - p) / d; if (q0 > q1) [q0, q1] = [q1, q0]; if (q0 > t0) { t0 = q0; ax = k; } t1 = Math.min(t1, q1); if (t0 > t1) { ok = false; break; } }
      if (!ok || t0 < from || t0 >= r.t) continue; r.t = t0; r.kind = 'veh'; r.o = v; const lz1 = lz + uz * t0, sd = lx + ux * t0; r.wheel = y + dy * t0 < v.y + v.T.wr * 2 && Math.abs(Math.abs(lz1) - v.T.wb / 2) < 0.45; r.lz = lz1; r.n = ax === 1 ? [-fz * Math.sign(sd), 0, fx * Math.sign(sd)] : ax === 2 ? [fx * Math.sign(lz1), 0, fz * Math.sign(lz1)] : [0, 1, 0];
    }
    const H = G.police.heli; if (H?.on && !o.me) { const ex = H.x - x, ey = H.y - y, ez = H.z - z, t = ex * dx + ey * dy + ez * dz; if (t > from && t < r.t && ex * ex + ey * ey + ez * ez - t * t < 4.5) { r.t = t; r.kind = 'heli'; r.o = H; } }
    // duvar ve zemin: adım adım, sonra ikiye bölerek
    const st = 0.6; let a = from; for (let t = from + 0.3; t < r.t; t += st) {
      const px = x + dx * t, pz = z + dz * t, py = y + dy * t, b = w.insideBuilding(px, pz), wall = b && py < b.top; if (!wall && py > w.ground(px, pz, py + 0.5)) { a = t; continue; }
      let lo = a, hi = t; for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2, qx = x + dx * m, qz = z + dz * m, qy = y + dy * m, bb = wall ? w.insideBuilding(qx, qz) : null; if (wall ? bb && qy < bb.top : qy <= w.ground(qx, qz, qy + 0.5)) hi = m; else lo = m; }
      r.t = lo; r.kind = wall ? 'wall' : 'ground'; r.o = b; r.n = [0, 1, 0]; if (wall && y + dy * lo < b.top - 0.05) { const p = b.p, n = p.length / 2, hx = x + dx * hi, hz = z + dz * hi; let bd = 1e9; for (let i = 0; i < n; i++) { const j = (i + 1) % n, [qx, qz] = closestOnSeg(hx, hz, p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]), d = hyp(hx - qx, hz - qz); if (d < bd) { bd = d; const ex = p[j * 2] - p[i * 2], ez = p[j * 2 + 1] - p[i * 2 + 1], l = hyp(ex, ez) || 1; r.n = [-ez / l, 0, ex / l]; } } if (r.n[0] * dx + r.n[2] * dz > 0) r.n = [-r.n[0], 0, -r.n[2]]; } break;
    }
    r.x = x + dx * r.t; r.y = y + dy * r.t; r.z = z + dz * r.t; return r;
  }
  // iki nokta arasında engel (duvar, araç) var mı
  clear(ax, ay, az, bx, by, bz, o = {}) { const dx = bx - ax, dy = by - ay, dz = bz - az, l = hyp(dx, dy, dz) || 1; return !this.ray(ax, ay, az, dx / l, dy / l, dz / l, l - 0.3, { noPed: true, ...o }).kind; }

  // ---------------------------------------------------------------- ateş
  muzzle(out) { const G = this.G, P = G.player, V = P.vehicle; if (V) { const [fx, fz] = V.fwd(), y = G.camYaw(), s = Math.sin(y - V.heading) > 0 ? -1 : 1; return out.set(V.x - fz * s * (V.T.W / 2 + 0.25), V.y + (V.T.H || 1.45) * 0.8, V.z + fx * s * (V.T.W / 2 + 0.25)); } return this.mesh.visible ? out.set(0, 0.06, -(TIP[this.id] || 0.2)).applyMatrix4(this.mesh.matrixWorld) : out.set(P.x, P.y + 1.4, P.z); }
  // dokunmatikte ve direksiyondayken en yakın hedefe hafif kilitlenir
  assist(dx, dy, dz) {
    const G = this.G, c = G.camera.position, W = this.W; let b = null, bs = G.touch ? 0.3 : G.player.vehicle ? 0.12 : 0.035;
    const test = (x, y, z, k) => { const ex = x - c.x, ey = y - c.y, ez = z - c.z, l = hyp(ex, ey, ez); if (l > W.range || l < 1) return; const a = Math.acos(clamp((ex * dx + ey * dy + ez * dz) / l, -1, 1)) * k + l * 0.0004; if (a < bs && this.clear(c.x + dx * 3, c.y + dy * 3, c.z + dz * 3, x, y, z, { skip: G.player.vehicle, soft: true })) { bs = a; b = [ex / l, ey / l, ez / l]; } };
    for (const p of G.peds.list) if (p.knock <= 0 && !p.look.kid) { const hos = p.mode === 'duty' || p.mode === 'ctl' && p.foe || p.mode === 'fight'; if (!G.touch && !hos) continue; test(p.x, p.y + p.look.tall * 0.72, p.z, hos ? 0.6 : 1.5); }
    const H = G.police.heli; if (H?.on && G.police.stars > 3) test(H.x, H.y, H.z, 0.8); return b || [dx, dy, dz];
  }
  // basılı tutma: otomatik silahlar sürekli atar
  press(on) { this.trig = on; if (on) this.fire(); }
  can() { const G = this.G, P = G.player; return G.free() && (!P.vehicle || (this.W.one && !P.vehicle.noGun)); }
  reload() { const W = this.W, o = this.own[this.id]; if (!W.mag || this.rel > 0 || o.mag >= W.mag || !o.amm) return false; this.rel = this.rel0 = W.stack ? 0.5 : W.rocket ? 2.2 : 1.5; if (!W.stack) this.G.snd.ui('sarjor', 0.7); this.G.hud(); return true; }
  fire() {
    const G = this.G, W = this.W, P = G.player; if (W.melee) return G.punch(); if (!this.can()) { if (P.vehicle && !W.one && this.trig && G.free()) { this.trig = false; G.toast('Bu silah arabadan\nkullanılmaz', 1.2); } return; } this.aimT = Math.max(this.aimT, 1.6); if (this.cool > 0 || this.rel > 0) return;
    const o = this.own[this.id]; if (!o.mag) { if (!this.reload()) { this.cool = 0.3; this.trig = false; G.snd.ui('bos', 0.7); if (!o.amm) G.toast('Mermi bitti', 0.9); } return; } if (!P.vehicle && this.k < 0.55 && !W.toss) return; // önce silahı doğrult
    this.cool = W.rate; o.mag--; this.hot = 14; this.heat = Math.min(1, this.heat + 0.12); this.rec = Math.min(2.4, this.rec + W.kick || 0); if (!W.auto) this.trig = false;
    G.camera.getWorldDirection(v0); let d = [v0.x, v0.y, v0.z]; const c = G.camera.position, near = hyp(P.x - c.x, P.y + 1.3 - c.y, P.z - c.z); if (!W.scope || !this.aim) d = this.assist(...d);
    if (W.toss) { this.toss(d); G.hud(); return; } this.muzzle(v1); const mx = v1.x, my = v1.y, mz = v1.z;
    if (W.rocket) { const h = this.ray(c.x, c.y, c.z, ...d, W.range, { from: near, skip: P.vehicle }); this.launch(mx, my, mz, h.x - mx, h.y - my, h.z - mz, true); G.snd.at('roket', mx, mz, { vol: 1.2, ref: 14 }); G.fx.smoke(mx, my, mz, 1.6, 0.6, 0.6); this.crimeShot(); G.shake(0.3); G.hud(); return; }
    const sp = W.spread * (this.aim ? 1 : 1.7) * (P.vehicle ? 1.7 : 1) * (1 + this.heat * 1.2) * (P.crouch ? 0.7 : 1) * (1 - 0.35 * (P.skill?.nisan || 0)) * (P.ablOn && G.who === 'sule' ? 0.05 : 1), n = W.pel || 1;
    for (let i = 0; i < n; i++) {
      let [dx, dy, dz] = d; const a = Math.random() * 6.283, s = Math.sqrt(Math.random()) * sp; v0.set(-dz, 0, dx).normalize(); dx += v0.x * Math.cos(a) * s; dy += Math.sin(a) * s; dz += v0.z * Math.cos(a) * s; const l = hyp(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const far = this.ray(c.x, c.y, c.z, dx, dy, dz, W.range + near, { from: near, skip: P.vehicle }); let ex = far.x - mx, ey = far.y - my, ez = far.z - mz; const q = hyp(ex, ey, ez) || 1; ex /= q; ey /= q; ez /= q; const h = this.ray(mx, my, mz, ex, ey, ez, Math.min(W.range, q + 0.8), { skip: P.vehicle });
      if (i < 4) G.fx.tracer(mx, my, mz, h.x, h.y, h.z); this.impact(h, W.dmg, ex, ey, ez, true, i > 0);
    }
    G.fx.flash(mx, my, mz, W.pel ? 1.6 : 1); G.snd.at(W.snd, mx, mz, { vol: P.vehicle ? 0.8 : 1, ref: 16 }); G.shake(0.05 + W.kick * 0.05); this.crimeShot(); G.stat('mermi'); G.hud(); if (!o.mag && o.amm) this.reload();
  }
  crimeShot() { const G = this.G, P = G.player; G.police.crime('silah', P.x, P.z); if (!(this.panT > G.now())) { this.panT = G.now() + 0.8; G.peds.scare(P.x, P.z, 30); } }
  // merminin değdiği yer
  impact(h, dmg, dx, dy, dz, mine, quiet) {
    const G = this.G, fx = G.fx; if (!h.kind) return; if (h.kind === 'ped') return this.hitPed(h.o, h.head ? dmg * 2.4 : dmg, dx, dz, mine, h.head);
    if (h.kind === 'heli') { fx.sparks(h.x, h.y, h.z, 5, 4); return G.hitHeli?.(dmg); } const [nx, ny, nz] = h.n || [0, 1, 0];
    if (h.kind === 'veh') { fx.sparks(h.x, h.y, h.z, 4, 4, nx, ny, nz); if (!quiet) G.snd.at('sek', h.x, h.z, { vol: 0.7, ref: 9 }); G.damage.bullet(h.o, dmg, h, mine); return; }
    if (h.t > 90 && quiet) return; fx.dust(h.x + nx * 0.05, h.y + 0.05, h.z + nz * 0.05, 2, 0.35, h.kind === 'wall' ? [0.62, 0.59, 0.54] : [0.45, 0.4, 0.33]); if (h.kind === 'wall') fx.hole(h.x, h.y, h.z, nx, ny, nz); if (!quiet && Math.random() < 0.5) G.snd.at('sek', h.x, h.z, { vol: 0.4, ref: 8 });
  }
  // vurulan kişi: canı bitince yere yığılır
  hitPed(p, dmg, dx, dz, mine, head) {
    const G = this.G; if (p.look.kid || p.knock > 0 || p.gone) return; p.vit ??= p.foe ? p.foe.hp : p.cop ? 95 : 55; p.vit -= dmg; G.fx.dust(p.x, p.y + 1.2, p.z, 2, 0.22, [0.5, 0.47, 0.45]); G.snd.at('yumruk', p.x, p.z, { vol: 0.5, rate: 0.8 }); if (mine) { G.hitmark(p.vit <= 0, head); if (!p.foe) G.police.crime(p.cop ? 'polisvurul' : 'vurul', p.x, p.z); else if (!p.nocrime) G.police.crime('silah', p.x, p.z); }
    if (p.vit <= 0) return this.downPed(p, dx * 2.4, dz * 2.4, 1.2, mine, head);
    p.stag = 0.4; p.an.play('stagger', 0.06); if (!p.cop && !p.foe) { if (Math.random() < 0.5) G.snd.voice(PAIN[1], p, 1); G.peds.run(p, G.player.x, G.player.z, rnd(4, 7), true); }
  }
  downPed(p, vx, vz, vy, mine, head) {
    const G = this.G; if (p.look.kid) return; p.vit = undefined; p.brave = false; p.out = true; G.peds.knock(p, p.foe ? 40 : 26, vx, vz, vy, 'shot'); if (p.mode === 'fight' || p.mode === 'home') p.mode = 'idle'; G.snd.voice(PAIN[Math.random() * 2 | 0], p, 1); G.onDown?.(p, mine, head);
  }
  // ---------------------------------------------------------------- bombalar ve roket
  pmesh(k) { const m = new THREE.Mesh(k === 'roket' ? (geos.r_ ??= new THREE.ConeGeometry(0.07, 0.5, 8).rotateX(-Math.PI / 2)) : gunGeo(k), k === 'roket' ? (this.rm ??= new THREE.MeshStandardMaterial({ color: '#4a4e36', roughness: 0.6 })) : mat); this.G.scene.add(m); return m; }
  toss([dx, dy, dz]) { const G = this.G, P = G.player, k = this.W.toss, sp = 15; this.anim = 0.45; G.snd.at('savur', P.x, P.z, { vol: 0.8 }); const o = { k, x: P.x + dx * 0.5, y: P.y + 1.65, z: P.z + dz * 0.5, vx: dx * sp, vy: dy * sp + 4.2, vz: dz * sp, t: k === 'bomba' ? 2.6 : 9, m: this.pmesh(k), mine: true }; this.shots.push(o); const q = this.own[this.id]; if (q.amm > 0) { q.amm--; q.mag = 1; } else { delete this.own[this.id]; this.id = 'yumruk'; } G.police.crime('silah', P.x, P.z); }
  launch(x, y, z, dx, dy, dz, mine) { const l = hyp(dx, dy, dz) || 1, sp = 62; this.shots.push({ k: 'roket', x, y, z, vx: dx / l * sp, vy: dy / l * sp, vz: dz / l * sp, t: 4.5, m: this.pmesh('roket'), mine }); }
  updShots(dt) {
    const G = this.G, w = G.w; for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.t -= dt; let boom = s.t <= 0; const l = hyp(s.vx, s.vy, s.vz) || 1e-3;
      if (s.k === 'roket') { const h = this.ray(s.x, s.y, s.z, s.vx / l, s.vy / l, s.vz / l, l * dt + 0.2, { skip: s.mine ? G.player.vehicle : null }); if (h.kind) { boom = true; s.x = h.x; s.y = h.y; s.z = h.z; } else { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; } G.fx.emit({ x: s.x, y: s.y, z: s.z, life: 0.9, s0: 0.25, s1: 1.1, c: [0.6, 0.6, 0.6], a: 0.4 }); G.fx.flash(s.x, s.y, s.z, 1.1); s.m.lookAt(s.x - s.vx, s.y - s.vy, s.z - s.vz); }
      else {
        s.vy -= 12 * dt; let nx = s.x + s.vx * dt, nz = s.z + s.vz * dt; s.y += s.vy * dt; const b = w.insideBuilding(nx, nz); if (b && s.y < b.top) { if (s.k === 'molotof') boom = true; else if (w.insideBuilding(s.x, s.z)) { s.vy = Math.abs(s.vy) * 0.3; s.y = b.top + 0.05; } else { s.vx *= -0.35; s.vz *= -0.35; nx = s.x; nz = s.z; G.snd.at('bump', nx, nz, { vol: 0.4, rate: 1.7 }); } } s.x = nx; s.z = nz;
        const g = w.ground(s.x, s.z, s.y + 0.6) + 0.06; if (s.y < g) { s.y = g; if (s.k === 'molotof') boom = true; else { if (s.vy < -2) G.snd.at('bump', s.x, s.z, { vol: 0.4, rate: 1.7 }); s.vy = Math.abs(s.vy) * 0.32; s.vx *= 0.55; s.vz *= 0.55; } } s.m.rotation.x += dt * 9; s.m.rotation.z += dt * 5; if (s.k === 'molotof') G.fx.fire(s.x, s.y + 0.15, s.z, 0.25);
        if (s.k === 'molotof' && !boom) for (const v of G.traffic.list) if (v !== G.player.vehicle && hyp(v.x - s.x, v.z - s.z) < v.T.L * 0.42 && s.y < v.y + 1.6) boom = true;
      }
      if (boom) { s.m.removeFromParent(); this.shots.splice(i, 1); if (s.k === 'molotof') this.burn(s.x, s.y, s.z, s.mine); else this.explode(s.x, s.y, s.z, s.k === 'roket' ? 6.5 : 6, s.mine); } else s.m.position.set(s.x, s.y, s.z);
    }
    // yerdeki alevler
    for (let i = this.fires.length - 1; i >= 0; i--) { const f = this.fires[i]; f.t -= dt; f.e -= dt; if (f.e <= 0) { f.e = 0.05; const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * 2.1; G.fx.fire(f.x + Math.cos(a) * d, f.y + 0.25, f.z + Math.sin(a) * d, 0.95); } f.d -= dt; if (f.d <= 0) { f.d = 0.4; for (const p of G.peds.list) if (hyp(p.x - f.x, p.z - f.z) < 2.6 && p.knock <= 0) { if (p.look.kid) G.peds.run(p, f.x, f.z, 4, true); else this.hitPed(p, 16, 0, 0, f.mine); } for (const v of G.traffic.list) if (hyp(v.x - f.x, v.z - f.z) < 3.4) G.damage.hurt(v, 7, f.mine); const P = G.player; if (!P.vehicle && hyp(P.x - f.x, P.z - f.z) < 2.2 && Math.abs(P.y - f.y) < 2) G.wound(7, 'ateş'); } if (f.t <= 0) this.fires.splice(i, 1); }
  }
  burn(x, y, z, mine) { const G = this.G; this.fires.push({ x, y, z, t: 8, e: 0, d: 0, mine }); G.snd.at('cam', x, z, { vol: 1, ref: 10 }); G.fx.explosion(x, y - 0.4, z, 1.6); G.peds.scare(x, z, 18); if (mine) G.police.crime('patlama', x, z); }
  explode(x, y, z, R = 6, mine = false, src = null) {
    const G = this.G, P = G.player, d = hyp(P.x - x, P.y + 1 - y, P.z - z); G.fx.explosion(x, y, z, R); G.snd.at('patlama', x, z, { vol: 1.5, ref: 26 }); G.shake(clamp(1.5 - d / 45, 0, 1.1));
    for (const p of [...G.peds.list]) { const dx = p.x - x, dz = p.z - z, l = hyp(dx, dz); if (l > R || Math.abs(p.y - y) > 5 || p.knock > 0) continue; if (p.look.kid) { G.peds.run(p, x, z, 6, true); continue; } const k = (1 - l / R) * 6 + 2; if (l < R * 0.75) { this.downPed(p, dx / (l || 1) * k, dz / (l || 1) * k, 4, mine); if (mine && !p.foe) G.police.crime(p.cop ? 'polisvurul' : 'vurul', p.x, p.z); } else if (!p.cop) G.peds.run(p, x, z, 6, true); }
    G.peds.scare(x, z, 45); for (const v of [...G.traffic.list]) { const l = hyp(v.x - x, v.z - z); if (v === src || l > R + 1.5 || Math.abs(v.y - y) > 6) continue; const k = 1 - l / (R + 1.5); G.damage.hurt(v, 30 + k * 95, mine); if (v !== P.vehicle || k > 0.5) { v.vx = (v.vx || 0) + (v.x - x) / (l || 1) * k * 7; v.vz = (v.vz || 0) + (v.z - z) / (l || 1) * k * 7; } }
    if (d < R && !(P.vehicle && src === P.vehicle)) { const k = 1 - d / R; G.wound(20 + k * 90, 'patlama'); } const H = G.police.heli; if (H?.on && hyp(H.x - x, H.y - y, H.z - z) < R + 2) G.hitHeli?.(200); if (mine) G.police.crime('patlama', x, z); G.onBoom?.(x, y, z, R, mine);
  }
  // ---------------------------------------------------------------- polis ve çete ateşi: yalnız oyuncuyu hedef alır
  npcFire(p, { acc = 0.5, dmg = 7, sound = 'tabanca', y = 1.42, ahead = 0.62, skip = null } = {}) {
    const G = this.G, P = G.player, V = P.vehicle, fx = -Math.sin(p.h), fz = -Math.cos(p.h), mx = p.x + fx * ahead, my = p.y + y, mz = p.z + fz * ahead, ty = P.y + (V ? 0.95 : P.crouch ? 0.7 : 1.15), d = hyp(P.x - mx, P.z - mz), sp = V ? hyp(V.vx, V.vz) : P.speed, hit = Math.random() < clamp(acc - d / 75 - sp * 0.022 - (P.crouch ? 0.12 : 0), 0.07, 0.85), e = hit ? 0.12 : 0.55 + d * 0.03, k = Math.random() < 0.5 ? -1 : 1;
    let dx = P.x + (hit ? rnd(-e, e) : k * rnd(0.45, 1) * e * 2) - mx, dy = ty + rnd(-0.2, hit ? 0.2 : 0.9) - my, dz = P.z + (hit ? rnd(-e, e) : k * rnd(0.45, 1) * e * 2) - mz; const l = hyp(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; const h = this.ray(mx, my, mz, dx, dy, dz, l + 25, { noPed: true, me: p, skip: skip || V }), far = l - (V ? 1 : 0.35); G.snd.at(sound, mx, mz, { vol: 0.95, ref: 15 }); G.fx.flash(mx, my, mz, 0.9);
    if (hit && (!h.kind || h.t > far)) { G.fx.tracer(mx, my, mz, mx + dx * far, my + dy * far, mz + dz * far); if (V) { G.damage.bullet(V, dmg * 1.5, { x: P.x, y: ty, z: P.z, n: [-dx, 0, -dz], lz: 0 }, false); if (Math.random() < 0.55) G.wound(dmg * 0.6, 'mermi'); } else G.wound(dmg, 'mermi'); }
    else { G.fx.tracer(mx, my, mz, h.x, h.y, h.z); if (h.kind) this.impact(h, dmg, dx, dy, dz, false, Math.random() < 0.6); }
  }
  // ---------------------------------------------------------------- kare
  update(dt) {
    const G = this.G, P = G.player; this.cool -= dt; this.sw -= dt; if (this.anim > 0) this.anim -= dt; if (this.aimT > 0) this.aimT -= dt; if (this.hot > 0) this.hot -= dt; this.heat = Math.max(0, this.heat - dt * 0.8); if (this.rel > 0) { this.rel -= dt; if (this.rel <= 0) { const o = this.own[this.id], n = Math.min(this.W.mag - o.mag, o.amm); o.mag += n; o.amm -= n; G.hud(); } }
    if (this.trig) this.fire(); const kick = Math.min(this.rec, dt * 9); if (kick > 0) { G.kick(kick * 0.011); this.rec -= kick; }
    if (this.aim && this.gun && G.free()) { this.seeT = (this.seeT || 0) - dt; if (this.seeT <= 0) { this.seeT = 0.5; const p = this.under(14); if (p) { if (p.cop) G.police.crime('nisan', p.x, p.z); else if (!p.foe && p.mode !== 'free' && p.mode !== 'fight' && Math.random() < 0.8) { G.police.crime('nisan', p.x, p.z); if (p.brave && Math.random() < 0.25) G.peds.anger(p, 'near', 1); else { p.cower = 2.6; if (p.spot) G.peds.leaveSpot(p); p.an.play('cower', 0.15); } } } } }
    this.updShots(dt); this.drawNpc();
  }
  // nişangâhın altındaki kişi
  under(max = 60) { const G = this.G, c = G.camera.position; G.camera.getWorldDirection(v0); const n = hyp(G.player.x - c.x, G.player.z - c.z), h = this.ray(c.x, c.y, c.z, v0.x, v0.y, v0.z, max + n, { from: n, skip: G.player.vehicle }); return h.kind === 'ped' ? h.o : null; }
  target() { const G = this.G, c = G.camera.position; G.camera.getWorldDirection(v0); const n = hyp(G.player.x - c.x, G.player.z - c.z), h = this.ray(c.x, c.y, c.z, v0.x, v0.y, v0.z, 140 + n, { from: n, skip: G.player.vehicle }); return h.kind === 'ped' || h.kind === 'heli' || (h.kind === 'veh' && h.o.unit) ? (h.o.foe || h.o.mode === 'duty' || h.kind !== 'ped' ? 2 : 1) : 0; }
  drawNpc() { const m = this.npcGuns; let n = 0; for (const p of this.G.peds.list) { if (n >= 24 || !p.gun || p.knock > 0 || p.an.name !== 'aim') continue; const s = p.look.sy, f = 0.575 * s, r = 0.035 * s, c = Math.cos(p.h), q = Math.sin(p.h); E0.set(0, p.h, 0, 'YXZ'); M0.makeRotationFromEuler(E0); M0.setPosition(p.x - q * f + c * r, p.y + 1.415 * s, p.z - c * f - q * r); m.setMatrixAt(n++, M0); } m.count = n; if (n) m.instanceMatrix.needsUpdate = true; }
  // oyuncunun elindeki silahı el kemiğine oturt; dir: namlu yönü (dünya) ya da null (kol nasılsa öyle)
  attach(grp, shown, pitch, yaw) {
    const m = this.mesh, W = this.W; m.visible = shown && this.id !== 'yumruk' && !(W.toss && this.anim > 0); if (!m.visible) return; if (this.was !== this.id) { this.was = this.id; m.geometry = gunGeo(this.id); }
    grp.updateWorldMatrix(true, true); const h = grp.userData.bones.haR; if (pitch === null) { m.position.set(0.0, -0.085, -0.02).applyMatrix4(h.matrixWorld); h.getWorldQuaternion(Q0); m.quaternion.copy(Q0).multiply(Q0.setFromEuler(E0.set(W.hold === 'bat' ? -1.15 : -Math.PI / 2 + 0.25, 0, 0))); }
    else { m.position.set(0.0, -0.085, -0.02).applyMatrix4(h.matrixWorld); m.quaternion.setFromEuler(E0.set(pitch, yaw, 0, 'YXZ')); } m.updateMatrixWorld();
  }
}
