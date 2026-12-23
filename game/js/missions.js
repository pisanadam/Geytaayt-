// Görevler: sokaktaki görev verenler (renkli işaretler), beş iş türü, hedef ışıkları.
import * as THREE from 'three';
import { makePerson, disposePerson, animate } from './people.js';
import { angDiff } from './world.js';
import { KIND, iconSprite } from './icons.js';
import { ASK } from './lines.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const TESLIMAT = [
  ['Simitçi Cemal', (d) => `Simit tablasını <b>${d}</b> önüne yetiştir.`],
  ['Nermin Teyze', (d) => `Unuttuğum poşetleri <b>${d}</b> tarafına götür yavrum.`],
  ['Kargocu Volkan', (d) => `Yanlış adrese giden koliyi <b>${d}</b> önüne bırak.`],
  ['Kuzen Burak', (d) => `Düğün davetiyelerini <b>${d}</b> civarına dağıt.`],
  ['Bakkal Rıza', (d) => `Bu siparişi <b>${d}</b> önünde bekliyorlar, soğutma.`],
  ['Muhtar Şükrü', (d) => `Bu evrakı <b>${d}</b> yanına ulaştır.`],
];
const TAKSI = [
  ['Hasan Amca', (d) => `Beni <b>${d}</b> önüne bırak evladım.`],
  ['Öğrenci Elif', (d) => `Derse geç kaldım, <b>${d}</b> lütfen!`],
  ['Doktor Selin', (d) => `Nöbete yetişmem lazım: <b>${d}</b>.`],
  ['Gelin Ayşe', (d) => `Kuaförden çıktım, <b>${d}</b> bekliyor!`],
];
const YARIS = ['Tolga', 'Modifiyeli Serkan', 'Drift Emre'];
const TOPLA = ['Fırıncı Şaban Usta', 'Simitçi Cemal'];
const METRO = ['Dayıoğlu Kerem', 'Öğrenci Mert', 'Hatice Teyze'];
const ORDER = ['teslimat', 'taksi', 'topla', 'yaris', 'metro', 'teslimat'];

