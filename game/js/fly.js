// Hava: kullanılabilir helikopter, serbest düşüş ve paraşüt.
import * as THREE from 'three';
import { clamp } from './world.js';
import { heliMesh } from './police.js';

const hyp = Math.hypot, TH = { L: 9, W: 2.6, H: 2.9, wb: 2.4, wr: 0.2, mass: 1800, power: 9, top: 46 };
// Vehicle ile aynı alanları taşır: binme, hasar, harita ve kamera kodu ikisini ayırt etmez
export class Heli {
  constructor(sys, x, z, heading, main = '#d8432f', trim = '#23272e') {
    this.sys = sys; this.type = 'heli'; this.T = TH; const h = heliMesh(main, trim); this.mesh = h.g; this.rot = h.rot; this.red = h.red; sys.scene.add(this.mesh); this.mesh.traverse((m) => { if (m.isMesh && m.geometry.type !== 'CircleGeometry') m.castShadow = true; }); this.disc = this.rot.children[2]; this.disc.visible = false;
    this.x = x; this.z = z; this.y = sys.w.ground(x, z); this.heading = heading; this.vx = this.vy = this.vz = this.speed = 0; this.pitch = this.roll = 0; this.rpm = 0; this.hp = 100; this.ai = null; this.parked = 'heli'; this.color = main; this.damage = 0; this.steer = 0; this.pull = 0; this.flat = 0; this.siren = false; this.player = false; this.wheels = []; this.land = true; this.place(0);
  }
  fwd() { return [-Math.sin(this.heading), -Math.cos(this.heading)]; }
  setSiren() {} lod(d) { this.mesh.visible = d < 900; }
  char(m) { this.mesh.traverse((q) => { if (q.isMesh) q.material = m; }); this.rot.visible = false; }
  floor() { const w = this.sys.w, g = w.ground(this.x, this.z, this.y + 1), b = w.insideBuilding(this.x, this.z); return b && this.y > b.top - 1.2 ? Math.max(g, b.top) : g; }
  // boş helikopter: yerdeyse durur, havadaysa düşer
  place(dt) {
    if (!this.player && dt > 0) { this.rpm = Math.max(0, this.rpm - dt * 0.35); const f = this.floor(); if (this.y > f + 0.05) { this.vy -= 7 * dt; this.y += this.vy * dt; this.heading += dt * 1.6; this.roll += (0.35 - this.roll) * dt; if (this.y <= f) { this.y = f; this.roll = 0.2; this.vx = this.vz = 0; if (this.vy < -7) this.sys.G?.damage.hurt(this, 200, this.byMe); this.vy = 0; } } else { this.y = f; this.vy = 0; this.vx = this.vz = this.speed = 0; } }
    this.rot.rotation.y += dt * 26 * this.rpm; this.disc.visible = this.rpm > 0.4; this.mesh.position.set(this.x, this.y + 1.62, this.z); this.mesh.rotation.set(this.pitch, this.heading, this.roll, 'YXZ');
  }
  drive(dt, f, s, up, collide) {
    const w = this.sys.w, fl = this.floor(), alt = this.y - fl; this.rpm = Math.min(1, this.rpm + dt * 0.45); this.land = alt < 0.08; const lift = clamp((this.rpm - 0.7) / 0.3, 0, 1); let [fx, fz] = this.fwd();
    if (this.land && up <= 0) { this.vx *= Math.exp(-dt * 5); this.vz *= Math.exp(-dt * 5); this.vy = 0; f = 0; s *= 0.2; }
    this.yawv = (this.yawv || 0) + (s * (1.35 - Math.min(0.6, Math.abs(this.speed) / 60)) - (this.yawv || 0)) * Math.min(1, dt * 3.5); this.heading -= this.yawv * dt * lift; const acc = f * 12.5 * lift; this.vx += (fx * acc - this.vx * 0.3) * dt; this.vz += (fz * acc - this.vz * 0.3) * dt;
    const rx = -fz, rz = fx; let fw = this.vx * fx + this.vz * fz, la = this.vx * rx + this.vz * rz; la *= Math.exp(-dt * 0.9); this.vx = fx * fw + rx * la; this.vz = fz * fw + rz * la; this.speed = fw;
    const vt = up * (up > 0 ? 9.5 : 8) * lift, hi = clamp((w.ground(this.x, this.z) + 330 - this.y) / 25, 0, 1); this.vy += ((vt > 0 ? vt * hi : vt) - this.vy) * Math.min(1, dt * 2.2); if (lift < 1) this.vy = Math.min(this.vy, 0) - (this.land ? 0 : 3 * dt);
    const sp = hyp(this.vx, this.vz); this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; let hurt = 0; const hit = collide(this); if (hit) { const vn = this.vx * hit.nx + this.vz * hit.nz; if (vn < 0) { hurt = Math.max(0, -vn - 5) * 5; this.vx -= vn * hit.nx * 1.5; this.vz -= vn * hit.nz * 1.5; } this.lastHit = -vn; } else this.lastHit = 0;
    const g = this.floor(); if (this.y <= g) { if (this.vy < -5) hurt += (-this.vy - 5) * 14; if (sp > 9) hurt += (sp - 9) * 3; if (this.y < g - 1.5 && sp > 6) hurt += 30; this.y = g; this.vy = 0; if (sp > 3) { this.vx *= 0.85; this.vz *= 0.85; } }
    const k = Math.min(1, dt * 3), air = this.land ? 0 : 1; this.pitch += ((-f * 0.2 - clamp(fw / 46, -0.5, 1) * 0.16) * air - this.pitch) * k; this.roll += (-this.yawv * 0.26 * air * Math.min(1, 0.3 + sp / 20) - this.roll) * k; this.place(dt); return hurt;
  }
  remove() { this.mesh.removeFromParent(); this.mesh.traverse((m) => { if (m.isMesh) m.geometry.dispose(); }); const a = this.sys.list, i = a.indexOf(this); if (i >= 0) a.splice(i, 1); this.gone = true; }
}

