// Sokaktaki insanlar: parçalı gerçek gövdeler (body.js) tek çoklu çizim çağrısında gösterilir.
// Animasyonlar açılışta beş beden için ayrı ayrı pişirilir; kare başına işlemci yalnız görünen kişilerin kemiklerini
// harmanlar (geçiş, baş çevirme, göz kırpma), köşe gölgelendiricisi kişi başına bir satırlık dokuyu okur.
import * as THREE from 'three';
import { hash } from './world.js';
import { BODY, POS, MRF, tints, makeRig, patchFrag, PBR, blobMat } from './body.js';
import { gait, stride, stand, sit, rideBike, arm, leg as kleg, look, fist, zero, STYLES, ss, TAU } from './motion.js';

const sn = (t, f = 1, p = 0) => Math.sin(TAU * (t * f + p)), pulse = (a, b, c, d, t) => ss(a, b, t) * (1 - ss(c, d, t));
// eşya ve davranış bayrakları
export const F = { phone: 256, bag: 512, pack: 1024, cane: 2048, glass: 4096, specs: 8192, apron: 16384, cap: 8, scarf: 4, skirt: 64, coat: 128 };
export const RIGS = ['M', 'W', 'E', 'G', 'K'], VEL = { walk: { M: 1.35, W: 1.25, E: 0.85, G: 0.8, K: 1.2 }, jog: { M: 3.1, W: 2.9, E: 2.3, G: 2.1, K: 2.7 }, run: { M: 4.8, W: 4.5, E: 2.8, G: 2.5, K: 4 } };

