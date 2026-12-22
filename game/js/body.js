// İnsan gövdeleri: MakeHuman (CC0) ağlarından üretilmiş beden, yüz, saç ve kıyafet parçaları (tools/build_people.py).
// Bütün insanlar tek doku atlasını kullanır; kıyafet, ten ve saç renkleri kişi başına verilir.
import * as THREE from 'three';
import { fromB64 } from './world.js';

// köşe yuvaları: hangi rengin çarpılacağını söyler
export const SL = { raw: 0, skin: 1, hair: 2, top: 3, bottom: 4, shoe: 5, acc: 6 };
export let BODY = null; // { bones, par, rigs, pieces, tex, face, cell }
const KINDS = [Int16Array, Int8Array, Uint16Array, Uint8Array, Uint8Array, Int8Array], SIZE = [4, 4, 2, 4, 4, 4];
export const POS = 1 / 16000, MRF = 0.02;

export async function loadBodies(base, lowTex = false) {
  const get = async (f) => { for (let i = 0; ; i++) { try { const r = await fetch(base + f); if (!r.ok) throw new Error('HTTP ' + r.status); return r; } catch (e) { if (i >= 2) throw new Error(f + ': ' + e.message); await new Promise((r) => setTimeout(r, 400 * (i + 1))); } } };
  const [bin, img] = await Promise.all([get('insan.txt').then((r) => r.text()).then(fromB64), get('insan.webp').then((r) => r.blob())]);
  const n = new DataView(bin).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, n))), o0 = 4 + n;
  for (const p of H.pieces) {
    p.arr = p.o.map((o, i) => (i === 5 && !o ? null : new KINDS[i](bin, o0 + o, p.v * SIZE[i])));
    p.idx = p.l.map(([o, k]) => new Uint16Array(bin, o0 + o, k));
  }
  const rigs = {};
  for (const [k, r] of Object.entries(H.rigs)) {
    const R = rigs[k] = { ...r, k, inv: r.inv.map((a) => new THREE.Matrix4().set(...a, 0, 0, 0, 1)), L: {}, pieces: {} };
    H.bones.forEach((b, i) => { R.L[b] = new THREE.Vector3(...r.loc[i]); });
    R.l1 = -R.L.shL.y; R.l2 = -R.L.ftL.y; R.a1 = -R.L.loL.y; R.a2 = -R.L.haL.y; R.hip = R.L.hips.y; R.k = R.tall / 1.78; // R.hip: ayakta kalça kemiği yüksekliği
    R.stand = R.l1 + R.l2 + R.foot.h - R.L.thL.y; // dizler dümdüzken kalça kemiğinin yüksekliği
  }
  for (const p of H.pieces) rigs[p.r].pieces[p.n] = p;
  let bmp; const opt = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, S = lowTex ? 1024 : H.atlas;
  try { bmp = await createImageBitmap(img, S === H.atlas ? opt : { ...opt, resizeWidth: S, resizeHeight: S, resizeQuality: 'high' }); } catch (e) { bmp = new Image(); bmp.src = URL.createObjectURL(img); await bmp.decode(); }
  const tex = new THREE.Texture(bmp); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = lowTex ? 2 : 6; tex.premultiplyAlpha = false; tex.needsUpdate = true; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  if (bmp.close) tex.onUpdate = () => { tex.onUpdate = null; }; // bağlam kaybında yeniden yüklenebilsin diye görüntü tutulur
  return BODY = { ...H, rigs, tex };
}

// iskelet (duruş: ayakta, kollar aşağıda)
export function makeRig(R, cls = THREE.Object3D) {
  const b = {}; BODY.bones.forEach((n, i) => { const o = b[n] = new cls(); o.name = n; o.position.copy(R.L[n]); const p = BODY.par[i]; if (p >= 0) b[BODY.bones[p]].add(o); }); return b;
}

