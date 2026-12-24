// Binalar: cephe atlası gölgelendiricisi, kiremit/düz çatılar, balkonlar, çatı eşyaları, dükkan tabelaları, cami kubbe/minare.
import { snowy } from './terrain.js';
import * as THREE from 'three';
import { hash, pip, closestOnSeg, FBuf, fastBounds } from './world.js';
import { FACADE, textCanvas, canvasTex } from './textures.js';

const TINT = {
  r: ['#efe3c8', '#e8d2b0', '#f0d9c4', '#e9c9b1', '#f2e6a8', '#d9e2c8', '#f4f1ea', '#d8d8d2', '#ecc8c0', '#cfdde6', '#e6d0e0', '#d6b89a', '#f1dcb4', '#e2cfa6', '#c9b8a6', '#e8e0d0'],
  g: ['#e9dfcc', '#d9cdb5', '#efe8da', '#d6c7aa', '#c8d4c0', '#e4d2c0'],
  c: ['#dcdcd8', '#c8cfd4', '#e6e2da'], a: ['#cfd6da'], i: ['#cfd0cc', '#bfc4c6', '#d8d2c4'],
  s: ['#f0c77a', '#e9b96a', '#f2d49a'], h: ['#f2f2ee', '#e8ecef'], m: ['#efeadf'], x: ['#cfc7b6', '#bdb5a5'],
};
// ColorManagement açık: Color(hex) zaten doğrusal uzaya çevirir (ikinci dönüşüm renkleri koyulaştırıp şekerleştiriyordu)
const lin = (hex) => new THREE.Color(hex);
const COPING = lin('#d8d4cc'), SLAB = lin('#cfcac0');
const STYLE_OF = (b) => b.k === 'r' ? [0, 1, 2][Math.floor(hash(b.id * 13) * 3)] : b.k === 'g' || b.k === 'x' ? 3 : b.k === 'c' ? (b.lv >= 4 ? 4 : 0) : b.k === 'a' ? 4 : b.k === 'i' ? 5 : b.k === 's' || b.k === 'h' ? 6 : b.k === 'm' ? 7 : 0;

// --------- geometri biriktirici ---------
class Acc {
  constructor(attrs) { this.a = {}; this.n = {}; for (const [k, n] of Object.entries(attrs)) { this.a[k] = new FBuf(n * 1024); this.n[k] = n; } }
  push(k) {
    const B = this.a[k]; if (!B) return;
    const m = arguments.length - 1; B.need(m);
    const d = B.d, l = B.l; for (let i = 0; i < m; i++) d[l + i] = arguments[i + 1];
    B.l = l + m;
  }
  get count() { return this.a.position.l / 3; }
  geo() {
    if (!this.count) return null;
    const g = new THREE.BufferGeometry();
    for (const k in this.a) g.setAttribute(k, new THREE.BufferAttribute(this.a[k].out(), this.n[k]));
    fastBounds(g, THREE); return g;
  }
}
// renkli kutu (U yatay eksen, W yatay dik eksen)
function box(A, cx, cy, cz, ux, uz, sx, sy, sz, col, skip = 0) {
  const wx = -uz, wz = ux, hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const P = (a, b, c) => [cx + ux * a * hx + wx * c * hz, cy + b * hy, cz + uz * a * hx + wz * c * hz];
  const faces = [
    [[1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1], [ux, 0, uz]],
    [[-1, -1, 1], [-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-ux, 0, -uz]],
    [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], [0, 1, 0]],
    [[-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1], [0, -1, 0]],
    [[-1, -1, 1], [-1, 1, 1], [1, 1, 1], [1, -1, 1], [wx, 0, wz]],
    [[1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, -1], [-wx, 0, -wz]],
  ];
  for (let fi = 0; fi < 6; fi++) {
    if ((skip >> fi) & 1) continue;
    const f = faces[fi], v = f.slice(0, 4).map((q) => P(...q)), n = f[4];
    // yüz yönünü normal ile hizala
    const e1 = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], e2 = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const ok = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0;
    const ord = ok ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of ord) { A.push('position', ...v[i]); A.push('normal', ...n); A.push('color', col.r, col.g, col.b); }
  }
}
function quad(A, v, n, col) {
  const e1 = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], e2 = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const ord = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  for (const i of ord) { A.push('position', ...v[i]); A.push('normal', ...n); if (col) A.push('color', col.r, col.g, col.b); }
}
function cyl(A, x, y, z, r, h, col, seg = 10, axis = 'y', ax = 1, az = 0) {
  // axis 'y' dikey; 'h' yatay (ax,az yönünde)
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    let q;
    if (axis === 'y') q = (c, s, t) => [x + c * r, y + t * h, z + s * r];
    else { const wx = -az, wz = ax; q = (c, s, t) => [x + ax * (t - 0.5) * h + wx * c * r, y + s * r, z + az * (t - 0.5) * h + wz * c * r]; }
    const nrm = (c, s) => axis === 'y' ? [c, 0, s] : [-az * c, s, ax * c];
    const v = [q(c0, s0, 0), q(c1, s1, 0), q(c1, s1, 1), q(c0, s0, 1)], n = [nrm(c0, s0), nrm(c1, s1), nrm(c1, s1), nrm(c0, s0)];
    for (const k of [0, 2, 1, 0, 3, 2]) { A.push('position', ...v[k]); A.push('normal', ...n[k]); A.push('color', col.r, col.g, col.b); }
    // kapaklar
    const cap = axis === 'y' ? [[x, y + h, z], [0, 1, 0], 1] : [[x + ax * h / 2, y, z + az * h / 2], [ax, 0, az], 1];
    for (const [cc, cn, t] of [cap]) {
      const p0 = q(c0, s0, t), p1 = q(c1, s1, t);
      for (const pp of [cc, p1, p0]) { A.push('position', ...pp); A.push('normal', ...cn); A.push('color', col.r, col.g, col.b); }
    }
  }
}

