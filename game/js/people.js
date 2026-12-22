// İnsanlar: iskeletli (skinned) özgün karakter modeli, yürüme/koşma animasyonu, kaldırımda gezen yayalar.
import * as THREE from 'three';
import { clamp, hash } from './world.js';

const SKIN = ['#e8bf9a', '#d9a77f', '#c68e63', '#a8744f', '#f0cfb0'];
const HAIR = ['#1c1410', '#2a1f18', '#3b2b1d', '#5a4030', '#8a8a8a', '#b9b9b9', '#6b4a2a'];
const TOPS = ['#2b3a55', '#3d3d3d', '#6b2a2a', '#4a5a3a', '#7a6a50', '#1f1f22', '#5a6e8a', '#8a3d2a', '#d8d4cc', '#3a4a5a', '#6a4a6a', '#9a8a6a', '#b7b2a6'];
const BOTTOMS = ['#22283a', '#2a2a2c', '#3a3530', '#1f2a44', '#4a4a4a', '#5a4a3a', '#30363d'];
const SCARF = ['#7a2a3a', '#2a3a5a', '#6a5a4a', '#3a5a4a', '#8a7a9a', '#c9b48a', '#4a3a5a', '#b06a5a'];
const lin = (h) => new THREE.Color(h);
const pick = (a, r) => a[Math.floor(r * a.length)];

// kemik sırası
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'upL', 'loL', 'upR', 'loR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR'];
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', upL: 'chest', loL: 'upL', upR: 'chest', loR: 'upR', thL: 'hips', shL: 'thL', ftL: 'shL', thR: 'hips', shR: 'thR', ftR: 'shR' };

