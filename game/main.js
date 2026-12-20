// GEÇİÖREN — gerçek Keçiören haritasında özgün bir açık dünya oyunu
// Harita: © OpenStreetMap katkıcıları (ODbL) · Yükseklik: SRTM (AWS Terrain Tiles)
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const LOW = IS_TOUCH;

// ---------------------------------------------------------------- yardımcılar
function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }
let seed = 12345;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

function pip(x, z, p) { // nokta poligon içinde mi (düz dizi)
  let ins = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}
function closestOnSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = clamp(t, 0, 1);
  return [ax + dx * t, az + dz * t, t];
}

// ---------------------------------------------------------------- yükleme
const loadbar = $('loadbar'), loadtxt = $('loadtxt');
function progress(p, t) { loadbar.style.width = (p * 100).toFixed(0) + '%'; if (t) loadtxt.textContent = t; }
const tick = () => new Promise((r) => setTimeout(r, 0));

const res = await fetch('data.json');
const D = await res.json();
progress(0.15, 'Arazi oluşturuluyor…'); await tick();

// ---------------------------------------------------------------- yükseklik
const HM = D.hm, G = HM.n;
const hraw = Uint8Array.from(atob(HM.d), (c) => c.charCodeAt(0));
const hgrid = new Float32Array(G * G);
{ const dv = new DataView(hraw.buffer); for (let i = 0; i < G * G; i++) hgrid[i] = dv.getUint16(i * 2, true) / 10; }
const X0 = HM.x0, Z0 = HM.z0, X1 = HM.x1, Z1 = HM.z1, WX = X1 - X0, WZ = Z1 - Z0;
function H(x, z) {
  const fi = clamp((x - X0) / WX * (G - 1), 0, G - 1.001), fj = clamp((z - Z0) / WZ * (G - 1), 0, G - 1.001);
  const i = fi | 0, j = fj | 0, fx = fi - i, fy = fj - j, k = j * G + i;
  // plane geometry üçgenlemesiyle aynı (a-b-d / b-c-d)
  const a = hgrid[k], b = hgrid[k + 1], c = hgrid[k + G], d = hgrid[k + G + 1];
  if (fx + fy <= 1) return a + (b - a) * fx + (c - a) * fy;
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fy);
}
const inWorld = (x, z) => x > X0 + 5 && x < X1 - 5 && z > Z0 + 5 && z < Z1 - 5;

// ---------------------------------------------------------------- sahne
const renderer = new THREE.WebGLRenderer({ antialias: !LOW, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1.25 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !LOW;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const SKY = new THREE.Color('#9cc7ea');
scene.background = SKY;
scene.fog = new THREE.Fog('#c9d9e6', 250, LOW ? 900 : 1500);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 4000);

const hemi = new THREE.HemisphereLight('#e4f0ff', '#9a8a6a', 2.6); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff1d6', 3.4);
sun.castShadow = !LOW;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 10, far: 600 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);
const SUN_DIR = new THREE.Vector3(-0.55, 0.75, 0.38).normalize();

// gökyüzü kubbesi
{
  const g = new THREE.SphereGeometry(3000, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#4f8fd6') }, bot: { value: new THREE.Color('#e9eef0') } },
    vertexShader: 'varying vec3 vp; void main(){ vp = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vp; void main(){ float h = clamp(normalize(vp).y*2.2,0.,1.); gl_FragColor = vec4(mix(bot,top,pow(h,.7)),1.); }',
  });
  const sky = new THREE.Mesh(g, m); sky.renderOrder = -1; scene.add(sky);
  scene.userData.sky = sky;
}

// ---------------------------------------------------------------- zemin dokusu (alanlar + yollar)
const AREA_COL = { park: '#7fa35a', play: '#9bb86a', pitch: '#5f9a4e', grass: '#94a964', cem: '#7d9460', wood: '#5d7f45',
  water: '#5c8fb3', parking: '#8d8b86', school: '#c9b48e', hosp: '#d4c2b0', com: '#b5aca0', cons: '#b49a74', mil: '#8f9a76' };
const ROAD_COL = { motorway: '#3d3d40', trunk: '#3d3d40', primary: '#404043', secondary: '#454548', tertiary: '#4a4a4d', unclassified: '#525254',
  residential: '#535356', living_street: '#6a6866', service: '#5d5c5b', pedestrian: '#b7a990', footway: '#c4b395', path: '#b8a27e',
  steps: '#a99c8a', cycleway: '#a86e5e', track: '#9d8461' };
const DRIVE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);
const TEX = LOW ? 4096 : 8192;
const groundCanvas = document.createElement('canvas');
groundCanvas.width = TEX; groundCanvas.height = Math.round(TEX * WZ / WX);
function drawGround(ctx, W, Hh, detail) {
  const s = W / WX;
  const tx = (x) => (x - X0) * s, tz = (z) => (z - Z0) * s;
  ctx.fillStyle = '#b3a57f'; ctx.fillRect(0, 0, W, Hh);
  if (detail) { // kuru Ankara toprağı / ot dokusu
    for (let i = 0; i < W * Hh / 60; i++) {
      const v = Math.random(); ctx.fillStyle = v < .5 ? 'rgba(120,130,70,.18)' : v < .8 ? 'rgba(90,75,50,.14)' : 'rgba(230,220,190,.18)';
      const r = 1 + Math.random() * 3 * s; ctx.fillRect(Math.random() * W, Math.random() * Hh, r, r);
    }
    // şehir dokusu: bina çevreleri beton/kaldırım
    ctx.fillStyle = 'rgba(160,155,145,.55)';
    for (const b of D.buildings) {
      const p = b.p; ctx.beginPath(); ctx.moveTo(tx(p[0]), tz(p[1]));
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(tx(p[i]), tz(p[i + 1]));
      ctx.closePath(); ctx.lineWidth = 9 * s; ctx.strokeStyle = 'rgba(165,160,150,.6)'; ctx.stroke(); ctx.fill();
    }
  }
  const order = ['com', 'school', 'hosp', 'mil', 'cons', 'grass', 'cem', 'wood', 'park', 'play', 'pitch', 'parking', 'water'];
  const areas = [...D.areas].sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k));
  for (const a of areas) {
    const p = a.p; ctx.beginPath(); ctx.moveTo(tx(p[0]), tz(p[1]));
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(tx(p[i]), tz(p[i + 1]));
    ctx.closePath(); ctx.fillStyle = AREA_COL[a.k] || '#999'; ctx.fill();
    if (a.k === 'pitch' && detail) { ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 0.3 * s; ctx.stroke(); }
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const path = (r) => { const p = r.p; ctx.beginPath(); ctx.moveTo(tx(p[0]), tz(p[1])); for (let i = 2; i < p.length; i += 2) ctx.lineTo(tx(p[i]), tz(p[i + 1])); };
  const roads = [...D.roads].sort((a, b) => a.w - b.w);
  // kaldırımlar
  for (const r of roads) if (DRIVE.has(r.t) && r.t !== 'service') { path(r); ctx.strokeStyle = '#a9a49b'; ctx.lineWidth = (r.w + 4.5) * s; ctx.stroke(); }
  for (const r of roads) if (DRIVE.has(r.t) && r.t !== 'service' && detail) { path(r); ctx.strokeStyle = '#d6d2c8'; ctx.lineWidth = (r.w + 1.0) * s; ctx.stroke(); }
  for (const r of roads) if (!DRIVE.has(r.t)) { path(r); ctx.strokeStyle = ROAD_COL[r.t]; ctx.lineWidth = r.w * s; ctx.stroke(); }
  for (const r of roads) if (DRIVE.has(r.t)) { path(r); ctx.strokeStyle = ROAD_COL[r.t]; ctx.lineWidth = r.w * s; ctx.stroke(); }
  if (detail) {
    for (const r of roads) {
      if (r.t === 'steps') { path(r); ctx.setLineDash([0.25 * s, 0.3 * s]); ctx.strokeStyle = '#6f675d'; ctx.lineWidth = r.w * s; ctx.stroke(); ctx.setLineDash([]); }
      if (!DRIVE.has(r.t) || r.w < 8) continue;
      path(r);
      if (r.w >= 12 && !r.o) { ctx.setLineDash([]); ctx.strokeStyle = '#e8e2c8'; ctx.lineWidth = 0.35 * s; }
      else { ctx.setLineDash([3 * s, 5 * s]); ctx.strokeStyle = '#eeeeee'; ctx.lineWidth = 0.18 * s; }
      ctx.stroke(); ctx.setLineDash([]);
    }
  }
}
drawGround(groundCanvas.getContext('2d'), groundCanvas.width, groundCanvas.height, true);
const groundTex = new THREE.CanvasTexture(groundCanvas);
groundTex.colorSpace = THREE.SRGBColorSpace;
groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
groundTex.generateMipmaps = true; groundTex.minFilter = THREE.LinearMipmapLinearFilter;