// ---------------------------------------------------------------- hareketler: ad → [kare, süre (sn; 0 = adımla sürülür), poz(b, R, t, st)]
// A(): bilek hedefi (yana, yukarı, öne; 1,78 m boya göre) + dirsek yönü
const A = (b, R, s, out, y, fwd, px = 0.35, py = -1, pz = 0.35, wx = 0, wy = 0, wz = 0) => arm(b, R, s, (s === 'L' ? -1 : 1) * out, y, -fwd, px, py, pz, 1, wx, wy, wz);
// ağırlık değiştirme: bir bacakta dinlenir, arada öbürüne geçer
const shift = (t, k = 1) => k * (ss(0.05, 0.14, t) * (1 - ss(0.55, 0.64, t)) * 2 - 1);
const wait = (b, R, t, st, k = 1, o = {}) => stand(b, R, { sh: shift(t, k), br: sn(t, o.bf || 3), stoop: st.stoop, lean: 0.006 * sn(t, 2), tw: (o.tw || 0) + 0.03 * sn(t, 1, 0.2), ...o });
const phoneEar = (b, R) => { A(b, R, 'R', 0.145, 1.535, 0.055, 0.55, -1, -0.25, 0.35, 0.5, 0.1); fist(b, 'R', 0.75); b.head.rotation.z -= 0.07; };
export const CLIPS = {
  walk: [32, 0, (b, R, t, st) => gait(b, R, t, VEL.walk[R.k_], 0, st)],
  jog: [24, 0, (b, R, t, st) => gait(b, R, t, VEL.jog[R.k_], 1, st)],
  run: [24, 0, (b, R, t, st) => gait(b, R, t, VEL.run[R.k_], 1, st)],
  walkCall: [32, 0, (b, R, t, st) => { gait(b, R, t, VEL.walk[R.k_], 0, st); phoneEar(b, R); }],
  scared: [24, 0, (b, R, t, st) => { gait(b, R, t, VEL.run[R.k_], 1, st); for (const s of ['L', 'R']) { const p = s === 'L' ? 0 : 0.35; A(b, R, s, 0.23 + 0.05 * sn(t, 1, p), 1.7 + 0.05 * sn(t, 2, p), 0.16, 1, -0.3, 0.1); } }],
  idle: [72, 9, (b, R, t, st) => { wait(b, R, t, st); look(b, 0.75 * pulse(0.12, 0.17, 0.3, 0.36, t) - 0.6 * pulse(0.62, 0.67, 0.8, 0.86, t), -0.03 + 0.05 * sn(t, 2)); }],
  cepte: [72, 9.5, (b, R, t, st) => { wait(b, R, t, st, -1); for (const s of ['L', 'R']) { A(b, R, s, 0.205, 0.965, 0.075, 0.8, -0.2, 1, 0.1); fist(b, s, 0.3); } look(b, -0.7 * pulse(0.2, 0.25, 0.4, 0.46, t) + 0.5 * pulse(0.7, 0.75, 0.85, 0.9, t)); }],
  belde: [60, 7, (b, R, t, st) => { wait(b, R, t, st, 0.8); for (const s of ['L', 'R']) { A(b, R, s, 0.205, 1.075, 0.02, 1, 0, 0.55, -0.5, 0.2, -0.5); fist(b, s, 0.5); } look(b, 0.6 * pulse(0.3, 0.36, 0.55, 0.62, t), -0.05); }],
  behind: [60, 7, (b, R, t, st) => { wait(b, R, t, st, 0.9, { lean: -0.02 }); A(b, R, 'L', -0.02, 0.985, -0.17, 0.9, 0.1, 0.7); A(b, R, 'R', 0.05, 0.965, -0.19, 0.9, 0.1, 0.7); fist(b, 'L', 0.6); fist(b, 'R', 0.6); look(b, 0.5 * sn(t), -0.04); }],
  text: [60, 7.5, (b, R, t, st) => { wait(b, R, t, st, 0.8, { lean: 0.03 }); look(b, 0.1 * sn(t), -0.52 + 0.45 * pulse(0.6, 0.64, 0.72, 0.77, t)); A(b, R, 'R', 0.075, 1.2 + 0.003 * sn(t, 11), 0.265, 0.5, -1, 0.1, 0.35, 0.5, 0.1); A(b, R, 'L', 0.055 + 0.006 * sn(t, 13), 1.185, 0.28, 0.5, -1, 0.1, 0.35, 0.5, 0.1); fist(b, 'R', 0.6); fist(b, 'L', 0.55); }],
  call: [60, 7, (b, R, t, st) => { wait(b, R, t, st); phoneEar(b, R); const g = Math.max(0, sn(t, 3)) * (t < 0.7 ? 1 : 0); A(b, R, 'L', 0.23 + 0.06 * g, 0.98 + 0.2 * g, 0.12 + 0.2 * g, 0.5, -1, 0.5); look(b, 0.25 * sn(t), 0.05 * sn(t, 5)); }],
  talk: [72, 7, (b, R, t, st) => { // el hareketleri: vurgu, açıklama, gösterme
    wait(b, R, t, st, 0.7); const g1 = pulse(0.02, 0.09, 0.2, 0.28, t), g2 = pulse(0.32, 0.38, 0.52, 0.6, t), g3 = pulse(0.68, 0.74, 0.86, 0.94, t), bt = Math.max(0, sn(t, 9)) * 0.045;
    A(b, R, 'R', 0.23 + 0.08 * g2 - 0.05 * g1, 0.97 + 0.2 * g1 + 0.17 * g2 + 0.32 * g3 + bt * (g1 + g2), 0.1 + 0.2 * g1 + 0.18 * g2 + 0.27 * g3, 0.5, -1, 0.35, 0.2 * (g1 + g2), -0.7 * g2, 0); A(b, R, 'L', 0.23 + 0.09 * g2, 0.96 + 0.18 * g2 + 0.05 * g1 + bt * g2, 0.08 + 0.2 * g2, 0.5, -1, 0.35, 0.2 * g2, -0.7 * g2, 0);
    look(b, 0.16 * sn(t, 1), 0.05 * sn(t, 5) - 0.03, 0.05 * sn(t, 2)); }],
  listen: [72, 8, (b, R, t, st) => { wait(b, R, t, st, -0.9); A(b, R, 'R', -0.095, 1.185, 0.225, 0.9, -0.55, -0.1, 0.1, 0.4, 0); A(b, R, 'L', -0.075, 1.135, 0.205, 0.9, -0.55, -0.1, 0.1, 0.4, 0); fist(b, 'L', 0.35); fist(b, 'R', 0.35); const n = pulse(0.42, 0.45, 0.58, 0.62, t); look(b, 0.08 * sn(t), -0.03 - 0.09 * n * (0.5 + 0.5 * sn(t, 16)), 0.08 * pulse(0.7, 0.75, 0.9, 0.96, t)); }],
  laugh: [48, 3, (b, R, t, st) => { const k = 0.5 + 0.5 * sn(t), q = sn(t, 9) * k; wait(b, R, 0.3, st, 0.5, { lean: 0.02 + 0.14 * k + 0.02 * q, br: q }); A(b, R, 'R', -0.02, 1.08, 0.18, 0.8, -0.7, 0.2); A(b, R, 'L', 0.23, 0.97, 0.06); look(b, 0.15 * sn(t), 0.22 - 0.2 * k + 0.03 * q); }],
  wave: [28, 1.5, (b, R, t, st) => { wait(b, R, 0.3, st, 0.6); A(b, R, 'R', 0.36 + 0.08 * sn(t, 2), 1.74, 0.12, 0.9, -0.6, 0.1, -0.1, -1.2, -0.25 * sn(t, 2, 0.1)); look(b, 0, 0.04); }],
  angry: [40, 2, (b, R, t, st) => { const g = 0.5 + 0.5 * sn(t, 3); wait(b, R, 0.3, st, 0.4, { lean: 0.09 + 0.02 * g }); A(b, R, 'R', 0.13 + 0.03 * sn(t, 1), 1.33 + 0.12 * g, 0.4, 0.5, -1, 0.2, 0.2, -0.3, 0); fist(b, 'R', 0.5); A(b, R, 'L', 0.33, 1.02 + 0.1 * sn(t, 2, 0.2), 0.16, 0.6, -0.5, 0.6, 0, -1, 0); look(b, 0.06 * sn(t, 2), 0.05 * sn(t, 3, 0.1)); }],
  shout: [48, 4, (b, R, t, st) => { const g = pulse(0.06, 0.14, 0.55, 0.65, t); wait(b, R, t, st, 0.5, { lean: -0.05 * g, bf: 2 }); A(b, R, 'L', 0.23 - 0.14 * g, 0.97 + 0.52 * g, 0.08 + 0.05 * g, 0.8, -0.8, 0.1, 0.3 * g, 0.4 * g, 0); A(b, R, 'R', 0.26, 1.02 + 0.05 * sn(t, 3), 0.24, 0.5, -1, 0.4, 0, -0.8, 0); look(b, 0.5 * sn(t), 0.1 * g); }],
  guard: [28, 1.1, (b, R, t) => { const g = sn(t, 2); stand(b, R, { fz: 0.17, w: 0.13, y: 0.055 + 0.008 * g, lean: 0.12, tw: -0.45, out: 0.25, heel: { R: -0.35 }, x: 0.012 * sn(t) }); A(b, R, 'L', 0.09, 1.42 + 0.012 * g, 0.36, 0.7, -1, 0, 0, 0.4, 0); A(b, R, 'R', 0.11, 1.40 - 0.012 * g, 0.2, 0.7, -1, 0.1, 0, 0.4, 0); fist(b, 'L', 1); fist(b, 'R', 1); look(b, 0.4, -0.08); }],
  punch: [24, 0.5, (b, R, t) => { const w = pulse(0, 0.2, 0.2, 0.34, t), k = pulse(0.2, 0.38, 0.52, 1, t); stand(b, R, { fz: 0.18, w: 0.13, y: 0.06 + 0.02 * k, lean: 0.12 + 0.12 * k, tw: -0.45 - 0.25 * w + 1.05 * k, out: 0.25, heel: { R: -0.35 - 0.35 * k }, z: -0.07 * k }); A(b, R, 'L', 0.1, 1.42, 0.3 - 0.1 * k, 0.7, -1, 0, 0, 0.4, 0); A(b, R, 'R', 0.12 + 0.03 * w - 0.1 * k, 1.38 + 0.06 * k, 0.18 - 0.08 * w + 0.42 * k, 0.7 + 0.3 * k, -1 + 0.4 * k, 0.1, 0, 1.2 * k, 0); fist(b, 'L', 1); fist(b, 'R', 1); look(b, 0.4 - 0.75 * k, -0.06); }],
  halt: [32, 2, (b, R, t, st) => { stand(b, R, { w: 0.15, fz: 0.08, lean: 0.05, br: sn(t, 2), sh: 0.2 * sn(t) }); A(b, R, 'R', 0.1, 1.41 + 0.01 * sn(t, 2), 0.5, 0.5, -1, 0, 1.25, 0, 0); A(b, R, 'L', 0.2, 1.03, 0.06, 1, -0.2, 0.6, -0.2, 0.2, 0); look(b, 0, 0.03 * sn(t, 2)); }],
  stagger: [20, 0.6, (b, R, t, st) => { const k = 1 - ss(0.25, 1, t); stand(b, R, { fz: -0.16 * k, y: 0.05 * k, lean: -0.26 * k, tw: 0.4 * k, sh: -0.4 * k, z: 0.06 * k, stoop: st.stoop }); A(b, R, 'R', 0.07 + 0.14 * (1 - k), 0.97 + 0.55 * k, 0.08 + 0.05 * k, 0.8, -0.7, 0); A(b, R, 'L', 0.23 + 0.22 * k, 0.97 + 0.12 * k, 0.05 + 0.1 * k, 0.8, -0.3, 0.6); look(b, 0.5 * k, 0.3 * k); }],
  cower: [28, 1.6, (b, R, t) => { stand(b, R, { y: 0.4, z: 0.12, fz: 0.1, w: 0.13, lean: 0.75, heel: { L: -0.5, R: -0.6 } }); for (const s of ['L', 'R']) A(b, R, s, 0.075, 1.66, 0.09 + 0.006 * sn(t, 7), 0.6, -1, 0, 0.5, 0.3, 0); look(b, 0.08 * sn(t, 2), -0.25); }],
  // yüzükoyun serilmiş (gövdeyi yere yatıran eğim dışarıdan gelir)
  yerde: [36, 4, (b, R, t) => { const k = R.stand / 1.01; stand(b, R, { w: 0.16, br: sn(t) * 1.5, lean: -0.05, y: 0.03 }); kleg(b, R, 'L', -0.2 * k, 0.1 * k, 0.03, -1.25, 0, 0.5, 0.2); kleg(b, R, 'R', 0.24 * k, 0.3 * k, -0.02, -1.1, 0, 0.9, 0.9); A(b, R, 'L', 0.4, 1.62, 0.05, 1, -0.5, 0.2, 0, 0, 0); A(b, R, 'R', 0.44, 1.12, 0.06, 1, 0.3, 0.3, 0, 0, 0); look(b, 1.15, 0.1); }],
  sit: [60, 8, (b, R, t) => { sit(b, R, { h: R.seat, lean: 0.12, br: sn(t, 2), tw: 0.05 * sn(t) }); for (const s of ['L', 'R']) A(b, R, s, 0.155, 1.075, 0.33, 0.8, -0.6, 0.5, -0.25, 0.9, 0); look(b, 0.7 * pulse(0.15, 0.2, 0.38, 0.44, t) - 0.6 * pulse(0.6, 0.65, 0.82, 0.88, t)); }],
  tea: [72, 10, (b, R, t) => { const g = pulse(0.42, 0.5, 0.66, 0.76, t); sit(b, R, { h: R.seat, lean: 0.14 - 0.06 * g, br: sn(t, 3) }); A(b, R, 'R', 0.15 - 0.09 * g, 1.13 + 0.33 * g, 0.34 - 0.14 * g, 0.6, -1, 0.2, 0.15 + 0.5 * g, 0.5 * g, 0); fist(b, 'R', 0.75); A(b, R, 'L', 0.155, 1.075, 0.33, 0.8, -0.6, 0.5, -0.25, 0.9, 0); look(b, 0.5 * sn(t) * (1 - g), 0.1 * g); }],
  sitTalk: [72, 7, (b, R, t) => { const g = pulse(0.05, 0.13, 0.3, 0.4, t), h = pulse(0.5, 0.57, 0.75, 0.85, t), bt = Math.max(0, sn(t, 9)) * 0.04; sit(b, R, { h: R.seat, lean: 0.16 - 0.05 * h, br: sn(t, 2), tw: 0.1 * sn(t) }); A(b, R, 'R', 0.16 + 0.06 * g, 1.08 + (0.15 + bt) * g, 0.32 + 0.03 * g, 0.6, -1, 0.3, 0.1 * g - 0.2 * (1 - g), 0.9 - 1.4 * g, 0); A(b, R, 'L', 0.16 + 0.05 * h, 1.08 + (0.13 + bt) * h, 0.32 + 0.03 * h, 0.6, -1, 0.3, -0.2 * (1 - h), 0.9 - 1.4 * h, 0); look(b, 0.3 * sn(t), 0.05 * sn(t, 5)); }],
  aim: [32, 2.4, (b, R, t, st) => { stand(b, R, { w: 0.15, fz: 0.13, lean: 0.05, tw: -0.1, br: sn(t, 2), sh: 0.1 * sn(t) }); A(b, R, 'R', 0.035, 1.415, 0.5, 0.5, -1, 0.1); A(b, R, 'L', -0.045, 1.37, 0.485, 0.5, -1, 0.1, 0, 0, 0.3); fist(b, 'R', 1); fist(b, 'L', 0.9); }],
  ride: [4, 1, (b, R) => rideBike(b, R)],
  kick: [28, 0.85, (b, R, t) => { const g = pulse(0, 0.28, 0.3, 0.44, t), k = pulse(0.3, 0.46, 0.55, 1, t), up = pulse(0.02, 0.2, 0.75, 1, t), q = R.stand / 1.01, x = R.foot.x; stand(b, R, { sh: -0.7 * up, lean: -0.1 * k, w: 0.09, y: 0.02 * up, tw: -0.25 * g + 0.3 * k }); if (up > 0.001) { const m = legR; m(b, R, 0.09 * q, R.foot.h + (0.16 * g + 0.24 * k) * q, (0.3 * g - 0.52 * k) * q, -0.7 * g + 0.15 * k, up, x); } A(b, R, 'L', 0.3 + 0.1 * k, 1.05 + 0.1 * k, 0.05 + 0.15 * k, 0.8, -0.5, 0.5); A(b, R, 'R', 0.3, 1.02, 0.1 * g - 0.12 * k, 0.8, -0.5, 0.5); }],
};
const _k = new THREE.Quaternion(), _k2 = new THREE.Quaternion(), _k3 = new THREE.Quaternion();
function legR(b, R, x, y, z, pitch, w) { _k.copy(b.thR.quaternion); _k2.copy(b.shR.quaternion); _k3.copy(b.ftR.quaternion); kleg(b, R, 'R', x, y, z, pitch, 0, 0.15); const f = ss(0, 0.6, w); b.thR.quaternion.slerpQuaternions(_k, b.thR.quaternion.clone(), f); b.shR.quaternion.slerpQuaternions(_k2, b.shR.quaternion.clone(), f); b.ftR.quaternion.slerpQuaternions(_k3, b.ftR.quaternion.clone(), f); }

