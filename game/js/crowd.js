// Kedi ve köpekler: onlarcası birkaç çizim çağrısında; animasyonlar açılışta bir dokuya pişirilir. (İnsanlar: human.js)
// Anim: insanların da kullandığı klip oynatıcı.
import * as THREE from 'three';
import { hash } from './world.js';
import { blobMat } from './body.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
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

const sn = (t, f = 1, p = 0) => Math.sin(TAU * (t * f + p));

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
let _animal = null;
export function animalModel() {
  if (_animal) return _animal; const b = {}; for (const n of AB) { b[n] = new THREE.Object3D(); b[n].position.set(...AJ[n]); if (n !== 'body') { b[n].position.sub(V3(...AJ.body)); b.body.add(b[n]); } }
  return _animal = { ...bake(b, AB, ANIMAL), make: animalGeo, headBone: 1 };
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
const COLOR = 'int s = int(part.y + .5); vPc = s == 0 ? unp(iCol.x) : s == 1 ? unp(iCol.y) : s == 2 ? unp(iCol.z) : s == 3 ? unp(iCol.w) : vec3(.012);';
function patch(mat, model, depth) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBones = { value: model.tex };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD.replaceAll('HEADB', model.headBone + '.').replaceAll('HEADY', '.61'))
      .replace('#include <beginnormal_vertex>', depth ? '#include <beginnormal_vertex>' : 'mat4 BM = bMat(); vec3 objectNormal = mat3(BM) * normal;')
      .replace('#include <begin_vertex>', `${depth ? 'mat4 BM = bMat();' : COLOR}\nvec3 transformed = bShow() ? (BM * vec4(bPos(position), 1.)).xyz : vec3(0.);`);
    if (!depth) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPc;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPc;');
  };
  mat.customProgramCacheKey = () => 'hayvan-' + (depth ? 'd' : 'c'); return mat;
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
    const i = l.m.count++; _e.set(o.tilt || 0, o.h, 0, 'YXZ'); if (o.ride) _m.compose(o.ride.mesh.position, o.ride.mesh.quaternion, _s.set(L.sx, L.sy, L.sx)); else _m.makeRotationFromEuler(_e).scale(_s.set(L.sx, L.sy, L.sx)).setPosition(o.x, o.y + (o.tilt ? 0.12 : 0), o.z); l.m.setMatrixAt(i, _m);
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

// klip oynatıcı: yumuşak geçişli. alt: kişiye özgü çeşitler (ör. boş dururken eller cepte); cn: o an oynayan klip
export class Anim {
  constructor(clips, name, t = Math.random(), alt = {}) { this.c = clips; this.name = name; this.alt = alt; this.cn = alt[name] || name; this.t = t; this.rowA = this.rowB = 0; this.w = 0; this.k = 1; this.step(0, 0); }
  play(name, blend = 0.28) { if (name === this.name) return; this.name = name; if (this.c[this.swap(this.alt[name] || name, blend)].dur) this.t = 0; }
  // aynı hareketin başka çeşidine geç (adım fazı korunur)
  swap(cn, blend = 0.25) { this.rowB = this.rowA; this.w = 1; this.k = 1 / blend; return this.cn = cn; }
  // rate: adım fazıyla sürülen kliplerde rad/sn
  step(dt, rate) { const c = this.c[this.cn]; this.t += c.dur ? dt / c.dur : dt * rate / TAU; this.t -= Math.floor(this.t); this.rowA = c.start + this.t * c.n; if (this.w > 0) this.w = Math.max(0, this.w - dt * this.k); }
}

// ---------------------------------------------------------------- görünüş
const FUR = [['#c9a06a', '#efe3cf', '#8a6238'], ['#2b2622', '#4a4038', '#151210'], ['#e9e4da', '#ffffff', '#b98a55'], ['#7a5a3c', '#cdb393', '#4a3524'], ['#8c8a86', '#dcdad6', '#5c5a57'], ['#d98f3e', '#f6e6cc', '#a8611f']];
export function makeAnimal(seed, cat) {
  const R = (k) => hash(Math.floor(seed * 1e6) * 17 + k * 6151), c = FUR[Math.floor(R(1) * FUR.length)], s = cat ? 0.5 + R(2) * 0.08 : 0.95 + R(2) * 0.4;
  const f = (cat ? A.cat : A.dog) | (R(3) < 0.5 ? A.spots : 0) | (!cat && R(4) < 0.5 ? A.collar : 0);
  return { c: [pack(c[0]), pack(c[1]), pack(c[2]), pack(R(5) < 0.5 ? '#c1272d' : '#e0c22a')], a: [0, 0, f, 0], sx: s, sy: s, hs: cat ? 1.12 : 1, bw: 0.55, bl: 1.05, flags: f, cat, tall: 0.75 * s };
}