// ---------------------------------------------------------------- ortak gölgelendirici parçaları
// ten: atlasın alfa kanalı kaş/sakal/bıyık maskesidir; saç rengiyle karışır. Ötekilerde alfa kesiktir.
const FACE_FN = () => { const f = BODY.face, c = f.cells[0]; return `
vec4 tenRenk(vec4 t, vec2 uv, vec3 ton, vec3 sac, vec2 kil){ float m = 1. - t.a; if (m > .01) { vec2 q = mod(uv * ${BODY.atlas.toFixed(1)}, vec2(${c[2].toFixed(1)}, ${c[3].toFixed(1)})) / vec2(${c[2].toFixed(1)}, ${c[3].toFixed(1)});
  float k = q.x < ${f.brow.toFixed(4)} ? .92 : (q.x > ${f.stache[0].toFixed(4)} && q.x < ${f.stache[2].toFixed(4)} && q.y > ${f.stache[1].toFixed(4)} && q.y < ${f.stache[3].toFixed(4)}) ? kil.y : kil.x; return vec4(mix(t.rgb * ton, sac, m * k), 1.); } return vec4(t.rgb * ton, 1.); }`; };
export const PBR = {
  vary: 'varying vec3 vTon; varying vec4 vEk; varying vec3 vSac;', // vEk: yuva, sakal, bıyık, ortam gölgesi
  frag: () => `varying vec3 vTon; varying vec4 vEk; varying vec3 vSac;${FACE_FN()}`,
  map: `vec4 tx = texture2D(map, vMapUv); if (vEk.x > .5 && vEk.x < 1.5) tx = tenRenk(tx, vMapUv, vTon, vSac, vEk.yz); else tx.rgb *= vTon; diffuseColor *= tx; diffuseColor.rgb *= .35 + .65 * vEk.w;`,
  rough: `float roughnessFactor = vEk.x < .5 ? .7 : vEk.x < 1.5 ? .56 : vEk.x < 2.5 ? .52 : vEk.x > 4.5 && vEk.x < 5.5 ? .5 : .9;`,
  // tende ışığın yumuşaması: gölge kenarı kızarır
  skin: `if (vEk.x > .5 && vEk.x < 1.5) reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.055, .018, .01);`,
};
export function patchFrag(sh, extra = '') {
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PBR.frag() + extra).replace('#include <map_fragment>', PBR.map).replace('#include <roughnessmap_fragment>', PBR.rough).replace('#include <aomap_fragment>', PBR.skin);
}

// ---------------------------------------------------------------- renkler
const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const GAIN = 2.06; // boyanabilir dokular 0,72 gri çevresinde: çarpan bunu telafi eder
export function tints(look) { const w = [1, 1, 1], g = (h) => { const c = lin(h), y = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; return c.map((v) => (v + (y - v) * 0.3) * GAIN); }, s = lin(look.skin).map((v, i) => v / [0.6038, 0.3372, 0.2195][i] * [0.84, 0.77, 0.72][i]); return [w, s, lin(look.hair).map((v) => v * 3.6), g(look.top), g(look.bottom), g(look.shoe), g(look.acc || '#808080')]; }