// ---------------------------------------------------------------- pişirme
let _model = null;
export function humanModel() {
  if (_model) return _model; const NB = BODY.bones.length, FS = NB * 12, names = Object.keys(CLIPS), per = names.reduce((s, n) => s + CLIPS[n][0] + 1, 0), data = new Float32Array(FS * per * RIGS.length), clips = {}, m = new THREE.Matrix4(); let r = 0; for (const n of names) { clips[n] = { start: r, n: CLIPS[n][0], dur: CLIPS[n][1] }; r += CLIPS[n][0] + 1; }
  const S = {}; RIGS.forEach((k, ri) => {
    const R = BODY.rigs[k], b = makeRig(R), st = STYLES[k], bl = BODY.bones.map((n) => b[n]); R.k_ = k; R.seat = k === 'K' ? 0.45 / 0.98 : 0.45; R.row = ri * per; S[k] = { walk: stride(R, VEL.walk[k], 0), walkCall: stride(R, VEL.walk[k], 0), jog: stride(R, VEL.jog[k], 1), run: stride(R, VEL.run[k], 1), scared: stride(R, VEL.run[k], 1) };
    for (const n of names) { const [N, , pose] = CLIPS[n]; for (let f = 0; f <= N; f++) { zero(b, R); pose(b, R, (f % N) / N, st); b.hips.updateMatrixWorld(true); let o = (R.row + clips[n].start + f) * FS; for (let i = 0; i < NB; i++) { const e = m.multiplyMatrices(bl[i].matrixWorld, R.inv[i]).elements; for (let q = 0; q < 3; q++) { data[o++] = e[q]; data[o++] = e[4 + q]; data[o++] = e[8 + q]; data[o++] = e[12 + q]; } } } }
  });
  return _model = { clips, data, FS, NB, stride: S };
}

