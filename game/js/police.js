// Polis: aranma yıldızları (1–5), takip arabaları, yaya polisler, barikat + çivi, helikopter, yakalanma, izini kaybettirme.
// Yıldız suçla artar. Polis seni bir süre göremezse arama biter; metroya inmek, sokak arasına girmek işe yarar.
import * as THREE from 'three';
import { clamp, angDiff } from './world.js';
import { policeFlash, glowTex } from './vehicles.js';
import { SAY, carCall } from './lines.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)], rnd = (a, b) => a + Math.random() * (b - a), hyp = Math.hypot;
// suç: [en az kaç yıldız, eklenen, aynı suçun yeniden sayılması için geçecek süre (sn)]
const CRIME = { cal: [1, 0.6, 2], park: [0, 0.4, 2], carp: [1, 0.55, 1.6], vur: [0, 0.4, 0.3], devir: [1, 0.3, 0.3], polisvur: [2, 0.6, 0.6], poliscarp: [3, 0.7, 1.6], polisaraba: [3, 0.5, 2], tampon: [1, 0.35, 1.4], kaza: [0, 0.2, 2.5],
  silah: [1, 0.16, 1.2], nisan: [0, 0.25, 4], vurul: [2, 0.5, 0.5], polisvurul: [3, 0.45, 0.6], patlama: [2, 0.45, 1.5], soygun: [3, 0.4, 5], banka: [4, 0.4, 5], heli: [5, 0.5, 3] };
