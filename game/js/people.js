// İnsanlar: iskeletli (skinned) özgün karakter modeli, yürüme/koşma animasyonu, kaldırımda gezen yayalar.
import * as THREE from 'three';
import { clamp, angDiff, hash, WALK } from './world.js';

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
  // gövde
  const tw = 0.17 * s * build;
  add(capsule(tw, 0.28 * s, 10).scale(1, 1, 0.62), 'chest', coat ? top.clone().multiplyScalar(0.8) : top, T(0, 1.34 * s, 0));
  add(capsule(tw * 0.92, 0.12 * s, 10).scale(1, 1, 0.6), 'spine', top, T(0, 1.12 * s, 0));
  add(capsule(tw * 0.95, 0.06 * s, 10).scale(1, 1, 0.62), 'hips', skirt ? bottom : bottom, T(0, 0.97 * s, 0));
  if (coat) add(new THREE.CylinderGeometry(tw * 1.05, tw * 1.2, 0.5 * s, 10).scale(1, 1, 0.66), 'hips', top.clone().multiplyScalar(0.8), T(0, 0.9 * s, 0));
  if (skirt) add(new THREE.CylinderGeometry(tw * 1.0, tw * 1.45, 0.62 * s, 12).scale(1, 1, 0.75), 'hips', bottom, T(0, 0.66 * s, 0));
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
    add(new THREE.SphereGeometry(0.113 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * (long ? 0.6 : 0.42)).rotateX(0.35).scale(1, 1.08, 1.06), 'head', hair, T(0, 1.7 * s, 0.012 * s));
    if (long) add(capsule(0.08 * s, 0.18 * s).scale(1.2, 1, 0.6), 'head', hair, T(0, 1.58 * s, 0.07 * s));
    if (!female && R(14) < 0.45) add(new THREE.SphereGeometry(0.1 * s, 10, 6, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.55, Math.PI * 0.4), 'head', hair.clone().multiplyScalar(0.8), T(0, 1.665 * s, -0.012 * s)); // sakal (yalnız önde)
  }
  // açık ceketin altından görünen tişört (göğüs önü)
  const inner = opt.inner ? lin(opt.inner) : coat && R(16) < 0.6 ? lin(pick(TOPS, R(17))) : null;
  if (inner) add(capsule(0.06 * s, 0.24 * s, 8).scale(1, 1, 0.35), 'chest', inner, T(0, 1.33 * s, -0.092 * s * build));
  // kollar
  for (const sd of ['L', 'R']) {
    const x = (sd === 'L' ? 1 : -1) * 0.215 * s * build;
    add(capsule(0.052 * s, 0.22 * s), 'up' + sd, top, T(x, 1.33 * s, 0));
    add(capsule(0.045 * s, 0.2 * s), 'lo' + sd, coat || R(15) < 0.6 ? top : skin, T(x, 1.07 * s, 0));
    add(new THREE.SphereGeometry(0.05 * s, 8, 6), 'lo' + sd, skin, T(x, 0.9 * s, 0));
    const lx = (sd === 'L' ? 1 : -1) * 0.1 * s;
    add(capsule(0.072 * s, 0.32 * s), 'th' + sd, skirt ? skin : bottom, T(lx, 0.74 * s, 0));
    add(capsule(0.058 * s, 0.34 * s), 'sh' + sd, skirt ? skin : bottom, T(lx, 0.3 * s, 0));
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
export function pose(p, kind, t) {
  const b = p.userData.bones;
  if (kind === 'fall') { b.upL.rotation.z = 1.2; b.upR.rotation.z = -1.2; b.thL.rotation.x = 0.4; b.thR.rotation.x = -0.2; b.shL.rotation.x = 0.5; }
}

export class Pedestrians {
  constructor(world, scene, Q) {
    this.w = world; this.scene = scene; this.Q = Q; this.list = [];
    // yürünebilir yol ağı (uç düğümler)
    this.ends = new Map();
    this.walk = world.roads.filter((r) => WALK.has(r.t) && !r.tu && !r.br && r.t !== 'motorway' && r.t !== 'trunk');
    this.walkSet = new Set(this.walk);
    for (const r of this.walk) { if (!r.id) continue; for (const id of [r.id[0], r.id[r.id.length - 1]]) { let a = this.ends.get(id); if (!a) this.ends.set(id, a = []); a.push(r); } }
  }
  spawn(px, pz, at) {
    const w = this.w;
    for (let tries = 0; tries < 20; tries++) {
      let r, i;
      if (at) { const nr = w.nearestRoad(at[0], at[1], 30, (rr) => this.walkSet.has(rr)); if (!nr) return null; r = nr.r; i = nr.i; }
      else {
        const nr = w.nearestRoad(px + (Math.random() - 0.5) * 360, pz + (Math.random() - 0.5) * 360, 40, (rr) => WALK.has(rr.t) && !rr.tu && rr.t !== 'trunk');
        if (!nr) continue; r = nr.r; i = nr.i;
      }
      const side = r.drive ? (Math.random() < 0.5 ? -1 : 1) * (r.w / 2 + 1.3 + Math.random() * 0.8) : (Math.random() - 0.5) * r.w * 0.5;
      const p = makePerson({ seed: Math.random(), female: Math.random() < 0.5 });
      this.scene.add(p);
      const pd = { p, r, i, t: at ? 0.5 : Math.random(), dir: Math.random() < 0.5 ? 1 : -1, side, speed: 1.0 + Math.random() * 0.55, x: 0, z: 0, y: 0, heading: 0, knock: 0, vy: 0, kx: 0, kz: 0, wait: 0 };
      if (Math.random() < 0.08) pd.speed *= 0.6; // yaşlı
      this.place(pd);
      const d = Math.hypot(pd.x - px, pd.z - pz);
      if (!at && (d < 35 || d > 220)) { disposePerson(p); continue; }
      if (w.insideBuilding(pd.x, pd.z)) { pd.side *= 0.5; this.place(pd); if (w.insideBuilding(pd.x, pd.z)) { disposePerson(p); continue; } }
      this.list.push(pd); return pd;
    }
    return null;
  }
  segment(pd) {
    const p = pd.r.p, n = p.length / 2, i = Math.max(0, Math.min(n - 2, pd.i / 2)) * 2;
    return [p[i], p[i + 1], p[i + 2], p[i + 3]];
  }
  place(pd) {
    const [ax, az, bx, bz] = this.segment(pd), L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L;
    let x = ax + (bx - ax) * pd.t - uz * pd.side, z = az + (bz - az) * pd.t + ux * pd.side;
    pd.x = x; pd.z = z; pd.y = this.w.ground(x, z, pd.y + 1);
    pd.heading = Math.atan2(-ux * pd.dir, -uz * pd.dir);
    pd.segL = L;
  }
  update(dt, px, pz) {
    const w = this.w;
    for (let k = this.list.length - 1; k >= 0; k--) {
      const pd = this.list[k];
      if (pd.knock > 0) {
        pd.knock -= dt; pd.vy -= 9.81 * dt; const g = w.ground(pd.x, pd.z, pd.y + 1); pd.y = Math.max(g, pd.y + pd.vy * dt);
        pd.x += pd.kx * dt; pd.z += pd.kz * dt; pd.kx *= Math.pow(0.1, dt); pd.kz *= Math.pow(0.1, dt);
        pd.p.position.set(pd.x, pd.y + 0.15, pd.z);
        pd.p.rotation.set(-Math.PI / 2 * Math.min(1, (3.5 - pd.knock) * 3), pd.heading, 0, 'YXZ');
        if (pd.knock <= 0) { pd.p.rotation.set(0, pd.heading, 0); pd.speed = 2.6; pd.flee = 6; }
        animate(pd.p, dt, 0);
        continue;
      }
      let sp = pd.speed * (pd.flee > 0 ? 2.4 : 1); if (pd.flee > 0) pd.flee -= dt;
      if (pd.wait > 0) { pd.wait -= dt; sp = 0; }
      pd.t += pd.dir * sp * dt / (pd.segL || 1);
      const n = pd.r.p.length / 2;
      if (pd.t > 1 || pd.t < 0) {
        const ni = pd.i + pd.dir * 2;
        if (pd.t > 1 && ni / 2 <= n - 2) { pd.i = ni; pd.t -= 1; }
        else if (pd.t < 0 && ni >= 0) { pd.i = ni; pd.t += 1; }
        else {
          // uçta: bağlı başka yola geç
          const id = pd.dir > 0 ? pd.r.id?.[pd.r.id.length - 1] : pd.r.id?.[0];
          const opts = (this.ends.get(id) || []).filter((r) => r !== pd.r);
          if (opts.length && Math.random() < 0.85) {
            const nr = opts[Math.floor(Math.random() * opts.length)];
            pd.r = nr; const atStart = nr.id[0] === id;
            pd.dir = atStart ? 1 : -1; pd.i = atStart ? 0 : (nr.p.length / 2 - 2) * 2; pd.t = atStart ? 0 : 1;
            pd.side = nr.drive ? Math.sign(pd.side || 1) * (nr.w / 2 + 1.5) : 0;
          } else { pd.dir *= -1; pd.t = clamp(pd.t, 0, 1); pd.wait = Math.random() * 2; }
        }
      }
      const ox = pd.x, oz = pd.z;
      this.place(pd);
      if (w.insideBuilding(pd.x, pd.z)) { pd.side *= 0.7; }
      // uzaktakiler gizli (iskelet güncellemesi ve animasyon atlanır), gölgeyi yalnız yakındakiler düşürür
      const dist = Math.hypot(pd.x - px, pd.z - pz), vis = dist < 160;
      pd.p.visible = vis; pd.p.children[0].castShadow = dist < 70;
      const v = Math.hypot(pd.x - ox, pd.z - oz) / Math.max(dt, 1e-4);
      if (vis) animate(pd.p, dt, Math.min(v, 4));
      pd.p.position.set(pd.x, pd.y, pd.z);
      pd.p.rotation.y += angDiff(pd.p.rotation.y, pd.heading) * Math.min(1, dt * 8);
      if (Math.hypot(pd.x - px, pd.z - pz) > 260) { disposePerson(pd.p); this.list.splice(k, 1); }
    }
  }
}