// ---------------------------------------------------------------- eşyalar (ele/sırta bağlı küçük ağlar)
function props(R) {
  const out = {}, W = BODY.cell, uvAt = (c) => { const [x, y, w, h] = W[c]; return [(x + w / 2) / BODY.atlas * 65535, (y + h / 2) / BODY.atlas * 65535]; }, k = R.k;
  const add = (name, bone, list) => { const P = [], N = [], U = [], S = [], I = [], bi = BODY.bones.indexOf(bone), m = R.inv[bi].clone().invert(), n3 = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3(); for (const [geo, cell, slot] of list) { const o = P.length / 3, p = geo.attributes.position, n = geo.attributes.normal, u = uvAt(cell); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).multiplyScalar(k).applyMatrix4(m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize(); N.push(v.x, v.y, v.z); U.push(...u); S.push(slot); } for (const i of geo.index.array) I.push(i + o); } out[name] = { P, N, U, S, I, bone: bi }; };
  const box = (x, y, z, X, Y, Z) => new THREE.BoxGeometry(x, y, z).translate(X, Y, Z), cyl = (a, b, h, s, X, Y, Z) => new THREE.CylinderGeometry(a, b, h, s).translate(X, Y, Z);
  // el uzayı: -y parmaklara, -z başparmak yönüne; avuç R'de -x, L'de +x
  add('phone', 'haR', [[box(0.009, 0.146, 0.07, -0.043, -0.098, -0.012), 'dark', 0]]);
  add('bag', 'haL', [[box(0.17, 0.27, 0.075, 0, 0, 0).rotateY(Math.PI / 2).translate(0.012, -0.32, 0), 'white', 6], [box(0.01, 0.11, 0.09, 0.012, -0.135, 0), 'white', 6]]);
  add('pack', 'chest', [[new THREE.CapsuleGeometry(0.115, 0.16, 4, 10).scale(1.12, 1, 0.62).translate(0, -0.005, 0.175), 'white', 6], [box(0.18, 0.13, 0.05, 0, -0.07, 0.235), 'white', 6], [box(0.03, 0.3, 0.012, 0.095, 0.03, -0.118).rotateX(-0.08), 'dark', 0], [box(0.03, 0.3, 0.012, -0.095, 0.03, -0.118).rotateX(-0.08), 'dark', 0]]);
  add('cane', 'haR', [[cyl(0.011, 0.009, 0.84, 7, -0.03, -0.5, -0.03), 'cane', 0], [box(0.02, 0.022, 0.11, -0.03, -0.075, -0.02), 'cane', 0]]);
  add('glass', 'haR', [[cyl(0.024, 0.019, 0.072, 9, 0, 0, 0).rotateX(Math.PI / 2).translate(-0.045, -0.085, -0.03), 'mouth', 0]]);
  return out;
}