progress(0.3, 'Yokuşlar yerleştiriliyor…'); await tick();
{
  const geo = new THREE.PlaneGeometry(WX, WZ, G - 1, G - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, hgrid[i]);
  geo.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: groundTex }));
  terrain.receiveShadow = true;
  scene.add(terrain);
  // dünyanın dışı: uzak tepeler
  const outer = new THREE.Mesh(new THREE.RingGeometry(Math.max(WX, WZ) * 0.7, 3000, 64, 4), new THREE.MeshLambertMaterial({ color: '#a89a72' }));
  outer.rotateX(-Math.PI / 2); outer.position.set((X0 + X1) / 2, 40, (Z0 + Z1) / 2);
  const op = outer.geometry.attributes.position;
  for (let i = 0; i < op.count; i++) { const r = Math.hypot(op.getX(i), op.getY(i)); op.setZ(i, (r - Math.max(WX, WZ) * 0.7) * 0.06 + Math.sin(Math.atan2(op.getY(i), op.getX(i)) * 7) * 30 * Math.min(1, (r - 2000) / 500 + 1)); }
  outer.geometry.computeVertexNormals();
  scene.add(outer);
}

// ---------------------------------------------------------------- binalar
progress(0.45, 'Apartmanlar dikiliyor…'); await tick();
function windowTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(0, 112, 128, 16); // kat silmesi
  g.fillStyle = '#e9e9e9'; g.fillRect(26, 22, 76, 70);         // pencere çerçevesi
  const gr = g.createLinearGradient(0, 26, 0, 88); gr.addColorStop(0, '#5c6f80'); gr.addColorStop(1, '#2b3540');
  g.fillStyle = gr; g.fillRect(31, 27, 66, 60);
  g.fillStyle = '#e9e9e9'; g.fillRect(62, 27, 4, 60);
  g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(34, 30, 24, 10);
  g.fillStyle = '#d9d4cc'; g.fillRect(22, 92, 84, 6); // denizlik
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; return t;
}
const WALL_COLS = ['#e8dcc4', '#d9c7a7', '#e4cfc0', '#cfc9bd', '#efe6d2', '#d8b8a0', '#c9d0d1', '#e6d3a3', '#bfa58a', '#f0e0d0', '#dcd0e0', '#e0c8b0', '#f2ead8', '#c8b59a'];
const wallMat = new THREE.MeshLambertMaterial({ map: windowTexture(), vertexColors: true });
const roofMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const CH = 500; // chunk boyutu
const chunks = new Map();
function chunk(cx, cz) {
  const k = Math.floor((cx - X0) / CH) + ',' + Math.floor((cz - Z0) / CH);
  if (!chunks.has(k)) chunks.set(k, { wp: [], wn: [], wu: [], wc: [], rp: [], rn: [], rc: [] });
  return chunks.get(k);
}
const BGRID = 25, BGW = Math.ceil(WX / BGRID) + 1, BGH = Math.ceil(WZ / BGRID) + 1;
const bgrid = Array.from({ length: BGW * BGH }, () => []);
const blds = []; // {p:Float32Array, minx..,base,top,cx,cz}
const tmpC = new THREE.Color();
const mosquePts = D.pois.filter((p) => p.k === 'place_of_worship');

for (let bi = 0; bi < D.buildings.length; bi++) {
  const b = D.buildings[bi];
  let p = b.p; const n = p.length / 2;
  // dış normal kontrolü
  let cx = 0, cz = 0, minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]); minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]); }
  cx /= n; cz /= n;
  {
    const dx = p[2] - p[0], dz = p[3] - p[1], l = Math.hypot(dx, dz) || 1;
    const mx = (p[0] + p[2]) / 2 + (-dz / l) * 0.05, mz = (p[1] + p[3]) / 2 + (dx / l) * 0.05;
    if (pip(mx, mz, p)) { const q = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); p = q; }
  }
  const base = b.b, top = b.b + b.h;
  const isMall = /alışveriş|avm/i.test(b.n || '');
  let isMosque = !!b.m || b.t === 'mosque';
  if (!isMosque) for (const m of mosquePts) if (m.x > minx && m.x < maxx && m.z > minz && m.z < maxz && pip(m.x, m.z, p)) { isMosque = true; break; }
  const col = isMall ? '#8fb3c4' : b.c ? '#b9c4c9' : isMosque ? '#efece4' : WALL_COLS[Math.floor(hash(bi * 7 + 3) * WALL_COLS.length)];
  tmpC.set(col).convertSRGBToLinear();
  const C = chunk(cx, cz);
  const winScale = (b.c || isMall) ? 0.0 : 1;
  let u = 0;
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], az = p[i * 2 + 1], bx = p[((i + 1) % n) * 2], bz = p[((i + 1) % n) * 2 + 1];
    const len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue;
    const nx = -(bz - az) / len, nz = (bx - ax) / len;
    const u0 = u / 3.2, u1 = (u + len) / 3.2; u += len;
    const v0 = 0, v1 = winScale ? (top - base - 0.3) / 3.0 : 0.02;
    const quad = [[ax, base, az, u0, v0], [bx, base, bz, u1, v0], [bx, top, bz, u1, v1], [ax, base, az, u0, v0], [bx, top, bz, u1, v1], [ax, top, az, u0, v1]];
    for (const q of quad) { C.wp.push(q[0], q[1], q[2]); C.wn.push(nx, 0, nz); C.wu.push(q[3], q[4]); C.wc.push(tmpC.r, tmpC.g, tmpC.b); }
  }
  // çatı
  const area = (maxx - minx) * (maxz - minz);
  const lv = b.h / 3;
  const pitched = !b.c && !isMall && !isMosque && lv <= 5 && area < 500 && n <= 8 && hash(bi * 13 + 1) < 0.55;
  const rc = new THREE.Color(pitched ? (hash(bi) < 0.7 ? '#a8523a' : '#8a5a48') : (hash(bi * 3) < 0.5 ? '#9b9893' : '#b0aca4')).convertSRGBToLinear();
  if (pitched) {
    const rh = Math.min(3, Math.sqrt(area) * 0.25);
    for (let i = 0; i < n; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[((i + 1) % n) * 2], bz = p[((i + 1) % n) * 2 + 1];
      const v1 = new THREE.Vector3(bx - ax, 0, bz - az), v2 = new THREE.Vector3(cx - ax, rh, cz - az);
      const nn = new THREE.Vector3().crossVectors(v1, v2).normalize(); if (nn.y < 0) nn.negate();
      C.rp.push(ax, top, az, cx, top + rh, cz, bx, top, bz);
      for (let k = 0; k < 3; k++) { C.rn.push(nn.x, nn.y, nn.z); C.rc.push(rc.r, rc.g, rc.b); }
    }
  } else {
    const contour = []; for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const t of tris) {
      const A = contour[t[0]], B = contour[t[1]], Cc = contour[t[2]];
      const cr = (B.x - A.x) * (Cc.y - A.y) - (B.y - A.y) * (Cc.x - A.x);
      const order = cr < 0 ? [A, B, Cc] : [A, Cc, B];
      for (const v of order) { C.rp.push(v.x, top, v.y); C.rn.push(0, 1, 0); C.rc.push(rc.r, rc.g, rc.b); }
    }
  }
  const pf = Float32Array.from(p);
  const bd = { p: pf, minx, maxx, minz, maxz, base, top, cx, cz, n: b.n, mall: isMall, mosque: isMosque, area };
  blds.push(bd);
  const gi0 = Math.floor((minx - X0) / BGRID), gi1 = Math.floor((maxx - X0) / BGRID), gj0 = Math.floor((minz - Z0) / BGRID), gj1 = Math.floor((maxz - Z0) / BGRID);
  for (let gj = gj0; gj <= gj1; gj++) for (let gi = gi0; gi <= gi1; gi++) if (gi >= 0 && gj >= 0 && gi < BGW && gj < BGH) bgrid[gj * BGW + gi].push(bd);
}
for (const C of chunks.values()) {
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(C.wp, 3));
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(C.wn, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(C.wu, 2));
  wg.setAttribute('color', new THREE.Float32BufferAttribute(C.wc, 3));
  const wm = new THREE.Mesh(wg, wallMat); wm.castShadow = true; wm.receiveShadow = true; scene.add(wm);
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(C.rp, 3));
  rg.setAttribute('normal', new THREE.Float32BufferAttribute(C.rn, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(C.rc, 3));
  const rm = new THREE.Mesh(rg, roofMat); rm.castShadow = true; rm.receiveShadow = true; scene.add(rm);
}
function buildingsNear(x, z) { const gi = Math.floor((x - X0) / BGRID), gj = Math.floor((z - Z0) / BGRID); if (gi < 0 || gj < 0 || gi >= BGW || gj >= BGH) return []; return bgrid[gj * BGW + gi]; }
function insideBuilding(x, z) { for (const b of buildingsNear(x, z)) if (x > b.minx && x < b.maxx && z > b.minz && z < b.maxz && pip(x, z, b.p)) return b; return null; }

