// Araçlar: özgün prosedürel modeller (sedan, hatchback, SUV, taksi, minibüs, otobüs), fizik, trafik yapay zekâsı, park etmiş araçlar.
import * as THREE from 'three';
import { blobMat } from './people.js';
import { clamp, lerp, angDiff, hash, closestOnSeg } from './world.js';

// yan profil: [uzunluk ekseni x (ön = +), yükseklik y]
const TYPES = {
  sedan: { L: 4.5, W: 1.78, wb: 2.65, wr: 0.32, body: [[-2.25, .32], [-2.28, .62], [-2.2, .86], [-1.25, .98], [-.95, 1.42], [.35, 1.44], [1.0, .98], [2.12, .86], [2.27, .6], [2.25, .32]], glass: [[-1.18, .99], [-.93, 1.38], [.33, 1.4], [.95, .99]], mass: 1300, power: 9.5, top: 46 },
  hatch: { L: 4.0, W: 1.72, wb: 2.5, wr: 0.31, body: [[-2.0, .32], [-2.02, .7], [-1.95, 1.3], [-1.75, 1.46], [.3, 1.47], [.95, 1.0], [1.88, .86], [2.02, .6], [2.0, .32]], glass: [[-1.9, 1.0], [-1.72, 1.42], [.28, 1.43], [.9, 1.0]], mass: 1100, power: 8.5, top: 42 },
  suv: { L: 4.6, W: 1.88, wb: 2.75, wr: 0.38, body: [[-2.3, .42], [-2.33, .82], [-2.25, 1.6], [-2.1, 1.74], [.55, 1.76], [1.15, 1.12], [2.25, 1.0], [2.33, .72], [2.3, .42]], glass: [[-2.2, 1.18], [-2.08, 1.7], [.52, 1.71], [1.1, 1.14]], mass: 1800, power: 10, top: 44 },
  van: { L: 5.6, W: 2.0, wb: 3.4, wr: 0.36, body: [[-2.8, .38], [-2.82, 2.2], [-2.7, 2.42], [1.9, 2.42], [2.55, 1.45], [2.8, 1.1], [2.82, .5], [2.8, .38]], glass: [[-2.6, 1.42], [-2.6, 2.1], [1.85, 2.1], [2.45, 1.42]], mass: 2600, power: 7, top: 33 },
  bus: { L: 12, W: 2.5, wb: 6.2, wr: 0.5, body: [[-6, .45], [-6.02, 3.0], [-5.9, 3.12], [5.85, 3.12], [6.0, 2.95], [6.02, .45]], glass: [[-5.95, 1.35], [-5.95, 2.75], [5.97, 2.75], [5.97, 1.2]], mass: 11000, power: 4.5, top: 24 },
};
TYPES.taxi = { ...TYPES.sedan }; TYPES.police = { ...TYPES.sedan, power: 13, top: 52, mass: 1500 };
TYPES.sport = { L: 4.4, W: 1.9, wb: 2.6, wr: 0.34, body: [[-2.2, .27], [-2.22, .62], [-2.12, .88], [-1.5, .95], [-.72, 1.19], [.22, 1.21], [1.08, .86], [2.08, .66], [2.22, .47], [2.2, .27]], glass: [[-1.42, .93], [-.7, 1.15], [.2, 1.17], [1.02, .87]], mass: 1350, power: 17, top: 68 };
TYPES.pickup = { L: 5.2, W: 1.94, wb: 3.1, wr: 0.4, body: [[-2.6, .46], [-2.62, 1.05], [-2.55, 1.12], [-.72, 1.12], [-.56, 1.76], [.62, 1.78], [1.28, 1.16], [2.48, 1.04], [2.62, .76], [2.6, .46]], glass: [[-.62, 1.2], [-.5, 1.7], [.6, 1.72], [1.2, 1.18]], mass: 2100, power: 9.5, top: 42 };
TYPES.ambulans = { ...TYPES.van, power: 9, top: 42 };
TYPES.moto = { L: 2.15, W: 0.72, wb: 1.42, wr: 0.315, two: true, body: [[0, .2], [0, 1.1]], glass: [[0, 0], [0, 0], [0, 0], [0, 0]], mass: 210, power: 15, top: 56, H: 1.6 };
for (const k in TYPES) TYPES[k].H ??= Math.max(...TYPES[k].body.map((q) => q[1]));
export const VTYPES = TYPES;

