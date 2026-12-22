// Kalabalık: onlarca insanı/hayvanı birkaç çizim çağrısında gösterir.
// Animasyonlar açılışta bir dokuya "pişirilir" (kemik matrisleri), köşe gölgelendiricisi oradan okur;
// işlemci kare başına yalnız konum + kare numarası yazar. Saç, başörtüsü, kasket, çanta, telefon gibi parçalar
// tek geometridedir; kişi başına bit bayraklarıyla açılıp kapanır.
import * as THREE from 'three';
import { hash } from './world.js';
import { animate, blobMat } from './people.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// renk yuvaları
const S = { skin: 0, hair: 1, top: 2, bottom: 3, shoe: 4, dark: 5, accent: 6, lip: 7, sleeve: 8, leg: 9, white: 10, coat: 11, tan: 12, tea: 13, inner: 14 };
// parça bayrakları (bit sırası)
export const F = { longHair: 1, shortHair: 2, scarf: 4, cap: 8, beard: 16, stache: 32, skirt: 64, coat: 128, phone: 256, bag: 512, pack: 1024, cane: 2048, glass: 4096, specs: 8192, apron: 16384, shortSleeve: 32768, vest: 65536 };
const bit = (f) => Math.log2(f) + 1;

// ---------------------------------------------------------------- geometri toplayıcı
class Parts {
  constructor() { this.p = []; this.n = []; this.a = []; }
  add(geo, bone, slot, flag = 0, m = null) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (m) g.applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      this.p.push(p[i], p[i + 1], p[i + 2]); this.n.push(n[i], n[i + 1], n[i + 2]); this.a.push(bone, slot, flag);
    }
    // sıfır alanlı üçgenleri at (kapsül uçları)
    const k = this.p.length - p.length;
    let w = k; for (let i = k; i < this.p.length; i += 9) {
      const P = this.p, ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
      if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-8) continue;
      if (w !== i) for (let j = 0; j < 9; j++) { P[w + j] = P[i + j]; this.n[w + j] = this.n[i + j]; this.a[w + j] = this.a[i + j]; } w += 9;
    }
    this.p.length = this.n.length = this.a.length = w;
  }
  geo(max) {
    const g = new THREE.InstancedBufferGeometry();
    // aynı köşeleri paylaş: kemik hesabı köşe başına yapıldığından yük üçte bire iner
    if (!this.ix) {
      const P = this.p, N = this.n, A = this.a, seen = new Map(), ix = [], p = [], n = [], a = [];
      for (let i = 0; i < P.length; i += 3) { const k = `${Math.round(P[i] * 5e3)},${Math.round(P[i + 1] * 5e3)},${Math.round(P[i + 2] * 5e3)},${Math.round(N[i] * 40)},${Math.round(N[i + 1] * 40)},${Math.round(N[i + 2] * 40)},${A[i]},${A[i + 1]},${A[i + 2]}`; let j = seen.get(k); if (j === undefined) { seen.set(k, j = p.length / 3); p.push(P[i], P[i + 1], P[i + 2]); n.push(N[i], N[i + 1], N[i + 2]); a.push(A[i], A[i + 1], A[i + 2]); } ix.push(j); }
      this.p = p; this.n = n; this.a = a; this.ix = ix;
    }
    g.setIndex(this.ix);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.a, 3));
    for (const k of ['iCol', 'iAux', 'iAnim']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    return g;
  }
}

// ---------------------------------------------------------------- insan
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upL', 'loL', 'upR', 'loR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR'];
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', upL: 'chest', loL: 'upL', upR: 'chest', loR: 'upR', thL: 'hips', shL: 'thL', ftL: 'shL', thR: 'hips', shR: 'thR', ftR: 'shR' };
const J = { hips: [0, 0.98, 0], spine: [0, 1.1, 0], chest: [0, 1.32, 0], neck: [0, 1.52, 0], head: [0, 1.6, 0], upL: [0.2, 1.46, 0], loL: [0.22, 1.18, 0], upR: [-0.2, 1.46, 0], loR: [-0.22, 1.18, 0], thL: [0.1, 0.95, 0], shL: [0.1, 0.52, 0], ftL: [0.1, 0.08, 0], thR: [-0.1, 0.95, 0], shR: [-0.1, 0.52, 0], ftR: [-0.1, 0.08, 0] };