// camlarda gökyüzü yansıması: ortam ışığı kısıldığından camlar simsiyah kalmasın
const SKYREF = `uniform vec3 uSkyH, uSkyZ;
vec3 skyRef(vec3 n){
  vec3 v = normalize(vViewPosition), r = reflect(-v, n);
  float up = dot(r, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)), fr = .1 + .75 * pow(1. - clamp(dot(v, n), 0., 1.), 4.);
  return mix(uSkyH, uSkyZ, smoothstep(0., .7, up)) * mix(.35, 1., smoothstep(-.35, .05, up)) * fr;
}`;

export class Buildings {
  constructor(world, scene, Q, T, R, signs) {
    this.w = world; this.scene = scene; this.Q = Q; this.signs = signs;
    this.night = { value: 0 };
    this.skyHor = { value: new THREE.Color() }; this.skyZen = { value: new THREE.Color() };
    this.facadeMat = this.makeFacadeMat(T);
    this.flatMat = new THREE.MeshStandardMaterial({ name: 'b_flatMat', map: R.flat, normalMap: R.flatN, vertexColors: true, roughness: 0.95 });
    this.tileMat = new THREE.MeshStandardMaterial({ name: 'b_tileMat', map: R.tile, normalMap: R.tileN, vertexColors: true, roughness: 0.72 });
    this.propMat = new THREE.MeshStandardMaterial({ name: 'b_propMat', vertexColors: true, roughness: 0.75, metalness: 0.05 });
    this.metalMat = new THREE.MeshStandardMaterial({ name: 'b_metalMat', vertexColors: true, roughness: 0.35, metalness: 0.75 });
    this.glassMat = new THREE.MeshStandardMaterial({ name: 'b_glassMat', color: '#1c2a33', roughness: 0.04, metalness: 0.2 });
    this.glassMat.onBeforeCompile = (sh) => {
      sh.uniforms.uSkyH = this.skyHor; sh.uniforms.uSkyZ = this.skyZen;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SKYREF)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += skyRef(normal);');
    };
    this.glassMat.customProgramCacheKey = () => 'cam-v1';
    this.railMat = new THREE.MeshStandardMaterial({ name: 'b_railMat', map: railTex(), alphaTest: 0.5, side: THREE.DoubleSide, color: '#4a4a4a', roughness: 0.45, metalness: 0.6 });
    this.signMat = new THREE.MeshStandardMaterial({ name: 'b_signMat', map: signs.tex, roughness: 0.5, emissive: '#ffffff', emissiveMap: signs.tex, emissiveIntensity: 0.05 });
    for (const m of [this.flatMat, this.tileMat, this.propMat]) snowy(m);
    this.poiSignCache = new Map();
  }

  makeFacadeMat(T) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 1.0 });
    const night = this.night;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.atlasC = { value: T.color }; sh.uniforms.atlasP = { value: T.prop }; sh.uniforms.atlasN = { value: T.normal }; sh.uniforms.uNight = night;
      sh.uniforms.uSkyH = this.skyHor; sh.uniforms.uSkyZ = this.skyZen;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec3 tan3; attribute vec4 wdata; attribute vec3 tint; attribute float floors;