// ---------------------------------------------------------------- ortak ağ: bütün bedenlerin bütün parçaları
let _geo = null;
function sharedGeo() {
  if (_geo) return _geo; const L = [], tab = {}; for (const k of RIGS) { tab[k] = {}; for (const [n, p] of Object.entries(BODY.rigs[k].pieces)) L.push([k, n, p, null]); for (const [n, p] of Object.entries(props(BODY.rigs[k]))) L.push([k, n, null, p]); }
  let nv = 0, ni = 0; for (const [, , p, q] of L) { nv += p ? p.v : q.P.length / 3; ni += p ? p.idx.reduce((s, a) => s + a.length, 0) : q.I.length; }
  const P = new Int16Array(nv * 4), N = new Int8Array(nv * 4), U = new Uint16Array(nv * 2), BI = new Uint8Array(nv * 4), BW = new Uint8Array(nv * 4), M = new Int8Array(nv * 4), E = new Uint8Array(nv * 4), I = new Uint32Array(ni); let v = 0, o = 0;
  for (const [k, n, p, q] of L) {
    const r = tab[k][n] = []; if (p) { const [a, no, u, bi, bw, m] = p.arr; P.set(a, v * 4); N.set(no, v * 4); U.set(u, v * 2); BI.set(bi, v * 4); BW.set(bw, v * 4); if (m) M.set(m, v * 4); for (let i = 0; i < p.v; i++) { E[(v + i) * 4] = a[i * 4 + 3]; E[(v + i) * 4 + 1] = no[i * 4 + 3] * 2; } for (const ix of p.idx) { r.push(o * 4, ix.length); for (let i = 0; i < ix.length; i++) I[o + i] = ix[i] + v; o += ix.length; } v += p.v; }
    else { const c = q.P.length / 3; for (let i = 0; i < c; i++) { for (let j = 0; j < 3; j++) { P[(v + i) * 4 + j] = Math.round(q.P[i * 3 + j] / POS); N[(v + i) * 4 + j] = Math.round(q.N[i * 3 + j] * 127); } U[(v + i) * 2] = q.U[i * 2]; U[(v + i) * 2 + 1] = q.U[i * 2 + 1]; BI[(v + i) * 4] = q.bone; BW[(v + i) * 4] = 255; E[(v + i) * 4] = q.S[i]; E[(v + i) * 4 + 1] = 254; } r.push(o * 4, q.I.length); for (let i = 0; i < q.I.length; i++) I[o + i] = q.I[i] + v; o += q.I.length; v += c; }
  }
  const g = new THREE.BufferGeometry(), at = (n, a, s, nm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, nm)); at('position', P, 4, false); at('normal', N, 4, true); at('uv', U, 2, true); at('bi', BI, 4, false); at('bw', BW, 4, true); at('mrf', M, 4, true); at('ek', E, 4, false); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 1e6, 1e6));
  return _geo = { g, tab };
}

// ---------------------------------------------------------------- gölgelendirici
const VS = `
attribute vec4 bi, bw, mrf, ek; uniform highp sampler2D uB, uP;
#define PT(i) texelFetch(uP, ivec2(i, pid), 0)
`, SKINV = `
int pid = int(getIndirectIndex(gl_DrawID) + .5); vec4 k0 = vec4(0.), k1 = vec4(0.), k2 = vec4(0.);
for (int i = 0; i < 4; i++) { float w = bw[i]; if (w < .01) break; int b = int(bi[i] + .5) * 3; k0 += texelFetch(uB, ivec2(b, pid), 0) * w; k1 += texelFetch(uB, ivec2(b + 1, pid), 0) * w; k2 += texelFetch(uB, ivec2(b + 2, pid), 0) * w; }
vec4 hp = vec4(vec3(position) * POSK, 1.);`;
function patch(mat, depth, tx) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uB = { value: tx.B }; sh.uniforms.uP = { value: tx.P }; const c = BODY.face.cells[0], q = BODY.atlas; let v = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VS + (depth ? '' : PBR.vary));
    v = v.replace('#include <batching_vertex>', '#include <batching_vertex>\n' + SKINV.replace('POSK', POS.toFixed(9)) + (depth ? '' : `
{ vec4 tf = PT(4), tj = PT(5); hp.y += (mrf.x * tf.w + mrf.z * tj.w) * ${MRF}; hp.z += (mrf.y * tf.w + mrf.w * tj.w) * ${MRF};
int s = int(ek.x + .5); vec4 t0 = PT(0), t1 = PT(1); vSac = t1.rgb * .21; vTon = s == 0 ? vec3(1.) : PT(s - 1).rgb; vEk = vec4(ek.x, PT(2).w, PT(3).w, ek.y / 254.);
if (s == 1 && uv.x < ${((c[0] + c[2]) / q).toFixed(6)} && uv.y < ${((c[1] + c[3]) / q).toFixed(6)}) vMapUv += vec2(t0.w, t1.w); }`));
    if (!depth) v = v.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(dot(k0.xyz, normal), dot(k1.xyz, normal), dot(k2.xyz, normal));');
    sh.vertexShader = v.replace('#include <begin_vertex>', 'vec3 transformed = vec3(dot(k0, hp), dot(k1, hp), dot(k2, hp));'); if (!depth) patchFrag(sh);
  };
  mat.customProgramCacheKey = () => 'insan-' + (depth ? 'd' : 'c'); return mat;
}