function humanGeo(hi) {
  const P = new Parts(), B = (n) => BONES.indexOf(n), add = (g, b, s, f, m) => P.add(g, B(b), s, f, m);
  const cap = (r, len, seg) => new THREE.CapsuleGeometry(r, len, hi ? 3 : 1, seg || (hi ? 9 : 5));
  const ball = (r, a, b, ...rest) => new THREE.SphereGeometry(r, hi ? a : Math.min(a, 7), hi ? b : Math.min(b, 5), ...rest);
  const cyl = (a, b, h, seg, open) => new THREE.CylinderGeometry(a, b, h, hi ? seg : 7, 1, !!open);
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  // döner kesit: [yükseklik, yarıçap]… (alttan üste); q: önden arkaya basıklık
  const lathe = (pts, q = 1, seg = 0, ph = 0, len = TAU) => new THREE.LatheGeometry((hi ? pts : pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1)).map(([y, rr]) => new THREE.Vector2(rr, y)), seg || (hi ? 9 : 5), ph, len).scale(1, 1, q);
  const TORSO = [[1.08, 0.142], [1.16, 0.15], [1.27, 0.168], [1.37, 0.187], [1.435, 0.188], [1.478, 0.158], [1.51, 0.1], [1.535, 0.05]], grow = (k) => TORSO.map(([y, q]) => [y, q + k]);
  // gövde
  add(lathe(TORSO, 0.63, hi ? 14 : 8), 'chest', S.top);
  add(lathe([[1.0, 0.15], [1.06, 0.15], [1.12, 0.147], [1.2, 0.15]], 0.64, hi ? 12 : 8), 'spine', S.top);
  add(lathe([[0.84, 0.05], [0.87, 0.128], [0.94, 0.17], [1.0, 0.168], [1.06, 0.154]], 0.68, hi ? 12 : 8), 'hips', S.bottom);
  if (hi) add(lathe([[1.035, 0.161], [1.07, 0.158]], 0.68, 12), 'hips', S.dark, -bit(F.skirt)); // kemer
  add(lathe([[0.56, 0.244], [0.78, 0.216], [0.96, 0.19], [1.1, 0.17]], 0.82, hi ? 12 : 8), 'hips', S.coat, bit(F.coat));
  add(lathe(grow(0.013), 0.66, hi ? 14 : 8), 'chest', S.coat, bit(F.coat));
  if (hi) add(lathe(grow(0.019), 0.66, 3, Math.PI - 0.24, 0.48), 'chest', S.inner, bit(F.coat));
  add(lathe([[0.27, 0.272], [0.55, 0.243], [0.85, 0.208], [1.06, 0.166]], 0.8, hi ? 14 : 8), 'hips', S.bottom, bit(F.skirt));
  // boyun, baş
  add(cyl(0.052, 0.062, 0.12, 8, true), 'neck', S.skin, 0, T(0, 1.55, 0));
  add(ball(0.105, 14, 10).scale(0.94, 1.14, 1.02), 'head', S.skin, 0, T(0, 1.68, 0.005));
  if (hi) {
    add(ball(0.03, 6, 5).scale(0.72, 1.15, 1), 'head', S.skin, 0, T(0, 1.665, -0.1));
    for (const e of [-0.037, 0.037]) {
      add(ball(0.0165, 7, 5).scale(1.15, 0.75, 0.6), 'head', S.white, 0, T(e, 1.695, -0.0915));
      add(ball(0.0095, 6, 4).scale(1, 1, 0.7), 'head', S.dark, 0, T(e, 1.695, -0.101));
      add(box(0.042, 0.011, 0.02), 'head', S.hair, 0, T(e * 1.05, 1.724, -0.094));
      add(ball(0.03, 6, 4).scale(0.45, 1, 0.75), 'head', S.skin, -bit(F.scarf), T(e > 0 ? 0.099 : -0.099, 1.675, 0.01));
      add(new THREE.TorusGeometry(0.026, 0.0035, 4, 10), 'head', S.dark, bit(F.specs), T(e, 1.695, -0.108));
    }
    add(box(0.022, 0.004, 0.004), 'head', S.dark, bit(F.specs), T(0, 1.698, -0.11));
    add(box(0.042, 0.01, 0.012), 'head', S.lip, 0, T(0, 1.625, -0.093));
  }
  // başörtüsü: tepe kapalı, yüz açık
  add(ball(0.122, 14, 5, 0, TAU, 0, Math.PI * 0.3).scale(1, 1.1, 1.05), 'head', S.accent, bit(F.scarf), T(0, 1.69, 0.02));
  add(new THREE.SphereGeometry(0.122, hi ? 14 : 8, hi ? 6 : 3, Math.PI * 1.5 + 0.95, TAU - 1.9, Math.PI * 0.3, Math.PI * 0.45).scale(1, 1.1, 1.05), 'head', S.accent, bit(F.scarf), T(0, 1.69, 0.02));
  add(cyl(0.11, 0.18, 0.21, 12, true), 'neck', S.accent, bit(F.scarf), T(0, 1.52, 0.01));
  // saç
  const hairTop = (len) => ball(0.1125, 14, 9, 0, TAU, 0, Math.PI * len).rotateX(0.62).scale(1, 1.09, 1.07);
  add(hairTop(0.5), 'head', S.hair, bit(F.shortHair), T(0, 1.694, 0.013)); if (hi) add(ball(0.055, 9, 5).scale(1.55, 0.62, 0.9), 'head', S.hair, bit(F.shortHair), T(0.008, 1.783, -0.05));
  add(hairTop(0.56), 'head', S.hair, bit(F.longHair), T(0, 1.697, 0.015)); if (hi) add(ball(0.055, 9, 5).scale(1.6, 0.6, 0.85), 'head', S.hair, bit(F.longHair), T(-0.012, 1.782, -0.05));
  add(cap(0.082, 0.17).scale(1.2, 1, 0.6), 'head', S.hair, bit(F.longHair), T(0, 1.58, 0.07));
  if (hi) for (const x of [-0.092, 0.092]) add(cap(0.026, 0.14, 6).scale(0.7, 1, 1.2), 'head', S.hair, bit(F.longHair), T(x, 1.62, 0.0));
  add(ball(0.1, 10, 6, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.55, Math.PI * 0.4), 'head', S.hair, bit(F.beard), T(0, 1.665, -0.012));
  add(box(0.072, 0.018, 0.022), 'head', S.hair, bit(F.stache), T(0, 1.643, -0.1));
  // kasket
  add(ball(0.122, 12, 5, 0, TAU, 0, Math.PI * 0.5).scale(1.05, 0.66, 1.12), 'head', S.accent, bit(F.cap), T(0, 1.725, -0.002));
  add(cyl(0.1, 0.105, 0.014, 10).scale(1, 1, 0.75), 'head', S.accent, bit(F.cap), T(0, 1.735, -0.095));
  // kollar, bacaklar
  for (const sd of ['L', 'R']) {
    const k = sd === 'L' ? 1 : -1, x = k * 0.215, l = k * 0.1;
    add(lathe([[1.15, 0.02], [1.175, 0.044], [1.28, 0.053], [1.4, 0.061], [1.46, 0.058], [1.495, 0.036], [1.508, 0.004]]), 'up' + sd, S.top, 0, T(k * 0.206, 0, 0)); add(lathe([[0.925, 0.03], [0.96, 0.034], [1.08, 0.043], [1.17, 0.046], [1.205, 0.03], [1.22, 0.004]]), 'lo' + sd, S.sleeve, 0, T(x, 0, 0));
    if (hi) { add(ball(0.042, 7, 5).scale(0.62, 1.1, 0.95), 'lo' + sd, S.skin, 0, T(x, 0.905, -0.004)); add(cap(0.013, 0.05, 5).rotateX(0.5), 'lo' + sd, S.skin, 0, T(x - k * 0.008, 0.9, -0.042)); add(box(0.034, 0.055, 0.06), 'lo' + sd, S.skin, 0, T(x, 0.862, -0.012)); }
    else add(ball(0.05, 6, 4), 'lo' + sd, S.skin, 0, T(x, 0.9, 0));
    add(lathe([[0.485, 0.02], [0.51, 0.058], [0.62, 0.071], [0.8, 0.086], [0.93, 0.09], [0.985, 0.06]]), 'th' + sd, S.leg, 0, T(k * 0.093, 0, 0)); add(lathe([[0.075, 0.056], [0.13, 0.05], [0.3, 0.06], [0.4, 0.066], [0.52, 0.062], [0.56, 0.036], [0.575, 0.004]]), 'sh' + sd, S.leg, 0, T(l, 0, 0));
    if (hi) { add(box(0.094, 0.07, 0.2).translate(0, 0, -0.02), 'ft' + sd, S.shoe, 0, T(l, 0.045, 0)); add(ball(0.05, 8, 5).scale(0.95, 0.72, 1.1), 'ft' + sd, S.shoe, 0, T(l, 0.042, -0.125)); add(box(0.1, 0.02, 0.27), 'ft' + sd, S.dark, 0, T(l, 0.01, -0.045)); }
    else add(box(0.1, 0.08, 0.25), 'ft' + sd, S.shoe, 0, T(l, 0.04, -0.05));
  }
  // eşyalar
  add(box(0.072, 0.145, 0.012), 'loR', S.dark, bit(F.phone), T(-0.2, 0.86, -0.05));
  add(box(0.09, 0.27, 0.2), 'loL', S.accent, bit(F.bag), T(0.225, 0.66, 0)); if (hi) add(box(0.012, 0.09, 0.1), 'loL', S.accent, bit(F.bag), T(0.225, 0.83, 0));
  add(cap(0.11, 0.17).scale(1.05, 1, 0.62), 'chest', S.accent, bit(F.pack), T(0, 1.33, 0.15));
  add(cyl(0.012, 0.012, 0.86, 6), 'loR', S.tan, bit(F.cane), T(-0.215, 0.45, -0.05));
  add(cyl(0.024, 0.019, 0.075, 7), 'loR', S.tea, bit(F.glass), T(-0.215, 0.875, -0.055));
  add(box(0.3, 0.62, 0.02), 'hips', S.white, bit(F.apron), T(0, 0.84, -0.13)); add(box(0.22, 0.3, 0.02), 'chest', S.white, bit(F.apron), T(0, 1.3, -0.118));
  // polis: göğüs/sırt şeridi, omuz arması, kemer ve telsiz
  add(lathe([[1.29, 0.176], [1.315, 0.183], [1.345, 0.189], [1.365, 0.191]], 0.66, hi ? 14 : 8), 'chest', S.white, bit(F.vest));
  if (hi) { add(lathe([[1.0, 0.178], [1.05, 0.174]], 0.69, 12), 'hips', S.dark, bit(F.vest)); add(box(0.05, 0.1, 0.04), 'hips', S.dark, bit(F.vest), T(-0.17, 1.0, -0.03)); add(box(0.045, 0.09, 0.035), 'chest', S.dark, bit(F.vest), T(0.1, 1.4, -0.125)); add(box(0.05, 0.055, 0.012), 'chest', S.accent, bit(F.vest), T(-0.08, 1.4, -0.127)); add(box(0.07, 0.03, 0.02), 'head', S.white, bit(F.vest), T(0, 1.765, -0.122)); }
  return P;
}