export function makePerson(opt = {}) {
  const r = opt.seed ?? Math.random();
  const R = (k) => hash(Math.floor(r * 1e6) * 31 + k);
  const female = opt.female ?? R(1) < 0.5;
  const H = opt.height ?? (female ? 1.6 + R(2) * 0.12 : 1.7 + R(2) * 0.14), s = H / 1.75;
  const build = 0.9 + R(3) * 0.35;
  const skin = lin(opt.skin || pick(SKIN, R(4))), hair = lin(opt.hair || pick(HAIR, R(5)));
  const top = lin(opt.top || pick(TOPS, R(6))), bottom = lin(opt.bottom || pick(BOTTOMS, R(7))), shoe = lin(opt.shoe || (R(8) < 0.5 ? '#1a1a1a' : '#4a3a2a'));
  const scarf = female && (opt.scarf ?? R(9) < 0.55);
  const skirt = female && !opt.noSkirt && R(10) < 0.45;
  const coat = R(11) < 0.35;
  // eklem konumları (bind pozu)
  const J = {
    hips: [0, 0.98 * s, 0], spine: [0, 1.1 * s, 0], chest: [0, 1.32 * s, 0], neck: [0, 1.52 * s, 0], head: [0, 1.6 * s, 0],
    upL: [0.2 * s * build, 1.46 * s, 0], loL: [0.22 * s * build, 1.18 * s, 0], upR: [-0.2 * s * build, 1.46 * s, 0], loR: [-0.22 * s * build, 1.18 * s, 0],
    thL: [0.1 * s, 0.95 * s, 0], shL: [0.1 * s, 0.52 * s, 0], ftL: [0.1 * s, 0.08 * s, 0],
    thR: [-0.1 * s, 0.95 * s, 0], shR: [-0.1 * s, 0.52 * s, 0], ftR: [-0.1 * s, 0.08 * s, 0],
  };
  const pos = [], nor = [], col = [], si = [], sw = [];
  const add = (geo, bone, color, m) => {
    const g = geo.index ? geo.toNonIndexed() : geo; if (m) g.applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array, b = BONES.indexOf(bone);
    for (let i = 0; i < p.length / 3; i++) { pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); nor.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]); col.push(color.r, color.g, color.b); si.push(b, 0, 0, 0); sw.push(1, 0, 0, 0); }
  };
  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const capsule = (r0, len, seg = 8) => new THREE.CapsuleGeometry(r0, len, 3, seg);
  // döner kesit: [yükseklik, yarıçap]… (alttan üste, 1,75 m'lik boya göre); q: önden arkaya basıklık
  const lathe = (pts, q = 1, w = 1, seg = 10) => new THREE.LatheGeometry(pts.map(([y, k]) => new THREE.Vector2(k * s * w, y * s)), seg).scale(1, 1, q);
  const TORSO = [[1.08, 0.142], [1.16, 0.15], [1.27, 0.168], [1.37, 0.187], [1.435, 0.188], [1.478, 0.158], [1.51, 0.1], [1.535, 0.05]];
  // gövde
  const bw = 0.55 + build * 0.45, ct = coat ? top.clone().multiplyScalar(0.8) : top;
  add(lathe(TORSO, 0.64, bw, 16), 'chest', ct);
  add(lathe([[1.0, 0.15], [1.06, 0.15], [1.12, 0.147], [1.2, 0.15]], 0.65, bw, 14), 'spine', ct);
  add(lathe([[0.84, 0.05], [0.87, 0.128], [0.94, 0.17], [1.0, 0.168], [1.06, 0.154]], 0.68, bw, 14), 'hips', bottom);
  if (!skirt) add(lathe([[1.035, 0.161], [1.07, 0.158]], 0.68, bw, 14), 'hips', lin('#15120f')); // kemer
  if (coat) add(lathe([[0.56, 0.244], [0.78, 0.216], [0.96, 0.19], [1.1, 0.17]], 0.82, bw, 14), 'hips', ct);
  if (skirt) add(lathe([[0.27, 0.262], [0.55, 0.226], [0.85, 0.186], [1.05, 0.162]], 0.8, bw, 16), 'hips', bottom);
  // boyun, baş
  add(new THREE.CylinderGeometry(0.05 * s, 0.06 * s, 0.12 * s, 8), 'neck', skin, T(0, 1.55 * s, 0));
  add(new THREE.SphereGeometry(0.105 * s, 14, 10).scale(0.95, 1.12, 1.02), 'head', skin, T(0, 1.68 * s, 0.005));
  // yüz: önü arkadan ayırt edilsin (model -z yönüne bakar)
  add(new THREE.SphereGeometry(0.032 * s, 6, 5).scale(0.75, 1.1, 1), 'head', skin, T(0, 1.66 * s, -0.1 * s)); // burun
  const eye = lin('#17110c'), brow = hair.clone().multiplyScalar(0.9), lip = skin.clone().multiplyScalar(0.62);
  for (const ex of [-0.036, 0.036]) {
    add(new THREE.SphereGeometry(0.014 * s, 6, 4), 'head', eye, T(ex * s, 1.695 * s, -0.092 * s)); // göz
    add(new THREE.BoxGeometry(0.042 * s, 0.011 * s, 0.02 * s), 'head', brow, T(ex * 1.05 * s, 1.722 * s, -0.094 * s)); // kaş
    add(new THREE.SphereGeometry(0.03 * s, 6, 4).scale(0.45, 1, 0.75), 'head', skin, T(ex / 0.036 * 0.1 * s, 1.675 * s, 0.01 * s)); // kulak
  }
  add(new THREE.BoxGeometry(0.04 * s, 0.009 * s, 0.012 * s), 'head', lip, T(0, 1.625 * s, -0.093 * s)); // ağız
  if (scarf) {
    // başörtüsü: tepe kapalı, yüz açık
    const sc = lin(pick(SCARF, R(12)));
    add(new THREE.SphereGeometry(0.122 * s, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.3).scale(1, 1.1, 1.05), 'head', sc, T(0, 1.69 * s, 0.02 * s));
    add(new THREE.SphereGeometry(0.122 * s, 14, 6, Math.PI * 1.5 + 0.95, Math.PI * 2 - 1.9, Math.PI * 0.3, Math.PI * 0.45).scale(1, 1.1, 1.05), 'head', sc, T(0, 1.69 * s, 0.02 * s));
    add(new THREE.CylinderGeometry(0.11 * s, 0.17 * s, 0.2 * s, 12), 'neck', sc, T(0, 1.52 * s, 0.01));
  } else {
    // saç arkaya doğru eğik: alında saç çizgisi yüksek, ensede alçak
    const long = female && R(13) < 0.8;
    add(new THREE.SphereGeometry(0.1125 * s, 16, 10, 0, Math.PI * 2, 0, Math.PI * (long ? 0.56 : 0.5)).rotateX(0.62).scale(1, 1.09, 1.07), 'head', hair, T(0, 1.695 * s, 0.013 * s));
    add(new THREE.SphereGeometry(0.055 * s, 10, 6).scale(1.55, 0.62, 0.9), 'head', hair, T(0.008 * s, 1.783 * s, -0.05 * s)); // perçem
    if (long) add(capsule(0.08 * s, 0.18 * s).scale(1.2, 1, 0.6), 'head', hair, T(0, 1.58 * s, 0.07 * s));
    if (!female && R(14) < 0.45) add(new THREE.SphereGeometry(0.1 * s, 10, 6, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.55, Math.PI * 0.4), 'head', hair.clone().multiplyScalar(0.8), T(0, 1.665 * s, -0.012 * s)); // sakal (yalnız önde)
  }
  // açık ceketin altından görünen tişört (göğüs önü)
  const inner = opt.inner ? lin(opt.inner) : coat && R(16) < 0.6 ? lin(pick(TOPS, R(17))) : null;
  if (inner) add(capsule(0.06 * s, 0.24 * s, 8).scale(1, 1, 0.35), 'chest', inner, T(0, 1.33 * s, -0.099 * s * bw));
  // kollar
  for (const sd of ['L', 'R']) {
    const x = (sd === 'L' ? 1 : -1) * 0.215 * s * build;
    add(lathe([[1.15, 0.02], [1.175, 0.044], [1.28, 0.053], [1.4, 0.061], [1.46, 0.058], [1.495, 0.036], [1.508, 0.004]]), 'up' + sd, ct, T((sd === 'L' ? 1 : -1) * 0.206 * s * build, 0, 0));
    add(lathe([[0.925, 0.03], [0.96, 0.034], [1.08, 0.043], [1.17, 0.046], [1.205, 0.03], [1.22, 0.004]]), 'lo' + sd, coat || R(15) < 0.6 ? ct : skin, T(x, 0, 0));
    add(new THREE.SphereGeometry(0.05 * s, 8, 6), 'lo' + sd, skin, T(x, 0.9 * s, 0));
    const lx = (sd === 'L' ? 1 : -1) * 0.1 * s;
    add(lathe([[0.485, 0.02], [0.51, 0.058], [0.62, 0.071], [0.8, 0.086], [0.93, 0.09], [0.985, 0.06]]), 'th' + sd, skirt ? skin : bottom, T(lx * 0.93, 0, 0));
    add(lathe([[0.075, 0.056], [0.13, 0.05], [0.3, 0.06], [0.4, 0.066], [0.52, 0.062], [0.56, 0.036], [0.575, 0.004]]), 'sh' + sd, skirt ? skin : bottom, T(lx, 0, 0));
    add(new THREE.BoxGeometry(0.1 * s, 0.08 * s, 0.25 * s), 'ft' + sd, shoe, T(lx, 0.04 * s, -0.05 * s));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  // iskelet
  const bones = {};
  for (const name of BONES) { bones[name] = new THREE.Bone(); bones[name].name = name; }
  for (const name of BONES) {
    const b = bones[name], par = PARENT[name];
    const p = J[name], pp = par ? J[par] : [0, 0, 0];
    b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
    if (par) bones[par].add(b);
  }
  const skel = new THREE.Skeleton(BONES.map((n) => bones[n]));
  const mesh = new THREE.SkinnedMesh(g, personMat);
  mesh.add(bones.hips); mesh.bind(skel);
  // sabit sınır küresi: görüş dışındaki yayalar (gölge geçişi dahil) çizilmez
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9 * s, 0), 1.3 * s);
  const grp = new THREE.Group(); grp.add(mesh);
  grp.userData = { bones, s, female, phase: Math.random() * 6 };
  if (opt.blob ?? PCFG.blob) { const b = new THREE.Mesh(blobGeo, blobMat()); b.position.y = 0.035; b.renderOrder = 1; grp.add(b); }
  return grp;
}
// gerçek gölge kapalıyken (düşük ayar, metro) ayak altı lekesi: karakter havada durmasın
export const PCFG = { blob: false };
const blobGeo = new THREE.PlaneGeometry(1.05, 0.95).rotateX(-Math.PI / 2); let _blob = null;
export function blobMat() {
  if (_blob) return _blob; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(0.55, 'rgba(0,0,0,.34)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return _blob = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
export function disposePerson(p) { p.removeFromParent(); const m = p.children[0]; m.geometry.dispose(); m.skeleton.dispose(); }
const personMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

// yürüme/koşma pozu: v m/s
export function animate(p, dt, v, mode = 'walk') {
  const u = p.userData, b = u.bones;
  // rotation.x: kalça/omuz için + öne; diz yalnız geriye (baldır -), dirsek yalnız öne (önkol +) bükülür
  if (mode === 'sit') { b.thL.rotation.x = b.thR.rotation.x = 1.5; b.shL.rotation.x = b.shR.rotation.x = -1.5; b.ftL.rotation.x = b.ftR.rotation.x = 0; return; }
  const run = v > 3.5;
  u.phase += dt * (run ? v * 1.55 : v * 2.6 + 0.0001);
  const ph = u.phase, sn = Math.sin(ph), amp = clamp(v / (run ? 6 : 1.4), 0, 1);
  const legA = (run ? 0.85 : 0.5) * amp, armA = (run ? 1.0 : 0.38) * amp, knee = (run ? 1.5 : 0.8) * amp, kb = 0.06 * amp;
  b.thL.rotation.x = sn * legA; b.thR.rotation.x = -sn * legA;
  // diz en çok, bacak arkadan öne salınmaya başlarken bükülür; basarken düze yakın
  b.shL.rotation.x = -(kb + Math.max(0, -Math.sin(ph - 0.9)) * knee);
  b.shR.rotation.x = -(kb + Math.max(0, Math.sin(ph - 0.9)) * knee);
  // ayak: basarken yere paralel, topuk vuruşunda burun yukarı, itişte aşağı
  b.ftL.rotation.x = -(b.thL.rotation.x + b.shL.rotation.x) * 0.75;
  b.ftR.rotation.x = -(b.thR.rotation.x + b.shR.rotation.x) * 0.75;
  // kollar bacakların tersine sallanır
  b.upL.rotation.x = -sn * armA; b.upR.rotation.x = sn * armA;
  const el = run ? 1.3 : 0.12 + 0.13 * amp;
  b.loL.rotation.x = el + Math.max(0, -sn) * 0.3 * amp; b.loR.rotation.x = el + Math.max(0, sn) * 0.3 * amp;
  b.upL.rotation.z = 0.08; b.upR.rotation.z = -0.08;
  // omuz, öne giden kolla birlikte öne döner (kalçaya ters)
  b.chest.rotation.y = -sn * 0.12 * amp; b.chest.rotation.x = run ? -0.18 * amp : 0;
  // kalça yüksekliği: alttaki ayak yere değsin (ayak havada süzülmesin); koşuda adımlar arası kısa uçuş
  const reach = (th, sh) => 0.43 * Math.cos(th) + 0.44 * Math.cos(th + sh);
  b.hips.position.y = u.s * (0.11 + Math.max(reach(b.thL.rotation.x, b.shL.rotation.x), reach(b.thR.rotation.x, b.shR.rotation.x)) + (run ? 0.05 * amp * sn * sn : 0));
  if (v < 0.05) { // nefes
    u.idle = (u.idle || 0) + dt; b.chest.rotation.x = Math.sin(u.idle * 1.6) * 0.02;
  }
}
// yumruk (k: 0 gard → 1 kol uzanmış), teslim (eller yukarı): yürüme pozunun üstüne kollar yazılır
export function punchPose(p, k, side) {
  const b = p.userData.bones, A = side ? 'R' : 'L', B = side ? 'L' : 'R'; b['up' + A].rotation.x = 0.55 + 0.98 * k; b['lo' + A].rotation.x = 2.05 * (1 - k) + 0.06; b['up' + B].rotation.x = 0.75; b['lo' + B].rotation.x = 2.0;
  b.upL.rotation.z = 0.06; b.upR.rotation.z = -0.06; b.chest.rotation.y = (side ? 1 : -1) * (0.45 * k - 0.15); b.chest.rotation.x = -0.1 - 0.1 * k;
}
export function handsUp(p) { const b = p.userData.bones; b.upL.rotation.x = b.upR.rotation.x = 2.55; b.loL.rotation.x = b.loR.rotation.x = 0.5; b.upL.rotation.z = 0.3; b.upR.rotation.z = -0.3; b.chest.rotation.y = 0; }
export function pose(p, kind, t) {
  const b = p.userData.bones;
  if (kind === 'fall') { b.upL.rotation.z = 1.2; b.upR.rotation.z = -1.2; b.thL.rotation.x = 0.4; b.thR.rotation.x = -0.2; b.shL.rotation.x = 0.5; }
}