// helikopter gövdesi (polisinki ve oyuncunun kullandığı); dönen: { g, rot: pervane, red: lamba }
export function heliMesh(main, trim) {
  const g = new THREE.Group(), navy = new THREE.MeshStandardMaterial({ color: trim, roughness: 0.4, metalness: 0.3 }), wh = new THREE.MeshStandardMaterial({ color: main, roughness: 0.4 }), dk = new THREE.MeshStandardMaterial({ color: '#101317', roughness: 0.25, metalness: 0.4 }), add = (geo, m, x, y, z, rx = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.x = rx; g.add(q); return q; };
  add(new THREE.SphereGeometry(1.35, 16, 12).scale(0.85, 0.9, 1.55), wh, 0, 0, 0); add(new THREE.SphereGeometry(1.2, 14, 10).scale(0.8, 0.75, 1.0), dk, 0, 0.12, -1.05); add(new THREE.CylinderGeometry(0.22, 0.42, 4.6, 10), navy, 0, 0.35, 3.7, Math.PI / 2 - 0.05); add(new THREE.BoxGeometry(0.12, 1.5, 0.9), navy, 0, 1.0, 5.9); add(new THREE.BoxGeometry(1.9, 0.08, 0.5), navy, 0, 0.45, 5.4); add(new THREE.CylinderGeometry(0.14, 0.2, 0.7, 8), dk, 0, 1.4, 0.1); add(new THREE.BoxGeometry(2.34, 0.35, 2.2), navy, 0, -0.15, 0.4);
  for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6), dk, s * 0.95, -1.55, 0, Math.PI / 2); for (const z of [-0.8, 0.8]) add(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 5), dk, s * 0.85, -1.2, z); }
  const rot = new THREE.Group(); for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.05, 0.3), dk); b.rotation.y = i * Math.PI / 2; rot.add(b); } const disc = new THREE.Mesh(new THREE.CircleGeometry(5.3, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#30343a', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); rot.add(disc); rot.position.y = 1.78; g.add(rot);
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff3030' })); red.position.set(0, -1.05, 0.6); g.add(red);
  return { g, rot, red };
}
export class Police {
  // api: { player, collide(v), visible(x,y,z,r), snd(), say(kişi, metin, sn), sfx(ad, ayar), changed(yıldız, eski), clear(), bust(), popped() }
  constructor(world, scene, Q, traffic, peds, api) {
    this.w = world; this.scene = scene; this.tr = traffic; this.peds = peds; this.api = api; this.max = Q.lq ? 3 : Q.ao ? 5 : 4;
    this.stars = 0; this.heat = 0; this.seen = false; this.lost = 0; this.last = { x: 0, z: 0 }; this.units = []; this.T = 0; this.seeT = 0; this.spawnT = 0; this.sayT = 0; this.blockT = 8; this.grab = 0; this.busy = false; this.recent = {}; this.walkers = new Set();
    this.makeSpikes(); this.night = 0;
    // helikopter ve görünmeyen bir polis arabası baştan kurulur: gölgelendiricileri başlangıç ekranında derlensin, ilk takipte takılmasın
    this.heli = this.makeHeli(); const v = traffic.add('police', '#f4f6f8', 0, 0, 0); traffic.list.pop(); v.mesh.visible = false;
  }
  // ---------- suç ----------
  // x, z: olay yeri. Hafif suç yalnız gören varsa sayılır
  crime(kind, x, z) {
    if (this.busy || this.off) return; const [min, add, cd] = CRIME[kind]; if (this.recent[kind] > this.T) return; this.recent[kind] = this.T + cd;
    const cop = this.witness(x, z, 55), see = cop || this.peds.list.some((p) => p.knock <= 0 && hyp(p.x - x, p.z - z) < 38); if (!min && !see && !this.stars) return;
    const old = this.stars; this.heat = Math.min(5.9, Math.max(this.heat + add, min)); this.stars = Math.min(5, Math.floor(this.heat + 1e-6));
    if (this.stars) { this.last.x = x; this.last.z = z; this.lost = old ? Math.min(this.lost, 0) : -16; if (cop) this.alert(); } // ilk ekip yola çıkıp gelene kadar süre işlemez
    if (this.stars > old) { if (!old) { this.spawnT = cop ? 2.5 : rnd(3.5, 5.5); this.blockT = 10; this.sayT = 1; } this.api.changed(this.stars, old); }
  }
  // doğrudan yıldız: n verilirse en az n, verilmezse bir artar (hikâye, hile)
  star(n) { if (this.busy) return; const P = this.api.player, old = this.stars; this.stars = Math.min(5, n ? Math.max(old, n) : old + 1); this.heat = Math.max(this.heat, this.stars + 0.05); this.last.x = P.x; this.last.z = P.z; this.lost = old ? Math.min(this.lost, 0) : -16; this.alert(); if (this.stars > old) { if (!old) { this.spawnT = 2.5; this.blockT = 10; this.sayT = 1; } this.api.changed(this.stars, old); } }
  witness(x, z, R) { return this.peds.list.some((p) => p.cop && p.knock <= 0 && hyp(p.x - x, p.z - z) < R && this.los(p.x, p.z, x, z)) || this.tr.list.some((v) => v.type === 'police' && !v.player && !v.parked && hyp(v.x - x, v.z - z) < R + 15 && this.los(v.x, v.z, x, z)); }
  // civardaki devriye (yürüyen polis, trafikteki polis arabası) takibe katılır
  alert() {
    const P = this.api.player; for (const p of this.peds.list) if (p.cop && p.mode !== 'duty' && p.knock <= 0 && hyp(p.x - P.x, p.z - P.z) < 60) { this.enlist(p, null); this.shout(p, 'stop'); }
    for (const v of this.tr.list) if (v.type === 'police' && v.ai && !v.out && hyp(v.x - P.x, v.z - P.z) < 90 && this.active() < this.max) { const [fx, fz] = v.fwd(); v.vx = fx * v.speed; v.vz = fz * v.speed; v.ai = null; v.pull = 0; this.add(v); }
  }
  enlist(p, u) { if (p.spot) this.peds.leaveSpot(p); p.mode = 'duty'; p.duty = 'chase'; p.u = u; p.lead = null; p.react = p.hold = p.cower = 0; p.call = false; p.path = null; p.pathT = 0; p.hp = 4; if (!u) this.walkers.add(p); }
  active() { let n = 0; for (const u of this.units) if (u.mode !== 'leave' && u.mode !== 'block') n++; return n; }
  add(v) { v.unit = true; v.setSiren(true); const u = { v, mode: 'chase', path: null, pi: 0, pathT: 0, see: false, stuck: 0, rev: 0, ghost: 0, far: 0, wait: 0, crew: [], t: 0, vp: { x: v.x, y: v.y, z: v.z, look: { sy: 1 }, an: { name: '' }, seed: Math.random(), act: 'c1', rate: rnd(0.95, 1.05), mega: true, voice: { p: rnd(100, 128), f: 1 } } }; this.units.push(u); return u; }
  // ---------- görüş ----------
  los(ax, az, bx, bz) { const w = this.w, d = hyp(bx - ax, bz - az), n = Math.ceil(d / 3.5); for (let i = 1; i < n; i++) if (w.insideBuilding(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false; return true; }
  look() {
    const P = this.api.player, R = this.night > 0.5 ? 62 : 78; let seen = false;
    for (const u of this.units) { const d = hyp(u.v.x - P.x, u.v.z - P.z); u.d = d; u.see = u.mode !== 'leave' && d < R && this.los(u.v.x, u.v.z, P.x, P.z); if (u.see) seen = true; }
    for (const p of this.peds.list) if (p.mode === 'duty' && p.knock <= 0) { const d = hyp(p.x - P.x, p.z - P.z); p.see = d < 50 && this.los(p.x, p.z, P.x, P.z); if (p.see && p.duty === 'chase') seen = true; }
    if (this.heli?.see) seen = true; if (seen && !this.seen && this.lost > 3) this.sayT = 0; this.seen = seen; if (seen) { this.last.x = P.x; this.last.z = P.z; }
  }
  get lethal() { return this.stars >= 4 || (this.stars >= 2 && this.api.hot()); }
  get limit() { return 9 + this.stars * 5; } // görünmeden geçirilecek süre (sn)
  // ---------- araç çıkarma ----------
  spawnUnit() {
    const w = this.w, c = this.seen || this.lost < 6 ? this.api.player : this.last, P = this.api.player, V = P.vehicle, k0 = V && c === P ? 4.5 : 0, tx = c.x + (V ? V.vx * k0 : 0), tz = c.z + (V ? V.vz * k0 : 0), ns = w.nodesNear(tx, tz, 210); let tried = 0, best = null;
    // birkaç aday arasından yolu en kısa olan
    for (let k = 0; k < 32 && tried < 5; k++) {
      const n = pick(ns); if (!n) break; const d = hyp(n.x - P.x, n.z - P.z); if (d < 65 || d > 230) continue; const e = n.e.find((q) => q.road.drive && !q.road.tu && q.road.t !== 'service' && q.road.w >= 5); if (!e) continue;
      if (d < 190 && this.api.visible(n.x, w.ground(n.x, n.z) + 1, n.z, 3)) continue; if (this.tr.list.some((v) => hyp(v.x - n.x, v.z - n.z) < 8) || w.insideBuilding(n.x, n.z)) continue;
      tried++; const path = w.route(n.x, n.z, tx, tz, 900); if (!path || path.length < 4) continue; let L = 0; for (let i = 2; i < path.length; i += 2) L += hyp(path[i] - path[i - 2], path[i + 1] - path[i - 1]); if (L > d * 2.4 + 90 || (best && best.L < L)) continue; best = { L, n, path };
    }
    if (!best) return null; const { n, path } = best;
    const h = Math.atan2(-(path[2] - path[0]), -(path[3] - path[1])), v = this.tr.add('police', '#f4f6f8', n.x, n.z, h); v.speed = 9; v.vx = -Math.sin(h) * 9; v.vz = -Math.cos(h) * 9; v.place(0); const u = this.add(v); u.path = path; u.pi = 2; u.pathT = 3; return u;
  }
  remove(u) { for (const p of u.crew) { p.u = null; if (!p.gone) p.duty = 'back'; } this.units.splice(this.units.indexOf(u), 1); if (this.tr.list.includes(u.v) && !u.v.player) u.v.remove(); u.v.unit = false; }
  hidden(x, z, d, r = 3) { return d > 40 && !this.api.visible(x, this.w.ground(x, z) + 1, z, r); }
  // ---------- araç sürme ----------
  driveUnit(u, dt) {
    const v = u.v, P = this.api.player, V = P.vehicle, w = this.w, leave = u.mode === 'leave', tgt = leave ? u.goal : this.seen ? P : this.last; u.t += dt; u.pathT -= dt; const pvx = V ? V.vx : 0, pvz = V ? V.vz : 0, pv = hyp(pvx, pvz), d = hyp(tgt.x - v.x, tgt.z - v.z), dp = hyp(P.x - v.x, P.z - v.z);
    let tx = tgt.x, tz = tgt.z, vt = leave ? 12 : 22 + this.stars * 1.2 + clamp((d - 50) / 12, 0, 8), direct = !leave && u.see && d < 55;
    if (direct) { const k = V ? clamp(d / 24, 0, 0.9) : 0; tx += pvx * k; tz += pvz * k; u.path = null; u.pathT = 0; }
    else {
      if (u.pathT <= 0) { u.pathT = rnd(1.8, 3); const p = w.route(v.x, v.z, tgt.x, tgt.z, 2500); u.path = p; u.pi = 0; if (p) { let b = 1e9; for (let i = 0; i < Math.min(p.length, 12); i += 2) { const q = hyp(p[i] - v.x, p[i + 1] - v.z); if (q < b) { b = q; u.pi = i; } } if (u.pi + 3 < p.length) { const ax = p[u.pi + 2] - p[u.pi], az = p[u.pi + 3] - p[u.pi + 1]; if ((v.x - p[u.pi]) * ax + (v.z - p[u.pi + 1]) * az > 0) u.pi += 2; } } }
      const p = u.path; if (p) { while (u.pi < p.length - 2 && hyp(p[u.pi] - v.x, p[u.pi + 1] - v.z) < 5 + Math.abs(v.speed) * 0.42) u.pi += 2; if (u.pi < p.length - 1 && (u.pi < p.length - 2 || hyp(p[u.pi] - v.x, p[u.pi + 1] - v.z) > 9)) { tx = p[u.pi]; tz = p[u.pi + 1]; if (u.pi + 3 < p.length) { const t = Math.abs(angDiff(Math.atan2(tz - v.z, tx - v.x), Math.atan2(p[u.pi + 3] - tz, p[u.pi + 2] - tx))); if (t > 0.5) vt = Math.min(vt, Math.sqrt(45 + 17 * hyp(tx - v.x, tz - v.z))); } } }
    }
    const err = angDiff(v.heading, Math.atan2(-(tx - v.x), -(tz - v.z))); vt *= clamp(1.3 - Math.abs(err) * 1.1, 0.24, 1); let s = clamp(-err * 2.2, -1, 1), hand = false;
    if (!leave) {
      if (!V && u.see) vt = Math.min(vt, Math.max(0, (dp - 8) * 0.9)); // yayanın üstüne sürmez
      else if (V && direct) { if (pv < 2.5 && dp < 10) vt = 0; else if (dp < 22) vt = Math.min(vt, pv + (this.stars > 2 ? 8 : 3.5)); }
      else if (d < 14) vt = Math.min(vt, 4);
    }
    // öndeki arabanın yanından geç
    const [fx, fz] = v.fwd(); if (u.ghost <= 0) for (const o of this.tr.list) { if (o === v || o === V) continue; const dx = o.x - v.x, dz = o.z - v.z, ah = dx * fx + dz * fz, sd = -dx * fz + dz * fx; if (ah > 0 && ah < 7 + Math.abs(v.speed) * 0.9 && Math.abs(sd) < 2.4) { s = clamp(s + (sd > 0 ? -0.55 : 0.55), -1, 1); vt = Math.min(vt, 5 + ah * 0.7); } }
    if (Math.abs(err) > 1.3 && v.speed > 9) hand = true;
    let f = clamp((vt - v.speed) * 0.5, -1, 1);
    // takıldıysa geri çık; yine olmuyorsa bir süre arabaların içinden geç, en sonunda görünmüyorsa kaldır
    if (vt > 2.5 && Math.abs(v.speed) < 0.9 && u.rev <= 0) { u.stuck += dt; if (u.stuck > 1.6) { u.rev = 1.3; u.nstuck = (u.nstuck || 0) + 1; u.stuck = 0; if (u.nstuck > 1) u.ghost = 3; u.pathT = 0; } } else if (v.speed > 4) { u.stuck = 0; u.nstuck = 0; }
    if (u.ghost > 0) u.ghost -= dt; if (u.rev > 0) { u.rev -= dt; f = -1; s = -s || 0.6; hand = false; }
    if (vt === 0 && Math.abs(v.speed) < 0.7) { v.speed = v.vx = v.vz = 0; f = 0; hand = true; s = 0; }
    this.tr.drive(v, dt, { f, s, hand }, this.api.collide);
    if (u.ghost <= 0) for (const o of this.tr.list) { if (o === v || o === V) continue; const dx = v.x - o.x, dz = v.z - o.z, l = hyp(dx, dz), m = (v.T.W + o.T.W) / 2 + 0.75; if (l < m && l > 0.01) { v.x += dx / l * (m - l); v.z += dz / l * (m - l); if (o.unit) continue; if (Math.abs(v.speed) > 9 && !(o.crashT > 0) && o.ai) { o.crashT = 1.5; this.api.snd()?.crash(o.x, o.z, 5); } } }
    for (const p of this.peds.list) { if (p.cop || p.knock > 0 || Math.abs(v.speed) < 4) continue; const dx = p.x - v.x, dz = p.z - v.z, ah = dx * fx + dz * fz, sd = -dx * fz + dz * fx; if (ah > -2.5 && ah < 5 + v.speed * 0.6 && Math.abs(sd) < 1.9) { const q = sd > 0 ? 1 : -1; if (p.mode !== 'free') this.peds.run(p, p.x + fz * q, p.z - fx * q, 0.8); if (ah < 2.6 && Math.abs(sd) < 1.2) { p.x += -fz * q * 2.6 * dt; p.z += fx * q * 2.6 * dt; } } }
    if (u.vp.say > 0) u.vp.say -= dt; u.vp.x = v.x; u.vp.y = v.y - 0.4; u.vp.z = v.z; u.far = dp > 150 && !leave ? u.far + dt * (dp > 230 ? 2.5 : 1) : 0;
  }
  // polisler arabadan iner
  deploy(u) {
    const v = u.v, [fx, fz] = v.fwd(); u.mode = 'park'; u.t = 0; v.speed = v.vx = v.vz = 0;
    if (this.peds.list.filter((p) => p.mode === 'duty').length < 8) for (const s of [1, -1]) { const o = v.T.W / 2 + 0.7, x = v.x + fz * o * s, z = v.z - fx * o * s; if (this.w.insideBuilding(x, z)) continue; const p = this.peds.person('cop', x, z, v.heading, 'run'); this.enlist(p, u); u.crew.push(p); }
    this.api.snd()?.at('door_o', v.x, v.z, { vol: 0.7 }); if (u.crew[0]) this.shout(u.crew[0], 'stop');
  }
  shout(p, k) { if (p.say > 0.5) return; const V = this.api.player.vehicle; let t = pick(SAY[k]); if (t.startsWith('{A}, ')) { const c = V ? carCall(V.color, V.type) : 'Hey sen,', r = t[5].toLocaleUpperCase('tr') + t.slice(6), X = this.api.snd()?.vox; t = X?.ready && !X.has(p.act, c) ? r : [c, r]; } this.api.say(p, t, 1.9); }
  updateUnit(u, dt) {
    const v = u.v, P = this.api.player, V = P.vehicle, pv = V ? hyp(V.vx, V.vz) : 0, d = hyp(v.x - P.x, v.z - P.z); u.d = d; u.crew = u.crew.filter((p) => !p.gone);
    if (v === V || v.wreck || !this.tr.list.includes(v)) { this.units.splice(this.units.indexOf(u), 1); v.unit = false; for (const p of u.crew) { p.u = null; this.walkers.add(p); } return; }
    if (u.mode === 'chase') {
      this.driveUnit(u, dt); if (this.lethal && u.see && d < 34 && !P.down) { u.fireT = (u.fireT ?? rnd(0.8, 2)) - dt; if (u.fireT <= 0) { u.fireT = rnd(0.7, 1.7); this.api.fire({ x: v.x, y: v.y, z: v.z, h: Math.atan2(-(P.x - v.x), -(P.z - v.z)) }, { acc: 0.34, dmg: 5, y: 1.15, ahead: 1.3, skip: v }); } } const stop = !V ? u.see && d < 19 && Math.abs(v.speed) < 3 : u.see && pv < 2 && d < 11 && Math.abs(v.speed) < 2; u.wait = stop ? u.wait + dt : 0; if (u.wait > (V ? 0.6 : 0.12) && !P.down) this.deploy(u);
      if ((u.far > 6 && this.hidden(v.x, v.z, d)) || (u.nstuck > 3 && this.hidden(v.x, v.z, d))) this.remove(u);
    } else if (u.mode === 'park') {
      u.t += dt; v.brake = true; v.place(dt); const away = u.crew.every((p) => hyp(p.x - P.x, p.z - P.z) > 14); u.wait = (V ? pv > 5 && away : d > 48) || !this.stars ? u.wait + dt : 0;
      if (u.wait > 0.8) for (const p of u.crew) p.duty = 'back'; else if (this.stars) for (const p of u.crew) p.duty = 'chase';
      if (!u.crew.length && u.t > 1) { u.mode = this.stars ? 'chase' : 'leave'; u.path = null; u.pathT = 0; u.wait = u.stuck = 0; if (u.mode === 'leave') this.dismiss(u); }
    } else if (u.mode === 'block') {
      u.t += dt; v.brake = true; v.place(dt); if ((u.t > 34 || d > 170 || (u.passed ||= this.passed(u))) && this.active() < this.max && this.stars) { u.mode = 'park'; u.wait = 1; u.t = 0; this.spikes.on = false; this.spikes.m.visible = false; } else if (u.t > 40 || d > 230) { if (this.hidden(v.x, v.z, d)) this.remove(u); }
    } else { this.driveUnit(u, dt); if (d > 110 && this.hidden(v.x, v.z, d) || d > 260 || (u.t > 25 && this.hidden(v.x, v.z, d))) this.remove(u); }
  }
  dismiss(u) { u.mode = 'leave'; u.t = 0; u.pathT = 0; u.path = null; u.v.setSiren(false); const ns = this.w.nodesNear(u.v.x, u.v.z, 380).filter((n) => hyp(n.x - u.v.x, n.z - u.v.z) > 220); u.goal = pick(ns) || { x: u.v.x + 250, z: u.v.z }; }
  // ---------- yaya polis (npc.js her karede çağırır) ----------
  duty(p, dt, d) {
    const P = this.api.player, V = P.vehicle, N = this.peds; p.v = 0; if (p.stag > 0) { p.stag -= dt; return; } p.pathT = (p.pathT || 0) - dt;
    if (p.duty === 'back' || !this.stars || P.under) {
      const v = p.u?.v; if (!v || v.player) { this.walkers.delete(p); p.u = null; N.toWalk(p); return; }
      const l = hyp(v.x - p.x, v.z - p.z); if (l < 2.4) { this.api.snd()?.at('door_c', v.x, v.z, { vol: 0.6 }); N.drop(p); return; } if (d > 34 && this.hidden(p.x, p.z, d, 1)) { N.drop(p); return; }
      N.go(p, v.x, v.z, 5.4, dt); p.an.play('run', 0.2); return;
    }
    if (this.busy || P.down) { p.h2 = Math.atan2(-(P.x - p.x), -(P.z - p.z)); p.an.play('halt', 0.2); return; }
    // silahlı çatışma: 4 yıldızdan sonra ya da oyuncu ateş ettiyse polis de silah çeker
    p.gun = this.lethal && !P.sky; if (p.gun && p.see && d < 40 && this.seen) {
      p.h2 = Math.atan2(-(P.x - p.x), -(P.z - p.z)); p.fireT = (p.fireT ?? rnd(0.6, 1.4)) - dt; if (d > 24 && p.fireT > 0.5) { N.go(p, P.x, P.z, 4.6, dt); p.an.play('run', 0.15); return; }
      p.an.play('aim', 0.18); if (p.fireT <= 0) { p.fireT = rnd(0.55, 1.35) - this.stars * 0.06; this.api.fire(p, { acc: 0.4 + this.stars * 0.05, dmg: 5 + this.stars * 0.7 }); } return;
    }
    const t = this.seen ? P : this.last; let tx = t.x, tz = t.z, stop = 0.95;
    if (V && this.seen) { stop = V.T.W / 2 + 0.75; const [fx, fz] = V.fwd(), s = (p.x - V.x) * fz - (p.z - V.z) * fx > 0 ? 1 : -1; tx = V.x + fz * stop * s; tz = V.z - fx * stop * s; stop = 0.5; }
    const l = hyp(tx - p.x, tz - p.z);
    if (p.u?.mode === 'block' && d > 16) { p.h2 = Math.atan2(-(P.x - p.x), -(P.z - p.z)); p.an.play('halt', 0.2); return; }
    if (l > stop) {
      if (!p.see && l > 16) { if (p.pathT <= 0) { p.pathT = rnd(1.8, 3); p.path = this.w.route(p.x, p.z, tx, tz, 700); p.pi = 2; } const q = p.path; if (q) { while (p.pi < q.length - 2 && hyp(q[p.pi] - p.x, q[p.pi + 1] - p.z) < 5) p.pi += 2; if (p.pi < q.length - 1) { tx = q[p.pi]; tz = q[p.pi + 1]; } } } else p.path = null;
      N.go(p, tx, tz, this.seen || l > 6 ? 5.15 + this.stars * 0.2 : 2.2, dt); p.an.play(p.v > 3 ? 'run' : 'walk', 0.15); if (!this.seen && l < 7) { p.an.play('idle', 0.3); p.v = 0; }
    } else { p.h2 = Math.atan2(-(P.x - p.x), -(P.z - p.z)); p.an.play(this.seen ? 'halt' : 'idle', 0.15); }
    if (this.seen && (V ? l < 1.2 && Math.abs(V.speed) < 2 : d < 1.45 && Math.abs(P.y - p.y) < 1.4)) this.hold = p;
  }
  // ---------- barikat ----------
  makeSpikes() { const g = new THREE.BoxGeometry(1, 0.05, 0.5), a = [g], c = new THREE.ConeGeometry(0.05, 0.14, 4); const m = new THREE.InstancedMesh(c, new THREE.MeshStandardMaterial({ color: '#c9cdd2', metalness: 0.7, roughness: 0.35 }), 90), b = new THREE.Mesh(a[0], new THREE.MeshStandardMaterial({ color: '#1b1c1f', roughness: 0.8 })), grp = new THREE.Group(); grp.add(b, m); grp.visible = false; this.scene.add(grp); this.spikes = { on: false, m: grp, base: b, cone: m, x: 0, z: 0, ux: 1, uz: 0, w: 6 }; }
  roadblock() {
    const w = this.w, P = this.api.player, V = P.vehicle, l = hyp(V.vx, V.vz) || 1; let dx = V.vx / l, dz = V.vz / l, n = null, bd = 1e9;
    for (const q of w.nodesNear(P.x + dx * 25, P.z + dz * 25, 60)) { const ax = q.x - P.x, az = q.z - P.z, d = hyp(ax, az), c = (ax * dx + az * dz) / (d || 1); if (d > 8 && c > 0.85 && d < bd) { bd = d; n = q; } } if (!n) return false;
    let far = bd, prev = null;
    for (let k = 0; k < 24; k++) {
      let e = null, bc = 0.3; for (const q of n.e) { if (q.to === prev || !q.road.drive || q.road.t === 'service') continue; const ax = q.to.x - n.x, az = q.to.z - n.z, L = hyp(ax, az) || 1, c = (ax * dx + az * dz) / L; if (c > bc) { bc = c; e = q; } } if (!e) return false;
      const ax = e.to.x - n.x, az = e.to.z - n.z, L = hyp(ax, az) || 1; dx = ax / L; dz = az / L;
      if (far + L / 2 > 105 && L > 14 && !e.road.br && !e.road.tu) {
        const x = n.x + ax / 2, z = n.z + az / 2, W = e.road.w, D = hyp(x - P.x, z - P.z); if (D > 210 || D < 80) return false; if (D < 120 && this.api.visible(x, w.ground(x, z) + 1, z, 4)) return false; const rx = -dz, rz = dx, off = Math.max(2.4, W / 4 + 0.6), hh = Math.atan2(-rx, -rz); let made = 0;
        for (const s of [-1, 1]) { const vx = x + rx * off * s, vz = z + rz * off * s; if (w.insideBuilding(vx, vz) || (W < 7 && made)) continue; const v = this.tr.add('police', '#f4f6f8', vx, vz, hh + (s > 0 ? 0.25 : -0.2)); v.place(0); const u = this.add(v); u.mode = 'block'; u.at = { x, z, dx, dz }; made++; const cx = vx + dx * 2.6, cz = vz + dz * 2.6; if (!w.insideBuilding(cx, cz) && this.peds.list.filter((p) => p.mode === 'duty').length < 9) { const p = this.peds.person('cop', cx, cz, Math.atan2(dx, dz), 'halt'); this.enlist(p, u); u.crew.push(p); } }
        if (!made) return false; const S = this.spikes, sx = x - dx * 13, sz = z - dz * 13; Object.assign(S, { on: true, x: sx, z: sz, ux: dx, uz: dz, w: W + 1 }); const y = w.ground(sx, sz), a = Math.atan2(-rz, rx), g1 = w.ground(sx + rx * W / 2, sz + rz * W / 2), g0 = w.ground(sx - rx * W / 2, sz - rz * W / 2); S.m.position.set(sx, Math.max(y, (g0 + g1) / 2) + 0.05, sz); S.m.rotation.set(0, a, Math.atan2(g1 - g0, W), 'YXZ'); S.base.scale.x = S.w; const M = new THREE.Matrix4(), c = Math.min(90, Math.round(S.w * 9)); for (let i = 0; i < c; i++) S.cone.setMatrixAt(i, M.makeTranslation((i / (c - 1) - 0.5) * S.w, 0.08, (i % 3 - 1) * 0.15)); S.cone.count = c; S.cone.instanceMatrix.needsUpdate = true; S.cone.computeBoundingSphere(); S.m.visible = true; return true;
      }
      far += L; prev = n; n = e.to; if (far > 220) return false;
    }
    return false;
  }
  passed(u) { const P = this.api.player, a = u.at; return !!a && (P.x - a.x) * a.dx + (P.z - a.z) * a.dz > 14 && hyp(P.x - a.x, P.z - a.z) > 14; }
  checkSpikes() { const S = this.spikes, V = this.api.player.vehicle; if (!S.on || !V || V.flat || V.lastik || V.type === 'heli') return; const dx = V.x - S.x, dz = V.z - S.z, al = dx * S.ux + dz * S.uz, sd = -dx * S.uz + dz * S.ux; if (Math.abs(al) < V.T.wb / 2 + 0.4 && Math.abs(sd) < S.w / 2 && Math.abs(V.speed) > 1.5) { V.flat = 1; this.api.popped(V); } }
  // ---------- helikopter ----------
  // vurulan helikopter: canı bitince düşüp patlar, bir süre yenisi gelmez
  hitHeli(d) { const H = this.heli; if (!H?.on) return false; H.hp = (H.hp ?? 260) - d; if (H.hp > 0) return false; H.hp = 260; const x = H.x, y = H.y, z = H.z; H.on = H.see = false; H.rest = 45; H.g.visible = H.cone.visible = H.spot.visible = false; this.tr.G.guns.explode(x, y, z, 7, false); return true; }
  makeHeli() {
    const { g, rot, red } = heliMesh('#eef1f4', '#1a3f94');
    // projektör: gerçek ışık eklenmez (gölgelendiriciler yeniden derlenmesin), saydam koni + yerde halka
    const lm = { color: '#fff6d8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }, coneG = new THREE.CylinderGeometry(0.1, 0.92, 1, 28, 6, true).translate(0, -0.5, 0), cone = new THREE.Mesh(coneG, new THREE.MeshBasicMaterial({ ...lm, opacity: 0.16, vertexColors: true, side: THREE.DoubleSide })), spot = new THREE.Mesh(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...lm, map: glowTex, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -4 })); { const y = coneG.attributes.position, c = new Float32Array(y.count * 3); for (let i = 0; i < y.count; i++) c.fill((1 + y.getY(i)) ** 1.6, i * 3, i * 3 + 3); coneG.setAttribute('color', new THREE.BufferAttribute(c, 3)); } cone.frustumCulled = false; g.visible = cone.visible = spot.visible = false; this.scene.add(g, cone, spot); return { g, rot, red, cone, spot, on: false, see: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, h: 0, t: 0, rest: 0 };
  }
  updateHeli(dt) {
    const H = this.heli, P = this.api.player, want = this.stars >= 4 && !P.under;
    if (H.rest > 0) H.rest -= dt; if (!H.on) { H.see = false; if (!want || H.rest > 0) return; const a = Math.random() * 6.283; H.on = true; H.t = 0; H.x = P.x + Math.cos(a) * 280; H.z = P.z + Math.sin(a) * 280; H.y = this.w.ground(P.x, P.z) + 75; H.vx = H.vz = 0; H.g.visible = true; }
    // 55 sn sonra yakıt için ayrılır: kaçmak için fırsat
    H.t += dt; const go = !want || H.t > 55, c = this.seen ? P : this.last, oa = this.T * 0.22, d = hyp(H.x - P.x, H.z - P.z), gx = go ? H.x + (H.x - P.x) / (d || 1) * 100 : c.x + Math.cos(oa) * 24, gz = go ? H.z + (H.z - P.z) / (d || 1) * 100 : c.z + Math.sin(oa) * 24, l = hyp(gx - H.x, gz - H.z) || 1, sp = Math.min(34, l * 0.7), k = Math.min(1, dt * 1.1);
    H.vx += ((gx - H.x) / l * sp - H.vx) * k; H.vz += ((gz - H.z) / l * sp - H.vz) * k; H.x += H.vx * dt; H.z += H.vz * dt; H.y += (this.w.ground(P.x, P.z) + 46 + (go ? 25 : 0) - H.y) * Math.min(1, dt * 0.5); const v = hyp(H.vx, H.vz); if (v > 2) H.h += angDiff(H.h, Math.atan2(-H.vx, -H.vz)) * Math.min(1, dt * 1.6);
    if (this.stars >= 5 && H.see && this.seen && !P.down) { H.fireT = (H.fireT ?? 3) - dt; if (H.fireT <= 0) { H.fireT = rnd(0.5, 1.3); this.api.fire({ x: H.x, y: H.y - 2, z: H.z, h: Math.atan2(-(P.x - H.x), -(P.z - H.z)) }, { acc: 0.75, dmg: 6, y: 0, ahead: 1.5, sound: 'tufek' }); } }
    H.see = !go && d < 75; H.g.position.set(H.x, H.y, H.z); H.g.rotation.set(-v * 0.008, H.h, 0, 'YXZ'); H.rot.rotation.y += dt * 24; H.red.visible = this.T % 1 < 0.5;
    const lit = this.night > 0.25 && !go && d < 130; H.cone.visible = H.spot.visible = lit; if (lit) { const lx = (H.lx ??= c.x) + (c.x - H.lx) * Math.min(1, dt * 3), lz = (H.lz ??= c.z) + (c.z - H.lz) * Math.min(1, dt * 3); H.lx = lx; H.lz = lz; const y = this.w.ground(lx, lz), D = new THREE.Vector3(lx - H.x, y - H.y + 1, lz - H.z), L = D.length(); H.cone.position.set(H.x, H.y - 1, H.z); H.cone.scale.set(5.5, L, 5.5); H.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), D.normalize()); H.spot.position.set(lx, y + 0.12, lz); H.spot.scale.setScalar(5.5); }
    if (go && d > 330) { H.on = false; H.rest = 38; H.g.visible = H.cone.visible = H.spot.visible = false; H.lx = H.lz = undefined; }
  }
  // ---------- kare ----------
  update(dt, night) {
    this.T += dt; this.night = night; const P = this.api.player; if (this.units.length || this.tr.sirens.length) policeFlash(this.T, night);
    if (P.vehicle?.type === 'ambulans' && P.vehicle.siren) policeFlash(this.T, night); const own = P.vehicle?.lamps && P.vehicle.siren ? P.vehicle : null; this.tr.sirens = this.units.filter((u) => u.v.siren && u.mode !== 'block' && u.mode !== 'park').map((u) => u.v); if (own) this.tr.sirens.push(own);
    for (const p of this.walkers) if (p.gone || p.mode !== 'duty') this.walkers.delete(p);
    if (!this.stars) { this.heat = Math.max(0, this.heat - dt * 0.012); for (const u of [...this.units]) this.updateUnit(u, dt); this.updateHeli(dt); this.checkSpikes(); return; }
    this.seeT -= dt; if (this.seeT <= 0) { this.seeT = 0.25; this.look(); }
    if (this.seen) this.lost = 0; else { this.lost += dt; if (this.lost > this.limit) return this.clear(true); }
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = this.active() < Math.min(this.max, this.stars) ? 1.2 : 3; if (this.active() < Math.min(this.max, this.stars)) { if (this.spawnUnit()) this.spawnT = rnd(2, 4); } }
    this.hold = null; for (const u of [...this.units]) this.updateUnit(u, dt); this.updateHeli(dt); this.checkSpikes();
    this.blockT -= dt; if (this.blockT <= 0) { this.blockT = 1.5; const V = P.vehicle; if (this.stars >= 3 && V && hyp(V.vx, V.vz) > 9 && !this.units.some((u) => u.mode === 'block')) { if (this.roadblock()) this.blockT = rnd(28, 45) - this.stars * 3; } }
    this.sayT -= dt; if (this.sayT <= 0) { this.sayT = rnd(4, 7.5); const H = this.heli; if (H.see && this.seen && Math.random() < 0.3) return this.shout(Object.assign(this.hv ??= { act: 'c2', mega: true, look: { sy: 1 }, an: { name: '' } }, { x: H.x, y: H.y, z: H.z, say: 0 }), 'air'); const c = this.peds.list.filter((p) => p.mode === 'duty' && p.duty === 'chase' && p.knock <= 0 && hyp(p.x - P.x, p.z - P.z) < 34), u = this.units.filter((q) => q.mode === 'chase' && q.d < 45); if (this.seen && c.length) this.shout(pick(c), Math.random() < 0.4 ? 'stop' : 'chase'); else if (this.seen && u.length) { this.shout(pick(u).vp, P.vehicle ? 'car' : 'stop'); if (Math.random() < 0.4) this.api.sfx('telsiz', { vol: 0.12 }); } else if (!this.seen && c.length && this.lost > 3) this.shout(pick(c), 'lost'); }
  }
  // kişilerin güncellemesinden sonra çağrılır: polis elini uzatacak kadar yakınsa yakalanma dolar
  after(dt) {
    if (!this.stars || this.busy) return; const V = this.api.player.vehicle, need = V ? 1.5 : 0.75; if (this.hold && !(this.lethal && this.api.hot())) this.grab += dt; else this.grab = Math.max(0, this.grab - dt * 1.5); if (this.grab < need) return;
    this.busy = true; this.grab = 0; this.shoutNow(this.hold, 'bust'); this.api.bust(this.hold);
  }
  shoutNow(p, k) { if (p) { p.say = 0; this.shout(p, k); } }
  // metrodayken: sokaktaki polis kalkar, arama daha çabuk biter
  under(dt) { if (this.units.length || this.walkers.size || this.heli?.on) this.reset(true); if (!this.stars) return; this.seen = false; this.lost += dt * 1.5; if (this.lost > this.limit) this.clear(true); }
  clear(escaped) { const n = this.stars; this.stars = 0; this.heat = 0; this.seen = false; this.lost = 0; this.grab = 0; this.spikes.on = false; this.spikes.m.visible = false; for (const u of [...this.units]) { if (u.mode === 'chase') this.dismiss(u); else { u.v.setSiren(false); if (u.mode === 'block') { u.mode = 'park'; u.t = 0; } u.wait = 1; } } this.api.clear(escaped, n); }
  // hepsini hemen kaldır (ışınlanma, metro, karakol)
  reset(keep) { for (const p of [...this.peds.list]) if (p.mode === 'duty') this.peds.drop(p); this.walkers.clear(); for (const u of [...this.units]) { u.crew = []; this.remove(u); } this.tr.sirens = []; if (this.heli) { this.heli.on = this.heli.see = false; this.heli.rest = keep ? 12 : 0; this.heli.g.visible = this.heli.cone.visible = this.heli.spot.visible = false; } this.spikes.on = false; this.spikes.m.visible = false; this.hold = null; this.grab = 0; if (!keep) { this.stars = 0; this.heat = 0; this.lost = 0; this.seen = false; this.busy = false; } this.spawnT = 4; }
}