varying vec2 vFac; flat varying vec4 vW; flat varying vec3 vTint; flat varying float vFloors; varying vec3 vTanV;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vFac = uv; vW = wdata; vTint = tint; vFloors = floors; vTanV = normalize((modelViewMatrix * vec4(tan3, 0.)).xyz);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D atlasC, atlasP, atlasN; uniform float uNight;
${SKYREF}
varying vec2 vFac; flat varying vec4 vW; flat varying vec3 vTint; flat varying float vFloors; varying vec3 vTanV;
float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fRough; vec3 fN; float fLit;`)
        .replace('#include <map_fragment>', `
{
  float fl = floor(vFac.y), bay = floor(vFac.x);
  vec2 f = fract(vFac);
  float style = vW.x, seed = vW.y, shop = vW.z, balc = vW.w;
  float ci;
  bool glassy = style > 3.5 && style < 5.5;
  if (fl < -0.5) ci = 2.;
  else if (fl >= vFloors - 0.01) ci = 7.;
  else if (fl < 0.5) {
    if (glassy) ci = 0.;
    else if (shop > 0.5 && shop < 1.5) { float r = fh(vec2(bay, seed * 7. + 3.)); ci = mod(bay, 4.) == 2. ? 6. : (r < 0.68 ? 4. : 5.); }
    else if (shop > 1.5 && bay == 1.) ci = 6.;
    else ci = 3.;
  } else {
    if (balc > 0.5 && mod(bay + seed, 3.) == 1.) ci = 1.;
    else { float r = fh(vec2(bay * 1.7 + seed * 5.1, fl * 3.1 + seed)); ci = (r < 0.1 && !glassy) ? 2. : 0.; }
  }
  vec2 ff = f * 0.97 + 0.015;
  vec2 auv = vec2((ci + ff.x) / 8., 1. - (style + 1. - ff.y) / 8.);
  vec2 gx = dFdx(vFac) / 8. * .97, gy = dFdy(vFac) / 8. * .97;
  vec4 tc = textureGrad(atlasC, auv, gx, gy);
  vec4 tp = textureGrad(atlasP, auv, gx, gy);
  fN = textureGrad(atlasN, auv, gx, gy).xyz * 2. - 1.;
  float grime = 0.86 + 0.14 * fh(vec2(floor(vFac.x * .5), seed));
  diffuseColor.rgb = mix(tc.rgb, tc.rgb * vTint * grime, tp.r);
  fRough = tp.g;
  float lit = step(fh(vec2(bay * 3.3 + seed, fl * 7.7 + seed * 2.)), 0.38);
  fLit = tp.b * lit * uNight * (glassy ? 0.3 : 1.);
  // pencere içi çeşitlilik
  diffuseColor.rgb *= mix(1., 0.6 + 0.8 * fh(vec2(bay + seed, fl)), tp.b * (1. - tp.r));
}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
        .replace('#include <normal_fragment_maps>', `
{ vec3 Bv = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);
  normal = normalize(vTanV * fN.x + Bv * fN.y + normal * max(fN.z, 0.3)); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += mix(vec3(1.0, 0.72, 0.42), vec3(0.7, 0.82, 1.0), step(0.82, fh(vec2(vW.y * 9. + floor(vFac.x), floor(vFac.y))))) * fLit * (.45 + .4 * fh(vec2(floor(vFac.x) * 2.3 + vW.z * 5., floor(vFac.y) * 4.1)));
totalEmissiveRadiance += skyRef(normal) * smoothstep(.3, .08, fRough);`);
    };
    m.customProgramCacheKey = () => 'facade-v4';
    return m;
  }

  // ---------- chunk inşası ----------
  build(list, detail) { const it = this.buildIter(list, detail, { until: Infinity }); let r; while (!(r = it.next()).done); return r.value; }
  // zaman dilimli inşa: ctl.until aşılınca durur (yield), sonraki karede devam eder
  *buildIter(list, detail, ctl) {
    const group = new THREE.Group(); group.matrixAutoUpdate = false;
    const W = new Acc({ position: 3, normal: 3, uv: 2, tan3: 3, wdata: 4, tint: 3, floors: 1 });
    const RF = new Acc({ position: 3, normal: 3, uv: 2, color: 3 }); // düz çatı
    const RT = new Acc({ position: 3, normal: 3, uv: 2, color: 3 }); // kiremit
    const P = new Acc({ position: 3, normal: 3, color: 3 });         // sıva/çeşitli
    const M = new Acc({ position: 3, normal: 3, color: 3 });         // metal (kubbe vb.)
    const G = new Acc({ position: 3, normal: 3 });                   // cam
    const S = new Acc({ position: 3, normal: 3, uv: 2 });            // tabelalar
    const RL = new Acc({ position: 3, normal: 3, uv: 2 });           // korkuluk (alfa dokulu)
    const extra = [];
    for (const b of list) { this.one(b, W, RF, RT, P, M, G, S, detail, extra, RL); if (performance.now() > ctl.until) yield; }
    const add = (acc, mat, cast = true) => { const g = acc.geo(); if (!g) return; const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); };
    for (const [acc, mat, cast] of [[W, this.facadeMat], [RF, this.flatMat], [RT, this.tileMat], [P, this.propMat], [M, this.metalMat], [G, this.glassMat, false], [S, this.signMat, false], [RL, this.railMat]]) {
      add(acc, mat, cast); if (performance.now() > ctl.until) yield;
    }
    for (const e of extra) group.add(e);
    this.scene.add(group);
    return group;
  }
  dispose(group) {
    this.scene.remove(group);
    group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isSprite) o.material.dispose(); });
  }

  one(b, W, RF, RT, P, M, G, S, detail, extra, RL) {
    if (b.k === 'o') { canopy(P, M, b); return; }
    const p = b.p, n = p.length / 2, id = b.id;
    const style = STYLE_OF(b), seed = id % 3;
    const pal = TINT[b.k] || TINT.r, tint = lin(pal[Math.floor(hash(id * 7 + 1) * pal.length)]);
    const hipped = b.rf && (b.k === 'r' || b.k === 'g' || b.k === 's');
    const fb = b.base + 0.6;
    const wallTop = hipped ? b.top - 0.6 : b.top;
    const floors = Math.max(1, Math.floor((wallTop - fb - (hipped ? 0 : 0.7)) / 3 + 0.02));
    const roofY = hipped || b.k === 'x' ? wallTop : wallTop - 0.8;
    // giriş duvarı: en uzun kenar
    let entry = -1, el = 0;
    for (let i = 0; i < n; i++) { const L = Math.hypot(p[((i + 1) % n) * 2] - p[i * 2], p[((i + 1) % n) * 2 + 1] - p[i * 2 + 1]); if (L > el) { el = L; entry = i; } }
    const balcB = b.k === 'r' && b.lv >= 3, named = detail ? this.namedWalls(b) : null;
    const balcType = Math.floor(hash(id * 17) * 3); // 0 açık korkuluk, 1 dolu, 2 cam balkon
    for (let i = 0; i < n; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[((i + 1) % n) * 2], bz = p[((i + 1) % n) * 2 + 1];
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.05) continue;
      const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
      const nb = Math.max(1, Math.round(L / (style === 4 ? 2.6 : 3.1)));
      const shop = b.shops && b.shops.has(i) ? 1 : i === entry ? 2 : 0;
      const balc = balcB && L >= 6.5 && L >= el * 0.55 && hash(id * 31 + i) < 0.85 ? 1 : 0;
      const v0 = (b.base - 0.4 - fb) / 3, v1 = (wallTop - fb) / 3, y0 = b.base - 0.4;
      const wq = [[ax, y0, az, 0, v0], [bx, wallTop, bz, nb, v1], [bx, y0, bz, nb, v0], [ax, y0, az, 0, v0], [ax, wallTop, az, 0, v1], [bx, wallTop, bz, nb, v1]];
      // (a0, b1, b0) sırası CW poligonda dış normal verir
      for (const q of [wq[0], wq[2], wq[1], wq[3], wq[5], wq[4]]) {
        W.push('position', q[0], q[1], q[2]); W.push('normal', nx, 0, nz); W.push('uv', q[3], q[4]);
        W.push('tan3', ux, 0, uz); W.push('wdata', style, seed, shop, balc); W.push('tint', tint.r, tint.g, tint.b); W.push('floors', floors);
      }
      // parapet iç yüzü
      if (!hipped && b.k !== 'x') {
        const c = tint.clone().multiplyScalar(0.8);
        for (const q of [[ax, roofY, az], [bx, wallTop, bz], [bx, roofY, bz], [ax, roofY, az], [ax, wallTop, az], [bx, wallTop, bz]]) { P.push('position', ...q); P.push('normal', -nx, 0, -nz); P.push('color', c.r, c.g, c.b); }
        // parapet üstü harpuşta
        if (detail) box(P, (ax + bx) / 2, wallTop + 0.05, (az + bz) / 2, ux, uz, L + 0.1, 0.1, 0.35, COPING);
      }
      if (!detail) continue;
      // yokuşta yukarı alınan isimli tabelayı alt kat balkonları kapatmasın
      const isNamed = named.has(i), rise = isNamed ? this.w.ground(ax + dx * 0.5 + nx * 0.6, az + dz * 0.5 + nz * 0.6) - fb : 0;
      // balkonlar
      if (balc) {
        const bw = L / nb;
        for (let fl = rise > 0.4 ? Math.ceil((rise + 4) / 3) : 1; fl < floors; fl++) for (let bay = 0; bay < nb; bay++) {
          if ((bay + seed) % 3 !== 1) continue;
          const t = (bay + 0.5) / nb, cx = ax + dx * t, cz = az + dz * t, y = fb + fl * 3, D = 1.25, wb = bw * 0.96;
          const ox = cx + nx * D / 2, oz = cz + nz * D / 2;
          box(P, ox, y - 0.08, oz, ux, uz, wb, 0.18, D, SLAB, 32);
          if (balcType === 0) {
            // ön ve yan korkuluk: tek dörtgen + çubuk dokusu
            const fx = cx + nx * (D - 0.03), fz = cz + nz * (D - 0.03);
            railQuad(RL, fx - ux * wb / 2, fz - uz * wb / 2, fx + ux * wb / 2, fz + uz * wb / 2, y, 1.0, nx, nz);
            for (const sd of [-1, 1]) { const sx = cx + ux * sd * wb / 2, sz = cz + uz * sd * wb / 2; railQuad(RL, sx, sz, sx + nx * D, sz + nz * D, y, 1.0, ux * sd, uz * sd); }
          } else {
            box(P, cx + nx * (D - 0.06), y + 0.5, cz + nz * (D - 0.06), ux, uz, wb, 1.0, 0.12, tint, 8 | 1 | 2);
            for (const s of [-1, 1]) box(P, cx + ux * s * (wb / 2 - 0.06) + nx * D / 2, y + 0.5, cz + uz * s * (wb / 2 - 0.06) + nz * D / 2, ux, uz, 0.12, 1.0, D, tint, 8 | 32 | 16);
            if (balcType === 2) {
              // cam balkon: ön + iki yan tek cam yüzey
              const gx = cx + nx * (D - 0.06), gz = cz + nz * (D - 0.06), y0 = y + 1.02, y1 = y + 2.5;
              quad(G, [[gx - ux * wb / 2, y0, gz - uz * wb / 2], [gx + ux * wb / 2, y0, gz + uz * wb / 2], [gx + ux * wb / 2, y1, gz + uz * wb / 2], [gx - ux * wb / 2, y1, gz - uz * wb / 2]], [nx, 0, nz]);
              for (const sd of [-1, 1]) { const sx = cx + ux * sd * (wb / 2 - 0.06), sz = cz + uz * sd * (wb / 2 - 0.06); quad(G, [[sx, y0, sz], [sx + nx * D, y0, sz + nz * D], [sx + nx * D, y1, sz + nz * D], [sx, y1, sz]], [ux * sd, 0, uz * sd]); }
              box(P, ox, y + 2.55, oz, ux, uz, wb, 0.1, D, lin('#d8d4cc'));
            }
          }
        }
      }
      // klima dış üniteleri
      if (b.k === 'r' && floors >= 2 && !isNamed && hash(id * 5 + i) < 0.35) {
        const fl = 1 + Math.floor(hash(id + i * 3) * (floors - 1)), t = hash(id * 9 + i);
        box(P, ax + dx * t + nx * 0.25, fb + fl * 3 + 0.4, az + dz * t + nz * 0.25, ux, uz, 0.8, 0.55, 0.3, lin('#e8e8e4'));
      }
      // dükkan tabelası + tente
      if (shop === 1 && L > 4 && !isNamed && this.w.ground(ax + dx * 0.5 + nx * 0.6, az + dz * 0.5 + nz * 0.6) < fb + 0.9) {
        const sw = Math.min(L * 0.85, 9), cx = ax + dx * 0.5, cz = az + dz * 0.5, y = fb + 3.05;
        const si = Math.floor(hash(id * 3 + i) * this.signs.cols * this.signs.rows);
        signQuad(S, cx + nx * 0.16, y, cz + nz * 0.16, ux, uz, nx, nz, sw, 0.85, si, this.signs);
        box(P, cx + nx * 0.08, y, cz + nz * 0.08, ux, uz, sw + 0.1, 0.95, 0.14, lin('#2a2a2a'));
        if (hash(id * 11 + i) < 0.45) {
          const ac = lin(['#b3121b', '#1e5a8a', '#2e7d32', '#c9a227', '#5d4037'][Math.floor(hash(id + i) * 5)]);
          const y1 = fb + 2.55, y2 = fb + 2.15, D = 1.3;
          const v = [[ax + dx * 0.08, y1, az + dz * 0.08], [bx - dx * 0.08, y1, bz - dz * 0.08], [bx - dx * 0.08 + nx * D, y2, bz - dz * 0.08 + nz * D], [ax + dx * 0.08 + nx * D, y2, az + dz * 0.08 + nz * D]];
          const ny = D / Math.hypot(D, 0.4), sn = 0.4 / Math.hypot(D, 0.4);
          quad(P, v, [nx * sn, ny, nz * sn], ac);
          quad(P, v, [-nx * sn, -ny, -nz * sn], ac.clone().multiplyScalar(0.6));
        }
      }
    }
    // ---------- çatı ----------
    if (hipped) hipRoof(RT, P, b, wallTop, tint);
    else {
      const contour = []; for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
      const tris = THREE.ShapeUtils.triangulateShape(contour, []);
      const rv = hash(id * 23), rc = lin(rv < 0.25 ? '#6b6b6b' : rv < 0.5 ? '#a8a49c' : rv < 0.8 ? '#b8b2a6' : '#8f8a80');
      for (const t of tris) {
        const A = contour[t[0]], B = contour[t[1]], C = contour[t[2]];
        const cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
        for (const v of cr < 0 ? [A, B, C] : [A, C, B]) { RF.push('position', v.x, roofY, v.y); RF.push('normal', 0, 1, 0); RF.push('uv', v.x / 5, v.y / 5); RF.push('color', rc.r, rc.g, rc.b); }
      }
      if (detail && (b.k === 'r' || b.k === 'c') && b.lv >= 2) roofProps(P, M, G, b, roofY, tint);
    }
    // cami
    if (b.k === 'm' && b.area > 50) mosque(P, M, b, wallTop);
    // AVM tabelası
    if (b.k === 'a' && b.n) {
      const name = /ftz/i.test(b.n) ? 'FTZ AVM' : b.n.replace(/Alışveriş Merkezi/i, 'AVM');
      const c = textCanvas(name, { w: 1024, h: 192, bg: '#0e1620', fg: '#ffd84a', font: '900 140px system-ui, sans-serif' });
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), toneMapped: false }));
      sp.position.set(b.cx, b.top + 7, b.cz); sp.scale.set(24, 24 * 192 / 1024, 1); extra.push(sp);
    }
  }

  // gece: pencereler ve dükkân tabelaları yanar
  setNight(n) {
    this.night.value = n; if (Math.abs(n - (this.nightSet ?? -1)) < 0.02) return; this.nightSet = n;
    this.signMat.emissiveIntensity = 0.05 + n * 0.45; for (const m of this.poiSignCache.values()) m.emissiveIntensity = 0.08 + n * 0.55;
  }
  // isimli yerler: hangi binanın hangi duvarında? (rastgele tabelalar onların üstüne binmesin)
  setPois(pois, styleFn) {
    this.poiGrid = new Map();
    for (const poi of pois) { const st = styleFn(poi); if (!st) continue; const k = Math.floor(poi.x / 40) + ',' + Math.floor(poi.z / 40); let a = this.poiGrid.get(k); if (!a) this.poiGrid.set(k, a = []); a.push(poi); }
  }
  wallOf(poi) {
    let best = null, bd = 16;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const b of this.w.buildingsNear(poi.x + dx * 25, poi.z + dz * 25)) {
      if (b.k === 'mt' || b.k === 'o') continue;
      const p = b.p, n = p.length / 2;
      for (let i = 0; i < n; i++) {
        const ax = p[i * 2], az = p[i * 2 + 1], bx = p[((i + 1) % n) * 2], bz = p[((i + 1) % n) * 2 + 1], L = Math.hypot(bx - ax, bz - az);
        if (L < 3) continue;
        const [qx, qz] = closestOnSeg(poi.x, poi.z, ax, az, bx, bz), d = Math.hypot(qx - poi.x, qz - poi.z);
        if (d < bd) { bd = d; best = { i, ax, az, t: Math.hypot(qx - ax, qz - az), ux: (bx - ax) / L, uz: (bz - az) / L, L, b }; }
      }
    }
    return best;
  }
  namedWalls(b) {
    const out = new Set(); if (!this.poiGrid) return out;
    for (let gz = Math.floor((b.minz - 16) / 40); gz <= Math.floor((b.maxz + 16) / 40); gz++) for (let gx = Math.floor((b.minx - 16) / 40); gx <= Math.floor((b.maxx + 16) / 40); gx++)
      for (const poi of this.poiGrid.get(gx + ',' + gz) || []) { if (poi.x < b.minx - 16 || poi.x > b.maxx + 16 || poi.z < b.minz - 16 || poi.z > b.maxz + 16) continue; const w = this.wallOf(poi); if (w && w.b === b) out.add(w.i); }
    return out;
  }

  // isimli POI tabelaları (yakın)
  poiSigns(pois, styleFn) {
    const group = new THREE.Group(), used = new Map();
    for (const poi of pois) {
      const st = styleFn(poi); if (!st) continue;
      const best = this.wallOf(poi); if (!best) continue;
      const w = Math.min(st.brand ? 6.4 : 5.2, best.L * 0.9), h = w / 4;
      // tabela duvardan taşmasın, aynı duvardaki başka tabelanın üstüne binmesin
      const lo = Math.min(w / 2 + 0.15, best.L / 2), hi = best.L - lo, key0 = best.b.id + ':' + best.i;
      const taken = used.get(key0) || []; if (!taken.length) used.set(key0, taken);
      const t0 = Math.max(lo, Math.min(hi, best.t)); let t = null;
      for (let k = 0; k < 24 && t === null; k++) { const c = t0 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.8; if (c >= lo - 1e-6 && c <= hi + 1e-6 && taken.every((q) => Math.abs(q.t - c) > (q.w + w) / 2 + 0.3)) t = c; }
      if (t === null) continue;
      taken.push({ t, w });
      const key = poi.n + '|' + st.bg;
      let mat = this.poiSignCache.get(key);
      if (!mat) {
        const c = textCanvas(st.label, { w: 512, h: 128, bg: st.bg, fg: st.fg, border: st.border, sub: st.sub });
        const t = canvasTex(c); mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', emissiveIntensity: 0.08 + this.night.value * 0.55, roughness: 0.4 });
        this.poiSignCache.set(key, mat);
      }
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      const nx = -best.uz, nz = best.ux;
      const qx = best.ax + best.ux * t, qz = best.az + best.uz * t;
      // yokuşta zemin dükkan katından yüksekse tabela toprağa gömülmesin
      const gy = this.w.ground(qx + nx * 0.6, qz + nz * 0.6), y = Math.max(best.b.base + 0.6 + 3 - h / 2 - 0.05, Math.min(gy + 2.2 + h / 2, best.b.top - h / 2 - 0.1));
      m.position.set(qx + nx * 0.25, y, qz + nz * 0.25);
      m.rotation.y = Math.atan2(nx, nz);
      group.add(m);
      if (st.brand) { // ışıklı kutu çerçevesi
        const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, h + 0.3, 0.3), this.propMat);
        fr.position.copy(m.position).addScaledVector(new THREE.Vector3(nx, 0, nz), -0.16); fr.rotation.y = m.rotation.y; group.add(fr);
        poi.sign = { x: m.position.x, z: m.position.z, nx, nz };
      }
    }
    this.scene.add(group);
    return group;
  }
}