const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _f = new THREE.Frustum(), _sp = new THREE.Sphere(new THREE.Vector3(), 1.25), _e = new THREE.Euler(), uint = (n) => { const s = Math.ceil(Math.sqrt(n)), t = new THREE.DataTexture(new Uint32Array(s * s), s, s, THREE.RedIntegerFormat, THREE.UnsignedIntType); t.needsUpdate = true; return t; };
/** Bütün insanlar tek ağda; her kişi 4–7 parça, parçalar uzaklığa göre üç ayrıntı düzeyinde */
class Batch extends THREE.BatchedMesh {
  constructor(max, mat) {
    super(max, 3, 3, mat); this.geometry.dispose(); const G = sharedGeo(); this.geometry = G.g; this.tab = G.tab; this.frustumCulled = false; this.max = max;
    const nd = max * 9; this.li = [0, 1].map(() => ({ s: new Int32Array(nd), c: new Int32Array(nd), n: 0, t: uint(nd) })); this.pass = 0; this.use(0);
  }
  use(i) { const l = this.li[i]; this._multiDrawStarts = l.s; this._multiDrawCounts = l.c; this._multiDrawCount = l.n; this._indirectTexture = l.t; }
  onBeforeRender() { this.use(0); }
  onBeforeShadow() { this.use(1); }
  copy() { return this; }
  raycast() {}
}
export class HumanCrowd {
  constructor(scene, model, { max = 64, near = 7, mid = 18, shadows = false, blob = false } = {}) {
    this.model = model; this.clips = model.clips; this.near = near; this.mid = mid; this.shadows = shadows; this.max = max; const NB = model.NB;
    const ft = (w, h) => { const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }; this.tx = { B: ft(NB * 3, max), P: ft(6, max) };
    const mat = patch(new THREE.MeshStandardMaterial({ map: BODY.tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8 }), false, this.tx), m = this.mesh = new Batch(max, mat); m.name = 'insanlar'; m.castShadow = shadows; m.receiveShadow = true; m.userData.crowd = true;
    if (shadows) m.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), true, this.tx); scene.add(m); this.jh = BODY.bones.indexOf('head'); this.jn = BODY.bones.indexOf('neck');
    if (blob) { const b = this.blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.05, 0.95).rotateX(-Math.PI / 2), blobMat(), max); b.instanceMatrix.setUsage(THREE.DynamicDrawUsage); b.frustumCulled = false; b.count = 0; b.renderOrder = 1; scene.add(b); }
  }
  begin(cam) { this.n = 0; for (const l of this.mesh.li) l.n = 0; if (this.blob) this.blob.count = 0; cam.updateMatrixWorld(); _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.cx = cam.position.x; this.cz = cam.position.z; this.cy = cam.position.y; }
  push(list, r, lod, i) { if (!r) return; const l = this.mesh.li[list], k = Math.min(lod * 2, r.length - 2), n = l.n; if (n >= l.s.length) return; l.s[n] = r[k]; l.c[n] = r[k + 1]; l.t.image.data[n] = i; l.n = n + 1; }
  // o: { x, y, z, h, look, rowA, rowB, w, tilt, mask, gaze:[yaw,pitch], jaw, gx, gz (yer eğimi) }
  draw(o) {
    const L = o.look, d = Math.hypot(o.x - this.cx, o.z - this.cz, (o.y - this.cy) * 0.6); _sp.center.set(o.x, o.y + 0.9, o.z); const vis = _f.intersectsSphere(_sp), sh = this.shadows && d < (vis ? 48 : 20); if ((!vis && !sh) || this.n >= this.max) return false;
    const i = this.n++, mesh = this.mesh, R = BODY.rigs[L.rig]; _e.set(o.tilt || 0, o.h, 0, 'YXZ'); _m.makeRotationFromEuler(_e).scale(_s.set(L.sx, L.sy, L.sx)).setPosition(o.x, o.y + (o.tilt ? 0.12 : 0), o.z);
    if (o.gx || o.gz) { const e = _m.elements; for (let c = 0; c < 12; c += 4) e[c + 1] += o.gx * e[c] + o.gz * e[c + 2]; } // yokuşta ayaklar yere yatar, gövde dik kalır
    mesh._matricesTexture.image.data.set(_m.elements, i * 16); this.bones(i, o, R, d, vis);
    const T = this.tx.P.image.data, k = i * 24; T.set(L.tint, k); if (vis && d < 16) { const b = (performance.now() / 1000 + L.ph * 9) % (2.6 + L.ph * 2.4); T[k + 19] = b < 0.16 ? Math.sin(b / 0.16 * Math.PI) : 0; T[k + 23] = o.jaw || 0; }
    const fl = L.a[2] & ~(o.mask || 0), P = L.pc ??= L.parts.map((n) => mesh.tab[L.rig][n]), tb = mesh.tab[L.rig], hd = d < this.near ? 0 : d < this.mid ? 1 : 2, bd = d < this.near * 1.5 ? 0 : d < this.mid * 1.25 ? 1 : 2;
    if (vis) { for (let j = 0; j < P.length; j++) this.push(0, P[j], L.parts[j][0] === 'h' || L.parts[j][0] === 's' ? hd : bd, i); if (d < 30) { if (fl & F.phone) this.push(0, tb.phone, 0, i); if (fl & F.glass) this.push(0, tb.glass, 0, i); if (fl & F.specs) this.push(0, tb.x_gozluk, hd, i); } if (d < 60) { if (fl & F.bag) this.push(0, tb.bag, 0, i); if (fl & F.pack) this.push(0, tb.pack, 0, i); if (fl & F.cane) this.push(0, tb.cane, 0, i); } }
    if (sh) { for (let j = 0; j < P.length; j++) this.push(1, P[j], d < 14 ? 1 : 2, i); if (d < 14) { if (fl & F.bag) this.push(1, tb.bag, 0, i); if (fl & F.pack) this.push(1, tb.pack, 0, i); if (fl & F.cane) this.push(1, tb.cane, 0, i); } }
    if (this.blob && d < 60 && vis) { _m.makeScale(L.sx * 0.95, 1, L.sx * 0.95).setPosition(o.x, o.y + 0.035, o.z); this.blob.setMatrixAt(this.blob.count++, _m); } return true;
  }
  // kemik satırı: iki kare arası + klip geçişi + baş çevirme
  bones(i, o, R, d, vis) {
    const { data: D, FS } = this.model, B = this.tx.B.image.data, k = i * FS, ra = o.rowA + R.row, a = Math.floor(ra) * FS, f = d > 40 || !vis ? 0 : ra % 1, w = d > 40 ? 0 : o.w;
    if (w > 0.004) { const b = Math.round(o.rowB + R.row) * FS, u = w * w * (3 - 2 * w), p = (1 - f) * (1 - u), q = f * (1 - u); for (let j = 0; j < FS; j++) B[k + j] = D[a + j] * p + D[a + FS + j] * q + D[b + j] * u; }
    else if (f > 0.002) for (let j = 0; j < FS; j++) B[k + j] = D[a + j] + (D[a + FS + j] - D[a + j]) * f; else for (let j = 0; j < FS; j++) B[k + j] = D[a + j];
    const g = o.gaze; if (g && d < 30 && Math.abs(g[0]) + Math.abs(g[1]) > 0.01) { this.turn(B, k, this.jn, R, g[0] * 0.4, g[1] * 0.35, this.jh); this.turn(B, k, this.jh, R, g[0] * 0.6, g[1] * 0.65); }
  }
  // j kemiğini (ve varsa çocuğunu) kendi ekleminin çevresinde döndürür
  turn(B, k, j, R, yaw, pit, child = -1) {
    const o = k + j * 12, e = R.j ??= BODY.bones.map((_, i) => new THREE.Vector3().setFromMatrixPosition(R.inv[i].clone().invert())), p = e[j], x = B[o] * p.x + B[o + 1] * p.y + B[o + 2] * p.z + B[o + 3], y = B[o + 4] * p.x + B[o + 5] * p.y + B[o + 6] * p.z + B[o + 7], z = B[o + 8] * p.x + B[o + 9] * p.y + B[o + 10] * p.z + B[o + 11];
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit); // Ry · Rx
    for (const q of child < 0 ? [o] : [o, k + child * 12]) for (let c = 0; c < 4; c++) { let a = B[q + c], b = B[q + 4 + c], d = B[q + 8 + c]; if (c === 3) { a -= x; b -= y; d -= z; } const b1 = b * cp - d * sp, d1 = b * sp + d * cp, a2 = a * cy + d1 * sy, d2 = -a * sy + d1 * cy; B[q + c] = a2 + (c === 3 ? x : 0); B[q + 4 + c] = b1 + (c === 3 ? y : 0); B[q + 8 + c] = d2 + (c === 3 ? z : 0); }
  }
  end() {
    const m = this.mesh; m.visible = this.n > 0; if (m.visible) { m._matricesTexture.needsUpdate = true; this.tx.B.needsUpdate = true; this.tx.P.needsUpdate = true; for (const l of m.li) if (l.n) l.t.needsUpdate = true; }
    if (this.blob) { const b = this.blob; b.visible = b.count > 0; if (b.count) { b.instanceMatrix.clearUpdateRanges(); b.instanceMatrix.addUpdateRange(0, b.count * 16); b.instanceMatrix.needsUpdate = true; } }
  }
}