// ---------------------------------------------------------------- tabelalar, camiler, işaretler
progress(0.6, 'Tabelalar asılıyor…'); await tick();
function textTexture(text, bg, fg, w = 512, h = 128, font = 'bold 76px system-ui, sans-serif', border) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (border) { g.strokeStyle = border; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10); }
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = parseInt(font.match(/(\d+)px/)[1]);
  while (g.measureText(text).width > w * 0.9 && size > 14) { size -= 4; g.font = font.replace(/\d+px/, size + 'px'); }
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// parodi markaların özgün renkleri
const BRAND_STYLE = {
  'BİN': { bg: '#1d8a4e', fg: '#ffffff', border: '#f4d23c', label: 'BİN', sub: 'İNDİRİM MARKETİ' },
  'A102': { bg: '#6b2d91', fg: '#ffe25a', border: '#ffffff', label: 'A102', sub: 'HER GÜN UCUZ' },
  'ŞAK': { bg: '#0f8c96', fg: '#ffffff', border: '#ff7a2f', label: 'ŞAK', sub: 'ŞAŞIRTAN FİYAT' },
  'Migroz': { bg: '#e36b1c', fg: '#fff', label: 'Migroz' },
  'KarfurSA': { bg: '#1b3c8c', fg: '#fff', label: 'KarfurSA' },
};
const signMatCache = new Map();
function signMat(text, kind) {
  const key = text + '|' + kind;
  if (signMatCache.has(key)) return signMatCache.get(key);
  let st = BRAND_STYLE[text];
  if (!st) {
    if (kind === 'pharmacy') st = { bg: '#ffffff', fg: '#d4101e', label: 'E  ' + text.replace(/ Eczanesi$/i, '').toUpperCase() + ' ECZANESİ' };
    else if (kind === 'bakery') st = { bg: '#7a4a22', fg: '#ffe9b0', label: text.toUpperCase() };
    else if (kind === 'restaurant' || kind === 'fast_food' || kind === 'cafe') st = { bg: '#9b1c1c', fg: '#fff4d6', label: text };
    else if (kind === 'bank' || kind === 'atm') st = { bg: '#0d3b66', fg: '#fff', label: text };
    else st = { bg: '#262626', fg: '#ffd84a', label: text };
  }
  const t = textTexture(st.label || text, st.bg, st.fg, 512, 128, 'bold 78px system-ui, sans-serif', st.border);
  const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  signMatCache.set(key, m); return m;
}
const signGeo = new THREE.PlaneGeometry(1, 1);
const SIGN_KINDS = new Set(['supermarket', 'convenience', 'pharmacy', 'bakery', 'restaurant', 'fast_food', 'cafe', 'bank', 'clothes', 'shoes', 'butcher',
  'greengrocer', 'mobile_phone', 'electronics', 'hardware', 'furniture', 'jewelry', 'hairdresser', 'optician', 'pastry', 'confectionery', 'kiosk', 'books',
  'stationery', 'department_store', 'variety_store', 'car_repair', 'car', 'beauty', 'florist', 'cosmetics', 'chemist', 'nuts', 'dairy', 'general', 'bag', 'fuel']);
const brandPois = [];
for (const poi of D.pois) {
  if (!poi.n || !SIGN_KINDS.has(poi.k)) continue;
  // en yakın duvar
  let best = null, bd = 18;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (const b of buildingsNear(poi.x + dx * BGRID, poi.z + dz * BGRID)) {
    const p = b.p, n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[((i + 1) % n) * 2], bz = p[((i + 1) % n) * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az); if (len < 3) continue;
      const [qx, qz] = closestOnSeg(poi.x, poi.z, ax, az, bx, bz);
      const d = Math.hypot(qx - poi.x, qz - poi.z);
      if (d < bd) { bd = d; best = { qx, qz, nx: -(bz - az) / len, nz: (bx - ax) / len, len, b }; }
    }
  }
  const isBrand = !!BRAND_STYLE[poi.n];
  const w = isBrand ? 7 : Math.min(6, 2 + poi.n.length * 0.25);
  const m = new THREE.Mesh(signGeo, signMat(poi.n, poi.k));
  if (best) {
    const wy = best.b.base + 0.3;
    const gy = H(best.qx + best.nx * 2, best.qz + best.nz * 2);
    m.position.set(best.qx + best.nx * 0.12, Math.max(wy, gy) + 3.6, best.qz + best.nz * 0.12);
    m.scale.set(Math.min(w, best.len * 0.9), w / 4 * (isBrand ? 1 : 0.9), 1);
    m.rotation.y = Math.atan2(best.nx, best.nz);
  } else {
    const gy = H(poi.x, poi.z);
    m.position.set(poi.x, gy + 4, poi.z); m.scale.set(w, w / 4, 1);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3), new THREE.MeshLambertMaterial({ color: '#555' }));
    pole.position.set(poi.x, gy + 1.5, poi.z); scene.add(pole);
    m.material = m.material.clone(); m.material.side = THREE.DoubleSide;
  }
  scene.add(m);
  if (isBrand) brandPois.push({ ...poi, sx: m.position.x, sz: m.position.z, nx: best ? best.nx : 0, nz: best ? best.nz : 1 });
}
// camiler: kubbe + minare
{
  const domeMat = new THREE.MeshLambertMaterial({ color: '#8fa2ad' });
  const minMat = new THREE.MeshLambertMaterial({ color: '#f1eee6' });
  const capMat = new THREE.MeshLambertMaterial({ color: '#7f939e' });
  for (const b of blds) {
    if (!b.mosque || b.area < 60) continue;
    const r = Math.min(9, Math.sqrt(b.area) * 0.32);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(b.cx, b.top, b.cz); dome.castShadow = true; scene.add(dome);
    const mx = b.maxx + 1.5, mz = b.minz - 1.5, gy = H(mx, mz), mh = 18 + r * 2.5;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, mh, 12), minMat); shaft.position.set(mx, gy + mh / 2, mz); shaft.castShadow = true;
    const balc = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.6, 12), minMat); balc.position.set(mx, gy + mh * 0.8, mz);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1, 4.5, 12), capMat); cap.position.set(mx, gy + mh + 2.25, mz);
    scene.add(shaft, balc, cap);
  }
}
// AVM'ler: çatıya dev isim
for (const b of blds) {
  if (!b.mall) continue;
  const name = /ftz/i.test(b.n) ? 'FTZ AVM' : b.n.replace(/Alışveriş Merkezi/i, 'AVM');
  const t = textTexture(name, '#101820', '#ffd84a', 1024, 192, 'bold 140px system-ui, sans-serif');
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, toneMapped: false, fog: false }));
  sp.position.set(b.cx, b.top + 8, b.cz); sp.scale.set(26, 26 * 192 / 1024, 1); scene.add(sp);
}

// ---------------------------------------------------------------- ağaçlar (instanced)
progress(0.7, 'Ağaçlar dikiliyor…'); await tick();
{
  const pts = [];
  seed = 777;
  for (const a of D.areas) {
    if (!['park', 'grass', 'wood', 'cem', 'play'].includes(a.k)) continue;
    const p = a.p; let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
    for (let i = 0; i < p.length; i += 2) { mnx = Math.min(mnx, p[i]); mxx = Math.max(mxx, p[i]); mnz = Math.min(mnz, p[i + 1]); mxz = Math.max(mxz, p[i + 1]); }
    const ar = (mxx - mnx) * (mxz - mnz), cnt = Math.min(400, ar / (a.k === 'wood' ? 60 : 180));
    for (let i = 0; i < cnt; i++) { const x = lerp(mnx, mxx, rand()), z = lerp(mnz, mxz, rand()); if (pip(x, z, p) && !insideBuilding(x, z)) pts.push(x, z, a.k === 'cem' ? 1 : 0); }
  }
  // cadde ağaçları
  for (const r of D.roads) {
    if (!['primary', 'secondary', 'tertiary'].includes(r.t)) continue;
    const p = r.p;
    for (let i = 0; i < p.length - 2; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let s = 6; s < len; s += 14) for (const side of [-1, 1]) {
        const x = ax + (bx - ax) * s / len + nx * side * (r.w / 2 + 1.8), z = az + (bz - az) * s / len + nz * side * (r.w / 2 + 1.8);
        if (rand() < 0.6 && !insideBuilding(x, z)) pts.push(x, z, 2);
      }
    }
  }
  const N = pts.length / 3;
  const trunkG = new THREE.CylinderGeometry(0.18, 0.25, 2.4, 6); trunkG.translate(0, 1.2, 0);
  const crownG = new THREE.IcosahedronGeometry(1.9, 0); crownG.translate(0, 3.6, 0);
  const cypG = new THREE.ConeGeometry(0.9, 6.5, 7); cypG.translate(0, 4.5, 0);
  const trunk = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: '#6b4f36' }), N);
  const crown = new THREE.InstancedMesh(crownG, new THREE.MeshLambertMaterial({ color: '#ffffff' }), N);
  const cyp = new THREE.InstancedMesh(cypG, new THREE.MeshLambertMaterial({ color: '#2f5a32' }), N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  let nc = 0, ny = 0;
  for (let i = 0; i < N; i++) {
    const x = pts[i * 3], z = pts[i * 3 + 1], k = pts[i * 3 + 2], s = 0.7 + hash(i) * 0.7;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(i * 5) * 6.28); sc.set(s, s, s); ps.set(x, H(x, z) - 0.1, z);
    m.compose(ps, q, sc); trunk.setMatrixAt(i, m);
    if (k === 1 || hash(i * 9) < 0.12) { cyp.setMatrixAt(ny++, m); }
    else { crown.setMatrixAt(nc, m); crown.setColorAt(nc, tmpC.setHSL(0.22 + hash(i * 3) * 0.08, 0.45, 0.28 + hash(i * 7) * 0.12)); nc++; }
  }
  crown.count = nc; cyp.count = ny;
  for (const im of [trunk, crown, cyp]) { im.castShadow = true; scene.add(im); }
}