// iskelet (yalnız pişirirken)
function rig() {
  const b = {}; for (const n of BONES) { b[n] = new THREE.Object3D(); b[n].name = n; }
  for (const n of BONES) { const q = PARENT[n] ? J[PARENT[n]] : [0, 0, 0]; b[n].position.set(J[n][0] - q[0], J[n][1] - q[1], J[n][2] - q[2]); if (PARENT[n]) b[PARENT[n]].add(b[n]); }
  return b;
}
const _q = new THREE.Quaternion();
// iki kemikli kol: el, gövdeye göre (x,y,z) noktasına uzanır (bağlama pozu koordinatları)
function reach(b, sd, x, y, z, px = 0, py = -1, pz = 0.35) {
  const k = sd === 'L' ? 1 : -1, sh = J['up' + sd], t = V3(x - sh[0], y - sh[1], z - sh[2]), L1 = 0.281, L2 = 0.28;
  const d = Math.min(Math.max(t.length(), 0.08), L1 + L2 - 0.004); t.setLength(d); const dir = t.clone().normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)), p = V3(px * k, py, pz); p.addScaledVector(dir, -p.dot(dir)).normalize();
  const el = dir.clone().multiplyScalar(a).addScaledVector(p, h);
  const up = b['up' + sd], lo = b['lo' + sd]; up.quaternion.setFromUnitVectors(V3(0.02 * k, -0.28, 0).normalize(), el.clone().normalize());
  _q.setFromUnitVectors(V3(-0.005 * k, -0.28, 0).normalize(), t.clone().sub(el).normalize()); lo.quaternion.copy(up.quaternion).invert().multiply(_q);
}
const sn = (t, f = 1, p = 0) => Math.sin(TAU * (t * f + p));
const stand = (b, t, k = 1) => { b.hips.rotation.z = 0.03 * k * sn(t); b.hips.position.x = 0.018 * k * sn(t); b.spine.rotation.z = -0.045 * k * sn(t); b.thL.rotation.z = b.thR.rotation.z = -0.03 * k * sn(t); b.thL.rotation.z += 0.05; b.thR.rotation.z -= 0.05; b.chest.rotation.x = 0.015 * sn(t, 2); };
const sitLegs = (b, sp = 0.12) => { b.hips.position.y = 0.53; b.thL.rotation.set(1.48, 0, sp); b.thR.rotation.set(1.48, 0, -sp); b.shL.rotation.x = b.shR.rotation.x = -1.5; };
const walkLegs = (b, t, v) => animate({ userData: { bones: b, s: 1, phase: TAU * t } }, 0, v);
// [kare sayısı, süre (sn; 0 = adım fazıyla sürülür), poz(b, t 0..1)]
const HUMAN = {
  walk: [24, 0, (b, t) => walkLegs(b, t, 1.4)],
  run: [20, 0, (b, t) => walkLegs(b, t, 6)],
  walkCall: [24, 0, (b, t) => { walkLegs(b, t, 1.4); reach(b, 'R', -0.115, 1.665, -0.03, 0.9, -0.6, 0.1); b.head.rotation.z = -0.1; }],
  scared: [20, 0, (b, t) => { walkLegs(b, t, 6); reach(b, 'L', 0.3 + 0.06 * sn(t), 1.86, -0.12, 0.9, 0, 0.2); reach(b, 'R', -0.3 + 0.06 * sn(t, 1, 0.3), 1.84, -0.12, 0.9, 0, 0.2); }],
  idle: [40, 5.5, (b, t) => { stand(b, t); b.head.rotation.y = 0.5 * Math.pow(Math.max(0, sn(t)), 2) - 0.4 * Math.pow(Math.max(0, sn(t, 1, 0.5)), 2); b.upL.rotation.z = 0.09; b.upR.rotation.z = -0.09; b.loL.rotation.x = b.loR.rotation.x = 0.18; }],
  behind: [32, 5, (b, t) => { stand(b, t, 0.7); reach(b, 'L', 0.06, 0.98, 0.2, 0.8, 0, 0.6); reach(b, 'R', -0.02, 1.0, 0.22, 0.8, 0, 0.6); b.head.rotation.y = 0.35 * sn(t); b.chest.rotation.x = 0.03; }],
  text: [32, 5, (b, t) => { stand(b, t, 0.6); b.head.rotation.x = -0.5; b.neck.rotation.x = -0.12; reach(b, 'R', -0.05, 1.27 + 0.004 * sn(t, 5), -0.27, 0.6, -1, 0); reach(b, 'L', 0.05 + 0.008 * sn(t, 6), 1.25, -0.25, 0.6, -1, 0); }],
  call: [36, 4.5, (b, t) => { stand(b, t); reach(b, 'R', -0.115, 1.665, -0.03, 0.9, -0.6, 0.1); b.head.rotation.z = -0.1; const g = Math.max(0, sn(t, 2)); reach(b, 'L', 0.24 + 0.08 * g, 1.05 + 0.2 * g, -0.22 - 0.1 * g, 0.5, -1, 0.3); b.head.rotation.x = 0.06 * sn(t, 3); }],
  talk: [48, 5, (b, t) => { stand(b, t, 0.8); const g = 0.5 + 0.5 * sn(t, 3), h = 0.5 + 0.5 * sn(t, 2, 0.3); reach(b, 'R', -0.2 - 0.1 * g, 1.16 + 0.16 * g, -0.3, 0.5, -1, 0.3); reach(b, 'L', 0.2 + 0.1 * h, 1.08 + 0.18 * h, -0.27, 0.5, -1, 0.3); b.head.rotation.x = 0.07 * sn(t, 4); b.head.rotation.y = 0.12 * sn(t, 1); }],
  listen: [36, 4.5, (b, t) => { stand(b, t, 0.7); reach(b, 'R', 0.1, 1.23, -0.2, 0.9, -0.5, -0.1); reach(b, 'L', -0.1, 1.19, -0.2, 0.9, -0.5, -0.1); const n = ss(0.5, 0.55, t) * (1 - ss(0.72, 0.78, t)); b.head.rotation.x = -0.05 - 0.1 * n * (0.5 + 0.5 * sn(t, 12)); }],
  laugh: [32, 2.6, (b, t) => { stand(b, t, 0.5); b.chest.rotation.x = 0.1 + 0.05 * sn(t, 6); b.head.rotation.x = 0.22 + 0.05 * sn(t, 6, 0.2); reach(b, 'R', -0.05, 1.15, -0.2, 0.8, -0.6, 0.2); reach(b, 'L', 0.22, 0.98, -0.1); }],
  wave: [20, 1.3, (b, t) => { stand(b, 0, 0.5); reach(b, 'R', -0.4 + 0.1 * sn(t, 2), 1.82, -0.12, 0.9, -0.4, 0.1); b.head.rotation.x = 0.05; b.upL.rotation.z = 0.09; }],
  angry: [24, 1.2, (b, t) => { stand(b, t, 0.4); const g = 0.5 + 0.5 * sn(t, 2); reach(b, 'R', -0.18, 1.5 + 0.16 * g, -0.34, 0.6, -1, 0.1); reach(b, 'L', 0.36, 1.05 + 0.05 * g, -0.12, 0.7, 0, 0.7); b.chest.rotation.x = -0.12; b.head.rotation.x = 0.06 * sn(t, 2); }],
  shout: [36, 3.2, (b, t) => { stand(b, t, 0.6); const g = ss(0.08, 0.2, t) * (1 - ss(0.6, 0.72, t)); reach(b, 'L', 0.2 - 0.12 * g, 1.05 + 0.56 * g, -0.16 - 0.03 * g, 0.9, -0.5, 0.1); reach(b, 'R', -0.28, 1.1 + 0.06 * sn(t, 2), -0.3); b.head.rotation.x = 0.16 * g; }],
  // kavga: gard, yumruk; polis: 'dur' işareti; tekme atan öfkeli sürücü
  guard: [20, 0.9, (b, t) => { const g = sn(t); b.hips.position.y = 0.945 + 0.008 * sn(t, 2); b.hips.rotation.y = -0.35; b.thL.rotation.x = 0.28; b.shL.rotation.x = -0.3; b.thR.rotation.x = -0.18; b.shR.rotation.x = -0.32; b.ftR.rotation.x = 0.35; b.chest.rotation.x = -0.12; b.chest.rotation.y = 0.1; reach(b, 'L', 0.1, 1.5 + 0.02 * g, -0.34, 0.8, -1, 0); reach(b, 'R', -0.1, 1.46 - 0.02 * g, -0.22, 0.8, -1, 0); b.head.rotation.y = 0.25; b.head.rotation.x = -0.06; }],
  punch: [20, 0.5, (b, t) => { const w = ss(0, 0.22, t) * (1 - ss(0.22, 0.36, t)), k = ss(0.22, 0.4, t) * (1 - ss(0.6, 1, t)); b.hips.position.y = 0.945; b.hips.rotation.y = -0.35 - 0.2 * w + 0.6 * k; b.thL.rotation.x = 0.32 + 0.1 * k; b.shL.rotation.x = -0.34; b.thR.rotation.x = -0.24; b.shR.rotation.x = -0.28; b.ftR.rotation.x = 0.4; b.chest.rotation.x = -0.12 - 0.14 * k; b.chest.rotation.y = 0.1 - 0.35 * w + 0.45 * k; reach(b, 'L', 0.12, 1.46, -0.24, 0.8, -1, 0); reach(b, 'R', -0.14 - 0.04 * w + 0.1 * k, 1.42 + 0.1 * k, -0.16 + 0.1 * w - 0.4 * k, 0.8, -0.8, 0); b.head.rotation.y = 0.25 - 0.3 * k; }],
  halt: [24, 1.6, (b, t) => { stand(b, t, 0.4); b.thL.rotation.z = 0.09; b.thR.rotation.z = -0.09; reach(b, 'R', -0.12, 1.5 + 0.012 * sn(t, 2), -0.52, 0.8, -1, 0); reach(b, 'L', 0.2, 1.08, -0.1, 0.9, -0.2, 0.6); b.chest.rotation.x = -0.05; b.head.rotation.x = 0.03 * sn(t, 2); }],
  stagger: [16, 0.6, (b, t) => { const k = 1 - ss(0.3, 1, t); stand(b, t, 0.4); b.chest.rotation.x = 0.28 * k; b.head.rotation.x = 0.32 * k; b.head.rotation.y = 0.4 * k; b.thR.rotation.x = -0.4 * k; b.shR.rotation.x = -0.25 * k; b.hips.position.y = 0.98 - 0.04 * k; reach(b, 'R', -0.04, 1.62 - 0.4 * (1 - k), -0.13, 0.9, -0.4, 0); b.upL.rotation.z = 0.7 * k + 0.09; }],
  cower: [20, 1.4, (b, t) => { b.hips.position.y = 0.72; b.thL.rotation.x = 1.0; b.thR.rotation.x = 0.8; b.shL.rotation.x = -1.6; b.shR.rotation.x = -1.4; b.ftL.rotation.x = 0.6; b.ftR.rotation.x = 0.6; b.chest.rotation.x = -0.45; b.head.rotation.x = -0.3; reach(b, 'L', 0.09, 1.78, -0.08 + 0.01 * sn(t, 4), 0.9, 0, -0.4); reach(b, 'R', -0.09, 1.78, -0.08, 0.9, 0, -0.4); }],
  sit: [36, 5.5, (b, t) => { sitLegs(b, 0.14); b.chest.rotation.x = -0.1 + 0.015 * sn(t, 2); reach(b, 'L', 0.17, 1.03, -0.3, 0.7, -0.5, 0.5); reach(b, 'R', -0.17, 1.03, -0.3, 0.7, -0.5, 0.5); b.head.rotation.y = 0.35 * sn(t); }],
  tea: [48, 8, (b, t) => { sitLegs(b, 0.12); const g = ss(0.45, 0.56, t) * (1 - ss(0.74, 0.86, t)); b.chest.rotation.x = -0.1; reach(b, 'R', -0.16 + 0.12 * g, 1.13 + 0.47 * g, -0.34 + 0.15 * g, 0.7, -0.8, 0.2); reach(b, 'L', 0.16, 1.05, -0.3, 0.7, -0.5, 0.5); b.head.rotation.x = 0.1 * g; b.head.rotation.y = 0.3 * sn(t) * (1 - g); }],
  sitTalk: [40, 4.4, (b, t) => { sitLegs(b, 0.16); const g = 0.5 + 0.5 * sn(t, 2), h = 0.5 + 0.5 * sn(t, 3, 0.2); b.chest.rotation.x = -0.14; reach(b, 'R', -0.2 - 0.1 * g, 1.16 + 0.17 * g, -0.32, 0.6, -1, 0.3); reach(b, 'L', 0.18 + 0.06 * h, 1.06 + 0.1 * h, -0.3, 0.6, -0.8, 0.3); b.head.rotation.x = 0.06 * sn(t, 4); }],
  kick: [20, 0.8, (b, t) => { const g = ss(0, 0.3, t) * (1 - ss(0.3, 0.5, t)), k = ss(0.3, 0.48, t) * (1 - ss(0.6, 1, t)); b.thR.rotation.x = -0.6 * g + 1.0 * k; b.shR.rotation.x = -1.1 * g - 0.1; b.thL.rotation.x = -0.05; b.shL.rotation.x = -0.12; b.hips.position.y = 0.965; b.upL.rotation.set(0.5 * k - 0.4 * g, 0, 0.5); b.upR.rotation.set(-0.5 * k + 0.3 * g, 0, -0.5); b.loL.rotation.x = b.loR.rotation.x = 0.5; }],
};