// ---------------------------------------------------------------- paraşüt
export function chute() {
  const g = new THREE.Group(), seg = 9, P = [], C = [], cols = ['#e23b2e', '#ffffff', '#f2b705'].map((c) => new THREE.Color(c)), pt = (u, v) => { const a = (u - 0.5) * 2.2, r = 2.9; return [Math.sin(a) * r, Math.cos(a) * r - 0.4 + Math.sin(v * Math.PI) * 0.16, (v - 0.45) * 2.1]; };
  for (let i = 0; i < seg; i++) { const a = pt(i / seg, 0), b = pt((i + 1) / seg, 0), m0 = pt(i / seg, 0.5), m1 = pt((i + 1) / seg, 0.5), c = pt((i + 1) / seg, 1), d = pt(i / seg, 1), col = cols[i % 3]; for (const q of [a, b, m1, a, m1, m0, m0, m1, c, m0, c, d]) { P.push(...q); C.push(col.r, col.g, col.b); } }
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); q.computeVertexNormals(); const m = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })); m.castShadow = true; g.add(m);
  const L = []; for (let i = 0; i <= seg; i += 1.5) for (const v of [0, 1]) { const p = pt(i / seg, v), s = p[0] < 0 ? -1 : 1; L.push(...p, s * 0.24, -1.45, 0); } const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); g.add(new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: '#2a2a2a', transparent: true, opacity: 0.7 }))); g.position.y = 3.3; g.visible = false; return g;
}
/** Düşüşün bir karesi. P.sky = { t, k (açılma 0..1), open } — yere değince iniş hızını döndürür, havadayken 0 */
export function skydive(P, dt, f, s, floor) {
  const S = P.sky; S.t += dt; if (S.open) S.k = Math.min(1, S.k + dt * 1.4); const vt = S.k > 0.3 ? -4.4 + f * -1.2 : -40, turn = S.open ? 1.3 : 1.9; P.heading -= s * turn * dt; const [fx, fz] = [-Math.sin(P.heading), -Math.cos(P.heading)], sp = S.open ? 7.5 + f * 3 : 4 + f * 9;
  P.vy += (P.vy < vt ? (vt - P.vy) * Math.min(1, dt * 3.4 * S.k + dt * 0.4) : -9.81 * dt * (1 - (P.vy / vt) ** 2)); S.vx += (fx * sp - S.vx) * Math.min(1, dt * 1.6); S.vz += (fz * sp - S.vz) * Math.min(1, dt * 1.6); P.x += S.vx * dt; P.z += S.vz * dt; P.y += P.vy * dt; P.speed = hyp(S.vx, S.vz); const g = floor(P.x, P.z, P.y); if (P.y <= g) { P.y = g; const v = -P.vy; P.vy = 0; return Math.max(0.1, v); } return 0;
}
