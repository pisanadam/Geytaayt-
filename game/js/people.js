// Tek kişilik canlı karakterler: oyuncu, görev verenler, metro yolcuları. Duruş her karede hesaplanır (motion.js);
// yürüyüş hıza göre değişir, ayaklar yokuşa basar, geçişler yumuşatılır.
import * as THREE from 'three';
import { BODY, personMesh, blobMat } from './body.js';
import { gait, stride, stand, rideBike, arm, leg, fist, look, zero, STYLES, ss, cl, mix } from './motion.js';
import { makeLook, CLIPS } from './human.js';

export { blobMat };
export const PCFG = { blob: false };
const blobGeo = new THREE.PlaneGeometry(1.05, 0.95).rotateX(-Math.PI / 2), Q = () => BODY.bones.map(() => new THREE.Quaternion());
const HERO = { rig: 'M', parts: ['t_mont', 'b_kot', 'h_0', 's_short01'], face: 0, beard: 0.3, stache: 0.3 };

/** opt: { seed, kind, female, hero, skin, hair, top, bottom, shoe, height, lod, blob } */
export function makePerson(opt = {}) {
  const seed = opt.seed ?? Math.random(); let L, sy = 1, sx = 1;
  if (opt.hero) { L = { acc: '#333333', ...HERO, ...opt }; sy = (opt.height || 1.78) / BODY.rigs[L.rig].tall; sx = sy * (opt.wide || 1); }
  else if (opt.look) { L = { ...opt.look }; sx = sy = opt.look.sy || 1; } else { const k = makeLook(seed, opt.kind || ((opt.female ?? seed * 7 % 1 < 0.5) ? (seed * 13 % 1 < 0.16 ? 'granny' : 'woman') : seed * 13 % 1 < 0.18 ? 'elder' : 'man')); L = { ...k, ...k.C }; sx = k.sx; sy = k.sy; }
  const { mesh, bones, R } = personMesh(L, { lod: opt.lod || 0, morph: !!(opt.hero || opt.look) }), grp = new THREE.Group(); grp.add(mesh); mesh.scale.set(sx, sy, sx);
  grp.userData = { bones, R, st: STYLES[L.rig], s: sy, female: L.rig === 'W' || L.rig === 'G', phase: Math.random(), v: 0, r: 0, t: Math.random() * 9, idle: 'idle', idleT: 0, A: { q: Q(), p: new THREE.Vector3() }, B: { q: Q(), p: new THREE.Vector3() }, k: 0, kd: 5, mode: 'walk', yo: 0, yr: 0, h0: null, land: 0, guard: 0, blink: 2, talk: 0 };
  R.k_ ??= L.rig; R.seat ??= L.rig === 'K' ? 0.46 : 0.45;
  if (opt.blob ?? PCFG.blob) { const b = new THREE.Mesh(blobGeo, blobMat()); b.position.y = 0.035; b.renderOrder = 1; grp.add(b); }
  return grp;
}
export function disposePerson(p) { p.removeFromParent(); const m = p.children[0]; m.geometry.dispose(); m.material.dispose(); m.skeleton.dispose(); }

const N = () => BODY.bones, save = (b, s) => { N().forEach((n, i) => s.q[i].copy(b[n].quaternion)); s.p.copy(b.hips.position); };
// k: 0 → duruş aynen kalır, 1 → s'ye döner
const blend = (b, s, k) => { if (k <= 0.001) return; N().forEach((n, i) => b[n].quaternion.slerp(s.q[i], k)); b.hips.position.lerp(s.p, k); };
// mod değişince o anki duruştan yumuşakça ayrıl
const cross = (u, key, secs) => { if (u.mode === key) return; u.mode = key; save(u.bones, u.A); u.k = 1; u.kd = 1 / secs; };
const clip = (u, name, t) => CLIPS[name][2](u.bones, u.R, t, u.st), IDLES = ['idle', 'cepte', 'belde', 'listen'];