// ---------------------------------------------------------------- kedi / köpek
const AB = ['body', 'neck', 'tail', 'fl', 'fr', 'bl', 'br'], AJ = { body: [0, 0.42, 0], neck: [0, 0.5, -0.26], tail: [0, 0.48, 0.3], fl: [0.08, 0.38, -0.2], fr: [-0.08, 0.38, -0.2], bl: [0.08, 0.38, 0.2], br: [-0.08, 0.38, 0.2] };
export const A = { cat: 1, dog: 2, spots: 4, collar: 8 };
function animalGeo(hi) {
  const P = new Parts(), B = (n) => AB.indexOf(n), seg = hi ? 8 : 5, cap = (r, l) => new THREE.CapsuleGeometry(r, l, hi ? 3 : 1, seg), add = (g, b, s, f, m) => P.add(g, B(b), s, f, m), c = bit(A.cat), d = bit(A.dog);
  add(cap(0.11, 0.38).rotateX(Math.PI / 2).scale(0.95, 1.05, 1), 'body', 0, 0, T(0, 0.44, 0)); add(cap(0.085, 0.3).rotateX(Math.PI / 2), 'body', 1, 0, T(0, 0.405, -0.01));
  add(cap(0.1, 0.05).rotateX(Math.PI / 2), 'body', 2, bit(A.spots), T(0.03, 0.475, 0.06));
  add(cap(0.062, 0.12).rotateX(-0.75), 'neck', 0, 0, T(0, 0.535, -0.29));
  add(new THREE.SphereGeometry(0.088, seg + 2, seg).scale(0.95, 0.95, 1.05), 'neck', 0, 0, T(0, 0.61, -0.37));
  add(cap(0.042, 0.075).rotateX(Math.PI / 2), 'neck', 1, d, T(0, 0.585, -0.46)); add(new THREE.SphereGeometry(0.02, 6, 4), 'neck', 5, d, T(0, 0.6, -0.525));
  add(new THREE.SphereGeometry(0.036, 6, 5).scale(1.1, 0.8, 0.8), 'neck', 1, c, T(0, 0.585, -0.445)); if (hi) add(new THREE.SphereGeometry(0.009, 5, 4), 'neck', 5, c, T(0, 0.597, -0.474));
  for (const x of [-1, 1]) {
    add(new THREE.ConeGeometry(0.036, 0.075, 4), 'neck', 0, c, T(0.048 * x, 0.705, -0.36));
    add(new THREE.SphereGeometry(0.045, 6, 5).scale(0.42, 1.25, 0.8), 'neck', 2, d, T(0.088 * x, 0.62, -0.355));
    if (hi) add(new THREE.SphereGeometry(0.014, 6, 4), 'neck', 5, 0, T(0.04 * x, 0.628, -0.448));
  }
  add(new THREE.TorusGeometry(0.07, 0.012, 5, 10).rotateX(0.8), 'neck', 3, bit(A.collar), T(0, 0.535, -0.3));
  add(cap(0.022, 0.24).rotateX(0.75), 'tail', 0, d, T(0, 0.57, 0.39)); add(cap(0.017, 0.32).rotateX(0.4), 'tail', 0, c, T(0, 0.64, 0.37));
  for (const [n, x, z] of [['fl', 0.08, -0.2], ['fr', -0.08, -0.2], ['bl', 0.08, 0.2], ['br', -0.08, 0.2]]) { add(cap(0.036, 0.26), n, 0, 0, T(x, 0.22, z)); add(cap(0.034, 0.03).rotateX(Math.PI / 2), n, 1, 0, T(x, 0.035, z - 0.02)); }
  return P;
}
const legs = (b, t, a) => { b.fl.rotation.x = a * sn(t); b.br.rotation.x = a * sn(t, 1, 0.08); b.fr.rotation.x = -a * sn(t); b.bl.rotation.x = -a * sn(t, 1, 0.08); };
const ANIMAL = {
  walk: [20, 0, (b, t) => { legs(b, t, 0.45); b.neck.rotation.x = 0.05 * sn(t, 2); b.tail.rotation.y = 0.25 * sn(t); b.body.position.y = 0.42 + 0.008 * sn(t, 2); }],
  run: [16, 0, (b, t) => { b.fl.rotation.x = 0.95 * sn(t); b.fr.rotation.x = 0.95 * sn(t, 1, 0.1); b.bl.rotation.x = -0.95 * sn(t); b.br.rotation.x = -0.95 * sn(t, 1, 0.1); b.body.rotation.x = 0.1 * sn(t, 1, 0.25); b.body.position.y = 0.44 + 0.04 * sn(t, 1, 0.1); b.tail.rotation.x = -0.4; }],
  stand: [32, 3.4, (b, t) => { b.neck.rotation.y = 0.55 * sn(t); b.neck.rotation.x = 0.08 * sn(t, 2); b.tail.rotation.y = 0.5 * sn(t, 5); }],
  sit: [32, 4, (b, t) => { b.body.rotation.x = 0.62; b.body.position.y = 0.33; b.fl.rotation.x = b.fr.rotation.x = -0.62; b.bl.rotation.x = b.br.rotation.x = 0.85; b.neck.rotation.x = -0.45; b.neck.rotation.y = 0.45 * sn(t); b.tail.rotation.set(-1.0, 0.35 * sn(t, 2), 0); }],
  sleep: [24, 4, (b, t) => { b.body.position.y = 0.135 + 0.006 * sn(t); b.fl.rotation.x = b.fr.rotation.x = 1.5; b.bl.rotation.x = b.br.rotation.x = 1.45; b.neck.rotation.x = -0.75; b.neck.rotation.y = 0.5; b.tail.rotation.set(-0.9, 1.0, 0); }],
};