// ---------------------------------------------------------------- yol ağı (trafik + sokak isimleri)
progress(0.78, 'Trafik ayarlanıyor…'); await tick();
const gnodes = new Map(); // id -> {x,z,e:[{to,w,road}]}
const RGRID = 30, RGW = Math.ceil(WX / RGRID) + 1, RGH = Math.ceil(WZ / RGRID) + 1;
const rgrid = Array.from({ length: RGW * RGH }, () => []);
for (const r of D.roads) {
  const p = r.p;
  for (let i = 0; i < p.length - 2; i += 2) {
    const mnx = Math.min(p[i], p[i + 2]) - r.w, mxx = Math.max(p[i], p[i + 2]) + r.w, mnz = Math.min(p[i + 1], p[i + 3]) - r.w, mxz = Math.max(p[i + 1], p[i + 3]) + r.w;
    for (let gj = Math.floor((mnz - Z0) / RGRID); gj <= Math.floor((mxz - Z0) / RGRID); gj++)
      for (let gi = Math.floor((mnx - X0) / RGRID); gi <= Math.floor((mxx - X0) / RGRID); gi++)
        if (gi >= 0 && gj >= 0 && gi < RGW && gj < RGH) rgrid[gj * RGW + gi].push([r, i]);
  }
  if (!DRIVE.has(r.t) || !r.id || r.id.length * 2 !== p.length) continue;
  for (let i = 0; i < r.id.length; i++) {
    const id = r.id[i];
    if (!gnodes.has(id)) gnodes.set(id, { id, x: p[i * 2], z: p[i * 2 + 1], e: [] });
  }
  for (let i = 0; i < r.id.length - 1; i++) {
    const a = gnodes.get(r.id[i]), b = gnodes.get(r.id[i + 1]);
    a.e.push({ to: b, road: r });
    if (!r.o) b.e.push({ to: a, road: r });
  }
}
const gnodeArr = [...gnodes.values()].filter((n) => n.e.length > 0);
function roadAt(x, z, maxD = 14) {
  const gi = Math.floor((x - X0) / RGRID), gj = Math.floor((z - Z0) / RGRID);
  if (gi < 0 || gj < 0 || gi >= RGW || gj >= RGH) return null;
  let best = null, bd = maxD;
  for (const [r, i] of rgrid[gj * RGW + gi]) {
    const [qx, qz] = closestOnSeg(x, z, r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3]);
    const d = Math.hypot(qx - x, qz - z) - r.w / 2 + (r.n ? 0 : 3);
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

// ---------------------------------------------------------------- araç ve insan modelleri (özgün, alçak poligon)
class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; }
  box(x, y, z, sx, sy, sz, color) {
    const c = new THREE.Color(color).convertSRGBToLinear();
    const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed(); g.translate(x, y, z);
    const pp = g.attributes.position.array, nn = g.attributes.normal.array;
    for (let i = 0; i < pp.length; i++) { this.p.push(pp[i]); this.n.push(nn[i]); }
    for (let i = 0; i < pp.length / 3; i++) this.c.push(c.r, c.g, c.b);
    return this;
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return g; }
}
const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const CAR_COLORS = ['#e8e8e8', '#e8e8e8', '#1f1f22', '#8a8d91', '#b0b4b8', '#8e1b1b', '#1d3e7a', '#5a6b3a', '#c9b48a', '#6e2340', '#2e6b7a'];
const carGeoCache = new Map();
function carGeo(kind, color) {
  const key = kind + color; if (carGeoCache.has(key)) return carGeoCache.get(key);
  const B = new Builder(), glass = '#26313b', tire = '#151515', light = '#fff6cc', tail = '#b3121b';
  if (kind === 'van') { // dolmuş tarzı minibüs
    B.box(0, 1.35, 0, 2.05, 1.9, 5.6, color).box(0, 1.85, -0.1, 2.08, 0.6, 4.6, glass).box(0, 1.6, -2.8, 1.9, 0.7, 0.05, glass);
    B.box(0, 0.62, 0, 2.1, 0.12, 5.65, '#333');
  } else {
    B.box(0, 0.72, 0, 1.8, 0.62, 4.3, color).box(0, 1.28, 0.25, 1.62, 0.55, 2.2, color).box(0, 1.3, 0.25, 1.66, 0.42, 2.05, glass);
    B.box(0, 1.3, -0.88, 1.5, 0.4, 0.12, glass);
    if (kind === 'taxi') B.box(0, 1.66, 0.25, 0.7, 0.2, 0.32, '#202020');
    B.box(0, 0.5, -2.16, 1.82, 0.22, 0.06, '#2b2b2b').box(0, 0.5, 2.16, 1.82, 0.22, 0.06, '#2b2b2b');
  }
  const L = kind === 'van' ? 2.82 : 2.16, wz = kind === 'van' ? 1.9 : 1.35;
  B.box(-0.6, 0.85, -L, 0.4, 0.18, 0.04, light).box(0.6, 0.85, -L, 0.4, 0.18, 0.04, light);
  B.box(-0.65, 0.85, L, 0.35, 0.16, 0.04, tail).box(0.65, 0.85, L, 0.35, 0.16, 0.04, tail);
  for (const sx of [-0.9, 0.9]) for (const sz of [-wz, wz]) B.box(sx, 0.36, sz, 0.28, 0.72, 0.72, tire);
  const g = B.geo(); carGeoCache.set(key, g); return g;
}
function personMesh(shirt, pants, skin = '#d9a77f', hair = '#2a1f18') {
  const grp = new THREE.Group();
  const body = new Builder().box(0, 1.15, 0, 0.5, 0.62, 0.28, shirt).box(0, 1.62, 0, 0.3, 0.3, 0.3, skin).box(0, 1.79, 0.02, 0.32, 0.08, 0.32, hair)
    .box(-0.33, 1.15, 0, 0.14, 0.58, 0.16, shirt).box(0.33, 1.15, 0, 0.14, 0.58, 0.16, shirt);
  const bm = new THREE.Mesh(body.geo(), vcMat); bm.castShadow = true; grp.add(bm);
  const legG = new Builder().box(0, -0.4, 0, 0.2, 0.8, 0.22, pants).box(0, -0.78, -0.05, 0.21, 0.08, 0.3, '#222').geo();
  const l = new THREE.Mesh(legG, vcMat), r = new THREE.Mesh(legG, vcMat);
  l.position.set(-0.13, 0.84, 0); r.position.set(0.13, 0.84, 0); l.castShadow = r.castShadow = true;
  grp.add(l, r); grp.userData.legs = [l, r];
  return grp;
}
const SHIRTS = ['#3b5b8c', '#8c3b3b', '#2e2e2e', '#6b7b4a', '#c9a24a', '#e0e0e0', '#5b3b6b', '#3b7b7b', '#a0522d'];
const PANTS = ['#2a2f3a', '#3a3a3a', '#4a3b2a', '#1f2a44', '#555'];