const paintCache = new Map();
export function paint(color) {
  if (!paintCache.has(color)) paintCache.set(color, new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 }));
  return paintCache.get(color);
}
const glassMat = new THREE.MeshPhysicalMaterial({ color: '#0e151b', metalness: 0.2, roughness: 0.03, envMapIntensity: 1.6, clearcoat: 1 });
const trimMat = new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.6 });
const chromeMat = new THREE.MeshStandardMaterial({ color: '#d8dde0', metalness: 1, roughness: 0.18 });
// lastik + jant tek ağ (köşe renkli): araç başına 8 yerine 4 çizim
const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.62 });
const TIRE_C = new THREE.Color('#1b1b1c'), RIM_C = new THREE.Color('#b9bdc1');
export const headMat = new THREE.MeshStandardMaterial({ color: '#f4f4f0', emissive: '#fff3d6', emissiveIntensity: 0.2, roughness: 0.1 });
const tailBase = new THREE.MeshStandardMaterial({ color: '#6a0a0e', emissive: '#ff1a1a', emissiveIntensity: 0.15, roughness: 0.2 });
const plateTex = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56; const g = c.getContext('2d');
  g.fillStyle = '#f5f5f5'; g.fillRect(0, 0, 256, 56); g.fillStyle = '#1f3f9a'; g.fillRect(0, 0, 30, 56);
  g.fillStyle = '#111'; g.font = 'bold 34px monospace'; g.textBaseline = 'middle'; g.fillText('06 GÇR 06', 40, 30);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4 });

// polis: kapı yazısı + tepe lambası (yanık/sönük malzemeler bütün polis araçlarında ortaktır, aynı anda çakar)
const copTex = (() => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#1240a0'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, 512, 9); g.fillRect(0, 119, 512, 9);
  g.font = 'italic 900 92px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLİS', 256, 69); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();
const ambTex = (() => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#d31f26'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 7); g.fillRect(0, 89, 512, 7);
  g.font = '900 66px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AMBULANS', 256, 51); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();