// korkuluk dokusu: üst/alt boru + dikey çubuklar (alfa)
function railTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64); g.fillStyle = '#fff';
  g.fillRect(0, 0, 64, 6); g.fillRect(0, 50, 64, 4);
  for (let x = 2; x < 64; x += 11) g.fillRect(x, 0, 3, 64);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function railQuad(RL, ax, az, bx, bz, y, h, nx, nz) {
  const L = Math.hypot(bx - ax, bz - az), u1 = L / 0.66;
  const v = [[ax, y, az, 0, 0], [bx, y, bz, u1, 0], [bx, y + h, bz, u1, 1], [ax, y + h, az, 0, 1]];
  for (const k of [0, 1, 2, 0, 2, 3]) { RL.push('position', v[k][0], v[k][1], v[k][2]); RL.push('normal', nx, 0, nz); RL.push('uv', v[k][3], v[k][4]); }
}
function signQuad(S, cx, cy, cz, ux, uz, nx, nz, w, h, idx, atlas) {
  const col = idx % atlas.cols, row = Math.floor(idx / atlas.cols);
  const u0 = col / atlas.cols, u1 = (col + 1) / atlas.cols, v1 = 1 - row / atlas.rows, v0 = 1 - (row + 1) / atlas.rows;
  const hx = w / 2, hy = h / 2;
  const v = [[cx - ux * hx, cy - hy, cz - uz * hx, u0, v0], [cx + ux * hx, cy - hy, cz + uz * hx, u1, v0], [cx + ux * hx, cy + hy, cz + uz * hx, u1, v1], [cx - ux * hx, cy + hy, cz - uz * hx, u0, v1]];
  // dışarıdan bakınca u sağa
  for (const k of [0, 1, 2, 0, 2, 3]) { S.push('position', v[k][0], v[k][1], v[k][2]); S.push('normal', nx, 0, nz); S.push('uv', v[k][3], v[k][4]); }
}