// ---------------------------------------------------------------- araçlar
const vehicles = [];
class Vehicle {
  constructor(kind, color, x, z, heading) {
    this.kind = kind; this.mesh = new THREE.Mesh(carGeo(kind, color), vcMat); this.mesh.castShadow = true; scene.add(this.mesh);
    this.x = x; this.z = z; this.y = H(x, z); this.vy = 0; this.heading = heading; this.speed = 0; this.steer = 0;
    this.L = kind === 'van' ? 3.2 : 2.6; this.R = kind === 'van' ? 2.6 : 2.2;
    this.ai = null; this.player = false; this.crashT = 0; this.pitch = 0; this.roll = 0;
    vehicles.push(this);
  }
  fwd() { return [-Math.sin(this.heading), -Math.cos(this.heading)]; }
  place(dt) {
    const [fx, fz] = this.fwd(), rx = -fz, rz = fx, hl = this.L * 0.6;
    const hf = H(this.x + fx * hl, this.z + fz * hl), hb = H(this.x - fx * hl, this.z - fz * hl);
    const hr = H(this.x + rx * 0.9, this.z + rz * 0.9), hL = H(this.x - rx * 0.9, this.z - rz * 0.9);
    const ground = (hf + hb + hr + hL) / 4;
    if (this.y > ground + 0.05) { this.vy -= 9.81 * dt; this.y += this.vy * dt; if (this.y <= ground) { this.y = ground; this.vy = 0; } }
    else {
      const prev = this.y; this.y = ground;
      // tepe üstünden fırlama
      if (this.player && dt > 0) { const climb = (ground - prev) / dt; this.vy = climb; }
      else this.vy = 0;
    }
    const tp = Math.atan2(hf - hb, hl * 2), tr = Math.atan2(hr - hL, 1.8);
    const k = Math.min(1, dt * 10); this.pitch += (tp - this.pitch) * k; this.roll += (tr - this.roll) * k;
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.set(this.pitch, this.heading, this.roll, 'YXZ');
  }
  remove() { scene.remove(this.mesh); vehicles.splice(vehicles.indexOf(this), 1); }
}
function laneOffset(road) { return road.o ? 0 : Math.max(1.6, road.w / 4); }
function spawnTraffic(nearX, nearZ) {
  for (let tries = 0; tries < 30; tries++) {
    const n = gnodeArr[Math.floor(Math.random() * gnodeArr.length)];
    const d = Math.hypot(n.x - nearX, n.z - nearZ);
    if (d < 90 || d > 420) continue;
    const e = pick(n.e);
    const kind = Math.random() < 0.18 ? 'taxi' : Math.random() < 0.12 ? 'van' : 'car';
    const color = kind === 'taxi' ? '#f2c218' : kind === 'van' ? pick(['#e8e8e8', '#f2c218', '#2e6b9a']) : pick(CAR_COLORS);
    const v = new Vehicle(kind, color, n.x, n.z, 0);
    v.ai = { from: n, to: e.to, road: e.road, t: 0, cruise: e.road.w >= 10 ? 13 : 8.5 };
    aiOrient(v, true);
    return v;
  }
}
function aiOrient(v, snap) {
  const a = v.ai, dx = a.to.x - a.from.x, dz = a.to.z - a.from.z, len = Math.hypot(dx, dz) || 1;
  const lo = laneOffset(a.road), rx = -dz / len, rz = dx / len;
  v.x = a.from.x + dx * a.t + rx * lo; v.z = a.from.z + dz * a.t + rz * lo;
  const h = Math.atan2(-dx, -dz);
  v.heading = snap ? h : v.heading + angDiff(v.heading, h) * 0.2;
  a.len = len;
}
function updateAI(v, dt) {
  const a = v.ai;
  if (v.crashT > 0) { v.crashT -= dt; v.speed *= 0.9; v.place(dt); return; }
  // önündeki engel
  let target = a.cruise;
  const [fx, fz] = v.fwd();
  for (const o of vehicles) {
    if (o === v) continue;
    const dx = o.x - v.x, dz = o.z - v.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * -fz + dz * fx);
    if (ahead > 0 && ahead < 14 && side < 2.6) target = Math.min(target, Math.max(0, (ahead - 6) * 1.2));
  }
  const pl = player; if (!pl.vehicle) {
    const dx = pl.x - v.x, dz = pl.z - v.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * -fz + dz * fx);
    if (ahead > 0 && ahead < 10 && side < 2.2) target = 0;
  }
  for (const pd of peds) { const dx = pd.x - v.x, dz = pd.z - v.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * -fz + dz * fx); if (ahead > 0 && ahead < 8 && side < 1.8) target = 0; }
  // yokuşta yavaşla
  v.speed += clamp(target - v.speed, -8 * dt, 3 * dt);
  a.t += (v.speed * dt) / a.len;
  while (a.t >= 1) {
    a.t -= 1;
    const prev = a.from; a.from = a.to;
    let opts = a.from.e.filter((e) => e.to !== prev);
    if (!opts.length) opts = a.from.e;
    if (!opts.length) { v.dead = true; return; }
    const e = pick(opts); a.to = e.to; a.road = e.road; a.cruise = e.road.w >= 10 ? 13 : e.road.t === 'service' ? 5 : 8.5;
    a.len = Math.hypot(a.to.x - a.from.x, a.to.z - a.from.z) || 1;
  }
  aiOrient(v, false);
  v.place(dt);
}

// ---------------------------------------------------------------- yayalar
const peds = [];
const walkNodes = [];
for (const r of D.roads) if (['footway', 'pedestrian', 'residential', 'living_street', 'tertiary', 'secondary', 'primary', 'steps', 'path'].includes(r.t)) walkNodes.push(r);
function spawnPed(nearX, nearZ, at) {
  for (let tries = 0; tries < 30; tries++) {
    const r = pick(walkNodes), i = Math.floor(Math.random() * (r.p.length / 2 - 1)) * 2;
    let x = r.p[i], z = r.p[i + 1];
    if (at) { x = at[0]; z = at[1]; }
    const d = Math.hypot(x - nearX, z - nearZ);
    if (!at && (d < 40 || d > 220)) continue;
    const side = DRIVE.has(r.t) ? (Math.random() < 0.5 ? -1 : 1) * (r.w / 2 + 1.4) : 0;
    const m = personMesh(pick(SHIRTS), pick(PANTS), pick(['#d9a77f', '#c68e63', '#e8bf9a', '#a8744f']), pick(['#2a1f18', '#3b2b1d', '#111', '#777', '#8a6a3a']));
    scene.add(m);
    const pd = { mesh: m, x, z, y: H(x, z), road: r, i, dir: 1, side, speed: 1.1 + Math.random() * 0.6, t: 0, phase: Math.random() * 6, knock: 0, vy: 0, heading: 0 };
    peds.push(pd); return pd;
  }
}
function updatePed(pd, dt) {
  if (pd.knock > 0) {
    pd.knock -= dt; pd.vy -= 9.81 * dt; pd.y = Math.max(H(pd.x, pd.z), pd.y + pd.vy * dt);
    pd.x += pd.kx * dt; pd.z += pd.kz * dt; pd.kx *= 0.95; pd.kz *= 0.95;
    pd.mesh.position.set(pd.x, pd.y, pd.z); pd.mesh.rotation.set(-Math.PI / 2 * Math.min(1, (3 - pd.knock) * 2), pd.heading, 0, 'YXZ');
    if (pd.knock <= 0) pd.mesh.rotation.set(0, pd.heading, 0);
    return;
  }
  const r = pd.road, p = r.p, n = p.length / 2;
  const ax = p[pd.i], az = p[pd.i + 1], bx = p[pd.i + 2 * pd.dir] ?? ax, bz = p[pd.i + 2 * pd.dir + 1] ?? az;
  const len = Math.hypot(bx - ax, bz - az) || 1;
  pd.t += pd.speed * dt / len;
  if (pd.t >= 1) {
    pd.t = 0; pd.i += 2 * pd.dir;
    const ni = pd.i + 2 * pd.dir;
    if (ni < 0 || ni > (n - 1) * 2) { pd.dir *= -1; }
    return;
  }
  const dx = (bx - ax) / len, dz = (bz - az) / len;
  let x = ax + (bx - ax) * pd.t - dz * pd.side * pd.dir, z = az + (bz - az) * pd.t + dx * pd.side * pd.dir;
  if (insideBuilding(x, z)) { x = ax + (bx - ax) * pd.t; z = az + (bz - az) * pd.t; }
  pd.x = x; pd.z = z; pd.y = H(x, z); pd.heading = Math.atan2(-dx * pd.dir, -dz * pd.dir);
  pd.phase += dt * pd.speed * 5;
  const [l, rr] = pd.mesh.userData.legs; l.rotation.x = Math.sin(pd.phase) * 0.6; rr.rotation.x = -Math.sin(pd.phase) * 0.6;
  pd.mesh.position.set(pd.x, pd.y, pd.z); pd.mesh.rotation.y = pd.heading;
}

// ---------------------------------------------------------------- oyuncu
const player = {
  x: 0, z: 0, y: 0, vy: 0, heading: 0, onGround: true, vehicle: null, money: 250,
  mesh: personMesh('#2d55c8', '#2d55c8', '#e0b08a', '#2a1c12'),
};
// eşofman şeritleri (özgün karakter: Murat)
{ const s = new Builder().box(-0.255, 1.15, 0, 0.02, 0.6, 0.06, '#fff').box(0.255, 1.15, 0, 0.02, 0.6, 0.06, '#fff').geo(); player.mesh.add(new THREE.Mesh(s, vcMat)); }
scene.add(player.mesh);

