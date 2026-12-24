// Arazi: 250 m'lik parçalar, yol düzleştirme, splat (asfalt/kilit taşı/çim/toprak) gölgelendirici, su, uzak arazi.
import * as THREE from 'three';
import { CHUNK, DRIVE, pip, clamp, hash } from './world.js';

const GREEN = { park: 255, grass: 235, pitch: 255, play: 200, cem: 150, wood: 170, orchard: 120, scrub: 70, field: 40, farm: 0 };
const MIXED = { res: [0, 75, 70], farm: [0, 0, 40] };
const PAVED = { parking: [255, 0], school: [120, 120], hosp: [60, 200], com: [80, 170], cons: [0, 0], ind: [90, 60], mil: [0, 0] };

// kar örtüsü: zemin, çatılar ve ağaçlar aynı değeri kullanır
export const SNOW = { value: 0 };
export function snowy(m) {
  const old = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { old?.call(m, sh, r); sh.uniforms.uSnow = SNOW; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (uSnow > .001) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .86, .92), uSnow * .92 * smoothstep(.3, .75, dot(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz))));'); };
  const key = m.customProgramCacheKey; m.customProgramCacheKey = () => 'kar|' + (key ? key.call(m) : ''); return m;
}
export class Terrain {
  constructor(world, scene, Q, T) {
    this.w = world; this.scene = scene; this.Q = Q; this.T = T;
    this.N = Q.terrainN;
    this.waterDone = new Set();
    this.waterMat = new THREE.MeshStandardMaterial({ color: '#2f4f5a', roughness: 0.04, metalness: 0.3, envMapIntensity: 1.3 });
    for (const a of world.areas) if (a.k === 'water') {
      let mn = 1e9; for (let i = 0; i < a.p.length; i += 2) mn = Math.min(mn, world.hs(a.p[i], a.p[i + 1]));
      a.level = mn + 0.3;
    }
    this.makeMaterial();
    this.makeFar();
  }