/** v: m/s; mode: 'walk' | 'sit' | 'air'; env: { g(x, z) → yer yüksekliği, vy, talk } */
export function animate(p, dt, v, mode = 'walk', env = null) {
  const u = p.userData, { bones: b, R, st } = u, mesh = p.children[0]; u.t += dt;
  if (mode === 'sit') { zero(b, R); u.k = 0; u.mode = 'sit'; clip(u, 'sit', u.t / 8 % 1); return; }
  u.v += (v / u.s - u.v) * (1 - Math.exp(-dt * 14)); if (Math.abs(u.v) < 0.01) u.v = 0; const V = u.v, run = V > (u.run ? 2.25 : 2.6); u.run = run; u.r += cl((run ? 1 : 0) - u.r, -dt * 4.5, dt * 4.5);
  // dönüş hızı: gövde virajın içine yatar, baş önce döner
  const h = p.rotation.y; let dh = u.h0 === null ? 0 : h - u.h0; u.h0 = h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); u.yr += ((dt > 1e-4 ? cl(dh / dt, -7, 7) : 0) - u.yr) * (1 - Math.exp(-dt * 8));
  // ayakların bastığı yer; gövdenin yüksekliği basamakta birden sıçramaz
  let ground = null, up = 0; const w = ss(0.08, 0.9, V), air = mode === 'air';
  if (env?.g && dt > 0) {
    ground = u.gr ??= footing(p); ground.g = env.g; ground.c = Math.cos(h); ground.s = Math.sin(h); const dy = env.y - (u.y0 ?? env.y); if (!air && Math.abs(dy) > 0.04 + V * dt * 0.6 && Math.abs(dy) < 0.7) u.yo -= dy; u.y0 = env.y; u.yo *= Math.exp(-dt * 11); mesh.position.y = u.yo; ground.y = env.y + u.yo;
    ground.d += (Math.min(0, ground.L.y, ground.R.y) * 0.92 - ground.d) * (1 - Math.exp(-dt * 14)); up = (ground.L.p + ground.R.p) / 2;
  }
  // geçişler: son görünen duruştan ayrıl
  const act = air ? 'air' : mode === 'down' ? 'down' : u.guard > 0 && V < 0.6 ? 'guard' : 'walk'; cross(u, act, air ? 0.12 : 0.22);
  if (act === 'walk' && u.idleT > 11) { u.idleT = 0; const n = IDLES[Math.floor(Math.random() * (u.female ? 1 : IDLES.length))]; if (n !== u.idle) { u.mode = ''; cross(u, 'walk', 0.7); u.idle = n; } }
  zero(b, R);
  if (act === 'down') clip(u, 'yerde', u.t / 4 % 1);
  else if (air) { // zıplama: yükselirken dizler toplanır, düşerken bacaklar yere uzanır
    const f = cl((env?.vy || 0) / 4.8, -1.2, 1), t = ss(-0.9, 0.6, f), S = R.stand / 1.01; stand(b, R, { lean: 0.1 + 0.08 * t, y: 0.02, heel: { L: -0.3, R: -0.5 } }); const lift = 0.1 + 0.22 * t; tuck(b, R, S, lift, t, V); for (const s of ['L', 'R']) arm(b, R, s, (s === 'L' ? -1 : 1) * (0.36 + 0.06 * t), 1.12 + 0.2 * t, s === 'L' ? -0.24 : 0.02, 0.9, -0.4, 0.5); u.air = 1;
  } else {
    if (u.air) { u.air = 0; u.land = env?.land ?? 0.6; }
    const S = mix(stride(R, Math.max(V, 0.3), 0), stride(R, Math.max(V, 1.5), 1), u.r); u.phase = (u.phase + dt * V / S * (env?.rev ? -1 : 1) + 1) % 1;
    if (u.mode === 'guard') { clip(u, 'guard', u.t / 1.1 % 1); u.idleT = 0; }
    else {
      if (w < 0.999) { // boş duruş: arada başka bir rahat duruşa geçer
        u.idleT = V > 0.1 ? 0 : u.idleT + dt; if (V > 0.6) u.idle = 'idle';
        clip(u, u.idle, u.t / CLIPS[u.idle][1] % 1); if (ground) { b.hips.position.y += ground.d; lift(b, R, ground); } if (w > 0) save(b, u.B);
      }
      if (w > 0) { zero(b, R); const st2 = Math.abs(up) > 0.02 ? { ...st, lean: st.lean + cl(up, -0.25, 0.3) * 0.35 } : st; gait(b, R, u.phase, Math.max(V, 0.25), u.r, st2, 1, ground); if (w < 0.999) blend(b, u.B, 1 - w); }
    }
    if (u.land > 0) { u.land = Math.max(0, u.land - dt * 2.6); const k = Math.sin(Math.min(1, u.land) * Math.PI * 0.5) ** 2 * 0.17; crouch(b, R, k); }
  }
  if (u.guard > 0) u.guard -= dt; if (u.k > 0) { u.k = Math.max(0, u.k - dt * u.kd); blend(b, u.A, u.k * u.k * (3 - 2 * u.k)); }
  if (V > 0.3 || Math.abs(u.yr) > 0.3) look(b, cl(u.yr * 0.1, -0.5, 0.5), 0); mesh.rotation.z = cl(u.yr * V * 0.012, -0.2, 0.2);
  const m = mesh.morphTargetInfluences; if (m) { u.blink -= dt; if (u.blink < 0) u.blink = 2 + Math.random() * 3.5; m[0] = u.blink < 0.15 ? Math.sin(u.blink / 0.15 * Math.PI) : 0; u.talk = Math.max(0, u.talk - dt); const j = u.talk > 0 && u.lip ? u.lip() : -1; m[1] = u.talk > 0 ? 0.6 * (j >= 0 ? j : Math.abs(Math.sin(u.t * 13) * Math.sin(u.t * 5.1))) : 0; }
}
const q0 = new THREE.Quaternion(), V1 = new THREE.Vector3();
function tuck(b, R, S, y, t, V) { const f = R.foot.h, r = V > 1.5 ? 1 : 0.45; leg(b, R, 'L', -0.09 * S, f + y, (-0.24 * r * t - 0.02) * S, -0.25, 0.15, 0.1); leg(b, R, 'R', 0.09 * S, f + y * 0.7, (0.3 * r * t + 0.02) * S, -0.7 * r - 0.15, 0.3, 0.1); }
// bacaklar bulundukları yerde kalıp gövde k kadar çöker (iniş, yumruk)
function crouch(b, R, k) {
  if (k < 0.002) return; b.hips.updateMatrixWorld(true); const at = {}; const inv = b.hips.parent.matrixWorld; for (const s of ['L', 'R']) { at[s] = V1.setFromMatrixPosition(b['ft' + s].matrixWorld).applyMatrix4(M0.copy(inv).invert()).clone(); at[s + 'q'] = footPitch(b, s); }
  b.hips.position.y -= k; b.hips.rotation.x -= k * 1.2; b.chest.rotation.x -= k * 1.1; b.neck.rotation.x += k * 1.2; for (const s of ['L', 'R']) leg(b, R, s, at[s].x, at[s].y, at[s].z, at[s + 'q'], b['to' + s].rotation.x, 0.1);
}
const M0 = new THREE.Matrix4(), e0 = new THREE.Euler();
const footPitch = (b, s) => { q0.copy(b.hips.quaternion).multiply(b['th' + s].quaternion).multiply(b['sh' + s].quaternion).multiply(b['ft' + s].quaternion); return e0.setFromQuaternion(q0, 'YXZ').x; };
// dururken ayakları eğimli yere oturt
function lift(b, R, g) { b.hips.updateMatrixWorld(true); M0.copy(b.hips.parent.matrixWorld).invert(); for (const s of ['L', 'R']) { V1.setFromMatrixPosition(b['ft' + s].matrixWorld).applyMatrix4(M0); const { x, y, z } = V1, e = g.at(s, x, z); leg(b, R, s, x, y + e.y, z, footPitch(b, s) + e.p, 0, 0.2); } }
// ayağın (karakter uzayında x, z) altındaki yer: gövdeye göre yükseklik ve ileri eğim
function footing(p) {
  const s = p.userData.s, o = { L: { y: 0, p: 0 }, R: { y: 0, p: 0 }, d: 0, g: null, c: 1, s: 0, y: 0, at(f, x, z) { const e = o[f], X = p.position.x + (x * o.c + z * o.s) * s, Z = p.position.z + (z * o.c - x * o.s) * s, a = o.g(X + o.s * 0.08, Z + o.c * 0.08), b = o.g(X - o.s * 0.12, Z - o.c * 0.12); e.y = cl((a * 0.6 + b * 0.4 - o.y) / s, -0.32, 0.32); e.p = cl(Math.atan2(b - a, 0.2), -0.45, 0.45); return e; } }; return o;
}