// başlangıç: FTZ AVM önü
let start = blds.find((b) => /ftz/i.test(b.n || '')) || blds.find((b) => b.mall) || { cx: 0, cz: 0 };
{
  let best = null, bd = 1e9;
  for (const n of gnodeArr) { const d = Math.hypot(n.x - start.cx, n.z - start.cz); if (d < bd && !insideBuilding(n.x, n.z)) { bd = d; best = n; } }
  if (best) { player.x = best.x; player.z = best.z; }
  player.y = H(player.x, player.z);
  if (best && best.e.length) {
    const e = best.e[0], dx = e.to.x - best.x, dz = e.to.z - best.z, l = Math.hypot(dx, dz);
    const lo = laneOffset(e.road) + 1.5;
    const pc = new Vehicle('car', '#8e1b1b', best.x - dz / l * lo + dx / l * 6, best.z + dx / l * lo + dz / l * 6, Math.atan2(-dx, -dz));
    pc.place(0);
    player.x = best.x - dz / l * (lo + 3.5); player.z = best.z + dx / l * (lo + 3.5);
    if (insideBuilding(player.x, player.z)) { player.x = best.x; player.z = best.z; }
    player.heading = Math.atan2(-dx, -dz);
  }
}

// ---------------------------------------------------------------- girdi
const keys = {};
const input = { mx: 0, my: 0, run: false, jump: false };
addEventListener('keydown', (e) => {
  if (e.repeat) return; keys[e.code] = true;
  if (e.code === 'KeyF' || e.code === 'Enter') toggleVehicle();
  if (e.code === 'KeyM') toggleMap();
  if (e.code === 'KeyH') honk();
  if (e.code === 'KeyC') camDist = camDist > 8 ? 5 : camDist > 5 ? 3.2 : 10;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
let camYaw = 0, camPitch = 0.25, camDist = 6, lastLook = -10;
const canvas = renderer.domElement;
canvas.addEventListener('click', () => { if (!IS_TOUCH && started) canvas.requestPointerLock?.(); });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) { camYaw -= e.movementX * 0.0025; camPitch = clamp(camPitch + e.movementY * 0.002, -0.35, 1.2); lastLook = now; }
});
addEventListener('wheel', (e) => { camDist = clamp(camDist + Math.sign(e.deltaY) * 0.8, 2.5, 16); });
// dokunmatik
const joy = { id: null, x: 0, y: 0, cx: 0, cy: 0 }, look = { id: null, x: 0, y: 0 };
if (IS_TOUCH) {
  $('touch').hidden = false;
  const J = $('joy'), K = $('joyknob');
  J.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; const r = J.getBoundingClientRect(); joy.id = t.identifier; joy.cx = r.left + r.width / 2; joy.cy = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        let dx = t.clientX - joy.cx, dy = t.clientY - joy.cy; const l = Math.hypot(dx, dy); if (l > 55) { dx *= 55 / l; dy *= 55 / l; }
        joy.x = dx / 55; joy.y = dy / 55; K.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (t.identifier === look.id) {
        camYaw -= (t.clientX - look.x) * 0.006; camPitch = clamp(camPitch + (t.clientY - look.y) * 0.004, -0.35, 1.2);
        look.x = t.clientX; look.y = t.clientY; lastLook = now;
      }
    }
  }, { passive: false });
  const endT = (e) => { for (const t of e.changedTouches) { if (t.identifier === joy.id) { joy.id = null; joy.x = joy.y = 0; K.style.transform = ''; } if (t.identifier === look.id) look.id = null; } };
  addEventListener('touchend', endT); addEventListener('touchcancel', endT);
  canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (look.id === null) { look.id = t.identifier; look.x = t.clientX; look.y = t.clientY; } e.preventDefault(); }, { passive: false });
  const btn = (id, down, up) => { const b = $(id); b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); down(); }, { passive: false }); b.addEventListener('touchend', (e) => { e.preventDefault(); up && up(); }); };
  btn('tbF', toggleVehicle); btn('tbM', toggleMap); btn('tbH', honk);
  btn('tbJ', () => { input.jump = true; }, () => { input.jump = false; });
  btn('tbR', () => { input.run = !input.run; $('tbR').style.background = input.run ? 'rgba(127,224,127,.6)' : ''; });
}
function axes() {
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyA || keys.ArrowLeft) s -= 1; if (keys.KeyD || keys.ArrowRight) s += 1;
  if (joy.id !== null) { f -= joy.y; s += joy.x; }
  return [clamp(f, -1, 1), clamp(s, -1, 1)];
}

// ---------------------------------------------------------------- ses (basit sentez)
let actx = null, engOsc = null, engGain = null;
function audio() {
  if (actx) return; try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    engOsc = actx.createOscillator(); engOsc.type = 'sawtooth'; engGain = actx.createGain(); engGain.gain.value = 0;
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    engOsc.connect(f); f.connect(engGain); engGain.connect(actx.destination); engOsc.start();
  } catch (e) { actx = null; }
}
function beep(freq, dur, type = 'square', vol = 0.12) {
  if (!actx) return; const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
  o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + dur);
}
function honk() { if (player.vehicle) { beep(392, 0.35, 'square', 0.1); beep(466, 0.35, 'square', 0.08); } }

// ---------------------------------------------------------------- arabaya bin/in
function toggleVehicle() {
  if (player.vehicle) {
    const v = player.vehicle; if (Math.abs(v.speed) > 6) { toast('Önce yavaşla!'); return; }
    const [fx, fz] = v.fwd(); let ex = v.x + fz * 2.2, ez = v.z - fx * 2.2;
    if (insideBuilding(ex, ez)) { ex = v.x - fz * 2.2; ez = v.z + fx * 2.2; }
    player.x = ex; player.z = ez; player.y = H(ex, ez); player.vehicle = null; v.player = false; v.speed = 0;
    player.mesh.visible = true; $('speedo').hidden = true; camDist = 6;
    return;
  }
  let best = null, bd = 7;
  for (const v of vehicles) { const d = Math.hypot(v.x - player.x, v.z - player.z); if (d < bd) { bd = d; best = v; } }
  if (!best) return;
  if (best.ai) { // sürücüyü indir
    const pd = spawnPed(0, 0, [best.x + best.fwd()[1] * 2.2, best.z - best.fwd()[0] * 2.2]);
    if (pd) { pd.knock = 0; }
    best.ai = null; toast(best.kind === 'taxi' ? 'Taksiciye “abi bi saniye” dedin' : '“Hayırdır kardeşim?!”');
  }
  player.vehicle = best; best.player = true; player.mesh.visible = false; $('speedo').hidden = false; camDist = 9;
  audio();
}

// ---------------------------------------------------------------- görevler
const missionEl = $('mission');
const DEST_KINDS = new Set(['supermarket', 'pharmacy', 'bakery', 'mall', 'school', 'hospital', 'place_of_worship', 'restaurant', 'fast_food', 'cafe', 'marketplace', 'townhall', 'post_office']);
const dests = D.pois.filter((p) => p.n && DEST_KINDS.has(p.k) && inWorld(p.x, p.z));
for (const b of blds) if (b.mall) dests.push({ x: b.cx, z: b.cz, n: /ftz/i.test(b.n) ? 'FTZ AVM' : b.n, k: 'mall' });
const JOBS = [
  (d) => `Simitçi Cemal'in tablasını <b>${d}</b> önüne yetiştir.`,
  (d) => `Teyzenin unuttuğu poşetleri <b>${d}</b>'e götür.`,
  (d) => `Mahallenin maç topu <b>${d}</b> civarında kalmış, git al.`,
  (d) => `Dayın <b>${d}</b> önünde bekliyor, geç kalma.`,
  (d) => `Kuzenin düğün davetiyelerini <b>${d}</b>'e bırak.`,
  (d) => `Komşunun kargosu yanlışlıkla <b>${d}</b>'e gitmiş, oradan al.`,
];
let mission = null;
const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 60, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd84a', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, fog: false }));
scene.add(beam);
function newMission() {
  let d = null;
  for (let i = 0; i < 50; i++) { const c = pick(dests); const dist = Math.hypot(c.x - player.x, c.z - player.z); if (dist > 250 && dist < 1400) { d = c; break; } }
  if (!d) d = pick(dests);
  const dist = Math.hypot(d.x - player.x, d.z - player.z);
  // hedef: bina içindeyse en yakın yol noktasına çek
  let tx = d.x, tz = d.z;
  if (insideBuilding(tx, tz)) { let bd = 1e9; for (const n of gnodeArr) { const dd = Math.hypot(n.x - d.x, n.z - d.z); if (dd < bd) { bd = dd; tx = n.x; tz = n.z; } } }
  const reward = Math.round(40 + dist * 0.25);
  mission = { x: tx, z: tz, name: d.n, text: pick(JOBS)(d.n), time: 35 + dist / 7, reward };
  beam.position.set(tx, H(tx, tz) + 30, tz);
}
function missionUI() {
  if (!mission) return;
  const dist = Math.hypot(mission.x - player.x, mission.z - player.z);
  const t = Math.max(0, mission.time), mm = Math.floor(t / 60), ss = Math.floor(t % 60).toString().padStart(2, '0');
  missionEl.innerHTML = `<div class="t">Görev · ₺${mission.reward}</div>${mission.text}<br><span class="tm">${mm}:${ss}</span> · ${dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(1) + ' km'}`;
}
let toastT = 0;
function toast(s, dur = 2.2) { const t = $('toast'); t.textContent = s; t.style.opacity = 1; toastT = dur; }