// ---------------------------------------------------------------- görünüş
const SKIN = ['#e8bf9a', '#dcae86', '#c99470', '#d3a27b', '#efcdb0', '#e2b690'], HAIR = ['#1c1410', '#2a1f18', '#3b2b1d', '#4a3526', '#15110e', '#5e4128', '#6b4a2e'], GREY = ['#8a8a8a', '#a9a7a4', '#c9c7c3', '#6e6a66'];
const TOPS = ['#33456a', '#4a4a4c', '#7a2f2f', '#55663f', '#8a7a5e', '#2c2c30', '#5a7ea8', '#a8482f', '#d8d4ca', '#46586a', '#6a4a6a', '#b8944a', '#a7a298', '#2f6b5a', '#3a5c94', '#8c2a32', '#e6e0d4'], BOT = ['#2a3148', '#343436', '#4a443c', '#27345a', '#55555a', '#5f5040', '#3a4048', '#34496f', '#7a6e58', '#41598a'];
const SHOE = ['#26262a', '#5a4632', '#d0d0cc', '#3a3a40', '#5a5a5e'], SCARF = ['#7a2a3a', '#33456a', '#7a6856', '#44685a', '#8a7a9a', '#c9b48a', '#5a4a6c', '#b06a5a', '#d9c7b8', '#33414f', '#a9a298'], KID = ['#d8412f', '#2f7fd8', '#e0a42a', '#3aa655', '#d96a9a', '#7a4fd0', '#f0ede6', '#e8762f'], BAG = ['#d9d9d9', '#e0b41a', '#c1272d', '#1d6fb8', '#2e8b57', '#8b5b3a', '#33353c'];
const SUITC = ['#2c3038', '#3a3f4c', '#4c4640', '#2f3a4e', '#5a564e'], COATC = ['#3f4a3f', '#5a4a40', '#33384a', '#6a6258', '#4a3a44', '#2e3034', '#7a7064'], SKIRTC = ['#3c4258', '#5a4038', '#4a5040', '#54465c', '#2f3440', '#6a5a4a'];
// tür: man | woman | elder | granny | boy | girl | vendor | cop
export function makeLook(seed, kind, add = 0, not = 0) {
  const r = (k) => hash(Math.floor(seed * 1e6) * 31 + k * 7919), P = (a, k) => a[Math.floor(r(k) * a.length)], W = (o, k) => { let s = 0; for (const n in o) s += o[n]; s *= r(k); for (const n in o) if ((s -= o[n]) <= 0) return n; return Object.keys(o)[0]; };
  const kid = kind === 'boy' || kind === 'girl', fem = kind === 'woman' || kind === 'granny' || kind === 'girl', old = kind === 'elder' || kind === 'granny', rig = kid ? 'K' : kind === 'woman' ? 'W' : kind === 'granny' ? 'G' : kind === 'elder' ? 'E' : 'M', noCoat = not & F.coat, noSkirt = not & F.skirt;
  let f = 0, top, bot, hair, head = 'h_0', x = [], face = 0, beard = 0, stache = 0, C = { skin: P(SKIN, 5), hair: P(HAIR, 6), top: P(kid ? KID : TOPS, 3), bottom: P(BOT, 4), shoe: P(SHOE, 7), acc: P(BAG, 9) };
  if (kind === 'man' || kind === 'vendor') {
    top = kind === 'vendor' ? W({ kazak: 3, uzun: 2, tisort: 2 }, 10) : W({ kot: 1.2, uzun: 2, cizgili: 1.2, tisort: 2, mont: noCoat ? 0 : 1.7, polo: 1.3, kazak: 1.4, takim: 1, tulum: 0.35 }, 10); bot = top === 'takim' ? 'kumas' : top === 'tulum' ? 'yok' : r(11) < 0.62 ? 'kot' : 'kumas'; if (top === 'takim') { C.top = C.bottom = P(SUITC, 12); C.shoe = '#26262a'; } if (top === 'tulum') C.top = P(['#34507a', '#3f4a3c', '#6a5a40'], 12); if (top === 'mont') C.top = P(['#5a4a3a', '#33373c', '#3d4a3a', '#2f3a50', '#6a4a34'], 12);
    head = r(13) < 0.5 ? 'h_0' : 'h_1'; face = Math.floor(r(14) * 3); hair = W({ s_short01: 1, s_short02: 0.8, s_short04: 1.6 }, 15); if (r(16) < 0.3) beard = r(17) < 0.5 ? 1 : 0.55; else if (r(16) < 0.62) beard = 0.18 + r(17) * 0.16; if (beard > 0.5 || r(18) < 0.24) stache = 1; else stache = beard * 0.9; if (kind === 'vendor') f |= F.apron;
  } else if (kind === 'cop') { top = 'polo'; bot = 'kumas'; head = r(13) < 0.5 ? 'h_0' : 'h_1'; face = Math.floor(r(14) * 3); hair = 's_alt'; x = ['x_polis', 'x_polis_kemer']; Object.assign(C, { top: '#22335a', bottom: '#1d2436', shoe: '#1c1c20', acc: '#1c2742' }); beard = r(16) < 0.5 ? 0.2 : 0; stache = r(18) < 0.3 ? 1 : beard; }
  else if (kind === 'elder') { top = W({ takim: noCoat ? 0.4 : 1.6, kazak: 1.4, cizgili: 0.8 }, 10); bot = 'kumas'; C.top = top === 'takim' ? P(SUITC, 12) : P(['#7a7060', '#56604e', '#8a7c68', '#55606e', '#7a5a48'], 12); C.bottom = top === 'takim' ? C.top : P(['#3a3a3e', '#4a443c', '#33384a'], 13); C.hair = P(GREY, 6); C.shoe = '#2a2622'; face = 3; if (r(15) < 0.68) { hair = 's_alt'; x = ['x_kasket']; C.acc = P(['#4a4038', '#3a3a3e', '#5d5648', '#3f454c'], 19); } else hair = 's_kel'; if (r(18) < 0.72) stache = 1; if (r(16) < 0.22) beard = 1; if (r(20) < 0.3) f |= F.cane; if (r(21) < 0.4) f |= F.specs; }
  else if (kind === 'woman') {
    face = [4, 5, 6][Math.floor(r(14) * 3)]; const h2 = r(13) < 0.5; if (r(15) < 0.42) { hair = 'x_ortu'; head = h2 ? 'h_2' : 'h_3'; C.acc = P(SCARF, 19); top = !noCoat && !noSkirt && r(10) < 0.55 ? 'pardosu' : 'kazak'; } else { head = h2 ? 'h_0' : 'h_1'; hair = W({ s_long01: 1, s_ponytail01: 1.1, s_braid01: 0.8 }, 16); top = W({ wtisort: 1.4, gomlek: 1.2, kazak: 1.2 }, 10); }
    bot = top === 'pardosu' ? 'yok' : top !== 'wtisort' && !noSkirt && r(11) < (hair === 'x_ortu' ? 0.75 : 0.25) ? 'etek' : 'kot'; if (top === 'pardosu') { C.top = P(COATC, 12); C.bottom = '#2c2e38'; C.shoe = '#2a2628'; } if (bot === 'etek') C.bottom = P(SKIRTC, 17); if (r(21) < 0.14) f |= F.specs;
  } else if (kind === 'granny') { face = 7; hair = 'x_ortu'; C.acc = P(SCARF, 19); C.hair = P(GREY, 6); top = noCoat ? 'kazak' : r(10) < 0.5 ? 'pardosu' : 'kazak'; bot = top === 'pardosu' ? 'yok' : 'etek'; C.top = top === 'pardosu' ? P(COATC, 12) : P(['#7a6a72', '#5a6a72', '#7a7258', '#6a5048'], 12); C.bottom = top === 'pardosu' ? '#2c2e38' : P(SKIRTC, 17); C.shoe = '#2a2628'; if (r(21) < 0.4) f |= F.specs; }
  else { top = W({ tisort: 1.4, uzun: 1, kazak: 0.8 }, 10); bot = 'kot'; face = fem ? (r(14) < 0.5 ? 5 : 6) : r(14) < 0.5 ? 0 : 1; hair = fem ? 's_ponytail01' : r(15) < 0.5 ? 's_short01' : 's_short02'; C.bottom = P(['#34496f', '#41598a', '#3a4048', '#6a5a44'], 17); C.shoe = P(['#d0d0cc', '#8a2a2a', '#3a4a7a', '#26262a'], 7); }
  if (r(22) < 0.12 && !fem && !old && kind !== 'cop') f |= F.specs;
  f = (f | add) & ~not; if (f & F.apron) { if (!['kazak', 'uzun', 'tisort'].includes(top)) top = 'kazak'; x.push('x_onluk'); } if ((f & F.cap) && !x.includes('x_kasket') && kind !== 'cop' && !fem && rig !== 'K') { x.push('x_kasket'); hair = 's_alt'; }
  const sy = kid ? 0.82 + r(1) * 0.26 : 0.955 + r(1) * 0.09, w = kid ? 1 : 0.95 + r(2) * 0.12, T = tints(C), c0 = BODY.face.cells[0], cf = BODY.face.cells[face], tint = new Float32Array(24); for (let i = 0; i < 6; i++) tint.set(T[i + 1], i * 4);
  tint[3] = (cf[0] - c0[0]) / BODY.atlas; tint[7] = (cf[1] - c0[1]) / BODY.atlas; tint[11] = beard; tint[15] = stache;
  return { rig, parts: ['t_' + top, 'b_' + bot, head, hair, ...x], tint, C, face, beard, stache, a: [0, 0, f, 0], flags: f, sx: sy * w, sy, kid, fem, old, ph: r(30), tall: BODY.rigs[rig].tall * sy };
}