// ---------------------------------------------------------------- pişirme
function bake(bones, order, clips) {
  const root = bones[order[0]], inv = order.map((n) => { root.updateMatrixWorld(true); return bones[n].matrixWorld.clone().invert(); });
  const rest = order.map((n) => bones[n].position.clone()), rows = Object.values(clips).reduce((s, c) => s + c[0] + 1, 0), W = order.length * 3, data = new Float32Array(W * rows * 4), out = {}; let r = 0; const m = new THREE.Matrix4();
  for (const [name, [n, dur, pose]] of Object.entries(clips)) {
    out[name] = { start: r, n, dur };
    for (let f = 0; f <= n; f++, r++) {
      order.forEach((k, i) => { bones[k].position.copy(rest[i]); bones[k].rotation.set(0, 0, 0); });
      pose(bones, (f % n) / n); root.updateMatrixWorld(true);
      order.forEach((k, i) => { m.multiplyMatrices(bones[k].matrixWorld, inv[i]); const e = m.elements, o = (r * W + i * 3) * 4; for (let q = 0; q < 3; q++) { data[o + q * 4] = e[q]; data[o + q * 4 + 1] = e[4 + q]; data[o + q * 4 + 2] = e[8 + q]; data[o + q * 4 + 3] = e[12 + q]; } });
    }
  }
  const tex = new THREE.DataTexture(data, W, rows, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; return { tex, clips: out };
}
let _human = null, _animal = null;
export function humanModel() { return _human ??= { ...bake(rig(), BONES, HUMAN), make: humanGeo, headBone: 4, human: 1 }; }
export function animalModel() {
  if (_animal) return _animal; const b = {}; for (const n of AB) { b[n] = new THREE.Object3D(); b[n].position.set(...AJ[n]); if (n !== 'body') { b[n].position.sub(V3(...AJ.body)); b.body.add(b[n]); } }
  return _animal = { ...bake(b, AB, ANIMAL), make: animalGeo, headBone: 1, human: 0 };
}

// ---------------------------------------------------------------- gölgelendirici
const HEAD = `
attribute vec3 part; attribute vec4 iCol, iAux, iAnim; uniform highp sampler2D uBones; varying vec3 vPc;
mat4 bRow(int y, int b){ vec4 a = texelFetch(uBones, ivec2(b * 3, y), 0), c = texelFetch(uBones, ivec2(b * 3 + 1, y), 0), d = texelFetch(uBones, ivec2(b * 3 + 2, y), 0); return transpose(mat4(a, c, d, vec4(0., 0., 0., 1.))); }
mat4 bAt(float r, int b){ float f = floor(r); if (r - f < .002) return bRow(int(f), b); return bRow(int(f), b) * (1. - (r - f)) + bRow(int(f) + 1, b) * (r - f); }
mat4 bMat(){ int b = int(part.x + .5); mat4 m = bAt(iAnim.x, b); if (iAnim.z > .004) m = m * (1. - iAnim.z) + bAt(iAnim.y, b) * iAnim.z; return m; }
bool bShow(){ int f = int(abs(part.z) + .5); if (f == 0) return true; bool on = ((int(iAux.z + .5) >> (f - 1)) & 1) == 1; return part.z > 0. ? on : !on; }
vec3 unp(float v){ int i = int(v + .5); return pow(vec3(float((i >> 16) & 255), float((i >> 8) & 255), float(i & 255)) / 255., vec3(2.2)); }
vec3 bPos(vec3 p){ if (abs(part.x - HEADB) < .5) p = vec3(p.x, HEADY, p.z) * vec3(iAnim.w, 1., iAnim.w) + vec3(0., (p.y - HEADY) * iAnim.w, 0.); return p; }
`;
const COLOR = {
  1: `int s = int(part.y + .5); int fl = int(iAux.z + .5); vec3 skin = unp(iCol.x), c = skin;
if (s == 1) c = unp(iCol.y); else if (s == 2) c = unp(iCol.z); else if (s == 3) c = unp(iCol.w); else if (s == 4) c = unp(iAux.x); else if (s == 5) c = vec3(.012); else if (s == 6) c = unp(iAux.y);
else if (s == 7) c = skin * vec3(.62, .42, .42); else if (s == 8) c = ((fl >> 15) & 1) == 1 ? skin : unp(iCol.z) * (((fl >> 7) & 1) == 1 ? .72 : 1.); else if (s == 9) c = ((fl >> 6) & 1) == 1 ? unp(iAux.x) : unp(iCol.w); else if (s == 10) c = vec3(.82, .8, .76);
else if (s == 11) c = unp(iCol.z) * .72; else if (s == 12) c = vec3(.25, .13, .06); else if (s == 13) c = vec3(.42, .07, .015); else if (s == 14) c = mix(unp(iAux.y), vec3(.7), .55);
if (s == 2 && ((fl >> 7) & 1) == 1) c *= .72; vPc = c;`,
  0: `int s = int(part.y + .5); vPc = s == 0 ? unp(iCol.x) : s == 1 ? unp(iCol.y) : s == 2 ? unp(iCol.z) : s == 3 ? unp(iCol.w) : vec3(.012);`,
};
function patch(mat, model, depth) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBones = { value: model.tex }; const y = model.human ? '1.6' : '.61';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD.replaceAll('HEADB', model.headBone + '.').replaceAll('HEADY', y))
      .replace('#include <beginnormal_vertex>', depth ? '#include <beginnormal_vertex>' : 'mat4 BM = bMat(); vec3 objectNormal = mat3(BM) * normal;')
      .replace('#include <begin_vertex>', `${depth ? 'mat4 BM = bMat();' : COLOR[model.human]}\nvec3 transformed = bShow() ? (BM * vec4(bPos(position), 1.)).xyz : vec3(0.);`);
    if (!depth) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPc;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPc;');
  };
  mat.customProgramCacheKey = () => `crowd-${model.human}-${depth ? 'd' : 'c'}`; return mat;
}