// ---------------------------------------------------------------- harita
const MAPC = document.createElement('canvas'); MAPC.width = 2048; MAPC.height = Math.round(2048 * WZ / WX);
{
  const g = MAPC.getContext('2d'); drawGround(g, MAPC.width, MAPC.height, false);
  const s = MAPC.width / WX;
  g.fillStyle = 'rgba(70,64,60,.85)';
  for (const b of blds) { const p = b.p; g.beginPath(); g.moveTo((p[0] - X0) * s, (p[1] - Z0) * s); for (let i = 2; i < p.length; i += 2) g.lineTo((p[i] - X0) * s, (p[i + 1] - Z0) * s); g.closePath(); g.fill(); }
  g.fillStyle = '#fff'; g.font = 'bold 15px system-ui'; g.textAlign = 'center';
  const done = new Set();
  for (const b of blds) if (b.mall) { g.fillStyle = '#ffd84a'; g.fillText(/ftz/i.test(b.n) ? 'FTZ AVM' : b.n, (b.cx - X0) * s, (b.cz - Z0) * s); }
  g.font = 'bold 11px system-ui';
  for (const p of brandPois) { const k = p.n + Math.round(p.x / 80) + ',' + Math.round(p.z / 80); if (done.has(k)) continue; done.add(k); g.fillStyle = BRAND_STYLE[p.n].bg; g.fillRect((p.x - X0) * s - 14, (p.z - Z0) * s - 8, 28, 14); g.fillStyle = '#fff'; g.fillText(p.n, (p.x - X0) * s, (p.z - Z0) * s + 3); }
}
const mini = $('minimap'), mctx = mini.getContext('2d');
function drawMinimap() {
  const W = mini.width, s = MAPC.width / WX, zoom = player.vehicle ? 1.1 : 1.8;
  mctx.save(); mctx.clearRect(0, 0, W, W);
  mctx.beginPath(); mctx.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2); mctx.clip();
  mctx.fillStyle = '#333'; mctx.fillRect(0, 0, W, W);
  mctx.translate(W / 2, W / 2); mctx.rotate(camYaw); mctx.scale(zoom, zoom);
  mctx.drawImage(MAPC, -(player.x - X0) * s, -(player.z - Z0) * s);
  // araçlar
  mctx.fillStyle = '#ddd';
  for (const v of vehicles) if (!v.player) mctx.fillRect((v.x - player.x) * s - 1.5, (v.z - player.z) * s - 1.5, 3, 3);
  mctx.restore();
  // hedef
  if (mission) {
    const dx = (mission.x - player.x) * s * zoom, dz = (mission.z - player.z) * s * zoom;
    const c = Math.cos(camYaw), sn = Math.sin(camYaw);
    let rx = dx * c - dz * sn, rz = dx * sn + dz * c; const l = Math.hypot(rx, rz), maxR = W / 2 - 10;
    if (l > maxR) { rx *= maxR / l; rz *= maxR / l; }
    mctx.fillStyle = '#ffd84a'; mctx.strokeStyle = '#000'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(W / 2 + rx, W / 2 + rz, 7, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
  }
  // oyuncu oku
  const h = (player.vehicle ? player.vehicle.heading : player.heading) - camYaw;
  mctx.save(); mctx.translate(W / 2, W / 2); mctx.rotate(-h);
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 2;
  mctx.beginPath(); mctx.moveTo(0, -10); mctx.lineTo(7, 8); mctx.lineTo(0, 4); mctx.lineTo(-7, 8); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  // kuzey
  mctx.fillStyle = '#fff'; mctx.font = 'bold 14px system-ui'; mctx.textAlign = 'center';
  mctx.fillText('K', W / 2 + Math.sin(camYaw) * -(W / 2 - 14) * -1 * -1, W / 2 - Math.cos(camYaw) * (W / 2 - 14) + 5);
}
const big = $('bigmap');
function toggleMap() {
  big.hidden = !big.hidden; if (big.hidden) return;
  big.width = big.clientWidth * devicePixelRatio; big.height = big.clientHeight * devicePixelRatio;
  const g = big.getContext('2d'), sc = Math.min(big.width / MAPC.width, big.height / MAPC.height);
  const ox = (big.width - MAPC.width * sc) / 2, oy = (big.height - MAPC.height * sc) / 2;
  g.fillStyle = '#222'; g.fillRect(0, 0, big.width, big.height); g.drawImage(MAPC, ox, oy, MAPC.width * sc, MAPC.height * sc);
  const s = MAPC.width / WX * sc;
  const P = (x, z) => [ox + (x - X0) * s, oy + (z - Z0) * s];
  if (mission) { const [x, y] = P(mission.x, mission.z); g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(x, y, 10 * devicePixelRatio, 0, 7); g.fill(); g.stroke(); }
  const [px, py] = P(player.x, player.z); g.fillStyle = '#ff3b3b'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(px, py, 9 * devicePixelRatio, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.font = `bold ${18 * devicePixelRatio}px system-ui`; g.fillText('KEÇİÖREN — M ile kapat', 20 * devicePixelRatio, 34 * devicePixelRatio);
}
big.addEventListener('click', toggleMap);

// ---------------------------------------------------------------- çarpışma
function collideCircle(obj, r) {
  let hit = false;
  for (let k = 0; k < 2; k++) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      for (const b of buildingsNear(obj.x + dx * r, obj.z + dz * r)) {
        if (obj.x < b.minx - r || obj.x > b.maxx + r || obj.z < b.minz - r || obj.z > b.maxz + r) continue;
        if (obj.y !== undefined && obj.y > b.top - 0.2) continue; // çatıdayız
        const p = b.p, n = p.length / 2, inside = pip(obj.x, obj.z, p);
        let bd = 1e9, bx = 0, bz = 0;
        for (let i = 0; i < n; i++) {
          const [qx, qz] = closestOnSeg(obj.x, obj.z, p[i * 2], p[i * 2 + 1], p[((i + 1) % n) * 2], p[((i + 1) % n) * 2 + 1]);
          const d = Math.hypot(obj.x - qx, obj.z - qz); if (d < bd) { bd = d; bx = qx; bz = qz; }
        }
        if (inside || bd < r) {
          let nx = obj.x - bx, nz = obj.z - bz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
          if (inside) { nx = -nx; nz = -nz; }
          const push = inside ? bd + r : r - bd;
          obj.x += nx * push; obj.z += nz * push; hit = { nx, nz };
        }
      }
    }
  }
  obj.x = clamp(obj.x, X0 + 3, X1 - 3); obj.z = clamp(obj.z, Z0 + 3, Z1 - 3);
  return hit;
}