// yumruk (k: 0 gard → 1 kol uzanmış); animate'ten sonra çağrılır
export function punchPose(p, k, side) {
  const u = p.userData, { bones: b, R } = u, A = side ? 'R' : 'L', B = side ? 'L' : 'R', g = side ? 1 : -1; u.guard = 1.5; const w = ss(0, 0.8, k); if (u.v < 0.6) crouch(b, R, 0.03 * k);
  b.spine.rotation.y += g * 0.3 * k; b.chest.rotation.y += g * 0.45 * k; b.chest.rotation.x -= 0.1 * k; b.neck.rotation.y -= g * 0.4 * k; b.head.rotation.y -= g * 0.3 * k; save(b, u.B);
  arm(b, R, A, g * (0.12 - 0.1 * k), 1.38 + 0.07 * k, -0.2 - 0.42 * k, 0.8, -0.8, 0.1, 1, 0, 1.2 * k, 0); arm(b, R, B, -g * 0.1, 1.42, -0.24, 0.7, -1, 0, 1, 0, 0.4, 0); fist(b, 'L', 1); fist(b, 'R', 1); blend(b, u.B, 1 - w);
}
/** teslim: eller yukarı */
export function handsUp(p) { const u = p.userData, { bones: b, R } = u; u.hu = Math.min(1, (u.hu || 0) + 0.09); save(b, u.B); for (const s of ['L', 'R']) arm(b, R, s, (s === 'L' ? -1 : 1) * 0.3, 1.74, -0.1, 1, -0.2, 0.05, 1, 0, 0.3, 0); blend(b, u.B, 1 - ss(0, 1, u.hu)); }