const ambMat = new THREE.MeshStandardMaterial({ map: ambTex, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
const copMat = new THREE.MeshStandardMaterial({ map: copTex, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
const lampOff = [new THREE.MeshStandardMaterial({ color: '#5a0d10', roughness: 0.25 }), new THREE.MeshStandardMaterial({ color: '#0d1f66', roughness: 0.25 })];
const lampOn = [new THREE.MeshStandardMaterial({ color: '#5a0d10', emissive: '#ff1420', roughness: 0.25 }), new THREE.MeshStandardMaterial({ color: '#0d1f66', emissive: '#1c5cff', roughness: 0.25 })];
export const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const glowMat = ['#ff2430', '#2a66ff'].map((color) => new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
// saniyede iki kez yer değiştiren kırmızı/mavi (daha hızlı çakma ışığa duyarlı kişileri rahatsız eder)
export function policeFlash(t, night) { const k = (t * 2) % 2; for (let i = 0; i < 2; i++) { const u = (k + i) % 2, a = u < 1 ? Math.min(1, u * 6, (1 - u) * 6) : 0; lampOn[i].emissiveIntensity = 0.3 + a * 5; glowMat[i].opacity = a * (0.5 + 0.5 * night); } }

const geoCache = new Map();
function profileGeo(pts, width, bevel) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(Math.PI / 2); // +x (ön) -> -z
  g.computeVertexNormals();
  return g;
}
function wheelArch(L, wb, wr) { return [-wb / 2, wb / 2]; }
// ön ve arka cam: gövde profilinin eğimine oturan koyu paneller
function windscreens(T) {
  const P = [], N = [], B = T.body, yl = T.glass[0][1] + 0.05, yh = T.glass[1][1] - 0.02;
  for (const s of [1, -1]) {
    const at = (y) => { let b = null; for (let i = 0; i < B.length - 1; i++) { const [x0, y0] = B[i], [x1, y1] = B[i + 1]; if (y0 === y1 || (y - y0) * (y - y1) > 0) continue; const x = x0 + (x1 - x0) * (y - y0) / (y1 - y0); if (b === null || x * s > b * s) b = x; } return b; };
    const ys = [yl, ...B.filter((p) => p[0] * s > 0 && p[1] > yl + 0.03 && p[1] < yh - 0.03).map((p) => p[1]).sort((a, b) => a - b), yh];
    for (let i = 0; i < ys.length - 1; i++) {
      const y0 = ys[i], y1 = ys[i + 1], x0 = at(y0), x1 = at(y1), l = Math.hypot(x1 - x0, y1 - y0), ny = -s * (x1 - x0) / l, nz = -s * (y1 - y0) / l, o = 0.068, h0 = T.W * 0.415, h1 = T.W * 0.39;
      const v = (w, x, y) => [w, y + ny * o, -x + nz * o], a = v(-h0, x0, y0), b = v(h0, x0, y0), c = v(h1, x1, y1), d = v(-h1, x1, y1); for (const q of s > 0 ? [b, a, d, b, d, c] : [a, b, c, a, c, d]) { P.push(...q); N.push(0, ny, nz); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); return g;
}
// motosiklet: boyalı depo/çamurluk/kuyruk, koyu şasi, motor, çatal, gidon, egzoz
function motoParts() {
  const B = (w, h, l, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, l).rotateX(rx).translate(x, y, z), C = (r, l, x, y, z, rx = 0, rz = 0, r2 = r) => new THREE.CylinderGeometry(r, r2, l, 10).rotateX(rx).rotateZ(rz).translate(x, y, z), E = (rx, ry, rz, x, y, z, a = 0) => new THREE.SphereGeometry(1, 14, 10).scale(rx, ry, rz).rotateX(a).translate(x, y, z);
  const g = mergeGeos([E(0.15, 0.13, 0.29, 0, 0.86, -0.17, 0.12), E(0.12, 0.08, 0.25, 0, 0.82, 0.6, -0.2), B(0.13, 0.035, 0.34, 0, 0.665, -0.76, -0.12), E(0.13, 0.14, 0.12, 0, 0.97, -0.56), B(0.26, 0.14, 0.2, 0, 0.64, 0.24)]), glass = mergeGeos([B(0.25, 0.2, 0.012, 0, 1.13, -0.58, 0.5)]);
  const trim = mergeGeos([B(0.3, 0.3, 0.38, 0, 0.46, -0.03), B(0.24, 0.15, 0.2, 0, 0.66, -0.06), B(0.24, 0.075, 0.6, 0, 0.8, 0.32, -0.03), B(0.07, 0.07, 0.62, 0.0, 0.7, -0.22, 0.45), ...[-1, 1].flatMap((q) => [C(0.026, 0.78, q * 0.085, 0.66, -0.6, 0.29), B(0.035, 0.06, 0.6, q * 0.1, 0.34, 0.42), C(0.022, 0.17, q * 0.29, 1.04, -0.42, 0, Math.PI / 2), C(0.035, 0.1, q * 0.17, 0.33, 0.1, 0, Math.PI / 2), B(0.12, 0.075, 0.02, q * 0.34, 1.2, -0.47)]), C(0.018, 0.5, 0, 1.03, -0.44, 0, Math.PI / 2), C(0.05, 0.62, 0.19, 0.4, 0.5, Math.PI / 2 - 0.12, 0, 0.038)]);
  return { g, glass, trim, head: mergeGeos([E(0.09, 0.075, 0.04, 0, 0.97, -0.67)]), tail: mergeGeos([B(0.15, 0.05, 0.05, 0, 0.83, 0.84)]), plate: mergeGeos([new THREE.PlaneGeometry(0.24, 0.13).rotateX(-0.25).translate(0, 0.66, 0.86)]) };
}
function bodyParts(type) {
  if (geoCache.has(type)) return geoCache.get(type); if (type === 'moto') { const m = motoParts(); geoCache.set(type, m); return m; }
  const T = TYPES[type], W = T.W;
  // gövde profiline tekerlek kemerleri
  const pts = [];
  const ax = wheelArch(T.L, T.wb, T.wr);
  const body = T.body;
  pts.push(body[0]);
  for (let i = 1; i < body.length; i++) pts.push(body[i]);
  // alt kenar: sağdan sola tekerlek kemerleriyle (ön +x)
  const bottomY = body[0][1], arcR = T.wr + 0.08;
  const bottom = [];
  for (const cxw of [ax[1], ax[0]]) {
    bottom.push([cxw + arcR, bottomY]);
    for (let k = 1; k < 8; k++) { const a = k / 8 * Math.PI; bottom.push([cxw + Math.cos(a) * arcR, T.wr + Math.sin(a) * arcR * 0.95]); }
    bottom.push([cxw - arcR, bottomY]);
  }
  const full = pts.concat(bottom);
  const g = profileGeo(full, W, 0.07);
  const glass = mergeGeos([profileGeo(T.glass.map(([x, y], i) => [x + (i === 0 ? -0.03 : i === 3 ? 0.03 : 0), y + (i === 1 || i === 2 ? 0 : 0.01)]), W + 0.02, 0.05), windscreens(T)]);
  // kapı/direk detayları (trim)
  const trim = [];
  const add = (gg) => trim.push(gg);
  const bump = (x, w) => { const b = new THREE.BoxGeometry(W + 0.04, 0.22, w); b.translate(0, bottomY + 0.12, -x); add(b); };
  bump(T.L / 2 - 0.08, 0.2); bump(-T.L / 2 + 0.08, 0.2);
  // B direği
  const pil = new THREE.BoxGeometry(W + 0.05, (T.glass[1][1] - T.glass[0][1]) * 0.95, 0.12); pil.translate(0, (T.glass[0][1] + T.glass[1][1]) / 2, -((T.glass[0][0] + T.glass[3][0]) / 2)); add(pil);
  const vanlike = type === 'van' || type === 'ambulans'; if (type === 'bus' || vanlike) for (let k = 1; k < (type === 'bus' ? 7 : 3); k++) { const x = lerp(T.glass[0][0], T.glass[3][0], k / (type === 'bus' ? 7 : 3)); const p2 = new THREE.BoxGeometry(W + 0.05, T.glass[1][1] - T.glass[0][1], 0.1); p2.translate(0, (T.glass[0][1] + T.glass[1][1]) / 2, -x); add(p2); }
  // ızgara
  const grille = new THREE.BoxGeometry(W * 0.55, 0.22, 0.05); grille.translate(0, body[body.length - 2][1] - 0.05, -(T.L / 2 + 0.01)); add(grille);
  // aynalar
  for (const s of [-1, 1]) { const m = new THREE.BoxGeometry(0.18, 0.12, 0.08); m.translate(s * (W / 2 + 0.08), T.glass[0][1] + 0.06, -T.glass[3][0] + 0.1); add(m); }
  const trimG = mergeGeos(trim);
  // farlar
  const hy = (body[body.length - 2][1] + body[body.length - 3][1]) / 2;
  const heads = [], tails = [];
  for (const s of [-1, 1]) {
    const h = new THREE.BoxGeometry(type === 'bus' ? 0.35 : 0.38, 0.12, 0.06); h.translate(s * W * 0.33, type === 'bus' ? 0.9 : hy, -T.L / 2 - 0.0); heads.push(h);
    const t = new THREE.BoxGeometry(type === 'bus' ? 0.3 : 0.34, 0.12, 0.06); t.translate(s * W * 0.36, type === 'bus' ? 1.0 : (body[1][1] + body[2][1]) / 2, T.L / 2 + 0.0); tails.push(t);
  }
  const plate = new THREE.PlaneGeometry(0.52, 0.12); plate.rotateY(Math.PI); plate.translate(0, bottomY + 0.3, T.L / 2 + 0.06);
  const plateF = new THREE.PlaneGeometry(0.52, 0.12); plateF.translate(0, bottomY + 0.3, -T.L / 2 - 0.06);
  const out = { g, glass, trim: trimG, head: mergeGeos(heads), tail: mergeGeos(tails), plate: mergeGeos([plate, plateF]) };
  // taksi tepe lambası
  if (type === 'taxi') {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const gg = c.getContext('2d');
    gg.fillStyle = '#111'; gg.fillRect(0, 0, 256, 64); gg.fillStyle = '#ffd21f'; gg.font = 'bold 44px system-ui'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText('TAKSİ', 128, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    out.taxiMat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', emissiveIntensity: 0.4 });
    out.taxi = new THREE.BoxGeometry(0.75, 0.22, 0.3); out.taxi.translate(0, T.body[4][1] + 0.12, -(T.body[4][0] + T.body[5][0]) / 2 * -1 * -1);
  }
  if (type === 'police') {
    const side = [], y = 0.66, h = 0.42, w = 1.62; for (const s of [1, -1]) { const p = new THREE.PlaneGeometry(w, h); p.rotateY(s * Math.PI / 2); p.translate(s * (W / 2 + 0.012), y, 0); side.push(p); }
    const hood = new THREE.PlaneGeometry(1.0, 0.25); hood.rotateX(-Math.PI / 2); hood.rotateY(Math.PI); hood.rotateX(-0.126); hood.translate(0, 0.985, -1.62); side.push(hood); out.livery = mergeGeos(side);
    const ry = T.body[4][1] + 0.1; out.bar = mergeGeos([new THREE.BoxGeometry(1.16, 0.05, 0.26).translate(0, ry, 0.25), new THREE.BoxGeometry(0.16, 0.12, 0.24).translate(0, ry + 0.07, 0.25)]);
    out.lamps = [-1, 1].map((s) => new THREE.BoxGeometry(0.46, 0.12, 0.24).translate(s * 0.33, ry + 0.07, 0.25)); out.lampY = ry + 0.1;
  }
  if (type === 'ambulans') {
    const side = []; for (const q of [1, -1]) { const p = new THREE.PlaneGeometry(3.4, 0.5); p.rotateY(q * Math.PI / 2); p.translate(q * (W / 2 + 0.012), 1.08, 0.3); side.push(p); } out.livery = mergeGeos(side); out.livMat = ambMat;
    const ry = 2.46; out.bar = new THREE.BoxGeometry(1.5, 0.05, 0.3).translate(0, ry, -1.2); out.lamps = [-1, 1].map((q) => new THREE.BoxGeometry(0.5, 0.14, 0.26).translate(q * 0.42, ry + 0.09, -1.2)); out.lampY = ry + 0.12; out.lampZ = -1.2;
  }
  geoCache.set(type, out); return out;
}
function mergeGeos(list) {
  const pos = [], nor = [], uv = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); if (g.attributes.uv) uv.push(...g.attributes.uv.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv.length === pos.length / 3 * 2) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
const wheelGeos = new Map();
function wheelGeo(r) {
  const k = r.toFixed(2); if (wheelGeos.has(k)) return wheelGeos.get(k);
  const tire = new THREE.CylinderGeometry(r, r, 0.24, 20).rotateZ(Math.PI / 2).toNonIndexed();
  const rim = new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.25, 10).rotateZ(Math.PI / 2).toNonIndexed();
  const pos = [], nor = [], col = [];
  for (const [g, c] of [[tire, TIRE_C], [rim, RIM_C]]) {
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const w = new THREE.BufferGeometry();
  w.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); w.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); w.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  w.computeBoundingSphere(); wheelGeos.set(k, w); return w;
}

export const CAR_COLORS = ['#f2f2f2', '#f2f2f2', '#e9e9e9', '#141518', '#1d1e22', '#7d8187', '#a9adb2', '#c3c6c9', '#6b1218', '#1c3a6e', '#2f4a3c', '#b9a27a', '#4a2a3a', '#2a5d7a', '#8a8f6a', '#b5341f'];

const SPORT_COLORS = ['#d3121c', '#f2b705', '#1450d2', '#0e0f12', '#f4f4f4', '#0b8f4d', '#ff5a00'];
let _bs = null; const blobSq = () => (_bs ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

export class Vehicle {
  constructor(sys, type, color, x, z, heading) {
    this.sys = sys; this.type = type; const T = TYPES[type]; this.T = T;
    const parts = bodyParts(type);
    const grp = new THREE.Group();
    const body = new THREE.Mesh(parts.g, paint(color)); body.castShadow = true; body.receiveShadow = true;
    const glass = new THREE.Mesh(parts.glass, glassMat);
    const trim = new THREE.Mesh(parts.trim, trimMat); trim.castShadow = true;
    const head = new THREE.Mesh(parts.head, headMat);
    this.tailMat = tailBase.clone();
    const tail = new THREE.Mesh(parts.tail, this.tailMat);
    const plate = new THREE.Mesh(parts.plate, plateMat);
    grp.add(body, glass, trim, head, tail, plate);
    if (parts.taxi) grp.add(new THREE.Mesh(parts.taxi, parts.taxiMat));
    if (parts.livery) { this.lamps = parts.lamps.map((g, i) => new THREE.Mesh(g, lampOff[i])); this.glow = glowMat.map((m, i) => { const s = new THREE.Sprite(m); s.position.set(i ? 0.33 : -0.33, parts.lampY, parts.lampZ ?? 0.25); s.scale.setScalar(2.6); s.visible = false; return s; }); grp.add(new THREE.Mesh(parts.livery, parts.livMat || copMat), new THREE.Mesh(parts.bar, trimMat), ...this.lamps, ...this.glow); }
    this.siren = false; this.flat = 0; this.pull = 0; this.out = null;
    this.wheels = [];
    this.parts = { body, glass, trim, head, tail, plate }; this.wheelMeshes = []; this._lod = -1;
    const wg = wheelGeo(T.wr), wgrp = new THREE.Group();
    for (const [sx, sz] of T.two ? [[0, -1], [0, 1]] : [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const piv = new THREE.Group(); piv.position.set(sx * (T.W / 2 - 0.12), T.wr, sz * T.wb / 2); if (T.two) piv.scale.x = 0.55;
      const spin = new THREE.Group(); const wm = new THREE.Mesh(wg, wheelMat); wm.castShadow = true; this.wheelMeshes.push(wm);
      spin.add(wm); piv.add(spin); wgrp.add(piv); this.wheels.push({ piv, spin, front: sz < 0 });
    }
    grp.add(wgrp); this.wheelGroup = wgrp;
    if (!sys.Q.shadows) { const b = new THREE.Mesh(blobSq(), blobMat()); b.scale.set(T.W * 1.5, 1, T.L * 1.22); b.position.y = 0.05; b.renderOrder = 1; grp.add(b); }
    this.mesh = grp; sys.scene.add(grp);
    this.x = x; this.z = z; this.heading = heading; this.y = sys.w.ground(x, z); this.vy = 0;
    this.vx = 0; this.vz = 0; this.speed = 0; this.steer = 0; this.spinA = 0;
    this.pitch = 0; this.roll = 0; this.bodyPitch = 0; this.bodyRoll = 0;
    this.R = Math.max(T.W, T.L) * 0.5; this.ai = null; this.player = false; this.crashT = 0; this.brake = false; this.damage = 0;
    this.color = color; this.hp = 100;
  }
  setSiren(on) { if (this.siren === on || !this.lamps) return; this.siren = on; this.lamps.forEach((m, i) => { m.material = (on ? lampOn : lampOff)[i]; }); this.glow.forEach((s) => { s.visible = on; }); }
  setColor(c) { this.color = c; if (this.parts?.body && !this.wreck) this.parts.body.material = paint(c); }
  fwd() { return [-Math.sin(this.heading), -Math.cos(this.heading)]; }
  // mesafeye göre ayrıntı: uzak araçta küçük parçalar ve gölge kapanır
  lod(d, night) {
    const L = d < 45 ? 0 : d < 110 ? 1 : d < 220 ? 2 : 3, n = night > 0.3 ? 1 : 0, key = L * 2 + n;
    if (key === this._lod) return; this._lod = key;
    const p = this.parts;
    p.body.castShadow = L <= 1; p.trim.castShadow = L === 0;
    p.trim.visible = L <= 1; p.plate.visible = L === 0;
    p.head.visible = p.tail.visible = L <= 1 || n === 1;
    this.wheelGroup.visible = L <= 1;
    for (const w of this.wheelMeshes) w.castShadow = L === 0;
  }
  place(dt, accel = 0, lat = 0) {
    const w = this.sys.w, T = this.T, [fx, fz] = this.fwd(), rx = -fz, rz = fx, hl = T.wb / 2, hw = T.W / 2 - 0.1;
    const yRef = this.y + 1;
    const hf = w.ground(this.x + fx * hl, this.z + fz * hl, yRef), hb = w.ground(this.x - fx * hl, this.z - fz * hl, yRef);
    const hr = w.ground(this.x + rx * hw, this.z + rz * hw, yRef), hL = w.ground(this.x - rx * hw, this.z - rz * hw, yRef);
    const ground = (hf + hb + hr + hL) / 4;
    if (this.y > ground + 0.08) { this.vy -= 9.81 * dt; this.y += this.vy * dt; if (this.y <= ground) { if (this.vy < -6 && this.player) this.sys.onLand?.(-this.vy); this.y = ground; this.vy = 0; } }
    else { const prev = this.y; this.y = ground; this.vy = this.player && dt > 0 ? Math.max(0, (ground - prev) / dt) * 0.9 : 0; if (!this.player) this.vy = 0; }
    const tp = Math.atan2(hf - hb, hl * 2), tr = Math.atan2(hr - hL, hw * 2);
    const k = Math.min(1, dt * 12); this.pitch += (tp - this.pitch) * k; this.roll += (tr - this.roll) * k;
    // gövde yalpası (süspansiyon)
    this.bodyPitch += ((-accel * 0.006) - this.bodyPitch) * Math.min(1, dt * 6);
    // motosiklet virajın içine yatar, araba dışına
    if (T.two) { this.yr = (this.yr || 0) + ((dt > 0 ? angDiff(this.h0 ?? this.heading, this.heading) / dt : 0) - (this.yr || 0)) * Math.min(1, dt * 8); this.h0 = this.heading; this.bodyRoll += (clamp(Math.atan(this.speed * this.yr / 9.81), -0.72, 0.72) + (this.stand ? 0.16 : 0) - this.bodyRoll) * Math.min(1, dt * 6); }
    else this.bodyRoll += ((lat * 0.012) - this.bodyRoll) * Math.min(1, dt * 6);
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.set(this.pitch + this.bodyPitch, this.heading, this.roll + this.bodyRoll, 'YXZ');
    // tekerlekler
    this.spinA -= this.speed * dt / this.T.wr;
    for (const wh of this.wheels) { wh.spin.rotation.x = this.spinA; if (wh.front) wh.piv.rotation.y = -this.steer * 0.9; }
    this.tailMat.emissiveIntensity = (this.brake ? 3 : 0.15) + this.sys.night * 1.2;
  }
  remove() { this.gone = true; this.sys.scene.remove(this.mesh); this.tailMat.dispose(); const a = this.sys.list; a.splice(a.indexOf(this), 1); for (const k in this.parts) if (this.parts[k].own) this.parts[k].geometry.dispose(); }
}

export class Traffic {
  constructor(world, scene, Q) {
    this.w = world; this.scene = scene; this.Q = Q; this.list = []; this.night = 0;
    this.parkSlots = new Set(); this.sirens = []; this.glassMat = glassMat;
  }
  add(type, color, x, z, h) { const v = new Vehicle(this, type, color, x, z, h); this.list.push(v); return v; }
  randomType() { const r = Math.random(); return r > 0.975 ? 'police' : r > 0.968 ? 'ambulans' : r > 0.945 ? 'sport' : r > 0.9 ? 'pickup' : r > 0.8 ? 'moto' : r < 0.16 ? 'taxi' : r < 0.22 ? 'van' : r < 0.25 ? 'bus' : r < 0.48 ? 'hatch' : r < 0.62 ? 'suv' : 'sedan'; }
  colorFor(type) { return type === 'police' ? '#f4f6f8' : type === 'taxi' ? '#f3c316' : type === 'bus' ? '#2d5fa8' : type === 'ambulans' ? '#f6f7f8' : type === 'sport' ? SPORT_COLORS[Math.floor(Math.random() * SPORT_COLORS.length)] : type === 'van' ? (Math.random() < 0.6 ? '#f2f2f2' : '#f3c316') : CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]; }

  spawnMoving(px, pz, camDir) {
    const nodes = this.w.nodesNear(px, pz, 420);
    for (let tries = 0; tries < 25; tries++) {
      const n = nodes[Math.floor(Math.random() * nodes.length)]; if (!n) return;
      const d = Math.hypot(n.x - px, n.z - pz); if (d < 110 || d > 420) continue;
      const e = n.e[Math.floor(Math.random() * n.e.length)];
      if (e.road.t === 'service' && Math.random() < 0.8) continue;
      let type = this.randomType(); if (type === 'bus' && e.road.w < 9) type = 'sedan';
      const v = this.add(type, this.colorFor(type), n.x, n.z, 0);
      v.ai = { from: n, to: e.to, road: e.road, t: 0, cruise: 0 };
      this.aiSetCruise(v); this.aiOrient(v, true); v.speed = v.ai.cruise * 0.8; v.place(0);
      return v;
    }
  }
  spawnParked(px, pz) {
    const roads = new Set();
    for (const n of this.w.nodesNear(px, pz, 180)) for (const e of n.e) if ((e.road.t === 'residential' || e.road.t === 'tertiary' || e.road.t === 'unclassified') && !e.road.br) roads.add(e.road);
    const arr = [...roads];
    for (let tries = 0; tries < 12; tries++) {
      const r = arr[Math.floor(Math.random() * arr.length)]; if (!r) return;
      const i = Math.floor(Math.random() * (r.p.length / 2 - 1)) * 2, t = Math.random();
      const key = r.id[0] + ':' + i + ':' + Math.round(t * 6);
      if (this.parkSlots.has(key)) continue;
      const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], L = Math.hypot(bx - ax, bz - az); if (L < 14) continue;
      const x0 = ax + (bx - ax) * t, z0 = az + (bz - az) * t, ux = (bx - ax) / L, uz = (bz - az) / L, sd = Math.random() < 0.5 ? 1 : -1;
      const off = r.w / 2 - 1.05, x = x0 - uz * off * sd, z = z0 + ux * off * sd;
      const d = Math.hypot(x - px, z - pz); if (d < 50 || d > 180) continue;
      if (Math.min(t * L, (1 - t) * L) < 6) continue;
      if (this.w.insideBuilding(x, z) || this.list.some((v) => Math.hypot(v.x - x, v.z - z) < 6)) continue;
      const type = Math.random() < 0.38 ? 'hatch' : Math.random() < 0.52 ? 'sedan' : Math.random() < 0.5 ? 'suv' : Math.random() < 0.42 ? 'van' : Math.random() < 0.5 ? 'moto' : Math.random() < 0.7 ? 'pickup' : 'sport';
      const v = this.add(type, this.colorFor(type), x, z, Math.atan2(-ux * sd, -uz * sd));
      v.parked = key; if (v.T.two) v.stand = true; this.parkSlots.add(key); v.place(0);
      return v;
    }
  }
  aiSetCruise(v) {
    const r = v.ai.road; v.ai.cruise = r.t === 'motorway' || r.t === 'trunk' ? 22 : r.w >= 12 ? 16 : r.w >= 9 ? 13 : r.t === 'service' ? 5 : 9.5;
    if (v.type === 'bus') v.ai.cruise *= 0.75;
    v.ai.cruise *= 0.85 + hash(v.mesh.id) * 0.3;
  }
  laneOff(v) { const r = v.ai.road; if (r.o) return r.w >= 9 ? r.w / 4 : 0; return Math.max(1.5, r.w / 4); }
  aiOrient(v, snap) {
    const a = v.ai, dx = a.to.x - a.from.x, dz = a.to.z - a.from.z, len = Math.hypot(dx, dz) || 1;
    const lo = this.laneOff(v) + v.pull, rx = -dz / len, rz = dx / len;
    // sağdan gidiş (+z güney, +x doğu): yön (dx,dz) için sağ = (-dz, dx)
    v.x = a.from.x + dx * a.t + rx * lo; v.z = a.from.z + dz * a.t + rz * lo;
    const h = Math.atan2(-dx, -dz);
    v.heading = snap ? h : v.heading + angDiff(v.heading, h) * 0.25;
    a.len = len;
  }
  updateAI(v, dt, player) {
    const a = v.ai;
    // sürücü kavga için inmiş: araba yolda bekler
    if (v.out) { if (v.out.gone || v.out.home !== v) v.out = null; else { v.speed = 0; v.brake = true; v.place(dt); return; } }
    if (v.crashT > 0) { v.crashT -= dt; v.speed *= 0.9; v.brake = true; v.place(dt); return; }
    let target = a.cruise;
    // virajda yavaşla
    const remain = (1 - a.t) * a.len;
    if (remain < 18 && a.to.e.length) {
      const nx = a.next || (a.next = this.pickNext(a));
      if (nx) {
        const h1 = Math.atan2(a.to.x - a.from.x, a.to.z - a.from.z), h2 = Math.atan2(nx.to.x - a.to.x, nx.to.z - a.to.z);
        const turn = Math.abs(angDiff(h1, h2));
        if (turn > 0.5) target = Math.min(target, lerp(target, 5, clamp((turn - 0.5) / 1.2, 0, 1)));
        if (a.to.deg >= 3 && turn > 0.3) target = Math.min(target, 7);
      }
    }
    // siren duyunca sağa yanaş, yol ver
    let pull = 0; for (const s of this.sirens) if (s !== v && Math.hypot(s.x - v.x, s.z - v.z) < 34) { pull = 1; target = Math.min(target, 2.5); break; }
    v.pull += (pull * 1.3 - v.pull) * Math.min(1, dt * 1.6);
    const [fx, fz] = v.fwd();
    const obst = (ox, oz, len, wid) => { const dx = ox - v.x, dz = oz - v.z, ah = dx * fx + dz * fz, sd = Math.abs(dx * -fz + dz * fx); return ah > 0 && ah < len && sd < wid ? ah : -1; };
    for (const o of this.list) {
      if (o === v || Math.abs(o.y - v.y) > 4) continue;
      const ah = obst(o.x, o.z, 22, 2.3);
      if (ah > 0) target = Math.min(target, Math.max(0, (ah - v.T.L / 2 - o.T.L / 2 - 2.5) * 0.9));
    }
    if (!player.vehicle && Math.abs(player.y - v.y) < 4) { const ah = obst(player.x, player.z, 14, 2); if (ah > 0) target = Math.min(target, Math.max(0, ah - 5)); }
    for (const pd of this.peds || []) { if (pd.knock > 0 || pd.ride) continue; const ah = obst(pd.x, pd.z, 10, 1.7); if (ah > 0) target = Math.min(target, Math.max(0, ah - 4)); }
    const acc = clamp(target - v.speed, -9 * dt, 2.6 * dt);
    v.brake = acc < -2 * dt || target < 0.5;
    v.speed = Math.max(0, v.speed + acc);
    a.t += (v.speed * dt) / a.len;
    let guard = 0;
    while (a.t >= 1 && guard++ < 5) {
      a.t -= 1;
      const nx = a.next || this.pickNext(a);
      if (!nx) { v.dead = true; return; }
      a.from = a.to; a.to = nx.to; a.road = nx.road; a.next = null;
      this.aiSetCruise(v);
      a.len = Math.hypot(a.to.x - a.from.x, a.to.z - a.from.z) || 1;
      a.t = Math.min(a.t * (a.len > 0 ? 1 : 0), 0.99);
    }
    this.aiOrient(v, false);
    v.steer = clamp(angDiff(v.heading, Math.atan2(-(a.to.x - a.from.x), -(a.to.z - a.from.z))) * 2, -0.5, 0.5);
    v.place(dt, acc / dt, 0);
  }
  pickNext(a) {
    let opts = a.to.e.filter((e) => e.to !== a.from && !(e.road.t === 'service' && Math.random() < 0.7));
    if (!opts.length) opts = a.to.e.filter((e) => e.to !== a.from);
    if (!opts.length) opts = a.to.e;
    if (!opts.length) return null;
    // ana yolu tercih et
    const w = opts.map((e) => (e.road === a.road ? 3 : 1) * (e.road.w >= 8 ? 1.5 : 1));
    let s = w.reduce((p, c) => p + c, 0) * Math.random();
    for (let i = 0; i < opts.length; i++) { s -= w[i]; if (s <= 0) return opts[i]; }
    return opts[0];
  }

  // oyuncu sürüşü (kaymalı arcade fizik)
  drive(v, dt, inp, collide) {
    const T = v.T, w = this.w, [fx, fz] = v.fwd(), rx = -fz, rz = fx;
    let fwdV = v.vx * fx + v.vz * fz, latV = v.vx * rx + v.vz * rz;
    const onGround = v.y <= w.ground(v.x, v.z, v.y + 1) + 0.12;
    let accel = 0;
    if (onGround) {
      const top = T.top * (v.flat ? 0.3 : 1) * (1 + (v.tune || 0) * 0.1), power = T.power * (1 + (v.tune || 0) * 0.16) * (v.hp < 30 ? 0.65 : 1);
      if (v.flat && Math.abs(fwdV) > top) fwdV -= Math.sign(fwdV) * 7 * dt; // patlak lastik
      if (inp.f > 0) accel = fwdV < -0.5 ? 16 : power * inp.f * (1 - clamp(fwdV / top, 0, 1) ** 2);
      else if (inp.f < 0) accel = fwdV > 0.5 ? -16 * -inp.f : -5 * -inp.f * (fwdV > -10 ? 1 : 0);
      else accel = -Math.sign(fwdV) * Math.min(Math.abs(fwdV) / dt, 1.4 + Math.abs(fwdV) * 0.02);
      if (inp.hand) accel -= Math.sign(fwdV) * Math.min(Math.abs(fwdV) / dt, 10);
      accel -= 9.81 * Math.sin(v.pitch) * 0.9; // yokuş
      fwdV += accel * dt;
      fwdV -= fwdV * Math.abs(fwdV) * 0.0009 * dt * 10; // hava direnci
      // yanal tutuş
      const grip = inp.hand ? (T.two ? 3.2 : 1.6) : (9 - clamp(Math.abs(fwdV) / 10, 0, 3)) * (this.grip ?? 1) * (v.flat ? 0.55 : 1);
      latV *= Math.exp(-grip * dt);
      const maxSteer = 0.62 / (1 + Math.abs(fwdV) * 0.05);
      v.steer += (inp.s * maxSteer - v.steer) * Math.min(1, dt * (inp.s ? 5 : 8));
      const yaw = fwdV * Math.tan(v.steer) / T.wb;
      v.heading -= yaw * dt * (inp.hand ? 1.35 : 1);
      v.slip = Math.abs(latV);
    }
    const [nfx, nfz] = v.fwd(), nrx = -nfz, nrz = nfx;
    v.vx = nfx * fwdV + nrx * latV; v.vz = nfz * fwdV + nrz * latV;
    v.x += v.vx * dt; v.z += v.vz * dt;
    v.speed = fwdV; v.brake = (inp.f < 0 && fwdV > 0.5) || inp.hand;
    const hit = collide(v);
    if (hit) {
      const vn = v.vx * hit.nx + v.vz * hit.nz;
      if (vn < 0) { v.vx -= vn * hit.nx * 1.3; v.vz -= vn * hit.nz * 1.3; v.vx *= 0.8; v.vz *= 0.8; }
      v.lastHit = -vn; v.hitN = hit;
    } else v.lastHit = 0;
    v.place(dt, accel, -latV + fwdV * v.steer * 0.3);
  }
}