// ---------------------------------------------------------------- tek kişilik ağ (oyuncu, görev verenler, metro yolcuları)
/** look: { rig, parts: [...], skin, hair, top, bottom, shoe, acc, face, beard, stache } */
export function personMesh(look, { lod = 0, morph = false } = {}) {
  const R = BODY.rigs[look.rig], ps = look.parts.map((n) => { const p = R.pieces[n]; if (!p) throw new Error('parça yok: ' + look.rig + ':' + n); return p; }), T = tints(look), C = BODY.face.cells;
  let nv = 0, ni = 0; for (const p of ps) { nv += p.v; ni += p.idx[Math.min(lod, p.idx.length - 1)].length; }
  const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), U = new Uint16Array(nv * 2), SI = new Uint8Array(nv * 4), SW = new Uint8Array(nv * 4), Cc = new Float32Array(nv * 3), E = new Uint8Array(nv * 4), I = new Uint16Array(ni), M = morph ? [new Float32Array(nv * 3), new Float32Array(nv * 3)] : null;
  const c0 = C[0], cf = C[look.face], du = (cf[0] - c0[0]) / BODY.atlas * 65535, dv = (cf[1] - c0[1]) / BODY.atlas * 65535, fx = (c0[0] + c0[2]) / BODY.atlas * 65535, fy = (c0[1] + c0[3]) / BODY.atlas * 65535; let v = 0, i0 = 0;
  for (const p of ps) {
    const [a, n, u, bi, bw, m] = p.arr, head = p.n[0] === 'h' || p.n[0] === 'u';
    for (let i = 0; i < p.v; i++) {
      const o = v + i, s = a[i * 4 + 3]; for (let k = 0; k < 3; k++) { P[o * 3 + k] = a[i * 4 + k] * POS; Cc[o * 3 + k] = T[s][k]; }
      const sk = s === SL.skin && u[i * 2] < fx && u[i * 2 + 1] < fy; U[o * 2] = u[i * 2] + (sk ? du : 0); U[o * 2 + 1] = u[i * 2 + 1] + (sk ? dv : 0);
      for (let k = 0; k < 4; k++) { N[o * 4 + k] = n[i * 4 + k]; SI[o * 4 + k] = bi[i * 4 + k]; SW[o * 4 + k] = bw[i * 4 + k]; }
      E[o * 4] = s; E[o * 4 + 3] = n[i * 4 + 3] * 2;
      if (M && m && head) { M[0][o * 3 + 1] = m[i * 4] / 127 * MRF; M[0][o * 3 + 2] = m[i * 4 + 1] / 127 * MRF; M[1][o * 3 + 1] = m[i * 4 + 2] / 127 * MRF; M[1][o * 3 + 2] = m[i * 4 + 3] / 127 * MRF; }
    }
    const ix = p.idx[Math.min(lod, p.idx.length - 1)]; for (let k = 0; k < ix.length; k++) I[i0 + k] = ix[k] + v; v += p.v; i0 += ix.length;
  }
  const g = new THREE.BufferGeometry(), at = (n, a, s, nm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, nm)); at('position', P, 3); at('normal', N, 4, true); at('uv', U, 2, true); at('skinIndex', SI, 4); at('skinWeight', SW, 4, true); at('ton', Cc, 3); at('ek', E, 4); g.setIndex(new THREE.BufferAttribute(I, 1));
  if (M) { g.morphAttributes.position = M.map((a) => new THREE.BufferAttribute(a, 3)); g.morphTargetsRelative = true; }
  const bones = makeRig(R, THREE.Bone), mat = personMat(T[2], look), mesh = new THREE.SkinnedMesh(g, mat); mesh.add(bones.hips); mesh.bind(new THREE.Skeleton(BODY.bones.map((n) => bones[n]), R.inv.map((m) => m.clone())), new THREE.Matrix4());
  mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9 * R.k, 0), 1.35 * R.k); mesh.customDepthMaterial = depthMat(); if (M) mesh.morphTargetInfluences = [0, 0];
  return { mesh, bones, R };
}
let _dm = null; const depthMat = () => (_dm ??= new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }));
function personMat(hair, look) {
  const m = new THREE.MeshStandardMaterial({ map: BODY.tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8 }), hc = new THREE.Vector3(...hair).multiplyScalar(0.21), kil = new THREE.Vector2(look.beard || 0, look.stache || 0);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSac = { value: hc }; sh.uniforms.uKil = { value: kil };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 ton; attribute vec4 ek; uniform vec3 uSac; uniform vec2 uKil; ' + PBR.vary).replace('#include <begin_vertex>', '#include <begin_vertex>\nvTon = ton; vSac = uSac; vEk = vec4(ek.x, uKil, ek.w / 254.);'); patchFrag(sh);
  };
  m.customProgramCacheKey = () => 'insan-tek'; return m;
}

// gerçek gölge kapalıyken ayak altı lekesi: karakter havada durmasın
let _blob = null;
export function blobMat() {
  if (_blob) return _blob; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(0.55, 'rgba(0,0,0,.34)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return _blob = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