const pack = (hex) => parseInt(hex.slice(1), 16);
const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _f = new THREE.Frustum(), _sp = new THREE.Sphere(new THREE.Vector3(), 1.4);
export class Crowd {
  constructor(scene, model, { max = 64, maxHi = 16, hiDist = 14, shadows = false, blob = false, name = 'kalabalık' } = {}) {
    this.model = model; this.clips = model.clips; this.hiDist = hiDist; this.shadows = shadows; this.lv = [];
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.86 }), model, false), dm = shadows ? patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), model, true) : null;
    for (const hi of [true, false]) {
      const n = hi ? maxHi : max, geo = model.make(hi).geo(n), m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.name = name; m.castShadow = shadows; m.receiveShadow = true; if (dm) m.customDepthMaterial = dm; m.userData.crowd = true;
      scene.add(m); this.lv.push({ m, n, a: [geo.attributes.iCol, geo.attributes.iAux, geo.attributes.iAnim] });
    }
    if (blob) { const b = this.blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.05, 0.95).rotateX(-Math.PI / 2), blobMat(), max); b.instanceMatrix.setUsage(THREE.DynamicDrawUsage); b.frustumCulled = false; b.count = 0; b.renderOrder = 1; scene.add(b); }
  }
  // kare başı
  begin(cam) { for (const l of this.lv) l.m.count = 0; if (this.blob) this.blob.count = 0; cam.updateMatrixWorld(); _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.cx = cam.position.x; this.cz = cam.position.z; this.cy = cam.position.y; }
  // o: { x, y, z, h (yön), look, rowA, rowB, w, tilt }
  draw(o) {
    const d = Math.hypot(o.x - this.cx, o.z - this.cz, (o.y - this.cy) * 0.6), L = o.look; _sp.center.set(o.x, o.y + 0.9, o.z);
    if (!_f.intersectsSphere(_sp) && !(this.shadows && d < 22)) return false;
    let l = this.lv[d < this.hiDist ? 0 : 1]; if (l.m.count >= l.n) { l = this.lv[1]; if (l.m.count >= l.n) return false; }
    const i = l.m.count++; _e.set(o.tilt || 0, o.h, 0, 'YXZ'); _m.makeRotationFromEuler(_e).scale(_s.set(L.sx, L.sy, L.sx)).setPosition(o.x, o.y + (o.tilt ? 0.12 : 0), o.z); l.m.setMatrixAt(i, _m);
    const [c, a, n] = l.a; c.array.set(L.c, i * 4); a.array.set(L.a, i * 4); const k = i * 4; if (o.mask) a.array[k + 2] = L.a[2] & ~o.mask; const far = d > 16; n.array[k] = far ? Math.floor(o.rowA) : o.rowA; n.array[k + 1] = o.rowB; n.array[k + 2] = far && d > 32 ? 0 : o.w; // uzakta ara kare hesaplanmaz
    n.array[k + 3] = L.hs;
    if (this.blob && d < 60) { _m.makeScale(L.sx * (L.bw || 1), 1, L.sx * (L.bl || 1)).setPosition(o.x, o.y + 0.035, o.z); this.blob.setMatrixAt(this.blob.count++, _m); }
    return true;
  }
  end() {
    for (const { m, a } of this.lv) { m.visible = m.count > 0; if (!m.count) continue; for (const b of [m.instanceMatrix, ...a]) { b.clearUpdateRanges(); b.addUpdateRange(0, m.count * b.itemSize); b.needsUpdate = true; } }
    if (this.blob) { const b = this.blob; b.visible = b.count > 0; if (b.count) { b.instanceMatrix.clearUpdateRanges(); b.instanceMatrix.addUpdateRange(0, b.count * 16); b.instanceMatrix.needsUpdate = true; } }
  }
}