// ---------------------------------------------------------------- güncelleme
let now = 0;
function updatePlayerFoot(dt) {
  const [f, s] = axes();
  const run = keys.ShiftLeft || keys.ShiftRight || input.run;
  const sp = run ? 7.5 : 3.6;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = -fz, rz = fx;
  let mx = fx * f + rx * s, mz = fz * f + rz * s; const l = Math.hypot(mx, mz);
  if (l > 0.05) {
    mx /= Math.max(1, l); mz /= Math.max(1, l);
    // yokuş: dik yokuşta yavaşla
    const nx = player.x + mx * sp * dt, nz = player.z + mz * sp * dt;
    const slope = (H(nx, nz) - H(player.x, player.z)) / Math.max(0.001, sp * dt * Math.hypot(mx, mz));
    const k = slope > 0 ? clamp(1 - slope * 0.8, 0.45, 1) : 1;
    player.x += mx * sp * dt * k; player.z += mz * sp * dt * k;
    player.heading += angDiff(player.heading, Math.atan2(-mx, -mz)) * Math.min(1, dt * 12);
    player.walk = (player.walk || 0) + dt * sp * 2.2;
  } else player.walk = 0;
  collideCircle(player, 0.4);
  // binalar üstünde değiliz: yerçekimi
  const g = H(player.x, player.z);
  if ((keys.Space || input.jump) && player.onGround) { player.vy = 5.2; player.onGround = false; }
  player.vy -= 14 * dt; player.y += player.vy * dt;
  if (player.y <= g) { player.y = g; player.vy = 0; player.onGround = true; }
  const [L, R] = player.mesh.userData.legs; const sw = player.walk ? Math.sin(player.walk) * 0.7 : 0;
  L.rotation.x = sw; R.rotation.x = -sw;
  player.mesh.position.set(player.x, player.y, player.z); player.mesh.rotation.y = player.heading;
}
function updatePlayerCar(dt) {
  const v = player.vehicle, [f, s] = axes();
  const hand = keys.Space || input.jump;
  const fwdSpeedMax = v.kind === 'van' ? 26 : 38, acc = v.kind === 'van' ? 6 : 9;
  const onGround = v.vy === 0 || v.y <= H(v.x, v.z) + 0.1;
  if (onGround) {
    if (f > 0) v.speed += (v.speed < 0 ? 18 : acc * (1 - v.speed / fwdSpeedMax)) * f * dt;
    else if (f < 0) v.speed += (v.speed > 0.5 ? -18 : -5) * -f * dt * (v.speed > 0.5 ? 1 : 1) * 1;
    else v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 2.2 * dt);
    v.speed = clamp(v.speed, -9, fwdSpeedMax);
    // yokuş etkisi (gerçek yükseklik!)
    v.speed -= 9.81 * Math.sin(v.pitch) * dt * 0.8;
    if (hand) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 12 * dt);
    const maxSteer = 0.6 / (1 + Math.abs(v.speed) * 0.045);
    v.steer += (s * maxSteer - v.steer) * Math.min(1, dt * 8);
    v.heading -= v.speed * Math.tan(v.steer) / v.L * dt * (hand ? 1.6 : 1);
  }
  const [fx, fz] = v.fwd();
  v.x += fx * v.speed * dt; v.z += fz * v.speed * dt;
  const before = Math.abs(v.speed);
  const hit = collideCircle(v, v.R * 0.55);
  if (hit) {
    const into = Math.abs(fx * hit.nx + fz * hit.nz);
    if (before > 8 && into > 0.4) { toast(before > 20 ? 'GÜM!' : 'Tak!', 0.8); beep(80, 0.25, 'sawtooth', 0.2); }
    v.speed *= 1 - into * 0.85;
  }
  // diğer araçlar
  for (const o of vehicles) {
    if (o === v) continue; const dx = o.x - v.x, dz = o.z - v.z, d = Math.hypot(dx, dz), m = (v.R + o.R) * 0.6;
    if (d < m && d > 0.01) {
      const nx = dx / d, nz = dz / d, push = (m - d);
      v.x -= nx * push * 0.5; v.z -= nz * push * 0.5; o.x += nx * push * 0.5; o.z += nz * push * 0.5;
      if (Math.abs(v.speed) > 5) { beep(70, 0.3, 'sawtooth', 0.2); o.crashT = 4; if (o.ai) toast(pick(['“Kör müsün kardeşim!”', '“Sigortan var mı?”', '“Ehliyeti nereden aldın?”']), 1.6); }
      v.speed *= 0.5; if (o.ai) { o.ai.t = clamp(o.ai.t, 0, 1); }
    }
  }
  // yaya çarpması (komik uçuş)
  for (const pd of peds) {
    if (pd.knock > 0) continue; const d = Math.hypot(pd.x - v.x, pd.z - v.z);
    if (d < 1.8 && Math.abs(v.speed) > 3) { pd.knock = 3; pd.vy = 3 + Math.abs(v.speed) * 0.15; pd.kx = fx * v.speed * 0.6; pd.kz = fz * v.speed * 0.6; toast(pick(['“Ayyy!”', '“Bak sen şuna!”', '“Belediyeye şikayet edeceğim!”']), 1.4); }
  }
  v.place(dt);
  player.x = v.x; player.z = v.z; player.y = v.y;
  $('kmh').textContent = Math.round(Math.abs(v.speed) * 3.6);
  if (engGain) { engGain.gain.value = 0.035 + Math.min(0.05, Math.abs(f) * 0.03); engOsc.frequency.value = 45 + Math.abs(v.speed) * 4.5; }
}

const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3();
function updateCamera(dt) {
  const v = player.vehicle;
  if (v && now - lastLook > 1.6) camYaw += angDiff(camYaw, v.heading) * Math.min(1, dt * 2.5);
  if (v && now - lastLook > 1.6) camPitch += (0.22 - camPitch) * Math.min(1, dt * 2);
  const ty = player.y + (v ? 1.6 : 1.7);
  camTarget.set(player.x, ty, player.z);
  const d = camDist;
  let cx = player.x + Math.sin(camYaw) * Math.cos(camPitch) * d, cz = player.z + Math.cos(camYaw) * Math.cos(camPitch) * d;
  let cy = ty + Math.sin(camPitch) * d;
  // kamerayı duvarın içine sokma
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, x = lerp(player.x, cx, t), z = lerp(player.z, cz, t), y = lerp(ty, cy, t);
    const b = insideBuilding(x, z);
    if (b && y < b.top) { const tt = (i - 1) / steps; cx = lerp(player.x, cx, Math.max(tt, 0.15)); cz = lerp(player.z, cz, Math.max(tt, 0.15)); cy = lerp(ty, cy, Math.max(tt, 0.15)); break; }
  }
  cy = Math.max(cy, H(cx, cz) + 0.6);
  camPos.set(cx, cy, cz);
  camera.position.lerp(camPos, v ? Math.min(1, dt * 12) : 1);
  camera.lookAt(camTarget);
}

// ---------------------------------------------------------------- döngü
const clock = new THREE.Timer();
let started = false, streetT = 0, fpsAcc = 0, fpsN = 0;
const MAXV = LOW ? 28 : 55, MAXP = LOW ? 30 : 60;
let gameMin = 15 * 60 + 30;
function frame() {
  requestAnimationFrame(frame);
  clock.update(); const dt = Math.min(0.05, clock.getDelta()); now += dt;
  if (started) {
    if (player.vehicle) updatePlayerCar(dt); else updatePlayerFoot(dt);
    // trafik
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      if (v.ai) { updateAI(v, dt); if (v.dead || Math.hypot(v.x - player.x, v.z - player.z) > 520) v.remove(); }
      else if (!v.player) { v.speed *= 0.97; const [fx, fz] = v.fwd(); v.x += fx * v.speed * dt; v.z += fz * v.speed * dt; collideCircle(v, v.R * 0.55); v.place(dt); }
    }
    if (vehicles.filter((v) => v.ai).length < MAXV) spawnTraffic(player.x, player.z);
    for (let i = peds.length - 1; i >= 0; i--) {
      const pd = peds[i]; updatePed(pd, dt);
      if (Math.hypot(pd.x - player.x, pd.z - player.z) > 300) { scene.remove(pd.mesh); peds.splice(i, 1); }
    }
    if (peds.length < MAXP) spawnPed(player.x, player.z);
    // görev
    if (mission) {
      mission.time -= dt;
      const d = Math.hypot(mission.x - player.x, mission.z - player.z);
      beam.material.opacity = 0.25 + Math.sin(now * 4) * 0.1;
      if (d < 10) { player.money += mission.reward; toast(`GÖREV TAMAM!\n+₺${mission.reward}`, 2.6); beep(660, 0.15); setTimeout(() => beep(880, 0.25), 150); newMission(); }
      else if (mission.time <= 0) { toast('Geç kaldın…\nYeni görev geldi', 2.4); beep(200, 0.4, 'triangle'); newMission(); }
      missionUI();
    }
    $('money').textContent = '₺' + player.money.toLocaleString('tr-TR');
    gameMin += dt * 2; const hh = Math.floor(gameMin / 60) % 24, mm = Math.floor(gameMin % 60);
    $('clock').textContent = `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
    streetT -= dt;
    if (streetT <= 0) {
      streetT = 0.4;
      const r = roadAt(player.x, player.z);
      const alt = Math.round(H(player.x, player.z) + HM.min);
      $('street').innerHTML = `${r && r.n ? r.n : 'Keçiören'}<small>Rakım ${alt} m</small>`;
      // yakında araba ipucu
      let near = false; if (!player.vehicle) for (const v of vehicles) if (Math.hypot(v.x - player.x, v.z - player.z) < 7) near = true;
      const hint = $('hint'); hint.style.display = near ? 'block' : 'none'; hint.textContent = IS_TOUCH ? 'BİN tuşuyla arabaya bin' : 'F ile arabaya bin';
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
    drawMinimap();
  }
  updateCamera(dt);
  // güneş gölgesi oyuncuyu takip eder
  sun.position.set(player.x + SUN_DIR.x * 300, player.y + SUN_DIR.y * 300, player.z + SUN_DIR.z * 300);
  sun.target.position.set(player.x, player.y, player.z);
  scene.userData.sky.position.copy(camera.position);
  renderer.render(scene, camera);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

progress(0.95, 'Neredeyse hazır…'); await tick();
camYaw = player.heading;
renderer.compile(scene, camera);
progress(1, 'Hazır! Keçiören seni bekliyor.');
const sb = $('startbtn'); sb.hidden = false;
sb.onclick = () => {
  $('loading').remove(); $('hud').hidden = false; started = true; audio();
  if (!IS_TOUCH) canvas.requestPointerLock?.();
  newMission();
  toast('GEÇİÖREN\'E HOŞ GELDİN', 2.5);
};
window.__game = { toggleVehicle, brandPois, camera, setDist: (d) => { camDist = d; }, setYaw: (y, p) => { camYaw = y; camPitch = p; lastLook = now + 999; }, player, vehicles, peds, H, blds, D, get started() { return started; }, start: () => sb.onclick() };
frame();
