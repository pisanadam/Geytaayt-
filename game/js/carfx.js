// Araç hasarı: ezilme, duman, yangın, patlama, lastik ve onarım. Can 100'den başlar.
import * as THREE from 'three';
import { clamp } from './world.js';

const rnd = (a, b) => a + Math.random() * (b - a), hyp = Math.hypot;
const char = new THREE.MeshStandardMaterial({ color: '#17150f', roughness: 0.95, metalness: 0.2 }), crack = new THREE.MeshPhysicalMaterial({ color: '#2b3338', roughness: 0.55, metalness: 0.1, transparent: true, opacity: 0.8 });
export class Damage {
  constructor(G) { this.G = G; this.t = 0; }
  bullet(v, dmg, h, mine) {
    if (v.wreck) return; const G = this.G; if (h.wheel && !v.flat && !v.lastik && v.type !== 'heli') { v.flat = 1; G.snd.at('patlak', h.x, h.z, { vol: 0.9, ref: 10 }); } if (Math.abs(h.lz || 0) < v.T.L * 0.3 && h.y > v.y + 0.9 && !v.crackd && v.parts?.glass) { v.crackd = true; v.parts.glass.material = crack; G.fx.glass(h.x, h.y, h.z); G.snd.at('cam', h.x, h.z, { vol: 0.8, ref: 9 }); }
    this.hurt(v, dmg * (v.type === 'bus' ? 0.09 : v.T.two ? 0.3 : 0.16), mine); if (mine && v.unit) G.police.crime('tampon', v.x, v.z); else if (mine && (v.ai || v.type === 'police')) G.police.crime('silah', v.x, v.z);
    if (v.ai && !v.out && !v.unit) this.panic(v, mine);
  }
  // sürücü ya gaza basar ya inip kaçar
  panic(v, mine) { if (v.scared) return; v.scared = true; const G = this.G; if (v.rider) return G.dismount(v, 'jump'); if (Math.random() < 0.45 || v.speed < 2) this.bail(v); else { v.ai.cruise = 26; } if (mine) v.crashT = 0; }
  // sürücü arabayı bırakıp kaçar
  bail(v) { if (!v.ai || v.out || v.bailed) return; const G = this.G, [fx, fz] = v.fwd(), o = v.T.W / 2 + 0.7, s = G.w.insideBuilding(v.x + fz * o, v.z - fx * o) ? -1 : 1, p = G.peds.person(Math.random() < 0.7 ? 'man' : 'woman', v.x + fz * o * s, v.z - fx * o * s, v.heading, 'run'); v.bailed = true; v.vx = fx * v.speed * 0.5; v.vz = fz * v.speed * 0.5; v.ai = null; v.speed *= 0.5; G.snd.at('door_o', v.x, v.z, { vol: 0.7 }); G.peds.run(p, v.x, v.z, 7, true); return p; }
  hurt(v, n, mine) {
    if (v.wreck || !(n > 0) || v.god) return; n *= Math.pow(0.78, v.zirh | 0); v.hp = (v.hp ?? 100) - n; if (mine) v.byMe = true; if (v.hp <= 0 && !(v.burn > 0)) { v.hp = 0; v.burn = n > 55 ? 0.05 : rnd(4.5, 6.5); const G = this.G; if (v.rider) G.dismount(v, 'jump'); else this.bail(v); if (v === G.player.vehicle && v.burn > 1) G.toast(v.type === 'heli' ? 'HELİKOPTER YANIYOR, ATLA!' : 'ARAÇ YANIYOR, İN!', 2.4); }
  }
  // çarpışma: hız (m/s) ve çarpma yönü (dünya)
  crash(v, hit, nx, nz) {
    if (v.wreck || hit < 4) return; const [fx, fz] = v.fwd(), lx = nx * -fz + nz * fx, lz = nx * fx + nz * fz; this.dent(v, -Math.sign(lx) * Math.min(1, Math.abs(lx) * 1.3) * v.T.W / 2, -Math.sign(lz) * Math.min(1, Math.abs(lz) * 1.3) * v.T.L / 2, clamp((hit - 4) / 20, 0.1, 0.75));
    this.hurt(v, (hit - 4) * (v.T.two ? 1.6 : 1.15), v === this.G.player.vehicle); if (hit > 9) { this.G.fx.sparks(v.x + fx * lz * -v.T.L / 2, v.y + 0.6, v.z + fz * lz * -v.T.L / 2, 6, 5); if (!v.crackd && v.parts?.glass && Math.random() < 0.5) { v.crackd = true; v.parts.glass.material = crack; this.G.fx.glass(v.x, v.y + 1.2, v.z); this.G.snd.at('cam', v.x, v.z, { vol: 0.8 }); } }
  }
  // gövde ağı yalnız bu araç için kopyalanır, çarpan köşe içeri çöker. (lx sağa, lz öne)
  dent(v, lx, lz, k) {
    if (!v.parts || v.type === 'heli' || v.T.two) return; for (const key of ['body', 'trim', 'glass']) {
      const m = v.parts[key]; if (!m) continue; if (!m.own) { m.own = true; m.geo0 = m.geometry; m.geometry = m.geometry.clone(); } const p = m.geometry.attributes.position, z0 = -lz, cy = v.T.H * 0.4; let any = false;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = hyp((x - lx) * 0.8, (y - cy) * 0.5, z - z0), f = Math.max(0, 1 - d / 1.35); if (f <= 0) continue; any = true; const n = Math.sin(x * 9.1 + y * 7.3) * Math.cos(z * 8.7 + y * 5.1); p.setXYZ(i, x * (1 - f * k * 0.22) + n * f * k * 0.08, y - f * k * (0.14 + n * 0.3), z - Math.sign(z0) * f * k * (0.72 + n * 0.45) * Math.min(1, Math.abs(z0) / 1.2)); }
      if (any) { p.needsUpdate = true; if (key === 'body') m.geometry.computeVertexNormals(); }
    }
  }
  repair(v) { v.hp = 100; v.flat = 0; v.burn = 0; v.damage = 0; v.crackd = false; v.byMe = false; if (!v.parts) return; const g = v.sys.glassMat; for (const k of ['body', 'trim', 'glass']) { const m = v.parts[k]; if (m.own) { m.geometry.dispose(); m.geometry = m.geo0; m.own = false; } } if (g) v.parts.glass.material = g; }
  explode(v) {
    const G = this.G, P = G.player; if (v.wreck) return; v.wreck = true; v.burn = 0; v.hp = 0; v.flat = 1; const inside = P.vehicle === v; if (inside) { G.leave(true); } if (v.rider) G.dismount(v, 'fall'); if (v.unit || v.type === 'police') { if (v.byMe) G.police.crime('polisaraba', v.x, v.z); }
    G.guns.explode(v.x, v.y + 0.7, v.z, v.type === 'bus' ? 8 : v.T.two ? 4.5 : 6.5, !!v.byMe, v); if (inside) G.wound(999, 'patlama'); this.charred(v); v.ai = null; v.setSiren(false); v.y += 0.25; v.vy = v.T.two ? 6 : 4.2; v.tumble = rnd(-0.5, 0.5); v.smk = 26; if (v.byMe) G.stat('patlatilan');
    const w = G.traffic.list.filter((q) => q.wreck); if (w.length > 7) { const o = w.sort((a, b) => hyp(b.x - P.x, b.z - P.z) - hyp(a.x - P.x, a.z - P.z))[0]; if (hyp(o.x - P.x, o.z - P.z) > 45) o.remove(); }
  }
  charred(v) { if (v.parts) { const q = v.parts; q.body.material = q.trim.material = char; q.glass.visible = q.head.visible = q.tail.visible = q.plate.visible = false; v._lod = -9; for (const m of v.wheelMeshes) m.material = char; } else v.char?.(char); }
  update(dt) {
    const G = this.G, fx = G.fx, P = G.player; this.t += dt;
    for (const v of [...G.traffic.list]) {
      const hp = v.hp ?? 100; if (hp > 45 && !(v.smk > 0) && !v.wreck) continue; const d = hyp(v.x - P.x, v.z - P.z); if (d > 170) { if (v.burn > 0) { v.burn -= dt; if (v.burn <= 0) this.explode(v); } continue; }
      const [ax, az] = v.fwd(), e = v.T.two ? 0 : v.type === 'heli' ? -1 : v.T.L * 0.36, x = v.x + ax * e, z = v.z + az * e, y = v.y + (v.type === 'heli' ? 2.6 : v.T.two ? 0.6 : 1.0);
      if (v.wreck) { if (v.smk > 0) { v.smk -= dt; v.fe = (v.fe || 0) - dt; if (v.fe <= 0) { v.fe = 0.07; if (v.smk > 9) fx.fire(v.x + rnd(-0.5, 0.5), v.y + 0.9, v.z + rnd(-0.5, 0.5), 1.1); else fx.smoke(v.x, v.y + 1, v.z, 1.4, 0.09, 2); } } continue; }
      v.fe = (v.fe || 0) - dt; if (v.fe <= 0) { v.fe = hp <= 0 ? 0.05 : hp < 25 ? 0.09 : 0.16; if (v.burn > 0) fx.fire(x, y, z, 0.9); else fx.smoke(x, y, z, hp < 25 ? 1.1 : 0.7, hp < 25 ? 0.12 : 0.62, 1.6); }
      if (v.burn > 0) { v.burn -= dt; if (v.burn <= 0) this.explode(v); }
    }
  }
}