// klip oynatıcı: yumuşak geçişli
export class Anim {
  constructor(clips, name, t = Math.random()) { this.c = clips; this.name = name; this.t = t; this.rowA = this.rowB = 0; this.w = 0; this.k = 1; this.step(0, 0); }
  play(name, blend = 0.28) { if (name === this.name) return; this.rowB = this.rowA; this.w = 1; this.k = 1 / blend; this.name = name; if (this.c[name].dur) this.t = 0; }
  // rate: adım fazıyla sürülen kliplerde rad/sn
  step(dt, rate) { const c = this.c[this.name]; this.t += c.dur ? dt / c.dur : dt * rate / TAU; this.t -= Math.floor(this.t); this.rowA = c.start + this.t * c.n; if (this.w > 0) this.w = Math.max(0, this.w - dt * this.k); }
}

// ---------------------------------------------------------------- görünüş
const SKIN = ['#e8bf9a', '#d9a77f', '#c68e63', '#b98458', '#f0cfb0', '#e0b48c'], HAIR = ['#1c1410', '#2a1f18', '#3b2b1d', '#5a4030', '#15110e', '#6b4a2a', '#7a5230'], GREY = ['#8a8a8a', '#b9b9b9', '#d6d4d0', '#6e6a66'];
const TOPS = ['#2b3a55', '#3d3d3d', '#7a2a2a', '#4a5a3a', '#7a6a50', '#1f1f22', '#5a7ea8', '#a8482f', '#e2ded4', '#3a4a5a', '#6a4a6a', '#c9a24a', '#b7b2a6', '#2f6b5a', '#c2566a', '#33558c', '#8c1f28', '#efe9dc'];
const BOT = ['#22283a', '#2a2a2c', '#3a3530', '#1f2a44', '#4a4a4a', '#5a4a3a', '#30363d', '#2c3f63', '#6b5f4c', '#39507a'], SHOE = ['#1a1a1a', '#4a3a2a', '#d8d8d4', '#2b2b30', '#7a2a2a', '#5a5a5e'];
const SCARF = ['#7a2a3a', '#2a3a5a', '#6a5a4a', '#3a5a4a', '#8a7a9a', '#c9b48a', '#4a3a5a', '#b06a5a', '#d9c7b8', '#25323f'], KID = ['#d8412f', '#2f7fd8', '#f0b429', '#3aa655', '#e86aa6', '#7a4fd0', '#ffffff', '#f07f2f'], BAG = ['#d9d9d9', '#f0c419', '#c1272d', '#1d6fb8', '#2e8b57', '#9b6b43'];
// kind: man | woman | elder | granny | boy | girl | vendor | cop
export function makeLook(seed, kind, add = 0, not = 0) {
  const R = (k) => hash(Math.floor(seed * 1e6) * 31 + k * 7919), P = (a, k) => a[Math.floor(R(k) * a.length)];
  const kid = kind === 'boy' || kind === 'girl', fem = kind === 'woman' || kind === 'granny' || kind === 'girl', old = kind === 'elder' || kind === 'granny';
  let f = 0, acc = P(BAG, 9), top = P(kid ? KID : TOPS, 3), bottom = P(BOT, 4);
  if (kind === 'man' || kind === 'vendor') { f |= F.shortHair; if (R(10) < 0.34) f |= F.beard; else if (R(10) < 0.62) f |= F.stache; if (R(11) < 0.32) f |= F.coat; else if (R(12) < 0.4) f |= F.shortSleeve; }
  else if (kind === 'cop') { f |= F.cap | F.shortHair | F.vest; if (R(10) < 0.3) f |= F.stache; acc = '#16203a'; top = '#1c2b4d'; bottom = '#171d2c'; }
  else if (kind === 'elder') { f |= R(10) < 0.72 ? F.cap : F.shortHair; f |= R(11) < 0.75 ? F.stache : F.beard; if (R(12) < 0.7) f |= F.coat; if (R(13) < 0.3) f |= F.cane; if (R(14) < 0.4) f |= F.specs; acc = P(['#4a4038', '#3a3a3e', '#5d5648', '#2f3338'], 15); top = P(['#4a4640', '#3d4238', '#5a5248', '#39404c', '#6a5a48'], 16); }
  else if (kind === 'woman') { if (R(10) < 0.42) { f |= F.scarf; acc = P(SCARF, 15); if (R(11) < 0.6) f |= F.skirt; if (R(12) < 0.5) f |= F.coat; } else { f |= F.longHair; if (R(11) < 0.2) f |= F.skirt; if (R(12) < 0.3) f |= F.shortSleeve; else if (R(13) < 0.3) f |= F.coat; } if (R(14) < 0.12) f |= F.specs; }
  else if (kind === 'granny') { f |= F.scarf | F.skirt | F.coat; acc = P(SCARF, 15); if (R(13) < 0.4) f |= F.specs; }
  else { f |= fem ? F.longHair : F.shortHair; if (R(12) < 0.6) f |= F.shortSleeve; }
  if (R(17) < 0.14 && !fem && !old) f |= F.specs;
  f = (f | add) & ~not; const H = kid ? 0.62 + R(1) * 0.16 : (fem ? 0.915 + R(1) * 0.07 : 0.96 + R(1) * 0.09) * (old ? 0.965 : 1), w = kid ? 0.98 : old ? 1.06 + R(2) * 0.12 : 0.94 + R(2) * 0.17;
  return { c: [pack(P(SKIN, 5)), pack(old ? P(GREY, 6) : P(HAIR, 6)), pack(kind === 'vendor' ? '#efe9dc' : top), pack(bottom)], a: [pack(kind === 'cop' ? '#141416' : P(SHOE, 7)), pack(acc), f, 0], sx: H * w, sy: H, hs: kid ? 1.28 : 1, flags: f, kid, fem, old, tall: 1.78 * H * (kid ? 1.06 : 1) };
}
const FUR = [['#c9a06a', '#efe3cf', '#8a6238'], ['#2b2622', '#4a4038', '#151210'], ['#e9e4da', '#ffffff', '#b98a55'], ['#7a5a3c', '#cdb393', '#4a3524'], ['#8c8a86', '#dcdad6', '#5c5a57'], ['#d98f3e', '#f6e6cc', '#a8611f']];
export function makeAnimal(seed, cat) {
  const R = (k) => hash(Math.floor(seed * 1e6) * 17 + k * 6151), c = FUR[Math.floor(R(1) * FUR.length)], s = cat ? 0.5 + R(2) * 0.08 : 0.95 + R(2) * 0.4;
  const f = (cat ? A.cat : A.dog) | (R(3) < 0.5 ? A.spots : 0) | (!cat && R(4) < 0.5 ? A.collar : 0);
  return { c: [pack(c[0]), pack(c[1]), pack(c[2]), pack(R(5) < 0.5 ? '#c1272d' : '#e0c22a')], a: [0, 0, f, 0], sx: s, sy: s, hs: cat ? 1.12 : 1, bw: 0.55, bl: 1.05, flags: f, cat, tall: 0.75 * s };
}