  makeMaterial() {
    const T = this.T;
    const shared = {
      tAsph: { value: T.asph }, tAsphN: { value: T.asphN }, tPave: { value: T.pave }, tPaveN: { value: T.paveN },
      tGrass: { value: T.grass }, tGrassN: { value: T.grassN }, tSoil: { value: T.soil }, tSoilN: { value: T.soilN },
      uWet: { value: 0 }, uSnow: SNOW,
    };
    this.shared = shared;
    this.patch = (sh) => {
      Object.assign(sh.uniforms, shared);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vTW; varying vec2 vMUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTW = (modelMatrix * vec4(position,1.)).xz; vMUv = uv;');
      sh.fragmentShader = (this.Q.lq ? '#define TLQ\n' : '') + sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D tMask, tAsph, tAsphN, tPave, tPaveN, tGrass, tGrassN, tSoil, tSoilN; uniform float uWet, uSnow;
varying vec2 vTW; varying vec2 vMUv;
float th(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float tn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(th(i),th(i+vec2(1,0)),f.x), mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x), f.y); }
float tRough; vec3 tNrm;`)
        .replace('#include <map_fragment>', `
vec4 mk = texture2D(tMask, vMUv);
float paint = min(mk.r, min(mk.g, mk.b));
float wa = max(mk.r - paint, 0.), wp = max(mk.g - paint, 0.), wg = max(mk.b - paint, 0.);
float ws = max(1. - wa - wp - wg - paint, 0.);
float macro = tn(vTW / 41.) * .6 + tn(vTW / 9.) * .4;
vec2 uA = vTW / 4.5, uP = vTW / 2.6, uG = vTW / 3.2, uS = vTW / 8.;
vec3 cA = texture2D(tAsph, uA).rgb * (.78 + macro * .35);
vec3 cP = texture2D(tPave, uP).rgb * (.85 + macro * .2);
#ifdef TLQ
vec3 cG = texture2D(tGrass, uG * .6).rgb * (.75 + macro * .45);
vec3 cS = texture2D(tSoil, uS * .6).rgb * (.8 + macro * .35);
#else
vec3 cG = mix(texture2D(tGrass, uG).rgb, texture2D(tGrass, uG * .31 + .17).rgb, .5) * (.75 + macro * .45);
vec3 cS = mix(texture2D(tSoil, uS).rgb, texture2D(tSoil, uS * .27 + .5).rgb, .5) * (.8 + macro * .35);
#endif
// yükseklik tabanlı keskin geçiş + büyük ölçekli lekeler
vec4 W4 = vec4(wa, wp, wg * (.55 + macro * .9), ws * (1.45 - macro * .9));
vec4 H4 = vec4(dot(cA, vec3(.33)), dot(cP, vec3(.33)), dot(cG, vec3(.6)), dot(cS, vec3(.33)));
vec4 has = step(.015, vec4(wa, wp, wg, ws));
vec4 Q4 = W4 + H4 * .6 * has;
float mq = max(max(Q4.x, Q4.y), max(Q4.z, Q4.w)) - .16;
vec4 B4 = max(Q4 - mq, 0.) * has;
B4 *= (1. - paint) / (B4.x + B4.y + B4.z + B4.w + 1e-4);
wa = B4.x; wp = B4.y; wg = B4.z; ws = B4.w;
float sum = wa + wp + wg + ws + paint + 1e-4;
diffuseColor.rgb = (cA * wa + cP * wp + cG * wg + cS * ws + vec3(.78, .77, .72) * paint) / sum;
diffuseColor.rgb *= mix(1., .55, uWet * (wa + wp) / sum);
if (uSnow > .001) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .84, .9) * (.86 + macro * .16), smoothstep(0., .75, uSnow * 1.5 - macro * .55) * mix(.95, .38 + .3 * tn(vTW * .8), (wa + paint) / sum));
tRough = (.86 * wa + .78 * wp + .95 * wg + .98 * ws + .55 * paint) / sum;
tRough = mix(tRough, .18, uWet * (wa + wp + paint) / sum);
#ifdef TLQ
tNrm = vec3(0., 0., 1.);
#else
tNrm = (texture2D(tAsphN, uA).xyz * wa + texture2D(tPaveN, uP).xyz * wp + texture2D(tGrassN, uG).xyz * wg + texture2D(tSoilN, uS).xyz * ws + vec3(.5,.5,1.) * paint) / sum * 2. - 1.;
#endif
`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRough;')
        .replace('#include <normal_fragment_maps>', `
{ vec3 Tv = normalize((viewMatrix * vec4(1.,0.,0.,0.)).xyz); vec3 Bv = normalize((viewMatrix * vec4(0.,0.,1.,0.)).xyz);
  normal = normalize(Tv * tNrm.x * .9 + Bv * tNrm.y * .9 + normal * max(tNrm.z, .2)); }`);
    };
  }
  // her parça kendi maskesiyle yeni malzeme alır (clone() userData'yı JSON'a çevirip dokuları serileştiriyordu)
  matFor(maskTex) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    const maskU = { value: maskTex };
    m.onBeforeCompile = (sh) => { this.patch(sh); sh.uniforms.tMask = maskU; };
    m.customProgramCacheKey = () => 'terrain-splat';
    m.maskU = maskU;
    return m;
  }

  // ---------- maske çizimi ----------
  drawMask(cx, cz, res) {
    const w = this.w, x0 = w.X0 + cx * CHUNK, z0 = w.Z0 + cz * CHUNK, s = res / CHUNK;
    const c = document.createElement('canvas'); c.width = c.height = res;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, res, res);
    g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const poly = (p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); };
    const line = (p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
    const areas = w.agrid.get(w.ckey(cx, cz)) || [];
    const pri = (a) => (MIXED[a.k] ? 0 : PAVED[a.k] ? 1 : 2);
    // şehir içi parseller: OSM'de arsa örtüsü yok, apartman aralarına bozkır toprağı düşüyordu.
    // Her binanın çevresi rastgele bahçe / kilit taşı avlu / beton karışımı olur.
    const near = [], wide = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const b of w.bchunks.get(w.ckey(cx + dx, cz + dz)) || [])
      if (b.maxx > x0 - 42 && b.minx < x0 + CHUNK + 42 && b.maxz > z0 - 42 && b.minz < z0 + CHUNK + 42) { wide.push(b); if (b.maxx > x0 - 14 && b.minx < x0 + CHUNK + 14 && b.maxz > z0 - 14 && b.minz < z0 + CHUNK + 14) near.push(b); }
    // binaların uzağına da seyrek ot karışır: boş arsalar çöl gibi görünmesin
    g.strokeStyle = 'rgb(0,20,120)'; g.lineWidth = 80; for (const b of wide) { poly(b.p); g.stroke(); }
    g.strokeStyle = 'rgb(0,30,165)'; g.lineWidth = 46; for (const b of wide) { poly(b.p); g.stroke(); }
    const yards = () => {
      for (const b of near) {
        if (b.k === 'g' || b.k === 'x') continue; // gecekondu çevresi toprak kalsın
        const t = hash(b.id * 41 + 5);
        poly(b.p); g.lineWidth = 19; g.strokeStyle = t < 0.42 ? 'rgb(0,30,200)' : t < 0.8 ? 'rgb(0,185,20)' : 'rgb(120,90,0)'; g.stroke();
      }
    };
    let yardDone = false;
    for (const a of [...areas].sort((x, y) => pri(x) - pri(y))) {
      if (!yardDone && pri(a) > 0) { yardDone = true; yards(); }
      if (MIXED[a.k]) { poly(a.p); g.fillStyle = `rgb(${MIXED[a.k].join(',')})`; g.fill(); }
      else if (GREEN[a.k] !== undefined) { poly(a.p); g.fillStyle = `rgb(0,0,${GREEN[a.k]})`; g.fill(); }
      else if (PAVED[a.k]) { poly(a.p); g.fillStyle = `rgb(${PAVED[a.k][0]},${PAVED[a.k][1]},0)`; g.fill(); }
    }
    if (!yardDone) yards();
    // bina çevresi (beton/kilit taşı)
    for (const b of near) {
      poly(b.p); g.fillStyle = 'rgb(0,150,0)'; g.lineWidth = b.k === 'g' || b.k === 'x' ? 2 : 4.5; g.strokeStyle = 'rgb(0,170,0)'; g.stroke(); g.fill();
    }
    // yollar
    const seen = new Set(), roads = [];
    for (let gz = Math.floor((z0 - 20 - w.Z0) / 50); gz <= Math.floor((z0 + CHUNK + 20 - w.Z0) / 50); gz++)
      for (let gx = Math.floor((x0 - 20 - w.X0) / 50); gx <= Math.floor((x0 + CHUNK + 20 - w.X0) / 50); gx++) {
        const l = w.rgrid.get(gz * 4096 + gx); if (!l) continue;
        for (let k = 0; k < l.length; k += 2) if (!seen.has(l[k])) { seen.add(l[k]); roads.push(l[k]); }
      }
    roads.sort((a, b) => a.w - b.w);
    for (const r of roads) if (!r.tu && r.drive && r.t !== 'service' && r.t !== 'motorway') { line(r.p); g.strokeStyle = 'rgb(0,255,0)'; g.lineWidth = r.w + 5.2; g.stroke(); }
    for (const r of roads) if (!r.tu && !r.drive) {
      line(r.p);
      if (r.t === 'path' || r.t === 'track') { g.strokeStyle = 'rgb(0,0,0)'; g.lineWidth = r.w; }
      else { g.strokeStyle = 'rgb(0,255,0)'; g.lineWidth = r.w; }
      g.stroke();
    }
    for (const r of roads) if (!r.tu && r.drive && !r.br) { line(r.p); g.strokeStyle = 'rgb(255,0,0)'; g.lineWidth = r.w; g.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    return t;
  }

  // ---------- chunk ----------
  build(cx, cz, maskRes) { const it = this.buildIter(cx, cz, maskRes, { until: Infinity }); let r; while (!(r = it.next()).done); return r.value; }
  *buildIter(cx, cz, maskRes, ctl) {
    const w = this.w, N = this.N, step = CHUNK / N, x0 = w.X0 + cx * CHUNK, z0 = w.Z0 + cz * CHUNK;
    const W = N + 3, hb = new Float32Array(W * W); // kenarlı (normal için)
    const water = (w.agrid.get(w.ckey(cx, cz)) || []).filter((a) => a.k === 'water');
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = x0 + (i - 1) * step, z = z0 + (j - 1) * step;
      let h = w.hFlat(x, z);
      for (const a of water) if (x > a.bb[0] && x < a.bb[2] && z > a.bb[1] && z < a.bb[3] && pip(x, z, a.p)) h = Math.min(h, a.level - 1.2);
      hb[j * W + i] = h;
      if (i === W - 1 && performance.now() > ctl.until) yield;
    }
    const V = (N + 1) * (N + 1), pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), uv = new Float32Array(V * 2), hh = new Float32Array(V);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const k = j * (N + 1) + i, h = hb[(j + 1) * W + i + 1];
      pos[k * 3] = x0 + i * step; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z0 + j * step; hh[k] = h;
      const dx = hb[(j + 1) * W + i + 2] - hb[(j + 1) * W + i], dz = hb[(j + 2) * W + i + 1] - hb[j * W + i + 1];
      let nx = -dx, ny = 2 * step, nz = -dz; const l = Math.hypot(nx, ny, nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
      uv[k * 2] = i / N; uv[k * 2 + 1] = 1 - j / N;
    }
    const idx = new Uint32Array(N * N * 6); let o = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = c; idx[o++] = d; idx[o++] = b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    if (performance.now() > ctl.until) yield;
    const mask = this.drawMask(cx, cz, maskRes);
    const mesh = new THREE.Mesh(geo, this.matFor(mask));
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    w.chunkH.set(w.ckey(cx, cz), { x0, z0, step, n: N, h: hh });
    // su
    const waters = [];
    for (const a of water) {
      if (this.waterDone.has(a)) continue; this.waterDone.add(a);
      const pts = []; for (let i = 0; i < a.p.length; i += 2) pts.push(new THREE.Vector2(a.p[i], -a.p[i + 1]));
      const sg = new THREE.ShapeGeometry(new THREE.Shape(pts)); sg.rotateX(-Math.PI / 2);
      const wm = new THREE.Mesh(sg, this.waterMat); wm.position.y = a.level; wm.receiveShadow = true; this.scene.add(wm); waters.push(wm);
    }
    this.setFarMask(cx, cz, 255);
    return { mesh, mask, maskRes, waters };
  }
  upgradeMask(ch, cx, cz, res) {
    if (ch.maskRes === res) return;
    const m = this.drawMask(cx, cz, res);
    ch.mesh.material.maskU.value = m; ch.mask.dispose(); ch.mask = m; ch.maskRes = res;
  }
  dispose(ch, cx, cz) {
    this.scene.remove(ch.mesh); ch.mesh.geometry.dispose(); ch.mesh.material.dispose(); ch.mask.dispose();
    this.w.chunkH.delete(this.w.ckey(cx, cz));
    this.setFarMask(cx, cz, 0);
  }

  // ---------- uzak arazi ----------
  makeFar() {
    const w = this.w, S = this.Q.farStep || 60;
    const nx = Math.ceil((w.X1 - w.X0) / S), nz = Math.ceil((w.Z1 - w.Z0) / S);
    const geo = new THREE.PlaneGeometry(nx * S, nz * S, nx, nz); geo.rotateX(-Math.PI / 2);
    geo.translate(w.X0 + nx * S / 2, 0, w.Z0 + nz * S / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, w.h0(p.getX(i), p.getZ(i)) - 0.8);
    geo.computeVertexNormals();
    // kaba renk dokusu
    const cw = 1024, chh = Math.round(cw * (nz / nx)), c = document.createElement('canvas'); c.width = cw; c.height = chh;
    const g = c.getContext('2d'), s = cw / (nx * S);
    g.fillStyle = '#a99a74'; g.fillRect(0, 0, cw, chh);
    g.setTransform(s, 0, 0, s, -w.X0 * s, -w.Z0 * s);
    const col = { res: '#a39a8c', park: '#6f8a4a', grass: '#879a58', wood: '#4f6b3a', farm: '#b8a878', field: '#a8a070', orchard: '#7d8a52', ind: '#9a9690', com: '#a09a92', cem: '#78885a', water: '#3e5a66', scrub: '#8f8c5e', school: '#b0a690', pitch: '#5f8a48', parking: '#8a8884', hosp: '#aaa49c', mil: '#8f9370', cons: '#a89676', play: '#86a058' };
    for (const a of w.areas) { if (!col[a.k]) continue; g.beginPath(); g.moveTo(a.p[0], a.p[1]); for (let i = 2; i < a.p.length; i += 2) g.lineTo(a.p[i], a.p[i + 1]); g.closePath(); g.fillStyle = col[a.k]; g.fill(); }
    g.lineCap = 'round';
    for (const r of w.roads) if (r.drive) { g.beginPath(); g.moveTo(r.p[0], r.p[1]); for (let i = 2; i < r.p.length; i += 2) g.lineTo(r.p[i], r.p[i + 1]); g.strokeStyle = '#5b5a58'; g.lineWidth = r.w + 3; g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    // yakın chunk maskesi
    this.farMaskData = new Uint8Array(w.CW * w.CH);
    this.farMask = new THREE.DataTexture(this.farMaskData, w.CW, w.CH, THREE.RedFormat, THREE.UnsignedByteType);
    this.farMask.magFilter = this.farMask.minFilter = THREE.NearestFilter; this.farMask.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 1 });
    const fm = this.farMask, X0 = w.X0, Z0 = w.Z0, CW = w.CW * CHUNK, CHh = w.CH * CHUNK;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.tNear = { value: fm };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFW = position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D tNear; varying vec2 vFW;`)
        .replace('void main() {', `void main() {\n vec2 cu = (vFW - vec2(${X0.toFixed(2)}, ${Z0.toFixed(2)})) / vec2(${CW.toFixed(1)}, ${CHh.toFixed(1)});\n if (texture2D(tNear, cu).r > .5) discard;`);
    };
    this.far = new THREE.Mesh(geo, mat); this.far.receiveShadow = false; this.scene.add(this.far);
    // dünyanın ötesi: ufuk halkası
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 2, 64, 1), new THREE.MeshStandardMaterial({ color: '#9c8f6c', roughness: 1 }));
    const rp = ring.geometry.attributes.position, R0 = Math.hypot(w.X1 - w.X0, w.Z1 - w.Z0) / 2, cxw = (w.X0 + w.X1) / 2, czw = (w.Z0 + w.Z1) / 2;
    for (let i = 0; i < rp.count; i++) {
      const a = Math.atan2(rp.getY(i), rp.getX(i)), outer = Math.hypot(rp.getX(i), rp.getY(i)) > 1.5;
      const R = outer ? 14000 : R0 - 200;
      rp.setXYZ(i, cxw + Math.cos(a) * R, outer ? 300 + Math.sin(a * 5) * 120 + Math.sin(a * 13) * 60 : 0, czw + Math.sin(a) * R);
    }
    ring.geometry.computeVertexNormals(); ring.material.side = THREE.DoubleSide;
    this.scene.add(ring);
  }
  setFarMask(cx, cz, v) { if (cx < 0 || cz < 0 || cx >= this.w.CW || cz >= this.w.CH) return; this.farMaskData[cz * this.w.CW + cx] = v; this.farMask.needsUpdate = true; }
}

function offLine(g, p, d) {
  g.beginPath();
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = p[Math.max(0, i - 1) * 2], az = p[Math.max(0, i - 1) * 2 + 1], bx = p[Math.min(n - 1, i + 1) * 2], bz = p[Math.min(n - 1, i + 1) * 2 + 1];
    const L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L, nz = (bx - ax) / L;
    const x = p[i * 2] + nx * d, z = p[i * 2 + 1] + nz * d;
    if (i === 0) g.moveTo(x, z); else g.lineTo(x, z);
  }
}