function hipRoof(RT, P, b, eave, tint) {
  const [cx, cz, ang, L0, W0] = b.rf, ov = 0.45;
  let ux = Math.cos(ang), uz = Math.sin(ang), L = L0 + ov * 2, W = W0 + ov * 2;
  if (W > L) { [L, W] = [W, L]; [ux, uz] = [-uz, ux]; }
  const vx = -uz, vz = ux, rise = W / 2 * 0.55, r = (L - W) / 2, top = eave + rise;
  const C = (a, c) => [cx + ux * a + vx * c, cz + uz * a + vz * c];
  const p00 = C(-L / 2, -W / 2), p10 = C(L / 2, -W / 2), p11 = C(L / 2, W / 2), p01 = C(-L / 2, W / 2);
  const r0 = C(-r, 0), r1 = C(r, 0);
  const tc = new THREE.Color(['#a8523a', '#b3613f', '#94483a', '#8a5a48', '#9c4f36'][Math.floor(hash(b.id) * 5)]);
  const slope = Math.hypot(W / 2, rise);
  const face = (verts, uvs) => {
    const a = new THREE.Vector3(...verts[0]), bb = new THREE.Vector3(...verts[1]), c = new THREE.Vector3(...verts[2]);
    const nn = new THREE.Vector3().subVectors(bb, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    let ord = [0, 1, 2]; if (nn.y < 0) { nn.negate(); ord = [0, 2, 1]; }
    for (const k of ord) { RT.push('position', ...verts[k]); RT.push('normal', nn.x, nn.y, nn.z); RT.push('uv', uvs[k][0], uvs[k][1]); RT.push('color', tc.r, tc.g, tc.b); }
  };
  const S = 2.2;
  const P3 = (q, y) => [q[0], y, q[1]];
  // uzun yüzler (yamuk -> 2 üçgen)
  face([P3(p00, eave), P3(p10, eave), P3(r1, top)], [[0, 0], [L / S, 0], [(L / 2 + r) / S, slope / S]]);
  face([P3(p00, eave), P3(r1, top), P3(r0, top)], [[0, 0], [(L / 2 + r) / S, slope / S], [(L / 2 - r) / S, slope / S]]);
  face([P3(p11, eave), P3(p01, eave), P3(r0, top)], [[0, 0], [L / S, 0], [(L / 2 + r) / S, slope / S]]);
  face([P3(p11, eave), P3(r0, top), P3(r1, top)], [[0, 0], [(L / 2 + r) / S, slope / S], [(L / 2 - r) / S, slope / S]]);
  const es = Math.hypot(L / 2 - r, rise);
  face([P3(p10, eave), P3(p11, eave), P3(r1, top)], [[0, 0], [W / S, 0], [W / 2 / S, es / S]]);
  face([P3(p01, eave), P3(p00, eave), P3(r0, top)], [[0, 0], [W / S, 0], [W / 2 / S, es / S]]);
  // saçak altı
  const sc = tint.clone().multiplyScalar(0.7);
  quad(P, [p00, p10, p11, p01].map((q) => [q[0], eave - 0.02, q[1]]), [0, -1, 0], sc);
  // baca
  if (hash(b.id * 3) < 0.5) box(P, cx + ux * r * 0.5, top - 0.2, cz + uz * r * 0.5, ux, uz, 0.6, 1.6, 0.6, lin('#9a6a52'));
}

// duvarsız saçak (akaryakıt, pazar yeri): ince tabla + direkler
function canopy(P, M, b) {
  const p = b.p, n = p.length / 2, y1 = b.top, y0 = y1 - 0.45, cont = [];
  for (let i = 0; i < n; i++) cont.push(new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
  const top = lin('#d9d6cf'), under = lin('#c4c2bc'), edge = lin(['#b3262b', '#1f5f9e', '#e8e4da', '#2f7a46'][Math.floor(hash(b.id * 3) * 4)]);
  for (const t of THREE.ShapeUtils.triangulateShape(cont, [])) {
    const v = t.map((k) => cont[k]);
    quad3(P, v.map((q) => [q.x, y1, q.y]), [0, 1, 0], top); quad3(P, v.map((q) => [q.x, y0, q.y]), [0, -1, 0], under);
  }
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], az = p[i * 2 + 1], bx = p[((i + 1) % n) * 2], bz = p[((i + 1) % n) * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.1) continue;
    quad(P, [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], [-(bz - az) / L, 0, (bx - ax) / L], edge);
    // direkler: köşeler ve uzun kenarlarda her ~9 m, tablanın 0.6 m içinde
    const k = Math.max(1, Math.round(L / 9));
    for (let j = 0; j < k; j++) {
      const x = ax + (bx - ax) * j / k, z = az + (bz - az) * j / k, dx = b.cx - x, dz = b.cz - z, d = Math.hypot(dx, dz) || 1;
      cyl(M, x + dx / d * 0.7, b.base, z + dz / d * 0.7, 0.13, y0 - b.base, lin('#9a9da0'), 8);
    }
  }
}
function quad3(A, v, n, col) {
  const cr = (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]);
  for (const i of cr * n[1] >= 0 ? [0, 1, 2] : [0, 2, 1]) { A.push('position', ...v[i]); A.push('normal', ...n); A.push('color', col.r, col.g, col.b); }
}
function insideWithMargin(b, x, z, m) {
  if (!pip(x, z, b.p)) return false;
  const p = b.p, n = p.length / 2;
  for (let i = 0; i < n; i++) { const [qx, qz] = closestOnSeg(x, z, p[i * 2], p[i * 2 + 1], p[((i + 1) % n) * 2], p[((i + 1) % n) * 2 + 1]); if (Math.hypot(qx - x, qz - z) < m) return false; }
  return true;
}
function roofProps(P, M, G, b, y, tint) {
  let s = b.id * 101;
  const rnd = () => hash(s++ * 7 + 3);
  // asansör/merdiven kulesi
  if (b.lv >= 4 && b.area > 120) {
    for (let k = 0; k < 6; k++) {
      const x = b.minx + (b.maxx - b.minx) * (0.3 + rnd() * 0.4), z = b.minz + (b.maxz - b.minz) * (0.3 + rnd() * 0.4);
      if (insideWithMargin(b, x, z, 2.5)) { box(P, x, y + 1.3, z, 1, 0, 3.2, 2.6, 2.8, tint.clone().multiplyScalar(0.92)); box(P, x, y + 2.65, z, 1, 0, 3.4, 0.1, 3.0, lin('#bdb8ae')); break; }
    }
  }
  // güneş enerjili su ısıtıcıları (Ankara klasiği)
  const nSol = b.area > 80 ? Math.floor(rnd() * 4) + (rnd() < 0.7 ? 1 : 0) : 0;
  for (let k = 0, placed = 0; k < 14 && placed < nSol; k++) {
    const x = b.minx + (b.maxx - b.minx) * rnd(), z = b.minz + (b.maxz - b.minz) * rnd();
    if (!insideWithMargin(b, x, z, 1.4)) continue;
    placed++;
    const yaw = (rnd() - 0.5) * 0.4, ux = Math.cos(yaw), uz = Math.sin(yaw);
    // panel (güneye, +z'ye bakar): eğik
    const tilt = 0.7, pw = 1.9, pl = 1.0;
    const fx = -uz, fz = ux; // panelin baktığı yatay yön (+z civarı)
    const cyp = y + 0.55, czp = z, cxp = x;
    const hx = pw / 2, hl = pl / 2, ct = Math.cos(tilt), st = Math.sin(tilt);
    const corner = (a, c) => [cxp + ux * a + fx * c * ct, cyp - c * st, czp + uz * a + fz * c * ct];
    const v = [corner(-hx, -hl), corner(hx, -hl), corner(hx, hl), corner(-hx, hl)];
    const nn = new THREE.Vector3(fx * st, ct, fz * st);
    const pc = lin('#1b2a44');
    quad(G, v.map((q) => [q[0], q[1] + 0.01, q[2]]), [nn.x, nn.y, nn.z]);
    quad(P, v, [-nn.x, -nn.y, -nn.z], pc);
    // depo
    cyl(M, cxp - fx * 0.75, cyp + 0.65, czp - fz * 0.75, 0.3, 1.9, lin('#d9dcdd'), 10, 'h', ux, uz);
    // ayaklar
    for (const a of [-0.8, 0.8]) box(M, cxp + ux * a - fx * 0.5, y + 0.4, czp + uz * a - fz * 0.5, ux, uz, 0.05, 0.8, 0.05, lin('#777'));
  }
  // su deposu
  if (rnd() < 0.5) for (let k = 0; k < 6; k++) {
    const x = b.minx + (b.maxx - b.minx) * rnd(), z = b.minz + (b.maxz - b.minz) * rnd();
    if (insideWithMargin(b, x, z, 1.2)) { box(P, x, y + 0.55, z, 1, 0, 1.2, 1.1, 1.0, lin(rnd() < 0.5 ? '#3d6fa8' : '#e8e8e4')); break; }
  }
  // çanak antenler
  const nd = Math.floor(rnd() * 3);
  for (let k = 0, placed = 0; k < 8 && placed < nd; k++) {
    const x = b.minx + (b.maxx - b.minx) * rnd(), z = b.minz + (b.maxz - b.minz) * rnd();
    if (!insideWithMargin(b, x, z, 0.6)) continue; placed++;
    box(M, x, y + 0.5, z, 1, 0, 0.05, 1.0, 0.05, lin('#888'));
    cyl(P, x, y + 1.05, z + 0.1, 0.42, 0.06, lin('#eeeeea'), 10, 'h', 0.3, 0.95);
  }
}