export class Missions {
  // api: { player, dests, esc, toast, sfx(ad, şiddet, hız), win(text, ₺), lose(text), metro }
  constructor(world, scene, api) {
    this.w = world; this.scene = scene; this.api = api;
    this.givers = []; this.cur = null; this.T = 0; this.t = 0; this.quiet = 0; this.routeVer = 0;
    const add = { transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 80, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd84a', opacity: 0.25, ...add }));
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(4, 0.22, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd84a', toneMapped: false }));
    this.beam.visible = this.ring.visible = false; scene.add(this.beam, this.ring);
    // paylaşılan geometriler
    this.gRing = new THREE.RingGeometry(1.15, 1.5, 36).rotateX(-Math.PI / 2);
    this.gCol = new THREE.CylinderGeometry(1.32, 1.32, 2.2, 28, 1, true).translate(0, 1.1, 0);
    this.gSimit = new THREE.TorusGeometry(0.42, 0.15, 10, 24); this.mSimit = new THREE.MeshStandardMaterial({ color: '#b5651d', roughness: 0.7, emissive: '#7a3a08', emissiveIntensity: 0.6 });
    this.mats = {}; for (const k of ORDER) this.mats[k] ??= { ring: new THREE.MeshBasicMaterial({ color: KIND[k].c, toneMapped: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }), col: new THREE.MeshBasicMaterial({ color: KIND[k].c, opacity: 0.16, ...add }) };
    this.items = [];
  }

  // ---------- görev verenler ----------
  // yol kenarında, binaların dışında boş bir nokta
  spot(x, z, dmin, dmax, gap = 60) {
    const w = this.w, ns = w.nodesNear(x, z, dmax); if (!ns.length) return null;
    for (let k = 0; k < 60; k++) {
      const n = pick(ns), e = pick(n.e); if (!e) continue; const r = e.road;
      if (!r.flat || r.t === 'service' || r.t === 'motorway' || r.t === 'trunk' || r.w < 5) continue;
      const dx = e.to.x - n.x, dz = e.to.z - n.z, L = Math.hypot(dx, dz); if (L < 16) continue;
      const ux = dx / L, uz = dz / L, t = 7 + Math.random() * (L - 14), o = r.w / 2 + 1.7, px = n.x + ux * t - uz * o, pz = n.z + uz * t + ux * o;
      const d = Math.hypot(px - x, pz - z); if (d < dmin || d > dmax) continue;
      if (!w.inWorld(px, pz) || this.givers.some((g) => Math.hypot(g.x - px, g.z - pz) < gap)) continue;
      let bad = false; for (let a = 0; a < 6 && !bad; a++) bad = !!w.insideBuilding(px + Math.cos(a * 1.05) * 1.3, pz + Math.sin(a * 1.05) * 1.3);
      if (bad || w.insideBuilding(px, pz) || w.nearestRoad(px, pz, 0.8, (q) => q !== r && q.drive && !q.tu)) continue;
      return { x: px, z: pz, h: Math.atan2(-uz, ux) }; // yola dönük
    }
    return null;
  }
  addGiver(type, s) {
    const names = { teslimat: TESLIMAT.map((a) => a[0]), taksi: TAKSI.map((a) => a[0]), yaris: YARIS, topla: TOPLA, metro: METRO }[type];
    const name = pick(names), fem = /Teyze|Elif|Selin|Ayşe/.test(name);
    const grp = new THREE.Group(), p = makePerson({ seed: Math.random(), female: fem });
    const ring = new THREE.Mesh(this.gRing, this.mats[type].ring), col = new THREE.Mesh(this.gCol, this.mats[type].col), ic = iconSprite(type, 1.35);
    ring.position.y = 0.09; ic.position.y = 2.75; p.rotation.y = s.h; grp.add(p, ring, col, ic);
    const y = this.w.ground(s.x, s.z); grp.position.set(s.x, y, s.z); this.scene.add(grp);
    const g = { type, name, x: s.x, z: s.z, y, h: s.h, grp, p, ring, ic, armed: true, ph: Math.random() * 6 };
    this.givers.push(g); return g;
  }
  freeGiver(g) { disposePerson(g.p); g.ic.material.dispose(); g.grp.removeFromParent(); const i = this.givers.indexOf(g); if (i >= 0) this.givers.splice(i, 1); }
  upkeep(px, pz) {
    for (const g of [...this.givers]) if (Math.hypot(g.x - px, g.z - pz) > 620) this.freeGiver(g);
    if (this.givers.length >= 6) return;
    const near = this.givers.some((g) => Math.hypot(g.x - px, g.z - pz) < 160);
    const have = this.givers.map((g) => g.type), type = ORDER.find((t) => !have.includes(t)) || pick(ORDER);
    let s = null;
    if (type === 'metro') { const st = this.api.metro.nearestEntrance(px, pz, 600); if (st) { const o = st.out, k = 5.5; const x = st.x + o[0] * k + o[1] * 3, z = st.z + o[1] * k - o[0] * 3; if (!this.w.insideBuilding(x, z) && !this.w.nearestRoad(x, z, -0.5, (r) => r.drive) && Math.hypot(x - px, z - pz) > 12) s = { x, z, h: Math.atan2(-o[0], -o[1]) }; } }
    if (!s) s = near ? this.spot(px, pz, 90, 430) : this.spot(px, pz, 35, 130, 30);
    if (s) this.addGiver(type, s);
  }

  // ---------- başlatma ----------
  dest(x, z, a, b) {
    const w = this.w, api = this.api;
    for (let k = 0; k < 120; k++) {
      const c = pick(api.dests), d = Math.hypot(c.x - x, c.z - z); if (d < a || d > b) continue;
      const n = w.nearestNode(c.x, c.z, 250); if (!n) continue;
      const path = w.route(x, z, n.x, n.z); if (!path) continue;
      let L = 0; for (let i = 2; i < path.length; i += 2) L += Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]);
      return { x: n.x, z: n.z, name: api.esc(c.n), L, path };
    }
    return null;
  }
  start(g) {
    const m = this.build(g); if (!m) { this.api.toast('Şu an iş yok,\nbiraz sonra uğra', 1.8); g.armed = false; return false; }
    this.cur = m; m.kind = g.type; m.giver = g.name; m.left = m.time;
    this.api.toast(`${KIND[g.type].t.toLocaleUpperCase('tr')}\n${m.intro || g.name}`, 2.4); this.api.sfx('al'); this.api.say(g.name, g, g.type === 'taksi');
    this.freeGiver(g); this.show(false); this.mark(); this.routeVer++;
    return true;
  }
  build(g) {
    const { player: P, metro } = this.api, type = g.type, x = P.x, z = P.z, foot = !P.vehicle;
    if (type === 'teslimat') {
      const d = this.dest(x, z, 250, foot ? 900 : 1700); if (!d) return null;
      const l = TESLIMAT.find((a) => a[0] === g.name);
      return { text: l[1](d.name), goal: { x: d.x, z: d.z }, time: 45 + d.L / (foot ? 4.2 : 6.5), reward: Math.round(60 + d.L * 0.3) };
    }
    if (type === 'taksi') {
      const d = this.dest(x, z, 500, 2300); if (!d) return null;
      const l = TAKSI.find((a) => a[0] === g.name);
      return { text: l[1](d.name), goal: { x: d.x, z: d.z }, car: true, stop: true, time: 35 + d.L / 8, reward: Math.round(80 + d.L * 0.22), tip: Math.round(30 + d.L * 0.08), intro: `${g.name} bindi` };
    }
    if (type === 'yaris') {
      const d = this.dest(x, z, 900, 2200); if (!d) return null;
      const cp = [], p = d.path; let acc = 0;
      for (let i = 2; i < p.length - 2; i += 2) { acc += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (acc > 170) { cp.push([p[i], p[i + 1]]); acc = 0; } }
      cp.push([d.x, d.z]);
      return { text: `${g.name} ile kapıştın: tüm kontrol noktalarından geç.`, cps: cp, ci: 0, goal: { x: cp[0][0], z: cp[0][1] }, car: true, r: 11, time: 20 + d.L / 10.5, reward: Math.round(120 + d.L * 0.25), intro: 'BAŞLA!' };
    }
    if (type === 'topla') {
      const pts = []; for (let k = 0; k < 40 && pts.length < 8; k++) { const s = this.spot(x, z, 25, 190, 0); if (s && pts.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 22)) pts.push(s); }
      if (pts.length < 4) return null;
      this.items = pts.map((s) => { const o = new THREE.Mesh(this.gSimit, this.mSimit); o.position.set(s.x, this.w.ground(s.x, s.z) + 1.05, s.z); this.scene.add(o); return { x: s.x, z: s.z, o }; });
      return { text: 'Tabladan dökülen simitleri topla.', total: pts.length, got: 0, goal: null, time: 60 + pts.length * 24, reward: 60 + pts.length * 25 };
    }
    // metro: başka bir durağa git
    const from = metro.nearestStation(x, z); if (!from) return null;
    const opts = metro.st.map((s, k) => k).filter((k) => k !== from.k); const to = pick(opts), n = Math.abs(to - from.k);
    return { text: `Metroyla <b>${this.api.esc(metro.st[to].n)}</b> durağına git${n > 1 ? ` (${n} durak)` : ''}.`, station: to, goal: null, time: 240 + n * 110, reward: 110 + n * 45 };
  }

  // ---------- durum ----------
  show(v) { for (const g of this.givers) g.grp.visible = v; }
  mark() {
    const m = this.cur, G = m && m.goal, on = !!G; this.beam.visible = this.ring.visible = on; if (!on) return;
    const c = KIND[m.kind]?.c || '#ffd84a', y = this.w.ground(G.x, G.z); this.beam.material.color.set(c); this.ring.material.color.set(c);
    this.beam.position.set(G.x, y + 40, G.z); this.ring.position.set(G.x, y + 0.3, G.z);
  }
  // GPS'in ve ekrandaki okun hedefi
  target() {
    const m = this.cur, P = this.api.player; if (!m) return null;
    if (m.goal) return { x: m.goal.x, z: m.goal.z, kind: m.kind };
    if (m.kind === 'topla') { let b = null, bd = 1e9; for (const i of this.items) { const d = Math.hypot(i.x - P.x, i.z - P.z); if (d < bd) { bd = d; b = i; } } return b && { x: b.x, z: b.z, kind: 'topla', near: true }; }
    if (m.kind === 'metro' && !this.api.metro.mode) {
      const e = this.api.metro.nearestEntrance(P.x, P.z, 1e9, m.station); return e && { x: e.x + e.out[0] * 2, z: e.z + e.out[1] * 2, kind: 'durak' };
    }
    return null;
  }
  end() {
    for (const i of this.items) i.o.removeFromParent(); this.items = []; this.cur = null; this.mark(); this.quiet = 2.5; this.routeVer++;
    const P = this.api.player; for (const g of this.givers) g.armed = Math.hypot(g.x - P.x, g.z - P.z) > 12;
  }
  win(extra = '') { const m = this.cur; let r = m.reward; if (m.tip && m.left > m.time * 0.35) { r += m.tip; extra = `\nBahşiş dahil`; } this.end(); this.api.win(r, extra); }
  lose(t) { this.end(); this.api.lose(t); }
  cancel() { if (!this.cur) return; this.end(); this.api.toast('Görev iptal edildi', 1.4); }

  update(dt) {
    const P = this.api.player, v = P.vehicle, under = !!this.api.metro.mode; this.t += dt; this.quiet -= dt;
    const m = this.cur;
    if (!m) {
      const vis = !under; for (const g of this.givers) g.grp.visible = vis;
      if (under) return;
      this.T -= dt; if (this.T <= 0) { this.T = 0.7; this.upkeep(P.x, P.z); }
      for (const g of this.givers) {
        const d = Math.hypot(g.x - P.x, g.z - P.z);
        if (d < 90) {
          animate(g.p, dt, 0); const s = Math.sin(this.t * 2.4 + g.ph); g.ic.position.y = 2.75 + s * 0.1; g.ring.scale.setScalar(1 + s * 0.05);
          const want = d < 14 ? Math.atan2(-(P.x - g.x), -(P.z - g.z)) : g.h; g.p.rotation.y += angDiff(g.p.rotation.y, want) * Math.min(1, dt * 5);
        }
        g.p.visible = d < 130; g.p.children[0].castShadow = d < 60;
        if (!g.armed) { if (d > 12) g.armed = true; continue; }
        if (this.quiet > 0 || d > (v ? 7 : 2.4) || (v && Math.abs(v.speed) > 3.5)) continue;
        if ((g.type === 'taksi' || g.type === 'yaris') && !v) { g.armed = false; this.api.say(g.name, g, false, ASK[g.type]); this.api.toast(g.type === 'taksi' ? `${g.name}:\n“${ASK.taksi}”` : `${g.name}:\n“${ASK.yaris}”`, 2.2); continue; }
        if (this.start(g)) return;
      }
      return;
    }
    m.left -= dt;
    this.beam.material.opacity = 0.18 + Math.sin(this.t * 3) * 0.06; this.ring.scale.setScalar(1 + Math.sin(this.t * 3) * 0.06);
    if (m.kind === 'topla') {
      for (const i of this.items) i.o.rotation.y += dt * 2.5;
      if (!under) for (const i of [...this.items]) if (Math.hypot(i.x - P.x, i.z - P.z) < (v ? 3.2 : 1.9)) { i.o.removeFromParent(); this.items.splice(this.items.indexOf(i), 1); m.got++; this.api.sfx('topla', 1, Math.pow(2, Math.min(12, [0, 0, 2, 4, 5, 7, 9, 11, 12][Math.min(8, m.got)]) / 12)); if (!this.items.length) return this.win(); }
    } else if (m.kind === 'metro') {
      const M = this.api.metro; if (M.mode === 'platform' && M.k === m.station) return this.win();
    } else if (m.goal && !under) {
      const d = Math.hypot(m.goal.x - P.x, m.goal.z - P.z);
      m.warn = m.car && !v ? 'Arabaya geri dön!' : '';
      if (d < (m.r || 9) && (!m.car || v)) {
        if (m.stop && Math.abs(v.speed) > 2) m.warn = 'Dur, yolcu insin';
        else if (m.cps && m.ci < m.cps.length - 1) { m.ci++; m.goal = { x: m.cps[m.ci][0], z: m.cps[m.ci][1] }; this.mark(); this.routeVer++; this.api.sfx('nokta', 0.8); }
        else return this.win();
      }
    }
    if (m.left <= 0) this.lose(m.kind === 'taksi' ? '“Ben inip yürürüm!”' : 'Süre doldu…');
  }
  // HUD satırları
  info() {
    const m = this.cur; if (!m) return null; const t = Math.max(0, m.left);
    return { kind: m.kind, title: `${KIND[m.kind].t} · ₺${m.reward}`, text: m.text, time: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, low: t < 20, warn: m.warn || '',
      extra: m.kind === 'topla' ? `${m.got}/${m.total} simit` : m.cps ? `Nokta ${m.ci + 1}/${m.cps.length}` : '' };
  }
  nearestGiver() { const P = this.api.player; let b = null, bd = 1e9; for (const g of this.givers) { const d = Math.hypot(g.x - P.x, g.z - P.z); if (d < bd) { bd = d; b = g; } } return b && { g: b, d: bd }; }
}