// ---------------------------------------------------------------- silah, eğilme, motosiklet, paraşüt (animate'ten sonra çağrılır)
export function crouchPose(p, k) { const u = p.userData; if (k > 0.01) crouch(u.bones, u.R, 0.34 * k * u.R.stand); }
/** o: { k: kaldırma 0..1, pitch, tw: nişanın gövdeye göre yönü (sola +), hold, rec: geri tepme, rel: doldurma 0..1 }. Dönen: namlunun [pitch, yaw]'ı (gövde uzayında) ya da null */
export function gunPose(p, o) {
  const { bones: b, R } = p.userData, k = ss(0, 1, o.k), H = o.hold, tw = o.tw, rf = H === 'rifle' || H === 'rpg', long = rf ? 1 : 0; if (!long && k < 0.01) { fist(b, 'R', 1); return null; }
  save(b, p.userData.B); const pt = mix(-0.42 * long, o.pitch, k) + (o.rec || 0) * 0.05, yw = mix(0.85 * long, tw, k), off = rf ? -0.42 * k : -0.12 * k, c = Math.cos(yw), s = Math.sin(yw), cp = Math.cos(pt), sp = Math.sin(pt), a = [-s * cp, sp, -c * cp], r = [c, 0, -s], T = tw * k;
  b.spine.rotation.y += T * 0.42 + off * 0.5; b.chest.rotation.y += T * 0.45 + off * 0.5; b.chest.rotation.x += o.pitch * 0.2 * k; look(b, (T * 0.13 - off) * 1.05, o.pitch * 0.62 * k - 0.08 * long * k, rf ? -0.12 * k : 0);
  const back = (o.rec || 0) * 0.035, crx = b.hips.position.y - R.stand, S = [b.hips.position.x * 0.8 + a[0] * -back, 1.44 + crx / R.k + sp * 0.02, b.hips.position.z - R.L.hips.z + a[2] * -back], at = (f, q, y) => [S[0] + a[0] * f + r[0] * q, S[1] + a[1] * f + y, S[2] + a[2] * f + r[2] * q];
  let g, l; if (H === 'pistol') { g = at(0.47, 0.035, -0.02); l = at(0.45, -0.035, -0.065); } else if (H === 'ball') { g = at(-0.12, 0.28, 0.2); l = at(0.38, -0.12, 0.02); } else if (H === 'rpg') { g = at(0.2, 0.17, -0.03); l = at(0.4, 0.13, -0.05); } else { g = at(0.215, 0.125, -0.07); l = at(0.54, 0.06, -0.07); }
  if (long && k < 1) { const lg = [0.14, 1.07, -0.19], ll = [-0.09, 0.945, -0.41]; for (let i = 0; i < 3; i++) { g[i] = mix(lg[i], g[i], k); l[i] = mix(ll[i], l[i], k); } }
  if (o.rel > 0) { const q = Math.sin(Math.PI * cl(o.rel, 0, 1)); for (const [i, v] of [[0, -0.12], [1, 1.03], [2, -0.2]]) l[i] = mix(l[i], v, q); }
  arm(b, R, 'R', ...g, rf ? 0.8 : 0.45, rf ? -0.75 : -1, 0.25, 0, rf ? 0.2 : 0, 0, 0); arm(b, R, 'L', ...l, 0.35, -1, 0.1, 0, 0, 0, 0.3); fist(b, 'R', 1); fist(b, 'L', o.rel > 0 ? 0.4 : 0.85); if (!long) blend(b, p.userData.B, 1 - k); return k > 0.5 || long ? [pt, yw] : null;
}
export function ridePose(p, s) { const u = p.userData; u.k = 0; u.mode = 'ride'; p.children[0].position.y = 0; p.children[0].rotation.z = 0; rideBike(u.bones, u.R, s); }
/** serbest düşüş (k = 0) → paraşüt (k = 1) */
export function skyPose(p, t, k, steer = 0) {
  const u = p.userData, { bones: b, R } = u, q = Math.sin(t * 9) * 0.03; u.k = 0; u.mode = 'sky'; p.children[0].position.y = 0; zero(b, R); stand(b, R, { lean: -0.18 * (1 - k) + 0.05 * k, w: 0.16 });
  for (const s of ['L', 'R']) { const g = s === 'L' ? -1 : 1; leg(b, R, s, g * mix(0.26, 0.11, k), mix(0.16, 0.12 + 0.03 * g, k), mix(0.36, 0.05 + 0.05 * g, k), -0.9, 0.2, 0.15); arm(b, R, s, g * mix(0.62, 0.24, k), mix(1.5 + q, 1.86 - 0.12 * Math.max(0, steer * g), k), mix(-0.22, -0.06, k), 0.6, -0.8, 0.3); fist(b, s, k); } look(b, steer * -0.3, mix(0.35, -0.12, k));
}
/** özçekim: sağ kol öne-yukarı uzanır */
export function selfiePose(p) { const { bones: b, R } = p.userData; arm(b, R, 'R', 0.2, 1.62, -0.55, 0.7, -0.8, 0.2, 0); fist(b, 'R', 0.7); arm(b, R, 'L', -0.24, 1.34, -0.3, 0.8, -0.7, 0.2, 0, 0.3, 0, 0.6); b.neck.rotation.y = b.head.rotation.y = 0; look(b, 0.05, 0.02, 0.1); const m = p.children[0].morphTargetInfluences; if (m) m[1] = 0.25; }