function mosque(P, M, b, top) {
  const r = Math.min(10, Math.sqrt(b.area) * 0.33);
  const lead = lin('#8a9aa2'), stone = lin('#efebe2'), gold = lin('#d8b048');
  // kubbe
  const seg = 18, rings = 8;
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const t0 = i / rings * Math.PI / 2, t1 = (i + 1) / rings * Math.PI / 2, a0 = j / seg * Math.PI * 2, a1 = (j + 1) / seg * Math.PI * 2;
    const pt = (t, a) => [b.cx + Math.cos(a) * Math.cos(t) * r, top + 1.2 + Math.sin(t) * r * 0.95, b.cz + Math.sin(a) * Math.cos(t) * r];
    const nr = (t, a) => [Math.cos(a) * Math.cos(t), Math.sin(t), Math.sin(a) * Math.cos(t)];
    const v = [pt(t0, a0), pt(t0, a1), pt(t1, a1), pt(t1, a0)], n = [nr(t0, a0), nr(t0, a1), nr(t1, a1), nr(t1, a0)];
    for (const k of [0, 2, 1, 0, 3, 2]) { M.push('position', ...v[k]); M.push('normal', ...n[k]); M.push('color', lead.r, lead.g, lead.b); }
  }
  cyl(P, b.cx, top - 0.2, b.cz, r * 1.02, 1.45, stone, 18);
  cyl(M, b.cx, top + 1.2 + r * 0.95, b.cz, 0.12, 1.6, gold, 6);
  // minareler
  const corners = b.rf ? null : null;
  const cnt = b.area > 450 ? 2 : 1;
  const spots = [[b.maxx + 1.6, b.minz - 1.6], [b.minx - 1.6, b.minz - 1.6]];
  for (let k = 0; k < cnt; k++) {
    const [x, z] = spots[k], gy = b.base + 0.6, h = 22 + r * 2.2;
    cyl(P, x, gy, z, 1.3, 2.5, stone, 12);
    cyl(P, x, gy + 2.5, z, 0.95, h, stone, 12);
    cyl(P, x, gy + h * 0.78, z, 1.55, 0.5, stone, 12);
    cyl(M, x, gy + h * 0.78 + 0.5, z, 1.5, 0.9, lead, 12);
    // külah
    const ch = 6, base = gy + h + 2.5;
    for (let j = 0; j < 12; j++) {
      const a0 = j / 12 * Math.PI * 2, a1 = (j + 1) / 12 * Math.PI * 2;
      const v = [[x + Math.cos(a0) * 1.0, base, z + Math.sin(a0) * 1.0], [x + Math.cos(a1) * 1.0, base, z + Math.sin(a1) * 1.0], [x, base + ch, z]];
      const nm = [Math.cos((a0 + a1) / 2) * 0.98, 0.17, Math.sin((a0 + a1) / 2) * 0.98];
      for (const q of [v[0], v[2], v[1]]) { M.push('position', ...q); M.push('normal', ...nm); M.push('color', lead.r, lead.g, lead.b); }
    }
    cyl(M, x, base + ch, z, 0.08, 1.2, gold, 6);
  }
}
